import { describe, expect, it } from "vitest";
import { rootsOnUnitInterval } from "./bernstein";

describe("Bernstein endpoint roots", () => {
  it("does not replace a near-endpoint crossing with the endpoint", () => {
    const roots = rootsOnUnitInterval([-1e-15, 1]);
    expect(roots).toHaveLength(1);
    expect(roots[0]).toBeGreaterThan(0);
    expect(Math.abs(roots[0]! - 1e-15)).toBeLessThan(1e-18);
  });
  it("preserves an exact endpoint root", () => {
    expect(rootsOnUnitInterval([0, 1])).toEqual([0]);
  });
});
