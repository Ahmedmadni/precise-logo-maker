import {describe,it,expect} from "vitest";
import {useStudio,type DocumentState} from "./studioStore";
import {createLettering,type LetteringItem} from "../calligraphy/model";
import {placeAttachedHaraka,relayoutHarakat} from "../calligraphy/harakaAnchoring";
import {applyLetteringPatch} from "../calligraphy/letteringPatch";
import {morphGlyphPixels} from "../calligraphy/morph";
import {glyphMorphPatch} from "../calligraphy/morphJoinAnchors";
import {createRibbonLink,buildRibbonPath} from "../calligraphy/ribbonJoin";
import {buildSvgDocument} from "../objects/export";
import {parseProject,serializeProject} from "../objects/project";

const glyph=(id:string,x:number):LetteringItem=>({...createLettering(x,200),id,kind:"outline",size:200,unitsPerEm:1000,
  pathData:"M0 0 L100 0 L100 100 L0 100 Z",joinAnchors:{entry:{x:100,y:50},exit:{x:0,y:50}}});
describe("compound calligraphy preview and history fidelity",()=>{
  it("keeps a reshaped word, attached marks and bridge consistent through preview, commit, undo, redo and project reload",()=>{
    const previous=useStudio.getState();
    try{
      const a=glyph("a",100),b=glyph("b",400),bridge=createRibbonLink(a,b,"entry","exit")!;
      const marks=[placeAttachedHaraka("fatha",a),placeAttachedHaraka("shadda",a)];
      const manual={...placeAttachedHaraka("kasra",a),anchorMode:"manual" as const,x:99,y:260};
      const items=relayoutHarakat([], [a,b,bridge,...marks,manual]);
      const doc:DocumentState={artboard:{width:800,height:600,unit:"px",background:"#ffffff"},grids:[],objects:[],lettering:items};
      useStudio.getState().restoreAutosave(doc,"Regression");
      const path=morphGlyphPixels(a,"up",10)!;
      const patch=glyphMorphPatch(a,path)!;
      const preview=applyLetteringPatch(items,a.id,patch);
      expect(preview.find(i=>i.id===marks[0]!.id)!.y).toBeLessThan(items.find(i=>i.id===marks[0]!.id)!.y);
      expect(preview.find(i=>i.id===manual.id)).toEqual(manual);
      useStudio.getState().setLetteringPreview(a.id,patch);
      expect(useStudio.getState().doc).toBe(doc);
      expect(useStudio.getState().past).toHaveLength(0);
      useStudio.getState().commitLetteringPreview();
      const committed=useStudio.getState().doc;
      expect(committed.lettering).toEqual(preview);
      expect(useStudio.getState().past).toHaveLength(1);
      const svg=buildSvgDocument(committed,{background:false});
      expect(svg).toContain(buildRibbonPath(bridge,preview)!);
      useStudio.getState().undo();
      expect(useStudio.getState().doc).toBe(doc);
      useStudio.getState().redo();
      expect(useStudio.getState().doc).toBe(committed);
      const restored=parseProject(serializeProject(committed))!;
      expect(restored.lettering?.find(i=>i.id===a.id)?.joinAnchors).toEqual(patch.joinAnchors);
      expect(buildRibbonPath(bridge,restored.lettering!)).toBe(buildRibbonPath(bridge,preview));
      expect(buildSvgDocument(restored,{background:false})).toBe(svg);
    }finally{useStudio.setState(previous,true);}
  });
  it("does not mutate original artwork or add work for a neutral preview",()=>{
    const a=glyph("a",100),items=[a];
    expect(applyLetteringPatch(items,a.id,{x:a.x})).toBe(items);
    expect(applyLetteringPatch(items,"missing",{x:1})).toBe(items);
  });
  it("recalculates attached marks in a larger composition without modifying original outlines",()=>{
    const glyphs=Array.from({length:80},(_,i)=>glyph("g"+i,i*120));
    const items=relayoutHarakat([],glyphs.flatMap(g=>[g,placeAttachedHaraka("fatha",g)]));
    const a=glyphs[40]!,result=applyLetteringPatch(items,a.id,{size:300});
    expect(result).toHaveLength(160);
    expect(result.find(i=>i.id===a.id)?.size).toBe(300);
    expect(items.find(i=>i.id===a.id)?.size).toBe(200);
    expect(result.find(i=>i.id===glyphs[0]!.id)).toBe(glyphs[0]);
    expect(result.filter(i=>i.kind==="haraka").every(i=>Number.isFinite(i.x)&&Number.isFinite(i.y))).toBe(true);
  });
});
