import {afterEach,describe,expect,it,vi} from "vitest";
import {AUTOSAVE_KEY,autosavePayload,readLocalSnapshot,saveAutosave,saveLargeAutosave} from "./project";
import type {DocumentState} from "../store/studioStore";

const stamp="2026-12-01T07:33:00.000Z";
const doc={artboard:{width:100,height:100},objects:[],grids:[],lettering:[],reference:null} as unknown as DocumentState;
const withReference={...doc,reference:{dataUrl:"data:image/png;base64,"+"A".repeat(1000)}} as unknown as DocumentState;

function storage(limit=Infinity,failOnce=false){
  const data=new Map<string,string>();
  let writes=0;
  const setItem=vi.fn((key:string,value:string)=>{
    writes++;
    if(value.length>limit||(failOnce&&writes===1))throw new Error("QuotaExceededError");
    data.set(key,value);
  });
  vi.stubGlobal("window",{localStorage:{setItem,getItem:(key:string)=>data.get(key)??null}});
  return {data,setItem};
}
afterEach(()=>vi.unstubAllGlobals());

describe("local autosave quota and write failures",()=>{
  it("preserves full snapshots including reference images",()=>{
    const {setItem}=storage();
    expect(saveAutosave(withReference,undefined,stamp)).toBe("full");
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readLocalSnapshot()).toEqual({document:withReference,savedAt:stamp,partial:false});
  });
  it("keeps the drawing and original timestamp when the reference exceeds quota",()=>{
    const {setItem}=storage(autosavePayload(doc,stamp,true).length);
    expect(saveAutosave(withReference,autosavePayload(withReference,stamp),stamp)).toBe("drawing-only");
    expect(setItem).toHaveBeenCalledTimes(3);
    expect(readLocalSnapshot()).toEqual({document:doc,savedAt:stamp,partial:true});
    expect(withReference.reference).not.toBeNull();
  });
  it("preserves the reference image after a transient full-write failure",()=>{
    const {setItem}=storage(Infinity,true);
    const payload=autosavePayload(withReference,stamp);
    expect(saveAutosave(withReference,payload,stamp)).toBe("full");
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(setItem).toHaveBeenNthCalledWith(2,AUTOSAVE_KEY,payload);
    expect(readLocalSnapshot()).toEqual({document:withReference,savedAt:stamp,partial:false});
  });
  it("reports a complete save when a transient failure is retried without any reference",()=>{
    const {setItem}=storage(Infinity,true);
    expect(saveAutosave(doc,undefined,stamp)).toBe("full");
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(readLocalSnapshot()).toEqual({document:doc,savedAt:stamp,partial:false});
  });
  it("preserves the previous saved copy if both writes fail",()=>{
    const {data}=storage(0);
    const previous=autosavePayload(doc,stamp);
    data.set(AUTOSAVE_KEY,previous);
    expect(saveAutosave(withReference)).toBe("failed");
    expect(data.get(AUTOSAVE_KEY)).toBe(previous);
  });
  it("returns failure rather than throwing if the document cannot be serialized",()=>{
    const {setItem}=storage();
    const cyclic={...doc} as DocumentState & {cycle?:unknown};
    cyclic.cycle=cyclic;
    expect(saveAutosave(cyclic)).toBe("failed");
    expect(setItem).not.toHaveBeenCalled();
  });
  it("reports unavailable IndexedDB without falsely claiming a save",async()=>{
    vi.stubGlobal("indexedDB",undefined);
    expect(await saveLargeAutosave(doc)).toBe(false);
  });
});
