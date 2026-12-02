import {describe,it,expect} from "vitest";
import {autosavePayload,parseProject,preferLargeSnapshot,nextAutosaveTimestamp,type SavedSnapshot} from "./project";
import type {DocumentState} from "../store/studioStore";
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
  it("rejects malformed objects and cubic controls",()=>{
    const base={id:"o",name:"Path",style:{stroke:"#000",fill:"none",strokeWidth:1}};
    expect(parseProject(raw({objects:[null]}))).toBeNull();
    expect(parseProject(raw({objects:[{...base,geometry:{kind:"path",closed:false,points:[{x:0,y:0},{x:1,y:1}],cubicSegments:[{control1:{x:0,y:1}}]}}]}))).toBeNull();
  });
  it("rejects malformed lettering and unsupported versions",()=>{
    expect(parseProject(raw({lettering:[{id:"g",kind:"outline",x:0,y:0,size:null,rotation:0,color:"#000"}]}))).toBeNull();
    expect(parseProject(JSON.stringify({format:"logo-grid-studio",version:-1,document:doc}))).toBeNull();
  });
});
