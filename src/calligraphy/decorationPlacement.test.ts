import {describe,it,expect} from "vitest";
import {decorationBounds,suggestDecorationPositions,arrangeDecorations} from "./decorationPlacement";
import type {LetteringItem} from "./model";
const glyph:LetteringItem={id:"g",kind:"outline",x:100,y:100,size:100,unitsPerEm:100,rotation:0,color:"#000",pathData:"M 0 0 L 40 0 L 40 40 L 0 40 Z"};
const mark:LetteringItem={id:"m",kind:"haraka",mark:"fatha",x:120,y:30,size:20,rotation:0,color:"#000",attachedToGlyphId:"g",anchorMode:"auto"};
const board={width:300,height:300};
describe("decoration space finder",()=>{
  it("keeps an above mark above its owner with the requested clearance",()=>{
    const result=suggestDecorationPositions([glyph,mark],"m",board,4);
    expect(result.ok).toBe(true);
    if(result.ok){
      expect(result.options.length).toBeGreaterThan(0);
      for(const p of result.options){
        const b=decorationBounds({...mark,x:p.x,y:p.y},[glyph,mark])!;
        expect(b.maxY).toBeLessThanOrEqual(56+1e-7);
        expect(b.minY).toBeGreaterThanOrEqual(0);
      }
    }
    expect(mark.y).toBe(30);
  });
  it("keeps below marks below their owner",()=>{
    const below={...mark,mark:"kasra" as const};
    const result=suggestDecorationPositions([glyph,below],"m",board,4);
    expect(result.ok).toBe(true);
    if(result.ok)for(const p of result.options)expect(decorationBounds({...below,x:p.x,y:p.y},[glyph,below])!.minY).toBeGreaterThanOrEqual(104-1e-7);
  });
  it("rejects a fully occupied artboard and unsupported live text",()=>{
    expect(suggestDecorationPositions([glyph,mark],"m",board,4,[{minX:0,minY:0,maxX:300,maxY:300}])).toEqual({ok:false,reason:"space"});
    expect(suggestDecorationPositions([glyph,mark,{...glyph,id:"text",kind:"text",text:"نص"}],"m",board)).toEqual({ok:false,reason:"unsupported"});
  });
  it("suggests independent ornament positions inside the artboard",()=>{
    const ornament:LetteringItem={...mark,id:"o",kind:"ornament",ornament:"diamond",attachedToGlyphId:undefined,x:160,y:100};
    const result=suggestDecorationPositions([glyph,ornament],"o",board,4);
    expect(result.ok).toBe(true);
    if(result.ok)for(const p of result.options){
      const b=decorationBounds({...ornament,x:p.x,y:p.y},[glyph,ornament])!;
      expect(b.minX).toBeGreaterThanOrEqual(0);
      expect(b.maxX).toBeLessThanOrEqual(300);
    }
  });
});


describe("batch decoration arrangement",()=>{
  const shadda:LetteringItem={...mark,id:"s",mark:"shadda"};
  it("places two attached marks without overlap and leaves the glyph unchanged",()=>{
    const result=arrangeDecorations([glyph,mark,shadda],"m",board,"owner",false,4);
    expect(result.ok).toBe(true);
    if(result.ok){
      expect(result.count).toBe(2);
      expect(result.items[0]).toBe(glyph);
      const a=decorationBounds(result.items[1]!,result.items)!;
      const b=decorationBounds(result.items[2]!,result.items)!;
      expect(a.maxX+4<=b.minX+1e-7||b.maxX+4<=a.minX+1e-7||a.maxY+4<=b.minY+1e-7||b.maxY+4<=a.minY+1e-7).toBe(true);
      expect(result.items[1]).toMatchObject({attachedToGlyphId:"g",anchorMode:"manual"});
    }
    expect(mark.y).toBe(30);
  });
  it("preserves manually positioned marks by default",()=>{
    const manual={...mark,anchorMode:"manual" as const};
    expect(arrangeDecorations([glyph,manual,shadda],"m",board,"owner",false,4)).toEqual({ok:false,reason:"selection"});
    expect(arrangeDecorations([glyph,manual,shadda],"m",board,"owner",true,4).ok).toBe(true);
  });
  it("does not expose a partially arranged document when no position is available",()=>{
    const result=arrangeDecorations([glyph,mark,shadda],"m",board,"owner",false,4,[{minX:0,minY:0,maxX:300,maxY:300}]);
    expect(result).toMatchObject({ok:false,reason:"space"});
    expect(result).not.toHaveProperty("items");
  });
});


describe("precise decoration clearance on curved glyphs",()=>{
  const curved:LetteringItem={...glyph,pathData:"M0 0 C0 120 40 120 40 0 Z"};
  it("uses the actual cubic extremum instead of its control hull",()=>{
    expect(decorationBounds(curved,[curved])).toEqual({minX:100,minY:10,maxX:140,maxY:100});
  });
  it("retains conservative padding for thick outlined glyphs",()=>{
    const thick={...curved,weight:4};
    expect(decorationBounds(thick,[thick])).toEqual({minX:96,minY:6,maxX:144,maxY:104});
  });
  it("allows an attached mark in visible space above a curve with a tall control hull",()=>{
    const g={...curved,y:125};
    const result=suggestDecorationPositions([g,mark],"m",board,4);
    expect(result.ok).toBe(true);
    if(result.ok){
      const p=result.options[0]!;
      const b=decorationBounds({...mark,x:p.x,y:p.y},[g,mark])!;
      expect(b.minY).toBeGreaterThanOrEqual(0);
      expect(b.maxY).toBeCloseTo(31,8);
    }
  });
});


describe("exact bounds of curved decorations",()=>{
  const curvedMark:LetteringItem={...mark,x:100,y:100,size:100,markPathData:"M0 0 C0 120 100 120 100 0 Z"};
  it("measures the visible cubic extremum rather than the mark control hull",()=>{
    expect(decorationBounds(curvedMark,[curvedMark])).toEqual({minX:50,minY:50,maxX:150,maxY:140});
  });
  it("uses transformed curve extrema for a rotated mark",()=>{
    const rotated={...curvedMark,rotation:90};
    const b=decorationBounds(rotated,[rotated])!;
    expect(b.minX).toBeCloseTo(60,8);
    expect(b.maxX).toBeCloseTo(150,8);
    expect(b.minY).toBeCloseTo(50,8);
    expect(b.maxY).toBeCloseTo(150,8);
  });
});


describe("edge-aware ornament placement",()=>{
  const ornament:LetteringItem={...mark,id:"o",kind:"ornament",ornament:"diamond",attachedToGlyphId:undefined,x:113,y:97,size:10};
  it("retains an already valid position rather than forcing a grid step",()=>{
    const r=suggestDecorationPositions([ornament],"o",board,4);
    if(!r.ok)throw Error(r.reason);
    expect(r.options[0]).toEqual({x:113,y:97,distance:0});
  });
  it("finds a narrow opening between obstacle edges missed by a uniform grid",()=>{
    const local=decorationBounds({...ornament,x:0,y:0},[ornament])!;
    const x=143,y=157;
    const l=x+local.minX-4,r=x+local.maxX+4;
    const t=y+local.minY-4,b=y+local.maxY+4;
    const obstacles=[{minX:0,minY:0,maxX:l,maxY:300},{minX:r,minY:0,maxX:300,maxY:300},
      {minX:l,minY:0,maxX:r,maxY:t},{minX:l,minY:b,maxX:r,maxY:300}];
    const result=suggestDecorationPositions([ornament],"o",board,4,obstacles);
    if(!result.ok)throw Error(result.reason);
    expect(result.options[0]!.x).toBeCloseTo(x,8);
    expect(result.options[0]!.y).toBeCloseTo(y,8);
  });
});
