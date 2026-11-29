import {describe,it,expect} from "vitest";
import {normalizeLibrarySearch,searchGlyphLibrary,type GlyphLibraryEntry} from "./glyphLibrary";
import type {LetteringItem} from "./model";

const a:GlyphLibraryEntry={id:"a",name:"إِطَــالَة",pathData:"M0 0 L10 0 L10 10 Z",unitsPerEm:1000,savedSize:100,createdAt:"2026-11-29",sourceText:"أحمد",sourceFont:"Amiri",glyphIndex:1};
const b:GlyphLibraryEntry={...a,id:"b",name:"مدّ",sourceText:"محمد",glyphIndex:0};
const selected:LetteringItem={id:"selected",kind:"outline",x:0,y:0,size:100,rotation:0,color:"#000",pathData:a.pathData,unitsPerEm:1000,groupId:"word",sourceText:"أحمد",font:"Amiri",glyphIndex:1};

describe("Arabic glyph library search",()=>{
  it("finds Arabic spelling variants, diacritics and tatweel",()=>{
    expect(normalizeLibrarySearch("  إِطَــالَة  ")).toBe("اطالة");
    expect(searchGlyphLibrary([a,b],"احمد اطالة",undefined)).toEqual([a]);
  });
  it("matches unordered terms across name, word and font",()=>{
    expect(searchGlyphLibrary([a,b],"AMIRI محمد",undefined)).toEqual([b]);
    expect(searchGlyphLibrary([a,b],"   ",undefined)).toEqual([a,b]);
  });
  it("filters compatible slots without weakening exact replacement eligibility",()=>{
    expect(searchGlyphLibrary([a,b],"",selected,true)).toEqual([a]);
    expect(searchGlyphLibrary([a,b],"",undefined,true)).toEqual([]);
    expect(searchGlyphLibrary([a,b],"احمد",{...selected,sourceText:"احمد"},true)).toEqual([]);
  });
});
