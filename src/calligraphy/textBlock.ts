import type { LetteringItem } from "./model";

export interface TextBlockBaseline {
  textBlockId: string;
  lineIndex: number;
  /** Median glyph origin of the line: the baseline the line was composed on. */
  y: number;
  x1: number;
  x2: number;
}

/**
 * Editorial baseline guides for multi-line blocks, derived from the glyphs
 * themselves so they follow later moves. Rendering-only: never exported.
 */
export function textBlockBaselines(items: LetteringItem[]): TextBlockBaseline[] {
  const lines = new Map<string, LetteringItem[]>();
  for (const item of items) {
    if (item.kind !== "outline" || item.hidden || !item.textBlockId || item.lineIndex === undefined)
      continue;
    const key = `${item.textBlockId}:${item.lineIndex}`;
    const existing = lines.get(key) ?? [];
    existing.push(item);
    lines.set(key, existing);
  }
  const guides: TextBlockBaseline[] = [];
  for (const glyphs of lines.values()) {
    const ys = glyphs.map((g) => g.y - (g.baselineOffset ?? 0)).sort((a, b) => a - b);
    const xs = glyphs.map((g) => g.x);
    guides.push({
      textBlockId: glyphs[0]!.textBlockId!,
      lineIndex: glyphs[0]!.lineIndex!,
      y: ys[Math.floor(ys.length / 2)]!,
      x1: Math.min(...xs) - 24,
      x2: Math.max(...xs) + 24,
    });
  }
  return guides.sort(
    (a, b) => a.textBlockId.localeCompare(b.textBlockId) || a.lineIndex - b.lineIndex,
  );
}
