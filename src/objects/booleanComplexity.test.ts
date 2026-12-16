import { describe, expect, it } from "vitest";
import { booleanGeometryChecked } from "./boolean";
import type { PathGeometry } from "../core/geometry/types";

const rect = (x: number, y: number, w: number, h: number): PathGeometry => ({
  kind: "path", closed: true,
  points: [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}],
});

describe("pathfinder complexity budget", () => {
  it("rejects a large cumulative input before polygon clipping", () => {
    const dense = (x: number): PathGeometry => ({
      kind: "path", closed: true,
      points: Array.from({length: 40000}, (_,i) => ({
        x: x + 20 * Math.cos(2 * Math.PI * i / 40000),
        y: 20 * Math.sin(2 * Math.PI * i / 40000),
      })),
    });
    const shapes=[dense(0),dense(100),dense(200)];
    const start=performance.now();
    expect(booleanGeometryChecked(shapes,"union"))
      .toEqual({ok:false,reason:"complexity"});
    // P19: rejection is a cheap raw-count pre-check, not a conversion of
    // all 120k points, so it must stay far inside the default timeout
    // even when the full suite runs in parallel.
    expect(performance.now()-start).toBeLessThan(1000);
  });

  it("preserves ordinary compound holes within the supported output budget", () => {
    const result = booleanGeometryChecked([rect(0,0,100,100),rect(20,20,60,60)],"subtract");
    if(!result.ok) throw Error(result.reason);
    expect(result.parts).toHaveLength(1);
    expect(result.parts[0]?.closed).toBe(true);
    expect(result.parts[0]?.holes).toHaveLength(1);
    expect(result.parts[0]?.points).toHaveLength(4);
  });

  it("still returns separate components for disjoint filled paths", () => {
    const result = booleanGeometryChecked([rect(0,0,10,10),rect(20,0,10,10)],"union");
    if(!result.ok) throw Error(result.reason);
    expect(result.parts).toHaveLength(2);
  });
});
