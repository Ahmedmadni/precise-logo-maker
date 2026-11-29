import {describe,it,expect} from "vitest";
import type {LetteringItem} from "./model";
import {mapRecomposedGlyphs} from "./recompositionMapping";

const g=(id:string,slot:number,code:number):LetteringItem=>({id,kind:"outline",x:slot*50,y:0,size:100,rotation:0,color:"#000",font:"Amiri",sourceText:"محمد",unitsPerEm:1000,glyphIndex:slot,fontGlyphId:code,pathData:"M0 0 L10 0 L10 10 Z"});

describe("shared recomposition mapping",()=>{
  it("preserves unique unchanged font glyphs when a new segment is inserted",()=>{
    const a=g("a",0,10),b=g("b",1,20),c=g("c",2,30);
    const na=g("na",0,10),nb=g("nb",1,20),extra=g("extra",2,99),nc=g("nc",3,30);
    const result=mapRecomposedGlyphs([c,a,b],[extra,nc,na,nb]);
    expect(result.get("b")).toBe(nb);
    expect(result.get("c")).toBe(nc);
    expect(result.get("a")).toBe(na);
  });
  it("does not assume identity from repeated font glyphs or other fonts",()=>{
    const a=g("a",0,10),b=g("b",1,10);
    const na=g("na",0,10),nb=g("nb",1,10);
    expect(mapRecomposedGlyphs([a,b],[nb,na]).get("a")).toBe(na);
    const other={...g("other",1,10),font:"Gulzar" as const};
    expect(mapRecomposedGlyphs([a],[na,other]).get("a")).toBe(na);
  });
  it("prioritizes surviving IDs and uses unclaimed slots for unmatched shapes",()=>{
    const a=g("a",0,10),b=g("b",1,20);
    const replacement=g("replacement",0,40),survivor={...a,glyphIndex:1};
    const result=mapRecomposedGlyphs([a,b],[replacement,survivor]);
    expect(result.get("a")).toBe(survivor);
    expect(result.get("b")).toBe(replacement);
    expect(mapRecomposedGlyphs([a,b],[]).size).toBe(0);
  });
});


describe("locally bounded recomposition fallback",()=>{
  it("maps changed glyphs between reliable neighboring glyphs instead of distant free slots",()=>{
    const a=g("a",0,10),b=g("b",1,20),c=g("c",2,30);
    const distant=g("distant",0,90),na=g("na",1,10),nb=g("nb",2,99),nc=g("nc",3,30);
    const result=mapRecomposedGlyphs([a,b,c],[distant,na,nb,nc]);
    expect(result.get("b")).toBe(nb);
  });
  it("keeps collapsed interior segments near their known neighbors",()=>{
    const a=g("a",0,10),b=g("b",1,20),c=g("c",2,30);
    const na=g("na",0,10),nc=g("nc",1,30),extra=g("extra",2,99);
    const result=mapRecomposedGlyphs([a,b,c],[na,nc,extra]);
    expect(result.get("b")).toBe(nc);
    expect(result.get("a")).toBe(na);
    expect(result.get("c")).toBe(nc);
  });
  it("falls back safely when reliable glyph identities are reversed",()=>{
    const a=g("a",0,10),b=g("b",1,20),c=g("c",2,30);
    const nc=g("nc",0,30),nb=g("nb",1,99),na=g("na",2,10);
    expect(mapRecomposedGlyphs([a,b,c],[nc,nb,na]).get("b")).toBe(nb);
  });
});
