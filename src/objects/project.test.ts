import {describe,it,expect} from "vitest";
import {serializeProject,autosavePayload,parseProject,preferLargeSnapshot,nextAutosaveTimestamp,type SavedSnapshot} from "./project";
import type {DocumentState} from "../store/studioStore";
import {createGrid,createSquareGrid,buildGridGeometry,collectGridSnapData,type GridKind} from "../grids";
import {buildSvgDocument} from "./export";
const doc={artboard:{width:100,height:100},objects:[],grids:[],lettering:[],reference:null} as unknown as DocumentState;
const stamp="2026-11-25T10:00:00.000Z";
const snapshot=(savedAt=stamp,partial=false):SavedSnapshot=>({document:doc,savedAt,partial});
describe("local recovery snapshots",()=>{
  it("orders same-millisecond saves and saves after the system clock moves backwards",()=>{
    const first=nextAutosaveTimestamp(undefined,Date.parse(stamp));
    const second=nextAutosaveTimestamp(first,Date.parse(stamp));
    const third=nextAutosaveTimestamp(second,Date.parse(stamp)-60000);
    expect(Date.parse(second)-Date.parse(first)).toBe(1);
    expect(Date.parse(third)-Date.parse(second)).toBe(1);
    expect(preferLargeSnapshot(snapshot(third,true),snapshot(second))).toBe(false);
  });
  it("uses the current clock for invalid legacy timestamps and a later real time",()=>{
    expect(nextAutosaveTimestamp("invalid",Date.parse(stamp))).toBe(stamp);
    expect(nextAutosaveTimestamp(stamp,Date.parse(stamp)+1000)).toBe("2026-11-25T10:00:01.000Z");
  });
  it("prefers the complete IndexedDB copy over an equally recent drawing-only copy",()=>{
    expect(preferLargeSnapshot(snapshot(stamp,true),snapshot())).toBe(true);
    expect(preferLargeSnapshot(snapshot(),snapshot(stamp,true))).toBe(false);
  });
  it("preserves the most recent edit even if its reference was omitted",()=>{
    expect(preferLargeSnapshot(snapshot("2026-11-25T10:01:00.000Z",true),snapshot())).toBe(false);
    expect(preferLargeSnapshot(snapshot(),snapshot("2026-11-25T10:01:00.000Z"))).toBe(true);
  });
  it("supports missing or malformed timestamps",()=>{
    expect(preferLargeSnapshot(null,snapshot())).toBe(true);
    expect(preferLargeSnapshot(snapshot(),null)).toBe(false);
    expect(preferLargeSnapshot(snapshot("invalid"),snapshot())).toBe(true);
  });
  it("preserves the shared timestamp and project parser compatibility",()=>{
    const raw=autosavePayload(doc,stamp,true);
    expect(JSON.parse(raw)).toMatchObject({savedAt:stamp,partial:true});
    expect(parseProject(raw)).toEqual(doc);
    expect(raw.includes("\\n")).toBe(false);
  });
});

describe("project import integrity",()=>{
  const raw=(patch:object)=>JSON.stringify({format:"logo-grid-studio",version:2,document:{...doc,...patch}});
  it("rejects nonpositive or malformed artboard dimensions",()=>{
    expect(parseProject(raw({artboard:{width:0,height:100}}))).toBeNull();
    expect(parseProject(raw({artboard:{width:"100",height:100}}))).toBeNull();
  });
  it("rejects invalid or excessive square-grid geometry before restoring a project",()=>{
    const grid={kind:"square",origin:{x:0,y:0},spacing:20,subdivisions:2,extent:100};
    expect(parseProject(raw({grids:[grid]}))?.grids).toEqual([grid]);
    for(const invalid of [
      null,
      {...grid,origin:null},
      {...grid,spacing:0},
      {...grid,spacing:-1},
      {...grid,spacing:Number.MIN_VALUE},
      {...grid,subdivisions:0},
      {...grid,extent:1e12},
    ]) {
      expect(parseProject(raw({grids:[invalid]}))).toBeNull();
    }
  });
  it("round-trips all eight built-in grid kinds in current and legacy projects",()=>{
    const kinds: GridKind[]=["square","concentric","radial","isometric","triangular","hexagonal","golden","shape"];
    const grids=kinds.map(kind=>createGrid(kind,{x:50,y:50},100));
    expect(parseProject(raw({grids}))?.grids).toEqual(grids);
    expect(parseProject(JSON.stringify({format:"logo-grid-studio",version:1,document:{...doc,grids}}))?.grids).toEqual(grids);
  });
  it("rejects unsafe grid counts, densities and dimensions across all grid kinds",()=>{
    const grid=(kind:GridKind)=>createGrid(kind,{x:0,y:0},100);
    const invalid=[
      {...grid("concentric"),count:1e12},
      {...grid("concentric"),radiusStep:0},
      {...grid("radial"),rays:1e12},
      {...grid("radial"),length:-1},
      {...grid("isometric"),extent:1e12},
      {...grid("isometric"),axisAngle:null},
      {...grid("triangular"),spacing:0},
      {...grid("triangular"),extent:1e12},
      {...grid("hexagonal"),rings:1e12},
      {...grid("hexagonal"),size:0},
      {...grid("golden"),steps:1e12},
      {...grid("golden"),width:0},
      {...grid("shape"),count:1e12},
      {...grid("shape"),shape:"polygon",sides:1e12},
      {...grid("shape"),stepRatio:0},
      {...grid("shape"),shape:"unknown"},
      {...grid("square"),scale:0},
      {...grid("square"),rotation:"90"},
      {...grid("square"),kind:"unknown"},
    ];
    for(const item of invalid) expect(parseProject(raw({grids:[item]}))).toBeNull();
    expect(parseProject(raw({grids:[{...grid("hexagonal"),rings:0}]}))).not.toBeNull();
  });
  it("rejects malformed objects and cubic controls",()=>{
    const base={id:"o",name:"Path",style:{stroke:"#000",fill:"none",strokeWidth:1}};
    expect(parseProject(raw({objects:[null]}))).toBeNull();
    expect(parseProject(raw({objects:[{...base,geometry:{kind:"path",closed:false,points:[{x:0,y:0},{x:1,y:1}],cubicSegments:[{control1:{x:0,y:1}}]}}]}))).toBeNull();
  });
  it("preserves subpixel join anchors and legacy editable ribbons through project recovery",()=>{
    const glyph={id:"a",kind:"outline",x:10.25,y:20.5,size:100,rotation:0,color:"#000",pathData:"M 0 0 L 100 100 Z",joinAnchors:{entry:{x:0.125,y:1.25},exit:{x:90.5,y:2.75}}};
    const target={...glyph,id:"b",x:120};
    const link={sourceGlyphId:"a",targetGlyphId:"b",sourceSide:"exit",targetSide:"entry",startWidth:12,endWidth:9,tension:0.34,curvature:0.1};
    const bridge={id:"r",kind:"bridge",x:0,y:0,size:1000,rotation:0,color:"#000",ribbon:link};
    const lettering=[glyph,target,bridge];
    expect(parseProject(raw({lettering}))?.lettering).toEqual(lettering);
    expect(parseProject(autosavePayload({...doc,lettering} as DocumentState,stamp))?.lettering).toEqual(lettering);
  });
  it("rejects malformed join anchors and invalid ribbon parameters",()=>{
    const item={id:"a",kind:"outline",x:0,y:0,size:100,rotation:0,color:"#000"};
    const link={sourceGlyphId:"a",targetGlyphId:"b",sourceSide:"exit",targetSide:"entry",startWidth:12,endWidth:9,tension:0.34,curvature:0};
    for(const patch of [
      {joinAnchors:null},{joinAnchors:[]},{joinAnchors:{entry:{x:"0",y:1}}},
      {joinAnchors:{exit:{x:1}}},
      {ribbon:null},{ribbon:{...link,sourceGlyphId:123}},
      {ribbon:{...link,targetGlyphId:"a"}},{ribbon:{...link,startWidth:0}},
      {ribbon:{...link,tension:2}},{ribbon:{...link,startAngle:90}},
      {ribbon:{...link,sourceSide:"invalid"}},
    ]) expect(parseProject(raw({lettering:[{...item,...patch}]}))).toBeNull();
  });
  it("round-trips cubic contours, inner rings and transforms without changing SVG output",()=>{
    const object:DocumentState["objects"][number]={
      id:"curve",name:"مُنْحَنًى",type:"path",layerId:"layer",visible:true,locked:false,
      geometry:{kind:"path",closed:true,
        points:[{x:10.125,y:10.75},{x:80.625,y:20.125},{x:60.25,y:90.5}],
        cubicSegments:[
          {control1:{x:20.123456789,y:0.25},control2:{x:60.875,y:2.5}},
          null,
          {control1:{x:4.25,y:60.5},control2:{x:2.75,y:20.125}},
        ],
        holes:[[{x:20.5,y:25.5},{x:35.75,y:25.5},{x:30.25,y:40.5}]],
      },
      transform:{x:0.125,y:-0.25,rotation:12.5,scaleX:-1,scaleY:0.75},
      style:{stroke:"#123456",strokeWidth:1.25,fill:"#abcdef",opacity:0.8},
    };
    const original:DocumentState={...doc,artboard:{width:100,height:100,unit:"px",background:"#ffffff"},objects:[object],
      lettering:[{id:"text",kind:"text",x:50.125,y:45.25,size:18,rotation:2.5,color:"#123456",text:"خَطٌّ عَرَبِيٌّ"}]};
    const before=buildSvgDocument(original,{background:false});
    expect(before).toContain(" C ");
    expect(before).toContain('fill-rule="evenodd"');
    expect(before).toContain("خَطٌّ عَرَبِيٌّ");
    for(const payload of [serializeProject(original),autosavePayload(original,stamp)]){
      const restored=parseProject(payload);
      expect(restored).toEqual(original);
      if(!restored)throw new Error("Expected recovered document");
      expect(buildSvgDocument(restored,{background:false})).toBe(before);
    }
  });
  it("rejects malformed transform metadata and retains missing legacy metadata",()=>{
    const object={id:"line",name:"Line",style:{stroke:"#000",fill:"none",strokeWidth:1},
      geometry:{kind:"line",a:{x:0,y:0},b:{x:1,y:1}}};
    const transform={x:0,y:0,rotation:0,scaleX:1,scaleY:1};
    expect(parseProject(raw({objects:[object]}))).not.toBeNull();
    for(const invalid of [null,{}, {...transform,x:"0"},{...transform,scaleY:null},{...transform,rotation:Infinity}]){
      expect(parseProject(raw({objects:[{...object,transform:invalid}]}))).toBeNull();
    }
  });
  it("rejects malformed lettering and unsupported versions",()=>{
    expect(parseProject(raw({lettering:[{id:"g",kind:"outline",x:0,y:0,size:null,rotation:0,color:"#000"}]}))).toBeNull();
    expect(parseProject(JSON.stringify({format:"logo-grid-studio",version:-1,document:doc}))).toBeNull();
  });
});

describe("dense construction-grid recovery and snapping",()=>{
  it("collects all 251001 allowed lattice points without spreading them into function arguments",()=>{
    const grid={...createSquareGrid({x:0,y:0},500),spacing:1,subdivisions:1};
    const result=collectGridSnapData([grid],true);
    expect(result.points).toHaveLength(251001);
    expect(result.geometry).toHaveLength(1002);
    expect(result.points[0]).toEqual({x:-250,y:-250});
    expect(result.points.at(-1)).toEqual({x:250,y:250});
  });
  it("preserves grid order and excludes hidden or locked guides from snapping",()=>{
    const a=createSquareGrid({x:0,y:0},100),b=createSquareGrid({x:100,y:100},100);
    const first=buildGridGeometry(a),second=buildGridGeometry(b);
    const grids=[a,{...b,visible:false},{...b,locked:true},b];
    expect(collectGridSnapData(grids,true)).toEqual({points:first.points.concat(second.points),geometry:first.major.concat(second.major)});
    expect(collectGridSnapData(grids,false)).toEqual({points:[],geometry:[]});
  });
});
