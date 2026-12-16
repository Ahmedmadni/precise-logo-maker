import type { Point, VectorObject } from "../core/geometry/types";
import { geometryBounds, pathSegments, sampledPathSegments } from "../core/geometry/math";
import { geometryToRing } from "../objects/boolean";

const distanceToSegment = (p: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

const insideRing = (p: Point, ring: Point[]): boolean => {
  let hit = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      hit = !hit;
    }
  }
  return hit;
};

/**
 * Ids of artwork objects the eraser circle touches: within `radius` of the
 * outline (plus half the stroke width), or inside a filled outline — a thick
 * brush stroke erases from its middle, not only its edge. Locked, hidden and
 * guide objects are never erased.
 */
export function eraserHits(objects: VectorObject[], point: Point, radius: number): string[] {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !(radius > 0)) return [];
  return objects
    .filter((object) => {
      if (!object.visible || object.locked || object.guide) return false;
      const reach = radius + Math.max(0, object.style.strokeWidth) / 2;
      const bounds = geometryBounds(object.geometry);
      if (
        point.x < bounds.minX - reach ||
        point.x > bounds.maxX + reach ||
        point.y < bounds.minY - reach ||
        point.y > bounds.maxY + reach
      ) {
        return false;
      }
      const geometry = object.geometry;
      let outline: Point[];
      let edges: [Point, Point][];
      if (geometry.kind === "path") {
        const segments = sampledPathSegments(geometry);
        outline = segments.length
          ? [segments[0]![0], ...segments.map((e) => e[1])]
          : geometry.points;
        edges = [
          ...segments,
          ...(geometry.closed
            ? (geometry.holes ?? []).flatMap((ring) => pathSegments(ring, true))
            : []),
        ];
      } else {
        outline = geometryToRing(geometry);
        edges = pathSegments(outline, geometry.kind === "circle");
      }
      if (outline.length === 0) return false;
      if (edges.some(([a, b]) => distanceToSegment(point, a, b) <= reach)) return true;
      const filled =
        object.style.fill !== "none" &&
        object.style.fill !== "transparent" &&
        (object.style.fillOpacity ?? 1) > 0;
      if (!filled || geometry.kind === "line" || outline.length < 3) return false;
      if (!insideRing(point, outline)) return false;
      return !(
        geometry.kind === "path" && (geometry.holes ?? []).some((hole) => insideRing(point, hole))
      );
    })
    .map((object) => object.id);
}
