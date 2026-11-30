import type { LetteringItem } from "./model";
import { sampleRibbon } from "./ribbonJoin";
import { strictSegmentIntersection } from "./ribbonSafety";

type Point={x:number;y:number};
export interface RibbonChainIntersection {
  point:Point;
  firstRibbonId:string;
  secondRibbonId:string;
}
const subtract=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x;
const finite=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.y);
/** Strict segment intersection, excluding touches at endpoints and collinear
 * contacts. An intersection is a visible *centerline crossing candidate*,
 * not a proven flaw in the filled Bézier contour or Arabic calligraphy. */
export function ribbonCenterlineIntersection(a:Point,b:Point,c:Point,d:Point):Point|null{
  // Share the scale-aware strict orientation predicate with the perimeter
  // diagnostics. A longest-segment-squared tolerance misses short crossings.
  if(!strictSegmentIntersection(a,b,c,d))return null;
  const ab=subtract(b,a),cd=subtract(d,c),ac=subtract(c,a);
  const denominator=cross(ab,cd);
  if(!Number.isFinite(denominator)||denominator===0)return null;
  const t=cross(ac,cd)/denominator,u=cross(ac,ab)/denominator;
  if(!(t>0&&t<1&&u>0&&u<1))return null;
  const point={x:a.x+ab.x*t,y:a.y+ab.y*t};
  return finite(point)?point:null;
}

// A sampled vertex belongs to the interior of a curve, not necessarily to
// its true endpoint. Inspect both incident rays when a contact is at a vertex.
const contactTolerance=1e-8;
function incidentAngles(curve:Point[],i:number,p:Point):number[]|null{
  const a=curve[i],b=curve[i+1];
  if(!a||!b||![a,b,p].every(finite))return null;
  const near=(q:Point)=>Math.hypot(q.x-p.x,q.y-p.y)<=contactTolerance;
  const atA=near(a),atB=near(b);
  if(atA&&atB)return null;
  let origin=p,previous=a,next=b;
  if(atA||atB){
    const index=atA?i:i+1;
    if(index===0||index===curve.length-1)return null;
    origin=curve[index]!;
    previous=curve[index-1]!;
    next=curve[index+1]!;
  }else{
    const ab=subtract(b,a),ap=subtract(p,a);
    const length=Math.hypot(ab.x,ab.y);
    if(length<=contactTolerance||Math.abs(cross(ab,ap))/length>contactTolerance)return null;
    const along=(ab.x*ap.x+ab.y*ap.y)/length;
    if(!(along>0&&along<length))return null;
  }
  const rays=[subtract(previous,origin),subtract(next,origin)];
  if(rays.some(v=>!finite(v)||Math.hypot(v.x,v.y)<=contactTolerance))return null;
  return rays.map(v=>Math.atan2(v.y,v.x));
}

/** Strict crossing of sampled polylines, including their interior vertices.
 * The four incident rays must alternate around the contact; a tangent touch,
 * shared ray, or true endpoint is not a crossing. */
export function ribbonSampledIntersection(a:Point[],i:number,b:Point[],j:number):Point|null{
  const p=a[i],q=a[i+1],r=b[j],s=b[j+1];
  if(!p||!q||!r||!s)return null;
  const strict=ribbonCenterlineIntersection(p,q,r,s);
  if(strict)return strict;
  for(const candidate of [p,q,r,s]){
    const left=incidentAngles(a,i,candidate),right=incidentAngles(b,j,candidate);
    if(!left||!right)continue;
    const rays=[...left.map(angle=>({angle,side:0})),...right.map(angle=>({angle,side:1}))]
      .sort((u,v)=>u.angle-v.angle);
    const alternating=rays.every((ray,k)=>{
      const next=rays[(k+1)%4]!;
      const gap=next.angle-ray.angle+(k===3?2*Math.PI:0);
      return gap>1e-8&&ray.side!==next.side;
    });
    if(alternating)return candidate;
  }
  return null;
}

type Bounds={minX:number;minY:number;maxX:number;maxY:number};
function boundsOf(points:Point[]):Bounds{
  const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const p of points){
    bounds.minX=Math.min(bounds.minX,p.x);
    bounds.minY=Math.min(bounds.minY,p.y);
    bounds.maxX=Math.max(bounds.maxX,p.x);
    bounds.maxY=Math.max(bounds.maxY,p.y);
  }
  return bounds;
}
const boundsOverlap=(a:Bounds,b:Bounds)=>
  !(a.maxX+1e-6<b.minX||b.maxX+1e-6<a.minX||
    a.maxY+1e-6<b.minY||b.maxY+1e-6<a.minY);
type SampledCurve={points:Point[];bounds:Bounds;segments:Bounds[]};

/**
 * Inspect only the visible, connected ribbon component of the selected
 * ribbon, with a hard size bound to keep tablet and pen feedback responsive.
 * Neighboring ribbons share a glyph and often overlap within it by design:
 * don't mark their intentional endcap contact as a crossing.
 */
export function inspectRibbonChainIntersections(
  items:LetteringItem[],selectedRibbonId:string,
):RibbonChainIntersection[]{
  const chosen=items.find(item=>item.id===selectedRibbonId&&item.kind==="bridge"&&!item.hidden);
  if(!chosen?.ribbon)return [];
  const bridges=items.filter(item=>item.kind==="bridge"&&!!item.ribbon&&!item.hidden);
  if(bridges.length>80)return []; // guard malformed/project-scale inputs
  const byGlyph=new Map<string,LetteringItem[]>();
  for(const bridge of bridges){
    const spec=bridge.ribbon!;
    for(const id of [spec.sourceGlyphId,spec.targetGlyphId]){
      const next=byGlyph.get(id)??[];
      next.push(bridge);byGlyph.set(id,next);
    }
  }
  const seen=new Set<string>(),queue=[chosen];
  while(queue.length){
    const bridge=queue.pop()!;
    if(seen.has(bridge.id))continue;
    seen.add(bridge.id);
    if(seen.size>24)return [];
    const spec=bridge.ribbon!;
    for(const id of [spec.sourceGlyphId,spec.targetGlyphId]){
      for(const link of byGlyph.get(id)??[])if(!seen.has(link.id))queue.push(link);
    }
  }
  const members=bridges.filter(item=>seen.has(item.id));
  const points:RibbonChainIntersection[]=[];
  // Compute broad-phase bounds once per sampled curve. Disjoint curves
  // never need segment comparisons; all potentially touching boxes survive.
  const samples=new Map<string,SampledCurve>();
  for(const ribbon of members){
    const curve=sampleRibbon(ribbon,items,32);
    if(!curve)continue;
    const points=curve.map(sample=>sample.center);
    samples.set(ribbon.id,{points,bounds:boundsOf(points),
      segments:points.slice(1).map((p,i)=>boundsOf([points[i]!,p]))});
  }
  for(let i=0;i<members.length;i++){
    const first=members[i]!,a=first.ribbon!,aa=samples.get(first.id);
    if(!aa)continue;
    for(let j=i+1;j<members.length;j++){
      const second=members[j]!,b=second.ribbon!,bb=samples.get(second.id);
      if(!bb)continue;
      // Endcaps near a common glyph are expected to overlap or touch.
      if(a.sourceGlyphId===b.sourceGlyphId||
        a.sourceGlyphId===b.targetGlyphId||
        a.targetGlyphId===b.sourceGlyphId||
        a.targetGlyphId===b.targetGlyphId)continue;
      if(!boundsOverlap(aa.bounds,bb.bounds))continue;
      for(let x=0;x<aa.segments.length;x++){
        const segment=aa.segments[x]!;
        if(!boundsOverlap(segment,bb.bounds))continue;
        for(let y=0;y<bb.segments.length;y++){
          if(!boundsOverlap(segment,bb.segments[y]!))continue;
          const at=ribbonSampledIntersection(aa.points,x,bb.points,y);
          if(at && !points.some(existing=>
            existing.firstRibbonId===first.id&&existing.secondRibbonId===second.id &&
            Math.hypot(existing.point.x-at.x,existing.point.y-at.y)<1))
            points.push({point:at,firstRibbonId:first.id,secondRibbonId:second.id});
          if(points.length>=32)return points;
        }
      }
    }
  }
  return points;
}
