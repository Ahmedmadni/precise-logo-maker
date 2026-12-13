import { describe, expect, it } from "vitest";
import { bendOutline } from "./morph";
import { outlineNodes } from "./pathEditor";

describe("regional outline bend", () => {
  const path = "M0 0 L50 0 L100 0 L100 20 L0 20 Z";
  it("fixes the protected half and shifts the far end transversely", () => {
    const result = bendOutline(path, "right", 30)!;
    expect(outlineNodes(result).map(p => [p.x,p.y])).toEqual(
      outlineNodes(path).map(p => [p.x,p.y + (p.x === 100 ? 30 : 0)]));
  });
  it("supports opposite and vertical directions", () => {
    expect(outlineNodes(bendOutline(path,"left",-10)!).some(p => p.x === 0 && p.y === -10)).toBe(true);
    expect(outlineNodes(bendOutline(path,"up",10)!).some(p => p.x === 110 && p.y === 20)).toBe(true);
  });
  it("preserves identity and rejects invalid amounts", () => {
    expect(bendOutline(path,"right",0)).toBe(path);
    expect(bendOutline(path,"right",NaN)).toBeNull();
  });
});
