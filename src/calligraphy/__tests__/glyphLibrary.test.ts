import { describe, expect, it } from "vitest";
import { createLettering, type LetteringItem } from "../model";
import {
  canReplaceWithLibraryEntry, combineGlyphLibrary, makeGlyphLibraryEntry,
  makeStandaloneLibraryGlyph, parseGlyphLibrary, serializeGlyphLibrary,
  validateGlyphLibraryEntry,
} from "../glyphLibrary";
import { parseProject, serializeProject } from "../../objects/project";
import { buildSvgDocument } from "../../objects/export";
import { useStudio, type DocumentState } from "../../store/studioStore";

const glyph = (id = "g1", word = "المدني", slot = 2): LetteringItem => ({
  ...createLettering(200, 160),
  id, kind: "outline", groupId: "word-abc", sourceText: word,
  glyphIndex: slot, fontGlyphId: 303, unitsPerEm: 1000, size: 200,
  pathData: "M0 0 L220 0 Q200 150 50 200 C10 125 0 40 0 0 Z",
  color: "#d1a95e",
});

const emptyDoc = (outlines: LetteringItem[]): DocumentState => ({
  artboard: { width: 800, height: 600, unit: "px", background: "#ffffff" },
  grids: [], objects: [], lettering: outlines, glyphLibrary: [],
});

describe("personal Arabic calligraphy glyph library", () => {
  it("saves authentic edited SVG path and semantic context without storing a font binary", () => {
    const letter = glyph();
    const created = makeGlyphLibraryEntry(letter, "ميم نهائية — معدلة")!;
    expect(created.name).toBe("ميم نهائية — معدلة");
    expect(created.pathData).toBe(letter.pathData);
    expect(created.unitsPerEm).toBe(letter.unitsPerEm);
    expect(created.sourceText).toBe("المدني");
    expect(created.glyphIndex).toBe(2);
    expect(created.sourceFont).toBe(letter.font);
    expect(created.appearance?.color).toBe(letter.color);
    expect(created.appearance?.scaleX).toBe(1);
    expect(validateGlyphLibraryEntry(created)).toBe(true);
  });

  it("serializes a portable library and reads it without changing the original artwork", () => {
    const saved = makeGlyphLibraryEntry(glyph(), "شكل مزخرف")!;
    const packed = serializeGlyphLibrary([saved])!;
    expect(packed).toContain("logo-studio-calligraphy-library");
    const restored = parseGlyphLibrary(packed)!;
    expect(restored).toEqual([saved]);
    const doc = emptyDoc([glyph()]);
    doc.glyphLibrary = restored;
    const roundtrip = parseProject(serializeProject(doc))!;
    expect(roundtrip.glyphLibrary?.[0]?.pathData).toBe(saved.pathData);
    expect(roundtrip.lettering?.[0]?.pathData).toBe(glyph().pathData);
    const exported = buildSvgDocument(roundtrip, { background: false });
    expect(exported).toContain("M0 0 L220 0");
    expect(exported).not.toContain("saved-glyph-");
    expect(exported).not.toContain(saved.name);
  });

  it("preserves evenodd counters, entry/exit anchors and named outline contours", () => {
    const custom = { ...glyph(),
      fillRule: "evenodd" as const,
      joinAnchors: { entry: { x: 5, y: 20 }, exit: { x: 215, y: 20 } },
      contourRoles: { "0": "head" as const, "1": "counter" as const },
    };
    const entry = makeGlyphLibraryEntry(custom, "وصلات الثلث")!;
    expect(entry.fillRule).toBe("evenodd");
    expect(entry.joinAnchors?.entry).toEqual({ x: 5, y: 20 });
    expect(entry.contourRoles?.["1"]).toBe("counter");
    const loaded = parseGlyphLibrary(serializeGlyphLibrary([entry])!)![0]!;
    const independent = makeStandaloneLibraryGlyph(loaded, 200, 120)!;
    expect(independent.fillRule).toBe("evenodd");
    expect(independent.joinAnchors?.exit).toEqual({ x: 215, y: 20 });
    expect(independent.contourRoles?.["0"]).toBe("head");
    expect(validateGlyphLibraryEntry({
      ...entry, joinAnchors: { entry: { x: Infinity, y: 0 } },
    })).toBe(false);
    expect(validateGlyphLibraryEntry({
      ...entry, contourRoles: { "0": "script" },
    })).toBe(false);
  });

  it("rejects foreign files, script tags, SVG arc commands and invalid outlines", () => {
    const good = makeGlyphLibraryEntry(glyph(), "سليم")!;
    expect(parseGlyphLibrary('{"format":"fake","version":1,"entries":[]}')).toBeNull();
    expect(parseGlyphLibrary("<svg onload=alert(1)>")).toBeNull();
    expect(parseGlyphLibrary(JSON.stringify({
      format: "logo-studio-calligraphy-library", version: 1,
      entries: [{ ...good, pathData: "<path onload=alert(1) />" }],
    }))).toBeNull();
    expect(validateGlyphLibraryEntry({ ...good, pathData: "M0 0 A50 50 0 0 1 100 20 Z" }))
      .toBe(false);
    expect(validateGlyphLibraryEntry({ ...good, pathData: "M0 0 L0 0" })).toBe(false);
    expect(validateGlyphLibraryEntry({
      ...good, appearance: { ...good.appearance!, rotation: Infinity },
    })).toBe(false);
    expect(parseGlyphLibrary("x".repeat(2_000_001))).toBeNull();
  });

  it("blocks invalid embedded libraries in external .logo files, while allowing old projects without a library", () => {
    const source = makeGlyphLibraryEntry(glyph(), "شكل")!;
    const base = emptyDoc([glyph()]);
    const legacy: DocumentState = { ...base };
    delete legacy.glyphLibrary;
    expect(parseProject(serializeProject(legacy))).not.toBeNull();
    const malformed = JSON.parse(serializeProject({ ...base, glyphLibrary: [source] })) as {
      document: { glyphLibrary: unknown };
    };
    malformed.document.glyphLibrary = [{
      ...source, pathData: "M0 0 L200 0 Z <script>alert(1)</script>",
    }];
    expect(parseProject(JSON.stringify(malformed))).toBeNull();
    malformed.document.glyphLibrary = "not-an-array";
    expect(parseProject(JSON.stringify(malformed))).toBeNull();
  });

  it("safely deduplicates imported entries, and handles an ID collision across projects", () => {
    const first = makeGlyphLibraryEntry(glyph(), "الأول")!;
    const second = makeGlyphLibraryEntry(glyph(), "النسخة")!;
    expect(combineGlyphLibrary([first], [second])).toHaveLength(1);
    const differentPath = { ...second, id: first.id,
      pathData: "M0 0 L100 0 L100 80 L0 80 Z" };
    const result = combineGlyphLibrary([first], [differentPath])!;
    expect(result).toHaveLength(2);
    expect(result[1]!.id).not.toBe(first.id);
    expect(result[1]!.pathData).toBe(differentPath.pathData);
  });

  it("protects Arabic joining by only replacing a matching word and shaped glyph slot", () => {
    const target = glyph("selected");
    const source = makeGlyphLibraryEntry(glyph("source"), "بديل")!;
    expect(canReplaceWithLibraryEntry(target, source)).toBe(true);
    expect(canReplaceWithLibraryEntry(glyph("different", "محمد"), source)).toBe(false);
    expect(canReplaceWithLibraryEntry(glyph("different", "المدني", 1), source)).toBe(false);
    expect(canReplaceWithLibraryEntry({ ...target, groupId: undefined }, source)).toBe(false);
    expect(canReplaceWithLibraryEntry({ ...target, unitsPerEm: 2048 }, source)).toBe(false);
    expect(canReplaceWithLibraryEntry({ ...target, font: "Gulzar" }, source)).toBe(false);
    expect(canReplaceWithLibraryEntry({ ...target, hidden: true }, source)).toBe(false);
  });

  it("creates a fresh standalone editable vector item without pulling a word group into it", () => {
    const source = makeGlyphLibraryEntry(glyph(), "زخرفة شخصية")!;
    const independent = makeStandaloneLibraryGlyph(source, 450, 190, 120, "#123456")!;
    expect(independent.kind).toBe("outline");
    expect(independent.pathData).toBe(source.pathData);
    expect(independent.groupId).toBeUndefined();
    expect(independent.glyphIndex).toBeUndefined();
    expect(independent.fontGlyphId).toBeUndefined();
    expect(independent.size).toBe(120);
    expect(independent.color).toBe(source.appearance?.color);
    expect(independent.rotation).toBe(0);
    const styled = makeGlyphLibraryEntry({
      ...glyph(), rotation: 32, skewX: -13, scaleX: 1.3,
      weight: 2.4, color: "#345678",
    }, "مقطع مزخرف")!;
    const inserted = makeStandaloneLibraryGlyph(styled, 100, 100)!;
    expect(inserted.rotation).toBe(32);
    expect(inserted.skewX).toBe(-13);
    expect(inserted.scaleX).toBe(1.3);
    expect(inserted.weight).toBe(2.4);
    expect(inserted.color).toBe("#345678");
    expect(independent.id).not.toBe(source.id);
  });

  it("preserves undo/redo, exact word-slot identity and source mark links", () => {
    const snapshot = useStudio.getState();
    const letter = glyph();
    const mark: LetteringItem = {
      ...createLettering(240, 110), id: "mark-1", kind: "haraka",
      mark: "shadda", size: 32, attachedToGlyphId: letter.id, anchorMode: "manual",
    };
    try {
      useStudio.setState({ doc: emptyDoc([letter, mark]), past: [], future: [],
        selectedLetteringId: letter.id, letteringPreview: null });
      expect(useStudio.getState().saveGlyphVariant(letter.id, "الأصل").ok).toBe(true);
      const saved = useStudio.getState().doc.glyphLibrary?.[0]!;
      expect(saved.pathData).toBe(letter.pathData);
      const variant = { ...saved, id: "variant-2",
        pathData: "M0 0 C70 70 90 120 200 200 L0 200 Z" };
      expect(useStudio.getState().importGlyphVariants([variant]).ok).toBe(true);
      expect(useStudio.getState().applyGlyphVariant(variant.id, letter.id).ok).toBe(true);
      const changed = useStudio.getState().doc.lettering!;
      expect(changed.find((item) => item.id === letter.id)?.pathData).toBe(variant.pathData);
      expect(changed.find((item) => item.id === letter.id)?.fontGlyphId).toBeUndefined();
      expect(changed.find((item) => item.id === mark.id)?.attachedToGlyphId).toBe(letter.id);
      useStudio.getState().undo();
      expect(useStudio.getState().doc.lettering?.find((item) => item.id === letter.id)?.pathData)
        .toBe(letter.pathData);
      useStudio.getState().redo();
      expect(useStudio.getState().doc.lettering?.find((item) => item.id === letter.id)?.pathData)
        .toBe(variant.pathData);
      const beforeCount = useStudio.getState().doc.lettering!.length;
      expect(useStudio.getState().insertGlyphVariant(variant.id).ok).toBe(true);
      expect(useStudio.getState().doc.lettering).toHaveLength(beforeCount + 1);
    } finally {
      useStudio.setState({ doc: snapshot.doc, past: snapshot.past, future: snapshot.future,
        selectedLetteringId: snapshot.selectedLetteringId, letteringPreview: snapshot.letteringPreview });
    }
  });
});


describe("library variant identity", () => {
  it("preserves optical variants of an otherwise identical outline", () => {
    const a = makeGlyphLibraryEntry(glyph(), "الأصل")!;
    const b = makeGlyphLibraryEntry({...glyph(), weight: 2, color:"#123456"}, "سميك")!;
    const c = makeGlyphLibraryEntry({...glyph(), size: 300, scaleX: 1.4}, "ممدود")!;
    expect(combineGlyphLibrary([a],[b,c])).toEqual([a,b,c]);
  });
  it("retains distinct font, winding and joining presets", () => {
    const a = makeGlyphLibraryEntry(glyph(), "الأصل")!;
    const b = {...a, id:"b", sourceFont:"Gulzar"};
    const c = {...a, id:"c", fillRule:"evenodd" as const};
    const d = {...a, id:"d", joinAnchors:{entry:{x:5,y:20}}};
    const e = {...a, id:"e", contourRoles:{"0":"head" as const}};
    expect(combineGlyphLibrary([a],[b,c,d,e])).toEqual([a,b,c,d,e]);
  });
  it("deduplicates identical presets regardless of label, metadata and property order", () => {
    const a = makeGlyphLibraryEntry({...glyph(), contourRoles:{"0":"head","1":"counter"}}, "الأصل")!;
    const b = {...a,id:"b",name:"نسخة",createdAt:"2026-11-28",fillRule:"nonzero" as const,
      contourRoles:{"1":"counter" as const,"0":"head" as const}};
    expect(combineGlyphLibrary([a],[b])).toEqual([a]);
  });
});


describe("library replacement metadata", () => {
  it("clears stale join anchors, contour roles and node selection without modifying neighboring glyphs", () => {
    const previous=useStudio.getState();
    const letter: LetteringItem={...glyph(),joinAnchors:{entry:{x:10,y:20},exit:{x:210,y:20}},contourRoles:{"0":"head","1":"counter"}};
    const neighbor=glyph("neighbor","المدني",3);
    const replacement=makeGlyphLibraryEntry({...glyph(),pathData:"M0 0 L100 0 L100 80 Z"},"بديل")!;
    try {
      useStudio.setState({doc:{...emptyDoc([letter,neighbor]),glyphLibrary:[replacement]},past:[],future:[],
        selectedLetteringId:letter.id,selectedGlyphNodeId:5,selectedContourIndex:1,letteringPreview:null});
      expect(useStudio.getState().applyGlyphVariant(replacement.id,letter.id).ok).toBe(true);
      const state=useStudio.getState();
      expect(state.doc.lettering?.[0]?.pathData).toBe(replacement.pathData);
      expect(state.doc.lettering?.[0]?.joinAnchors).toEqual({});
      expect(state.doc.lettering?.[0]?.contourRoles).toEqual({});
      expect(state.doc.lettering?.[1]).toEqual(neighbor);
      expect(state.selectedGlyphNodeId).toBeNull();
      expect(state.selectedContourIndex).toBeNull();
      state.undo();
      expect(useStudio.getState().doc.lettering?.[0]).toEqual(letter);
    } finally {useStudio.setState(previous,true);}
  });
  it("copies only the replacement's anchors and roles while retaining position and appearance",()=>{
    const previous=useStudio.getState();
    const letter: LetteringItem={...glyph(),joinAnchors:{entry:{x:1,y:2},exit:{x:3,y:4}},contourRoles:{"0":"body","1":"counter"},rotation:15,weight:2};
    const replacement=makeGlyphLibraryEntry({...glyph(),joinAnchors:{entry:{x:20,y:30}},contourRoles:{"0":"tail"}},"بديل")!;
    try {
      useStudio.setState({doc:{...emptyDoc([letter]),glyphLibrary:[replacement]},past:[],future:[],letteringPreview:null});
      expect(useStudio.getState().applyGlyphVariant(replacement.id,letter.id).ok).toBe(true);
      const result=useStudio.getState().doc.lettering?.[0];
      expect(result?.joinAnchors).toEqual({entry:{x:20,y:30}});
      expect(result?.contourRoles).toEqual({"0":"tail"});
      expect(result?.joinAnchors?.entry).not.toBe(replacement.joinAnchors?.entry);
      expect(result).toMatchObject({id:letter.id,x:letter.x,y:letter.y,rotation:15,weight:2});
    } finally {useStudio.setState(previous,true);}
  });
});
