import { describe, expect, it } from "vitest";
import { deformOutlineRegion } from "../morph";
import { outlineNodes } from "../pathEditor";

describe("radial outline deformation", () => {
  const path = "M0 0 L50 0 L100 0 L150 0 Z";
  it("moves the center and preserves points outside the radius", () => {
    const result = deformOutlineRegion(path, {x:50,y:0}, {x:0,y:20}, 100);
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes[0]?.y).toBeCloseTo(10);
    expect(nodes[1]?.y).toBeCloseTo(20);
    expect(nodes[2]?.y).toBeCloseTo(10);
    expect(nodes[3]?.y).toBe(0);
  });
  it("scales displacement by strength and clamps it", () => {
    const half = deformOutlineRegion(path, { x: 50, y: 0 }, { x: 0, y: 20 }, 100, {
      strength: 0.5,
    });
    expect(outlineNodes(half!)[1]?.y).toBeCloseTo(10);
    const none = deformOutlineRegion(path, { x: 50, y: 0 }, { x: 0, y: 20 }, 100, {
      strength: 0,
    });
    expect(none).toBe(path);
    // Strength above the cap still respects the foldover displacement limit.
    const capped = deformOutlineRegion(path, { x: 50, y: 0 }, { x: 0, y: 1000 }, 100, {
      strength: 99,
    });
    expect(outlineNodes(capped!)[1]?.y).toBeCloseTo(50);
  });
  it("concentrates or spreads the effect with the falloff exponent", () => {
    const soft = deformOutlineRegion(path, { x: 50, y: 0 }, { x: 0, y: 20 }, 100, {
      falloff: 2,
    });
    const spread = deformOutlineRegion(path, { x: 50, y: 0 }, { x: 0, y: 20 }, 100, {
      falloff: 0.5,
    });
    // Centre moves fully either way; the mid-radius point moves less with a
    // softer (higher-exponent) falloff and more with a spread falloff.
    expect(outlineNodes(soft!)[1]?.y).toBeCloseTo(20);
    expect(outlineNodes(soft!)[0]?.y).toBeCloseTo(5);
    expect(outlineNodes(spread!)[0]?.y).toBeGreaterThan(10);
    expect(outlineNodes(spread!)[3]?.y).toBe(0);
    const invalid = deformOutlineRegion(path, { x: 50, y: 0 }, { x: 0, y: 20 }, 100, {
      strength: Number.NaN,
      falloff: Number.NaN,
    });
    expect(outlineNodes(invalid!)[1]?.y).toBeCloseTo(20);
  });
  it("bounds large displacements and rejects invalid radii", () => {
    const result = deformOutlineRegion(path, {x:50,y:0}, {x:0,y:1000}, 100);
    expect(outlineNodes(result!)[1]?.y).toBeCloseTo(50);
    expect(deformOutlineRegion(path,{x:0,y:0},{x:1,y:1},0)).toBeNull();
    expect(deformOutlineRegion(path,{x:0,y:0},{x:0,y:0},100)).toBe(path);
  });
});
