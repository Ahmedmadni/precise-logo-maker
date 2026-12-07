import type { LetteringItem } from "./model";
import { relayoutHarakat } from "./harakaAnchoring";

/** Resolve the same artwork for interactive previews and committed edits.
 * Only the edited glyph's mark stack (or both old/new owners of a mark)
 * can change. Avoid parsing every unrelated outline on each pointer frame. */
export function applyLetteringPatch(items:LetteringItem[],id:string,patch:Partial<LetteringItem>):LetteringItem[]{
  const target=items.find(item=>item.id===id);
  if(!target||!Object.entries(patch).some(([key,value])=>target[key as keyof LetteringItem]!==value))return items;
  const changed:LetteringItem={
    ...target,...patch,id:target.id,kind:target.kind,
    ...(target.kind==="haraka"&&(patch.x!==undefined||patch.y!==undefined)&&patch.anchorMode===undefined
      ?{anchorMode:"manual" as const}:{})
  };
  const owners=new Set<string>();
  if(target.kind==="outline")owners.add(target.id);
  if(target.kind==="haraka"){
    if(target.attachedToGlyphId)owners.add(target.attachedToGlyphId);
    if(changed.attachedToGlyphId)owners.add(changed.attachedToGlyphId);
  }
  if(!owners.size)return items.map(item=>item.id===id?changed:item);
  const affected=(item:LetteringItem)=>item.id===id||
    (item.kind==="outline"&&owners.has(item.id))||
    (item.kind==="haraka"&&!!item.attachedToGlyphId&&owners.has(item.attachedToGlyphId));
  const previous=items.filter(affected);
  const next=previous.map(item=>item.id===id?changed:item);
  const laidOut=new Map(relayoutHarakat(previous,next).map(item=>[item.id,item]));
  return items.map(item=>laidOut.get(item.id)??item);
}
