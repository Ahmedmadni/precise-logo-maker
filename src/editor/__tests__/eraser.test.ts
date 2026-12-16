import { describe, expect, it } from "vitest";
import { DEFAULT_STYLE, IDENTITY_TRANSFORM, type VectorObject } from "../../core/geometry/types";
import { eraserHits } from "../eraser";

const object = (patch: Partial<VectorObject>): VectorObject => ({
  id: "a",
  name: "stroke",
  type: "path",
  geometry: {
    kind: "path",
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 0, y: 40 },
    ],
  },
  transform: IDENTITY_TRANSFORM,
  style: { ...DEFAULT_STYLE, fill: "#111827", stroke: "none", strokeWidth: 0 },
  layerId: "shapes",
  visible: true,
  locked: false,
  ...patch,
});

describe("brush eraser hits", () => {
  it("erases a filled stroke touched from its middle", () => {
    expect(eraserHits([object({})], { x: 50, y: 20 }, 5)).toEqual(["a"]);
  });

  it("erases near the outline within the eraser radius", () => {
    expect(eraserHits([object({})], { x: 50, y: 46 }, 8)).toEqual(["a"]);
    expect(eraserHits([object({})], { x: 50, y: 60 }, 8)).toEqual([]);
  });

  it("never erases locked, hidden or guide objects", () => {
    const objects = [
      object({ id: "locked", locked: true }),
      object({ id: "hidden", visible: false }),
      object({ id: "guide", guide: true }),
    ];
    expect(eraserHits(objects, { x: 50, y: 20 }, 10)).toEqual([]);
  });

  it("rejects invalid input", () => {
    expect(eraserHits([object({})], { x: Number.NaN, y: 0 }, 5)).toEqual([]);
    expect(eraserHits([object({})], { x: 50, y: 20 }, 0)).toEqual([]);
  });
});
