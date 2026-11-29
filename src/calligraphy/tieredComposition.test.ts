import {describe,it,expect} from "vitest";
import {composeGlyphTiers,tierSelectionFits,type TierOptions} from "./tieredComposition";
import type {LetteringItem} from "./model";
import {decorationBounds} from "./decorationPlacement";
const glyph=(id:string,x:number,y=0,groupId?:string):LetteringItem=>({id,kind:"outline",x,y,size:100,unitsPerEm:100,rotation:0,color:"#000",pathData:"M 0 0 L 10 0 L 10 10 L 0 10 Z",groupId});
const options:TierOptions={rows:2,style:"balanced",horizontalGap:4,verticalGap:5,stagger:10};
describe("tiered composition",()=>{
  it("keeps whole words rigid and attached marks at their original offsets",()=>{
    const a=glyph("a",100,50,"word"),b=glyph("b",88,50,"word"),c=glyph("c",40,50);
    const mark:LetteringItem={id:"m",kind:"haraka",x:102,y:30,rotation:0,size:12,color:"#000",mark:"fatha",attachedToGlyphId:"a",anchorMode:"manual"};
    const r=composeGlyphTiers([a,b,c,mark],["a","b","c"],options);
    if(!r.ok)throw Error(r.reason);
    expect(r.blocks).toBe(2);
    expect(r.items[0]!.x-r.items[1]!.x).toBeCloseTo(12);
    expect(r.items[0]!.y-r.items[1]!.y).toBeCloseTo(0);
    expect(r.items[3]!.x-r.items[0]!.x).toBeCloseTo(2);
    expect(r.items[3]!.y-r.items[0]!.y).toBeCloseTo(-20);
    expect(r.items[2]!.y-r.items[0]!.y).toBeCloseTo(15);
    expect(a.x).toBe(100);
  });
  it("rejects an incomplete word selection",()=>{
    expect(composeGlyphTiers([glyph("a",100,50,"w"),glyph("b",85,50,"w"),glyph("c",40)],["a","c"],options)).toEqual({ok:false,reason:"partial-word"});
  });
  it("shifts the second row in a cascade while retaining vertical spacing",()=>{
    const a=glyph("a",100),b=glyph("b",40);
    const r=composeGlyphTiers([a,b],["a","b"],{...options,style:"cascade"});
    if(!r.ok)throw Error(r.reason);
    expect(r.items[1]!.x-r.items[0]!.x).toBeCloseTo(10);
    expect(r.items[1]!.y-r.items[0]!.y).toBeCloseTo(15);
  });
  it("rejects an unsafe negative row gap and insufficient blocks",()=>{
    const items=[glyph("a",100),glyph("b",40)];
    expect(composeGlyphTiers(items,["a","b"],{...options,verticalGap:-10})).toEqual({ok:false,reason:"overlap"});
    expect(composeGlyphTiers(items,["a","b"],{...options,rows:3})).toEqual({ok:false,reason:"selection"});
  });
});

describe("tier layout reading order and safe application",()=>{
  it("reads existing rows from top to bottom before sorting each row RTL",()=>{
    const items=[glyph("a",120,30),glyph("b",80,30),glyph("c",120,75),glyph("d",80,75)];
    const ids=items.map(i=>i.id);
    const r=composeGlyphTiers(items,ids,options);
    if(!r.ok)throw Error(r.reason);
    expect(r.items[0]!.y).toBeCloseTo(r.items[1]!.y);
    expect(r.items[2]!.y).toBeCloseTo(r.items[3]!.y);
    expect(r.items[0]!.x).toBeGreaterThan(r.items[1]!.x);
    expect(r.items[0]!.y).toBeLessThan(r.items[2]!.y);
    const again=composeGlyphTiers(r.items,ids,options);
    if(!again.ok)throw Error(again.reason);
    expect(again.changed).toBe(false);
  });
  it("rejects visible attached marks outside the artboard",()=>{
    const a=glyph("a",100,100);
    const m:LetteringItem={id:"m",kind:"haraka",x:100,y:-10,rotation:0,size:20,color:"#000",mark:"fatha",attachedToGlyphId:"a"};
    expect(tierSelectionFits([a],["a"],{width:200,height:200})).toBe(true);
    expect(tierSelectionFits([a,m],["a"],{width:200,height:200})).toBe(false);
    expect(tierSelectionFits([a,{...m,hidden:true}],["a"],{width:200,height:200})).toBe(true);
  });
  it("rejects empty selections and malformed artboard dimensions",()=>{
    const a=glyph("a",100,100);
    expect(tierSelectionFits([a],[],{width:200,height:200})).toBe(false);
    expect(tierSelectionFits([a],["a"],{width:NaN,height:200})).toBe(false);
  });
});


describe("stroke-aware tier spacing",()=>{
  it("preserves horizontal and vertical clearance between thick outlines",()=>{
    const items=[{...glyph("a",120,50),weight:6},{...glyph("b",80,50),weight:4},{...glyph("c",40,50),weight:5}];
    const r=composeGlyphTiers(items,items.map(i=>i.id),options);
    if(!r.ok)throw Error(r.reason);
    const a=decorationBounds(r.items[0]!,r.items)!;
    const b=decorationBounds(r.items[1]!,r.items)!;
    const c=decorationBounds(r.items[2]!,r.items)!;
    expect(a.minX-b.maxX).toBeCloseTo(options.horizontalGap,8);
    expect(c.minY-Math.max(a.maxY,b.maxY)).toBeCloseTo(options.verticalGap,8);
    expect(r.items.map(i=>i.weight)).toEqual([6,4,5]);
  });
  it("is stable when reapplied to a balanced composition with unequal stroke thickness",()=>{
    const items=[{...glyph("a",120,50),weight:6},{...glyph("b",80,50),weight:4},{...glyph("c",40,50),weight:5}];
    const ids=items.map(i=>i.id);
    const r=composeGlyphTiers(items,ids,options);
    if(!r.ok)throw Error(r.reason);
    const again=composeGlyphTiers(r.items,ids,options);
    if(!again.ok)throw Error(again.reason);
    expect(again.changed).toBe(false);
  });
});


describe("asymmetric cascade centering",()=>{
  const center=(items:LetteringItem[])=>{
    const boxes=items.map(i=>decorationBounds(i,items)!);
    return (Math.min(...boxes.map(b=>b.minX))+Math.max(...boxes.map(b=>b.maxX)))/2;
  };
  it("keeps the original horizontal envelope center despite unequal row widths",()=>{
    const items=[glyph("a",120,50),glyph("b",80,50),glyph("c",40,50)];
    const ids=items.map(i=>i.id);
    const r=composeGlyphTiers(items,ids,{...options,style:"cascade"});
    if(!r.ok)throw Error(r.reason);
    expect(center(r.items)).toBeCloseTo(center(items),8);
    const firstRowCenter=(r.items[0]!.x+10+r.items[1]!.x)/2;
    const secondRowCenter=r.items[2]!.x+5;
    expect(secondRowCenter-firstRowCenter).toBeCloseTo(options.stagger,8);
    expect(r.items[0]!.x-r.items[1]!.x).toBeCloseTo(14,8);
  });
  it("does not drift when reapplied with positive or negative stagger",()=>{
    const items=[glyph("a",120,50),glyph("b",80,50),glyph("c",40,50)];
    const ids=items.map(i=>i.id);
    for(const stagger of [10,-10]){
      const opt:TierOptions={...options,style:"cascade",stagger};
      const r=composeGlyphTiers(items,ids,opt);
      if(!r.ok)throw Error(r.reason);
      const again=composeGlyphTiers(r.items,ids,opt);
      if(!again.ok)throw Error(again.reason);
      expect(center(r.items)).toBeCloseTo(center(items),8);
      expect(again.changed).toBe(false);
    }
  });
});


describe("attached mark clearance between tiers",()=>{
  const a=glyph("a",120,50),b=glyph("b",60,50);
  const upper:LetteringItem={id:"upper",kind:"haraka",x:62,y:22,size:20,rotation:0,color:"#000",mark:"fatha",attachedToGlyphId:"b",anchorMode:"manual"};
  const lower:LetteringItem={id:"lower",kind:"haraka",x:122,y:78,size:20,rotation:0,color:"#000",mark:"kasra",attachedToGlyphId:"a",anchorMode:"manual"};
  it("reserves vertical clearance for protruding marks without changing manual offsets",()=>{
    const items=[a,b,upper,lower];
    const result=composeGlyphTiers(items,["a","b"],options);
    if(!result.ok)throw Error(result.reason);
    const [ga,gb,ma,mb]=result.items;
    const boxes=result.items.map(i=>decorationBounds(i,result.items)!);
    expect(Math.min(boxes[1]!.minY,boxes[2]!.minY)-Math.max(boxes[0]!.maxY,boxes[3]!.maxY)).toBeCloseTo(options.verticalGap,8);
    expect(ma!.y-gb!.y).toBeCloseTo(upper.y-b.y,8);
    expect(mb!.y-ga!.y).toBeCloseTo(lower.y-a.y,8);
    expect(ma!.anchorMode).toBe("manual");
    expect(mb!.anchorMode).toBe("manual");
    const again=composeGlyphTiers(result.items,["a","b"],options);
    if(!again.ok)throw Error(again.reason);
    expect(again.changed).toBe(false);
  });
  it("does not reserve space for hidden marks",()=>{
    const result=composeGlyphTiers([a,b,{...upper,hidden:true},{...lower,hidden:true}],["a","b"],options);
    if(!result.ok)throw Error(result.reason);
    expect(result.items[1]!.y-result.items[0]!.y).toBeCloseTo(15,8);
  });
});


describe("horizontal clearance of attached marks",()=>{
  const items=[glyph("a",120,50),glyph("b",80,50),glyph("c",40,50)];
  const mark:LetteringItem={id:"m",kind:"haraka",x:100,y:45,size:20,rotation:0,color:"#000",mark:"fatha",attachedToGlyphId:"a",anchorMode:"manual"};
  const ids=items.map(i=>i.id);
  it("reserves side clearance and retains the original manual mark offset",()=>{
    const result=composeGlyphTiers([...items,mark],ids,options);
    if(!result.ok)throw Error(result.reason);
    const [a,b,,m]=result.items;
    const ab=decorationBounds(a!,result.items)!,bb=decorationBounds(b!,result.items)!,mb=decorationBounds(m!,result.items)!;
    expect(Math.min(ab.minX,mb.minX)-bb.maxX).toBeCloseTo(options.horizontalGap,8);
    expect(m!.x-a!.x).toBeCloseTo(mark.x-items[0]!.x,8);
    expect(m!.y-a!.y).toBeCloseTo(mark.y-items[0]!.y,8);
    expect(m!.anchorMode).toBe("manual");
    const again=composeGlyphTiers(result.items,ids,options);
    if(!again.ok)throw Error(again.reason);
    expect(again.changed).toBe(false);
  });
  it("ignores hidden marks when reserving horizontal gaps",()=>{
    const result=composeGlyphTiers([...items,{...mark,hidden:true}],ids,options);
    if(!result.ok)throw Error(result.reason);
    expect(result.items[0]!.x-result.items[1]!.x).toBeCloseTo(14,8);
  });
});
