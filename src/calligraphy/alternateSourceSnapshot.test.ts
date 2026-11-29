import {describe,it,expect} from "vitest";
import {sameAlternateSource,type AlternateSourceSnapshot} from "./localGlyphAlternates";
import type {LetteringItem} from "./model";

const a:LetteringItem={id:"a",kind:"outline",groupId:"word",x:0,y:0,size:100,rotation:0,color:"#000",unitsPerEm:100,pathData:"M0 0 L10 0 L10 10 Z"};
const b:LetteringItem={...a,id:"b",x:20};
const source:AlternateSourceSnapshot={glyph:a,siblings:[a,b],customFontData:"fontA"};
describe("alternate preview source freshness",()=>{
  it("accepts a newly filtered array containing the same immutable source items",()=>{
    expect(sameAlternateSource(source,{...source,siblings:[a,b]})).toBe(true);
    expect(sameAlternateSource(null,source)).toBe(false);
  });
  it("rejects equal-length path edits, neighbor transforms and selection changes",()=>{
    const edited={...a,pathData:"M0 0 L15 0 L10 10 Z"};
    expect(edited.pathData.length).toBe(a.pathData!.length);
    expect(sameAlternateSource(source,{...source,glyph:edited,siblings:[edited,b]})).toBe(false);
    expect(sameAlternateSource(source,{...source,siblings:[a,{...b,rotation:15}]})).toBe(false);
    expect(sameAlternateSource(source,{...source,glyph:b})).toBe(false);
  });
  it("rejects replacement fonts of the same length, deleted or reordered items",()=>{
    expect(sameAlternateSource(source,{...source,customFontData:"fontB"})).toBe(false);
    expect(sameAlternateSource(source,{...source,siblings:[a]})).toBe(false);
    expect(sameAlternateSource(source,{...source,siblings:[b,a]})).toBe(false);
  });
});
