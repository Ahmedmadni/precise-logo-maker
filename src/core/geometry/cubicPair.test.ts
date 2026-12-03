import { describe, expect, it } from "vitest";
import { cubicCubicIntersections, type Cubic } from "./cubicPair";
import { intersectGeometry } from "./intersections";
import { resolveSnap, DEFAULT_SNAP_SETTINGS } from "../snapping/snap";
import { buildSnapSpatialIndex } from "../snapping/spatialIndex";
import type { Geometry, PathGeometry } from "./types";

const path=(c:Cubic):PathGeometry=>({kind:"path",closed:false,points:[c[0],c[3]],
  cubicSegments:[{control1:c[1],control2:c[2]}]});
const arch:Cubic=[{x:0,y:0},{x:0,y:100},{x:100,y:100},{x:100,y:0}];
const crossing:Cubic=[{x:15,y:40},{x:35,y:50},{x:8.2,y:76},{x:28.2,y:86}];

describe("adaptive cubic pair intersections",()=>{
  it("refines an off-sample crossing on both original cubic curves",()=>{
    for(const [a,b] of [[arch,crossing],[crossing,arch]] as [Cubic,Cubic][]){
      const hits=cubicCubicIntersections(a,b);
      expect(hits).toHaveLength(1);
      expect(hits[0]!.x).toBeCloseTo(21.6,8);
      expect(hits[0]!.y).toBeCloseTo(63,8);
    }
  });
  it("retains multiple distinct crossings in curve parameter order",()=>{
    const a:Cubic=[{x:0,y:0},{x:100/3,y:0},{x:200/3,y:10/3},{x:100,y:10}];
    const b:Cubic=[{x:0,y:-0.08},{x:100/3,y:0.14},{x:200/3,y:10/3-0.14},{x:100,y:10.08}];
    for(const hits of [cubicCubicIntersections(a,b),cubicCubicIntersections(b,a)]){
      expect(hits).toHaveLength(3);
      [20,50,80].forEach((x,i)=>{expect(hits[i]!.x).toBeCloseTo(x,6);expect(hits[i]!.y).toBeCloseTo(10*(x/100)**2,6);});
    }
    // Near-parallel, but strictly separated control hulls must not invent hits.
    const shifted=a.map(p=>({x:p.x,y:p.y+0.0001})) as unknown as Cubic;
    expect(cubicCubicIntersections(a,shifted)).toEqual([]);
    expect(cubicCubicIntersections(shifted,a)).toEqual([]);
  });
  it("does not report disjoint curves or coincident reversed spans",()=>{
    const shifted=arch.map(p=>({x:p.x,y:p.y+101})) as unknown as Cubic;
    const reverse=[arch[3],arch[2],arch[1],arch[0]] as const;
    expect(cubicCubicIntersections(arch,shifted)).toEqual([]);
    expect(cubicCubicIntersections(arch,arch)).toEqual([]);
    expect(cubicCubicIntersections(arch,reverse)).toEqual([]);
  });
  it("preserves a crossing at shared endpoints",()=>{
    const other:Cubic=[{x:100,y:0},{x:110,y:-10},{x:120,y:-10},{x:130,y:-20}];
    const hits=cubicCubicIntersections(arch,other);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.x).toBeCloseTo(100,9);
    expect(hits[0]!.y).toBeCloseTo(0,9);
  });
  it("uses the polynomial solver for straight path edges against cubic edges",()=>{
    const straight:PathGeometry={kind:"path",closed:false,points:[{x:21.6,y:50},{x:21.6,y:80}]};
    const hits=intersectGeometry(path(arch),straight);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.y).toBeCloseTo(63,9);
  });
  it("retains an off-sample cubic crossing with spatial indexing at high zoom",()=>{
    const gridGeometry:Geometry[]=[path(crossing),...Array.from({length:16},(_,i):Geometry=>({
      kind:"line",a:{x:1000+i,y:1000},b:{x:1001+i,y:1001}
    }))];
    const objectGeometry:Geometry[]=[path(arch)],gridPoints:{x:number;y:number}[]=[];
    const input={cursor:{x:21.6,y:63},tolerance:1e-6,gridPoints,gridGeometry,objectGeometry,settings:DEFAULT_SNAP_SETTINGS};
    const spatialIndex=buildSnapSpatialIndex(gridPoints,gridGeometry,objectGeometry);
    for(const result of [resolveSnap(input),resolveSnap({...input,spatialIndex})]){
      expect(result?.type).toBe("intersection");
      expect(result?.point.x).toBeCloseTo(21.6,8);
      expect(result?.point.y).toBeCloseTo(63,8);
    }
  });
});
