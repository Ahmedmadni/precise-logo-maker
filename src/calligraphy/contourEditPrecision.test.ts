import {describe,expect,it} from "vitest";
import {moveOutlineContour,transformOutlineContour,positionJoinAnchor} from "./contourComposer";
import {outlineNodes,glyphPointToWorld} from "./pathEditor";
import type {LetteringItem} from "./model";
const path="M0.1234567 0.8765432 L10.2345678 0 L10 10 Z M20.00001 20 L20.00002 20 L20 21 Z";
describe("contour edit precision",()=>{
  it("preserves unrelated contours when translating a selected contour",()=>{
    const before=outlineNodes(path);
    const after=outlineNodes(moveOutlineContour(path,0,1.2345678,2.3456789)!);
    expect(after.slice(3)).toEqual(before.slice(3));
    expect(after[0]!.x).toBeCloseTo(before[0]!.x+1.2345678,12);
  });
  it("preserves unrelated contours when transforming a selected contour",()=>{
    const before=outlineNodes(path);
    const after=outlineNodes(transformOutlineContour(path,0,1.25,.75,37)!);
    expect(after.slice(3)).toEqual(before.slice(3));
    expect(after[0]).not.toEqual(before[0]);
  });
  it("rejects contour translations beyond the editable coordinate range",()=>{
    expect(moveOutlineContour("M99999 0 L99999 1 L99998 1 Z",0,2,0)).toBeNull();
  });
  it("preserves precise manually positioned join anchors through transformed glyphs",()=>{
    const g:LetteringItem={id:"g",kind:"outline",x:100,y:200,size:150,unitsPerEm:1000,rotation:37,scaleX:1.3,scaleY:.7,color:"#000",pathData:path};
    const local={x:7.123456789,y:8.987654321};
    const p=glyphPointToWorld(g,local.x,local.y);
    const anchor=positionJoinAnchor(g,p.x,p.y)!;
    expect(anchor.x).toBeCloseTo(local.x,10);
    expect(anchor.y).toBeCloseTo(local.y,10);
  });
});
