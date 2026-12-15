import { describe, expect, it } from "vitest";
import { adjustOutlineThickness, MAX_THICKNESS_AMOUNT, thicknessAmountFromDrag } from "../morph";
import { outlineNodes } from "../pathEditor";

// Outer square 0..200 with a counter 60..140 (wound opposite, as in fonts).
const donut = "M0 0 L200 0 L200 200 L0 200 Z M60 60 L60 140 L140 140 L140 60 Z";
const bounds = (path: string) => {
  const nodes = outlineNodes(path);
  return {
    minX: Math.min(...nodes.map((n) => n.x)),
    maxX: Math.max(...nodes.map((n) => n.x)),
    minY: Math.min(...nodes.map((n) => n.y)),
    maxY: Math.max(...nodes.map((n) => n.y)),
  };
};

describe("geometric glyph thickness", () => {
  it("thickens the whole glyph outward as real geometry", () => {
    const result = adjustOutlineThickness(donut, 20)!;
    expect(result).not.toBeNull();
    const outer = bounds(result);
    // Mitered corners move diagonally; edge midpoints are not present, so
    // the bounding box grows by the full amount on every side.
    expect(outer.minX).toBeCloseTo(-20);
    expect(outer.maxX).toBeCloseTo(220);
    expect(outer.minY).toBeCloseTo(-20);
    expect(outer.maxY).toBeCloseTo(220);
  });

  it("thins the whole glyph inward", () => {
    const result = adjustOutlineThickness(donut, -15)!;
    const outer = bounds(result);
    expect(outer.minX).toBeCloseTo(15);
    expect(outer.maxX).toBeCloseTo(185);
    expect(outer.minY).toBeCloseTo(15);
    expect(outer.maxY).toBeCloseTo(185);
  });

  it("shrinks the counter when thickening and expands it when thinning", () => {
    const thick = outlineNodes(adjustOutlineThickness(donut, 20)!).slice(4);
    expect(Math.min(...thick.map((n) => n.x))).toBeCloseTo(80);
    expect(Math.max(...thick.map((n) => n.x))).toBeCloseTo(120);
    const thin = outlineNodes(adjustOutlineThickness(donut, -10)!).slice(4);
    expect(Math.min(...thin.map((n) => n.x))).toBeCloseTo(50);
    expect(Math.max(...thin.map((n) => n.x))).toBeCloseTo(150);
  });

  it("never collapses a counter shut, even at extreme amounts", () => {
    const result = adjustOutlineThickness(donut, 100_000)!;
    const counter = outlineNodes(result).slice(4);
    const width = Math.max(...counter.map((n) => n.x)) - Math.min(...counter.map((n) => n.x));
    // Capped at 40% of the 80-unit counter per side: 80 - 2*32 = 16 remain.
    expect(width).toBeCloseTo(16);
    expect(width).toBeGreaterThan(0);
    // The outer contour still respects the global per-side clamp.
    expect(bounds(result).maxX).toBeCloseTo(200 + MAX_THICKNESS_AMOUNT);
  });

  it("protects a thin separate contour from vanishing when thinning", () => {
    const bar = "M0 0 L40 0 L40 400 L0 400 Z";
    const result = adjustOutlineThickness(bar, -100)!;
    const b = bounds(result);
    // Capped at 40% of the 40-unit width per side, leaving 8 units.
    expect(b.maxX - b.minX).toBeCloseTo(8);
    expect(b.maxX - b.minX).toBeGreaterThan(0);
  });

  it("applies a smooth regional gradient and leaves distant points exact", () => {
    const path = "M0 0 L100 0 L200 0 L200 100 L0 100 Z";
    const result = adjustOutlineThickness(path, 40, {
      center: { x: 0, y: 0 },
      radius: 200,
    })!;
    const nodes = outlineNodes(result);
    // Centre corner moves the most, the far corner is untouched exactly.
    expect(nodes[0]!.x).toBeLessThan(-20);
    expect(nodes[3]).toMatchObject({ x: 200, y: 100 });
    // A point at half radius moves less than the centre (gradient).
    const mid = Math.hypot(nodes[1]!.x - 100, nodes[1]!.y - 0);
    const centre = Math.hypot(nodes[0]!.x, nodes[0]!.y);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(centre);
    // Higher softness concentrates the effect nearer the centre.
    const soft = outlineNodes(
      adjustOutlineThickness(path, 40, {
        center: { x: 0, y: 0 },
        radius: 200,
        softness: 3,
      })!,
    );
    expect(Math.hypot(soft[1]!.x - 100, soft[1]!.y)).toBeLessThan(mid);
  });

  it("moves Bézier controls with their anchors, preserving curve shape", () => {
    const circle =
      "M100 0 C155 0 200 45 200 100 C200 155 155 200 100 200 " +
      "C45 200 0 155 0 100 C0 45 45 0 100 0 Z";
    const result = adjustOutlineThickness(circle, 25)!;
    const b = bounds(result);
    expect(b.minX).toBeLessThan(-15);
    expect(b.maxX).toBeGreaterThan(215);
    // Coincident seam anchor and its duplicate stay identical (no tear).
    const nodes = outlineNodes(result);
    expect(nodes[0]).toMatchObject({
      x: nodes[nodes.length - 1]!.x,
      y: nodes[nodes.length - 1]!.y,
    });
  });

  it("is a no-op at zero and rejects invalid input", () => {
    expect(adjustOutlineThickness(donut, 0)).toBe(donut);
    expect(adjustOutlineThickness(donut, Number.NaN)).toBeNull();
    expect(adjustOutlineThickness("not a path", 10)).toBeNull();
    expect(adjustOutlineThickness(donut, 10, { center: { x: 0, y: 0 }, radius: 0 })).toBeNull();
    expect(
      adjustOutlineThickness(donut, 10, { center: { x: Number.NaN, y: 0 }, radius: 100 }),
    ).toBeNull();
  });

  it("maps screen drags to clamped thickness amounts", () => {
    expect(thicknessAmountFromDrag({ x: 0, y: 100 }, { x: 0, y: 0 })).toBeCloseTo(35);
    expect(thicknessAmountFromDrag({ x: 100, y: 0 }, { x: 0, y: 100 })).toBe(-60);
    expect(thicknessAmountFromDrag({ x: 0, y: 1000 }, { x: 1000, y: 0 })).toBe(80);
    expect(thicknessAmountFromDrag({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(0);
  });
});
