import { mapRecomposedGlyphs } from "./recompositionMapping";
/**
 * Anchored Arabic diacritics. This does not infer grammatical tashkeel:
 * it places only the marks explicitly selected by the designer.
 * Auto marks follow the current glyph outline; manually moved marks keep
 * their relative displacement when their owning glyph is translated.
 */
import type { HarakaId, LetteringItem } from "./model";
import { createHaraka, HARAKAT } from "./model";
import { glyphPointToWorld, worldToGlyphPoint } from "./pathEditor";
import { glyphMorphPatch } from "./morphJoinAnchors";
import { preciseGlyphBounds, precisePathBounds } from "./morph";

export type MarkPlacement = "above" | "below";
const BELOW = new Set<HarakaId>(["kasra", "tanween-kasr", "hamza-below", "subscript-alif", "small-yeh"]);
const STACK_SHADDA = new Set<HarakaId>(["fatha", "tanween-fath"]);
export const isBelowMark = (mark: HarakaId): boolean => BELOW.has(mark);

export interface CalligraphyGuideSettings {
  visible: boolean;
  snapEnabled: boolean;
  baselineY: number;
  upperOffset: number;
  ascenderOffset: number;
  lowerOffset: number;
  descenderOffset: number;
}
export const defaultCalligraphyGuides = (height: number): CalligraphyGuideSettings => ({
  visible: false, snapEnabled: false, baselineY: height / 2,
  upperOffset: -210, ascenderOffset: -125, lowerOffset: 75, descenderOffset: 165,
});

export function glyphWorldBounds(glyph: LetteringItem):
{ minX: number; minY: number; maxX: number; maxY: number } | null {
  // Use the actual transformed Bézier extrema, not the control polygon.
  // Controls can extend far beyond the visible ink and displace auto marks.
  const bounds = preciseGlyphBounds(glyph);
  if (!bounds) return null;
  const maxX = bounds.x + bounds.width, maxY = bounds.y + bounds.height;
  if (![maxX, maxY].every(Number.isFinite)) return null;
  return { minX: bounds.x, minY: bounds.y, maxX, maxY };
}
const realSize = (item: LetteringItem) => Math.max(1, Math.min(250, item.size));
// Match the SVG mark's actual affine transform and continuous curve extrema.
function markVerticalExtent(item: LetteringItem): number {
  const path = item.markPathData || HARAKAT.find((mark) => mark.id === item.mark)?.path;
  const size = Number.isFinite(item.size) ? Math.max(1, Math.min(1000, item.size)) : 48;
  const origin={...item,x:0,y:0,unitsPerEm:100};
  const bounds=path?precisePathBounds(path,(x,y)=>glyphPointToWorld(origin,x-50,50-y)):null;
  return bounds?Math.max(Math.abs(bounds.y),Math.abs(bounds.y+bounds.height)):size/2;
}
function smartMarkPosition(glyph: LetteringItem, mark: LetteringItem, tier: number, stackDistance?: number, bounds = glyphWorldBounds(glyph), clearance = markVerticalExtent(mark)) {
  if (!bounds) {
    const sign = mark.mark && isBelowMark(mark.mark) ? 1 : -1;
    return { x: glyph.x, y: glyph.y + sign * (glyph.size * 0.8 + (stackDistance ?? tier * realSize(mark) * 0.65)) };
  }
  const below = mark.mark && isBelowMark(mark.mark);
  const size = realSize(mark);
  const margin = Math.max(9, Math.min(30, glyph.size * 0.12));
  const gap = stackDistance ?? tier * size * 0.67;
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: below ? bounds.maxY + margin + clearance + gap : bounds.minY - margin - clearance - gap,
  };
}

/**
 * Retain manually positioned marks and reanchor automatic marks after an
 * outline or position change. Auto placement is intentionally heuristic:
 * calligraphers can switch to manual mode for complex Thuluth compositions.
 */
export function relayoutHarakat(previous: LetteringItem[], current: LetteringItem[], preserveMarkPositions?: ReadonlySet<string>): LetteringItem[] {
  const before = new Map(previous.map((item) => [item.id, item]));
  const glyphs = new Map(current.filter((item) => item.kind === "outline").map((item) => [item.id, item]));
  // Arabic mark ordering must be independent of which toolbar button was
  // pressed first. Put the shadda closest to the outline, then its vowel
  // above it; below-base marks (kasra, tanween kasr) have a separate stack.
  // Manually positioned marks are deliberately not repositioned.
  const stacks = new Map<string, LetteringItem[]>();
  const originalOrder = new Map(current.map((item, i) => [item.id, i]));
  for (const item of current) {
    if (item.kind !== "haraka" || !item.attachedToGlyphId ||
      item.anchorMode === "manual" || !glyphs.has(item.attachedToGlyphId)) continue;
    const side = item.mark && isBelowMark(item.mark) ? "below" : "above";
    const key = item.attachedToGlyphId + ":" + side;
    const stack = stacks.get(key) ?? [];
    stack.push(item);
    stacks.set(key, stack);
  }
  const glyphBounds = new Map<string, ReturnType<typeof glyphWorldBounds>>();
  const markExtents = new Map<string,number>();
  const extent=(mark:LetteringItem)=>{
    const cached=markExtents.get(mark.id);
    if(cached!==undefined)return cached;
    const value=markVerticalExtent(mark);markExtents.set(mark.id,value);return value;
  };
  const tiers = new Map<string, number>();
  const distances = new Map<string, number>();
  for (const stack of stacks.values()) {
    stack.sort((a, b) =>
      Number(b.mark === "shadda") - Number(a.mark === "shadda") ||
      (a.stackOrder ?? 0) - (b.stackOrder ?? 0) ||
      (originalOrder.get(a.id) ?? 0) - (originalOrder.get(b.id) ?? 0));
    let distance = 0;
    stack.forEach((mark, tier) => {
      if (tier > 0) distance += 2 * extent(stack[tier - 1]!) + 4;
      tiers.set(mark.id, tier);
      distances.set(mark.id, distance);
    });
  }
  const marks = current.map((item) => {
    if (item.kind !== "haraka" || !item.attachedToGlyphId || preserveMarkPositions?.has(item.id)) return item;
    const glyph = glyphs.get(item.attachedToGlyphId);
    if (!glyph) return { ...item, attachedToGlyphId: undefined, anchorMode: "manual" as const };
    const earlier = before.get(glyph.id);
    if (item.anchorMode === "manual") {
      if (!earlier) return item;
      // P05: a manually placed mark keeps its relationship to its glyph
      // through translation, rotation, scaling AND outline deformation
      // (free deform, thickness, region drags), not just translation.
      // Map the mark into glyph-local coordinates of the earlier glyph,
      // carry that local point through the outline morph exactly like a
      // join anchor, then map back through the current glyph transform.
      const local = worldToGlyphPoint(earlier, item.x, item.y);
      if (!local || !Number.isFinite(local.x) || !Number.isFinite(local.y)) {
        const dx = glyph.x - earlier.x, dy = glyph.y - earlier.y;
        return dx || dy ? { ...item, x: item.x + dx, y: item.y + dy } : item;
      }
      let carried = local;
      if (earlier.pathData && glyph.pathData && earlier.pathData !== glyph.pathData) {
        const patch = glyphMorphPatch(
          { ...earlier, joinAnchors: { entry: local } }, glyph.pathData);
        if (patch?.joinAnchors?.entry) carried = patch.joinAnchors.entry;
      }
      const at = glyphPointToWorld(glyph, carried.x, carried.y);
      if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return item;
      return Math.abs(at.x - item.x) < 1e-9 && Math.abs(at.y - item.y) < 1e-9
        ? item : { ...item, x: at.x, y: at.y };
    }
    const tier = tiers.get(item.id) ?? 0;
    if(!glyphBounds.has(glyph.id))glyphBounds.set(glyph.id,glyphWorldBounds(glyph));
    const at = smartMarkPosition(glyph, item, tier, distances.get(item.id), glyphBounds.get(glyph.id)!, extent(item));
    return item.x===at.x&&item.y===at.y&&item.stackOrder===tier ? item : { ...item, ...at, stackOrder: tier };
  });
  return marks;
}

export function placeAttachedHaraka(
  mark: HarakaId, glyph: LetteringItem, existing: LetteringItem[] = [],
): LetteringItem {
  if (glyph.kind !== "outline") throw new Error("Attach marks only to outlined glyphs");
  const item = createHaraka(mark, glyph.x, glyph.y);
  item.color = glyph.color;
  item.attachedToGlyphId = glyph.id;
  item.anchorMode = "auto";
  item.stackOrder = existing.filter((s) => s.kind === "haraka" && s.attachedToGlyphId === glyph.id
    && !!s.mark && isBelowMark(s.mark) === isBelowMark(mark)).length;
  const at = smartMarkPosition(glyph, item, item.stackOrder);
  return { ...item, ...at };
}

export function mayStackShadda(mark: HarakaId, siblingMarks: LetteringItem[]): boolean {
  return STACK_SHADDA.has(mark) && siblingMarks.some((item) => item.mark === "shadda");
}

/** Keep artwork and diacritics linked when font substitution changes glyph IDs. */
export function remapMarksAfterRecomposition(
  oldItems: LetteringItem[], newGlyphs: LetteringItem[], oldGroupId: string,
): LetteringItem[] {
  const oldGlyphs = oldItems.filter(item => item.kind === "outline" && item.groupId === oldGroupId);
  const newWord = newGlyphs.filter(item => item.kind === "outline");
  const mapping = mapRecomposedGlyphs(oldGlyphs,newWord);
  const oldById = new Map(oldGlyphs.map(g=>[g.id,g]));
  const preserveManual = new Set<string>();
  const updated = oldItems.filter(item => item.groupId !== oldGroupId).map(item => {
    if (item.kind !== "haraka" || !item.attachedToGlyphId) return item;
    const origin = oldById.get(item.attachedToGlyphId);
    const target = mapping.get(item.attachedToGlyphId);
    if (!origin || !target) return item;
    if (item.anchorMode === "manual") {
      preserveManual.add(item.id);
      return {...item, attachedToGlyphId: target.id, x: item.x + (target.x-origin.x), y: item.y + (target.y-origin.y)};
    }
    return { ...item, attachedToGlyphId: target.id };
  });
  const merged = [...updated, ...newGlyphs];
  return relayoutHarakat(oldItems, merged, preserveManual);
}

/** Magnetically align an outlined glyph origin to the baseline if enabled. */
export function snapGlyphToBaseline(
  item: LetteringItem, guides: CalligraphyGuideSettings | undefined, threshold = 12,
): LetteringItem {
  if (item.kind !== "outline" || !guides?.snapEnabled || !Number.isFinite(guides.baselineY)) return item;
  const delta = guides.baselineY - item.y;
  if (Math.abs(delta) > threshold) return item;
  return { ...item, y: guides.baselineY,
    baselineOffset: (item.baselineOffset ?? 0) + delta };
}
