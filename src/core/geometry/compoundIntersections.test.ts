import { describe, expect, it } from "vitest";
import { intersectGeometry } from "./intersections";
import { resolveSnap, DEFAULT_SNAP_SETTINGS } from "../snapping/snap";
import { buildSnapSpatialIndex } from "../snapping/spatialIndex";
import type { Geometry, LineGeometry, PathGeometry } from "./types";

const line = (x1:number,y1:number,x2:number,y2:number):LineGeometry =>
  ({kind:"line",a:{x:x1,y:y1},b:{x:x2,y:y2}});
const curve:PathGeometry={
  kind:"path",closed:false,points:[{x:0,y:0},{x:100,y:0}],
  cubicSegments:[{control1:{x:0,y:100},control2:{x:100,y:100}}],
};

describe("visible compound and cubic intersections",()=>{
  it("does not intersect the invisible chord of a cubic edge",()=>{
    expect(intersectGeometry(curve,line(50,-5,50,5))).toEqual([]);
    expect(intersectGeometry(line(50,-5,50,5),curve)).toEqual([]);
  });

  it("intersects the actual sampled curve at its midpoint instead",()=>{
    for(const [a,b] of [[curve,line(50,70,50,80)],[line(50,70,50,80),curve]] as [Geometry,Geometry][]){
      const hits=intersectGeometry(a,b);
      expect(hits.length).toBeGreaterThan(0);
      for(const hit of hits){
        expect(hit.x).toBeCloseTo(50,8);
        expect(hit.y).toBeCloseTo(75,8);
      }
    }
  });

  it("includes the curved closing edge of a two-anchor closed path",()=>{
    const loop:PathGeometry={...curve,closed:true,cubicSegments:[
      curve.cubicSegments![0]!,
      {control1:{x:100,y:-100},control2:{x:0,y:-100}},
    ]};
    const hits=intersectGeometry(loop,line(50,-80,50,-70));
    expect(hits.length).toBeGreaterThan(0);
    for(const hit of hits)expect(hit.y).toBeCloseTo(-75,8);
  });

  it("intersects both outer boundaries and closed inner rings",()=>{
    const compound:PathGeometry={
      kind:"path",closed:true,points:[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}],
      holes:[[{x:30,y:30},{x:70,y:30},{x:70,y:70},{x:30,y:70}]],
    };
    const cut=line(-10,50,110,50);
    for(const [a,b] of [[compound,cut],[cut,compound]] as [Geometry,Geometry][]){
      expect(intersectGeometry(a,b).map(p=>p.x).sort((x,y)=>x-y)).toEqual([0,30,70,100]);
    }
    expect(intersectGeometry({...compound,closed:false},line(20,50,80,50))).toEqual([]);
  });

  it("resolves the visible curve intersection with spatial indexing enabled",()=>{
    const gridGeometry:Geometry[]=[line(50,70,50,80),...Array.from({length:16},(_,i)=>line(1000+i,1000,1001+i,1001))];
    const objectGeometry:Geometry[]=[curve], gridPoints: {x:number;y:number}[]=[];
    const spatialIndex=buildSnapSpatialIndex(gridPoints,gridGeometry,objectGeometry);
    const result=resolveSnap({cursor:{x:50,y:75},tolerance:1,gridPoints,gridGeometry,objectGeometry,
      settings:DEFAULT_SNAP_SETTINGS,spatialIndex});
    expect(result?.type).toBe("intersection");
    expect(result?.point.x).toBeCloseTo(50,8);
    expect(result?.point.y).toBeCloseTo(75,8);
  });

  it("intersects two curved paths without substituting their chords",()=>{
    const crossing:PathGeometry={kind:"path",closed:false,points:[{x:40,y:60},{x:60,y:90}],
      cubicSegments:[{control1:{x:60,y:60},control2:{x:40,y:90}}]};
    const hits=intersectGeometry(curve,crossing);
    expect(hits.length).toBeGreaterThan(0);
    for(const hit of hits)expect(hit.y).toBeCloseTo(75,8);
  });
});
