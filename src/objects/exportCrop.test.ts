import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildSvgDocument,
  exportContentBounds,
  pngDimensions,
  renderPng,
  resolveExportViewport,
} from "./export";

vi.mock("./export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./export")>()),
  renderPng: vi.fn(),
}));
import { renderPdf } from "./pdf";
import { buildVectorPdfContent } from "./pdfVector";
import type { DocumentState } from "../store/studioStore";
import type { LetteringItem } from "../calligraphy/model";

const circle = (
  id: string,
  cx: number,
  cy: number,
  r: number,
  patch: object = {},
): DocumentState["objects"][number] =>
  ({
    id,
    name: id,
    type: "circle",
    layerId: "main",
    visible: true,
    locked: false,
    geometry: { kind: "circle", center: { x: cx, y: cy }, radius: r },
    transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
    style: { fill: "#000", stroke: "none", strokeWidth: 0 },
    ...patch,
  }) as DocumentState["objects"][number];

const doc = (patch: Partial<DocumentState> = {}): DocumentState =>
  ({
    artboard: { width: 800, height: 400, unit: "px", background: "#ffffff" },
    objects: [circle("logo", 200, 150, 50)],
    grids: [],
    lettering: [],
    ...patch,
  }) as DocumentState;

describe("export crop to content bounds", () => {
  it("keeps the full artboard export unchanged by default", () => {
    const svg = buildSvgDocument(doc(), { background: true });
    expect(svg).toContain('width="800" height="400" viewBox="0 0 800 400"');
    expect(svg).toContain('<rect width="800" height="400"');
    expect(resolveExportViewport(doc(), { background: true })).toEqual({
      x: 0,
      y: 0,
      width: 800,
      height: 400,
    });
  });

  it("crops the SVG viewBox to content plus padding and fills the background there", () => {
    const svg = buildSvgDocument(doc(), { background: true, cropToContent: true, cropPadding: 10 });
    expect(svg).toContain('width="120" height="120" viewBox="140 90 120 120"');
    expect(svg).toContain('<rect x="140" y="90" width="120" height="120" fill="#ffffff" />');
    const transparent = buildSvgDocument(doc(), {
      background: false,
      cropToContent: true,
      cropPadding: 0,
    });
    expect(transparent).toContain('viewBox="150 100 100 100"');
    expect(transparent).not.toContain("<rect");
  });

  it("uses the default padding and clamps out-of-range padding", () => {
    expect(resolveExportViewport(doc(), { background: false, cropToContent: true })).toEqual({
      x: 142,
      y: 92,
      width: 116,
      height: 116,
    });
    expect(
      resolveExportViewport(doc(), { background: false, cropToContent: true, cropPadding: -5 })
        .width,
    ).toBe(100);
    expect(
      resolveExportViewport(doc(), { background: false, cropToContent: true, cropPadding: 99999 })
        .width,
    ).toBe(1100);
  });

  it("crops to the selection only when selection export is on", () => {
    const full = doc({ objects: [circle("a", 100, 100, 20), circle("b", 600, 300, 20)] });
    expect(exportContentBounds(full)).toEqual({ x: 80, y: 80, width: 540, height: 240 });
    const svg = buildSvgDocument(full, {
      background: false,
      cropToContent: true,
      cropPadding: 0,
      selection: { objectIds: ["b"], letteringIds: [] },
    });
    expect(svg).toContain('viewBox="580 280 40 40"');
  });

  it("never clips a thick stroke, including miter joins", () => {
    const stroked = doc({
      objects: [
        circle("ring", 200, 150, 50, {
          style: { fill: "none", stroke: "#000", strokeWidth: 40 },
        }),
      ],
    });
    expect(exportContentBounds(stroked)).toEqual({ x: 130, y: 80, width: 140, height: 140 });
    const miter = doc({
      objects: [
        {
          id: "sq",
          name: "sq",
          type: "path",
          layerId: "main",
          visible: true,
          locked: false,
          geometry: {
            kind: "path",
            closed: true,
            points: [
              { x: 100, y: 100 },
              { x: 200, y: 100 },
              { x: 200, y: 200 },
            ],
          },
          transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
          style: { fill: "none", stroke: "#000", strokeWidth: 10, join: "miter" },
        } as DocumentState["objects"][number],
      ],
    });
    const bounds = exportContentBounds(miter)!;
    expect(bounds.x).toBeLessThanOrEqual(80);
    expect(bounds.y).toBeLessThanOrEqual(80);
  });

  it("includes glyph outline bands and harakat in the bounds", () => {
    const glyph: LetteringItem = {
      id: "glyph",
      kind: "outline",
      x: 300,
      y: 200,
      size: 1000,
      unitsPerEm: 1000,
      rotation: 0,
      color: "#000",
      pathData: "M0 0 L100 0 L100 100 L0 100 Z",
      outlines: [
        { id: "b1", color: "#d1a95e", width: 10, gap: 5, position: "outside", join: "miter" },
      ],
    };
    // Ink spans x 300..400, y 100..200; the band reaches 15px beyond it.
    expect(exportContentBounds(doc({ objects: [], lettering: [glyph] }))).toEqual({
      x: 285,
      y: 85,
      width: 130,
      height: 130,
    });
    const haraka: LetteringItem = {
      id: "h",
      kind: "haraka",
      mark: "fatha",
      x: 500,
      y: 100,
      size: 100,
      rotation: 0,
      color: "#000",
    };
    const withHaraka = exportContentBounds(doc({ lettering: [haraka] }))!;
    expect(withHaraka.x + withHaraka.width).toBeGreaterThan(540);
    expect(withHaraka.y).toBeLessThan(100);
  });

  it("ignores hidden, guide and unpainted items and fails clearly in Arabic when empty", () => {
    const empty = doc({
      objects: [
        circle("h", 100, 100, 20, { visible: false }),
        circle("g", 100, 100, 20, { guide: true }),
      ],
      lettering: [
        {
          id: "t",
          kind: "text",
          x: 0,
          y: 0,
          size: 40,
          rotation: 0,
          color: "#000",
          text: "خط",
          hidden: true,
        },
      ],
    });
    expect(exportContentBounds(empty)).toBeNull();
    expect(() => buildSvgDocument(empty, { background: false, cropToContent: true })).toThrow(
      /لا يوجد محتوى مرئي/,
    );
    // Without cropping the same document still exports the artboard.
    expect(buildSvgDocument(empty, { background: false })).toContain('viewBox="0 0 800 400"');
  });

  it("sizes PNG dimensions from the cropped viewport", () => {
    const viewport = resolveExportViewport(doc(), {
      background: false,
      cropToContent: true,
      cropPadding: 0,
    });
    expect(pngDimensions(viewport, 512)).toEqual({ width: 512, height: 512 });
    const svg = buildSvgDocument(
      doc(),
      { background: false, cropToContent: true, cropPadding: 0 },
      { width: 512, height: 512 },
    );
    expect(svg).toContain('width="512" height="512" viewBox="150 100 100 100"');
  });

  it("crops the vector PDF page to the content proportions", async () => {
    const wide = doc({ objects: [circle("a", 100, 100, 20), circle("b", 500, 100, 20)] });
    const blob = await renderPdf(wide, { background: false, cropToContent: true, cropPadding: 0 });
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    // Content is 440x40, so the page keeps that ratio at 720pt wide.
    expect(pdf.getPage(0).getSize().width).toBeCloseTo(720, 1);
    expect(pdf.getPage(0).getSize().height).toBeCloseTo((720 * 40) / 440, 1);
    const raw = new TextDecoder("latin1").decode(await blob.arrayBuffer());
    expect(raw).not.toContain("/Subtype /Image");
    // Page transform maps the cropped origin (80,80) to the page corner.
    const { content } = buildVectorPdfContent(
      wide,
      { background: false, cropToContent: true, cropPadding: 0 },
      { width: 720, height: (720 * 40) / 440 },
    );
    expect(content).toContain("1.6364 0 0 -1.6364 -130.9091 196.3636 cm");
  });

  it("crops the raster PDF page too and rejects empty cropped exports", async () => {
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    vi.mocked(renderPng).mockResolvedValue(new Blob([png], { type: "image/png" }));
    const wide = doc({ objects: [circle("a", 100, 100, 20), circle("b", 500, 100, 20)] });
    const options = {
      background: false,
      cropToContent: true,
      cropPadding: 0,
      pdfMode: "raster" as const,
    };
    const blob = await renderPdf(wide, options);
    expect(renderPng).toHaveBeenLastCalledWith(wide, 4096, options);
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getPage(0).getSize().width).toBeCloseTo(720, 1);
    expect(pdf.getPage(0).getSize().height).toBeCloseTo((720 * 40) / 440, 1);
    await expect(
      renderPdf(doc({ objects: [] }), { background: false, cropToContent: true }),
    ).rejects.toThrow();
  });
});
