import { memo } from "react";
import type { LetteringItem } from "../../calligraphy/model";
import { HARAKAT, ORNAMENTS, fontFamily, letteringTransform, safePath } from "../../calligraphy/model";
import { buildRibbonPath } from "../../calligraphy/ribbonJoin";

interface LetteringGlyphProps {
  item: LetteringItem;
  selected: boolean;
  offset?: { x: number; y: number } | null;
  overridePath?: string | null;
  allItems?: LetteringItem[];
}

// Canvas snapshots are immutable. Index each array once rather than
// scanning the whole document twice for every memoized ribbon.
// The weak key releases the index when that snapshot leaves the UI/history.
const outlineIndexes = new WeakMap<LetteringItem[],Map<string,LetteringItem>>();
function findOutline(items:LetteringItem[]|undefined,id:string):LetteringItem|undefined{
  if(!items)return undefined;
  let index=outlineIndexes.get(items);
  if(!index){
    index=new Map();
    for(const item of items)if(item.kind==="outline"&&!index.has(item.id))index.set(item.id,item);
    outlineIndexes.set(items,index);
  }
  return index.get(id);
}

/** Only a bridge’s two outline endpoints affect its rendered geometry.
 * Store updates replace changed items, so reference equality also covers
 * live node previews, transformations and join-anchor edits. */
export function sameLetteringGlyphProps(prev: LetteringGlyphProps, next: LetteringGlyphProps): boolean {
  if (prev.item !== next.item || prev.selected !== next.selected ||
      prev.offset !== next.offset || prev.overridePath !== next.overridePath) return false;
  const ribbon = next.item.kind === "bridge" ? next.item.ribbon : undefined;
  if (!ribbon || prev.allItems === next.allItems) return true;
  return findOutline(prev.allItems, ribbon.sourceGlyphId) === findOutline(next.allItems, ribbon.sourceGlyphId) &&
    findOutline(prev.allItems, ribbon.targetGlyphId) === findOutline(next.allItems, ribbon.targetGlyphId);
}

export const LetteringGlyph = memo(function LetteringGlyph({ item, selected, offset, overridePath, allItems }: LetteringGlyphProps) {
  if (item.hidden) return null;
  const size = Number.isFinite(item.size)?Math.max(1, Math.min(1000, item.size)):48;
  const itemToDraw = offset ? { ...item, x: item.x + offset.x, y: item.y + offset.y } : item;
  const transform = letteringTransform(itemToDraw);
  const mark = item.kind === "haraka" ? HARAKAT.find((m) => m.id === item.mark)
    : item.kind === "ornament" ? ORNAMENTS.find((m) => m.id === item.ornament) : null;
  const unit = Number.isFinite(item.unitsPerEm)&&(item.unitsPerEm??0)>0?item.unitsPerEm!:1000;
  const scale = size / unit;
  const weight=Number.isFinite(item.weight)?Math.max(0,Math.min(20,item.weight??0)):0;
  const outline = item.kind === "outline" ? safePath(overridePath ?? item.pathData) : "";
  if (item.kind === "bridge") {
    const d = safePath(buildRibbonPath(item, allItems ?? []) ?? undefined);
    if (!d) return null;
    return (
      <g data-lettering-id={item.id}>
        <path d={d} fill={item.color}
          stroke={selected ? "var(--color-primary)" : "none"} strokeWidth={selected ? 1.6 : 0} />
        <path d={d} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" />
      </g>
    );
  }
  return (
    <g data-lettering-id={item.id} transform={transform}>
      {outline ? (
        <>
        <path d={outline} transform={`scale(${scale} ${-scale})`}
          fill={item.color} fillRule={item.fillRule ?? "nonzero"} stroke={item.color}
          strokeWidth={weight / scale}
          strokeLinejoin="round"
          style={selected ? { filter: "drop-shadow(0 0 1.8px var(--color-primary))" } : undefined} />
        <path d={outline} transform={`scale(${scale} ${-scale})`} fill="none"
          stroke="transparent" strokeWidth={Math.max(14, weight) / scale}
          pointerEvents="stroke" aria-hidden="true" />
        </>
      ) : mark ? (
        <path d={item.kind === "haraka" ? safePath(item.markPathData) || mark.path : mark.path}
          transform={`translate(${-size / 2} ${-size / 2}) scale(${size / 100})`}
          fill={item.color} fillRule="evenodd"
          stroke={selected ? "var(--color-primary)" : "none"}
          strokeWidth={selected ? 4 : 0} />
      ) : item.kind === "text" ? (
        <text x={0} y={0} fontSize={size} fontFamily={fontFamily(item.font)}
          direction="rtl" unicodeBidi="plaintext" textAnchor="middle"
          fill={item.color} stroke={selected ? "var(--color-primary)" : "none"}
          strokeWidth={selected ? 0.4 : 0} paintOrder="stroke">
          {item.text}
        </text>
      ) : null}
    </g>
  );
}, sameLetteringGlyphProps);
