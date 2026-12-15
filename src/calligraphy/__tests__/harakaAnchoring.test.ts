import { describe, expect, it } from "vitest";
import {
  defaultCalligraphyGuides, glyphWorldBounds, placeAttachedHaraka,
  relayoutHarakat, remapMarksAfterRecomposition, snapGlyphToBaseline,
} from "../harakaAnchoring";
import { createHaraka, letteringSvg, type LetteringItem } from "../model";
import { buildSvgDocument } from "../../objects/export";
import type { DocumentState } from "../../store/studioStore";
import { parseProject, serializeProject } from "../../objects/project";

const glyph = (id = "g1", x = 200, y = 300): LetteringItem => ({
  id, kind: "outline", x, y, size: 100, rotation: 0, color: "#aabbcc",
  pathData: "M0 0 L300 0 L300 400 L0 400 Z",
  unitsPerEm: 1000, groupId: "w1", glyphIndex: 0, sourceText: "محمد",
});

describe("intelligent Arabic diacritic attachment", () => {
  it("places fatha above the glyph, kasra below and stacks extra marks", () => {
    const g = glyph();
    const b = glyphWorldBounds(g)!;
    const fatha = placeAttachedHaraka("fatha", g);
    const shadda = placeAttachedHaraka("shadda", g, [fatha]);
    const kasra = placeAttachedHaraka("kasra", g);
    expect(fatha.attachedToGlyphId).toBe(g.id);
    expect(fatha.anchorMode).toBe("auto");
    expect(fatha.x).toBeCloseTo((b.minX + b.maxX) / 2);
    expect(fatha.y).toBeLessThan(b.minY);
    expect(shadda.y).toBeLessThan(fatha.y);
    expect(kasra.y).toBeGreaterThan(b.maxY);
    expect(letteringSvg(fatha)).toContain("<path");
  });
  it("stacks shadda nearest the glyph with fatha above it regardless of insertion order", () => {
    const g = glyph();
    const f = placeAttachedHaraka("fatha", g);
    const s = placeAttachedHaraka("shadda", g, [f]);
    const a = relayoutHarakat([g], [g, f, s]);
    const b = relayoutHarakat([g], [g, s, f]);
    const fa = a.find((item) => item.id === f.id)!;
    const sa = a.find((item) => item.id === s.id)!;
    const fb = b.find((item) => item.id === f.id)!;
    const sb = b.find((item) => item.id === s.id)!;
    expect(sa.stackOrder).toBe(0);
    expect(fa.stackOrder).toBe(1);
    expect(sa.y).toBeGreaterThan(fa.y);
    expect(sa.y).toBeCloseTo(sb.y);
    expect(fa.y).toBeCloseTo(fb.y);
    expect(sb.stackOrder).toBe(0);
  });

  it("keeps kasra below the baseline while shadda and damma stack above", () => {
    const g = glyph();
    const s = placeAttachedHaraka("shadda", g);
    const d = placeAttachedHaraka("damma", g, [s]);
    const k = placeAttachedHaraka("kasra", g);
    const arranged = relayoutHarakat([g], [g, k, d, s]);
    const shadda = arranged.find((item) => item.id === s.id)!;
    const damma = arranged.find((item) => item.id === d.id)!;
    const kasra = arranged.find((item) => item.id === k.id)!;
    expect(shadda.stackOrder).toBe(0);
    expect(damma.stackOrder).toBe(1);
    expect(kasra.stackOrder).toBe(0);
    expect(shadda.y).toBeGreaterThan(damma.y);
    expect(kasra.y).toBeGreaterThan(g.y);
  });

  it("never rearranges manually positioned diacritic marks", () => {
    const g = glyph();
    const mark = { ...placeAttachedHaraka("shadda", g),
      x: 140, y: 20, anchorMode: "manual" as const };
    const fatha = placeAttachedHaraka("fatha", g);
    const positioned = relayoutHarakat([g, mark, fatha], [g, mark, fatha]);
    const retained = positioned.find((x) => x.id === mark.id)!;
    expect(retained.x).toBe(140);
    expect(retained.y).toBe(20);
    expect(positioned.find((x) => x.id === fatha.id)?.stackOrder).toBe(0);
  });

  it("moves an attached manual mark by the glyph delta and preserves local offset", () => {
    const original = glyph();
    const mark = { ...createHaraka("fatha", 250, 175), id: "mark1",
      attachedToGlyphId: original.id, anchorMode: "manual" as const };
    const next = relayoutHarakat([original, mark], [{ ...original, x: 255, y: 340 }, mark]);
    const followed = next[1]!;
    expect(followed.x).toBe(305);
    expect(followed.y).toBe(215);
    expect(followed.anchorMode).toBe("manual");
  });
  it("manual mark follows outline deformation of its glyph (P05)", () => {
    const original = glyph();
    // Local (150, 500): above the top edge (y=400) of the outline.
    const mark = { ...createHaraka("fatha", 215, 250), id: "mark-morph",
      attachedToGlyphId: original.id, anchorMode: "manual" as const };
    const morphed = { ...original, pathData: "M0 0 L300 0 L300 500 L0 500 Z" };
    const next = relayoutHarakat([original, mark], [morphed, mark]);
    // Top edge rose 100 font units = 10 world units; the mark rises with it
    // and keeps its manual offset instead of being re-anchored automatically.
    expect(next[1]!.x).toBeCloseTo(215);
    expect(next[1]!.y).toBeCloseTo(240);
    expect(next[1]!.anchorMode).toBe("manual");
  });
  it("manual mark follows glyph rotation, not just translation (P05)", () => {
    const original = glyph();
    const mark = { ...createHaraka("fatha", 215, 250), id: "mark-rot",
      attachedToGlyphId: original.id, anchorMode: "manual" as const };
    const next = relayoutHarakat([original, mark], [{ ...original, rotation: 90 }, mark]);
    expect(next[1]!.x).toBeCloseTo(250);
    expect(next[1]!.y).toBeCloseTo(315);
  });
  it("repositions auto marks after outline reshaping and leaves free marks unchanged", () => {
    const original = glyph();
    const mark = placeAttachedHaraka("damma", original);
    const free = createHaraka("kasra", 12, 34);
    const moved = { ...original, x: 500, y: 400, size: 150 };
    const result = relayoutHarakat([original, mark, free], [moved, mark, free]);
    expect(result[1]!.x).toBeGreaterThan(mark.x);
    expect(result[1]!.y).not.toBe(mark.y);
    expect(result[2]).toEqual(free);
  });
  it("remaps attachments to new glyph IDs when a word is recomposed", () => {
    const before = glyph("old");
    const mark = placeAttachedHaraka("fatha", before);
    const after = glyph("new", 260, 330);
    const next = remapMarksAfterRecomposition([before, mark], [after], "w1");
    expect(next.find((item) => item.id === mark.id)?.attachedToGlyphId).toBe("new");
    expect(next.some((item) => item.id === "old")).toBe(false);
  });
  it("preserves unattached marks when an owning glyph is deleted", () => {
    const oldGlyph = glyph();
    const mark = placeAttachedHaraka("fatha", oldGlyph);
    const next = relayoutHarakat([oldGlyph, mark], [mark]);
    expect(next[0]!.attachedToGlyphId).toBeUndefined();
    expect(next[0]!.anchorMode).toBe("manual");
  });
});

describe("baseline snapping and editable local projects", () => {
  it("snaps a close glyph to a visible guideline only when enabled", () => {
    const guide = { ...defaultCalligraphyGuides(600), snapEnabled: true };
    const close = glyph("g1", 200, 307);
    const snapped = snapGlyphToBaseline(close, guide);
    expect(snapped.y).toBe(300);
    expect(snapped.baselineOffset).toBe(-7);
    expect(snapGlyphToBaseline(glyph("g1", 200, 350), guide).y).toBe(350);
    expect(snapGlyphToBaseline(close, { ...guide, snapEnabled: false })).toEqual(close);
  });
  it("round-trips links and calligraphy baseline settings through .logo documents", () => {
    const g = glyph();
    const m = placeAttachedHaraka("fatha", g);
    const doc: DocumentState = {
      artboard: { width: 800, height: 600, unit: "px", background: "#ffffff" },
      grids: [], objects: [], lettering: [g, m],
      calligraphyGuides: { ...defaultCalligraphyGuides(600), visible: true, snapEnabled: true },
    };
    const restored = parseProject(serializeProject(doc));
    expect(restored?.lettering?.[1]?.attachedToGlyphId).toBe(g.id);
    expect(restored?.calligraphyGuides?.snapEnabled).toBe(true);
  });
});

describe("guides never leak into printable output", () => {
  it("uses document-local baseline settings but exports only artwork", () => {
    const g = glyph();
    const mark = placeAttachedHaraka("shadda", g);
    const doc: DocumentState = {
      artboard: { width: 800, height: 600, unit: "px", background: "#ffffff" },
      grids: [], objects: [], lettering: [g, mark],
      calligraphyGuides: { ...defaultCalligraphyGuides(600), visible: true },
    };
    const svg = buildSvgDocument(doc, { background: false });
    expect(svg).toContain("<g ");
    expect(svg).toContain('d="');
    expect(svg).not.toContain("سطر الأساس");
    expect(svg).not.toContain("ascender");
    expect(svg).not.toContain("<line");
  });
});

describe("precise Arabic mark positioning on curved outlines", () => {
  it("uses the visible cubic peak rather than the off-curve control points", () => {
    const g = { ...glyph(), pathData: "M0 0 C0 400 300 400 300 0 Z" };
    const bounds = glyphWorldBounds(g)!;
    expect(bounds.minY).toBeCloseTo(270, 8);
    expect(bounds.maxY).toBeCloseTo(300, 8);
    const fatha = placeAttachedHaraka("fatha", g);
    const equivalent = placeAttachedHaraka("fatha", { ...g, pathData: "M0 0 L300 0 L300 300 L0 300 Z" });
    expect(fatha.x).toBeCloseTo(equivalent.x, 8);
    expect(fatha.y).toBeCloseTo(equivalent.y, 8);
  });

  it("uses the transformed curve extrema after a quarter-turn", () => {
    const g = { ...glyph(), pathData: "M0 0 Q150 400 300 0 Z", rotation: 90 };
    const bounds = glyphWorldBounds(g)!;
    expect(bounds.minX).toBeCloseTo(200, 8);
    expect(bounds.maxX).toBeCloseTo(220, 8);
    expect(bounds.minY).toBeCloseTo(300, 8);
    expect(bounds.maxY).toBeCloseTo(330, 8);
  });
});


describe("diacritic recomposition offsets",()=>{
  it("keeps a manual mark's offset when its owning glyph gets a new ID",()=>{
    const old=glyph("old",200,300);
    const mark={...placeAttachedHaraka("fatha",old),x:235,y:245,anchorMode:"manual" as const};
    const next=glyph("new",280,320);
    const result=remapMarksAfterRecomposition([old,mark],[next],"w1").find(i=>i.id===mark.id);
    expect(result).toMatchObject({attachedToGlyphId:"new",x:315,y:265,anchorMode:"manual"});
  });
  it("uses shaping indices even when layer order has been changed",()=>{
    const a={...glyph("a",200,300),glyphIndex:0};
    const b={...glyph("b",100,300),glyphIndex:1};
    const mark=placeAttachedHaraka("fatha",a);
    const na={...a,id:"new-a"},nb={...b,id:"new-b"};
    const result=remapMarksAfterRecomposition([b,a,mark],[nb,na],"w1");
    expect(result.find(i=>i.id===mark.id)?.attachedToGlyphId).toBe(na.id);
  });
  it("keeps surviving owners and translates manual marks exactly once",()=>{
    const a=glyph("a",200,300);
    const mark={...placeAttachedHaraka("kasra",a),x:215,y:335,anchorMode:"manual" as const};
    const extra={...glyph("extra",100,300),glyphIndex:1};
    const next={...a,x:240,y:290};
    const result=remapMarksAfterRecomposition([a,mark],[extra,next],"w1").find(i=>i.id===mark.id);
    expect(result).toMatchObject({attachedToGlyphId:"a",x:255,y:325});
  });
});

it("uses actual rotated mark extrema rather than an oversized radial envelope",()=>{
  const g=glyph();
  const mark={...placeAttachedHaraka("fatha",g),size:100,rotation:90,
    markPathData:"M0 0 L100 0 L100 100 L0 100 Z"};
  const arranged=relayoutHarakat([g],[g,mark])[1]!;
  expect(arranged.y).toBeCloseTo(glyphWorldBounds(g)!.minY-12-50,8);
});
