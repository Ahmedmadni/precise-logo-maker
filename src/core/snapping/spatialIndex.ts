import { geometryBounds } from "../geometry/math";
import type { Bounds, Geometry, Point } from "../geometry/types";

interface GridPointEntry {
  point: Point;
  index: number;
}

export interface SnapGeometryEntry {
  geometry: Geometry;
  /** Index in gridGeometry.concat(objectGeometry), preserving legacy tie order. */
  index: number;
  bounds: Bounds;
}

interface SnapGeometryNode {
  bounds: Bounds;
  entries?: SnapGeometryEntry[];
  left?: SnapGeometryNode;
  right?: SnapGeometryNode;
}

export interface SnapSpatialIndex {
  readonly gridPoints: Point[];
  readonly gridGeometry: Geometry[];
  readonly objectGeometry: Geometry[];
  readonly sortedGridPoints: GridPointEntry[] | null;
  readonly geometryRoot: SnapGeometryNode | null;
  readonly geometryOverflow: SnapGeometryEntry[];
}

const GRID_POINT_INDEX_THRESHOLD = 128;
const GEOMETRY_INDEX_THRESHOLD = 16;
const LEAF_SIZE = 8;

const validBounds = (bounds: Bounds): boolean =>
  Number.isFinite(bounds.minX) && Number.isFinite(bounds.minY) &&
  Number.isFinite(bounds.maxX) && Number.isFinite(bounds.maxY) &&
  bounds.minX <= bounds.maxX && bounds.minY <= bounds.maxY;

const union = (entries: SnapGeometryEntry[]): Bounds => {
  const first = entries[0]!.bounds;
  const bounds = { ...first };
  for (let i = 1; i < entries.length; i += 1) {
    const next = entries[i]!.bounds;
    bounds.minX = Math.min(bounds.minX, next.minX);
    bounds.minY = Math.min(bounds.minY, next.minY);
    bounds.maxX = Math.max(bounds.maxX, next.maxX);
    bounds.maxY = Math.max(bounds.maxY, next.maxY);
  }
  return bounds;
};

const centerX = (entry: SnapGeometryEntry): number =>
  entry.bounds.minX + (entry.bounds.maxX - entry.bounds.minX) / 2;
const centerY = (entry: SnapGeometryEntry): number =>
  entry.bounds.minY + (entry.bounds.maxY - entry.bounds.minY) / 2;

const buildNode = (entries: SnapGeometryEntry[]): SnapGeometryNode => {
  const bounds = union(entries);
  if (entries.length <= LEAF_SIZE) return { bounds, entries };
  const splitX = bounds.maxX - bounds.minX >= bounds.maxY - bounds.minY;
  const sorted = [...entries].sort((a, b) =>
    (splitX ? centerX(a) - centerX(b) : centerY(a) - centerY(b)) || a.index - b.index,
  );
  const middle = Math.floor(sorted.length / 2);
  return {
    bounds,
    left: buildNode(sorted.slice(0, middle)),
    right: buildNode(sorted.slice(middle)),
  };
};

export function buildSnapSpatialIndex(
  gridPoints: Point[],
  gridGeometry: Geometry[],
  objectGeometry: Geometry[],
): SnapSpatialIndex {
  const sortedGridPoints = gridPoints.length >= GRID_POINT_INDEX_THRESHOLD
    ? gridPoints.flatMap((point, index) =>
        Number.isFinite(point.x) && Number.isFinite(point.y) ? [{ point, index }] : [],
      ).sort((a, b) => a.point.x - b.point.x || a.index - b.index)
    : null;

  const valid: SnapGeometryEntry[] = [];
  const geometryOverflow: SnapGeometryEntry[] = [];
  const all = [...gridGeometry, ...objectGeometry];
  for (let index = 0; index < all.length; index += 1) {
    const geometry = all[index];
    if (!geometry) continue;
    const bounds = geometryBounds(geometry);
    const entry = { geometry, index, bounds };
    (validBounds(bounds) ? valid : geometryOverflow).push(entry);
  }

  return {
    gridPoints,
    gridGeometry,
    objectGeometry,
    sortedGridPoints,
    geometryRoot: valid.length >= GEOMETRY_INDEX_THRESHOLD ? buildNode(valid) : null,
    geometryOverflow,
  };
};

const lowerBoundX = (entries: GridPointEntry[], x: number): number => {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (entries[middle]!.point.x < x) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** Returns null when a linear scan is cheaper or required for compatibility. */
export function querySnapGridPoints(
  index: SnapSpatialIndex,
  gridPoints: Point[],
  cursor: Point,
  tolerance: number,
): Point[] | null {
  const entries = index.sortedGridPoints;
  if (index.gridPoints !== gridPoints || !entries ||
      !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y) || Number.isNaN(tolerance)) return null;
  if (tolerance < 0) return [];
  if (tolerance === Infinity) {
    return gridPoints.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
  }

  const minX = cursor.x - tolerance;
  const maxX = cursor.x + tolerance;
  const found: GridPointEntry[] = [];
  for (let i = lowerBoundX(entries, minX); i < entries.length; i += 1) {
    const entry = entries[i]!;
    if (entry.point.x > maxX) break;
    if (Math.abs(entry.point.y - cursor.y) <= tolerance &&
        Math.hypot(entry.point.x - cursor.x, entry.point.y - cursor.y) <= tolerance) {
      found.push(entry);
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.map(entry => entry.point);
};

const overlaps = (a: Bounds, b: Bounds): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX &&
  a.minY <= b.maxY && a.maxY >= b.minY;

const queryNode = (node: SnapGeometryNode, area: Bounds, out: SnapGeometryEntry[]): void => {
  if (!overlaps(node.bounds, area)) return;
  if (node.entries) {
    for (const entry of node.entries) if (overlaps(entry.bounds, area)) out.push(entry);
    return;
  }
  if (node.left) queryNode(node.left, area, out);
  if (node.right) queryNode(node.right, area, out);
};

/** AABB broad phase only. Callers retain their exact distance/feature tests. */
export function querySnapGeometryBounds(
  index: SnapSpatialIndex,
  gridGeometry: Geometry[],
  objectGeometry: Geometry[],
  cursor: Point,
  tolerance: number,
): SnapGeometryEntry[] | null {
  const root = index.geometryRoot;
  if (index.gridGeometry !== gridGeometry || index.objectGeometry !== objectGeometry ||
      !root || !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y) ||
      !Number.isFinite(tolerance) || tolerance < 0) return null;

  const area: Bounds = {
    minX: cursor.x - tolerance,
    minY: cursor.y - tolerance,
    maxX: cursor.x + tolerance,
    maxY: cursor.y + tolerance,
  };
  const found: SnapGeometryEntry[] = [];
  queryNode(root, area, found);
  for (const entry of index.geometryOverflow) found.push(entry);
  found.sort((a, b) => a.index - b.index);
  return found;
}
