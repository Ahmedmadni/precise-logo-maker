import { describe, expect, it } from "vitest";
import {
  alignKuficPatches,
  distributeKuficPatches,
  kuficGuideGeometry,
  kuficUnitGeometry,
  mirrorKuficWord,
  quantizeRightAngle,
  repeatKuficWordCircular,
  repeatKuficWordGrid,
  sanitizeKuficSettings,
  snapToCell,
  squareKuficPatches,
  KUFIC_PRESETS,
} from "../kufic";
import type { LetteringItem } from "../model";

const glyph = (
  id: string,
  x: number,
  y: number,
  extra: Partial<LetteringItem> = {},
): LetteringItem => ({
  id,
  kind: "outline",
  x,
  y,
  size: 120,
  rotation: 0,
  color: "#111",
  pathData: "M0 0L10 0L10 10Z",
  ...extra,
});

describe("kufic settings", () => {
  it("sanitizes legacy/malformed values and presets differ", () => {
    expect(sanitizeKuficSettings(undefined).mode).toBe("square");
    expect(sanitizeKuficSettings({ mode: "geometric", cellPx: 9999 }).cellPx).toBe(96);
    expect(KUFIC_PRESETS.square.cellPx).not.toBe(KUFIC_PRESETS.geometric.cellPx);
    expect(KUFIC_PRESETS.geometric.unitCells).toBeGreaterThan(KUFIC_PRESETS.square.unitCells);
  });
});

describe("grid discipline", () => {
  it("snaps to cell boundaries and quantizes right angles", () => {
    expect(snapToCell(37, 24)).toBe(48);
    expect(snapToCell(35, 24)).toBe(24);
    expect(quantizeRightAngle(44)).toBe(0);
    expect(quantizeRightAngle(46)).toBe(90);
    expect(quantizeRightAngle(-100)).toBe(270);
    expect(quantizeRightAngle(Number.NaN)).toBe(0);
  });

  it("guide geometry stays inside the artboard with centre axes", () => {
    const g = kuficGuideGeometry(480, 360, KUFIC_PRESETS.square)!;
    expect(g.verticals.length).toBe(19);
    expect(g.centerX).toBe(240);
    expect(kuficGuideGeometry(0, 10, KUFIC_PRESETS.square)).toBeNull();
  });

  it("square patches snap, right-angle and unslant glyphs", () => {
    const patches = squareKuficPatches(
      [glyph("a", 37, 50, { rotation: 80, skewX: -12 })],
      KUFIC_PRESETS.square,
    );
    expect(patches[0]!.patch).toMatchObject({ x: 48, y: 48, rotation: 90, skewX: 0 });
  });
});

describe("geometric units", () => {
  it("bar thickness follows unit cells and centre snaps to grid", () => {
    const bar = kuficUnitGeometry("bar-h", { x: 101, y: 99 }, KUFIC_PRESETS.square);
    const ys = bar.points.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBe(24); // 1 cell
    const thick = kuficUnitGeometry(
      "bar-h",
      { x: 96, y: 96 },
      { ...KUFIC_PRESETS.square, unitCells: 2 },
    );
    const tys = thick.points.map((p) => p.y);
    expect(Math.max(...tys) - Math.min(...tys)).toBe(48);
  });

  it("frame carries a real counter hole sized by the gap", () => {
    const frame = kuficUnitGeometry("frame", { x: 240, y: 240 }, KUFIC_PRESETS.square);
    expect(frame.holes).toHaveLength(1);
    const hole = frame.holes![0]!;
    const w = Math.max(...hole.map((p) => p.x)) - Math.min(...hole.map((p) => p.x));
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(5 * 24);
  });

  it("corner and tee are closed orthogonal polygons; diamond has 4 points", () => {
    for (const kind of ["corner", "tee"] as const) {
      const unit = kuficUnitGeometry(kind, { x: 240, y: 240 }, KUFIC_PRESETS.square);
      expect(unit.closed).toBe(true);
      for (let i = 0; i < unit.points.length; i += 1) {
        const a = unit.points[i]!;
        const b = unit.points[(i + 1) % unit.points.length]!;
        expect(a.x === b.x || a.y === b.y).toBe(true); // right angles only
      }
    }
    expect(
      kuficUnitGeometry("diamond", { x: 240, y: 240 }, KUFIC_PRESETS.geometric).points,
    ).toHaveLength(4);
  });
});

describe("composition", () => {
  const word = [glyph("a", 300, 200), glyph("b", 200, 210), glyph("c", 100, 190)];

  it("aligns baseline and distributes with even cell gaps", () => {
    const aligned = alignKuficPatches(word, "baseline", KUFIC_PRESETS.square);
    expect(new Set(aligned.map((p) => p.patch.y)).size).toBe(1);
    const dist = distributeKuficPatches(word, KUFIC_PRESETS.square);
    const xs = dist.map((p) => p.patch.x!);
    expect(xs[0]! - xs[1]!).toBe(xs[1]! - xs[2]!);
  });

  it("mirrors a word around the centre axis as new editable glyphs", () => {
    const mirrored = mirrorKuficWord(word, "vertical", { x: 240, y: 180 });
    expect(mirrored).toHaveLength(3);
    expect(mirrored[0]!.x).toBe(180); // 2*240-300
    expect(mirrored[0]!.scaleX).toBe(-1);
    expect(mirrored[0]!.id).not.toBe("a");
    expect(new Set(mirrored.map((g) => g.groupId)).size).toBe(1);
  });

  it("grid and circular repeats clone without touching originals", () => {
    const grid = repeatKuficWordGrid(word, 2, 2, KUFIC_PRESETS.square);
    expect(grid).toHaveLength(9); // 3 extra cells × 3 glyphs
    const circular = repeatKuficWordCircular(word, 4, { x: 240, y: 180 });
    expect(circular).toHaveLength(9);
    expect(circular.some((g) => g.rotation === 90)).toBe(true);
    expect(word[0]!.x).toBe(300);
  });
});
