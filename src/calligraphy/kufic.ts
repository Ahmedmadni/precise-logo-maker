import type { LetteringItem } from "./model";
import type { PathGeometry, Point } from "../core/geometry/types";
import type { LetteringPatchEntry } from "./kelkComposition";

/**
 * P12 — Kufic / logo workspace core.
 *
 * Honesty constraints, same as P10/P11: no bundled font is verified as a
 * professional Kufic font, so this workspace never claims Kufic shaping or
 * alternates. It is a geometric construction environment: a square-cell
 * grid, right-angle unit bars/frames the designer assembles into letters
 * and logos from a blank page, snapping, 90° constraint, symmetry and
 * repeats over the shared engine. Import a licensed Kufic font from
 * «كتابة» for real Kufic letterforms, then edit their outlines here.
 */

export type KuficMode = "square" | "geometric";

export interface KuficSettings {
  mode: KuficMode;
  /** Grid cell size in artboard px. */
  cellPx: number;
  /** Path thickness in grid cells (the Kufic stroke unit). */
  unitCells: number;
  /** Counter / gap width in grid cells, used by frames and repeats. */
  gapCells: number;
  /** Show editor-only grid guides (never exported). */
  showGrid: boolean;
  /** Snap applied positions to the cell grid. */
  snap: boolean;
}

export const KUFIC_PRESETS: Record<KuficMode, KuficSettings> = {
  // Square Kufic: strict single-unit strokes on a coarse cell grid.
  square: { mode: "square", cellPx: 24, unitCells: 1, gapCells: 1, showGrid: true, snap: true },
  // Geometric Kufic: finer grid, thicker strokes, diamond accents allowed.
  geometric: {
    mode: "geometric",
    cellPx: 16,
    unitCells: 1.5,
    gapCells: 1,
    showGrid: true,
    snap: true,
  },
};

export const DEFAULT_KUFIC_SETTINGS: KuficSettings = { ...KUFIC_PRESETS.square };

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

export function sanitizeKuficSettings(
  value: Partial<KuficSettings> | undefined | null,
): KuficSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_KUFIC_SETTINGS };
  const mode: KuficMode = value.mode === "geometric" ? "geometric" : "square";
  const preset = KUFIC_PRESETS[mode];
  return {
    mode,
    cellPx: clamp(Number(value.cellPx), 6, 96, preset.cellPx),
    unitCells: clamp(Number(value.unitCells), 0.5, 4, preset.unitCells),
    gapCells: clamp(Number(value.gapCells), 0.5, 6, preset.gapCells),
    showGrid: value.showGrid !== false,
    snap: value.snap !== false,
  };
}

const round = (n: number) => Number(n.toFixed(2));

/** Snap a coordinate to the nearest cell boundary. */
export function snapToCell(value: number, cellPx: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(cellPx) || cellPx <= 0) return value;
  return round(Math.round(value / cellPx) * cellPx);
}

export function snapPointToCell(point: Point, cellPx: number): Point {
  return { x: snapToCell(point.x, cellPx), y: snapToCell(point.y, cellPx) };
}

/** Constrain a rotation to the nearest right angle (0/90/180/270). */
export function quantizeRightAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const q = Math.round(deg / 90) * 90;
  return ((q % 360) + 360) % 360;
}

export interface KuficGuideGeometry {
  verticals: number[];
  horizontals: number[];
  centerX: number;
  centerY: number;
}

/** Editor-only cell grid + symmetry axes; never part of any export. */
export function kuficGuideGeometry(
  width: number,
  height: number,
  settings: KuficSettings,
): KuficGuideGeometry | null {
  const s = sanitizeKuficSettings(settings);
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  const verticals: number[] = [];
  for (let x = s.cellPx; x < width && verticals.length < 400; x += s.cellPx)
    verticals.push(round(x));
  const horizontals: number[] = [];
  for (let y = s.cellPx; y < height && horizontals.length < 400; y += s.cellPx)
    horizontals.push(round(y));
  return { verticals, horizontals, centerX: width / 2, centerY: height / 2 };
}

export type KuficUnitKind = "bar-h" | "bar-v" | "corner" | "tee" | "frame" | "block" | "diamond";

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  { x: round(x), y: round(y) },
  { x: round(x + w), y: round(y) },
  { x: round(x + w), y: round(y + h) },
  { x: round(x), y: round(y + h) },
];

/**
 * One editable geometric unit centred on `centre` (snapped to the grid),
 * sized in cells: bars are 5 cells long, corner/tee span 5×5, frame and
 * block span (2·unit+gap+2) cells, diamond is a rotated square accent.
 * Returned as a closed path (frame carries a real even-odd counter hole),
 * so units are ordinary editable/exportable vector objects.
 */
export function kuficUnitGeometry(
  kind: KuficUnitKind,
  centre: Point,
  settings: KuficSettings,
): PathGeometry {
  const s = sanitizeKuficSettings(settings);
  const c = s.cellPx;
  const u = s.unitCells * c;
  const o = s.snap ? snapPointToCell(centre, c) : centre;
  const L = 5 * c;
  switch (kind) {
    case "bar-v":
      return { kind: "path", closed: true, points: rect(o.x - u / 2, o.y - L / 2, u, L) };
    case "corner": {
      // L: vertical stem down the right side (Arabic start) + bottom bar.
      const x = o.x - L / 2;
      const y = o.y - L / 2;
      return {
        kind: "path",
        closed: true,
        points: [
          { x: round(x + L - u), y: round(y) },
          { x: round(x + L), y: round(y) },
          { x: round(x + L), y: round(y + L) },
          { x: round(x), y: round(y + L) },
          { x: round(x), y: round(y + L - u) },
          { x: round(x + L - u), y: round(y + L - u) },
        ],
      };
    }
    case "tee": {
      const x = o.x - L / 2;
      const y = o.y - L / 2;
      return {
        kind: "path",
        closed: true,
        points: [
          { x: round(x), y: round(y) },
          { x: round(x + L), y: round(y) },
          { x: round(x + L), y: round(y + u) },
          { x: round(o.x + u / 2), y: round(y + u) },
          { x: round(o.x + u / 2), y: round(y + L) },
          { x: round(o.x - u / 2), y: round(y + L) },
          { x: round(o.x - u / 2), y: round(y + u) },
          { x: round(x), y: round(y + u) },
        ],
      };
    }
    case "frame": {
      const span = (2 * s.unitCells + s.gapCells + 2) * c;
      const inner = span - 2 * u;
      return {
        kind: "path",
        closed: true,
        points: rect(o.x - span / 2, o.y - span / 2, span, span),
        holes: [rect(o.x - inner / 2, o.y - inner / 2, inner, inner)],
      };
    }
    case "block": {
      const span = Math.max(u, s.gapCells * c);
      return {
        kind: "path",
        closed: true,
        points: rect(o.x - span / 2, o.y - span / 2, span, span),
      };
    }
    case "diamond": {
      const r = (s.unitCells + s.gapCells) * c;
      return {
        kind: "path",
        closed: true,
        points: [
          { x: round(o.x), y: round(o.y - r) },
          { x: round(o.x + r), y: round(o.y) },
          { x: round(o.x), y: round(o.y + r) },
          { x: round(o.x - r), y: round(o.y) },
        ],
      };
    }
    case "bar-h":
    default:
      return { kind: "path", closed: true, points: rect(o.x - L / 2, o.y - u / 2, L, u) };
  }
}

function wordGlyphs(items: LetteringItem[]): LetteringItem[] {
  return items.filter((i) => !i.hidden && (i.kind === "outline" || i.kind === "text"));
}

/**
 * Snap glyph positions to the cell grid, constrain rotation to right
 * angles and remove slant — the square-Kufic discipline in one patch set
 * (one undo entry at the store).
 */
export function squareKuficPatches(
  items: LetteringItem[],
  settings: KuficSettings,
): LetteringPatchEntry[] {
  const s = sanitizeKuficSettings(settings);
  return wordGlyphs(items).map((g) => ({
    id: g.id,
    patch: {
      x: s.snap ? snapToCell(g.x, s.cellPx) : g.x,
      y: s.snap ? snapToCell(g.y, s.cellPx) : g.y,
      rotation: quantizeRightAngle(g.rotation),
      skewX: 0,
      skewY: 0,
    },
  }));
}

/** Align glyphs: shared baseline (y) or shared right edge column (x). */
export function alignKuficPatches(
  items: LetteringItem[],
  axis: "baseline" | "column",
  settings: KuficSettings,
): LetteringPatchEntry[] {
  const s = sanitizeKuficSettings(settings);
  const glyphs = wordGlyphs(items);
  if (glyphs.length < 2) return [];
  if (axis === "baseline") {
    const y = snapToCell(glyphs.reduce((sum, g) => sum + g.y, 0) / glyphs.length, s.cellPx);
    return glyphs.map((g) => ({ id: g.id, patch: { y } }));
  }
  const x = snapToCell(Math.max(...glyphs.map((g) => g.x)), s.cellPx);
  return glyphs.map((g) => ({ id: g.id, patch: { x } }));
}

/**
 * Even grid distribution: glyphs sorted RTL placed on cell columns with
 * `gapCells` between columns — gap control for logo lockups.
 */
export function distributeKuficPatches(
  items: LetteringItem[],
  settings: KuficSettings,
): LetteringPatchEntry[] {
  const s = sanitizeKuficSettings(settings);
  const glyphs = [...wordGlyphs(items)].sort((a, b) => b.x - a.x);
  if (glyphs.length < 2) return [];
  const step = Math.max(...glyphs.map((g) => g.size)) / 2 + s.gapCells * s.cellPx;
  const startX = glyphs[0]!.x;
  const y = glyphs[0]!.y;
  return glyphs.map((g, idx) => ({
    id: g.id,
    patch: { x: round(startX - idx * step), y },
  }));
}

/** Copy without live overlap gaps (they reference the original glyphs). */
function cloneGlyph(g: LetteringItem): LetteringItem {
  const copy = { ...g };
  delete copy.overlapGaps;
  return copy;
}

let cloneSeq = 0;
const cloneId = () => `kufic-${Date.now().toString(36)}-${(cloneSeq += 1)}`;

/**
 * Mirrored copies of a word around the artboard centre axis — the classic
 * symmetric Kufic/logo composition. Copies are new editable glyphs in one
 * new group; originals are untouched.
 */
export function mirrorKuficWord(
  items: LetteringItem[],
  axis: "vertical" | "horizontal",
  centre: Point,
): LetteringItem[] {
  const glyphs = wordGlyphs(items);
  if (!glyphs.length) return [];
  const groupId = cloneId();
  return glyphs.map((g) => ({
    ...cloneGlyph(g),
    id: cloneId(),
    groupId,
    x: axis === "vertical" ? round(2 * centre.x - g.x) : g.x,
    y: axis === "horizontal" ? round(2 * centre.y - g.y) : g.y,
    ...(axis === "vertical" ? { scaleX: -(g.scaleX ?? 1) } : {}),
    ...(axis === "horizontal" ? { scaleY: -(g.scaleY ?? 1) } : {}),
    rotation: axis === "vertical" ? -g.rotation : g.rotation,
  }));
}

/** Grid repeat (cols×rows) of a word with cell-gap spacing. */
export function repeatKuficWordGrid(
  items: LetteringItem[],
  cols: number,
  rows: number,
  settings: KuficSettings,
): LetteringItem[] {
  const s = sanitizeKuficSettings(settings);
  const glyphs = wordGlyphs(items);
  const c = Math.max(1, Math.min(6, Math.floor(cols) || 1));
  const r = Math.max(1, Math.min(6, Math.floor(rows) || 1));
  if (!glyphs.length || (c === 1 && r === 1)) return [];
  const width = Math.max(...glyphs.map((g) => g.x)) - Math.min(...glyphs.map((g) => g.x));
  const height = Math.max(...glyphs.map((g) => g.size));
  const stepX = width + (s.gapCells + 2) * s.cellPx;
  const stepY = height + (s.gapCells + 1) * s.cellPx;
  const out: LetteringItem[] = [];
  for (let row = 0; row < r; row += 1) {
    for (let col = 0; col < c; col += 1) {
      if (row === 0 && col === 0) continue;
      const groupId = cloneId();
      for (const g of glyphs) {
        out.push({
          ...cloneGlyph(g),
          id: cloneId(),
          groupId,
          x: round(g.x + col * stepX),
          y: round(g.y + row * stepY),
        });
      }
    }
  }
  return out;
}

/** Circular repeat of a word around the artboard centre. */
export function repeatKuficWordCircular(
  items: LetteringItem[],
  count: number,
  centre: Point,
): LetteringItem[] {
  const glyphs = wordGlyphs(items);
  const n = Math.max(2, Math.min(12, Math.floor(count) || 2));
  if (!glyphs.length) return [];
  const out: LetteringItem[] = [];
  for (let i = 1; i < n; i += 1) {
    const angle = ((360 / n) * i * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const groupId = cloneId();
    for (const g of glyphs) {
      const dx = g.x - centre.x;
      const dy = g.y - centre.y;
      out.push({
        ...cloneGlyph(g),
        id: cloneId(),
        groupId,
        x: round(centre.x + dx * cos - dy * sin),
        y: round(centre.y + dx * sin + dy * cos),
        rotation: round(g.rotation + (360 / n) * i),
      });
    }
  }
  return out;
}
