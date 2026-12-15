import type { LetteringItem } from "./model";
import { preciseGlyphBounds } from "./morph";
import { composeWordLayout, type LetteringPatchEntry } from "./kelkComposition";

/**
 * P11 — Diwani / Jali Diwani workspace core.
 *
 * Honesty constraints, same as P10:
 * - No bundled font is a professional Diwani or Jali Diwani font, so this
 *   workspace never claims Diwani shaping or alternates. It is a flow /
 *   density / composition environment over whatever outlines the designer
 *   shaped, ideally from a licensed imported Diwani font.
 * - Diwani vs Jali is a real behavioural difference, not a renamed label:
 *   Diwani defaults to a flowing single sweep with moderate overlap;
 *   Jali defaults to much higher density, stronger curl, alternating
 *   level lift (stacked composition) and filled circular/elliptical
 *   distribution with a negative-space readout for mark/ornament filling.
 * - The negative-space / balance numbers are bounding-box approximations
 *   for the designer's eye, not ink-area proofs.
 */

export type DiwaniMode = "diwani" | "jali";

export interface DiwaniSettings {
  mode: DiwaniMode;
  /** Letter slant (skewX degrees; negative leans with the Diwani sweep). */
  slantDeg: number;
  /** Curl / wrap amount 0–100: progressive rotation + sweep lift. */
  curl: number;
  /** Density / closeness 0–100: pull toward the composition centre. */
  density: number;
  /** Show editor-only composition guides (never exported). */
  showGuides: boolean;
}

export const DIWANI_PRESETS: Record<DiwaniMode, DiwaniSettings> = {
  diwani: { mode: "diwani", slantDeg: -12, curl: 40, density: 30, showGuides: false },
  jali: { mode: "jali", slantDeg: -8, curl: 75, density: 80, showGuides: false },
};

export const DEFAULT_DIWANI_SETTINGS: DiwaniSettings = { ...DIWANI_PRESETS.diwani };

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

/** Bounded settings from any (possibly legacy/malformed) stored value. */
export function sanitizeDiwaniSettings(
  value: Partial<DiwaniSettings> | undefined | null,
): DiwaniSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_DIWANI_SETTINGS };
  const mode: DiwaniMode = value.mode === "jali" ? "jali" : "diwani";
  const preset = DIWANI_PRESETS[mode];
  return {
    mode,
    slantDeg: clamp(Number(value.slantDeg), -35, 15, preset.slantDeg),
    curl: clamp(Number(value.curl), 0, 100, preset.curl),
    density: clamp(Number(value.density), 0, 100, preset.density),
    showGuides: value.showGuides === true,
  };
}

const round = (n: number) => Number(n.toFixed(2));

function flowGlyphs(items: LetteringItem[]): LetteringItem[] {
  return items
    .filter((i) => !i.hidden && (i.kind === "outline" || i.kind === "text"))
    .sort((a, b) => b.x - a.x); // Arabic reading order, right to left
}

/**
 * Apply the Diwani flow to a word/group in one patch set (one undo entry
 * at the store): slant on every glyph, progressive curl rotation along
 * the RTL reading order, a sweeping lift, density pull toward the centre,
 * and — in Jali mode only — alternating level lift so letters stack into
 * the dense filled composition. Diwani stays a single flowing line.
 */
export function applyDiwaniFlow(
  items: LetteringItem[],
  settings: DiwaniSettings,
): LetteringPatchEntry[] {
  const s = sanitizeDiwaniSettings(settings);
  const glyphs = flowGlyphs(items);
  if (glyphs.length < 2) return [];
  const avgSize = glyphs.reduce((sum, g) => sum + g.size, 0) / glyphs.length;
  if (!Number.isFinite(avgSize) || avgSize <= 0) return [];
  const centreX = glyphs.reduce((sum, g) => sum + g.x, 0) / glyphs.length;
  const baseY = glyphs[0]!.y;
  const pull = (s.density / 100) * 0.45; // max 45% toward centre
  const sweep = (s.curl / 100) * avgSize * 0.35;
  const levelLift = s.mode === "jali" ? (s.density / 100) * avgSize * 0.3 : 0;
  return glyphs.map((g, idx) => {
    const t = glyphs.length > 1 ? idx / (glyphs.length - 1) : 0; // 0 right → 1 left
    const rotation = round((t - 0.5) * (s.curl / 100) * 36);
    const lift = -Math.sin(t * Math.PI) * sweep + (idx % 2 === 0 ? -levelLift / 2 : levelLift / 2);
    return {
      id: g.id,
      patch: {
        x: round(g.x + (centreX - g.x) * pull),
        y: round(baseY + lift),
        rotation,
        skewX: s.slantDeg,
      },
    };
  });
}

export type DiwaniDistribution = "arc" | "circle" | "ellipse";

/**
 * Distribute a word on an arc / circle / ellipse by reusing the Kelk
 * composition engine. Density tightens the orbit radius; Jali keeps glyph
 * tangents (filled round composition) while Diwani keeps letters upright
 * on the sweep. Curl scales the arc height.
 */
export function distributeDiwani(
  items: LetteringItem[],
  shape: DiwaniDistribution,
  settings: DiwaniSettings,
): LetteringPatchEntry[] {
  const s = sanitizeDiwaniSettings(settings);
  const glyphs = flowGlyphs(items);
  if (glyphs.length < 2) return [];
  if (shape === "arc") {
    return composeWordLayout(glyphs, "arch", 0.4 + (s.curl / 100) * 1.6);
  }
  return composeWordLayout(glyphs, shape, 1, {
    aspect: shape === "ellipse" ? 1.5 : 1,
    radiusScale: 1 + (100 - s.density) / 100,
    tangent: true,
    keepUpright: s.mode === "diwani",
    equalArc: true,
  });
}

export interface DiwaniMeasure {
  glyphs: number;
  /** Ink-bounds area as % of the composition bounding box (approximation). */
  fillPercent: number;
  /** 100 − fill: the negative space available for marks/ornaments. */
  negativePercent: number;
  /** Area-weighted centre offset from geometric centre, px (approximation). */
  balanceOffsetPx: number;
}

/**
 * Approximate negative-space / balance readout from precise ink bounds.
 * Overlapping bounds double-count ink, so in dense Jali work the fill
 * figure is an upper bound — it is an indicator, not a measurement proof.
 */
export function measureDiwaniSelection(items: LetteringItem[]): DiwaniMeasure | null {
  const bounds = items
    .filter((item) => !item.hidden && item.kind === "outline")
    .map((item) => preciseGlyphBounds(item))
    .filter((b): b is NonNullable<typeof b> => !!b && b.width > 0 && b.height > 0);
  if (!bounds.length) return null;
  const minX = Math.min(...bounds.map((b) => b.x));
  const maxX = Math.max(...bounds.map((b) => b.x + b.width));
  const minY = Math.min(...bounds.map((b) => b.y));
  const maxY = Math.max(...bounds.map((b) => b.y + b.height));
  const boxArea = Math.max(1, (maxX - minX) * (maxY - minY));
  const inkArea = bounds.reduce((sum, b) => sum + b.width * b.height, 0);
  const fill = Math.min(100, Math.round((inkArea / boxArea) * 100));
  const weightedCx =
    bounds.reduce((sum, b) => sum + (b.x + b.width / 2) * b.width * b.height, 0) / inkArea;
  return {
    glyphs: bounds.length,
    fillPercent: fill,
    negativePercent: 100 - fill,
    balanceOffsetPx: round(weightedCx - (minX + maxX) / 2),
  };
}

export interface DiwaniGuideGeometry {
  ellipse: { cx: number; cy: number; rx: number; ry: number };
  /** Slant guide lines (x1,y1)-(x2,y2) echoing the letter slant. */
  slantLines: { x1: number; y1: number; x2: number; y2: number }[];
}

/**
 * Editor-only composition guides: a centred ellipse (tighter and rounder
 * in Jali mode) plus slant lines at the current slant angle. Guides are
 * never part of the document artwork or any export.
 */
export function diwaniGuideGeometry(
  width: number,
  height: number,
  settings: DiwaniSettings,
): DiwaniGuideGeometry | null {
  const s = sanitizeDiwaniSettings(settings);
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  const tight = 1 - (s.density / 100) * 0.25;
  const rx = (width / 2) * 0.8 * tight;
  const ry = s.mode === "jali" ? rx * 0.92 : (height / 2) * 0.55 * tight;
  const dx = Math.tan((s.slantDeg * Math.PI) / 180) * height;
  const slantLines = [0.25, 0.5, 0.75].map((f) => ({
    x1: round(width * f - dx / 2),
    y1: height,
    x2: round(width * f + dx / 2),
    y2: 0,
  }));
  return { ellipse: { cx: width / 2, cy: height / 2, rx: round(rx), ry: round(ry) }, slantLines };
}
