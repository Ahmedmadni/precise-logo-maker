import {describe,it,expect} from "vitest";
import {analyzeInkBalance} from "./bakeUnion";
import type {LetteringItem} from "./model";
const glyph=(id:string,pathData:string,patch:Partial<LetteringItem>={}):LetteringItem=>({id,kind:"outline",x:0,y:0,size:100,unitsPerEm:100,rotation:0,color:"#000",pathData,...patch});
const box=(x:number,y:number,w:number,h:number)=>`M ${x} ${y} L ${x+w} ${y} L ${x+w} ${y+h} L ${x} ${y+h} Z`;
describe("ink balance",()=>{
  it("measures a rectangle's centroid and equal quadrants",()=>{
    const result=analyzeInkBalance([glyph("a",box(0,0,20,10))],["a"]);
    if(!result.ok)throw Error("expected ink balance");
    expect(result.area).toBeCloseTo(200);
    expect(result.centroid).toEqual({x:10,y:-5});
    expect(result.density).toBeCloseTo(1);
    for(const q of result.quadrants)expect(q).toBeCloseTo(.25);
  });
  it("counts overlapping ink once",()=>{
    const result=analyzeInkBalance([glyph("a",box(0,0,10,10)),glyph("b",box(5,0,10,10))],["a","b"]);
    if(!result.ok)throw Error("expected ink balance");
    expect(result.area).toBeCloseTo(150);
    expect(result.centroid.x).toBeCloseTo(7.5);
  });
  it("subtracts the area and moment of an asymmetric hole",()=>{
    const item=glyph("a",box(0,0,20,20)+" "+box(2,2,6,6),{fillRule:"evenodd"});
    const result=analyzeInkBalance([item],["a"]);
    if(!result.ok)throw Error("expected ink balance");
    expect(result.area).toBeCloseTo(364);
    expect(result.centroid.x).toBeCloseTo((400*10-36*5)/364);
    expect(result.centroid.y).toBeCloseTo(-(400*10-36*5)/364);
    expect(result.quadrants.reduce((s,v)=>s+v,0)).toBeCloseTo(1);
  });
  it("rejects unsupported weights rather than reporting misleading balance",()=>{
    expect(analyzeInkBalance([glyph("a",box(0,0,10,10),{weight:2})],["a"])).toEqual({ok:false,reason:"unsupported"});
    expect(analyzeInkBalance([],[])).toEqual({ok:false,reason:"selection"});
  });
});


describe("even-odd contour parity",()=>{
  it("excludes the shared area of overlapping sibling contours",()=>{
    const item=glyph("a",box(0,0,10,10)+" "+box(5,0,10,10),{fillRule:"evenodd"});
    const result=analyzeInkBalance([item],["a"]);
    if(!result.ok)throw Error(result.reason);
    expect(result.area).toBeCloseTo(100);
    expect(result.centroid.x).toBeCloseTo(7.5);
    expect(result.centroid.y).toBeCloseTo(-5);
  });
  it("cancels identical contours while preserving separate ink",()=>{
    const item=glyph("a",box(0,0,10,10)+" "+box(0,0,10,10)+" "+box(20,0,5,5),{fillRule:"evenodd"});
    const result=analyzeInkBalance([item],["a"]);
    if(!result.ok)throw Error(result.reason);
    expect(result.area).toBeCloseTo(25);
    expect(result.centroid.x).toBeCloseTo(22.5);
  });
  it("retains the central island inside a nested hole",()=>{
    const item=glyph("a",box(0,0,20,20)+" "+box(4,4,12,12)+" "+box(8,8,4,4),{fillRule:"evenodd"});
    const result=analyzeInkBalance([item],["a"]);
    if(!result.ok)throw Error(result.reason);
    expect(result.area).toBeCloseTo(272);
    expect(result.centroid.x).toBeCloseTo(10);
    expect(result.centroid.y).toBeCloseTo(-10);
  });
});


describe("fine curve approximation",()=>{
  it("retains a shallow curved contour instead of collapsing it to a line",()=>{
    const item=glyph("a","M0 0 Q5 .4 10 0 Z");
    const result=analyzeInkBalance([item],["a"]);
    if(!result.ok)throw Error(result.reason);
    expect(result.area).toBeCloseTo(1,6);
    expect(result.centroid.x).toBeCloseTo(5,6);
    expect(result.bounds.minY).toBeCloseTo(-.2,6);
  });
  it("rejects out-of-range curve controls rather than clipping a misleading outline",()=>{
    const item=glyph("a","M0 0 C200000 1 200000 9 10 10 L0 10 Z");
    expect(analyzeInkBalance([item],["a"])).toEqual({ok:false,reason:"unsupported"});
  });
});


describe("translation-stable ink measurements",()=>{
  it("preserves area, centroid and quadrants of a small distant contour",()=>{
    const item=glyph("a",box(0,0,.02,.7),{x:90000,y:90000});
    const result=analyzeInkBalance([item],["a"]);
    if(!result.ok)throw Error(result.reason);
    expect(result.area).toBeCloseTo(.014,9);
    expect(result.centroid.x).toBeCloseTo(90000.01,6);
    expect(result.centroid.y).toBeCloseTo(89999.65,6);
    expect(result.density).toBeCloseTo(1,8);
    for(const q of result.quadrants)expect(q).toBeCloseTo(.25,7);
  });
  it("preserves the moment of an asymmetric hole under translation",()=>{
    const item=glyph("a",box(0,0,2,2)+" "+box(.2,.2,.6,.6),{fillRule:"evenodd"});
    const original=analyzeInkBalance([item],["a"]);
    const shifted=analyzeInkBalance([{...item,x:90000,y:90000}],["a"]);
    if(!original.ok||!shifted.ok)throw Error("expected valid ink");
    expect(shifted.area).toBeCloseTo(original.area,8);
    expect(shifted.centroid.x-90000).toBeCloseTo(original.centroid.x,7);
    expect(shifted.centroid.y-90000).toBeCloseTo(original.centroid.y,7);
    shifted.quadrants.forEach((q,i)=>expect(q).toBeCloseTo(original.quadrants[i]!,7));
  });
});
