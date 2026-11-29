import { describe, expect, it } from "vitest";
import { useStudio, type DocumentState } from "../studioStore";
import type { GlyphLibraryEntry } from "../../calligraphy/glyphLibrary";
import { serializeProject, parseProject } from "../../objects/project";

const entry: GlyphLibraryEntry = { id:"saved",name:"مقطع",pathData:"M0 0 L10 0 L10 10 Z",unitsPerEm:1000,savedSize:100,createdAt:"2026-11-29T00:00:00Z",sourceFont:"Amiri" };
const doc: DocumentState = {artboard:{width:600,height:400,unit:"px",background:"#ffffff"},grids:[],objects:[],lettering:[],glyphLibrary:[entry]};
describe("rename saved calligraphy shapes",()=>{
  it("renames only the label, persists it and supports undo and redo",()=>{
    const previous=useStudio.getState();
    try {
      useStudio.setState({doc,past:[],future:[],letteringPreview:null});
      expect(useStudio.getState().renameGlyphVariant("saved","  مدّ جميل  ").ok).toBe(true);
      const state=useStudio.getState();
      expect(state.doc.glyphLibrary).toEqual([{...entry,name:"مدّ جميل"}]);
      expect(state.past).toHaveLength(1);
      expect(parseProject(serializeProject(state.doc))?.glyphLibrary?.[0]?.name).toBe("مدّ جميل");
      state.undo();
      expect(useStudio.getState().doc.glyphLibrary).toEqual([entry]);
      useStudio.getState().redo();
      expect(useStudio.getState().doc.glyphLibrary?.[0]?.name).toBe("مدّ جميل");
    } finally {useStudio.setState(previous,true);}
  });
  it("rejects invalid and missing names and avoids history for unchanged names",()=>{
    const previous=useStudio.getState();
    try {
      useStudio.setState({doc,past:[],future:[],letteringPreview:null});
      expect(useStudio.getState().renameGlyphVariant("saved","  ").ok).toBe(false);
      expect(useStudio.getState().renameGlyphVariant("saved","ا".repeat(81)).ok).toBe(false);
      expect(useStudio.getState().renameGlyphVariant("absent","شكل").ok).toBe(false);
      expect(useStudio.getState().renameGlyphVariant("saved"," مقطع ").ok).toBe(true);
      expect(useStudio.getState().doc).toBe(doc);
      expect(useStudio.getState().past).toHaveLength(0);
    } finally {useStudio.setState(previous,true);}
  });
});
