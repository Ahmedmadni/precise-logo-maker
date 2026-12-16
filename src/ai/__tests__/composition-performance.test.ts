import { describe, expect, it } from "vitest";
import type { LetteringItem } from "../../calligraphy/model";
import { preciseGlyphBounds } from "../../calligraphy/morph";
import { compositionSuggestions } from "../composition-suggestions";

/**
 * P18 performance budget for large compositions (100+ glyphs).
 * Measured on the development machine: ~6 ms per suggestions run and
 * <1 ms for 150 precise bounds. Budgets keep ~40x headroom so slow CI
 * does not flake, while still catching an accidental quadratic blow-up
 * or per-glyph re-parse regression.
 */
const glyphs: LetteringItem[] = Array.from({ length: 150 }, (_, i) => ({
  id: `g${i}`,
  kind: "outline",
  x: 50 + (i % 15) * 60,
  y: 100 + Math.floor(i / 15) * 60,
  size: 200,
  rotation: (i % 7) - 3,
  color: "#1d4ed8",
  unitsPerEm: 1000,
  pathData: "M 0 0 L 200 0 C 260 120 260 380 200 500 L 0 500 C -60 380 -60 120 0 0 Z",
}));

describe("large-composition performance budget (P18)", () => {
  it("analyses 150 glyphs well inside the interaction budget", () => {
    const start = performance.now();
    const suggestions = compositionSuggestions(glyphs, { width: 1000, height: 800 });
    const elapsed = performance.now() - start;
    expect(Array.isArray(suggestions)).toBe(true);
    expect(elapsed).toBeLessThan(250);
  });

  it("computes precise bounds for 150 glyphs quickly", () => {
    const start = performance.now();
    for (const glyph of glyphs) preciseGlyphBounds(glyph);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
