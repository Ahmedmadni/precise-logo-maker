import { describe, expect, it } from "vitest";
import { type LetteringItem, letteringSvg } from "../../calligraphy/model";
import { buildSvgDocument } from "../export";
import { parseProject, serializeProject } from "../project";
import type { DocumentState } from "../../store/studioStore";

const base: LetteringItem = {
  id: "title", kind: "text", x: 100, y: 120, size: 80,
  rotation: 0, color: "#123456", text: "بِسْمِ الله & <نص>",
};
const outline: LetteringItem = {
  ...base, id: "outline", kind: "outline",
  pathData: "M0 0 C1.123456789 20 30 40 50 0 Z", unitsPerEm: 1000,
};
const mark: LetteringItem = {
  ...base, id: "mark", kind: "haraka", mark: "fatha",
  markPathData: "M0 0 L20 0 L20 5 Z", attachedToGlyphId: outline.id,
};
const project = (lettering: LetteringItem[]): DocumentState => ({
  artboard: { width: 800, height: 600, unit: "px", background: "#ffffff" },
  grids: [], objects: [], lettering,
});
const malformed = (item: LetteringItem, key: string, value: unknown): LetteringItem =>
  ({ ...item, [key]: value }) as LetteringItem;

describe("project lettering payload integrity", () => {
  it("preserves Arabic text, outline precision, diacritics and attachments through save and restore", () => {
    const doc = project([base, outline, mark]);
    const restored = parseProject(serializeProject(doc));
    expect(restored).toEqual(doc);
    const svg = buildSvgDocument(restored!);
    expect(svg).toContain("بِسْمِ الله &amp; &lt;نص&gt;");
    expect(svg).toContain(outline.pathData!);
    expect(svg).toContain(mark.markPathData!);
  });
  it("rejects malformed string payloads before they reach the editor", () => {
    for (const invalid of [
      malformed(base, "text", ["bad"]),
      malformed(base, "text", 42),
      malformed(outline, "pathData", { d: "M0 0" }),
      malformed(mark, "markPathData", ["M0 0"]),
    ]) {
      expect(parseProject(serializeProject(project([invalid])))).toBeNull();
    }
  });
  it("retains the empty-text fallback for missing or null legacy text", () => {
    const { text: _text, ...missing } = base;
    const legacy = malformed(base, "text", null);
    for (const item of [missing, legacy]) {
      const restored = parseProject(serializeProject(project([item])));
      expect(restored).not.toBeNull();
      expect(buildSvgDocument(restored!)).toContain("</text>");
    }
  });
  it("defensively exports an empty string for malformed in-memory text", () => {
    expect(letteringSvg(malformed(base, "text", { value: "bad" }))).toContain("></text>");
    expect(letteringSvg(malformed(base, "text", ["bad"]))).not.toContain("bad");
  });
});
