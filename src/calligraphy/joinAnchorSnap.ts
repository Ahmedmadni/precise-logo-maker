import type { LetteringItem } from "./model";
import { getJoinAnchor, outlineContours, type JoinSide } from "./contourComposer";
import { selectJoiningContour } from "./joinAnchorGeometry";
import { parseOutline } from "./pathEditor";
import { closestPointOnCubic } from "../core/geometry/cubicNearest";

type Point = { x: number; y: number };
export interface SnappedJoinAnchor {
  point: Point;
  distance: number;
  contourIndex: number;
}
const interpolate = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
});
const squaredDistance = (a: Point, b: Point) =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const finite = (point: Point) =>
  Number.isFinite(point.x) && Number.isFinite(point.y) &&
  Math.max(Math.abs(point.x), Math.abs(point.y)) < 100_000;

/** Project onto a line segment, including Z's closing edge. */
function closestLine(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1,
    ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return interpolate(a, b, t);
}

/** Degree-elevate quadratic outlines exactly and reuse the continuous
 * cubic distance solver for all stationary points and both endpoints. */
function closestCurve(p: Point, points: Point[]): Point {
  const start=points[0]!, end=points[points.length-1]!;
  const control1=points.length===3?interpolate(start,points[1]!,2/3):points[1]!;
  const control2=points.length===3?interpolate(end,points[1]!,2/3):points[2]!;
  return closestPointOnCubic(start,{control1,control2},end,p);
}

/** Snap to a single *chosen* glyph contour, respecting marked head/tail/join.
 * Dots/counters are ignored by the existing semantic selection unless they
 * are the only contours. Returns null for malformed or oversized paths.
 */
export function snapGlyphJoinAnchor(glyph: LetteringItem, side: JoinSide): SnappedJoinAnchor | null {
  if (glyph.kind !== "outline" || !glyph.pathData) return null;
  const desired = getJoinAnchor(glyph, side);
  if (!desired || !finite(desired)) return null;
  const contours = outlineContours(glyph.pathData);
  const candidate = selectJoiningContour(contours, glyph.contourRoles, side);
  if (!candidate) return null;
  const contour = contours[candidate.contourIndex];
  if (!contour) return null;
  const commands = parseOutline(contour.path);
  if (!commands || commands.length > 3000) return null;
  let cursor: Point = { x: 0, y: 0 };
  let origin: Point = { x: 0, y: 0 };
  let best: Point | null = null;
  let bestError = Infinity;
  const accept = (p: Point) => {
    if (!finite(p)) return;
    const error = squaredDistance(p, desired);
    if (error < bestError) { bestError = error; best = p; }
  };
  for (const cmd of commands) {
    const v = cmd.values;
    if (cmd.cmd === "M") {
      cursor = { x: v[0]!, y: v[1]! };
      origin = cursor;
      accept(cursor);
    } else if (cmd.cmd === "L" || cmd.cmd === "Z") {
      const end = cmd.cmd === "Z" ? origin : { x: v[0]!, y: v[1]! };
      accept(closestLine(desired, cursor, end));
      cursor = end;
    } else if (cmd.cmd === "Q" || cmd.cmd === "C") {
      const control1 = { x: v[0]!, y: v[1]! };
      const control2 = cmd.cmd === "C" ? { x: v[2]!, y: v[3]! } : null;
      const end = cmd.cmd === "C" ? { x: v[4]!, y: v[5]! } : { x: v[2]!, y: v[3]! };
      accept(closestCurve(desired, control2
        ? [cursor, control1, control2, end] : [cursor, control1, end]));
      cursor = end;
    }
  }
  if (!best || !Number.isFinite(bestError)) return null;
  const nearest: Point = best;
  return {
    point: nearest,
    distance: Math.sqrt(bestError),
    contourIndex: candidate.contourIndex,
  };
}
