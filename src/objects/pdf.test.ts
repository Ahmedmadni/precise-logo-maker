import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { pdfLayout, renderPdf } from "./pdf";
import { renderPng } from "./export";
import type { DocumentState } from "../store/studioStore";

vi.mock("./export", async importOriginal => ({
  ...await importOriginal<typeof import("./export")>(),
  renderPng: vi.fn(),
}));
const object: DocumentState["objects"][number] = {
  id: "logo", name: "الشعار", type: "circle", layerId: "main", visible: true, locked: false,
  geometry: { kind: "circle", center: { x: 100, y: 100 }, radius: 40 },
  transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
  style: { fill: "#000", stroke: "none", strokeWidth: 0 },
};
const doc: DocumentState = { artboard: { width: 800, height: 400, unit: "px", background: "#fff" }, objects: [object], grids: [], lettering: [] };
describe("PDF logo export", () => {
  it("preserves landscape, portrait and square artboard proportions with bounded raster allocation", () => {
    expect(pdfLayout(doc.artboard)).toEqual({ width: 720, height: 360, rasterWidth: 4096 });
    expect(pdfLayout({ ...doc.artboard, width: 400, height: 800 })).toEqual({ width: 360, height: 720, rasterWidth: 2048 });
    expect(pdfLayout({ ...doc.artboard, width: 400, height: 400 })).toEqual({ width: 720, height: 720, rasterWidth: 4096 });
    expect(() => pdfLayout({ ...doc.artboard, width: 0 })).toThrow();
    expect(() => pdfLayout({ ...doc.artboard, height: Infinity })).toThrow();
  });
  it("produces a readable one-page raster PDF when raster mode is chosen", async () => {
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII="), c => c.charCodeAt(0));
    vi.mocked(renderPng).mockResolvedValue(new Blob([png], { type: "image/png" }));
    const blob = await renderPdf(doc, { background: false, pdfMode: "raster" });
    expect(blob.type).toBe("application/pdf");
    expect(renderPng).toHaveBeenLastCalledWith(doc, 4096, { background: false, pdfMode: "raster" });
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 720, height: 360 });
  });
  it("defaults to vector paths without rasterising", async () => {
    vi.mocked(renderPng).mockClear();
    const blob = await renderPdf({ ...doc, name: "شعار" }, { background: false });
    expect(renderPng).not.toHaveBeenCalled();
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toContain("شعار");
    const raw = new TextDecoder("latin1").decode(await blob.arrayBuffer());
    expect(raw).not.toContain("/Subtype /Image");
  });
  it("does not export an empty, hidden or guide-only drawing", async () => {
    await expect(renderPdf({ ...doc, objects: [] })).rejects.toThrow("No visible artwork");
    await expect(renderPdf({ ...doc, objects: [{ ...object, guide: true }] })).rejects.toThrow("No visible artwork");
    await expect(renderPdf({ ...doc, objects: [{ ...object, visible: false }] })).rejects.toThrow("No visible artwork");
  });
});