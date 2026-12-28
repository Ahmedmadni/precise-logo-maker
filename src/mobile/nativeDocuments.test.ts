import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";
import type { DocumentState } from "../store/studioStore";
import { exportAndroidPng, exportAndroidSvg, openAndroidProject, openAndroidReferenceImage, saveAndroidProject, saveAndroidExportFile, androidDocumentFilename } from "./nativeDocuments";

const bridge = vi.hoisted(() => ({
  saveFile: vi.fn(),
  openProject: vi.fn(),
  openReferenceImage: vi.fn(),
  buildSvgDocument: vi.fn(),
  renderPng: vi.fn(),
  isNativePlatform: vi.fn(() => true),
  getPlatform: vi.fn(() => "android"),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: bridge.isNativePlatform, getPlatform: bridge.getPlatform },
  registerPlugin: () => bridge,
}));

// The native bridge tests do not render PNG or SVG in Node.
vi.mock("../objects/export", () => ({ buildSvgDocument: bridge.buildSvgDocument, renderPng: bridge.renderPng }));

class NodeFileReader {
  result: string | null = null;
  error: Error | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then(
      bytes => {
        this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString("base64")}`;
        this.onload?.();
      },
      error => {
        this.error = error;
        this.onerror?.();
      },
    );
  }
}

const doc = (): DocumentState => ({
  artboard: { width: 800, height: 600, unit: "px", background: "#ffffff" },
  grids: [],
  objects: [],
  customThuluthFont: "اختبار الخط العربي",
});

describe("Android document bridge", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    bridge.isNativePlatform.mockReturnValue(true);
    bridge.getPlatform.mockReturnValue("android");
    bridge.buildSvgDocument.mockReturnValue("<svg xmlns=\"http://www.w3.org/2000/svg\"/>");
    bridge.renderPng.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
    vi.stubGlobal("FileReader", NodeFileReader);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("round-trips UTF-8 project data through the native picker contract", async () => {
    const original = doc();
    bridge.saveFile.mockResolvedValue({ saved: true });
    expect(await saveAndroidProject(original)).toBe(true);
    const payload = bridge.saveFile.mock.calls[0]?.[0];
    if (!payload) throw new Error("Expected native save payload");
    expect(payload.filename).toBe("design.logo");
    expect(payload.mimeType).toBe("application/json");
    const content = Buffer.from(payload.base64, "base64").toString("utf8");
    bridge.openProject.mockResolvedValue({ content });
    expect(await openAndroidProject()).toEqual(original);
  });

  it("does not report success when the user cancels or native save is unconfirmed", async () => {
    bridge.saveFile.mockResolvedValueOnce({ cancelled: true }).mockResolvedValueOnce({});
    expect(await saveAndroidProject(doc())).toBe(false);
    await expect(saveAndroidProject(doc())).rejects.toThrow("لم يؤكد أندرويد إتمام الحفظ");
    bridge.openProject.mockResolvedValue({ cancelled: true });
    expect(await openAndroidProject()).toBeNull();
  });

  it("rejects missing and malformed native project data", async () => {
    bridge.openProject.mockResolvedValueOnce({}).mockResolvedValueOnce({ content: "{bad" });
    await expect(openAndroidProject()).rejects.toThrow("لم يُرجع أندرويد بيانات المشروع");
    await expect(openAndroidProject()).rejects.toThrow("الملف تالف");
  });

  it("rejects a project above 24 MiB in UTF-8 before opening the save picker", async () => {
    const oversized = { ...doc(), customThuluthFont: "ع".repeat(12 * 1024 * 1024) };
    await expect(saveAndroidProject(oversized)).rejects.toThrow("24 ميجابايت");
    expect(bridge.saveFile).not.toHaveBeenCalled();
  });


  it("exports SVG through the Android picker with the requested name and MIME type", async () => {
    bridge.saveFile.mockResolvedValue({ saved: true });
    expect(await exportAndroidSvg(doc(), "brand-mark.svg", { background: false })).toBe(true);
    const payload = bridge.saveFile.mock.calls[0]?.[0];
    expect(payload?.filename).toBe("brand-mark.svg");
    expect(payload?.mimeType).toBe("image/svg+xml");
    expect(Buffer.from(payload?.base64 ?? "", "base64").toString("utf8")).toContain("<svg");
    expect(bridge.buildSvgDocument).toHaveBeenCalledWith(doc(), { background: false });
  });

  it("saves a prepared PDF with its proper name and MIME type and preserves cancellation", async () => {
    const file = new File(["%PDF-1.7"], "logo.pdf", { type: "application/pdf" });
    bridge.saveFile.mockResolvedValueOnce({ saved: true }).mockResolvedValueOnce({ cancelled: true });
    expect(await saveAndroidExportFile(file)).toBe(true);
    const payload = bridge.saveFile.mock.calls[0]?.[0];
    expect(payload?.filename).toBe("logo.pdf");
    expect(payload?.mimeType).toBe("application/pdf");
    expect(Buffer.from(payload?.base64 ?? "", "base64").toString("utf8")).toBe("%PDF-1.7");
    expect(await saveAndroidExportFile(file)).toBe(false);
  });

  it("passes the Arabic PDF and project filenames through the same native save call", async () => {
    bridge.saveFile.mockResolvedValue({ saved: true });
    expect(await saveAndroidExportFile(new File(["%PDF-1.7"], "شعار الشركة.pdf", {type:"application/pdf"}))).toBe(true);
    expect(await saveAndroidProject({...doc(),name:"مشروع عربي"})).toBe(true);
    expect(bridge.saveFile.mock.calls[0]?.[0]).toMatchObject({filename:"شعار الشركة.pdf",mimeType:"application/pdf"});
    expect(bridge.saveFile.mock.calls[1]?.[0]).toMatchObject({filename:"مشروع عربي.logo",mimeType:"application/json"});
  });

  it("exports PNG using the shared rasterizer and reports picker cancellation", async () => {
    bridge.saveFile.mockResolvedValue({ cancelled: true });
    expect(await exportAndroidPng(doc(), 2048, "brand.png", { background: false })).toBe(false);
    const payload = bridge.saveFile.mock.calls[0]?.[0];
    expect(payload?.filename).toBe("brand.png");
    expect(payload?.mimeType).toBe("image/png");
    expect(bridge.renderPng).toHaveBeenCalledWith(doc(), 2048, { background: false });
  });

  it("rejects file encoding when the browser FileReader aborts", async () => {
    class AbortedReader {
      error: Error | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      readAsDataURL() { this.onabort?.(); }
    }
    vi.stubGlobal("FileReader", AbortedReader);
    await expect(exportAndroidSvg(doc(), "brand.svg", { background: true })).rejects.toThrow("أُلغي تجهيز الملف للحفظ");
    expect(bridge.saveFile).not.toHaveBeenCalled();
  });

  it("rejects oversized raster output before base64 encoding or opening the picker", async () => {
    bridge.renderPng.mockResolvedValue({ size: 32 * 1024 * 1024 + 1 } as Blob);
    await expect(exportAndroidPng(doc(), 4096, "large.png", { background: true })).rejects.toThrow("32 ميجابايت");
    expect(bridge.saveFile).not.toHaveBeenCalled();
  });

  it("decodes supported Android reference images and rejects unsupported MIME types", async () => {
    bridge.openReferenceImage.mockResolvedValueOnce({
      mimeType: "image/png",
      base64: Buffer.from([137, 80, 78, 71]).toString("base64"),
    });
    const file = await openAndroidReferenceImage();
    expect(file).toBeInstanceOf(File);
    expect(file?.type).toBe("image/png");
    expect(file?.name).toBe("reference.png");
    bridge.openReferenceImage.mockResolvedValueOnce({ mimeType: "image/gif", base64: "R0lGODlh" });
    await expect(openAndroidReferenceImage()).rejects.toThrow("نوع الصورة المرجعية غير مدعوم");
  });

  it("returns null when the user cancels the Android reference image picker", async () => {
    bridge.openReferenceImage.mockResolvedValue({ cancelled: true });
    expect(await openAndroidReferenceImage()).toBeNull();
  });

  it("does not invoke native document methods in a web preview", async () => {
    bridge.isNativePlatform.mockReturnValue(false);
    await expect(saveAndroidProject(doc())).rejects.toThrow("غير متاح");
    await expect(openAndroidProject()).rejects.toThrow("غير متاح");
    expect(bridge.saveFile).not.toHaveBeenCalled();
    expect(bridge.openProject).not.toHaveBeenCalled();
  });
});

describe("Android picker title contract", () => {
  it("preserves Arabic names and the correct file extension", () => {
    expect(androidDocumentFilename("شعار الشركة.pdf", "application/pdf")).toBe("شعار الشركة.pdf");
    expect(androidDocumentFilename("تصميم عربي.logo", "application/json")).toBe("تصميم عربي.logo");
  });
  it("removes path separators, directional controls and hidden title prefixes", () => {
    expect(androidDocumentFilename("../شعار\u202E.pdf", "application/pdf")).toBe("-شعار-.pdf");
    expect(androidDocumentFilename(".logo", "application/json")).toBe("design.logo");
  });
  it("keeps the extension and bounds long titles", () => {
    const name = androidDocumentFilename("ش".repeat(120) + ".pdf", "application/pdf");
    expect(name.length).toBe(100);
    expect(name.endsWith(".pdf")).toBe(true);
    expect(() => androidDocumentFilename("data.exe", "application/octet-stream")).toThrow("نوع ملف التصدير غير مدعوم");
  });
});
