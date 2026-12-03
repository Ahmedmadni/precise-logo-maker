import { describe, expect, it } from "vitest";
import { buildSnapSpatialIndex, querySnapGeometryBounds, querySnapGridPoints } from "./spatialIndex";
import type { Geometry, Point } from "../geometry/types";

const line = (x1:number,y1:number,x2:number,y2:number):Geometry => ({
  kind:"line",a:{x:x1,y:y1},b:{x:x2,y:y2},
});

describe("memoized snap spatial index",()=>{
  it("finds local points in a 251001-point lattice without scanning the full array",()=>{
    const points:Point[]=[];
    for(let y=-250;y<=250;y++)for(let x=-250;x<=250;x++)points.push({x,y});
    const index=buildSnapSpatialIndex(points,[],[]);
    expect(index.sortedGridPointIndices).toBeInstanceOf(Uint32Array);
    expect(index.sortedGridPointIndices?.byteLength).toBe(points.length * Uint32Array.BYTES_PER_ELEMENT);
    const found=querySnapGridPoints(index,points,{x:0.2,y:0.2},0.5);
    expect(found).toEqual([{x:0,y:0}]);
    expect(found?.length).toBeLessThan(points.length/1000);
  });

  it("preserves original order, duplicate points and exact tolerance boundaries",()=>{
    const points:Point[]=Array.from({length:128},(_,i)=>({x:1000+i,y:1000}));
    points.splice(4,0,{x:1,y:0},{x:-1,y:0},{x:1,y:0});
    const index=buildSnapSpatialIndex(points,[],[]);
    const cursor={x:0,y:0},tolerance=1;
    const expected=points.filter(point=>Math.hypot(point.x-cursor.x,point.y-cursor.y)<=tolerance);
    expect(querySnapGridPoints(index,points,cursor,tolerance)).toEqual(expected);
    expect(querySnapGridPoints(index,[...points],cursor,tolerance)).toBeNull();
    expect(querySnapGridPoints(index,points,{x:1060,y:1000},1000)).toBeNull();
    const exceptional:Point[]=[...Array.from({length:128},(_,i)=>({x:1000+i,y:1000})),{x:Infinity,y:0},{x:0,y:NaN}];
    const exceptionalIndex=buildSnapSpatialIndex(exceptional,[],[]);
    expect(querySnapGridPoints(exceptionalIndex,exceptional,{x:0,y:0},Infinity))
      .toEqual(exceptional.filter(point=>Math.hypot(point.x,point.y)<=Infinity));
  });

  it("returns only local geometry bounds in original grid-then-object order",()=>{
    const grid=Array.from({length:4001},(_,i)=>line(i-2000,-10,i-2000,10));
    const objects=[line(-2000,0,2000,0)];
    const index=buildSnapSpatialIndex([],grid,objects);
    const found=querySnapGeometryBounds(index,grid,objects,{x:0,y:0},0.5);
    expect(found?.map(entry=>entry.index)).toEqual([2000,4001]);
    expect(found?.map(entry=>entry.geometry)).toEqual([grid[2000],objects[0]]);
    expect(querySnapGeometryBounds(index,grid,objects,{x:0,y:0},5000)).toBeNull();
  });

  it("retains malformed or unbounded geometry in the compatibility overflow list",()=>{
    const grid=Array.from({length:16},(_,i)=>line(i+20,20,i+21,21));
    const malformed:Geometry={kind:"path",points:[],closed:false};
    const objects=[malformed];
    const index=buildSnapSpatialIndex([],grid,objects);
    const found=querySnapGeometryBounds(index,grid,objects,{x:0,y:0},0.5);
    expect(found?.map(entry=>entry.geometry)).toContain(malformed);
  });


  it("indexes the center snap feature of a partial arc outside its visible bounds",()=>{
    const grid:Geometry[]=[];
    const arc:Geometry={kind:"arc",center:{x:0,y:0},radius:100,startAngle:45,endAngle:135};
    const objects=[arc,...Array.from({length:15},(_,i)=>line(1000+i,1000,1001+i,1001))];
    const index=buildSnapSpatialIndex([],grid,objects);
    const found=querySnapGeometryBounds(index,grid,objects,{x:0,y:0},0.5);
    expect(found?.map(entry=>entry.geometry)).toContain(arc);
  });

  it("keeps cubic anchor midpoints discoverable even when they are not on the curve",()=>{
    const grid:Geometry[]=[];
    const curve:Geometry={kind:"path",closed:false,points:[{x:0,y:0},{x:100,y:0}],
      cubicSegments:[{control1:{x:0,y:100},control2:{x:100,y:100}}]};
    const objects=[curve,...Array.from({length:15},(_,i)=>line(1000+i,1000,1001+i,1001))];
    const index=buildSnapSpatialIndex([],grid,objects);
    expect(querySnapGeometryBounds(index,grid,objects,{x:50,y:0},0.5)?.map(entry=>entry.geometry)).toContain(curve);
  });
});
