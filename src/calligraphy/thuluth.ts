import type { LetteringItem } from "./model";
import { preciseGlyphBounds } from "./morph";
import { moveGlyphRegion, moveSemanticGlyphPart } from "./glyphRegions";

/**
 * P10 — Thuluth workspace core.
 *
 * Honesty constraints baked into the design:
 * - No bundled font in this project is a professional Thuluth font (Amiri,
 *   Scheherazade New and Noto Naskh are naskh, Aref Ruqaa is ruqaa, Gulzar
 *   is nastaliq). The workspace therefore never claims Thuluth shaping; it
 *   is a composition/proportion environment that works on whatever outlines
 *   the designer shaped, ideally from a licensed imported Thuluth font.
 * - "Ascender/head/tail" tools move GEOMETRIC regions (upper/lower bands)
 *   or contours the user manually labelled head/tail. There is no automatic
 *   semantic alif/lam detection.
 * - Nuqta (dot) proportions are adjustable measuring guides, not a claim
 *   that one historical proportion system fits every Thuluth school.
 */

export interface ThuluthSettings {
  /** Artboard pixels per nuqta (the rhombic dot unit). */
  nuqtaPx: number;
  /** Reference alif height in nuqta, drawn as a major guide. */
  alifNuqta: number;
  /** Show the nuqta measuring guides on the canvas (editor-only). */
  showNuqta: boolean;
}

export const DEFAULT_THULUTH_SETTINGS: ThuluthSettings = {
  nuqtaPx: 18,
  alifNuqta: 7,
  showNuqta: false,
};

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

/** Bounded settings from any (possibly legacy/malformed) stored value. */
export function sanitizeThuluthSettings(
  value: Partial<ThuluthSettings> | undefined | null,
): ThuluthSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_THULUTH_SETTINGS };
  return {
    nuqtaPx: clamp(Number(value.nuqtaPx), 2, 200, DEFAULT_THULUTH_SETTINGS.nuqtaPx),
    alifNuqta: clamp(Number(value.alifNuqta), 1, 24, DEFAULT_THULUTH_SETTINGS.alifNuqta),
    showNuqta: value.showNuqta === true,
  };
}

export interface NuqtaGuideLine {
  y: number;
  /** Signed distance from the baseline in nuqta (positive = above). */
  nuqta: number;
  major: boolean;
  label: string;
}

/**
 * Horizontal nuqta guide lines around the baseline: one line per nuqta,
 * major lines at the baseline and at the reference alif height. Lines are
 * clipped to the artboard and capped so a tiny nuqta cannot flood the SVG.
 */
export function nuqtaGuideLines(
  baselineY: number,
  artboardHeight: number,
  settings: ThuluthSettings,
): NuqtaGuideLine[] {
  const { nuqtaPx, alifNuqta } = sanitizeThuluthSettings(settings);
  if (![baselineY, artboardHeight].every(Number.isFinite) || artboardHeight <= 0) return [];
  const maxSteps = 120;
  const up = Math.min(maxSteps, Math.ceil(baselineY / nuqtaPx));
  const down = Math.min(maxSteps, Math.ceil((artboardHeight - baselineY) / nuqtaPx));
  const lines: NuqtaGuideLine[] = [];
  for (let step = -down; step <= up; step += 1) {
    const y = baselineY - step * nuqtaPx;
    if (y < 0 || y > artboardHeight) continue;
    const major = step === 0 || step === Math.round(alifNuqta);
    lines.push({
      y,
      nuqta: step,
      major,
      label:
        step === 0
          ? "سطر الأساس"
          : step === Math.round(alifNuqta)
            ? `ارتفاع الألف المرجعي (${alifNuqta} نقاط)`
            : `${Math.abs(step)} ${Math.abs(step) === 1 ? "نقطة" : "نقاط"} ${step > 0 ? "فوق" : "تحت"}`,
    });
  }
  return lines;
}

/** Convert an artboard-pixel length to nuqta units (1 decimal). */
export function measureInNuqta(px: number, settings: ThuluthSettings): number {
  const { nuqtaPx } = sanitizeThuluthSettings(settings);
  if (!Number.isFinite(px)) return 0;
  return Math.round((px / nuqtaPx) * 10) / 10;
}

export interface ThuluthMeasure {
  widthNuqta: number;
  heightNuqta: number;
  /** Ink-bounds centre offset from the selection centre, in nuqta. */
  balanceOffsetNuqta: number;
  glyphs: number;
}

/**
 * Approximate visual-balance readout from precise ink bounds: the offset
 * between the area-weighted bounds centre and the geometric centre.
 * It is an indicator for the designer's eye, not an optical proof.
 */
export function measureThuluthSelection(
  items: LetteringItem[],
  settings: ThuluthSettings,
): ThuluthMeasure | null {
  const bounds = items
    .filter((item) => !item.hidden && item.kind === "outline")
    .map((item) => preciseGlyphBounds(item))
    .filter((b): b is NonNullable<typeof b> => !!b && b.width > 0 && b.height > 0);
  if (!bounds.length) return null;
  const minX = Math.min(...bounds.map((b) => b.x));
  const maxX = Math.max(...bounds.map((b) => b.x + b.width));
  const minY = Math.min(...bounds.map((b) => b.y));
  const maxY = Math.max(...bounds.map((b) => b.y + b.height));
  const totalArea = bounds.reduce((sum, b) => sum + b.width * b.height, 0);
  const weightedCx =
    bounds.reduce((sum, b) => sum + (b.x + b.width / 2) * b.width * b.height, 0) / totalArea;
  return {
    widthNuqta: measureInNuqta(maxX - minX, settings),
    heightNuqta: measureInNuqta(maxY - minY, settings),
    balanceOffsetNuqta: measureInNuqta(weightedCx - (minX + maxX) / 2, settings),
    glyphs: bounds.length,
  };
}

export type ThuluthRegionTool = "ascender" | "descender" | "head" | "tail";

/**
 * Move a Thuluth region of one outline by `nuqta` dot units (positive =
 * further in the tool's direction: up for ascender/head, down for
 * descender/tail). Head/tail prefer contours the user labelled as such and
 * fall back to the geometric upper/lower band. Returns the new pathData,
 * or null when the glyph has no editable outline.
 */
export function applyThuluthRegionTool(
  item: LetteringItem,
  tool: ThuluthRegionTool,
  nuqta: number,
  settings: ThuluthSettings,
): string | null {
  if (item.kind !== "outline" || !item.pathData || !Number.isFinite(nuqta) || nuqta === 0)
    return null;
  const { nuqtaPx } = sanitizeThuluthSettings(settings);
  const unitsPerEm =
    Number.isFinite(item.unitsPerEm) && item.unitsPerEm! > 0 ? item.unitsPerEm! : 1000;
  const size = Number.isFinite(item.size) && item.size > 0 ? item.size : 100;
  // Artboard px -> glyph-local font units (y up in local space).
  const local = (nuqta * nuqtaPx * unitsPerEm) / size;
  if (!Number.isFinite(local) || Math.abs(local) > 2000) return null;
  const up = tool === "ascender" || tool === "head";
  const delta = { x: 0, y: up ? local : -local };
  if (tool === "head" || tool === "tail") {
    const semantic = moveSemanticGlyphPart(item.pathData, item.contourRoles, tool, delta);
    if (semantic) return semantic;
  }
  return moveGlyphRegion(item.pathData, up ? "upper" : "lower", delta);
}
