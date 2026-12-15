import polygonClipping, { type Geom } from "polygon-clipping";
import type { LetteringItem, OverlapGap } from "./model";
import { clampOverlapGapWidth } from "./model";
import { filledGlyphGeometry, geometryArea, geometryToOutlinePath } from "./bakeUnion";

const { union, difference, intersection } = polygonClipping;

/**
 * P08 — true transparent overlap gaps between glyphs.
 *
 * Live gaps are stored on the back glyph (`overlapGaps`) and rendered as an
 * SVG mask recomputed from the front glyph's current geometry expanded by
 * the gap width (see model.ts), so they follow the front glyph when it
 * moves and stay transparent on any background, in canvas and in
 * SVG/PNG/PDF export (PNG/PDF rasterise the same SVG). Neither glyph's
 * pathData changes.
 *
 * Baking converts one live gap into real outlines: the back glyph minus
 * the front glyph expanded by the width, using the same bakeUnion
 * flattening as P07. The expansion here is a miter-clamped ring offset
 * cleaned by union, so baked corners are mitered where the live mask's
 * stroke expansion is round — a sub-pixel-to-width difference at sharp
 * convex corners, documented rather than hidden.
 */

export type OverlapGapResult =
  | { ok: true; items: LetteringItem[]; backId: string; frontId: string; gapId: string }
  | { ok: false; reason: string };

const MIN_OVERLAP_AREA = 0.05;
const MAX_PATH_LENGTH = 500_000;

type Pt = [number, number];

const ringArea = (ring: Pt[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
};

/** Offset one closed ring by `delta` (positive expands the ring's interior
 * region, negative shrinks it). Miter joins clamped to 3x, bevel fallback. */
export type OffsetJoin = "round" | "miter" | "bevel";
function offsetRing(ringIn: Pt[], delta: number, join: OffsetJoin = "miter"): Pt[] | null {
  const ring = ringIn
    .slice(0, -1)
    .filter((p, i, all) => i === 0 || p[0] !== all[i - 1]![0] || p[1] !== all[i - 1]![1]);
  if (ring.length < 3 || delta === 0) return ring.length >= 3 ? ring : null;
  const area = ringArea(ring);
  if (!Number.isFinite(area) || area === 0) return null;
  // Outward normal of an edge for the ring's own winding.
  const sign = area > 0 ? 1 : -1;
  const n = ring.length;
  const normals: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % n]!;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    normals.push([(sign * dy) / len, (-sign * dx) / len]);
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = normals[(i + n - 1) % n]!;
    const next = normals[i]!;
    const [x, y] = ring[i]!;
    const mx = prev[0] + next[0];
    const my = prev[1] + next[1];
    const mLen = Math.hypot(mx, my);
    const dot = prev[0] * next[0] + prev[1] * next[1];
    if (mLen < 1e-9 || dot < -0.9 || join === "bevel") {
      // Bevel (or sharp reversal): both edge offsets, straight join.
      out.push([x + prev[0] * delta, y + prev[1] * delta]);
      out.push([x + next[0] * delta, y + next[1] * delta]);
      continue;
    }
    if (join === "round") {
      // Arc of radius |delta| between the two edge offsets.
      const a1 = Math.atan2(prev[1], prev[0]);
      let sweep = Math.atan2(next[1], next[0]) - a1;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const steps = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 8)));
      for (let step = 0; step <= steps; step++) {
        const angle = a1 + (sweep * step) / steps;
        out.push([x + Math.cos(angle) * delta, y + Math.sin(angle) * delta]);
      }
      continue;
    }
    // Miter point along the bisector so each edge shifts by exactly delta:
    // distance = delta / cos(phi/2), phi = angle between the two normals.
    const cosHalf = Math.sqrt(Math.max(0.01, (1 + dot) / 2));
    const length = Math.max(-3 * Math.abs(delta), Math.min(3 * Math.abs(delta), delta / cosHalf));
    out.push([x + (mx / mLen) * length, y + (my / mLen) * length]);
  }
  return out;
}

const closeRing = (ring: Pt[]): Pt[] => [...ring, ring[0]!];

/** Offset a filled geometry by a signed distance (positive expands,
 * negative shrinks; holes move the opposite way). Null when it collapses. */
export function offsetGeometry(geom: Geom, delta: number, join: OffsetJoin = "miter"): Geom | null {
  if (!Number.isFinite(delta)) return null;
  if (delta === 0) return geom;
  try {
    const polygons: Pt[][][] = [];
    for (const poly of geom as Pt[][][]) {
      const outer = offsetRing(poly[0]!, delta, join);
      if (!outer || outer.length < 3) continue;
      if (Math.sign(ringArea(outer)) !== Math.sign(ringArea(poly[0]!.slice(0, -1)))) continue;
      if (Math.abs(ringArea(outer)) < 0.01) continue;
      const rings: Pt[][] = [closeRing(outer)];
      for (const hole of poly.slice(1)) {
        const moved = offsetRing(hole, -delta, join);
        if (!moved || moved.length < 3) continue;
        if (Math.sign(ringArea(moved)) !== Math.sign(ringArea(hole.slice(0, -1)))) continue;
        if (Math.abs(ringArea(moved)) < 0.01) continue;
        rings.push(closeRing(moved));
      }
      polygons.push(rings);
    }
    if (!polygons.length) return null;
    const merged =
      polygons.length > 1
        ? union(polygons[0] as Geom, ...(polygons.slice(1) as Geom[]))
        : ([polygons[0]] as Geom);
    return merged.length && geometryArea(merged) > 0.01 ? merged : null;
  } catch {
    return null;
  }
}

/** Expand a filled geometry by `width` artboard px (holes shrink). */
export function expandGeometry(geom: Geom, width: number): Geom | null {
  return offsetGeometry(geom, clampOverlapGapWidth(width));
}

/** Actual ink overlap area between two outline glyphs, or null if either
 * cannot be flattened (open path, stroke weight, hidden). */
export function glyphOverlapArea(back: LetteringItem, front: LetteringItem): number | null {
  const a = filledGlyphGeometry(back);
  // Front weight is ink too, but geometry is taken from the path alone and
  // the weight is added back during expansion.
  const b = filledGlyphGeometry({ ...front, weight: 0 });
  if (!a || !b) return null;
  try {
    return geometryArea(intersection(a, b));
  } catch {
    return null;
  }
}

const validatePair = (
  items: LetteringItem[],
  backId: string,
  frontId: string,
): { back: LetteringItem; front: LetteringItem } | { reason: string } => {
  const back = items.find((item) => item.id === backId);
  const front = items.find((item) => item.id === frontId);
  if (!back || !front || backId === frontId) return { reason: "حدد حرفين مختلفين: خلفي وأمامي" };
  if (back.kind !== "outline" || front.kind !== "outline" || !back.pathData || !front.pathData)
    return { reason: "الفواصل الشفافة تعمل على الحروف المحوّلة إلى مسارات فقط" };
  if (back.hidden || front.hidden) return { reason: "أظهر الحرفين أولاً" };
  if ((back.weight ?? 0) !== 0)
    return { reason: "أزل السُمك الإضافي Stroke من الحرف الخلفي قبل إنشاء الفاصل" };
  return { back, front };
};

/** Add or update the live gap between a back/front pair. Pure: returns a
 * new items array; neither glyph's geometry is modified. */
export function applyOverlapGap(
  items: LetteringItem[],
  backId: string,
  frontId: string,
  width: number,
): OverlapGapResult {
  const pair = validatePair(items, backId, frontId);
  if ("reason" in pair) return { ok: false, reason: pair.reason };
  const overlap = glyphOverlapArea(pair.back, pair.front);
  if (overlap === null)
    return {
      ok: false,
      reason: "تعذر تحويل أحد الحرفين إلى حدود متجهة سليمة (مسار مفتوح أو غير صالح)",
    };
  if (overlap <= MIN_OVERLAP_AREA)
    return {
      ok: false,
      reason: "لا يوجد تداخل فعلي بين الحرفين؛ قرّبهما حتى يتقاطع الحبر ثم أنشئ الفاصل",
    };
  const existing = (pair.back.overlapGaps ?? []).find((gap) => gap.frontId === frontId);
  const gap: OverlapGap = {
    id: existing?.id ?? `gap-${crypto.randomUUID()}`,
    frontId,
    width: clampOverlapGapWidth(width),
  };
  const next = items.map((item) =>
    item.id === backId
      ? {
          ...item,
          overlapGaps: [
            ...(item.overlapGaps ?? []).filter((candidate) => candidate.frontId !== frontId),
            gap,
          ],
        }
      : item,
  );
  return { ok: true, items: next, backId, frontId, gapId: gap.id };
}

export function removeOverlapGap(
  items: LetteringItem[],
  backId: string,
  gapId: string,
): LetteringItem[] {
  return items.map((item) =>
    item.id === backId
      ? { ...item, overlapGaps: (item.overlapGaps ?? []).filter((gap) => gap.id !== gapId) }
      : item,
  );
}

export type BakeOverlapGapResult =
  | { ok: true; outline: LetteringItem; backId: string; frontId: string }
  | { ok: false; reason: string };

/** Convert one live gap into final outlines: back minus front expanded by
 * the gap width. The front glyph is untouched; the caller retains the
 * original back glyph hidden so the conversion stays reversible. */
export function bakeOverlapGap(
  items: LetteringItem[],
  backId: string,
  gapId: string,
): BakeOverlapGapResult {
  const back = items.find((item) => item.id === backId);
  const gap = back?.overlapGaps?.find((candidate) => candidate.id === gapId);
  if (!back || !gap) return { ok: false, reason: "لم يُعثر على الفاصل المطلوب تحويله" };
  const pair = validatePair(items, backId, gap.frontId);
  if ("reason" in pair) return { ok: false, reason: pair.reason };
  const backGeom = filledGlyphGeometry(pair.back);
  const frontGeom = filledGlyphGeometry({ ...pair.front, weight: 0 });
  if (!backGeom || !frontGeom)
    return { ok: false, reason: "تعذر تحويل أحد الحرفين إلى حدود متجهة سليمة" };
  // The front's optical weight is part of its ink, as in the live mask.
  const expanded = expandGeometry(
    frontGeom,
    clampOverlapGapWidth(gap.width) + Math.max(0, Math.min(20, pair.front.weight ?? 0)) / 2,
  );
  if (!expanded) return { ok: false, reason: "تعذر توسيع حدود الحرف الأمامي هندسيًا" };
  try {
    const cut = difference(backGeom, expanded);
    if (!cut.length || geometryArea(cut) <= MIN_OVERLAP_AREA)
      return { ok: false, reason: "الفاصل يستهلك الحرف الخلفي بالكامل؛ قلّل عرضه أولاً" };
    const path = geometryToOutlinePath(cut);
    if (!path || path.length > MAX_PATH_LENGTH)
      return { ok: false, reason: "المسار الناتج كبير جدًا" };
    return {
      ok: true,
      backId,
      frontId: gap.frontId,
      outline: {
        id: `gap-baked-${crypto.randomUUID()}`,
        kind: "outline",
        x: 0,
        y: 0,
        size: 1000,
        unitsPerEm: 1000,
        rotation: 0,
        color: pair.back.color,
        fillRule: "evenodd",
        pathData: path,
        sourceText: `فاصل شفاف - ${pair.back.sourceText ?? "خط عربي"}`,
        bakedSourceIds: [backId],
        // Other live gaps on the back glyph survive the conversion.
        overlapGaps: (pair.back.overlapGaps ?? []).filter((candidate) => candidate.id !== gapId),
      },
    };
  } catch {
    return { ok: false, reason: "فشل تحويل الفاصل هندسيًا؛ لم يتغير المشروع" };
  }
}
