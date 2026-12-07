import type { Point, CubicSegment } from "./types";
import { evaluate, rootsOnUnitInterval } from "./bernstein";

const C3=[1,3,3,1], C2=[1,2,1], C5=[1,5,10,10,5,1];

/** Compare endpoints and every stationary point of squared distance. */
export function closestParameterOnCubic(start:Point,control:CubicSegment,end:Point,target:Point):number{
  const points=[start,control.control1,control.control2,end];
  const offsets=points.map(p=>({x:p.x-target.x,y:p.y-target.y}));
  const scale=Math.max(...offsets.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)]));
  if(!Number.isFinite(scale)||scale===0)return 0;
  const a=offsets.map(p=>({x:p.x/scale,y:p.y/scale}));
  const d=a.slice(1).map((p,i)=>({x:p.x-a[i]!.x,y:p.y-a[i]!.y}));
  const coefficients=Array<number>(6).fill(0);
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    const k=i+j;
    coefficients[k]!+=C3[i]!*C2[j]!/C5[k]!*(a[i]!.x*d[j]!.x+a[i]!.y*d[j]!.y);
  }
  const xs=a.map(p=>p.x),ys=a.map(p=>p.y);
  let best=0,bestDistance=Infinity;
  for(const t of [0,...rootsOnUnitInterval(coefficients),1]){
    const distance=Math.hypot(evaluate(xs,t),evaluate(ys,t));
    if(distance<bestDistance){best=t;bestDistance=distance;}
  }
  return best;
}

export function closestPointOnCubic(start:Point,control:CubicSegment,end:Point,target:Point):Point{
  const best=closestParameterOnCubic(start,control,end,target);
  const points=[start,control.control1,control.control2,end];
  if(best===0)return start;
  if(best===1)return end;
  return {x:evaluate(points.map(p=>p.x),best),y:evaluate(points.map(p=>p.y),best)};
}
