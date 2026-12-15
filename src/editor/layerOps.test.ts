import { describe, expect, it } from "vitest";
import {
  cleanLayerName,
  copyAppearance,
  duplicateLetteringGroupItems,
  letteringPatchAllowed,
  selectionWorldBounds,
  toggleFavoriteColor,
} from "./layerOps";
import type { LetteringItem } from "../calligraphy/model";
import { DEFAULT_STYLE, IDENTITY_TRANSFORM, type VectorObject } from "../core/geometry/types";

const glyph = (patch: Partial<LetteringItem>): LetteringItem => ({
  id: "g1",
  kind: "outline",
  x: 100,
  y: 200,
  size: 120,
  rotation: 0,
  color: "#fff",
  ...patch,
});

describe("P13 layer operations", () => {
  it("cleans and caps layer names", () => {
    expect(cleanLayerName("  كلمة  ")).toBe("كلمة");
    expect(cleanLayerName("x".repeat(100))).toHaveLength(80);
  });

  it("locked layers only accept management patches", () => {
    const locked = glyph({ locked: true });
    expect(letteringPatchAllowed(locked, { x: 5 })).toBe(false);
    expect(letteringPatchAllowed(locked, { locked: false })).toBe(true);
    expect(letteringPatchAllowed(locked, { name: "أ", hidden: true })).toBe(true);
    expect(letteringPatchAllowed(glyph({}), { x: 5 })).toBe(true);
  });

  it("duplicates a word group with remapped attachments and gaps, unlocked", () => {
    let n = 0;
    const items = [
      glyph({ id: "a", groupId: "w", name: "حرف", locked: true }),
      glyph({ id: "b", groupId: "w", overlapGaps: [{ id: "gap", frontId: "a", width: 6 }] }),
      glyph({ id: "m", kind: "haraka", groupId: "w", attachedToGlyphId: "a" }),
      glyph({ id: "other", groupId: "z" }),
    ];
    const copies = duplicateLetteringGroupItems(items, "w", () => `id-${++n}`);
    expect(copies).toHaveLength(3);
    expect(new Set(copies.map((c) => c.groupId)).size).toBe(1);
    expect(copies[0]!.groupId).not.toBe("w");
    expect(copies.every((c) => !c.locked)).toBe(true);
    expect(copies[0]).toMatchObject({ x: 124, y: 224, name: "حرف نسخة" });
    expect(copies[1]!.overlapGaps![0]!.frontId).toBe(copies[0]!.id);
    expect(copies[2]!.attachedToGlyphId).toBe(copies[0]!.id);
    expect(duplicateLetteringGroupItems(items, "missing", () => "x")).toEqual([]);
  });

  it("toggles favourite colours case-insensitively with a cap", () => {
    expect(toggleFavoriteColor([], "#AABBCC")).toEqual(["#aabbcc"]);
    expect(toggleFavoriteColor(["#aabbcc"], "#AABBCC")).toEqual([]);
    expect(toggleFavoriteColor(["#111111"], "red")).toEqual(["#111111"]);
    const many = Array.from({ length: 40 }, (_, i) => `#0000${String(i).padStart(2, "0")}`);
    expect(toggleFavoriteColor(many, "#ffffff")).toHaveLength(32);
  });

  it("copies appearance detached from the source style", () => {
    const style = { ...DEFAULT_STYLE, fill: "#123456", opacity: 0.5 };
    const copy = copyAppearance(style);
    copy.fill = "#000000";
    expect(style.fill).toBe("#123456");
    expect(copy.opacity).toBe(0.5);
  });

  it("computes selection bounds across objects and lettering, null when empty", () => {
    const object: VectorObject = {
      id: "o1",
      name: "دائرة",
      type: "circle",
      geometry: { kind: "circle", center: { x: 50, y: 50 }, radius: 10 },
      transform: IDENTITY_TRANSFORM,
      style: DEFAULT_STYLE,
      layerId: "main",
      visible: true,
      locked: false,
    };
    expect(selectionWorldBounds([object], [], [], [])).toBeNull();
    expect(selectionWorldBounds([object], [glyph({})], ["o1"], ["g1"])).toEqual({
      minX: 40,
      minY: 40,
      maxX: 160,
      maxY: 260,
    });
    expect(selectionWorldBounds([], [glyph({ hidden: true })], [], ["g1"])).toBeNull();
  });
});
