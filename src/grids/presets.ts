import type { Point } from "../core/geometry/types";
import {
  createConcentricGrid,
  createRadialGrid,
  createSquareGrid,
  type Grid,
  type GridKind,
} from "./index";

/**
 * One-tap grid presets for the simple toolbar. A preset only toggles which
 * existing grids are visible (creating a missing kind once, centred on the
 * artboard); it never deletes a grid or its detailed settings, so the
 * advanced Grids tab keeps full control afterwards.
 */
export type GridPresetId = "square" | "kufic" | "circular" | "none";

export const GRID_PRESETS: { id: GridPresetId; label: string }[] = [
  { id: "square", label: "مربعة" },
  { id: "kufic", label: "كوفي" },
  { id: "circular", label: "دائرية" },
  { id: "none", label: "بدون شبكة" },
];

/** Square Kufic cell size in artboard px (matches the Kufic workspace). */
export const KUFIC_PRESET_CELL_PX = 24;

const PRESET_KINDS: Record<Exclude<GridPresetId, "none">, GridKind[]> = {
  square: ["square"],
  kufic: ["square"],
  circular: ["concentric", "radial"],
};

const createFor = (kind: GridKind, center: Point, size: number): Grid =>
  kind === "square"
    ? createSquareGrid(center, size)
    : kind === "concentric"
      ? createConcentricGrid(center, size)
      : createRadialGrid(center, size);

export interface GridPresetResult {
  grids: Grid[];
  showGrids: boolean;
}

/**
 * Apply a preset to the current grids. Pure: returns a new array, reusing
 * untouched grid objects. "none" only flips the master switch off so the
 * previous setup returns intact when a preset is chosen again.
 */
export function applyGridPreset(
  grids: Grid[],
  preset: GridPresetId,
  center: Point,
  size: number,
): GridPresetResult {
  if (preset === "none") return { grids, showGrids: false };
  const wanted = PRESET_KINDS[preset];
  let next = grids.map((grid) => {
    const visible = wanted.includes(grid.kind);
    if (preset === "kufic" && grid.kind === "square") {
      // Coarse single-unit cells with no subdivisions: the Kufic track.
      return {
        ...grid,
        visible: true,
        spacing: KUFIC_PRESET_CELL_PX,
        subdivisions: 1,
      };
    }
    return grid.visible === visible ? grid : { ...grid, visible };
  });
  for (const kind of wanted) {
    if (!next.some((grid) => grid.kind === kind)) {
      const created = createFor(kind, center, size);
      next = [
        ...next,
        preset === "kufic" && created.kind === "square"
          ? { ...created, spacing: KUFIC_PRESET_CELL_PX, subdivisions: 1 }
          : created,
      ];
    }
  }
  return { grids: next, showGrids: true };
}

/** Which preset the current grid visibility matches, if any (for aria-pressed). */
export function activeGridPreset(grids: Grid[], showGrids: boolean): GridPresetId | null {
  if (!showGrids) return "none";
  const visibleKinds = new Set(grids.filter((g) => g.visible).map((g) => g.kind));
  const square = grids.find((g) => g.kind === "square" && g.visible);
  if (
    visibleKinds.size === 1 &&
    square?.kind === "square" &&
    square.spacing === KUFIC_PRESET_CELL_PX &&
    square.subdivisions === 1
  ) {
    return "kufic";
  }
  if (visibleKinds.size === 1 && visibleKinds.has("square")) return "square";
  if (
    visibleKinds.size > 0 &&
    [...visibleKinds].every((kind) => kind === "concentric" || kind === "radial")
  ) {
    return "circular";
  }
  return null;
}
