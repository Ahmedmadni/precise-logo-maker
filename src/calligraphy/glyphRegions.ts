import { moveOutlineContour, outlineContours, type ContourRole } from "./contourComposer";
import { outlineNodes, parseOutline } from "./pathEditor";

/**
 * P04 — head/body/tail glyph region controls.
 *
 * Two deliberately distinct kinds of "part" are supported, and the UI must
 * never conflate them:
 *
 * (a) GEOMETRIC regions (`GeometricGlyphRegion`): generic bands of the
 *     glyph's local bounding box (upper/middle/lower thirds, start/centre/end
 *     along the writing direction, inner/outer around the centre). They work
 *     on any outline, move points with a smoothstep weight, and leave far
 *     points exactly unchanged. They are NOT a semantic Arabic segmentation:
 *     the "upper" band is not automatically the letter's head.
 *
 * (b) SEMANTIC parts (`SemanticGlyphPart`): contours the user manually
 *     labelled through `contourRoles` (head/body/tail/join/dot/counter) in
 *     the contours panel. Only labelled contours move, as whole contours via
 *     the existing `moveOutlineContour`. There is no automatic font-dependent
 *     head/body/tail detection.
 *
 * Coordinates are glyph-local font units (x right, y up). In Arabic writing
 * direction the glyph "start" is its right side and the "end" its left side.
 */

export type GeometricGlyphRegion =
  "upper" | "middle" | "lower" | "start" | "center" | "end" | "inner" | "outer";

/** Manually labelled contour roles that can be dragged as a semantic part. */
export type SemanticGlyphPart = Exclude<ContourRole, "unassigned">;

export interface GlyphLocalBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

type Point = { x: number; y: number };

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
/** 0 at/below `from`, 1 at/above `to`, smooth in between. */
const ramp = (value: number, from: number, to: number) => smoothstep((value - from) / (to - from));

export function glyphLocalBounds(d: string): GlyphLocalBounds | null {
  const nodes = outlineNodes(d);
  if (!nodes.length) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const node of nodes) {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) return null;
    minX = Math.min(minX, node.x);
    maxX = Math.max(maxX, node.x);
    minY = Math.min(minY, node.y);
    maxY = Math.max(maxY, node.y);
  }
  if (!(maxX > minX) || !(maxY > minY)) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Weight (0..1) of a geometric region at a glyph-local point.
 * Far points weigh exactly 0 so joins/baseline areas stay pinned.
 */
export function geometricRegionWeight(
  region: GeometricGlyphRegion,
  point: Point,
  bounds: GlyphLocalBounds,
): number {
  if (
    ![point.x, point.y, bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(Number.isFinite)
  )
    return 0;
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  if (!(width > 0) || !(height > 0)) return 0;
  const u = (point.x - bounds.minX) / width; // 0 = left (end), 1 = right (start)
  const v = (point.y - bounds.minY) / height; // 0 = bottom, 1 = top
  switch (region) {
    case "upper":
      return ramp(v, 0.5, 0.85);
    case "lower":
      return ramp(1 - v, 0.5, 0.85);
    case "middle":
      return ramp(v, 0.15, 0.4) * ramp(1 - v, 0.15, 0.4);
    case "start":
      return ramp(u, 0.5, 0.85);
    case "end":
      return ramp(1 - u, 0.5, 0.85);
    case "center":
      return ramp(u, 0.15, 0.4) * ramp(1 - u, 0.15, 0.4);
    case "inner":
    case "outer": {
      // Normalised elliptical distance from the centre: ~0 centre, ~1 at the
      // middle of each bounding-box edge, >1 toward the corners.
      const r = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      return region === "inner" ? ramp(1 - r, 0.25, 0.65) : ramp(r, 0.35, 0.8);
    }
  }
}

/** Hard bound for one region drag, in glyph-local font units per axis. */
export const MAX_REGION_DELTA = 2000;

const validDelta = (delta: Point) =>
  Number.isFinite(delta.x) &&
  Number.isFinite(delta.y) &&
  Math.abs(delta.x) <= MAX_REGION_DELTA &&
  Math.abs(delta.y) <= MAX_REGION_DELTA;

/**
 * Move one geometric region of an outline by `delta` font units.
 * Anchors and Bézier controls share the same weight field, so curves stay
 * smooth and the result is real editable vector geometry. Points with
 * weight 0 keep their exact original coordinates.
 */
export function moveGlyphRegion(
  d: string,
  region: GeometricGlyphRegion,
  delta: Point,
): string | null {
  if (!validDelta(delta)) return null;
  const segments = parseOutline(d);
  if (!segments?.length) return null;
  if (delta.x === 0 && delta.y === 0) return d;
  const bounds = glyphLocalBounds(d);
  if (!bounds) return null;
  let changed = false;
  const warped = segments.map((segment) => {
    if (segment.cmd === "Z") return "Z";
    const values = [...segment.values];
    for (let i = 0; i < values.length; i += 2) {
      const point = { x: values[i]!, y: values[i + 1]! };
      const weight = geometricRegionWeight(region, point, bounds);
      if (weight === 0) continue;
      values[i] = point.x + delta.x * weight;
      values[i + 1] = point.y + delta.y * weight;
      if (
        !Number.isFinite(values[i]) ||
        !Number.isFinite(values[i + 1]) ||
        Math.abs(values[i]!) > 100_000 ||
        Math.abs(values[i + 1]!) > 100_000
      )
        return null;
      changed = true;
    }
    return segment.cmd + values.map(String).join(" ");
  });
  if (warped.some((part) => part === null)) return null;
  if (!changed) return d;
  const result = warped.join(" ");
  return result.length <= 500_000 && parseOutline(result) ? result : null;
}

/** Contour indices the user manually labelled with a semantic role. */
export function semanticPartContourIndices(
  contourRoles: Record<string, ContourRole> | undefined,
  part: SemanticGlyphPart,
): number[] {
  if (!contourRoles) return [];
  return Object.entries(contourRoles)
    .filter(([, role]) => role === part)
    .map(([index]) => Number(index))
    .filter((index) => Number.isInteger(index) && index >= 0)
    .sort((a, b) => a - b);
}

/**
 * Move every contour manually labelled as `part` (head/body/tail/join/dot/
 * counter) by `delta`, reusing `moveOutlineContour`. Unlabelled and
 * differently labelled contours are untouched. Returns null when no contour
 * carries the label, so the UI can explain that classification comes first.
 */
export function moveSemanticGlyphPart(
  d: string,
  contourRoles: Record<string, ContourRole> | undefined,
  part: SemanticGlyphPart,
  delta: Point,
): string | null {
  if (!validDelta(delta)) return null;
  const indices = semanticPartContourIndices(contourRoles, part);
  if (!indices.length) return null;
  if (!parseOutline(d)?.length) return null;
  if (delta.x === 0 && delta.y === 0) return d;
  let result = d;
  for (const index of indices) {
    const moved = moveOutlineContour(result, index, delta.x, delta.y);
    if (!moved) return null;
    result = moved;
  }
  return result;
}

/** Glyph-local anchor point where a geometric region's handle is drawn. */
export function geometricRegionHandlePoint(
  region: GeometricGlyphRegion,
  bounds: GlyphLocalBounds,
): Point {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  switch (region) {
    case "upper":
      return { x: cx, y: bounds.maxY };
    case "lower":
      return { x: cx, y: bounds.minY };
    // Offset the two centre handles so they never overlap each other.
    case "middle":
      return { x: cx - w * 0.2, y: cy };
    case "center":
      return { x: cx + w * 0.2, y: cy };
    case "start":
      return { x: bounds.maxX, y: cy };
    case "end":
      return { x: bounds.minX, y: cy };
    case "inner":
      return { x: cx + w * 0.32, y: cy + h * 0.32 };
    case "outer":
      return { x: bounds.minX, y: bounds.maxY };
  }
}

/**
 * Glyph-local anchor for a semantic part handle: centre of the combined
 * bounds of its labelled contours, or null when the part is unlabelled.
 */
export function semanticPartHandlePoint(
  d: string,
  contourRoles: Record<string, ContourRole> | undefined,
  part: SemanticGlyphPart,
): Point | null {
  const indices = new Set(semanticPartContourIndices(contourRoles, part));
  if (!indices.size) return null;
  const labelled = outlineContours(d).filter((contour) => indices.has(contour.index));
  if (!labelled.length) return null;
  const minX = Math.min(...labelled.map((c) => c.bounds.minX));
  const maxX = Math.max(...labelled.map((c) => c.bounds.maxX));
  const minY = Math.min(...labelled.map((c) => c.bounds.minY));
  const maxY = Math.max(...labelled.map((c) => c.bounds.maxY));
  if (![minX, maxX, minY, maxY].every(Number.isFinite)) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}
