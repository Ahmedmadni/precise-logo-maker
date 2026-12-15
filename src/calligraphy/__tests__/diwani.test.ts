import { describe, expect, it } from "vitest";
import type { LetteringItem } from "../model";
import {
  DEFAULT_DIWANI_SETTINGS,
  DIWANI_PRESETS,
  applyDiwaniFlow,
  diwaniGuideGeometry,
  distributeDiwani,
  measureDiwaniSelection,
  sanitizeDiwaniSettings,
} from "../diwani";

const glyph = (patch: Partial<LetteringItem> = {}): LetteringItem => ({
  id: "g1",
  kind: "outline",
  x: 400,
  y: 300,
  size: 200,
  rotation: 0,
  color: "#111",
  unitsPerEm: 1000,
  pathData: "M 0 0 L 200 0 L 200 500 L 0 500 Z",
  ...patch,
});

const word = () => [
  glyph({ id: "a", x: 500, glyphIndex: 2 }),
  glyph({ id: "b", x: 380, glyphIndex: 1 }),
  glyph({ id: "c", x: 260, glyphIndex: 0 }),
];

describe("diwani settings", () => {
  it("defaults for legacy projects and clamps malformed values", () => {
    expect(sanitizeDiwaniSettings(undefined)).toEqual(DEFAULT_DIWANI_SETTINGS);
    const s = sanitizeDiwaniSettings({
      mode: "jali",
      slantDeg: -999,
      curl: Number.NaN,
      density: 500,
    });
    expect(s.mode).toBe("jali");
    expect(s.slantDeg).toBe(-35);
    expect(s.curl).toBe(DIWANI_PRESETS.jali.curl);
    expect(s.density).toBe(100);
  });

  it("jali preset is genuinely denser and more curled than diwani", () => {
    expect(DIWANI_PRESETS.jali.density).toBeGreaterThan(DIWANI_PRESETS.diwani.density);
    expect(DIWANI_PRESETS.jali.curl).toBeGreaterThan(DIWANI_PRESETS.diwani.curl);
    expect(DIWANI_PRESETS.jali.slantDeg).not.toBe(DIWANI_PRESETS.diwani.slantDeg);
  });
});

describe("diwani flow", () => {
  it("applies slant, progressive curl rotation and density pull", () => {
    const patches = applyDiwaniFlow(word(), DIWANI_PRESETS.diwani);
    expect(patches).toHaveLength(3);
    expect(patches.every((p) => p.patch.skewX === -12)).toBe(true);
    const rotations = patches.map((p) => p.patch.rotation!);
    expect(rotations[0]).toBeLessThan(0);
    expect(rotations[2]).toBeGreaterThan(0);
    // Density pulls outer glyphs toward the centre (380).
    expect(patches[0]!.patch.x!).toBeLessThan(500);
    expect(patches[2]!.patch.x!).toBeGreaterThan(260);
  });

  it("jali adds alternating level lift that diwani does not", () => {
    const diwani = applyDiwaniFlow(word(), { ...DIWANI_PRESETS.diwani, curl: 0 });
    const jali = applyDiwaniFlow(word(), { ...DIWANI_PRESETS.jali, curl: 0 });
    expect(new Set(diwani.map((p) => p.patch.y)).size).toBe(1);
    expect(new Set(jali.map((p) => p.patch.y)).size).toBeGreaterThan(1);
    // Jali density pull is stronger.
    expect(jali[0]!.patch.x!).toBeLessThan(diwani[0]!.patch.x!);
  });

  it("needs at least two glyphs", () => {
    expect(applyDiwaniFlow([glyph()], DIWANI_PRESETS.diwani)).toEqual([]);
    expect(applyDiwaniFlow([], DIWANI_PRESETS.jali)).toEqual([]);
  });
});

describe("diwani distribution", () => {
  it("distributes on arc, circle and ellipse via the shared engine", () => {
    for (const shape of ["arc", "circle", "ellipse"] as const) {
      const patches = distributeDiwani(word(), shape, DIWANI_PRESETS.jali);
      expect(patches).toHaveLength(3);
      // Arc patches carry y/rotation only (x unchanged); orbits carry x/y.
      expect(
        patches.every(
          (p) =>
            Number.isFinite(p.patch.y) && (p.patch.x === undefined || Number.isFinite(p.patch.x)),
        ),
      ).toBe(true);
    }
  });

  it("higher density tightens the circular orbit", () => {
    const spread = (density: number) => {
      const patches = distributeDiwani(word(), "circle", { ...DIWANI_PRESETS.jali, density });
      const xs = patches.map((p) => p.patch.x!);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(spread(100)).toBeLessThan(spread(0));
  });
});

describe("negative space measure", () => {
  it("reports fill and negative percentages that sum to 100", () => {
    const report = measureDiwaniSelection(word());
    expect(report).not.toBeNull();
    expect(report!.fillPercent + report!.negativePercent).toBe(100);
    expect(report!.glyphs).toBe(3);
  });

  it("returns null without outlines", () => {
    expect(measureDiwaniSelection([])).toBeNull();
    expect(measureDiwaniSelection([glyph({ kind: "text" })])).toBeNull();
  });
});

describe("diwani guides", () => {
  it("jali guide ellipse is rounder and tighter than diwani", () => {
    const diwani = diwaniGuideGeometry(1000, 700, DIWANI_PRESETS.diwani)!;
    const jali = diwaniGuideGeometry(1000, 700, DIWANI_PRESETS.jali)!;
    expect(jali.ellipse.rx).toBeLessThan(diwani.ellipse.rx);
    expect(jali.ellipse.ry / jali.ellipse.rx).toBeGreaterThan(
      diwani.ellipse.ry / diwani.ellipse.rx,
    );
    expect(jali.slantLines).toHaveLength(3);
  });

  it("rejects invalid artboard sizes", () => {
    expect(diwaniGuideGeometry(0, 700, DIWANI_PRESETS.diwani)).toBeNull();
    expect(diwaniGuideGeometry(Number.NaN, 700, DIWANI_PRESETS.diwani)).toBeNull();
  });
});
