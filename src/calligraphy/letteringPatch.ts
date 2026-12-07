import type { LetteringItem } from "./model";
import { relayoutHarakat } from "./harakaAnchoring";

/** Resolve the same artwork for interactive previews and committed edits.
 * Attached automatic marks must follow the current outline, not jump only
 * after the slider or node drag is released. */
export function applyLetteringPatch(items:LetteringItem[],id:string,patch:Partial<LetteringItem>):LetteringItem[]{
  const target=items.find(item=>item.id===id);
  if(!target||!Object.entries(patch).some(([key,value])=>target[key as keyof LetteringItem]!==value))return items;
  return relayoutHarakat(items,items.map(item=>item.id===id?{
    ...item,...patch,id:item.id,kind:item.kind,
    ...(item.kind==="haraka"&&(patch.x!==undefined||patch.y!==undefined)&&patch.anchorMode===undefined
      ?{anchorMode:"manual" as const}:{})
  }:item));
}
