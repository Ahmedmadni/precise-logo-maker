import { describe, expect, it } from "vitest";
import { intersectGeometry } from "./intersections";
import { circleCubicIntersections } from "./cubicCircle";
import { resolveSnap, DEFAULT_SNAP_SETTINGS } from "../snapping/snap";
import { buildSnapSpatialIndex } from "../snapping/spatialIndex";
import type { ArcGeometry, CircleGeometry, Geometry, PathGeometry } from "./types";

const arch:PathGeometry={kind:"path",closed:false,points:[{x:0,y:0},{x:100,y:0}],
  cubicSegments:[{control1:{x:0,y:100},control2:{x:100,y:100}}]};
const circle:CircleGeometry={kind:"circle",center:{x:50,y:0},radius:Math.hypot(28.4,63)};

describe("circle/cubic polynomial intersections",()=>{
  it("finds both off-sample crossings on the original cubic in either operand order",()=>{
    for(const [a,b] of [[arch,circle],[circle,arch]] as [Geometry,Geometry][]){
      const hits=intersectGeometry(a,b);
      expect(hits).toHaveLength(2);
      [21.6,78.4].forEach((x,i)=>{
        expect(hits[i]!.x).toBeCloseTo(x,9);
        expect(hits[i]!.y).toBeCloseTo(63,9);
        expect(Math.hypot(hits[i]!.x-50,hits[i]!.y)).toBeCloseTo(circle.radius,9);
      });
    }
  });
  it("retains only crossings on the requested arc span",()=>{
    const arc:ArcGeometry={...circle,kind:"arc",startAngle:0,endAngle:90};
    const hits=intersectGeometry(arc,arch);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.x).toBeCloseTo(78.4,9);
    expect(intersectGeometry(arch,{...arc,startAngle:180,endAngle:270})).toEqual([]);
  });
  it("detects an off-sample tangent without inventing a crossing for a separated circle",()=>{
    const path:PathGeometry={kind:"path",closed:false,points:[{x:0,y:14},{x:100,y:54}],
      cubicSegments:[{control1:{x:100/3,y:-6},control2:{x:200/3,y:22/3}}]};
    const tangent:CircleGeometry={kind:"circle",center:{x:30,y:0},radius:5};
    const hits=intersectGeometry(tangent,path);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.x).toBeCloseTo(30,8);
    expect(hits[0]!.y).toBeCloseTo(5,8);
    expect(intersectGeometry({...tangent,radius:4.9999},path)).toEqual([]);
  });
  it("keeps endpoints and rejects invalid radii",()=>{
    const start={x:0,y:0},end={x:3,y:0},control={control1:{x:1,y:0},control2:{x:2,y:0}};
    const c:CircleGeometry={kind:"circle",center:{x:-1,y:0},radius:1};
    expect(circleCubicIntersections(c,start,control,end)).toEqual([start]);
    expect(circleCubicIntersections({...c,radius:0},start,control,end)).toEqual([]);
    expect(circleCubicIntersections({...c,radius:NaN},start,control,end)).toEqual([]);
  });
  it("retains the exact crossing at high zoom with the spatial index enabled",()=>{
    const gridGeometry:Geometry[]=[circle,...Array.from({length:16},(_,i):Geometry=>({
      kind:"line",a:{x:1000+i,y:1000},b:{x:1001+i,y:1001}
    }))];
    const objectGeometry:Geometry[]=[arch],gridPoints:{x:number;y:number}[]=[];
    const input={cursor:{x:21.6,y:63},tolerance:1e-6,gridPoints,gridGeometry,objectGeometry,settings:DEFAULT_SNAP_SETTINGS};
    const spatialIndex=buildSnapSpatialIndex(gridPoints,gridGeometry,objectGeometry);
    for(const result of [resolveSnap(input),resolveSnap({...input,spatialIndex})]){
      expect(result?.type).toBe("intersection");
      expect(result?.point.x).toBeCloseTo(21.6,9);
      expect(result?.point.y).toBeCloseTo(63,9);
    }
  });
  it("retains straight inner rings in compound paths",()=>{
    const path:PathGeometry={kind:"path",closed:true,points:[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}],
      holes:[[{x:30,y:30},{x:70,y:30},{x:70,y:70},{x:30,y:70}]]};
    const hits=intersectGeometry(path,{kind:"circle",center:{x:50,y:50},radius:25});
    expect(hits).toHaveLength(8);
    for(const p of hits)expect(Math.hypot(p.x-50,p.y-50)).toBeCloseTo(25,9);
  });
});
