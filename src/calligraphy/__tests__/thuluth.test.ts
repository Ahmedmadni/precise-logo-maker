import { describe, expect, it } from "vitest";
import type { LetteringItem } from "../model";
import {
  DEFAULT_THULUTH_SETTINGS,
  applyThuluthRegionTool,
  measureInNuqta,
  measureThuluthSelection,
  nuqtaGuideLines,
  sanitizeThuluthSettings,
} from "../thuluth";

const glyph = (patch: Partial<LetteringItem> = {}): LetteringItem => ({
  id: "g1",
  kind: "outline",
  x: 100,
  y: 300,
  size: 200,
  rotation: 0,
  color: "#111",
  unitsPerEm: 1000,
  // Tall stem with a foot: local units, y up.
  pathData: "M 0 0 L 100 0 L 100 700 L 0 700 Z",
  ...patch,
});

describe("thuluth settings", () => {
  it("defaults for legacy projects without settings", () => {
    expect(sanitizeThuluthSettings(undefined)).toEqual(DEFAULT_THULUTH_SETTINGS);
    expect(sanitizeThuluthSettings(null)).toEqual(DEFAULT_THULUTH_SETTINGS);
  });

  it("clamps malformed stored values", () => {
    const s = sanitizeThuluthSettings({ nuqtaPx: 99999, alifNuqta: Number.NaN, showNuqta: true });
    expect(s.nuqtaPx).toBe(200);
    expect(s.alifNuqta).toBe(DEFAULT_THULUTH_SETTINGS.alifNuqta);
    expect(s.showNuqta).toBe(true);
  });
});

describe("nuqta guides", () => {
  it("draws one line per nuqta with major baseline and alif lines", () => {
    const lines = nuqtaGuideLines(300, 600, { nuqtaPx: 20, alifNuqta: 7, showNuqta: true });
    const baseline = lines.find((l) => l.nuqta === 0);
    const alif = lines.find((l) => l.nuqta === 7);
    expect(baseline).toMatchObject({ y: 300, major: true });
    expect(alif).toMatchObject({ y: 160, major: true });
    expect(lines.every((l) => l.y >= 0 && l.y <= 600)).toBe(true);
    expect(lines.filter((l) => l.major)).toHaveLength(2);
  });

  it("caps the line count for a tiny nuqta", () => {
    const lines = nuqtaGuideLines(5000, 10000, { nuqtaPx: 2, alifNuqta: 7, showNuqta: true });
    expect(lines.length).toBeLessThanOrEqual(241);
  });

  it("measures pixels in nuqta", () => {
    expect(measureInNuqta(126, { nuqtaPx: 18, alifNuqta: 7, showNuqta: false })).toBe(7);
    expect(measureInNuqta(Number.NaN, DEFAULT_THULUTH_SETTINGS)).toBe(0);
  });
});

describe("thuluth region tools", () => {
  it("raises the geometric upper band by the requested nuqta", () => {
    const item = glyph();
    const next = applyThuluthRegionTool(item, "ascender", 1, {
      nuqtaPx: 20,
      alifNuqta: 7,
      showNuqta: false,
    });
    expect(next).not.toBeNull();
    expect(next).not.toBe(item.pathData);
    // 1 nuqta = 20px at size 200 / 1000 upem = 100 local units at the top.
    expect(next).toContain("800");
    // The foot stays pinned.
    expect(next).toMatch(/^M ?0 0/);
  });

  it("prefers a manually labelled head contour", () => {
    const item = glyph({
      pathData: "M 0 0 L 100 0 L 100 200 L 0 200 Z M 0 400 L 100 400 L 100 700 L 0 700 Z",
      contourRoles: { "1": "head" },
    });
    const next = applyThuluthRegionTool(item, "head", 1, {
      nuqtaPx: 20,
      alifNuqta: 7,
      showNuqta: false,
    });
    expect(next).toContain("800");
    expect(next).toContain("L100 200");
  });

  it("rejects zero, non-outline and absurd amounts", () => {
    expect(applyThuluthRegionTool(glyph(), "ascender", 0, DEFAULT_THULUTH_SETTINGS)).toBeNull();
    expect(
      applyThuluthRegionTool(glyph({ kind: "text" }), "ascender", 1, DEFAULT_THULUTH_SETTINGS),
    ).toBeNull();
    expect(applyThuluthRegionTool(glyph(), "tail", 500, DEFAULT_THULUTH_SETTINGS)).toBeNull();
  });
});

describe("thuluth measurement", () => {
  it("reports size and balance offset in nuqta", () => {
    const left = glyph({ id: "a", x: 0 });
    const right = glyph({ id: "b", x: 400, pathData: "M 0 0 L 400 0 L 400 700 L 0 700 Z" });
    const report = measureThuluthSelection([left, right], {
      nuqtaPx: 20,
      alifNuqta: 7,
      showNuqta: false,
    });
    expect(report?.glyphs).toBe(2);
    expect(report?.heightNuqta).toBeGreaterThan(0);
    // The heavier right glyph pulls the weighted centre right of geometric.
    expect(report?.balanceOffsetNuqta).toBeGreaterThan(0);
  });

  it("returns null without outlines", () => {
    expect(measureThuluthSelection([], DEFAULT_THULUTH_SETTINGS)).toBeNull();
  });
});
