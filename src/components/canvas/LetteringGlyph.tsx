import { memo, useMemo } from "react";
import type { LetteringItem } from "../../calligraphy/model";
import { HARAKAT, ORNAMENTS, fontFamily, letteringTransform, overlapGapMaskId, overlapGapStrokeWidth, safePath, validOverlapGaps } from "../../calligraphy/model";
import { buildRibbonPath } from "../../calligraphy/ribbonJoin";
import { outlineBandGeometries } from "../../calligraphy/multipleOutlines";
import { gradientPaintId, linearGradientEndpoints, normalizeFillGradient } from "../../core/gradient";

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
  if (prev.allItems === next.allItems) return true;
  const ribbon = next.item.kind === "bridge" ? next.item.ribbon : undefined;
  if (ribbon && (findOutline(prev.allItems, ribbon.sourceGlyphId) !== findOutline(next.allItems, ribbon.sourceGlyphId) ||
    findOutline(prev.allItems, ribbon.targetGlyphId) !== findOutline(next.allItems, ribbon.targetGlyphId))) return false;
  // Live overlap-gap masks are recomputed from the front glyphs, so a front
  // glyph moving must re-render the back glyph even though it did not change.
  for (const gap of next.item.overlapGaps ?? []) {
    if (findOutline(prev.allItems, gap.frontId) !== findOutline(next.allItems, gap.frontId)) return false;
  }
  return true;
}

export const LetteringGlyph = memo(function LetteringGlyph({ item, selected, offset, overridePath, allItems }: LetteringGlyphProps) {
  const bands = useMemo(() => item.kind === "outline" && !item.hidden
    ? outlineBandGeometries(offset ? { ...item, x: item.x + offset.x, y: item.y + offset.y } : item)
    : [], [item, offset]);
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
  const gradient = normalizeFillGradient(item.fillGradient);
  const paintId = gradientPaintId(item.id);
  const fillPaint = gradient ? `url(#${paintId})` : item.color;
  const ends = gradient?.type === "linear" ? linearGradientEndpoints(gradient.angle) : null;
  const gradientDef = gradient ? (
    <defs>
      {gradient.type === "radial" ? (
        <radialGradient id={paintId} cx={0.5} cy={0.5} r={0.5}>
          {gradient.stops.map((s, i) => (
            <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
          ))}
        </radialGradient>
      ) : (
        <linearGradient id={paintId} x1={ends!.x1} y1={ends!.y1} x2={ends!.x2} y2={ends!.y2}>
          {gradient.stops.map((s, i) => (
            <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
          ))}
        </linearGradient>
      )}
    </defs>
  ) : null;
  if (item.kind === "bridge") {
    const d = safePath(buildRibbonPath(item, allItems ?? []) ?? undefined);
    if (!d) return null;
    return (
      <g data-lettering-id={item.id}>
        {gradientDef}
        <path d={d} fill={fillPaint}
          stroke={selected ? "var(--color-primary)" : "none"} strokeWidth={selected ? 1.6 : 0} />
        <path d={d} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" />
      </g>
    );
  }
  const gaps = outline && allItems ? validOverlapGaps(item, allItems) : [];
  const maskId = gaps.length ? overlapGapMaskId(item) : undefined;
  return (
    <>
    {gradientDef}
    {maskId && <defs><mask id={maskId} maskUnits="userSpaceOnUse" x={-100000} y={-100000} width={200000} height={200000}>
      <rect x={-100000} y={-100000} width={200000} height={200000} fill="#fff" />
      {gaps.map(({ gap, front }) => {
        const frontUnit = Number.isFinite(front.unitsPerEm) && (front.unitsPerEm ?? 0) > 0 ? front.unitsPerEm! : 1000;
        const frontScale = (Number.isFinite(front.size) ? Math.max(1, Math.min(1000, front.size)) : 48) / frontUnit;
        return <g key={gap.id} transform={letteringTransform(front)}>
          <path d={safePath(front.pathData)} transform={`scale(${frontScale} ${-frontScale})`}
            fill="#000" fillRule={front.fillRule ?? "nonzero"} stroke="#000"
            strokeWidth={overlapGapStrokeWidth(front, gap.width)} strokeLinejoin="round" />
        </g>;
      })}
    </mask></defs>}
    {bands.length > 0 && <g mask={maskId ? `url(#${maskId})` : undefined} aria-hidden="true">
      {bands.map(({ band, path }) => <path key={band.id} d={path} transform="scale(1 -1)"
        fill={band.color} fillRule="evenodd" pointerEvents="none" />)}
    </g>}
    <g data-lettering-id={item.id} transform={transform} mask={maskId ? `url(#${maskId})` : undefined}>
      {outline ? (
        <>
        <path d={outline} transform={`scale(${scale} ${-scale})`}
          fill={fillPaint} fillRule={item.fillRule ?? "nonzero"} stroke={item.color}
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
          fill={fillPaint} fillRule="evenodd"
          stroke={selected ? "var(--color-primary)" : "none"}
          strokeWidth={selected ? 4 : 0} />
      ) : item.kind === "text" ? (
        <text x={0} y={0} fontSize={size} fontFamily={fontFamily(item.font)}
          direction="rtl" unicodeBidi="plaintext" textAnchor="middle"
          fill={fillPaint} stroke={selected ? "var(--color-primary)" : "none"}
          strokeWidth={selected ? 0.4 : 0} paintOrder="stroke">
          {item.text}
        </text>
      ) : null}
    </g>
    </>
  );
}, sameLetteringGlyphProps);
