import {
  angleOf,
  arcEndPoint,
  arcMidPoint,
  arcStartPoint,
  closestPointOnGeometry,
  dist,
  geometryBounds,
  mid,
  pointOnCircle,
} from "../geometry/math";
import { intersectGeometry } from "../geometry/intersections";
import { querySnapGeometryBounds, querySnapGridPoints, type SnapSpatialIndex } from "./spatialIndex";
import type { Geometry, Point } from "../geometry/types";

export type SnapType =
  | "grid"
  | "intersection"
  | "endpoint"
  | "center"
  | "midpoint"
  | "quadrant"
  | "nearest";

export interface SnapCandidate {
  type: SnapType;
  point: Point;
  label: string;
}

export interface SnapResult extends SnapCandidate {
  distance: number;
}

export type SnapSettings = {
  enabled: boolean;
  types: Record<SnapType, boolean>;
  /** Highest priority first. */
  priority: SnapType[];
};

export const DEFAULT_SNAP_PRIORITY: SnapType[] = [
  "intersection",
  "endpoint",
  "center",
  "midpoint",
  "quadrant",
  "grid",
  "nearest",
];

export const DEFAULT_SNAP_SETTINGS: SnapSettings = {
  enabled: true,
  types: {
    grid: true,
    intersection: true,
    endpoint: true,
    center: true,
    midpoint: true,
    quadrant: true,
    nearest: true,
  },
  priority: DEFAULT_SNAP_PRIORITY,
};

export const SNAP_LABEL: Record<SnapType, string> = {
  grid: "Grid",
  intersection: "Intersection",
  endpoint: "Endpoint",
  center: "Center",
  midpoint: "Midpoint",
  quadrant: "Quadrant",
  nearest: "On geometry",
};

export interface SnapInput {
  /** Cursor position in world coordinates. */
  cursor: Point;
  /** Snap tolerance expressed in world units (derived from a screen-pixel radius). */
  tolerance: number;
  gridPoints: Point[];
  /** Geometry contributed by grids — used for intersections. */
  gridGeometry: Geometry[];
  /** Geometry of real vector objects. */
  objectGeometry: Geometry[];
  settings: SnapSettings;
  /** Optional memoized broad-phase index; ignored if its source arrays differ. */
  spatialIndex?: SnapSpatialIndex | undefined;
}

const featurePoints = (g: Geometry): SnapCandidate[] => {
  switch (g.kind) {
    case "line":
      return [
        { type: "endpoint", point: g.a, label: SNAP_LABEL.endpoint },
        { type: "endpoint", point: g.b, label: SNAP_LABEL.endpoint },
        { type: "midpoint", point: mid(g.a, g.b), label: SNAP_LABEL.midpoint },
      ];
    case "path": {
      const out: SnapCandidate[] = g.points.map<SnapCandidate>((p) => ({
        type: "endpoint",
        point: p,
        label: SNAP_LABEL.endpoint,
      }));
      for (let i = 1; i < g.points.length; i += 1) {
        const a = g.points[i - 1];
        const b = g.points[i];
        if (a && b) out.push({ type: "midpoint", point: mid(a, b), label: SNAP_LABEL.midpoint });
      }
      return out;
    }
    case "circle":
      return [
        { type: "center", point: g.center, label: SNAP_LABEL.center },
        ...[0, 90, 180, 270].map<SnapCandidate>((a) => ({
          type: "quadrant",
          point: pointOnCircle(g.center, g.radius, a),
          label: SNAP_LABEL.quadrant,
        })),
      ];
    case "arc":
      return [
        { type: "center", point: g.center, label: SNAP_LABEL.center },
        { type: "endpoint", point: arcStartPoint(g), label: SNAP_LABEL.endpoint },
        { type: "endpoint", point: arcEndPoint(g), label: SNAP_LABEL.endpoint },
        { type: "midpoint", point: arcMidPoint(g), label: SNAP_LABEL.midpoint },
      ];
  }
};

const near = (a: Point, b: Point, tol: number): boolean => dist(a, b) <= tol;

export const collectSnapCandidates = (input: SnapInput): SnapCandidate[] => {
  const { cursor, tolerance, settings } = input;
  const out: SnapCandidate[] = [];
  const push = (c: SnapCandidate) => {
    if (!settings.types[c.type]) return;
    if (!near(cursor, c.point, tolerance)) return;
    out.push(c);
  };

  if (settings.types.grid) {
    const indexedPoints = input.spatialIndex
      ? querySnapGridPoints(input.spatialIndex, input.gridPoints, cursor, tolerance)
      : null;
    if (indexedPoints !== null) {
      for (const point of indexedPoints) out.push({ type: "grid", point, label: SNAP_LABEL.grid });
    } else {
      for (const point of input.gridPoints) {
        if (near(cursor, point, tolerance)) out.push({ type: "grid", point, label: SNAP_LABEL.grid });
      }
    }
  }

  // The broad phase returns geometry whose bounds touch the cursor window.
  // Exact feature and closest-point checks remain authoritative below.
  const wantsGeometry = settings.types.endpoint || settings.types.center ||
    settings.types.midpoint || settings.types.quadrant || settings.types.intersection || settings.types.nearest;
  const indexedGeometry = wantsGeometry && input.spatialIndex
    ? querySnapGeometryBounds(input.spatialIndex, input.gridGeometry, input.objectGeometry, cursor, tolerance)
    : null;
  const geometryEntries: { geometry: Geometry; index: number }[] =
    indexedGeometry ?? (wantsGeometry
      ? [...input.gridGeometry, ...input.objectGeometry].flatMap((geometry, index) =>
          geometry ? [{ geometry, index }] : [],
        )
      : []);
  const objectEntries = geometryEntries.filter(entry => entry.index >= input.gridGeometry.length);

  if (settings.types.endpoint || settings.types.center || settings.types.midpoint || settings.types.quadrant) {
    for (const entry of objectEntries) featurePoints(entry.geometry).forEach(push);
  }

  if (settings.types.intersection) {
    // A sampled closest point can miss a true cubic crossing at high zoom.
    // For cubic paths use a conservative bounds check instead of rejecting
    // exact line/curve roots based on the 24-segment picking approximation.
    const nearby = geometryEntries
      .filter(({geometry:g}) => {
        if(g.kind==="path"&&g.cubicSegments?.some(Boolean)){
          const b=geometryBounds(g);
          return !(cursor.x+tolerance<b.minX||cursor.x-tolerance>b.maxX||
            cursor.y+tolerance<b.minY||cursor.y-tolerance>b.maxY);
        }
        return !(dist(closestPointOnGeometry(g,cursor),cursor)>tolerance);
      })
      .map(entry => entry.geometry);
    for (let i = 0; i < nearby.length; i += 1) {
      for (let j = i + 1; j < nearby.length; j += 1) {
        const gi = nearby[i];
        const gj = nearby[j];
        if (!gi || !gj) continue;
        for (const point of intersectGeometry(gi, gj)) {
          push({ type: "intersection", point, label: SNAP_LABEL.intersection });
        }
      }
    }
  }

  if (settings.types.nearest) {
    for (const entry of objectEntries) {
      push({ type: "nearest", point: closestPointOnGeometry(entry.geometry, cursor), label: SNAP_LABEL.nearest });
    }
  }

  return out;
};

/** Resolve the best snap using the configured priority, then distance. */
export const resolveSnap = (input: SnapInput): SnapResult | null => {
  if (!input.settings.enabled) return null;
  const candidates = collectSnapCandidates(input);
  if (candidates.length === 0) return null;
  const rank = (t: SnapType): number => {
    const i = input.settings.priority.indexOf(t);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  let best: SnapResult | null = null;
  for (const c of candidates) {
    const result: SnapResult = { ...c, distance: dist(c.point, input.cursor) };
    if (!best) {
      best = result;
      continue;
    }
    const ra = rank(result.type);
    const rb = rank(best.type);
    if (ra < rb || (ra === rb && result.distance < best.distance)) best = result;
  }
  return best;
};

export const snapAngle = (center: Point, p: Point, stepDeg: number): number => {
  const a = angleOf(center, p);
  return Math.round(a / stepDeg) * stepDeg;
};
