import { describe, expect, it } from "vitest";
import { glyphTransformHandles, nearestGlyphHandle } from "../GlyphTransformHandles";
import { createLettering } from "../../../calligraphy/model";

describe("touch glyph transform handles", () => {
  const glyph = {
    ...createLettering(100, 200), kind: "outline" as const, size: 100, unitsPerEm: 1000,
    pathData: "M0 0 L100 0 L100 200 L0 200 Z",
  };
  it("places stretch grips on the actual rotated glyph axes", () => {
    const handles = glyphTransformHandles(glyph);
    const right = handles.find((h) => h.edge === "right")!;
    const left = handles.find((h) => h.edge === "left")!;
    const top = handles.find((h) => h.edge === "top")!;
    const bottom = handles.find((h) => h.edge === "bottom")!;
    const rotate = handles.find((h) => h.edge === "rotate")!;
    expect(handles).toHaveLength(13);
    const extend = handles.find((h) => h.edge === "extend")!;
    expect(extend.axis).toBe("extend");
    expect(extend.x).toBeGreaterThan(right.x);
    const extendLeft = handles.find((h) => h.edge === "extend-left")!;
    expect(extendLeft.axis).toBe("extend");
    expect(extendLeft.side).toBe(-1);
    expect(extendLeft.x).toBeLessThan(left.x);
    const up = handles.find((h) => h.edge === "extend-up")!;
    const down = handles.find((h) => h.edge === "extend-down")!;
    expect(up.axis).toBe("extendY");
    expect(down.axis).toBe("extendY");
    expect(up.side).toBe(1);
    expect(down.side).toBe(-1);
    expect(up.y).toBeLessThan(rotate.y);
    expect(down.y).toBeGreaterThan(bottom.y);
    expect(right.x).toBeGreaterThan(left.x);
    expect(top.y).toBeLessThan(bottom.y);
    expect(rotate.y).toBeLessThan(top.y);
  });
  it("places bend grips beyond the regional stretch grips", () => {
    const handles = glyphTransformHandles(glyph);
    const get = (edge: string) => handles.find(h => h.edge === edge)!;
    expect(get("bend-right").axis).toBe("bendX");
    expect(get("bend-left").side).toBe(-1);
    expect(get("bend-right").x).toBeGreaterThan(get("extend").x);
    expect(get("bend-left").x).toBeLessThan(get("extend-left").x);
    expect(get("bend-up").axis).toBe("bendY");
    expect(get("bend-up").y).toBeLessThan(get("extend-up").y);
    expect(get("bend-down").y).toBeGreaterThan(get("extend-down").y);
  });
  it("selects the closest grip even when touch targets overlap at low zoom", () => {
    const handles = glyphTransformHandles(glyph);
    for (const zoom of [0.25, 0.5, 1, 2]) {
      for (const handle of handles) {
        expect(nearestGlyphHandle(handles, handle, zoom)?.edge).toBe(handle.edge);
      }
    }
    expect(nearestGlyphHandle(handles, { x: -10000, y: -10000 }, 1)).toBeUndefined();
    expect(nearestGlyphHandle(handles, { x: 0, y: 0 }, 0)).toBeUndefined();
  });
  it("P06: touch reaches a handle from farther than mouse, visual size unchanged", () => {
    const handles = [{ edge: "right" as const, x: 0, y: 0, axis: "scaleX" as const, side: 1 }];
    // 25 screen px away at zoom 1: inside the 28px touch radius,
    // outside the 22px mouse radius.
    expect(nearestGlyphHandle(handles, { x: 25, y: 0 }, 1, "touch")?.edge).toBe("right");
    expect(nearestGlyphHandle(handles, { x: 25, y: 0 }, 1, "mouse")).toBeUndefined();
    expect(nearestGlyphHandle(handles, { x: 25, y: 0 }, 1, "pen")).toBeUndefined();
    // Screen-constant at any zoom: 25px at zoom 2 is 12.5 world units,
    // and at zoom 0.5 it is 50 world units.
    expect(nearestGlyphHandle(handles, { x: 12.5, y: 0 }, 2, "touch")?.edge).toBe("right");
    expect(nearestGlyphHandle(handles, { x: 12.5, y: 0 }, 2, "mouse")).toBeUndefined();
    expect(nearestGlyphHandle(handles, { x: 50, y: 0 }, 0.5, "touch")?.edge).toBe("right");
    expect(nearestGlyphHandle(handles, { x: 50, y: 0 }, 0.5, "mouse")).toBeUndefined();
  });
  it("does not show invalid transforms for text drafts or missing outlines", () => {
    expect(glyphTransformHandles(createLettering(0, 0))).toEqual([]);
    expect(glyphTransformHandles({ ...glyph, pathData: "" })).toEqual([]);
  });
});
