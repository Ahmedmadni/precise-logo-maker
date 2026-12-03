import type { CubicSegment, LineGeometry, Point } from "./types";

/** Roots of a scalar cubic Bezier on [0,1]. Split at derivative roots so
 * sign changes can be bracketed, including repeated/tangent roots. */
function unitRoots(v0:number,v1:number,v2:number,v3:number):number[] {
  const magnitude=Math.max(Math.abs(v0),Math.abs(v1),Math.abs(v2),Math.abs(v3));
  if(!Number.isFinite(magnitude)||magnitude===0)return []; // coincident: no isolated roots
  const [p,q,r,s]=[v0/magnitude,v1/magnitude,v2/magnitude,v3/magnitude] as [number,number,number,number];
  const a=-p+3*q-3*r+s,b=3*(p-2*q+r),c=3*(q-p);
  const evaluate=(t:number)=>{
    const u=1-t;
    return u*u*u*p+3*u*u*t*q+3*u*t*t*r+t*t*t*s;
  };
  const da=3*a,db=2*b,dc=c;
  const epsilon=64*Number.EPSILON;
  const critical:number[]=[];
  const derivativeScale=Math.max(Math.abs(da),Math.abs(db),Math.abs(dc));
  if(derivativeScale>0){
    const A=da/derivativeScale,B=db/derivativeScale,C=dc/derivativeScale;
    if(Math.abs(A)<=epsilon){
      if(Math.abs(B)>epsilon)critical.push(-C/B);
    }else{
      const disc=B*B-4*A*C;
      if(disc>=-epsilon){
        const root=Math.sqrt(Math.max(0,disc));
        const k=-0.5*(B+(B>=0?root:-root));
        if(k===0)critical.push(-B/(2*A));
        else critical.push(k/A,C/k);
      }
    }
  }
  const cuts=[0,...critical.filter(t=>t>0&&t<1).sort((x,y)=>x-y),1];
  const roots:number[]=[];
  const append=(t:number)=>{if(!roots.some(other=>Math.abs(other-t)<=1e-12))roots.push(t);};
  for(const t of cuts)if(Math.abs(evaluate(t))<=epsilon)append(t);
  for(let i=1;i<cuts.length;i++){
    let lo=cuts[i-1]!,hi=cuts[i]!,flo=evaluate(lo),fhi=evaluate(hi);
    if(Math.abs(flo)<=epsilon||Math.abs(fhi)<=epsilon||(flo<0)===(fhi<0))continue;
    for(let j=0;j<64;j++){
      const mid=lo+(hi-lo)/2,fmid=evaluate(mid);
      if(fmid===0||mid===lo||mid===hi){lo=mid;hi=mid;break;}
      if((fmid<0)===(flo<0)){lo=mid;flo=fmid;}else{hi=mid;fhi=fmid;}
    }
    append(lo+(hi-lo)/2);
  }
  return roots.sort((x,y)=>x-y);
}

/** Isolated intersections of a finite line segment and a cubic Bezier.
 * Solve the signed distance polynomial; evaluate the original curve at roots. */
export function lineCubicIntersections(line:LineGeometry,start:Point,control:CubicSegment,end:Point):Point[]{
  const dx=line.b.x-line.a.x,dy=line.b.y-line.a.y,length=Math.hypot(dx,dy);
  if(!Number.isFinite(length)||length===0)return [];
  const ux=dx/length,uy=dy/length;
  const signed=(p:Point)=>(p.x-line.a.x)*uy-(p.y-line.a.y)*ux;
  const {control1,control2}=control;
  const roots=unitRoots(signed(start),signed(control1),signed(control2),signed(end));
  const lerp=(a:Point,b:Point,t:number):Point=>({x:(1-t)*a.x+t*b.x,y:(1-t)*a.y+t*b.y});
  const out:Point[]=[];
  for(const t of roots){
    const a=lerp(start,control1,t),b=lerp(control1,control2,t),c=lerp(control2,end,t);
    const point=lerp(lerp(a,b,t),lerp(b,c,t),t);
    const along=(point.x-line.a.x)*ux+(point.y-line.a.y)*uy;
    if(Number.isFinite(along)&&along>=-length*1e-7&&along<=length*(1+1e-7))out.push(point);
  }
  return out;
}
