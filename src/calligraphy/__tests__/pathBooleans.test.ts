import { describe, expect, it } from "vitest";
import { createLettering, type LetteringItem } from "../model";
import { booleanGlyphOperation } from "../pathBooleans";
import { filledGlyphGeometry, geometryArea } from "../bakeUnion";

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
// Two 100x100 squares overlapping by half: union 15000, intersection 5000,
// subtract/exclude/divide faces are exact.
const a = square("a", 0);
const b = square("b", 50);
const areaOf = (item: LetteringItem) => geometryArea(filledGlyphGeometry(item)!);
const run = (op: Parameters<typeof booleanGlyphOperation>[2], items = [a, b], ids = ["a", "b"]) =>
  booleanGlyphOperation(items, ids, op);

describe("P07 boolean path operations", () => {
  it("union merges overlapping glyphs into one editable outline", () => {
    const result = run("union");
    if (!result.ok) throw new Error(result.reason);
    expect(result.outlines).toHaveLength(1);
    expect(areaOf(result.outlines[0]!)).toBeCloseTo(15000, 0);
    expect(result.outlines[0]!.fillRule).toBe("evenodd");
    expect(result.sourceIds).toEqual(["a", "b"]);
    expect(a.pathData).toContain("L100 100");
  });

  it("subtract keeps the first shape minus the rest", () => {
    const result = run("subtract");
    if (!result.ok) throw new Error(result.reason);
    expect(areaOf(result.outlines[0]!)).toBeCloseTo(5000, 0);
    const reversed = run("subtract", [a, b], ["b", "a"]);
    if (!reversed.ok) throw new Error(reversed.reason);
    expect(areaOf(reversed.outlines[0]!)).toBeCloseTo(5000, 0);
    expect(reversed.outlines[0]!.pathData).not.toBe(result.outlines[0]!.pathData);
  });

  it("intersect keeps only the overlap and fails cleanly without one", () => {
    const result = run("intersect");
    if (!result.ok) throw new Error(result.reason);
    expect(areaOf(result.outlines[0]!)).toBeCloseTo(5000, 0);
    const far = square("far", 500);
    expect(run("intersect", [a, far], ["a", "far"]).ok).toBe(false);
  });

  it("exclude (xor) removes the overlap from both shapes", () => {
    const result = run("exclude");
    if (!result.ok) throw new Error(result.reason);
    expect(areaOf(result.outlines[0]!)).toBeCloseTo(10000, 0);
  });

  it("divide splits into arrangement faces", () => {
    const result = run("divide");
    if (!result.ok) throw new Error(result.reason);
    expect(result.outlines).toHaveLength(3);
    const areas = result.outlines.map(areaOf).sort((x, y) => x - y);
    expect(areas[0]).toBeCloseTo(5000, 0);
    expect(areas[2]).toBeCloseTo(5000, 0);
  });

  it("trim keeps the front shape whole and cuts the one behind", () => {
    const result = run("trim");
    if (!result.ok) throw new Error(result.reason);
    expect(result.outlines).toHaveLength(2);
    const areas = result.outlines.map(areaOf).sort((x, y) => x - y);
    expect(areas[0]).toBeCloseTo(5000, 0);
    expect(areas[1]).toBeCloseTo(10000, 0);
  });

  it("compound keeps every contour under even-odd (overlap becomes a hole)", () => {
    const result = run("compound");
    if (!result.ok) throw new Error(result.reason);
    expect(result.outlines).toHaveLength(1);
    expect(result.outlines[0]!.pathData!.match(/M /g)).toHaveLength(2);
    expect(areaOf(result.outlines[0]!)).toBeCloseTo(10000, 0);
  });

  it("preserves counters/holes through union", () => {
    const withHole = square("h", 0, "M0 0 L100 0 L100 100 L0 100 Z M25 25 L25 75 L75 75 L75 25 Z");
    const small = square("s", 200, "M0 0 L40 0 L40 40 L0 40 Z");
    const result = run("union", [withHole, small], ["h", "s"]);
    if (!result.ok) throw new Error(result.reason);
    expect(areaOf(result.outlines[0]!)).toBeCloseTo(10000 - 2500 + 1600, 0);
  });

  it("handles curved (Bézier) outlines", () => {
    const circle = square(
      "c",
      0,
      "M50 0 C78 0 100 22 100 50 C100 78 78 100 50 100 C22 100 0 78 0 50 C0 22 22 0 50 0 Z",
    );
    const result = run("intersect", [circle, b], ["c", "b"]);
    if (!result.ok) throw new Error(result.reason);
    const area = areaOf(result.outlines[0]!);
    expect(area).toBeGreaterThan(3000);
    expect(area).toBeLessThan(4000);
  });

  it("rejects open paths, single selection and stroked glyphs without mutating", () => {
    const open = square("o", 0, "M0 0 L100 0 L100 100");
    expect(run("union", [open, b], ["o", "b"]).ok).toBe(false);
    expect(run("union", [a, b], ["a"]).ok).toBe(false);
    const stroked = { ...a, weight: 4 };
    expect(run("union", [stroked, b], ["a", "b"]).ok).toBe(false);
    expect(run("union", [{ ...a, hidden: true }, b], ["a", "b"]).ok).toBe(false);
  });

  it("survives a self-intersecting (bowtie) outline", () => {
    const bowtie = square("x", 0, "M0 0 L100 100 L100 0 L0 100 Z");
    const result = run("union", [bowtie, b], ["x", "b"]);
    // Either a valid even-odd result or a clean refusal — never a throw.
    if (result.ok) expect(areaOf(result.outlines[0]!)).toBeGreaterThan(0);
  });
});
