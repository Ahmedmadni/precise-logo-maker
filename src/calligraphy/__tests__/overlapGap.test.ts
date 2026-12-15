import { describe, expect, it } from "vitest";
import { createLettering, letteringSvg, type LetteringItem } from "../model";
import {
  applyOverlapGap,
  bakeOverlapGap,
  expandGeometry,
  glyphOverlapArea,
  removeOverlapGap,
} from "../overlapGap";
import { filledGlyphGeometry, geometryArea } from "../bakeUnion";
import { buildSvgDocument } from "../../objects/export";
import { parseProject, serializeProject } from "../../objects/project";
import type { DocumentState } from "../../store/studioStore";

const square = (id: string, x: number, path = "M0 0 L100 0 L100 100 L0 100 Z"): LetteringItem => ({
  ...createLettering(x, 0),
  id,
  kind: "outline",
  color: "#18232b",
  size: 1000,
  unitsPerEm: 1000,
  rotation: 0,
  pathData: path,
});
// Back square x 0..100, front square x 50..150 (both 100 tall): ink overlap 5000.
const back = square("back", 0);
const front = square("front", 50);

const applied = (width = 10) => {
  const result = applyOverlapGap([back, front], "back", "front", width);
  if (!result.ok) throw new Error(result.reason);
  return result;
};

describe("P08 transparent overlap gaps", () => {
  it("stores a live gap on the back glyph without touching either geometry", () => {
    const result = applied(10);
    const nextBack = result.items.find((item) => item.id === "back")!;
    expect(nextBack.overlapGaps).toEqual([{ id: result.gapId, frontId: "front", width: 10 }]);
    expect(nextBack.pathData).toBe(back.pathData);
    expect(result.items.find((item) => item.id === "front")!.pathData).toBe(front.pathData);
    expect(glyphOverlapArea(back, front)).toBeCloseTo(5000, 0);
  });

  it("updates the width in place and removes cleanly", () => {
    const first = applied(10);
    const updated = applyOverlapGap(first.items, "back", "front", 4);
    if (!updated.ok) throw new Error(updated.reason);
    expect(updated.gapId).toBe(first.gapId);
    expect(updated.items[0]!.overlapGaps).toEqual([
      { id: first.gapId, frontId: "front", width: 4 },
    ]);
    const removed = removeOverlapGap(updated.items, "back", first.gapId);
    expect(removed[0]!.overlapGaps).toEqual([]);
    expect(letteringSvg(removed[0]!, removed)).not.toContain("<mask");
  });

  it("rejects pairs without real ink overlap", () => {
    const far = square("far", 500);
    const result = applyOverlapGap([back, far], "back", "far", 10);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("لا يوجد تداخل");
  });

  it("exports a live mask, not a white stroke, and follows the front glyph", () => {
    const result = applied(10);
    const svg = letteringSvg(result.items[0]!, result.items);
    expect(svg).toContain("<mask");
    expect(svg).toContain('mask="url(#overlap-gap-back)"');
    // Outside the mask definition there is no white artwork at all.
    const artwork = svg.replace(/<defs>.*<\/defs>/, "");
    expect(artwork).not.toContain("#fff");
    expect(artwork).not.toContain("white");
    // Moving the front glyph moves the cut: the mask is recomputed live.
    const moved = result.items.map((item) =>
      item.id === "front" ? { ...item, x: item.x + 25 } : item,
    );
    const movedSvg = letteringSvg(moved[0]!, moved);
    expect(movedSvg).toContain("translate(75 0)");
    expect(movedSvg).not.toBe(svg);
    // A hidden front glyph disables the cut instead of leaving a hole.
    const hidden = result.items.map((item) =>
      item.id === "front" ? { ...item, hidden: true } : item,
    );
    expect(letteringSvg(hidden[0]!, hidden)).not.toContain("<mask");
  });

  it("keeps the gap transparent in a background-less SVG document", () => {
    const result = applied(10);
    const doc = {
      artboard: { width: 200, height: 200, unit: "px", background: "#123456" },
      grids: [],
      objects: [],
      lettering: result.items,
    } as unknown as DocumentState;
    const svg = buildSvgDocument(doc, { background: false });
    expect(svg).toContain("<mask");
    expect(svg).not.toContain("#123456");
    expect(svg.replace(/<defs>.*?<\/defs>/s, "")).not.toContain("#fff");
  });

  it("expands geometry by the gap width and shrinks holes", () => {
    const geom = filledGlyphGeometry(front)!;
    const expanded = expandGeometry(geom, 10)!;
    // 100x100 square expanded by 10 on every side (mitered corners).
    expect(geometryArea(expanded)).toBeCloseTo(120 * 120, 0);
    const ring = square("ring", 0, "M0 0 L100 0 L100 100 L0 100 Z M25 25 L75 25 L75 75 L25 75 Z");
    const ringGeom = filledGlyphGeometry({ ...ring, fillRule: "evenodd" })!;
    expect(geometryArea(ringGeom)).toBeCloseTo(10000 - 2500, 0);
    const ringExpanded = expandGeometry(ringGeom, 10)!;
    // Outer 120x120, hole shrinks to 30x30.
    expect(geometryArea(ringExpanded)).toBeCloseTo(14400 - 900, 0);
  });

  it("bakes the gap into final outlines: back minus front expanded by width", () => {
    const result = applied(10);
    const baked = bakeOverlapGap(result.items, "back", result.gapId);
    if (!baked.ok) throw new Error(baked.reason);
    // Front expanded by 10 starts at x=40, so 40x100 of the back remains.
    const area = geometryArea(filledGlyphGeometry(baked.outline)!);
    expect(area).toBeCloseTo(4000, 0);
    expect(baked.outline.fillRule).toBe("evenodd");
    expect(baked.outline.bakedSourceIds).toEqual(["back"]);
    expect(baked.outline.overlapGaps).toEqual([]);
    const zero = applied(0);
    const bakedZero = bakeOverlapGap(zero.items, "back", zero.gapId);
    if (!bakedZero.ok) throw new Error(bakedZero.reason);
    expect(geometryArea(filledGlyphGeometry(bakedZero.outline)!)).toBeCloseTo(5000, 0);
  });

  it("round-trips through project files and rejects malformed gaps", () => {
    const result = applied(6);
    const doc = {
      artboard: { width: 200, height: 200, unit: "px", background: "#ffffff" },
      grids: [],
      objects: [],
      lettering: result.items,
      reference: null,
    } as unknown as DocumentState;
    const parsed = parseProject(serializeProject(doc));
    expect(parsed?.lettering?.[0]?.overlapGaps).toEqual([
      { id: result.gapId, frontId: "front", width: 6 },
    ]);
    // Legacy projects without the field still parse.
    const legacy = { ...doc, lettering: [back, front] } as unknown as DocumentState;
    expect(parseProject(serializeProject(legacy))?.lettering).toHaveLength(2);
    const malformed = JSON.parse(serializeProject(doc)) as {
      document: { lettering: { overlapGaps: unknown }[] };
    };
    malformed.document.lettering[0]!.overlapGaps = [{ id: "g", frontId: "front", width: "wide" }];
    expect(parseProject(JSON.stringify(malformed))).toBeNull();
  });
});
