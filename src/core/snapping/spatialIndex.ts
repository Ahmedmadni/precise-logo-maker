import { expandBounds, geometryBounds } from "../geometry/math";
import type { Bounds, Geometry, Point } from "../geometry/types";

type GridPointIndex = Uint32Array;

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
  readonly sortedGridPointIndices: GridPointIndex | null;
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
  let sortedGridPointIndices: GridPointIndex | null = null;
  if (gridPoints.length >= GRID_POINT_INDEX_THRESHOLD) {
    const buffer = new Uint32Array(gridPoints.length);
    let count = 0;
    for (let index = 0; index < gridPoints.length; index += 1) {
      const point = gridPoints[index]!;
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) buffer[count++] = index;
    }
    sortedGridPointIndices = buffer.subarray(0, count);
    sortedGridPointIndices.sort((a, b) => gridPoints[a]!.x - gridPoints[b]!.x || a - b);
  }

  const valid: SnapGeometryEntry[] = [];
  const geometryOverflow: SnapGeometryEntry[] = [];
  const all = [...gridGeometry, ...objectGeometry];
  for (let index = 0; index < all.length; index += 1) {
    const geometry = all[index];
    if (!geometry) continue;
    // Arc center is a snap feature even when it lies outside the visible arc AABB.
    const rawBounds = geometryBounds(geometry);
    const bounds = geometry.kind === "arc" ? expandBounds(rawBounds, geometry.center) : rawBounds;
    const entry = { geometry, index, bounds };
    (validBounds(bounds) ? valid : geometryOverflow).push(entry);
  }

  return {
    gridPoints,
    gridGeometry,
    objectGeometry,
    sortedGridPointIndices,
    geometryRoot: valid.length >= GEOMETRY_INDEX_THRESHOLD ? buildNode(valid) : null,
    geometryOverflow,
  };
};

const lowerBoundX = (entries: GridPointIndex, gridPoints: Point[], x: number): number => {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (gridPoints[entries[middle]!]!.x < x) low = middle + 1;
    else high = middle;
  }
  return low;
};

const upperBoundX = (entries: GridPointIndex, gridPoints: Point[], x: number): number => {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (gridPoints[entries[middle]!]!.x <= x) low = middle + 1;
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
  const entries = index.sortedGridPointIndices;
  if (index.gridPoints !== gridPoints || !entries ||
      !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y) || Number.isNaN(tolerance)) return null;
  if (tolerance < 0) return [];
  if (tolerance === Infinity) {
    // Match the legacy distance check: infinities remain candidates at infinite tolerance;
    // NaN coordinates still fail the comparison naturally.
    return gridPoints.filter(point => !Number.isNaN(point.x) && !Number.isNaN(point.y));
  }

  const minX = cursor.x - tolerance;
  const maxX = cursor.x + tolerance;
  const start = lowerBoundX(entries, gridPoints, minX);
  const end = upperBoundX(entries, gridPoints, maxX);
  // A wide query is cheaper as a single linear pass over the source array.
  if (end - start > entries.length * 0.6) return null;
  const found: number[] = [];
  for (let i = start; i < end; i += 1) {
    const pointIndex = entries[i]!;
    const point = gridPoints[pointIndex]!;
    if (Math.abs(point.y - cursor.y) <= tolerance &&
        Math.hypot(point.x - cursor.x, point.y - cursor.y) <= tolerance) {
      found.push(pointIndex);
    }
  }
  found.sort((a, b) => a - b);
  return found.map(pointIndex => gridPoints[pointIndex]!);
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
  if (area.minX <= root.bounds.minX && area.minY <= root.bounds.minY &&
      area.maxX >= root.bounds.maxX && area.maxY >= root.bounds.maxY) return null;
  const found: SnapGeometryEntry[] = [];
  queryNode(root, area, found);
  for (const entry of index.geometryOverflow) found.push(entry);
  found.sort((a, b) => a.index - b.index);
  return found;
}
