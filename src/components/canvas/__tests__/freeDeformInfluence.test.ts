import { describe, expect, it } from "vitest";
import { createLettering } from "../../../calligraphy/model";
import { glyphPointToWorld } from "../../../calligraphy/pathEditor";
import {
  freeDeformDisplacement,
  freeDeformInfluencePath,
  freeDeformInfluencePoints,
  freeDeformScreenMetrics,
  updateFreeDeformIndicator,
} from "../freeDeformInfluence";

const glyph = {
  ...createLettering(100, 200),
  kind: "outline" as const,
  size: 100,
  unitsPerEm: 1000,
  pathData: "M0 0 L500 0 L500 500 L0 500 Z",
};

describe("free-deform influence indicator geometry", () => {
  it("maps the local radius through glyph size in world units", () => {
    // size 100 / unitsPerEm 1000 = 0.1 world units per font unit,
    // so a 300-unit radius spans 30 world units around the centre.
    const center = glyphPointToWorld(glyph, 0, 0);
    const points = freeDeformInfluencePoints(glyph, center, 300)!;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(60);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(60);
    expect(freeDeformInfluencePath(glyph, center, 300)).toMatch(/^M.*Z$/);
  });

  it("becomes an ellipse under non-uniform scale and follows rotation", () => {
    const scaled = { ...glyph, scaleX: 2, scaleY: 0.5 };
    const center = glyphPointToWorld(scaled, 0, 0);
    const points = freeDeformInfluencePoints(scaled, center, 300)!;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(120);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(30);

    const rotated = { ...scaled, rotation: 90 };
    const rotatedCenter = glyphPointToWorld(rotated, 0, 0);
    const rotatedPoints = freeDeformInfluencePoints(rotated, rotatedCenter, 300)!;
    const rxs = rotatedPoints.map((p) => p.x);
    const rys = rotatedPoints.map((p) => p.y);
    // Rotating the glyph by 90 degrees swaps the ellipse axes.
    expect(Math.max(...rxs) - Math.min(...rxs)).toBeCloseTo(30);
    expect(Math.max(...rys) - Math.min(...rys)).toBeCloseTo(120);
  });

  it("stays finite under skew and rejects invalid radii", () => {
    const skewed = { ...glyph, skewX: 20, skewY: -10 };
    const center = glyphPointToWorld(skewed, 100, 100);
    const points = freeDeformInfluencePoints(skewed, center, 300)!;
    expect(points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(freeDeformInfluencePoints(glyph, center, 0)).toBeNull();
    expect(freeDeformInfluencePoints(glyph, center, Number.NaN)).toBeNull();
    expect(freeDeformInfluencePath(glyph, center, -5)).toBeNull();
  });

  it("reports displacement in glyph-local units, independent of zoom", () => {
    const center = glyphPointToWorld(glyph, 0, 0);
    const current = glyphPointToWorld(glyph, 300, 400);
    const displacement = freeDeformDisplacement(glyph, center, current)!;
    expect(displacement.dx).toBeCloseTo(300);
    expect(displacement.dy).toBeCloseTo(400);
    expect(displacement.magnitude).toBeCloseTo(500);
  });

  it("keeps stroke, dash and label screen-constant across zoom levels", () => {
    const atOne = freeDeformScreenMetrics(1)!;
    const atFour = freeDeformScreenMetrics(4)!;
    const atQuarter = freeDeformScreenMetrics(0.25)!;
    expect(atFour.strokeWidth).toBeCloseTo(atOne.strokeWidth / 4);
    expect(atQuarter.fontSize).toBeCloseTo(atOne.fontSize * 4);
    expect(atFour.dash).toBe("1.5 1");
    expect(freeDeformScreenMetrics(0)).toBeNull();
    expect(freeDeformScreenMetrics(Number.NaN)).toBeNull();
  });
});

describe("free-deform influence indicator state", () => {
  it("shows on hover, fixes the centre while dragging, and hides for touch release", () => {
    const hover = updateFreeDeformIndicator(null, {
      type: "hover",
      glyphId: "g1",
      point: { x: 10, y: 20 },
    })!;
    expect(hover.dragging).toBe(false);

    const dragging = updateFreeDeformIndicator(hover, {
      type: "drag-start",
      glyphId: "g1",
      point: { x: 10, y: 20 },
    })!;
    const moved = updateFreeDeformIndicator(dragging, {
      type: "drag-move",
      point: { x: 60, y: 90 },
    })!;
    expect(moved.center).toEqual({ x: 10, y: 20 });
    expect(moved.current).toEqual({ x: 60, y: 90 });

    // Hover updates must not steal the indicator mid-drag.
    expect(
      updateFreeDeformIndicator(moved, { type: "hover", glyphId: "g2", point: { x: 0, y: 0 } }),
    ).toBe(moved);

    // Touch release hides it; mouse release falls back to hover.
    expect(
      updateFreeDeformIndicator(moved, { type: "drag-end", glyphId: null, point: null }),
    ).toBeNull();
    const backToHover = updateFreeDeformIndicator(moved, {
      type: "drag-end",
      glyphId: "g1",
      point: { x: 60, y: 90 },
    })!;
    expect(backToHover).toEqual({
      glyphId: "g1",
      center: { x: 60, y: 90 },
      current: { x: 60, y: 90 },
      dragging: false,
    });
  });

  it("hides on cancel, selection change, mode exit and leaving the glyph", () => {
    const dragging = updateFreeDeformIndicator(null, {
      type: "drag-start",
      glyphId: "g1",
      point: { x: 1, y: 2 },
    });
    expect(updateFreeDeformIndicator(dragging, { type: "cancel" })).toBeNull();
    expect(updateFreeDeformIndicator(dragging, { type: "selection-change" })).toBeNull();
    expect(updateFreeDeformIndicator(dragging, { type: "mode-exit" })).toBeNull();
    expect(
      updateFreeDeformIndicator(dragging, { type: "hover", glyphId: null, point: { x: 0, y: 0 } }),
    ).toBe(dragging);
    const hover = updateFreeDeformIndicator(null, {
      type: "hover",
      glyphId: "g1",
      point: { x: 1, y: 2 },
    });
    expect(
      updateFreeDeformIndicator(hover, { type: "hover", glyphId: null, point: { x: 0, y: 0 } }),
    ).toBeNull();
  });
});
