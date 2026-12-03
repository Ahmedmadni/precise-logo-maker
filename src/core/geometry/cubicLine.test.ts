import { describe, expect, it } from "vitest";
import { intersectGeometry } from "./intersections";
import { lineCubicIntersections } from "./cubicLine";
import { resolveSnap, DEFAULT_SNAP_SETTINGS } from "../snapping/snap";
import { buildSnapSpatialIndex } from "../snapping/spatialIndex";
import type { Geometry, LineGeometry, PathGeometry } from "./types";

const line=(x1:number,y1:number,x2:number,y2:number):LineGeometry=>({kind:"line",a:{x:x1,y:y1},b:{x:x2,y:y2}});
const arch:PathGeometry={kind:"path",closed:false,points:[{x:0,y:0},{x:100,y:0}],
  cubicSegments:[{control1:{x:0,y:100},control2:{x:100,y:100}}]};

describe("line/cubic polynomial intersections",()=>{
  it("recovers a crossing between the old subdivision samples in both operand orders",()=>{
    const cut=line(21.6,50,21.6,80);
    for(const [a,b] of [[arch,cut],[cut,arch]] as [Geometry,Geometry][]){
      const hits=intersectGeometry(a,b);
      expect(hits).toHaveLength(1);
      expect(hits[0]!.x).toBeCloseTo(21.6,10);
      expect(hits[0]!.y).toBeCloseTo(63,10);
    }
  });
  it("finds a tangent with no sign change away from a subdivision boundary",()=>{
    const path:PathGeometry={kind:"path",closed:false,points:[{x:0,y:9},{x:100,y:49}],
      cubicSegments:[{control1:{x:100/3,y:-11},control2:{x:200/3,y:7/3}}]};
    const hits=intersectGeometry(path,line(0,0,100,0));
    expect(hits).toHaveLength(1);
    expect(hits[0]!.x).toBeCloseTo(30,10);
    expect(hits[0]!.y).toBeCloseTo(0,10);
    expect(intersectGeometry(path,line(0,-0.0001,100,-0.0001))).toEqual([]);
  });
  it("finds three isolated roots in curve parameter order",()=>{
    const path:PathGeometry={kind:"path",closed:false,points:[{x:0,y:-0.08},{x:1,y:0.08}],
      cubicSegments:[{control1:{x:1/3,y:0.14},control2:{x:2/3,y:-0.14}}]};
    const hits=intersectGeometry(path,line(-1,0,2,0));
    expect(hits).toHaveLength(3);
    [0.2,0.5,0.8].forEach((x,i)=>expect(hits[i]!.x).toBeCloseTo(x,10));
  });
  it("rejects intersections outside the finite segment",()=>{
    expect(intersectGeometry(arch,line(21.6,0,21.6,50))).toEqual([]);
  });
  it("does not invent isolated intersections for coincident or zero length lines",()=>{
    const a={x:0,y:0},b={x:3,y:0},controls={control1:{x:1,y:0},control2:{x:2,y:0}};
    expect(lineCubicIntersections(line(0,0,3,0),a,controls,b)).toEqual([]);
    expect(lineCubicIntersections(line(1,0,1,0),a,controls,b)).toEqual([]);
  });
  it("retains an off-sample exact intersection at high zoom with and without the index",()=>{
    const gridGeometry:Geometry[]=[line(21.6,50,21.6,80),...Array.from({length:16},(_,i)=>line(1000+i,1000,1001+i,1001))];
    const objectGeometry:Geometry[]=[arch],gridPoints:{x:number;y:number}[]=[];
    const input={cursor:{x:21.6,y:63},tolerance:1e-6,gridPoints,gridGeometry,objectGeometry,settings:DEFAULT_SNAP_SETTINGS};
    const spatialIndex=buildSnapSpatialIndex(gridPoints,gridGeometry,objectGeometry);
    for(const result of [resolveSnap(input),resolveSnap({...input,spatialIndex})]){
      expect(result?.type).toBe("intersection");
      expect(result?.point.x).toBeCloseTo(21.6,10);
      expect(result?.point.y).toBeCloseTo(63,10);
    }
  });
});
