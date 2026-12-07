import {afterEach,describe,expect,it,vi} from "vitest";
import {AUTOSAVE_KEY,autosavePayload,readLocalSnapshot,saveAutosave,saveLargeAutosave,loadLargeAutosave,preferLargeSnapshot} from "./project";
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
  it("rejects stale writes without modifying the newer local snapshot",()=>{
    const {data,setItem}=storage();
    const newer=autosavePayload(doc,"2026-12-01T07:34:00.000Z");
    data.set(AUTOSAVE_KEY,newer);
    expect(saveAutosave(withReference,undefined,stamp)).toBe("failed");
    expect(setItem).not.toHaveBeenCalled();
    expect(data.get(AUTOSAVE_KEY)).toBe(newer);
  });
  it("allows an equal-time partial snapshot to be upgraded to full",()=>{
    const {data,setItem}=storage();
    data.set(AUTOSAVE_KEY,autosavePayload(doc,stamp,true));
    expect(saveAutosave(withReference,undefined,stamp)).toBe("full");
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readLocalSnapshot()?.document).toEqual(withReference);
  });
  it("accepts an identical retry without rewriting and rejects equal-time conflicts",()=>{
    const {data,setItem}=storage();
    data.set(AUTOSAVE_KEY,autosavePayload(doc,stamp));
    expect(saveAutosave(doc,undefined,stamp)).toBe("full");
    expect(saveAutosave(withReference,undefined,stamp)).toBe("failed");
    expect(setItem).not.toHaveBeenCalled();
  });
  it("rechecks the stored revision after a failed write before retrying",()=>{
    const {data,setItem}=storage();
    const newer=autosavePayload(doc,"2026-12-01T07:34:00.000Z");
    setItem.mockImplementationOnce(()=>{
      data.set(AUTOSAVE_KEY,newer);
      throw new Error("Concurrent write");
    });
    expect(saveAutosave(withReference,undefined,stamp)).toBe("failed");
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(data.get(AUTOSAVE_KEY)).toBe(newer);
  });
  it("replaces a corrupt local record with a valid snapshot",()=>{
    const {data}=storage();
    data.set(AUTOSAVE_KEY,"{broken");
    expect(saveAutosave(doc,undefined,stamp)).toBe("full");
    expect(readLocalSnapshot()?.document).toEqual(doc);
  });
  it("reports unavailable IndexedDB without falsely claiming a save",async()=>{
    vi.stubGlobal("indexedDB",undefined);
    expect(await saveLargeAutosave(doc)).toBe(false);
  });
});

/** Drive request and transaction events independently, as a WebView can. */
function readDatabase(raw:unknown) {
  const request={result:raw,onsuccess:null as (()=>void)|null,onerror:null as (()=>void)|null};
  let ready!:()=>void;
  const started=new Promise<void>(resolve=>{ready=resolve;});
  const put=vi.fn();
  const tx={oncomplete:null as (()=>void)|null,onabort:null as (()=>void)|null,onerror:null as (()=>void)|null,
    objectStore:()=>({get:()=>{ready();return request;},put})};
  const db={transaction:()=>tx,close:vi.fn(),onclose:null as (()=>void)|null,onversionchange:null as (()=>void)|null};
  const open={result:db,onsuccess:null as (()=>void)|null};
  vi.stubGlobal("indexedDB",{open:()=>{queueMicrotask(()=>open.onsuccess?.());return open;}});
  return {request,tx,put,started,close:()=>db.onclose?.()};
}
describe("IndexedDB recovery transaction integrity",()=>{
  it("waits for completion and restores the full reference over an equal-time partial snapshot",async()=>{
    const fake=readDatabase(autosavePayload(withReference,stamp));
    try {
      let resolved=false;
      const pending=loadLargeAutosave().then(value=>{resolved=true;return value;});
      await fake.started;
      fake.request.onsuccess?.();
      await Promise.resolve();
      expect(resolved).toBe(false);
      fake.tx.oncomplete?.();
      const large=await pending;
      expect(large).toEqual({document:withReference,savedAt:stamp,partial:false});
      expect(preferLargeSnapshot({document:doc,savedAt:stamp,partial:true},large)).toBe(true);
    } finally {fake.close();}
  });
  it("discards a successful request if its transaction aborts",async()=>{
    const fake=readDatabase(autosavePayload(withReference,stamp));
    try {
      const pending=loadLargeAutosave();
      await fake.started;
      fake.request.onsuccess?.();
      fake.tx.onabort?.();
      expect(await pending).toBeNull();
    } finally {fake.close();}
  });
  it("rejects corrupted records even after a completed transaction",async()=>{
    const fake=readDatabase("{broken");
    try {
      const pending=loadLargeAutosave();
      await fake.started;
      fake.request.onsuccess?.();
      fake.tx.oncomplete?.();
      expect(await pending).toBeNull();
    } finally {fake.close();}
  });
});

describe("IndexedDB stale write protection",()=>{
  const newer="2026-12-01T07:33:01.000Z";
  async function attempt(existing:string|null,incoming:string,abort=false){
    const fake=readDatabase(existing);
    try{
      const pending=saveLargeAutosave(withReference,incoming);
      await fake.started;
      fake.request.onsuccess?.();
      if(abort)fake.tx.onabort?.();else fake.tx.oncomplete?.();
      return {saved:await pending,put:fake.put};
    }finally{fake.close();}
  }
  it("rejects an older write without replacing the current snapshot",async()=>{
    const result=await attempt(autosavePayload(doc,newer),autosavePayload(withReference,stamp));
    expect(result.saved).toBe(false);
    expect(result.put).not.toHaveBeenCalled();
  });
  it("accepts a newer write and upgrades an equal-time partial snapshot",async()=>{
    const payload=autosavePayload(withReference,newer);
    for(const existing of [autosavePayload(doc,stamp),autosavePayload(doc,newer,true)]){
      const result=await attempt(existing,payload);
      expect(result.saved).toBe(true);
      expect(result.put).toHaveBeenCalledWith(payload,AUTOSAVE_KEY);
    }
  });
  it("treats an identical retry as success without a duplicate write",async()=>{
    const payload=autosavePayload(withReference,stamp);
    const result=await attempt(payload,payload);
    expect(result.saved).toBe(true);
    expect(result.put).not.toHaveBeenCalled();
  });
  it("does not overwrite a different complete snapshot with the same timestamp",async()=>{
    const result=await attempt(autosavePayload(doc,stamp),autosavePayload(withReference,stamp));
    expect(result.saved).toBe(false);
    expect(result.put).not.toHaveBeenCalled();
  });
  it("reports failure if a permitted write aborts",async()=>{
    const result=await attempt(null,autosavePayload(withReference,stamp),true);
    expect(result.put).toHaveBeenCalledTimes(1);
    expect(result.saved).toBe(false);
  });
});
