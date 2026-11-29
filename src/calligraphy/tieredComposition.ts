import type {LetteringItem} from "./model";
import {decorationBounds} from "./decorationPlacement";

export type TierStyle="balanced"|"pyramid"|"cascade";
export type TierOptions={rows:number;style:TierStyle;horizontalGap:number;verticalGap:number;stagger:number};
export type TierResult={ok:true;items:LetteringItem[];blocks:number;rows:number;changed:boolean}|{ok:false;reason:"selection"|"partial-word"|"bridge"|"invalid"|"overlap"};
type Block={id:string;glyphs:LetteringItem[];x:number;y:number;width:number;height:number;above:number;below:number;left:number;right:number};

export function composeGlyphTiers(items:LetteringItem[],ids:readonly string[],options:TierOptions):TierResult{
  const selected=new Set(ids), {rows,style,horizontalGap,verticalGap,stagger}=options;
  if(selected.size<2||selected.size>100)return {ok:false,reason:"selection"};
  if(!Number.isInteger(rows)||rows<2||rows>6||!["balanced","pyramid","cascade"].includes(style)||![horizontalGap,verticalGap,stagger].every(n=>Number.isFinite(n)&&Math.abs(n)<=10000)||horizontalGap<0)return {ok:false,reason:"invalid"};
  const glyphs=items.filter(i=>!i.hidden&&i.kind==="outline"&&selected.has(i.id));
  if(glyphs.length!==selected.size)return {ok:false,reason:"selection"};
  const groups=new Map<string,LetteringItem[]>();
  for(const g of glyphs){
    if(g.groupId&&items.some(i=>i.groupId===g.groupId&&!i.hidden&&(i.kind==="outline"||i.kind==="text")&&!selected.has(i.id)))return {ok:false,reason:"partial-word"};
    const key=g.groupId?"word:"+g.groupId:"glyph:"+g.id;
    groups.set(key,[...(groups.get(key)??[]),g]);
  }
  if(groups.size<rows||groups.size>24)return {ok:false,reason:"selection"};
  const blocks:Block[]=[];
  for(const [id,members] of groups){
    // Use the same stroke-aware envelope as the artboard-fit check.
    // This prevents positive layout gaps from disappearing on thick glyphs.
    const boxes=members.map(g=>decorationBounds(g,items));
    if(boxes.some(b=>!b||![b.minX,b.minY,b.maxX,b.maxY].every(Number.isFinite)||b.maxX<=b.minX||b.maxY<=b.minY))return {ok:false,reason:"invalid"};
    const minX=Math.min(...boxes.map(b=>b!.minX)),minY=Math.min(...boxes.map(b=>b!.minY)),maxX=Math.max(...boxes.map(b=>b!.maxX)),maxY=Math.max(...boxes.map(b=>b!.maxY));
    const memberIds=new Set(members.map(g=>g.id));
    const marks=items.filter(i=>!i.hidden&&i.kind==="haraka"&&!!i.attachedToGlyphId&&memberIds.has(i.attachedToGlyphId));
    const markBoxes=marks.map(m=>decorationBounds(m,items));
    if(markBoxes.some(b=>!b||![b.minX,b.minY,b.maxX,b.maxY].every(Number.isFinite)))return {ok:false,reason:"invalid"};
    const above=Math.max(0,...markBoxes.map(b=>minY-b!.minY));
    const below=Math.max(0,...markBoxes.map(b=>b!.maxY-maxY));
    const left=Math.max(0,...markBoxes.map(b=>minX-b!.minX));
    const right=Math.max(0,...markBoxes.map(b=>b!.maxX-maxX));
    blocks.push({id,glyphs:members,x:minX,y:minY,width:maxX-minX,height:maxY-minY,above,below,left,right});
  }
  // Read rows from top to bottom, words from right to left. A shared
  // center band prevents reapplying a preset from interleaving existing rows.
  const centerY=(b:Block)=>b.y+b.height/2;
  const bands:{center:number;minHeight:number;blocks:Block[]}[]=[];
  for(const block of [...blocks].sort((a,b)=>centerY(a)-centerY(b)||b.x-a.x||a.id.localeCompare(b.id))){
    const band=bands.at(-1);
    if(band&&Math.abs(centerY(block)-band.center)<=Math.min(band.minHeight,block.height)*.25+1e-7){
      band.blocks.push(block);
      band.minHeight=Math.min(band.minHeight,block.height);
    }else bands.push({center:centerY(block),minHeight:block.height,blocks:[block]});
  }
  blocks.splice(0,blocks.length,...bands.flatMap(b=>b.blocks.sort((a,b)=>(b.x+b.width/2)-(a.x+a.width/2)||a.id.localeCompare(b.id))));
  const cx=(Math.min(...blocks.map(b=>b.x-b.left))+Math.max(...blocks.map(b=>b.x+b.width+b.right)))/2;
  const cy=(Math.min(...blocks.map(b=>b.y-b.above))+Math.max(...blocks.map(b=>b.y+b.height+b.below)))/2;
  const counts=Array(rows).fill(1) as number[];
  for(let i=rows;i<blocks.length;i++){
    if(style==="pyramid"){
      let best=rows-1;
      for(let j=rows-1;j>=0;j--)if(counts[j]!/(j+1)<counts[best]!/(best+1))best=j;
      counts[best]!++;
    }else counts[(i-rows)%rows]!++;
  }
  let cursor=0;
  const tiers=counts.map(n=>{
    const r=blocks.slice(cursor,cursor+n);cursor+=n;
    const height=Math.max(...r.map(b=>b.height));
    // Center the letter bodies as before, then reserve room above/below
    // for attached marks without independently repositioning them.
    const above=Math.max(0,...r.map(b=>b.above-(height-b.height)/2));
    const below=Math.max(0,...r.map(b=>b.below-(height-b.height)/2));
    return {blocks:r,height,above,below,width:r.reduce((s,b)=>s+b.left+b.width+b.right,0)+horizontalGap*(n-1)};
  });
  if(tiers.slice(1).some((t,i)=>verticalGap<=-Math.min(t.height,tiers[i]!.height)))return {ok:false,reason:"overlap"};
  const height=tiers.reduce((s,t)=>s+t.height+t.above+t.below,0)+verticalGap*(rows-1);
  // Staggered rows of unequal widths need not have a symmetric envelope.
  // Center the planned envelope, rather than the average row center, so
  // applying the same cascade again cannot drift across the artboard.
  const rowShifts=tiers.map((_,r)=>style==="cascade"?(r-(rows-1)/2)*stagger:0);
  const left=Math.min(...tiers.map((t,r)=>rowShifts[r]!-t.width/2));
  const right=Math.max(...tiers.map((t,r)=>rowShifts[r]!+t.width/2));
  const centerCorrection=(left+right)/2;
  let y=cy-height/2;
  const offsets=new Map<string,{x:number;y:number}>();
  for(let r=0;r<tiers.length;r++){
    const tier=tiers[r]!,rowCenter=cx+rowShifts[r]!-centerCorrection;
    let x=rowCenter+tier.width/2;
    for(const block of tier.blocks){
      const delta={x:x-block.right-block.width-block.x,y:y+tier.above+(tier.height-block.height)/2-block.y};
      for(const g of block.glyphs)offsets.set(g.id,delta);
      x-=block.left+block.width+block.right+horizontalGap;
    }
    y+=tier.above+tier.height+tier.below+verticalGap;
  }
  for(const i of items)if(i.kind==="bridge"&&!i.hidden&&i.ribbon){
    const a=offsets.get(i.ribbon.sourceGlyphId)??{x:0,y:0},b=offsets.get(i.ribbon.targetGlyphId)??{x:0,y:0};
    if(Math.hypot(a.x-b.x,a.y-b.y)>1e-7)return {ok:false,reason:"bridge"};
  }
  const next=items.map(i=>{
    const d=offsets.get(i.id)??(i.kind==="haraka"&&i.attachedToGlyphId?offsets.get(i.attachedToGlyphId):undefined);
    return d&&Math.hypot(d.x,d.y)>1e-7?{...i,x:i.x+d.x,y:i.y+d.y}:i;
  });
  if(next.some(i=>!Number.isFinite(i.x)||!Number.isFinite(i.y)))return {ok:false,reason:"invalid"};
  return {ok:true,items:next,blocks:blocks.length,rows,changed:next.some((i,j)=>i!==items[j])};
}

/** Same artboard-fit gate for preview and store commit. Include attached
 * visible marks and live connections, not just the selected outline boxes. */
export function tierSelectionFits(items:LetteringItem[],ids:readonly string[],board:{width:number;height:number}):boolean{
  if(![board.width,board.height].every(n=>Number.isFinite(n)&&n>0))return false;
  const selected=new Set(ids);
  const affected=items.filter(i=>!i.hidden&&(selected.has(i.id)||i.kind==="haraka"&&!!i.attachedToGlyphId&&selected.has(i.attachedToGlyphId)||i.kind==="bridge"&&!!i.ribbon&&selected.has(i.ribbon.sourceGlyphId)&&selected.has(i.ribbon.targetGlyphId)));
  return affected.length>0&&affected.every(i=>{
    const b=decorationBounds(i,items);
    return !!b&&[b.minX,b.minY,b.maxX,b.maxY].every(Number.isFinite)&&b.minX>=-1e-7&&b.minY>=-1e-7&&b.maxX<=board.width+1e-7&&b.maxY<=board.height+1e-7;
  });
}
