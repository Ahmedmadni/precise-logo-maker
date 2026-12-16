import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const h=vi.hoisted(()=>{
  let state:any={doc:{id:0}};
  let listener:any;
  return {
    effect:vi.fn(), save:vi.fn(), large:vi.fn(), load:vi.fn(), stamp:vi.fn(),
    get:()=>state, set:(patch:any)=>{const prev=state;state={...state,...patch};listener?.(state,prev);},
    subscribe:(fn:any)=>{listener=fn;return ()=>{listener=undefined;};},
    reset:()=>{state={doc:{id:0}};listener=undefined;}
  };
});
vi.mock("react",()=>({useEffect:h.effect}));
vi.mock("../store/studioStore",()=>({useStudio:{getState:h.get,setState:h.set,subscribe:h.subscribe}}));
vi.mock("../objects/project",()=>({
  autosavePayload:()=> "payload",loadLargeAutosave:h.load,preferLargeSnapshot:()=>false,
  nextAutosaveTimestamp:h.stamp,readLocalSnapshot:()=>null,
  saveAutosave:h.save,saveLargeAutosave:h.large
}));
import {useAutosave} from "./useAutosave";
let cleanup:(()=>void)|undefined;
const listeners=new Map<string,(event?:any)=>void>();
const add=(name:string,fn:(event?:any)=>void)=>{listeners.set(name,fn);};
const remove=(name:string,fn:(event?:any)=>void)=>{if(listeners.get(name)===fn)listeners.delete(name);};
beforeEach(()=>{
  vi.useFakeTimers();h.reset();h.effect.mockReset();h.save.mockReset();h.large.mockReset();h.load.mockReset();
  h.stamp.mockReset();h.stamp.mockImplementation((previous?:string)=>new Date(previous?Date.parse(previous)+1:Date.parse("2026-12-06T00:00:00Z")).toISOString());
  h.save.mockReturnValue("failed");h.large.mockResolvedValue(false);h.load.mockResolvedValue(null);
  listeners.clear();
  vi.stubGlobal("window",{addEventListener:add,removeEventListener:remove});
  vi.stubGlobal("document",{addEventListener:add,removeEventListener:remove});
  h.effect.mockImplementation((fn:()=>()=>void)=>{cleanup=fn();});
  useAutosave();
});
afterEach(()=>{cleanup?.();cleanup=undefined;vi.useRealTimers();vi.unstubAllGlobals();});
describe("autosave retry",()=>{
  it("recovers from a temporary write failure without another edit",async()=>{
    h.save.mockReturnValueOnce("failed").mockReturnValue("full");
    h.set({doc:{id:1}});
    await vi.advanceTimersByTimeAsync(800);
    expect(h.get().autosaveStatus).toBe("failed");
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.save).toHaveBeenCalledTimes(2);
    expect(h.get().autosaveStatus).toBe("saved");
  });
  it("keeps the timestamp on retry and advances it only for a new edit",async()=>{
    h.set({doc:{id:1}});
    await vi.advanceTimersByTimeAsync(800);
    await vi.advanceTimersByTimeAsync(5000);
    const first=h.save.mock.calls[0]?.[2];
    expect(first).toBe("2026-12-06T00:00:00.000Z");
    expect(h.save.mock.calls[1]?.[2]).toBe(first);
    expect(h.stamp).toHaveBeenCalledTimes(1);
    h.save.mockReturnValue("full");
    h.set({doc:{id:2}});
    await vi.advanceTimersByTimeAsync(800);
    expect(h.save.mock.calls[2]?.[2]).toBe("2026-12-06T00:00:00.001Z");
    expect(h.stamp).toHaveBeenCalledTimes(2);
  });
  it("bounds automatic retries on persistent failure",async()=>{
    h.set({doc:{id:1}});
    await vi.advanceTimersByTimeAsync(30000);
    expect(h.save).toHaveBeenCalledTimes(4);
    expect(h.get().autosaveStatus).toBe("failed");
  });
  it("cancels an old retry when the document changes",async()=>{
    h.set({doc:{id:1}});
    await vi.advanceTimersByTimeAsync(800);
    h.save.mockReturnValue("full");
    h.set({doc:{id:2}});
    await vi.advanceTimersByTimeAsync(10000);
    expect(h.save).toHaveBeenCalledTimes(2);
    expect(h.save.mock.calls[1]?.[0]).toEqual({id:2});
  });
});

describe("autosave lifecycle",()=>{
  it("flushes a pending edit before page freeze without duplicate writes",async()=>{
    h.save.mockReturnValue("full");
    h.set({doc:{id:1}});
    listeners.get("freeze")?.();
    expect(h.save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.save).toHaveBeenCalledTimes(1);
  });
  it("retries an exhausted dirty save on back-forward cache restoration",async()=>{
    h.set({doc:{id:1}});
    await vi.advanceTimersByTimeAsync(30000);
    expect(h.save).toHaveBeenCalledTimes(4);
    h.save.mockReturnValue("full");
    listeners.get("pageshow")?.({persisted:false});
    expect(h.save).toHaveBeenCalledTimes(4);
    listeners.get("pageshow")?.({persisted:true});
    expect(h.save).toHaveBeenCalledTimes(5);
    expect(h.get().autosaveStatus).toBe("saved");
  });
  it("saves a pending edit synchronously on close without prompting if the full snapshot lands",()=>{
    h.save.mockReturnValue("full");
    h.set({doc:{id:1}});
    const event={preventDefault:vi.fn()};
    listeners.get("beforeunload")?.(event);
    expect(h.save).toHaveBeenCalledWith({id:1},"payload",expect.any(String));
    expect(h.get().autosaveStatus).toBe("saved");
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
  it("prompts on close while only a drawing snapshot has landed",async()=>{
    h.save.mockReturnValue("drawing-only");
    h.large.mockResolvedValue(true);
    h.set({doc:{id:1}});
    const event={preventDefault:vi.fn(),returnValue:undefined};
    listeners.get("beforeunload")?.(event);
    expect(h.get().autosaveStatus).toBe("pending");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.returnValue).toBe("");
    await vi.advanceTimersByTimeAsync(0);
    expect(h.get().autosaveStatus).toBe("saved");
    event.preventDefault.mockClear();
    listeners.get("beforeunload")?.(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(h.save).toHaveBeenCalledTimes(1);
  });
  it("removes lifecycle listeners on cleanup",()=>{
    cleanup?.();cleanup=undefined;
    expect(listeners.size).toBe(0);
  });
});
