import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { create } from "fontkit";
import { buildOpenTypeFeatureChoices, shapeArabicWithFont } from "../shaping";
import { letteringSvg } from "../model";

const amiriPath = resolve(process.cwd(), "node_modules/@fontsource/amiri/files/amiri-arabic-400-normal.woff");
const font = create(readFileSync(amiriPath));
const opts = {
  phrase: "سَلَام", font: "Amiri" as const, size: 200, x: 450, y: 500, color: "#d1a95e",
};

describe("real OpenType Arabic outlines", () => {
  it("shapes a full contextual word and stores standalone vector glyph paths", () => {
    const glyphs = shapeArabicWithFont(font, opts);
    expect(glyphs.length).toBeGreaterThan(2);
    expect(glyphs.every((g) => g.kind === "outline" && g.pathData && g.unitsPerEm)).toBe(true);
    expect(new Set(glyphs.map((g) => g.groupId)).size).toBe(1);
    for (const glyph of glyphs) {
      const svg = letteringSvg(glyph);
      expect(svg).toContain("<path");
      expect(svg).not.toContain("<text");
      expect(svg).not.toContain("<script");
    }
  });

  it("preserves source phrase and same runs are deterministic in geometry", () => {
    const first = shapeArabicWithFont(font, opts);
    const second = shapeArabicWithFont(font, opts);
    expect(first.map((x) => x.pathData)).toEqual(second.map((x) => x.pathData));
    expect(first.every((x) => x.sourceText === opts.phrase)).toBe(true);
    expect(first.every((x) => Number.isFinite(x.x) && Number.isFinite(x.y))).toBe(true);
  });

  it("keeps Arabic words as independent editable groups in RTL order", () => {
    const glyphs = shapeArabicWithFont(font, { ...opts, phrase: "بسم الله" });
    const groups = [...new Set(glyphs.map((g) => g.groupId))];
    expect(groups).toHaveLength(2);
    const rightWord = glyphs.filter((g) => g.groupId === groups[0]);
    const leftWord = glyphs.filter((g) => g.groupId === groups[1]);
    expect(rightWord[0]!.sourceText).toBe("بسم");
    expect(leftWord[0]!.sourceText).toBe("الله");
    expect(Math.max(...rightWord.map((g) => g.x))).toBeGreaterThan(Math.max(...leftWord.map((g) => g.x)));
  });

  it("preserves intentional multiple spaces while keeping RTL word grouping", () => {
    const single = shapeArabicWithFont(font, { ...opts, phrase: "بسم الله" });
    const double = shapeArabicWithFont(font, { ...opts, phrase: "بسم  الله" });
    const rightmost = (glyphs: typeof single, word: string) =>
      Math.max(...glyphs.filter((g) => g.sourceText === word).map((g) => g.x));
    expect(double.filter((g) => g.sourceText === "بسم")).toHaveLength(
      single.filter((g) => g.sourceText === "بسم").length,
    );
    expect(rightmost(double, "بسم") - rightmost(double, "الله")).toBeGreaterThan(
      rightmost(single, "بسم") - rightmost(single, "الله"),
    );
    expect(new Set(double.map((g) => g.groupId)).size).toBe(2);
  });

  it("preserves tab spacing as a deliberate larger word gap", () => {
    const spaced = shapeArabicWithFont(font, { ...opts, phrase: "بسم الله" });
    const tabbed = shapeArabicWithFont(font, { ...opts, phrase: "بسم\tالله" });
    const range = (glyphs: typeof spaced) => {
      const xs = glyphs.map((g) => g.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(range(tabbed)).toBeGreaterThan(range(spaced));
  });

  it("fails visibly instead of drawing .notdef for unsupported characters", () => {
    expect(() => shapeArabicWithFont(font, { ...opts, phrase: "سلام\u4e2d" }))
      .toThrow(/لا يدعمه الخط/);
  });

  it("positions combining vowel marks by OpenType layout rather than isolating Unicode letters", () => {
    const withMarks = shapeArabicWithFont(font, opts);
    const withoutMarks = shapeArabicWithFont(font, { ...opts, phrase: "سلام" });
    expect(withMarks.length).toBeGreaterThan(withoutMarks.length);
    expect(withMarks.some((g) => g.pathData && g.pathData.length > 5)).toBe(true);
  });
});

describe("authentic OpenType word variant combinations", () => {
  it("lists the default and only font-advertised feature tags", () => {
    const choices = buildOpenTypeFeatureChoices([
      "salt", "swsh", "ss01", "ss02", "cv01", "cv02", "liga", "evil", "salt",
    ]);
    expect(choices[0]).toEqual({
      tag: "default", label: "الشكل الافتراضي للخط",
      featureTags: [], kind: "default",
    });
    expect(choices.map((choice) => choice.tag)).toContain("swsh+ss01");
    expect(choices.some((choice) => choice.tag === "liga")).toBe(false);
    expect(choices.some((choice) => choice.tag === "ss01+ss02")).toBe(false);
    expect(choices.some((choice) => choice.tag === "cv01+cv02")).toBe(false);
    const found = choices.find((choice) => choice.tag === "salt+swsh")!;
    expect(found.featureTags).toEqual(["salt", "swsh"]);
    expect(found.kind).toBe("combination");
  });

  it("bounds the number of alternatives so browsing remains usable on phones", () => {
    const many = Array.from({ length: 70 }, (_, index) =>
      "ss" + String(index).padStart(2, "0"));
    const choices = buildOpenTypeFeatureChoices(many);
    expect(choices.length).toBeLessThanOrEqual(25);
    expect(choices.length).toBeGreaterThan(1);
    expect(buildOpenTypeFeatureChoices([])).toHaveLength(1);
    expect(buildOpenTypeFeatureChoices(["salt", "salt"])).toHaveLength(2);
  });

  it("shapes a word using a set of real supported features rather than splitting letters", () => {
    const permitted = (font.availableFeatures ?? []).filter((tag) =>
      /^(?:aalt|salt|swsh|cswh|ss\d\d|cv\d\d)$/.test(tag));
    if (!permitted.length) return;
    const single = shapeArabicWithFont(font, {
      ...opts, alternateFeatures: [permitted[0]!],
    });
    expect(single.every((g) => g.kind === "outline" && g.pathData)).toBe(true);
    expect(new Set(single.map((g) => g.groupId)).size).toBe(1);
    expect(single[0]?.alternateFeature).toBe(permitted[0]);
  });
});

describe("multi-line Arabic composition (P14)", () => {
  it("shapes two RTL lines on separate baselines, each word its own group", () => {
    const glyphs = shapeArabicWithFont(font, { ...opts, phrase: "بسم الله\nالرحمن الرحيم" });
    expect(new Set(glyphs.map((g) => g.textBlockId)).size).toBe(1);
    expect(new Set(glyphs.map((g) => g.lineIndex))).toEqual(new Set([0, 1]));
    expect(new Set(glyphs.map((g) => g.groupId)).size).toBe(4);
    const line = (index: number) => glyphs.filter((g) => g.lineIndex === index);
    const baseline = (index: number) => Math.min(...line(index).map((g) => g.y));
    expect(baseline(1)).toBeGreaterThan(baseline(0));
    // First word of each line stays rightmost within that line.
    for (const index of [0, 1]) {
      const words = [...new Set(line(index).map((g) => g.sourceText))];
      const right = (word: string) =>
        Math.max(...line(index).filter((g) => g.sourceText === word).map((g) => g.x));
      expect(right(words[0]!)).toBeGreaterThan(right(words[1]!));
    }
    expect(glyphs.every((g) => g.kind === "outline" && g.pathData)).toBe(true);
  });

  it("honors adjustable line spacing and empty lines keep their spacing", () => {
    const tight = shapeArabicWithFont(font, { ...opts, phrase: "سلام\nنور", lineSpacing: 1 });
    const wide = shapeArabicWithFont(font, { ...opts, phrase: "سلام\nنور", lineSpacing: 2 });
    const gap = (glyphs: typeof tight) =>
      Math.min(...glyphs.filter((g) => g.lineIndex === 1).map((g) => g.y)) -
      Math.min(...glyphs.filter((g) => g.lineIndex === 0).map((g) => g.y));
    expect(gap(tight)).toBeCloseTo(opts.size, 0);
    expect(gap(wide)).toBeCloseTo(opts.size * 2, 0);
    const blank = shapeArabicWithFont(font, { ...opts, phrase: "سلام\n\nنور", lineSpacing: 1 });
    expect(new Set(blank.map((g) => g.lineIndex))).toEqual(new Set([0, 2]));
    const blankGap = Math.min(...blank.filter((g) => g.lineIndex === 2).map((g) => g.y)) -
      Math.min(...blank.filter((g) => g.lineIndex === 0).map((g) => g.y));
    expect(blankGap).toBeCloseTo(opts.size * 2, 0);
  });

  it("aligns shorter lines right, center and left inside the block width", () => {
    const phrase = "بسم الله الرحمن\nنور";
    const short = (alignment: "right" | "center" | "left") => {
      const glyphs = shapeArabicWithFont(font, { ...opts, phrase, alignment });
      const line = glyphs.filter((g) => g.lineIndex === 1);
      const long = glyphs.filter((g) => g.lineIndex === 0);
      return {
        shortRight: Math.max(...line.map((g) => g.x)),
        shortLeft: Math.min(...line.map((g) => g.x)),
        longRight: Math.max(...long.map((g) => g.x)),
        longLeft: Math.min(...long.map((g) => g.x)),
      };
    };
    const right = short("right"), center = short("center"), left = short("left");
    expect(right.shortRight).toBeGreaterThan(center.shortRight);
    expect(center.shortRight).toBeGreaterThan(left.shortRight);
    expect(left.shortLeft).toBeLessThan(center.shortLeft);
    expect(center.shortLeft).toBeLessThan(right.shortLeft);
  });

  it("fails the whole block naming the line with an unsupported character", () => {
    expect(() => shapeArabicWithFont(font, { ...opts, phrase: "سلام\nنور\u4e2d" }))
      .toThrow(/السطر 2:.*لا يدعمه الخط/);
  });

  it("derives editorial baseline guides per line from the glyphs", async () => {
    const { textBlockBaselines } = await import("../textBlock");
    const glyphs = shapeArabicWithFont(font, { ...opts, phrase: "سلام\nنور", lineSpacing: 1.5 });
    const guides = textBlockBaselines(glyphs);
    expect(guides).toHaveLength(2);
    expect(guides[1]!.y - guides[0]!.y).toBeCloseTo(opts.size * 1.5, 0);
    expect(textBlockBaselines(shapeArabicWithFont(font, opts))).toEqual([]);
  });
});
