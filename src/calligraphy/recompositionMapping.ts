import type { LetteringItem } from "./model";

function inShapingOrder(glyphs: readonly LetteringItem[]): LetteringItem[] {
  const slots = glyphs.map(g => g.glyphIndex);
  return slots.every(s => s !== undefined && Number.isInteger(s) && s >= 0) &&
    new Set(slots).size === glyphs.length
    ? [...glyphs].sort((a,b) => a.glyphIndex! - b.glyphIndex!)
    : [...glyphs];
}

/** Only trust a font glyph ID with the same known font, word and units.
 * Custom font identifiers are not a fingerprint of the underlying font. */
function identity(g: LetteringItem): string | undefined {
  if (!g.font || /custom/i.test(g.font) || !g.sourceText ||
      g.unitsPerEm === undefined || g.fontGlyphId === undefined ||
      !Number.isInteger(g.fontGlyphId) || g.fontGlyphId < 0) return undefined;
  return JSON.stringify([g.font,g.sourceText,g.unitsPerEm,g.fontGlyphId]);
}

export function mapRecomposedGlyphs(previous: readonly LetteringItem[], current: readonly LetteringItem[]): Map<string,LetteringItem> {
  const before = inShapingOrder(previous), after = inShapingOrder(current);
  const result = new Map<string,LetteringItem>();
  const byId = new Map(after.map(g => [g.id,g]));
  const occurrences = (items: LetteringItem[]) => {
    const byKey = new Map<string,LetteringItem[]>();
    for (const g of items) {
      const key = identity(g);
      if (key === undefined) continue;
      const bucket = byKey.get(key) ?? [];
      bucket.push(g);
      byKey.set(key,bucket);
    }
    return byKey;
  };
  const oldKeys = occurrences(before), newKeys = occurrences(after);
  const reserved = new Set<string>();
  for (const g of before) {
    const target = byId.get(g.id);
    if (target) {result.set(g.id,target);reserved.add(target.id);}
  }
  for (const g of before) {
    if (result.has(g.id)) continue;
    const key = identity(g);
    if (key === undefined || oldKeys.get(key)?.length !== 1) continue;
    const matches = newKeys.get(key);
    const target = matches?.length === 1 ? matches[0] : undefined;
    if (target && !reserved.has(target.id)) {
      result.set(g.id,target);reserved.add(target.id);
    }
  }
  // Unmatched ligatures and legacy outlines remain approximate. Prefer
  // an unclaimed slot near the proportional rank; merging may require reuse.
  before.forEach((g,i) => {
    if (result.has(g.id) || !after.length) return;
    const expected = i * (after.length - 1) / Math.max(1,before.length - 1);
    const free = after.map((target,j)=>({target,j})).filter(({target})=>!reserved.has(target.id));
    free.sort((a,b)=>Math.abs(a.j-expected)-Math.abs(b.j-expected)||b.j-a.j);
    const target = free[0]?.target ?? after[Math.round(expected)]!;
    result.set(g.id,target);reserved.add(target.id);
  });
  return result;
}
