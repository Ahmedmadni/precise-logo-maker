import type { CircleGeometry, CubicSegment, Point } from "./types";

import { evaluate, rootsOnUnitInterval } from "./bernstein";

const CHOOSE_3=[1,3,3,1];
const CHOOSE_6=[1,6,15,20,15,6,1];

/** Intersect a cubic with a circle by solving |B(t)-center|²-r²=0.
 * The degree-six equation is evaluated in Bernstein form. */
export function circleCubicIntersections(circle:CircleGeometry,start:Point,control:CubicSegment,end:Point):Point[]{
  if(!Number.isFinite(circle.radius)||circle.radius<=0)return [];
  const points=[start,control.control1,control.control2,end];
  const offsets=points.map(p=>({x:p.x-circle.center.x,y:p.y-circle.center.y}));
  const scale=Math.max(circle.radius,...offsets.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)]));
  if(!Number.isFinite(scale)||scale===0)return [];
  const normalized=offsets.map(p=>({x:p.x/scale,y:p.y/scale}));
  const radius=circle.radius/scale;
  const coefficients=Array<number>(7).fill(0);
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const a=normalized[i]!,b=normalized[j]!,k=i+j;
    coefficients[k]!+=(CHOOSE_3[i]!*CHOOSE_3[j]!/CHOOSE_6[k]!)*(a.x*b.x+a.y*b.y);
  }
  for(let i=0;i<7;i++)coefficients[i]!-=radius*radius;
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  return rootsOnUnitInterval(coefficients).map(t=>({x:evaluate(xs,t),y:evaluate(ys,t)}));
}
