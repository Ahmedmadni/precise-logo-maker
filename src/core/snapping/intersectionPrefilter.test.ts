import { describe, it, expect } from "vitest";
import { collectSnapCandidates, resolveSnap, DEFAULT_SNAP_SETTINGS, SNAP_LABEL, type SnapInput, type SnapCandidate } from "./snap";
import { closestPointOnGeometry, dist } from "../geometry/math";
import { intersectGeometry } from "../geometry/intersections";
import { buildSnapSpatialIndex } from "./spatialIndex";
import type { Geometry } from "../geometry/types";

const line = (x1:number,y1:number,x2:number,y2:number):Geometry => ({
  kind:"line",a:{x:x1,y:y1},b:{x:x2,y:y2},
});
const intersectionOnly = {...DEFAULT_SNAP_SETTINGS,types:{
  grid:false,intersection:true,endpoint:false,center:false,midpoint:false,quadrant:false,nearest:false,
}};

// Original pairwise rejection, retained here as an independent regression oracle.
function reference(input:SnapInput):SnapCandidate[]{
  const all=[...input.gridGeometry,...input.objectGeometry];
  const out:SnapCandidate[]=[];
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
    const a=all[i]!,b=all[j]!;
    if(dist(closestPointOnGeometry(a,input.cursor),input.cursor)>input.tolerance ||
       dist(closestPointOnGeometry(b,input.cursor),input.cursor)>input.tolerance)continue;
    for(const point of intersectGeometry(a,b))if(dist(point,input.cursor)<=input.tolerance)
      out.push({type:"intersection",point,label:SNAP_LABEL.intersection});
  }
  return out;
}

describe("intersection prefilter parity",()=>{
  it("matches original candidate ordering across mixed lines, circles and cursor positions",()=>{
    const gridGeometry:Geometry[]=[line(-10,-10,10,10),line(-10,10,10,-10),line(-10,0,10,0),line(200,0,200,100)];
    const objectGeometry:Geometry[]=[{kind:"circle",center:{x:0,y:0},radius:5},line(0,-10,0,10),line(-10,2,10,2)];
    for(const cursor of [{x:0,y:0},{x:5,y:0},{x:-3,y:2},{x:200,y:50},{x:50,y:50}]){
      for(const tolerance of [0,1,5,12]){
        const input:SnapInput={cursor,tolerance,gridPoints:[],gridGeometry,objectGeometry,settings:intersectionOnly};
        const expected=reference(input);
        expect(collectSnapCandidates(input)).toEqual(expected);
        const best=expected.reduce<(SnapCandidate & {distance:number})|null>((current,c)=>{
          const distance=dist(c.point,cursor);
          return !current||distance<current.distance?{...c,distance}:current;
        },null);
        expect(resolveSnap(input)).toEqual(best);
      }
    }
  });
  it("preserves every snap candidate when the spatial index is enabled",()=>{
    const gridGeometry:Geometry[]=[line(-10,-10,10,10),line(-10,10,10,-10),line(-10,0,10,0)];
    const objectGeometry:Geometry[]=[
      {kind:"circle",center:{x:0,y:0},radius:5},
      {kind:"arc",center:{x:300,y:300},radius:100,startAngle:45,endAngle:135},
      line(0,-10,0,10),
      {kind:"path",closed:false,points:[{x:0,y:0},{x:100,y:0}],
        cubicSegments:[{control1:{x:0,y:100},control2:{x:100,y:100}}]},
    ];
    for(let i=0;i<24;i++)objectGeometry.push(line(1000+i,1000,1001+i,1001));
    const gridPoints=Array.from({length:128},(_,i)=>({x:1000+i,y:1000}));
    gridPoints.push({x:0,y:0},{x:0,y:0},{x:1,y:0});
    const index=buildSnapSpatialIndex(gridPoints,gridGeometry,objectGeometry);
    for(const cursor of [{x:0,y:0},{x:1,y:0},{x:50,y:0},{x:5,y:0},{x:300,y:300},{x:500,y:500}]){
      for(const tolerance of [0,0.5,1,5,12]){
        const input:SnapInput={cursor,tolerance,gridPoints,gridGeometry,objectGeometry,settings:DEFAULT_SNAP_SETTINGS};
        expect(collectSnapCandidates({...input,spatialIndex:index})).toEqual(collectSnapCandidates(input));
        expect(resolveSnap({...input,spatialIndex:index})).toEqual(resolveSnap(input));
      }
    }
  });

  it("finds the local intersection in a dense grid with thousands of distant lines",()=>{
    const gridGeometry:Geometry[]=Array.from({length:4001},(_,i)=>line(i-2000,-10,i-2000,10));
    gridGeometry.push(line(-2000,0,2000,0));
    const result=resolveSnap({cursor:{x:0.25,y:0.25},tolerance:0.5,gridPoints:[],gridGeometry,objectGeometry:[],settings:intersectionOnly});
    expect(result?.type).toBe("intersection");
    expect(result?.point).toEqual({x:0,y:0});
  });
  it("retains grid priority, distance and equal-distance insertion order",()=>{
    const input:SnapInput={cursor:{x:0,y:0},tolerance:2,gridPoints:[{x:-1,y:0},{x:1,y:0}],
      gridGeometry:[],objectGeometry:[],settings:{...intersectionOnly,types:{...intersectionOnly.types,grid:true,intersection:false}}};
    expect(resolveSnap(input)?.point).toEqual({x:-1,y:0});
    expect(collectSnapCandidates({...input,settings:intersectionOnly})).toEqual([]);
  });
});
