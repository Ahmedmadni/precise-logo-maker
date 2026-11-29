import { describe, expect, it } from "vitest";
import { moveLinkedCubicControl } from "./handleCoupling";
import { outlineNodes } from "./pathEditor";

const d = "M0 0 C1 1 8 4 10 0 C12 -4 18 3 20 0 M30.123456 4.654321 L31.987654 5.123456 Z";

describe("linked cubic precision regressions", () => {
  it("collapses both symmetric handles when dragged onto their common anchor", () => {
    const result = moveLinkedCubicControl(d, 4, 10, 0, "symmetric");
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes[2]).toMatchObject({ x: 10, y: 0 });
    expect(nodes[4]).toMatchObject({ x: 10, y: 0 });
  });

  it("retains opposite handle length when a smooth handle has no direction", () => {
    const result = moveLinkedCubicControl(d, 4, 10, 0, "smooth");
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes[2]).toMatchObject({ x: 8, y: 4 });
    expect(nodes[4]).toMatchObject({ x: 10, y: 0 });
  });

  it("preserves all untouched coordinates, including detached contour detail", () => {
    const result = moveLinkedCubicControl(d, 4, 12.123456, -3.987654, "symmetric");
    expect(result).not.toBeNull();
    const before = outlineNodes(d);
    const after = outlineNodes(result!);
    expect(after.filter(n => n.id !== 2 && n.id !== 4))
      .toEqual(before.filter(n => n.id !== 2 && n.id !== 4));
    expect(after[2]?.x).toBeCloseTo(7.876544, 10);
    expect(after[2]?.y).toBeCloseTo(3.987654, 10);
    expect(after[4]?.x).toBeCloseTo(12.123456, 10);
  });

  it("collapses both handles at an explicitly closed cubic seam", () => {
    const result = moveLinkedCubicControl("M0 0 C1 2 3 4 5 6 C7 8 -1 -2 0 0 Z", 1, 0, 0, "symmetric");
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes[1]).toMatchObject({ x: 0, y: 0 });
    expect(nodes[5]).toMatchObject({ x: 0, y: 0 });
  });
});
