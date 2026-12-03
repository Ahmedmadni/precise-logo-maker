import type { Point } from "./types";

export type Cubic = readonly [Point, Point, Point, Point];
type Piece = { curve: Cubic; lo: number; hi: number };
type Box = { minX: number; minY: number; maxX: number; maxY: number };
const mix=(a:Point,b:Point,t:number):Point=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
const box=(c:Cubic):Box=>({
  minX:Math.min(...c.map(p=>p.x)),minY:Math.min(...c.map(p=>p.y)),
  maxX:Math.max(...c.map(p=>p.x)),maxY:Math.max(...c.map(p=>p.y)),
});
const size=(b:Box)=>Math.max(b.maxX-b.minX,b.maxY-b.minY);
const ROUNDING=32*Number.EPSILON;
const overlaps=(a:Box,b:Box)=>a.minX<=b.maxX+ROUNDING&&b.minX<=a.maxX+ROUNDING&&
  a.minY<=b.maxY+ROUNDING&&b.minY<=a.maxY+ROUNDING;

/** Reject disjoint control-point convex hulls on candidate separating axes.
 * Every hull edge joins two control points, so testing all six pair normals
 * per hull is conservative and avoids constructing hull polygons. */
function hullsOverlap(a:Cubic,b:Cubic):boolean{
  for(const curve of [a,b]){
    for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
      const dx=curve[j]!.x-curve[i]!.x,dy=curve[j]!.y-curve[i]!.y;
      const length=Math.hypot(dx,dy);
      if(length===0)continue;
      const nx=-dy/length,ny=dx/length;
      let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
      for(let k=0;k<4;k++){
        const pa=a[k]!,pb=b[k]!;
        const va=pa.x*nx+pa.y*ny,vb=pb.x*nx+pb.y*ny;
        amin=Math.min(amin,va);amax=Math.max(amax,va);
        bmin=Math.min(bmin,vb);bmax=Math.max(bmax,vb);
      }
      if(amax+ROUNDING<bmin||bmax+ROUNDING<amin)return false;
    }
  }
  return true;
}

function split(p:Piece):[Piece,Piece]{
  const [a,b,c,d]=p.curve;
  const e=mix(a,b,0.5),f=mix(b,c,0.5),g=mix(c,d,0.5);
  const h=mix(e,f,0.5),i=mix(f,g,0.5),j=mix(h,i,0.5),mid=(p.lo+p.hi)/2;
  return [{curve:[a,e,h,j],lo:p.lo,hi:mid},{curve:[j,i,g,d],lo:mid,hi:p.hi}];
}
function evaluate(c:Cubic,t:number):Point{
  const [a,b,d,e]=c;
  const f=mix(a,b,t),g=mix(b,d,t),h=mix(d,e,t);
  return mix(mix(f,g,t),mix(g,h,t),t);
}
function derivative(c:Cubic,t:number):Point{
  const [a,b,d,e]=c,u=1-t;
  return {x:3*(u*u*(b.x-a.x)+2*u*t*(d.x-b.x)+t*t*(e.x-d.x)),
    y:3*(u*u*(b.y-a.y)+2*u*t*(d.y-b.y)+t*t*(e.y-d.y))};
}

function refine(a:Cubic,b:Cubic,p:Piece,q:Piece):{t:number;u:number;point:Point}|null{
  let t=(p.lo+p.hi)/2,u=(q.lo+q.hi)/2;
  for(let i=0;i<32;i++){
    const x=evaluate(a,t),y=evaluate(b,u),dx=x.x-y.x,dy=x.y-y.y;
    const v=derivative(a,t),w=derivative(b,u);
    const det=v.x*w.y-v.y*w.x;
    if(Math.abs(det)<=Number.EPSILON*Math.hypot(v.x,v.y)*Math.hypot(w.x,w.y))break;
    const dt=(w.y*dx-w.x*dy)/det,du=(v.y*dx-v.x*dy)/det;
    const nt=Math.max(0,Math.min(1,t-dt)),nu=Math.max(0,Math.min(1,u-du));
    if(!Number.isFinite(nt)||!Number.isFinite(nu)|| (nt===t&&nu===u))break;
    t=nt;u=nu;
  }
  const x=evaluate(a,t),y=evaluate(b,u);
  if(distance(x,y)>128*Number.EPSILON)return null;
  return {t,u,point:mix(x,y,0.5)};
}

/** Isolated cubic/cubic intersections using convex-hull subdivision and
 * numerical refinement. Bounded work; coincident spans are not discrete hits. */
export function cubicCubicIntersections(first:Cubic,second:Cubic):Point[]{
  if(first.every((p,i)=>same(p,second[i]!))||first.every((p,i)=>same(p,second[3-i]!)))return [];
  const origin=first[0];
  const span=Math.max(...[...first,...second].flatMap(p=>[Math.abs(p.x-origin.x),Math.abs(p.y-origin.y)]));
  if(!Number.isFinite(span)||span===0)return [];
  const normalized=(c:Cubic):Cubic=>c.map(p=>({x:(p.x-origin.x)/span,y:(p.y-origin.y)/span})) as unknown as Cubic;
  const a=normalized(first),b=normalized(second);
  const all=[...a,...b];
  const end=all.reduce((best,p)=>distance(p,a[0])>distance(best,a[0])?p:best,a[0]);
  // Overlapping collinear spans have no isolated crossing.
  if(all.every(p=>Math.abs(p.x*end.y-p.y*end.x)<=ROUNDING))return [];
  const stack:[Piece,Piece,number][]=[[{curve:a,lo:0,hi:1},{curve:b,lo:0,hi:1},0]];
  const hits:{t:number;u:number;point:Point}[]=[];
  for(let work=0;stack.length&&work<20000;work++){
    const [p,q,depth]=stack.pop()!;
    const bp=box(p.curve),bq=box(q.curve);
    if(!overlaps(bp,bq)||!hullsOverlap(p.curve,q.curve))continue;
    const sp=size(bp),sq=size(bq);
    if(depth>=80||(sp<=1e-7&&sq<=1e-7)){
      const hit=refine(a,b,p,q);
      if(hit&&!hits.some(h=>distance(h.point,hit.point)<=1e-7))hits.push(hit);
      continue;
    }
    if(sp>=sq){
      const [left,right]=split(p);
      stack.push([right,q,depth+1],[left,q,depth+1]);
    }else{
      const [left,right]=split(q);
      stack.push([p,right,depth+1],[p,left,depth+1]);
    }
  }
  return hits.sort((x,y)=>x.t-y.t||x.u-y.u).map(({point:p})=>({x:origin.x+p.x*span,y:origin.y+p.y*span}));
}
