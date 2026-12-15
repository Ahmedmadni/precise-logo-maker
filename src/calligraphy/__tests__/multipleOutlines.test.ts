import { describe, expect, it } from "vitest";
import { createLettering, type GlyphOutlineBand, type LetteringItem } from "../model";
import { bakeGlyphOutlines, outlineBandGeometries, outlineBandsSvg } from "../multipleOutlines";
import { filledGlyphGeometry, geometryArea } from "../bakeUnion";
import { buildSvgDocument } from "../../objects/export";
import { parseProject, serializeProject } from "../../objects/project";
import type { DocumentState } from "../../store/studioStore";

const band = (patch: Partial<GlyphOutlineBand> = {}): GlyphOutlineBand => ({
  id: "band-1",
  color: "#d1a95e",
  width: 10,
  gap: 0,
  position: "outside",
  join: "miter",
  ...patch,
});
// 100x100 square glyph.
const glyph = (outlines: GlyphOutlineBand[]): LetteringItem => ({
  ...createLettering(0, 0),
  id: "glyph",
  kind: "outline",
  color: "#18232b",
  size: 1000,
  unitsPerEm: 1000,
  rotation: 0,
  pathData: "M0 0 L100 0 L100 100 L0 100 Z",
  outlines,
});

describe("P09 multiple glyph outlines", () => {
  it("builds an outside band as true geometry with a transparent gap", () => {
    const [rendered] = outlineBandGeometries(glyph([band({ gap: 5 })]));
    // Band occupies the ring between 110x110 and 130x130; the 5px gap and
    // the glyph interior are genuinely empty (even-odd ring).
    expect(rendered!.area).toBeCloseTo(130 * 130 - 110 * 110, 0);
    expect(rendered!.path).toContain("Z M");
  });

  it("supports inside and center bands", () => {
    const [inside] = outlineBandGeometries(glyph([band({ position: "inside" })]));
    expect(inside!.area).toBeCloseTo(100 * 100 - 80 * 80, 0);
    const [center] = outlineBandGeometries(glyph([band({ position: "center" })]));
    expect(center!.area).toBeCloseTo(110 * 110 - 90 * 90, 0);
  });

  it("stacks outside bands in order, each after its transparent gap", () => {
    const rendered = outlineBandGeometries(
      glyph([
        band({ id: "first", width: 5 }),
        band({ id: "second", width: 5, gap: 5, color: "#aa0000" }),
      ]),
    );
    expect(rendered).toHaveLength(2);
    expect(rendered[0]!.area).toBeCloseTo(110 * 110 - 100 * 100, 0);
    // Second band starts 5 (first) + 5 (gap) out: ring 120..130.
    expect(rendered[1]!.area).toBeCloseTo(130 * 130 - 120 * 120, 0);
    expect(rendered[1]!.band.color).toBe("#aa0000");
  });

  it("round and bevel joins change corner geometry", () => {
    const [miter] = outlineBandGeometries(glyph([band({ join: "miter" })]));
    const [round] = outlineBandGeometries(glyph([band({ join: "round" })]));
    const [bevel] = outlineBandGeometries(glyph([band({ join: "bevel" })]));
    expect(miter!.area).toBeCloseTo(120 * 120 - 100 * 100, 0);
    expect(round!.area).toBeLessThan(miter!.area);
    expect(bevel!.area).toBeLessThan(round!.area);
  });

  it("exports bands behind the glyph with no painted gap", () => {
    const item = glyph([band({ gap: 4 })]);
    const doc = {
      artboard: { width: 200, height: 200, unit: "px", background: "#ffffff" },
      grids: [],
      objects: [],
      lettering: [item],
    } as unknown as DocumentState;
    const svg = buildSvgDocument(doc, { background: false });
    expect(svg).toContain('fill="#d1a95e"');
    expect(svg.indexOf("#d1a95e")).toBeLessThan(svg.indexOf("#18232b"));
    expect(outlineBandsSvg(item)).not.toContain("#fff");
    // Bands follow the glyph when it moves (live geometry).
    const moved = outlineBandGeometries({ ...item, x: 30 });
    expect(moved[0]!.path).not.toBe(outlineBandGeometries(item)[0]!.path);
    expect(moved[0]!.area).toBeCloseTo(outlineBandGeometries(item)[0]!.area, 0);
  });

  it("bakes bands into separate editable outline items", () => {
    const result = bakeGlyphOutlines(
      glyph([band({ id: "a" }), band({ id: "b", width: 5, gap: 5, color: "#aa0000" })]),
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.bands).toHaveLength(2);
    expect(result.bands[0]!.color).toBe("#d1a95e");
    expect(result.bands[1]!.color).toBe("#aa0000");
    expect(result.bands[0]!.bakedSourceIds).toEqual(["glyph"]);
    expect(geometryArea(filledGlyphGeometry(result.bands[0]!)!)).toBeCloseTo(
      120 * 120 - 100 * 100,
      0,
    );
    expect(bakeGlyphOutlines(glyph([])).ok).toBe(false);
  });

  it("round-trips through project files and rejects malformed bands", () => {
    const doc = {
      artboard: { width: 200, height: 200, unit: "px", background: "#ffffff" },
      grids: [],
      objects: [],
      lettering: [glyph([band()])],
      reference: null,
    } as unknown as DocumentState;
    expect(parseProject(serializeProject(doc))?.lettering?.[0]?.outlines).toEqual([band()]);
    const malformed = JSON.parse(serializeProject(doc)) as {
      document: { lettering: { outlines: { position: string }[] }[] };
    };
    malformed.document.lettering[0]!.outlines[0]!.position = "sideways";
    expect(parseProject(JSON.stringify(malformed))).toBeNull();
  });
});
