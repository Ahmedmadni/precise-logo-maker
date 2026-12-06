import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const h=vi.hoisted(()=>{
  let state:any={doc:{id:0}};
  let listener:any;
  return {
    effect:vi.fn(), save:vi.fn(), large:vi.fn(), load:vi.fn(),
    get:()=>state, set:(patch:any)=>{const prev=state;state={...state,...patch};listener?.(state,prev);},
    subscribe:(fn:any)=>{listener=fn;return ()=>{listener=undefined;};},
    reset:()=>{state={doc:{id:0}};listener=undefined;}
  };
});
vi.mock("react",()=>({useEffect:h.effect}));
vi.mock("../store/studioStore",()=>({useStudio:{getState:h.get,setState:h.set,subscribe:h.subscribe}}));
vi.mock("../objects/project",()=>({
  autosavePayload:()=> "payload",loadLargeAutosave:h.load,preferLargeSnapshot:()=>false,
  nextAutosaveTimestamp:()=> "2026-12-06T00:00:00Z",readLocalSnapshot:()=>null,
  saveAutosave:h.save,saveLargeAutosave:h.large
}));
import {useAutosave} from "./useAutosave";
let cleanup:(()=>void)|undefined;
beforeEach(()=>{
  vi.useFakeTimers();h.reset();h.effect.mockReset();h.save.mockReset();h.large.mockReset();h.load.mockReset();
  h.save.mockReturnValue("failed");h.large.mockResolvedValue(false);h.load.mockResolvedValue(null);
  vi.stubGlobal("window",{addEventListener:vi.fn(),removeEventListener:vi.fn()});
  vi.stubGlobal("document",{addEventListener:vi.fn(),removeEventListener:vi.fn()});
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
