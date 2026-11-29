import { describe, expect, it } from "vitest";
import { adjustOutlineRegionWidth, morphOutline } from "./morph";
import { outlineNodes } from "./pathEditor";

const path = "M0.123456789 0.987654321 C12.123456789 20.987654321 40.123456789 30.987654321 60.123456789 40.987654321 L100.123456789 50.987654321 Z";

describe("local outline precision", () => {
  it("keeps protected anchors, handles and transverse coordinates during elongation", () => {
    const original = outlineNodes(path);
    const result = morphOutline(path, "right", 12.5, "gradual", "outer-third");
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes.slice(0, 4)).toEqual(original.slice(0, 4));
    expect(nodes.map(n => n.y)).toEqual(original.map(n => n.y));
    expect(nodes[4]?.x).toBeCloseTo(112.623456789, 10);
  });

  it("keeps protected coordinates and the longitudinal axis during width adjustment", () => {
    const original = outlineNodes(path);
    const result = adjustOutlineRegionWidth(path, "right", 1.3, "outer-third");
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes.slice(0, 4)).toEqual(original.slice(0, 4));
    expect(nodes.map(n => n.x)).toEqual(original.map(n => n.x));
    expect(nodes[4]!.y).toBeGreaterThan(original[4]!.y);
  });

  it("retains distinct anchors when contracting a finely spaced outline", () => {
    const source = "M0 0 L0.00001 0 L0.00002 0 L100 0";
    const result = morphOutline(source, "right", -30, "balanced", "whole");
    expect(result).not.toBeNull();
    const nodes = outlineNodes(result!);
    expect(nodes[1]!.x).toBeGreaterThan(nodes[0]!.x);
    expect(nodes[2]!.x).toBeGreaterThan(nodes[1]!.x);
  });
});
