import polygonClipping, { type Geom } from "polygon-clipping";
import type { GlyphOutlineBand, LetteringItem } from "./model";
import { safeColor } from "./model";
import { filledGlyphGeometry, geometryArea, geometryToOutlinePath } from "./bakeUnion";
import { offsetGeometry } from "./overlapGap";

const { difference } = polygonClipping;

/**
 * P09 — multiple outlines (borders) around a glyph.
 *
 * Each band is true filled geometry: the glyph silhouette offset to the
 * band's outer edge minus the silhouette offset to its inner edge, reusing
 * the bakeUnion flattening and the P08 ring offset. The transparent `gap`
 * before a band is therefore real transparency in canvas and in
 * SVG/PNG/PDF export, never a painted-over stroke. Bands stack in array
 * order per position: outside bands accumulate outward, inside bands
 * accumulate inward, center bands are centered on the ink edge shifted by
 * their gap. The glyph's own pathData is untouched until baking, which
 * turns every band into a separate editable outline item.
 */

export const MAX_OUTLINE_BANDS = 8;
export const clampBandWidth = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;

export interface RenderedBand {
  band: GlyphOutlineBand;
  /** Outline-convention pathData (y flipped), render with scale(1 -1). */
  path: string;
  area: number;
}

const bandGeometry = (
  geom: Geom,
  outer: number,
  inner: number,
  join: GlyphOutlineBand["join"],
): Geom | null => {
  const outerGeom = offsetGeometry(geom, outer, join);
  if (!outerGeom) return null;
  if (inner === outer) return null;
  const innerGeom = offsetGeometry(geom, inner, join);
  // Inner silhouette collapsed (thin glyph, deep inside band): the band
  // fills everything that remains.
  if (!innerGeom) return outerGeom;
  try {
    const band = difference(outerGeom, innerGeom);
    return band.length && geometryArea(band) > 0.01 ? band : null;
  } catch {
    return null;
  }
};

/** Compute every band's geometry from the glyph's current transform, so
 * bands follow the glyph live. Empty for non-outline glyphs. */
export function outlineBandGeometries(item: LetteringItem): RenderedBand[] {
  if (item.kind !== "outline" || !item.pathData || item.hidden) return [];
  const bands = (item.outlines ?? []).slice(0, MAX_OUTLINE_BANDS);
  if (!bands.length) return [];
  const geom = filledGlyphGeometry({ ...item, weight: 0 });
  if (!geom) return [];
  // Optical weight is ink: bands measure from the ink edge.
  const base = Math.max(0, Math.min(20, item.weight ?? 0)) / 2;
  let cumOutside = 0;
  let cumInside = 0;
  const rendered: RenderedBand[] = [];
  for (const band of bands) {
    const width = clampBandWidth(band.width);
    const gap = clampBandWidth(band.gap);
    if (width <= 0) continue;
    let outer: number;
    let inner: number;
    if (band.position === "inside") {
      const start = cumInside + gap;
      const end = start + width;
      cumInside = end;
      outer = base - start;
      inner = base - end;
    } else if (band.position === "center") {
      outer = base + gap + width / 2;
      inner = base + gap - width / 2;
    } else {
      const start = cumOutside + gap;
      const end = start + width;
      cumOutside = end;
      outer = base + end;
      inner = base + start;
    }
    const geometry = bandGeometry(geom, outer, inner, band.join ?? "round");
    if (!geometry) continue;
    const path = geometryToOutlinePath(geometry);
    if (!path || path.length > 500_000) continue;
    rendered.push({
      band: { ...band, color: safeColor(band.color), width, gap },
      path,
      area: geometryArea(geometry),
    });
  }
  return rendered;
}

/** SVG markup for the bands, drawn behind the glyph. The caller applies
 * the overlap-gap mask so bands are cut by live gaps too. */
export function outlineBandsSvg(item: LetteringItem): string {
  return outlineBandGeometries(item)
    .map(
      ({ band, path }) =>
        `  <path d="${path}" transform="scale(1 -1)" fill="${safeColor(band.color)}" fill-rule="evenodd" />`,
    )
    .join("\n");
}

export type BakeOutlinesResult =
  { ok: true; bands: LetteringItem[] } | { ok: false; reason: string };

/** Convert bands to separate editable outline items (world geometry,
 * size-1000 convention like P07/P08 bakes). */
export function bakeGlyphOutlines(item: LetteringItem): BakeOutlinesResult {
  const rendered = outlineBandGeometries(item);
  if (!rendered.length) return { ok: false, reason: "لا توجد حدود صالحة للتحويل على هذا الحرف" };
  return {
    ok: true,
    bands: rendered.map(({ band, path }) => ({
      id: `outline-band-${crypto.randomUUID()}`,
      kind: "outline" as const,
      x: 0,
      y: 0,
      size: 1000,
      unitsPerEm: 1000,
      rotation: 0,
      color: safeColor(band.color),
      fillRule: "evenodd" as const,
      pathData: path,
      sourceText: `حد - ${item.sourceText ?? "خط عربي"}`,
      bakedSourceIds: [item.id],
    })),
  };
}
