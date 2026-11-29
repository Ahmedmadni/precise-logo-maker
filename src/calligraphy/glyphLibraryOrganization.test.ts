import { describe, expect, it } from "vitest";
import { organizeGlyphLibrary, type GlyphLibraryEntry } from "./glyphLibrary";

const a: GlyphLibraryEntry = {id:"a",name:"مقطع 10",pathData:"M0 0 L10 0 L10 10 Z",unitsPerEm:1000,savedSize:100,createdAt:"2026-11-27T00:00:00Z",sourceFont:"Amiri"};
const b: GlyphLibraryEntry = {...a,id:"b",name:"مقطع 2",createdAt:"2026-11-29T00:00:00Z",sourceFont:"Custom Thuluth"};
const c: GlyphLibraryEntry = {id:"c",name:"مقطع 3",pathData:a.pathData,unitsPerEm:1000,savedSize:100,createdAt:"invalid"};
describe("glyph library organization",()=>{
  it("filters exact source fonts and independent shapes",()=>{
    expect(organizeGlyphLibrary([a,b,c],{kind:"font",name:"Amiri"},"original")).toEqual([a]);
    expect(organizeGlyphLibrary([a,b,c],{kind:"independent"},"original")).toEqual([c]);
  });
  it("sorts Arabic names naturally without mutating the source list",()=>{
    const source=Object.freeze([a,b,c]);
    expect(organizeGlyphLibrary(source,{kind:"all"},"name")).toEqual([b,c,a]);
    expect(source).toEqual([a,b,c]);
  });
  it("sorts by date with invalid imported dates last",()=>{
    expect(organizeGlyphLibrary([c,a,b],{kind:"all"},"newest")).toEqual([b,a,c]);
    expect(organizeGlyphLibrary([c,a,b],{kind:"all"},"original")).toEqual([c,a,b]);
  });
});
