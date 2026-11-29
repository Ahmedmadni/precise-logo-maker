import {describe,it,expect} from "vitest";
import {ribbonEdgeCrossings} from "./ribbonSafety";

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
