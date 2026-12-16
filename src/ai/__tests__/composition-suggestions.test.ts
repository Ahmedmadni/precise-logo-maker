import { describe, expect, it } from "vitest";
import type { LetteringItem } from "../../calligraphy/model";
import {
  complementaryColor,
  compositionSuggestions,
  softenSuggestion,
} from "../composition-suggestions";

const glyph = (patch: Partial<LetteringItem> = {}): LetteringItem => ({
  id: "g1",
  kind: "outline",
  x: 100,
  y: 300,
  size: 200,
  rotation: 0,
  color: "#1d4ed8",
  unitsPerEm: 1000,
  // 200x500 font units at size 200 / upem 1000 => 40x100 px ink.
  pathData: "M 0 0 L 200 0 L 200 500 L 0 500 Z",
  ...patch,
});

const board = { width: 1000, height: 800 };

describe("composition assistant (local rules)", () => {
  it("proposes nothing for an empty or centred composition", () => {
    expect(compositionSuggestions([], board)).toEqual([]);
    const centred = [
      glyph({ id: "a", x: 420, y: 450 }),
      glyph({ id: "b", x: 480, y: 450 }),
      glyph({ id: "c", x: 540, y: 450 }),
    ];
    const kinds = compositionSuggestions(centred, board).map((s) => s.kind);
    expect(kinds).not.toContain("balance");
    expect(kinds).not.toContain("distribution");
  });

  it("proposes balance toward the artboard centre with measured reason", () => {
    const items = [glyph({ id: "a", x: 100 }), glyph({ id: "b", x: 160 })];
    const balance = compositionSuggestions(items, board).find((s) => s.kind === "balance");
    expect(balance).toBeDefined();
    expect(balance!.reason).toMatch(/\d+/);
    expect(balance!.entries.every((e) => (e.patch.x ?? 0) > 100)).toBe(true);
  });

  it("equalises uneven gaps and aligns a wandering baseline", () => {
    const items = [
      glyph({ id: "a", x: 400, y: 300 }),
      glyph({ id: "b", x: 460, y: 340 }),
      glyph({ id: "c", x: 640, y: 310 }),
    ];
    const suggestions = compositionSuggestions(items, board);
    expect(suggestions.map((s) => s.kind)).toContain("distribution");
    const baseline = suggestions.find((s) => s.kind === "baseline");
    expect(baseline).toBeDefined();
    expect(new Set(baseline!.entries.map((e) => e.patch.y)).size).toBe(1);
  });

  it("relieves overlap by spreading, never touching locked/hidden glyphs", () => {
    const items = [
      glyph({ id: "a", x: 480 }),
      glyph({ id: "b", x: 495 }),
      glyph({ id: "locked", x: 500, locked: true }),
      glyph({ id: "hidden", x: 505, hidden: true }),
    ];
    const overlap = compositionSuggestions(items, board).find((s) => s.kind === "overlap");
    expect(overlap).toBeDefined();
    expect(overlap!.entries.map((e) => e.id).sort()).toEqual(["a", "b"]);
  });

  it("suggests complementary accent colour only for marks/ornaments", () => {
    const mark = glyph({ id: "m", kind: "haraka", x: 500, y: 200, size: 40 });
    delete mark.pathData;
    const items = [glyph({ id: "a", x: 480 }), mark];
    const color = compositionSuggestions(items, board).find((s) => s.kind === "color");
    expect(color).toBeDefined();
    expect(color!.entries).toHaveLength(1);
    expect(color!.entries[0]!.id).toBe("m");
    expect(color!.entries[0]!.patch.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(color!.adjustable).toBe(false);
  });

  it("complementaryColor rotates hue and rejects non-hex", () => {
    expect(complementaryColor("red")).toBeNull();
    expect(complementaryColor("#1d4ed8")).toMatch(/^#[0-9a-f]{6}$/);
    expect(complementaryColor("#1d4ed8")).not.toBe("#1d4ed8");
  });

  it("soften interpolates numeric patches and clamps strength", () => {
    const items = [glyph({ id: "a", x: 100 }), glyph({ id: "b", x: 160 })];
    const balance = compositionSuggestions(items, board).find((s) => s.kind === "balance")!;
    const half = softenSuggestion(balance, items, 0.5);
    const full = softenSuggestion(balance, items, 5);
    expect(full).toEqual(balance.entries);
    expect(half[0]!.patch.x!).toBeGreaterThan(100);
    expect(half[0]!.patch.x!).toBeLessThan(balance.entries[0]!.patch.x!);
  });
});
