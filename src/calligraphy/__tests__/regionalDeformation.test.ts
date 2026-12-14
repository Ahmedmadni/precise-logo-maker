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
  it("bounds large displacements and rejects invalid radii", () => {
    const result = deformOutlineRegion(path, {x:50,y:0}, {x:0,y:1000}, 100);
    expect(outlineNodes(result!)[1]?.y).toBeCloseTo(50);
    expect(deformOutlineRegion(path,{x:0,y:0},{x:1,y:1},0)).toBeNull();
    expect(deformOutlineRegion(path,{x:0,y:0},{x:0,y:0},100)).toBe(path);
  });
});
