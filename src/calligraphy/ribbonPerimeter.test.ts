import {describe,it,expect} from "vitest";
import {ribbonEdgeCrossings, strictSegmentIntersection} from "./ribbonSafety";

const points=(values: number[][])=>values.map(([x,y])=>({x:x!,y:y!}));

describe("ribbon perimeter diagnostics",()=>{
  it("counts each self-crossing once rather than twice",()=>{
    const left=points([[0,0],[4,4],[0,4],[4,0]]);
    const right=points([[0,-10],[4,-10],[8,-10],[12,-10]]);
    expect(ribbonEdgeCrossings(left,right)).toBe(1);
  });
  it("detects a crossing between the starting cap and a long edge",()=>{
    const left=points([[0,0],[4,4],[4,-4],[8,0]]);
    const right=points([[8,4],[10,4],[12,4],[14,4]]);
    expect(ribbonEdgeCrossings(left,right)).toBe(1);
  });
  it("does not treat ordinary shared cap endpoints as crossings",()=>{
    const left=points([[0,2],[5,2],[10,2]]);
    const right=points([[0,-2],[5,-2],[10,-2]]);
    expect(ribbonEdgeCrossings(left,right)).toBe(0);
  });
});


describe("crossing tolerance across different segment scales",()=>{
  it("detects short segments crossing long ones in either order",()=>{
    const a={x:0,y:0},b={x:10000,y:0},c={x:5000,y:-0.000005},d={x:5000,y:0.000005};
    expect(strictSegmentIntersection(a,b,c,d)).toBe(true);
    expect(strictSegmentIntersection(c,d,a,b)).toBe(true);
    expect(strictSegmentIntersection(b,a,d,c)).toBe(true);
  });
  it("still rejects endpoint touches, collinear overlap and zero-length segments",()=>{
    const a={x:0,y:0},b={x:10000,y:0};
    expect(strictSegmentIntersection(a,b,{x:5000,y:0},{x:5000,y:1})).toBe(false);
    expect(strictSegmentIntersection(a,b,{x:1,y:0},{x:2,y:0})).toBe(false);
    expect(strictSegmentIntersection(a,b,{x:5000,y:0},{x:5000,y:0})).toBe(false);
  });
  it("retains strict crossings after a large common translation",()=>{
    const a={x:90000,y:90000},b={x:100000,y:90000};
    expect(strictSegmentIntersection(a,b,{x:95000,y:89999.999995},{x:95000,y:90000.000005})).toBe(true);
    expect(strictSegmentIntersection(a,b,{x:95000,y:90000.000005},{x:95000,y:90000.00001})).toBe(false);
  });
});
