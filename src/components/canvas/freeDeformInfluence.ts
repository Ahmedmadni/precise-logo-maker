import type { LetteringItem } from "../../calligraphy/model";
import { glyphPointToWorld, worldToGlyphPoint } from "../../calligraphy/pathEditor";

export interface FreeDeformPoint {
  x: number;
  y: number;
}

/**
 * Editor-only state for the free-deformation influence indicator.
 * `center` is the world-space point where the gesture started (or the hover
 * point before a gesture); it never moves while dragging, matching the
 * fixed centre used by deformOutlineRegion. This state is never stored in
 * the document, so it cannot leak into SVG/PNG/PDF export.
 */
export interface FreeDeformIndicator {
  glyphId: string;
  center: FreeDeformPoint;
  current: FreeDeformPoint;
  dragging: boolean;
}

export type FreeDeformIndicatorEvent =
  | { type: "hover"; glyphId: string | null; point: FreeDeformPoint }
  | { type: "drag-start"; glyphId: string; point: FreeDeformPoint }
  | { type: "drag-move"; point: FreeDeformPoint }
  | { type: "drag-end"; glyphId: string | null; point: FreeDeformPoint | null }
  | { type: "cancel" }
  | { type: "selection-change" }
  | { type: "mode-exit" };

/** Pure indicator state machine, shared by mouse, pen and touch gestures. */
export function updateFreeDeformIndicator(
  state: FreeDeformIndicator | null,
  event: FreeDeformIndicatorEvent,
): FreeDeformIndicator | null {
  switch (event.type) {
    case "hover":
      if (state?.dragging) return state;
      return event.glyphId
        ? { glyphId: event.glyphId, center: event.point, current: event.point, dragging: false }
        : null;
    case "drag-start":
      return { glyphId: event.glyphId, center: event.point, current: event.point, dragging: true };
    case "drag-move":
      // The influence centre stays at the gesture origin; only the
      // displacement endpoint follows the pointer.
      return state?.dragging ? { ...state, current: event.point } : state;
    case "drag-end":
      // Mouse/pen can fall back to a hover indicator at the release point;
      // touch passes glyphId: null so the indicator disappears on release.
      return event.glyphId && event.point
        ? { glyphId: event.glyphId, center: event.point, current: event.point, dragging: false }
        : null;
    case "cancel":
    case "selection-change":
    case "mode-exit":
      return null;
  }
}

/**
 * Sample the influence circle in glyph-local font units and map every sample
 * through the glyph's real transform (size, non-uniform scale, skew and
 * rotation, including the font Y flip). The result is therefore a true
 * circle only for an untransformed glyph and the correct ellipse-like
 * outline otherwise. Zoom is applied by the canvas view transform, so these
 * world-space points need no zoom factor.
 */
export function freeDeformInfluencePoints(
  item: LetteringItem,
  centerWorld: FreeDeformPoint,
  radius: number,
  fraction = 1,
  samples = 72,
): FreeDeformPoint[] | null {
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(fraction) || fraction <= 0)
    return null;
  const center = worldToGlyphPoint(item, centerWorld.x, centerWorld.y);
  if (!center) return null;
  const count = Math.max(12, Math.min(180, Math.floor(samples)));
  const points: FreeDeformPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const point = glyphPointToWorld(
      item,
      center.x + Math.cos(angle) * radius * fraction,
      center.y + Math.sin(angle) * radius * fraction,
    );
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    points.push(point);
  }
  return points;
}

export function freeDeformInfluencePath(
  item: LetteringItem,
  centerWorld: FreeDeformPoint,
  radius: number,
  fraction = 1,
): string | null {
  const points = freeDeformInfluencePoints(item, centerWorld, radius, fraction);
  if (!points?.length) return null;
  const f = (n: number) => Math.round(n * 1000) / 1000;
  return `${points.map((p, i) => `${i === 0 ? "M" : "L"}${f(p.x)} ${f(p.y)}`).join(" ")} Z`;
}

/** Displacement in glyph-local font units, as applied by the deform engine. */
export function freeDeformDisplacement(
  item: LetteringItem,
  centerWorld: FreeDeformPoint,
  currentWorld: FreeDeformPoint,
): { dx: number; dy: number; magnitude: number } | null {
  const start = worldToGlyphPoint(item, centerWorld.x, centerWorld.y);
  const end = worldToGlyphPoint(item, currentWorld.x, currentWorld.y);
  if (!start || !end) return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return { dx, dy, magnitude: Math.hypot(dx, dy) };
}

/**
 * Screen-constant stroke/dash/label sizes: the overlay lives inside the
 * zoomed view transform, so world-space sizes shrink as zoom grows.
 */
export function freeDeformScreenMetrics(zoom: number): {
  strokeWidth: number;
  dash: string;
  centerRadius: number;
  arrowSize: number;
  fontSize: number;
} | null {
  if (!Number.isFinite(zoom) || zoom <= 0) return null;
  return {
    strokeWidth: 1.5 / zoom,
    dash: `${6 / zoom} ${4 / zoom}`,
    centerRadius: 3.5 / zoom,
    arrowSize: 9 / zoom,
    fontSize: 12 / zoom,
  };
}
