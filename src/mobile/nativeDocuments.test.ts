import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";
import type { DocumentState } from "../store/studioStore";
import { openAndroidProject, saveAndroidProject } from "./nativeDocuments";

const bridge = vi.hoisted(() => ({
  saveFile: vi.fn(),
  openProject: vi.fn(),
  openReferenceImage: vi.fn(),
  isNativePlatform: vi.fn(() => true),
  getPlatform: vi.fn(() => "android"),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: bridge.isNativePlatform, getPlatform: bridge.getPlatform },
  registerPlugin: () => bridge,
}));

// The native bridge tests do not render PNG or SVG in Node.
vi.mock("../objects/export", () => ({ buildSvgDocument: vi.fn(), renderPng: vi.fn() }));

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
    await expect(saveAndroidProject(doc())).rejects.toThrow("Android did not confirm");
    bridge.openProject.mockResolvedValue({ cancelled: true });
    expect(await openAndroidProject()).toBeNull();
  });

  it("rejects missing and malformed native project data", async () => {
    bridge.openProject.mockResolvedValueOnce({}).mockResolvedValueOnce({ content: "{bad" });
    await expect(openAndroidProject()).rejects.toThrow("no project data");
    await expect(openAndroidProject()).rejects.toThrow("Invalid .logo");
  });

  it("rejects a project above 24 MiB in UTF-8 before opening the save picker", async () => {
    const oversized = { ...doc(), customThuluthFont: "ع".repeat(12 * 1024 * 1024) };
    await expect(saveAndroidProject(oversized)).rejects.toThrow("24 MiB reopen limit");
    expect(bridge.saveFile).not.toHaveBeenCalled();
  });

  it("does not invoke native document methods in a web preview", async () => {
    bridge.isNativePlatform.mockReturnValue(false);
    await expect(saveAndroidProject(doc())).rejects.toThrow("unavailable");
    await expect(openAndroidProject()).rejects.toThrow("unavailable");
    expect(bridge.saveFile).not.toHaveBeenCalled();
    expect(bridge.openProject).not.toHaveBeenCalled();
  });
});
