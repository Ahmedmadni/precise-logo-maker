import { describe, expect, it } from "vitest";
import { createConcentricGrid, createSquareGrid } from "../index";
import { KUFIC_PRESET_CELL_PX, activeGridPreset, applyGridPreset } from "../presets";

const center = { x: 512, y: 512 };
const base = () => [createSquareGrid(center, 1024), createConcentricGrid(center, 1024)];

describe("one-tap grid presets", () => {
  it("square shows only the square grid and keeps the others", () => {
    const result = applyGridPreset(base(), "square", center, 1024);
    expect(result.showGrids).toBe(true);
    expect(result.grids).toHaveLength(2);
    expect(result.grids.filter((g) => g.visible).map((g) => g.kind)).toEqual(["square"]);
    expect(activeGridPreset(result.grids, result.showGrids)).toBe("square");
  });

  it("kufic sets coarse single-unit cells", () => {
    const result = applyGridPreset(base(), "kufic", center, 1024);
    const square = result.grids.find((g) => g.kind === "square")!;
    expect(square.visible).toBe(true);
    if (square.kind === "square") {
      expect(square.spacing).toBe(KUFIC_PRESET_CELL_PX);
      expect(square.subdivisions).toBe(1);
    }
    expect(activeGridPreset(result.grids, result.showGrids)).toBe("kufic");
  });

  it("circular creates the missing radial grid once", () => {
    const result = applyGridPreset(base(), "circular", center, 1024);
    expect(
      result.grids
        .filter((g) => g.visible)
        .map((g) => g.kind)
        .sort(),
    ).toEqual(["concentric", "radial"]);
    const again = applyGridPreset(result.grids, "circular", center, 1024);
    expect(again.grids).toHaveLength(result.grids.length);
    expect(activeGridPreset(result.grids, result.showGrids)).toBe("circular");
  });

  it("none only flips the master switch, setup returns intact", () => {
    const grids = base();
    const result = applyGridPreset(grids, "none", center, 1024);
    expect(result.showGrids).toBe(false);
    expect(result.grids).toBe(grids);
    expect(activeGridPreset(result.grids, result.showGrids)).toBe("none");
  });
});
