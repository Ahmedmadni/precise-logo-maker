import { describe, expect, it } from "vitest";
import {
  geometricRegionHandlePoint,
  geometricRegionWeight,
  glyphLocalBounds,
  moveGlyphRegion,
  moveSemanticGlyphPart,
  semanticPartContourIndices,
  semanticPartHandlePoint,
} from "../glyphRegions";
import { outlineNodes } from "../pathEditor";

// A tall stem with a counter and a separate dot-like contour.
// Contour 0: body 0..200 x, 0..600 y. Contour 1: counter. Contour 2: dot above.
const glyph =
  "M0 0 L200 0 L200 600 L0 600 Z " +
  "M60 240 L140 240 L140 360 L60 360 Z " +
  "M70 680 L130 680 L130 740 L70 740 Z";
const bounds = glyphLocalBounds(glyph)!;

describe("geometric region weights (P04)", () => {
  it("upper/lower bands fade smoothly and pin the far side exactly", () => {
    expect(geometricRegionWeight("upper", { x: 100, y: 740 }, bounds)).toBe(1);
    expect(geometricRegionWeight("upper", { x: 100, y: 0 }, bounds)).toBe(0);
    const mid = geometricRegionWeight("upper", { x: 100, y: 500 }, bounds);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(geometricRegionWeight("lower", { x: 100, y: 0 }, bounds)).toBe(1);
    expect(geometricRegionWeight("lower", { x: 100, y: 740 }, bounds)).toBe(0);
  });

  it("start is the Arabic right side, end the left side", () => {
    expect(geometricRegionWeight("start", { x: 200, y: 300 }, bounds)).toBe(1);
    expect(geometricRegionWeight("start", { x: 0, y: 300 }, bounds)).toBe(0);
    expect(geometricRegionWeight("end", { x: 0, y: 300 }, bounds)).toBe(1);
    expect(geometricRegionWeight("end", { x: 200, y: 300 }, bounds)).toBe(0);
  });

  it("middle/center plateau in the middle and vanish at the extremes", () => {
    expect(geometricRegionWeight("middle", { x: 100, y: 370 }, bounds)).toBe(1);
    expect(geometricRegionWeight("middle", { x: 100, y: 740 }, bounds)).toBe(0);
    expect(geometricRegionWeight("middle", { x: 100, y: 0 }, bounds)).toBe(0);
    expect(geometricRegionWeight("center", { x: 100, y: 300 }, bounds)).toBe(1);
    expect(geometricRegionWeight("center", { x: 0, y: 300 }, bounds)).toBe(0);
    expect(geometricRegionWeight("center", { x: 200, y: 300 }, bounds)).toBe(0);
  });

  it("inner/outer are complementary around the centre", () => {
    const centre = { x: 100, y: 370 };
    const corner = { x: 0, y: 740 };
    expect(geometricRegionWeight("inner", centre, bounds)).toBe(1);
    expect(geometricRegionWeight("inner", corner, bounds)).toBe(0);
    expect(geometricRegionWeight("outer", corner, bounds)).toBe(1);
    expect(geometricRegionWeight("outer", centre, bounds)).toBe(0);
  });

  it("invalid points/bounds weigh zero", () => {
    expect(geometricRegionWeight("upper", { x: NaN, y: 0 }, bounds)).toBe(0);
    expect(
      geometricRegionWeight("upper", { x: 0, y: 0 }, { minX: 0, minY: 0, maxX: 0, maxY: 10 }),
    ).toBe(0);
  });
});

describe("moveGlyphRegion (P04)", () => {
  it("moves the upper region fully and leaves the baseline exactly unchanged", () => {
    const moved = moveGlyphRegion(glyph, "upper", { x: 0, y: 100 })!;
    const before = outlineNodes(glyph);
    const after = outlineNodes(moved);
    // Baseline anchors (y=0) are untouched, digit for digit.
    expect(after.filter((n) => n.y === 0)).toHaveLength(before.filter((n) => n.y === 0).length);
    // Top of the dot (y=740, weight 1) moved the full delta.
    expect(Math.max(...after.map((n) => n.y))).toBe(840);
  });

  it("zero delta returns the original path; invalid input returns null", () => {
    expect(moveGlyphRegion(glyph, "upper", { x: 0, y: 0 })).toBe(glyph);
    expect(moveGlyphRegion(glyph, "upper", { x: NaN, y: 0 })).toBeNull();
    expect(moveGlyphRegion(glyph, "upper", { x: 5000, y: 0 })).toBeNull();
    expect(moveGlyphRegion("broken", "upper", { x: 10, y: 0 })).toBeNull();
    expect(moveGlyphRegion("", "upper", { x: 10, y: 0 })).toBeNull();
  });

  it("start region drags the right edge without moving the left edge", () => {
    const moved = moveGlyphRegion(glyph, "start", { x: 50, y: 0 })!;
    const after = outlineNodes(moved);
    expect(Math.min(...after.map((n) => n.x))).toBe(0);
    expect(Math.max(...after.map((n) => n.x))).toBe(250);
  });
});

describe("semantic parts via manual contourRoles (P04)", () => {
  const roles = { "0": "body" as const, "1": "counter" as const, "2": "dot" as const };

  it("moves only the labelled contour, leaving the others byte-identical", () => {
    const moved = moveSemanticGlyphPart(glyph, roles, "dot", { x: 30, y: -20 })!;
    expect(moved).toContain("M0 0 L200 0 L200 600 L0 600 Z");
    expect(moved).toContain("M60 240 L140 240 L140 360 L60 360 Z");
    expect(moved).toContain("M100 660 L160 660 L160 720 L100 720 Z");
  });

  it("returns null when the part was never labelled (no fake segmentation)", () => {
    expect(moveSemanticGlyphPart(glyph, roles, "head", { x: 10, y: 0 })).toBeNull();
    expect(moveSemanticGlyphPart(glyph, undefined, "head", { x: 10, y: 0 })).toBeNull();
    expect(semanticPartContourIndices(undefined, "head")).toEqual([]);
  });

  it("zero delta is a no-op and invalid deltas are rejected", () => {
    expect(moveSemanticGlyphPart(glyph, roles, "body", { x: 0, y: 0 })).toBe(glyph);
    expect(moveSemanticGlyphPart(glyph, roles, "body", { x: Infinity, y: 0 })).toBeNull();
    expect(moveSemanticGlyphPart(glyph, roles, "body", { x: 0, y: -9999 })).toBeNull();
  });

  it("handle points sit on their region/part", () => {
    expect(geometricRegionHandlePoint("upper", bounds)).toEqual({ x: 100, y: 740 });
    expect(geometricRegionHandlePoint("start", bounds)).toEqual({ x: 200, y: 370 });
    expect(semanticPartHandlePoint(glyph, roles, "dot")).toEqual({ x: 100, y: 710 });
    expect(semanticPartHandlePoint(glyph, roles, "tail")).toBeNull();
  });
});
