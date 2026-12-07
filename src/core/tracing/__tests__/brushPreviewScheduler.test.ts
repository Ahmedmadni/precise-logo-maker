import { describe, expect, it } from "vitest";
import { createBrushPreviewScheduler, createLatestFramePreview, createLatestFrameComputation, hasNewOutlinePointer, type BrushFrameClock } from "../brushPreviewScheduler";
import { appendBrushSamples, vectorBrushOutline, DEFAULT_BRUSH, type BrushSample } from "../vectorBrush";
import { applyHandle, constrainHandle } from "../../../editor/handles";
import { nudgePathNodes } from "../../../editor/path-nodes";
import type { Geometry, PathGeometry } from "../../geometry/types";

function fakeClock() {
  let counter = 0;
  const scheduled = new Map<number, () => void>();
  const cancelled: number[] = [];
  const clock: BrushFrameClock = {
    request(callback) {
      const id = ++counter;
      scheduled.set(id, callback);
      return id;
    },
    cancel(id) {
      cancelled.push(id);
      scheduled.delete(id);
    },
  };
  const tick = () => {
    const callbacks = [...scheduled.values()];
    scheduled.clear();
    callbacks.forEach(callback => callback());
  };
  return { clock, tick, scheduled, cancelled };
}
const sample = (x: number): BrushSample => ({
  x, y: Math.sin(x / 12) * 6, pressure: 0.25 + (x % 5) / 10,
});

describe("frame-coalesced brush preview vs full-resolution SVG trace", () => {
  it("coalesces many pen events into one current frame while retaining newest preview", () => {
    const frames = fakeClock();
    const published: BrushSample[][] = [];
    const scheduler = createBrushPreviewScheduler<BrushSample>(data => published.push(data), frames.clock);
    for (let x = 0; x < 40; x++) scheduler.enqueue([sample(0), sample(x)]);
    expect(frames.scheduled.size).toBe(1);
    expect(published).toEqual([]);
    frames.tick();
    expect(published).toHaveLength(1);
    expect(published[0]?.at(-1)?.x).toBe(39);
    scheduler.enqueue([sample(0), sample(100)]);
    expect(frames.scheduled.size).toBe(1);
    frames.tick();
    expect(published).toHaveLength(2);
    expect(published[1]?.at(-1)?.x).toBe(100);
    scheduler.dispose();
  });

  it("cancels pending callbacks on pen-up, interruption, and component disposal", () => {
    const frames = fakeClock();
    const published: BrushSample[][] = [];
    const scheduler = createBrushPreviewScheduler<BrushSample>(data => published.push(data), frames.clock);
    scheduler.enqueue([sample(1)]);
    const oldCallback = [...frames.scheduled.values()][0]!;
    scheduler.clear();
    expect(frames.scheduled.size).toBe(0);
    // An already-queued browser callback may still run after cancellation.
    oldCallback();
    expect(published).toEqual([]);
    scheduler.enqueue([sample(2)]);
    frames.tick();
    expect(published).toEqual([[sample(2)]]);
    scheduler.enqueue([sample(3)]);
    const late = [...frames.scheduled.values()][0]!;
    scheduler.dispose();
    late();
    scheduler.enqueue([sample(4)]);
    frames.tick();
    expect(published).toEqual([[sample(2)]]);
    expect(frames.cancelled).toHaveLength(2);
  });

  it("reentrant pen events schedule the next frame without losing the previous frame", () => {
    const frames = fakeClock();
    const published: number[] = [];
    let scheduler: ReturnType<typeof createBrushPreviewScheduler<BrushSample>>;
    scheduler = createBrushPreviewScheduler<BrushSample>(data => {
      published.push(data.at(-1)!.x);
      if (data.at(-1)!.x === 1) scheduler.enqueue([sample(2)]);
    }, frames.clock);
    scheduler.enqueue([sample(1)]);
    frames.tick();
    expect(published).toEqual([1]);
    expect(frames.scheduled.size).toBe(1);
    frames.tick();
    expect(published).toEqual([1, 2]);
  });

  it("final vector always uses full sampled trace, never the last published preview", () => {
    const frames = fakeClock();
    let preview: BrushSample[] = [];
    const scheduler = createBrushPreviewScheduler<BrushSample>(data => { preview = data; }, frames.clock);
    let full: BrushSample[] = [];
    for (let x = 0; x <= 130; x++) {
      full = appendBrushSamples(full, [sample(x)], 1);
      scheduler.enqueue(full);
      if (x === 30) frames.tick();
    }
    // On pen-up the full trace includes all later samples even if no new frame fired.
    expect(preview.at(-1)?.x).toBe(30);
    expect(full.at(-1)?.x).toBe(130);
    scheduler.clear();
    frames.tick();
    expect(preview.at(-1)?.x).toBe(30);
    const shape = vectorBrushOutline(full, DEFAULT_BRUSH)!;
    expect(shape.points.length).toBeGreaterThanOrEqual(4);
    expect(shape).not.toEqual(vectorBrushOutline(preview, DEFAULT_BRUSH));
    expect(Math.max(...shape.points.map(p=>p.x))).toBeGreaterThan(120);
    expect(shape.closed).toBe(true);
    scheduler.dispose();
  });
});

describe("single-value outline drag preview", () => {
  it("commits the newest path even when the last frame has not published", () => {
    const frames = fakeClock();
    const published: string[] = [];
    const preview = createLatestFramePreview<string>(path => published.push(path), frames.clock);
    preview.enqueue("M0 0 L1 1");
    frames.tick();
    preview.enqueue("M0 0 L2 2");
    preview.enqueue("M0 0 L3 3");
    expect(frames.scheduled.size).toBe(1);
    expect(preview.finish()).toBe("M0 0 L3 3");
    frames.tick();
    expect(published).toEqual(["M0 0 L1 1"]);
    expect(preview.finish()).toBeNull();
  });

  it("discards cancelled gestures and ignores late callbacks after disposal", () => {
    const frames = fakeClock();
    const published: string[] = [];
    const preview = createLatestFramePreview<string>(path => published.push(path), frames.clock);
    preview.enqueue("cancelled");
    const stale = [...frames.scheduled.values()][0]!;
    preview.clear();
    stale();
    expect(preview.finish()).toBeNull();
    preview.enqueue("next");
    frames.tick();
    expect(published).toEqual(["next"]);
    expect(preview.finish()).toBe("next");
    preview.dispose();
    preview.enqueue("disposed");
    frames.tick();
    expect(preview.finish()).toBeNull();
    expect(published).toEqual(["next"]);
  });
});

describe("frame-batched absolute outline computations",()=>{
  it("computes only the newest request per frame and resolves pending input on release",()=>{
    const frames=fakeClock(),computed:number[]=[],published:number[]=[];
    const preview=createLatestFrameComputation<number>(v=>published.push(v),frames.clock);
    const queue=(n:number)=>preview.enqueue(()=>{computed.push(n);return n;});
    for(let i=0;i<40;i++)queue(i);
    expect(computed).toEqual([]);
    frames.tick();
    expect(computed).toEqual([39]);
    expect(published).toEqual([39]);
    queue(40);queue(41);
    expect(preview.finish()).toBe(41);
    frames.tick();
    expect(computed).toEqual([39,41]);
    expect(published).toEqual([39]);
  });
  it("does not recompute a published result or commit superseded invalid input",()=>{
    const frames=fakeClock(),computed:number[]=[];
    const preview=createLatestFrameComputation<number>(()=>{},frames.clock);
    preview.enqueue(()=>{computed.push(1);return 1;});
    frames.tick();
    expect(preview.finish()).toBe(1);
    expect(computed).toEqual([1]);
    preview.enqueue(()=>2);
    frames.tick();
    preview.enqueue(()=>null);
    expect(preview.finish()).toBeNull();
  });
  it("never evaluates cancelled or disposed pending edits",()=>{
    const frames=fakeClock();
    let computations=0;
    const preview=createLatestFrameComputation<number>(()=>{},frames.clock);
    const queue=()=>preview.enqueue(()=>++computations);
    queue();
    const stale=[...frames.scheduled.values()][0]!;
    preview.clear();stale();
    expect(preview.finish()).toBeNull();
    queue();preview.dispose();frames.tick();queue();
    expect(preview.finish()).toBeNull();
    expect(computations).toBe(0);
  });
});

describe("final outline pointer position",()=>{
  it("ignores a tap and repeated coordinates, but captures a release-only movement",()=>{
    const start={x:10,y:20};
    expect(hasNewOutlinePointer(start,{...start})).toBe(false);
    expect(hasNewOutlinePointer(start,{x:10,y:20.25})).toBe(true);
    expect(hasNewOutlinePointer({x:11,y:20},{x:10,y:20})).toBe(true);
    expect(hasNewOutlinePointer(start,{x:NaN,y:20})).toBe(false);
    expect(hasNewOutlinePointer(start,{x:10,y:Infinity})).toBe(false);
  });
  it("commits a changed release position even with no intervening frame",()=>{
    const frames=fakeClock();
    const published:number[]=[];
    const preview=createLatestFrameComputation<number>(v=>published.push(v),frames.clock);
    let last={x:10,y:20};
    const input=(next:{x:number;y:number})=>{
      if(!hasNewOutlinePointer(last,next))return;
      last=next;
      preview.enqueue(()=>next.x);
    };
    input({x:10,y:20});
    expect(preview.finish()).toBeNull();
    input({x:15,y:20});frames.tick();
    input({x:19,y:20});
    input({x:22,y:20});
    expect(preview.finish()).toBe(22);
    frames.tick();
    expect(published).toEqual([15]);
  });
});

describe("frame-batched glyph handle and body movement",()=>{
  it("keeps the final absolute handle patch when release occurs before repaint",()=>{
    const frames=fakeClock(),published:{id:string;patch:{rotation:number}}[]=[];
    const preview=createLatestFrameComputation<{id:string;patch:{rotation:number}}>(p=>published.push(p),frames.clock);
    const queue=(rotation:number)=>preview.enqueue(()=>({id:"glyph",patch:{rotation}}));
    for(let i=0;i<90;i++)queue(i);
    frames.tick();
    expect(published).toEqual([{id:"glyph",patch:{rotation:89}}]);
    queue(92);
    expect(preview.finish()).toEqual({id:"glyph",patch:{rotation:92}});
    frames.tick();
    expect(published).toHaveLength(1);
  });
  it("coalesces body offsets and invalidates any pending frame when a gesture ends",()=>{
    const frames=fakeClock(),published:{x:number;y:number}[]=[];
    const preview=createLatestFramePreview<{x:number;y:number}>(p=>published.push(p),frames.clock);
    for(let i=0;i<100;i++)preview.enqueue({x:i,y:-i});
    expect(frames.scheduled.size).toBe(1);
    expect(preview.finish()).toEqual({x:99,y:-99});
    frames.tick();
    expect(published).toEqual([]);
    preview.enqueue({x:1,y:2});preview.clear();
    expect(preview.finish()).toBeNull();
  });
});

describe("frame-batched geometric editing",()=>{
  it("commits the physical release endpoint on a constrained line before the next frame",()=>{
    const frames=fakeClock(),published:Geometry[]=[];
    const original:Geometry={kind:"line",a:{x:0,y:0},b:{x:10,y:0}};
    const preview=createLatestFrameComputation<Geometry>(v=>published.push(v),frames.clock);
    const input=(x:number,y:number)=>preview.enqueue(()=>applyHandle(original,"b",constrainHandle(original,"b",{x,y},{angleStep:45,lengthStep:5})));
    for(let i=0;i<100;i++)input(10+i,1);
    frames.tick();
    input(30,30);
    const final=preview.finish();
    expect(final).toEqual(applyHandle(original,"b",constrainHandle(original,"b",{x:30,y:30},{angleStep:45,lengthStep:5})));
    expect(final).not.toEqual(published[0]);
    expect(original.b).toEqual({x:10,y:0});
    frames.tick();
    expect(published).toHaveLength(1);
  });
  it("moves selected nodes and their Bézier controls once per frame, using the original geometry",()=>{
    const frames=fakeClock(),published:PathGeometry[]=[];
    const source:PathGeometry={kind:"path",closed:false,points:[{x:0,y:0},{x:20,y:0},{x:40,y:0}],cubicSegments:[{control1:{x:5,y:4},control2:{x:15,y:4}},{control1:{x:25,y:4},control2:{x:35,y:4}}]};
    const preview=createLatestFrameComputation<PathGeometry>(v=>published.push(v),frames.clock);
    let computations=0;
    for(let i=0;i<100;i++)preview.enqueue(()=>{computations++;return nudgePathNodes(source,[1],i,10);});
    frames.tick();
    expect(computations).toBe(1);
    expect(published[0]).toEqual(nudgePathNodes(source,[1],99,10));
    preview.enqueue(()=>nudgePathNodes(source,[1],110,20));
    expect(preview.finish()).toEqual(nudgePathNodes(source,[1],110,20));
    expect(source.points[1]).toEqual({x:20,y:0});
    frames.tick();expect(published).toHaveLength(1);
  });
  it("cancels a queued group edit on source replacement",()=>{
    const frames=fakeClock(),published:Geometry[]=[];
    const source:Geometry={kind:"line",a:{x:0,y:0},b:{x:10,y:0}};
    let current:Geometry=source;
    const preview=createLatestFrameComputation<Geometry>(v=>published.push(v),frames.clock);
    preview.enqueue(()=>current===source?applyHandle(source,"b",{x:20,y:20}):null);
    current={...source,b:{x:50,y:50}};
    expect(preview.finish()).toBeNull();
    frames.tick();expect(published).toEqual([]);
  });
});
