import type { CircleGeometry, CubicSegment, Point } from "./types";

// Bernstein coefficients avoid conversion to a poorly conditioned power basis.
const evaluate=(coefficients:readonly number[],t:number):number=>{
  const work=[...coefficients];
  for(let n=work.length-1;n>0;n--)for(let i=0;i<n;i++){
    work[i]=(1-t)*work[i]!+t*work[i+1]!;
  }
  return work[0]!;
};
const EPSILON=64*Number.EPSILON;

/** Isolate roots between derivative roots. Includes even multiplicities.
 * Constant zero polynomials have no isolated intersections. */
function rootsOnUnitInterval(coefficients:readonly number[]):number[]{
  const scale=Math.max(...coefficients.map(Math.abs));
  if(!Number.isFinite(scale)||scale===0||coefficients.length<2)return [];
  const values=coefficients.map(v=>v/scale);
  if(values.every(v=>v>0)||values.every(v=>v<0))return [];
  const degree=values.length-1;
  const derivative=values.slice(1).map((v,i)=>degree*(v-values[i]!));
  const critical=rootsOnUnitInterval(derivative).filter(t=>t>0&&t<1);
  const cuts=[0,...critical,1];
  const roots:number[]=[];
  const append=(t:number)=>{if(!roots.some(v=>Math.abs(v-t)<=1e-12))roots.push(t);};
  for(const t of cuts)if(Math.abs(evaluate(values,t))<=EPSILON)append(t);
  for(let i=1;i<cuts.length;i++){
    let lo=cuts[i-1]!,hi=cuts[i]!;
    let flo=evaluate(values,lo);
    const fhi=evaluate(values,hi);
    if(Math.abs(flo)<=EPSILON||Math.abs(fhi)<=EPSILON||(flo<0)===(fhi<0))continue;
    for(let j=0;j<64;j++){
      const mid=lo+(hi-lo)/2,f=evaluate(values,mid);
      if(f===0||mid===lo||mid===hi){lo=mid;hi=mid;break;}
      if((f<0)===(flo<0)){lo=mid;flo=f;}else hi=mid;
    }
    append(lo+(hi-lo)/2);
  }
  return roots.sort((a,b)=>a-b);
}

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
