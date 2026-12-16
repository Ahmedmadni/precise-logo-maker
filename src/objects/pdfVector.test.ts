import { describe, expect, it } from "vitest";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import {
  buildVectorPdfContent,
  parsePdfColor,
  renderVectorPdf,
  svgPathToPdfOps,
} from "./pdfVector";
import { pdfExportMode } from "./pdf";
import type { DocumentState } from "../store/studioStore";
import type { LetteringItem } from "../calligraphy/model";

const glyph = (patch: Partial<LetteringItem>): LetteringItem => ({
  id: "back",
  kind: "outline",
  x: 200,
  y: 200,
  size: 100,
  rotation: 0,
  color: "#112233",
  unitsPerEm: 1000,
  pathData: "M 0 0 L 500 0 L 500 500 L 0 500 Z",
  ...patch,
});
const doc: DocumentState = {
  name: "شعار تجريبي",
  artboard: { width: 800, height: 400, unit: "px", background: "#ffffff" },
  objects: [
    {
      id: "logo",
      name: "دائرة",
      type: "circle",
      layerId: "main",
      visible: true,
      locked: false,
      geometry: { kind: "circle", center: { x: 100, y: 100 }, radius: 40 },
      transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { fill: "#ff0000", stroke: "#0000ff", strokeWidth: 2, opacity: 0.5 },
    },
  ],
  grids: [],
  lettering: [
    glyph({
      overlapGaps: [{ id: "gap-1", frontId: "front", width: 5 }],
      outlines: [{ id: "band-1", color: "#00aa00", width: 4, gap: 2, position: "outside", join: "round" }],
    }),
    glyph({ id: "front", x: 230, color: "#445566" }),
  ],
};

async function decodedContent(blob: Blob): Promise<{ text: string; pdf: PDFDocument }> {
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  const contents = pdf.getPage(0).node.Contents();
  const streams =
    contents instanceof PDFArray
      ? contents.asArray().map((ref) => pdf.context.lookup(ref))
      : [contents];
  const text = streams
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => new TextDecoder().decode(decodePDFRawStream(s).decode()))
    .join("\n");
  return { text, pdf };
}

describe("vector PDF export", () => {
  it("converts SVG path commands including arcs and relative curves to PDF operators", () => {
    const ops = svgPathToPdfOps(
      "M 0 0 L 10 0 H 20 V 20 C 25 25 30 25 35 20 S 45 15 50 20 Q 55 25 60 20 T 70 20 A 5 5 0 0 1 80 20 Z",
    );
    expect(ops).toContain("0 0 m");
    expect(ops).toContain("10 0 l");
    expect(ops).toContain(" c");
    expect(ops.trimEnd().endsWith("h")).toBe(true);
    expect(svgPathToPdfOps("m 5 5 l 5 0 z")).toContain("10 5 l");
  });

  it("parses hex, rgb and named colors and rejects none", () => {
    expect(parsePdfColor("#f00")).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    expect(parsePdfColor("rgba(0, 128, 255, 0.5)")?.a).toBe(0.5);
    expect(parsePdfColor("gold")?.g).toBeCloseTo(215 / 255);
    expect(parsePdfColor("none")).toBeNull();
    expect(parsePdfColor("transparent")).toBeNull();
  });

  it("builds path content with opacity state, bands and a gap soft mask", () => {
    const { content, extGStates, hasLiveText } = buildVectorPdfContent(
      doc,
      { background: true },
      { width: 720, height: 360 },
    );
    expect(hasLiveText).toBe(false);
    expect(content).toContain(" rg");
    expect(content).toContain(" RG");
    expect(content).toMatch(/\bf\b/);
    expect(extGStates.some((s) => s.fillAlpha === 0.5)).toBe(true);
    const mask = extGStates.find((s) => s.maskContent);
    expect(mask?.maskContent).toContain("1 g");
    expect(mask?.maskContent).toContain("0 g");
    expect(content).toContain(`/${mask!.name} gs`);
  });

  it("renders a one-page vector PDF with title, page size and no image XObject", async () => {
    const blob = await renderVectorPdf(doc, { background: true }, { width: 720, height: 360 });
    const { text, pdf } = await decodedContent(blob);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 720, height: 360 });
    expect(pdf.getTitle()).toContain("شعار تجريبي");
    expect(text).toContain(" m");
    expect(text).toContain(" c");
    const raw = new TextDecoder("latin1").decode(await blob.arrayBuffer());
    expect(raw).not.toContain("/Subtype /Image");
    expect(raw).toContain("/SMask");
    expect(raw).toContain("/ExtGState");
  });

  it("exports only the selection when asked", () => {
    const { content } = buildVectorPdfContent(
      doc,
      { background: false, selection: { objectIds: [], letteringIds: ["front"] } },
      { width: 720, height: 360 },
    );
    expect(content).not.toContain("1 0 0 rg"); // red circle excluded
    expect(content).toContain("0.2667 0.3333 0.4 rg"); // front glyph #445566
  });

  it("falls back to raster only for live text or an explicit raster choice", () => {
    expect(pdfExportMode(doc, { background: true })).toBe("vector");
    expect(pdfExportMode(doc, { background: true, pdfMode: "raster" })).toBe("raster");
    const live: DocumentState = {
      ...doc,
      lettering: [
        { id: "t", kind: "text", x: 10, y: 10, size: 48, rotation: 0, color: "#000", text: "سلام" },
      ],
    };
    expect(pdfExportMode(live, { background: true })).toBe("raster-live-text");
    expect(
      pdfExportMode(live, {
        background: true,
        selection: { objectIds: ["logo"], letteringIds: [] },
      }),
    ).toBe("vector");
  });
});
