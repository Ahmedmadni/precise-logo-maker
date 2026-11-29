import {describe,it,expect} from "vitest";
import type {LetteringItem} from "./model";
import {alternatePreviewViewBox} from "./alternatePreview";

const a:LetteringItem={id:"a",kind:"outline",x:0,y:0,size:100,rotation:0,color:"#000",unitsPerEm:100,pathData:"M0 0 L10 0 L10 10 Z"};
const b:LetteringItem={...a,id:"b",x:100};
describe("alternate comparison view box",()=>{
  it("includes both alternatives in a shared world-coordinate frame",()=>{
    expect(alternatePreviewViewBox([a],[b])).toBe("-18 -35 146 60");
    expect(alternatePreviewViewBox([b],[a])).toBe(alternatePreviewViewBox([a],[b]));
  });
  it("centers a small preview and ignores hidden outlines",()=>{
    expect(alternatePreviewViewBox([a,{...b,hidden:true}])).toBe("-25 -35 60 60");
  });
  it("provides a stable frame when no visible geometry is available",()=>{
    expect(alternatePreviewViewBox([],[{...a,hidden:true}])).toBe("0 0 400 200");
  });
});
