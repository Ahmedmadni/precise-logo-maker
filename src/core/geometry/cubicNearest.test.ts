import { describe, expect, it } from "vitest";
import { closestPointOnCubic } from "./cubicNearest";
import { closestPointOnGeometry } from "./math";
import type { PathGeometry } from "./types";
const a={x:0,y:0},b={x:100,y:0},c={control1:{x:0,y:100},control2:{x:100,y:100}};
describe("cubic nearest point",()=>{
  it("projects an off-sample point onto the actual curve",()=>{
    const p={x:21.6,y:63};
    const q=closestPointOnCubic(a,c,b,p);
    expect(q.x).toBeCloseTo(p.x,9);expect(q.y).toBeCloseTo(p.y,9);
  });
  it("projects along the normal at an off-sample parameter",()=>{
    const q=closestPointOnCubic(a,c,b,{x:20.8,y:63.84});
    expect(q.x).toBeCloseTo(21.6,8);expect(q.y).toBeCloseTo(63,8);
  });
  it("compares endpoints against stationary points",()=>{
    expect(closestPointOnCubic(a,c,b,{x:-10,y:-10})).toEqual(a);
    expect(closestPointOnCubic(a,c,b,{x:110,y:-10})).toEqual(b);
  });
  it("handles a constant cubic",()=>{
    expect(closestPointOnCubic(a,{control1:a,control2:a},a,{x:5,y:6})).toEqual(a);
  });
  it("includes a curved return edge in a two-anchor closed path",()=>{
    const g:PathGeometry={kind:"path",points:[b,a],closed:true,cubicSegments:[{control1:{x:70,y:0},control2:{x:30,y:0}},c]};
    const q=closestPointOnGeometry(g,{x:21.6,y:63});
    expect(q.x).toBeCloseTo(21.6,9);expect(q.y).toBeCloseTo(63,9);
  });
  it("keeps straight inner ring boundaries",()=>{
    const g:PathGeometry={kind:"path",closed:true,points:[a,b,{x:100,y:100},{x:0,y:100}],holes:[[{x:30,y:30},{x:70,y:30},{x:70,y:70},{x:30,y:70}]]};
    expect(closestPointOnGeometry(g,{x:31,y:50})).toEqual({x:30,y:50});
  });
});
