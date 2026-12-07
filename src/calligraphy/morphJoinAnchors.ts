import type { LetteringItem } from "./model";
import { parseOutline } from "./pathEditor";
import { closestParameterOnCubic } from "../core/geometry/cubicNearest";
import { evaluate } from "../core/geometry/bernstein";

type Point={x:number;y:number};
type SegmentPair={before:Point[];after:Point[]};
type MorphPatch=Pick<LetteringItem,"pathData"|"joinAnchors">;
const lerp=(a:Point,b:Point,t:number):Point=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const at=(points:Point[],t:number):Point=>({
  x:evaluate(points.map(p=>p.x),t),y:evaluate(points.map(p=>p.y),t)
});
function nearestParameter(points:Point[],target:Point):number{
  const a=points[0]!,b=points[points.length-1]!;
  if(points.length===1)return 0;
  if(points.length===2){
    const dx=b.x-a.x,dy=b.y-a.y;
    const len=dx*dx+dy*dy;
    return len===0?0:Math.max(0,Math.min(1,((target.x-a.x)*dx+(target.y-a.y)*dy)/len));
  }
  return closestParameterOnCubic(a,{
    control1:points.length===3?lerp(a,points[1]!,2/3):points[1]!,
    control2:points.length===3?lerp(b,points[1]!,2/3):points[2]!,
  },b,target);
}
function pairedSegments(before:string,after:string):SegmentPair[]|null{
  const a=parseOutline(before),b=parseOutline(after);
  if(!a||!b||a.length!==b.length)return null;
  const pairs:SegmentPair[]=[];
  let p:Point|undefined,q:Point|undefined,originP:Point|undefined,originQ:Point|undefined;
  for(let i=0;i<a.length;i++){
    const old=a[i]!,next=b[i]!;
    if(old.cmd!==next.cmd||old.values.length!==next.values.length)return null;
    const points=(values:number[])=>Array.from({length:values.length/2},(_,j)=>({x:values[2*j]!,y:values[2*j+1]!}));
    const left=points(old.values),right=points(next.values);
    if(old.cmd==="M"){
      p=originP=left[0]!;q=originQ=right[0]!;
      pairs.push({before:[p],after:[q]});
      continue;
    }
    if(!p||!q||!originP||!originQ)return null;
    if(old.cmd==="Z"){
      pairs.push({before:[p,originP],after:[q,originQ]});
      p=originP;q=originQ;
    }else{
      pairs.push({before:[p,...left],after:[q,...right]});
      p=left[left.length-1]!;q=right[right.length-1]!;
    }
  }
  return pairs;
}
/** Track the same segment and parameter on a topology-preserving deformation.
 * Retain any deliberate offset from the original boundary, rather than
 * forcing a manual marker onto a different stroke or counter. */
export function glyphMorphPatch(item:LetteringItem,pathData:string):MorphPatch|null{
  if(item.kind!=="outline"||!item.pathData)return null;
  if(!item.joinAnchors)return {pathData};
  if(pathData===item.pathData)return {pathData,joinAnchors:item.joinAnchors};
  const pairs=pairedSegments(item.pathData,pathData);
  if(!pairs?.length)return null;
  const joinAnchors={...item.joinAnchors};
  for(const side of ["entry","exit"] as const){
    const anchor=item.joinAnchors[side];
    if(!anchor)continue;
    if(!Number.isFinite(anchor.x)||!Number.isFinite(anchor.y))return null;
    let best=Infinity,shift:Point|undefined;
    for(const pair of pairs){
      const t=nearestParameter(pair.before,anchor);
      const old=at(pair.before,t);
      const distance=Math.hypot(old.x-anchor.x,old.y-anchor.y);
      if(distance<best){
        best=distance;
        shift=at(pair.after.map((p,i)=>({x:p.x-pair.before[i]!.x,y:p.y-pair.before[i]!.y})),t);
      }
    }
    if(!shift)return null;
    const point={x:anchor.x+shift.x,y:anchor.y+shift.y};
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;
    joinAnchors[side]=point;
  }
  return {pathData,joinAnchors};
}
