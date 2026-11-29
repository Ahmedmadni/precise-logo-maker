import {describe,it,expect} from "vitest";
import type {LetteringItem} from "./model";
import {decorationBounds} from "./decorationPlacement";
import {glyphLassoHits,groupMoveIds,translateGlyphSelection,glyphGroupPivot,transformGlyphSelection,arrangeGlyphSelection,spaceGlyphSelection,glyphOverlapCandidates} from "./groupSelection";
const glyph=(id:string,x:number):LetteringItem=>({id,kind:"outline",x,y:0,size:100,rotation:0,color:"#000",unitsPerEm:100,pathData:"M 0 0 L 10 0 L 10 10 L 0 10 Z"});
const a=glyph("a",0),b=glyph("b",40);
const mark:LetteringItem={id:"mark",kind:"haraka",x:5,y:-20,size:12,rotation:0,color:"#000",mark:"fatha",attachedToGlyphId:"a",anchorMode:"manual"};
const bridge:LetteringItem={id:"bridge",kind:"bridge",x:0,y:0,size:100,rotation:0,color:"#000",ribbon:{sourceGlyphId:"a",targetGlyphId:"b",sourceSide:"exit",targetSide:"entry",startWidth:5,endWidth:5,tension:.3,curvature:0}};
describe("glyph group selection",()=>{
  it("selects visible outlined glyphs by transformed bounds center",()=>{
    expect(glyphLassoHits([a,b,mark,{...a,id:"hidden",hidden:true}],[{x:-1,y:-11},{x:15,y:-11},{x:15,y:1},{x:-1,y:1}])).toEqual(["a"]);
  });
  it("moves attached marks exactly once while preserving attachment and geometry",()=>{
    const moved=translateGlyphSelection([a,b,mark],["a"],7,9)!;
    expect(moved[0]).toMatchObject({x:7,y:9,pathData:a.pathData});
    expect(moved[2]).toMatchObject({x:12,y:-11,attachedToGlyphId:"a",anchorMode:"manual"});
    expect(moved[1]).toBe(b);
    expect(a.x).toBe(0);
  });
  it("rejects a selection spanning only one end of a live bridge",()=>{
    expect(groupMoveIds([a,b,bridge],["a"])).toEqual({ok:false,reason:"bridge"});
    expect(translateGlyphSelection([a,b,bridge],["a"],5,0)).toBeNull();
    const moved=translateGlyphSelection([a,b,bridge],["a","b"],5,0)!;
    expect(moved[0]?.x).toBe(5);
    expect(moved[1]?.x).toBe(45);
    expect(moved[2]).toBe(bridge);
  });
  it("rejects hidden, missing or non-outline selections",()=>{
    expect(groupMoveIds([a,mark],["mark"])).toEqual({ok:false,reason:"selection"});
    expect(groupMoveIds([{...a,hidden:true}],["a"])).toEqual({ok:false,reason:"selection"});
    expect(translateGlyphSelection([a],["missing"],1,1)).toBeNull();
  });
});


describe("group similarity transforms",()=>{
  it("uses the common outline center and scales attached marks once",()=>{
    const pivot=glyphGroupPivot([a,b,mark],["a","b"]);
    expect(pivot).toEqual({x:25,y:-5});
    const next=transformGlyphSelection([a,b,mark],["a","b"],{scale:2,degrees:0})!;
    expect(next[0]).toMatchObject({x:-25,y:5,size:200});
    expect(next[1]).toMatchObject({x:55,y:5,size:200});
    expect(next[2]).toMatchObject({x:-15,y:-35,size:24,attachedToGlyphId:"a",anchorMode:"manual"});
    expect(a.x).toBe(0);
  });
  it("rotates all anchors about the same pivot",()=>{
    const next=transformGlyphSelection([a,b],["a","b"],{scale:1,degrees:90})!;
    expect(next[0]?.x).toBeCloseTo(20);
    expect(next[0]?.y).toBeCloseTo(-30);
    expect(next[1]?.x).toBeCloseTo(20);
    expect(next[1]?.y).toBeCloseTo(10);
    expect(next[0]?.rotation).toBe(90);
  });
  it("scales both widths and rotates the ribbon nib",()=>{
    const next=transformGlyphSelection([a,b,bridge],["a","b"],{scale:2,degrees:30})!;
    expect(next[2]?.ribbon).toMatchObject({startWidth:10,endWidth:10,nibAngle:65,sourceGlyphId:"a",targetGlyphId:"b"});
    expect(transformGlyphSelection([a,b,bridge],["a"],{scale:2,degrees:30})).toBeNull();
  });
  it("rejects unsupported sizes and ribbon widths",()=>{
    expect(transformGlyphSelection([{...a,size:900}],["a"],{scale:2,degrees:0})).toBeNull();
    const thick={...bridge,ribbon:{...bridge.ribbon!,startWidth:100}};
    expect(transformGlyphSelection([a,b,thick],["a","b"],{scale:2,degrees:0})).toBeNull();
  });
});


describe("group outline alignment and distribution",()=>{
  it("aligns real outline edges and translates attached marks by the same amount",()=>{
    const raised={...b,y:20};
    const result=arrangeGlyphSelection([a,raised,mark],["a","b"],"y","max");
    expect(result.ok).toBe(true);
    if(result.ok){
      expect(result.items[0]?.y).toBeCloseTo(20);
      expect(result.items[1]).toBe(raised);
      expect(result.items[2]?.y).toBeCloseTo(0);
    }
  });
  it("distributes unequal-width glyphs by gaps rather than centers",()=>{
    const middle={...glyph("middle",15),size:200};
    const right=glyph("right",80);
    const result=arrangeGlyphSelection([a,middle,right],["a","middle","right"],"x","distribute");
    expect(result.ok).toBe(true);
    if(result.ok){
      expect(result.gap).toBeCloseTo(25);
      expect(result.items[0]).toBe(a);
      expect(result.items[1]?.x).toBeCloseTo(35);
      expect(result.items[2]).toBe(right);
    }
  });
  it("refuses insufficient space rather than forcing overlapping gaps",()=>{
    expect(arrangeGlyphSelection([a,glyph("c",3),glyph("d",6)],["a","c","d"],"x","distribute")).toEqual({ok:false,reason:"overlap"});
  });
  it("protects live joins when alignment would change their relative endpoints",()=>{
    expect(arrangeGlyphSelection([a,b,bridge],["a","b"],"x","min")).toEqual({ok:false,reason:"bridge"});
    const result=arrangeGlyphSelection([a,b,bridge],["a","b"],"y","min");
    expect(result.ok&&result.changed).toBe(false);
  });
});


describe("intentional stacking and overlap diagnostics",()=>{
  it("distinguishes overlapping bounds from touching bounds",()=>{
    expect(glyphOverlapCandidates([a,glyph("c",8)],["a","c"])[0]).toMatchObject({a:"a",b:"c",width:2,height:10,ratio:.2});
    expect(glyphOverlapCandidates([a,glyph("c",10)],["a","c"])).toHaveLength(0);
  });
  it("preserves group midpoint and attached mark offset with negative spacing",()=>{
    const result=spaceGlyphSelection([a,b,mark],["a","b"],"x",-2);
    expect(result.ok).toBe(true);
    if(result.ok){
      expect(result.items[0]?.x).toBeCloseTo(16);
      expect(result.items[1]?.x).toBeCloseTo(24);
      expect(result.items[2]?.x).toBeCloseTo(21);
      expect(glyphOverlapCandidates(result.items,["a","b"])).toHaveLength(1);
      expect(glyphGroupPivot(result.items,["a","b"])).toEqual(glyphGroupPivot([a,b],["a","b"]));
    }
  });
  it("rejects excessive overlap and live-join distortion",()=>{
    expect(spaceGlyphSelection([a,b],["a","b"],"x",-10)).toEqual({ok:false,reason:"overlap"});
    expect(spaceGlyphSelection([a,b,bridge],["a","b"],"x",5)).toEqual({ok:false,reason:"bridge"});
  });
  it("allows positive spacing and keeps unrelated glyphs unchanged",()=>{
    const c=glyph("c",100);
    const result=spaceGlyphSelection([a,b,c],["a","b"],"x",5);
    expect(result.ok).toBe(true);
    if(result.ok){
      expect(result.items[1]!.x-result.items[0]!.x).toBeCloseTo(15);
      expect(result.items[2]).toBe(c);
    }
  });
});


describe("stroke-aware group layout",()=>{
  it("preserves a positive gap between thick glyphs and moves attached marks once",()=>{
    const left={...a,weight:4},right={...b,weight:2};
    const result=spaceGlyphSelection([left,right,mark],["a","b"],"x",5);
    if(!result.ok)throw Error(result.reason);
    expect(result.items[1]!.x-result.items[0]!.x).toBeCloseTo(21);
    expect(result.items[2]!.x-result.items[0]!.x).toBeCloseTo(5);
    expect(glyphOverlapCandidates(result.items,["a","b"])).toHaveLength(0);
  });
  it("aligns the padded edges of glyphs with different weights",()=>{
    const result=arrangeGlyphSelection([{...a,weight:4},{...b,weight:2}],["a","b"],"x","min");
    if(!result.ok)throw Error(result.reason);
    expect(result.items[0]!.x-4).toBeCloseTo(result.items[1]!.x-2);
  });
  it("flags possible stroke overlap even when unpadded outline bounds are separate",()=>{
    const items=[{...a,weight:2},{...glyph("c",11),weight:2}];
    expect(glyphOverlapCandidates(items,["a","c"])[0]).toMatchObject({a:"a",b:"c",width:3,height:14});
  });
});


describe("visible mark clearance in group spacing",()=>{
  const extended={...mark,x:25};
  const gapFromMark=(items:LetteringItem[],left:string,right:string)=>{
    const g=decorationBounds(items.find(i=>i.id===left)!,items)!;
    const m=decorationBounds(items.find(i=>i.id===extended.id)!,items)!;
    const n=decorationBounds(items.find(i=>i.id===right)!,items)!;
    return n.minX-Math.max(g.maxX,m.maxX);
  };
  it("reserves a positive gap including the attached mark and preserves its offset",()=>{
    const result=spaceGlyphSelection([a,b,extended],["a","b"],"x",5);
    if(!result.ok)throw Error(result.reason);
    expect(gapFromMark(result.items,"a","b")).toBeCloseTo(5,8);
    expect(result.items[2]!.x-result.items[0]!.x).toBeCloseTo(25,8);
    expect(result.items[2]!.anchorMode).toBe("manual");
    const again=spaceGlyphSelection(result.items,["a","b"],"x",5);
    if(!again.ok)throw Error(again.reason);
    expect(again.changed).toBe(false);
  });
  it("distributes by decorated edges without changing the reading order",()=>{
    const c=glyph("c",100);
    const result=arrangeGlyphSelection([a,b,c,extended],["a","b","c"],"x","distribute");
    if(!result.ok)throw Error(result.reason);
    expect(gapFromMark(result.items,"a","b")).toBeCloseTo(result.gap!,8);
    expect(result.items[2]!.x-result.items[1]!.x-10).toBeCloseTo(result.gap!,8);
    expect(result.items[0]).toBe(a);
    expect(result.items[2]).toBe(c);
  });
  it("ignores hidden marks and preserves intentional negative spacing",()=>{
    const hidden=spaceGlyphSelection([a,b,{...extended,hidden:true}],["a","b"],"x",5);
    if(!hidden.ok)throw Error(hidden.reason);
    expect(hidden.items[1]!.x-hidden.items[0]!.x).toBeCloseTo(15,8);
    const stacked=spaceGlyphSelection([a,b,extended],["a","b"],"x",-2);
    if(!stacked.ok)throw Error(stacked.reason);
    expect(stacked.items[1]!.x-stacked.items[0]!.x).toBeCloseTo(8,8);
  });
});
