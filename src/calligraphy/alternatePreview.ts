import type {LetteringItem} from "./model";
import {decorationBounds} from "./decorationPlacement";

/** Fit every visible outline into one world-coordinate frame. Comparing
 * two candidates with the same frame keeps their scale and position honest. */
export function alternatePreviewViewBox(...variants: LetteringItem[][]):string{
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const items of variants)for(const item of items){
    if(item.hidden)continue;
    const b=decorationBounds(item,items);
    if(!b||![b.minX,b.minY,b.maxX,b.maxY].every(Number.isFinite))continue;
    minX=Math.min(minX,b.minX);minY=Math.min(minY,b.minY);
    maxX=Math.max(maxX,b.maxX);maxY=Math.max(maxY,b.maxY);
  }
  if(![minX,minY,maxX,maxY].every(Number.isFinite))return "0 0 400 200";
  const width=Math.max(60,maxX-minX+36),height=Math.max(60,maxY-minY+36);
  return [minX/2+maxX/2-width/2,minY/2+maxY/2-height/2,width,height].join(" ");
}
