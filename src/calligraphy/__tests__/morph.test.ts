import { describe, expect, it, vi } from "vitest";
import { createLettering, letteringSvg } from "../model";
import { bendOutline, morphOutline, morphGlyphPixels, centerLetteringAt, letteringGroupBounds, precisePathBounds, preciseGlyphBounds } from "../morph";
import { glyphPointToWorld, outlineNodes } from "../pathEditor";
import * as pathEditor from "../pathEditor";
import { glyphMorphPatch } from "../morphJoinAnchors";

const glyph = {
  ...createLettering(100, 200),
  kind: "outline" as const, pathData: "M0 0 Q20 55 100 0 C120 -15 150 10 180 50 Z",
  unitsPerEm: 1000, size: 200, groupId: "group1",
};

describe("real vector glyph deformation", () => {
  it("extends a glyph's rightmost curve without moving its left joining point", () => {
    const morphed = morphGlyphPixels(glyph, "right", 40)!;
    const points = outlineNodes(morphed);
    const original = outlineNodes(glyph.pathData);
    expect(points[0]?.x).toBe(original[0]?.x);
    expect(Math.max(...points.map((p) => p.x))).toBeGreaterThan(Math.max(...original.map((p) => p.x)));
    const exported = letteringSvg({ ...glyph, pathData: morphed });
    expect(exported).toContain("<path");
    expect(exported).not.toContain("<text");
  });
  it("keeps contours closed and supports upward, left and downward extensions", () => {
    for (const direction of ["left", "up", "down"] as const) {
      const changed = morphOutline(glyph.pathData, direction, 40);
      expect(changed).toContain("Z");
      expect(outlineNodes(changed!).length).toBe(outlineNodes(glyph.pathData).length);
    }
  });
  it("rejects invalid values and leaves original path unchanged on zero extension", () => {
    expect(morphOutline(glyph.pathData, "right", Number.NaN)).toBeNull();
    expect(morphOutline("M0 0 L0 0 Z", "right", 100)).toBeNull();
    expect(morphOutline(glyph.pathData, "right", 0)).toBe(glyph.pathData);
  });
  it("restores a new glyph run to the previous visual center", () => {
    const previous = letteringGroupBounds([glyph])!;
    const moved = centerLetteringAt([{ ...glyph, x: 360, y: 440 }], {
      x: previous.x + previous.width / 2, y: previous.y + previous.height / 2,
    });
    const bounds = letteringGroupBounds(moved)!;
    expect(bounds.x + bounds.width / 2).toBeCloseTo(previous.x + previous.width / 2, 5);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(previous.y + previous.height / 2, 5);
  });
});

describe("scale-relative glyph bounds",()=>{
  it("retains interior extrema of very small quadratic and cubic outlines",()=>{
    const world=(x:number,y:number)=>({x:x*1e-12,y:y*1e-12});
    const quadratic=precisePathBounds("M0 0 Q10 20 20 0",world)!;
    const cubic=precisePathBounds("M0 0 C5 20 15 20 20 0",world)!;
    expect(quadratic.height/1e-12).toBeCloseTo(10,10);
    expect(cubic.height/1e-12).toBeCloseTo(15,10);
  });
  it("keeps dimensions invariant under translation at a large coordinate offset",()=>{
    const path="M0 0 C5 20 15 20 20 0";
    const base=precisePathBounds(path,(x,y)=>({x,y}))!;
    const translated=precisePathBounds(path,(x,y)=>({x:x+1e12,y:y-1e12}))!;
    expect(translated.width).toBeCloseTo(base.width,4);
    expect(translated.height).toBeCloseTo(base.height,4);
    expect(translated.y).toBe(-1e12);
  });
  it("includes a cubic extremum near its starting endpoint",()=>{
    const bounds=precisePathBounds("M0 0 C1 -0.00001 2 1 3 2",(x,y)=>({x,y}))!;
    expect(bounds.y).toBeLessThan(0);
    // Independently evaluated from the cubic derivative at high precision.
    expect(bounds.y / 1e-11).toBeCloseTo(-7.49986250267182086,12);
  });
});

describe("stretch distance under glyph affine transforms",()=>{
  const pathData="M0 0 L200 0 L200 200 L0 200 Z";
  for(const direction of ["right","left","up","down"] as const){
    it(`applies the requested canvas distance along the local ${direction} axis`,()=>{
      const item={...glyph,pathData,scaleX:-1.4,scaleY:0.8,skewX:25,skewY:-32,rotation:41};
      const horizontal=direction==="right"||direction==="left";
      const positive=direction==="right"||direction==="up";
      const original={x:horizontal&&positive?200:0,y:!horizontal&&positive?200:0};
      const index=outlineNodes(pathData).findIndex(p=>p.x===original.x&&p.y===original.y);
      const changed=morphGlyphPixels(item,direction,10,"balanced","whole");
      expect(changed).not.toBeNull();
      const point=outlineNodes(changed!)[index]!;
      const before=glyphPointToWorld(item,original.x,original.y);
      const after=glyphPointToWorld(item,point.x,point.y);
      expect(Math.hypot(after.x-before.x,after.y-before.y)).toBeCloseTo(10,9);
      const base=horizontal?{x:positive?0:200,y:0}:{x:0,y:positive?0:200};
      const baseIndex=outlineNodes(pathData).findIndex(p=>p.x===base.x&&p.y===base.y);
      expect(outlineNodes(changed!)[baseIndex]).toMatchObject(base);
    });
  }
  it("rejects a collapsed or nonfinite scale",()=>{
    expect(morphGlyphPixels({...glyph,pathData,scaleX:0},"right",10)).toBeNull();
    expect(morphGlyphPixels({...glyph,pathData,scaleY:Infinity},"up",10)).toBeNull();
  });
});

describe("manual join anchors follow a morphed outline",()=>{
  it("moves the far joining anchor while preserving the protected base and the original glyph",()=>{
    const item={...glyph,pathData:"M0 0 L100 0 L100 20 L0 20 Z",
      joinAnchors:{entry:{x:100,y:10},exit:{x:0,y:10}}};
    const path=morphOutline(item.pathData,"right",50,"gradual","whole")!;
    const patch=glyphMorphPatch(item,path)!;
    expect(patch.joinAnchors?.entry).toEqual({x:150,y:10});
    expect(patch.joinAnchors?.exit).toEqual(item.joinAnchors.exit);
    expect(item.joinAnchors.entry).toEqual({x:100,y:10});
    expect(patch.pathData).toBe(path);
  });
  it("tracks the original cubic parameter rather than snapping to another contour",()=>{
    const t=0.37,u=1-t;
    const item={...glyph,pathData:"M0 0 C20 100 80 100 100 0 Z",
      joinAnchors:{entry:{x:3*u*u*t*20+3*u*t*t*80+t*t*t*100,y:300*u*t}}};
    const path=morphOutline(item.pathData,"right",40,"gradual","whole")!;
    const nodes=outlineNodes(path);
    const expected=u*u*u*nodes[0]!.x+3*u*u*t*nodes[1]!.x+3*u*t*t*nodes[2]!.x+t*t*t*nodes[3]!.x;
    const patch=glyphMorphPatch(item,path)!;
    expect(patch.joinAnchors?.entry?.x).toBeCloseTo(expected,9);
    expect(patch.joinAnchors?.entry?.y).toBeCloseTo(item.joinAnchors.entry.y,9);
  });
  it("preserves deliberate manual offsets and the neutral preview",()=>{
    const item={...glyph,pathData:"M0 0 L100 0 L100 20 L0 20 Z",joinAnchors:{entry:{x:105,y:10}}};
    const patch=glyphMorphPatch(item,morphOutline(item.pathData,"right",50)!)!;
    expect(patch.joinAnchors?.entry).toEqual({x:155,y:10});
    const neutral=glyphMorphPatch(item,item.pathData)!;
    expect(neutral.joinAnchors).toBe(item.joinAnchors);
    expect(glyphMorphPatch(item,"M0 0 L5 0")).toBeNull();
  });
});

describe("weak glyph bounds cache",()=>{
  it("reuses exact bounds for repeated geometry queries and invalidates edits",()=>{
    const item={...glyph};
    const parse=vi.spyOn(pathEditor,"parseOutline");
    try{
      const first=preciseGlyphBounds(item)!;
      const calls=parse.mock.calls.length;
      expect(calls).toBeGreaterThan(0);
      expect(preciseGlyphBounds(item)).toEqual(first);
      expect(parse.mock.calls.length).toBe(calls);
      first.width=-1;
      expect(preciseGlyphBounds(item)!.width).toBeGreaterThan(0);
      item.rotation=32;
      const expected=precisePathBounds(item.pathData,(x,y)=>glyphPointToWorld(item,x,y));
      expect(preciseGlyphBounds(item)).toEqual(expected);
      item.pathData="M0 0 L10 0 L10 10 Z";
      expect(preciseGlyphBounds(item)).toEqual(precisePathBounds(item.pathData,(x,y)=>glyphPointToWorld(item,x,y)));
    }finally{parse.mockRestore();}
  });
  it("handles invalid paths and independent immutable snapshots",()=>{
    const invalid={...glyph,pathData:"invalid"};
    expect(preciseGlyphBounds(invalid)).toBeNull();
    expect(preciseGlyphBounds(invalid)).toBeNull();
    const moved={...glyph,x:glyph.x+50};
    expect(preciseGlyphBounds(moved)!.x-preciseGlyphBounds(glyph)!.x).toBeCloseTo(50,9);
  });
});

 describe("selectable bend regions", () => {
  it("protects the inner two thirds in tip mode and preserves the default half mode", () => {
    const path = "M0 0 L50 0 L60 0 L100 0 Z";
    const tip = outlineNodes(bendOutline(path, "right", 20, "outer-third")!);
    expect(tip[2]?.y).toBe(0);
    expect(tip[3]?.y).toBe(20);
    expect(bendOutline(path, "right", 20)).toBe(bendOutline(path, "right", 20, "outer-half"));
    expect(outlineNodes(bendOutline(path, "right", 20, "whole")!)[1]?.y).toBeCloseTo(5);
  });
});
