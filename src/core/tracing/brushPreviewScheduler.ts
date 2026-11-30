import type { BrushSample } from "./vectorBrush";

/** Abstract frame clock so batching and cancellation are deterministic in tests. */
export interface BrushFrameClock {
  request(callback: () => void): number;
  cancel(id: number): void;
}
export interface BrushPreviewScheduler<T=BrushSample> {
  enqueue(samples: readonly T[]): void;
  clear(): void;
  dispose(): void;
}

/**
 * Keep the complete incoming pen samples in a separate mutable trace buffer.
 * Only React preview publications are coalesced to the display frame.
 * Do not use this scheduler's last published preview for final SVG geometry.
 */
export function createBrushPreviewScheduler<T=BrushSample>(
  publish: (samples: T[]) => void,
  clock: BrushFrameClock = {
    request: (callback) => requestAnimationFrame(callback),
    cancel: (id) => cancelAnimationFrame(id),
  },
): BrushPreviewScheduler<T> {
  let latest: readonly T[] | null = null;
  let frame: number | null = null;
  let epoch = 0;
  let disposed = false;

  const clear = () => {
    epoch++;
    latest = null;
    if (frame !== null) {
      clock.cancel(frame);
      frame = null;
    }
  };
  return {
    enqueue(samples) {
      if (disposed) return;
      latest = samples;
      if (frame !== null) return;
      const scheduledEpoch = epoch;
      frame = clock.request(() => {
        if (disposed || scheduledEpoch !== epoch) return;
        frame = null;
        const ready = latest;
        latest = null;
        if (ready) publish([...ready]);
      });
    },
    clear,
    dispose() {
      if (disposed) return;
      clear();
      disposed = true;
    },
  };
}

/** Frame-batched single-value preview; final commit reads the latest input,
 * not the possibly older published React state. */
export function createLatestFramePreview<T>(
  publish: (value: T) => void,
  clock?: BrushFrameClock,
){
  let latest: T | null = null;
  let disposed = false;
  const scheduler = createBrushPreviewScheduler<T>((values) => {
    if (values.length) publish(values[0]!);
  }, clock);
  const clear = () => {
    latest = null;
    scheduler.clear();
  };
  return {
    enqueue(value: T) {
      if (disposed) return;
      latest = value;
      scheduler.enqueue([value]);
    },
    finish(): T | null {
      const value = latest;
      clear();
      return value;
    },
    clear,
    dispose() {
      latest = null;
      disposed = true;
      scheduler.dispose();
    },
  };
}

/** For absolute, non-accumulating edits, compute only the newest request
 * per frame and synchronously resolve the last request on release.
 * A null result must not commit an older, superseded edit. */
export function createLatestFrameComputation<T>(
  publish: (value: T) => void,
  clock?: BrushFrameClock,
){
  type Request={compute:()=>T|null; result?:T|null};
  const evaluate=(request:Request):T|null=>{
    if(request.result===undefined)request.result=request.compute();
    return request.result;
  };
  const preview=createLatestFramePreview<Request>(request=>{
    const value=evaluate(request);
    if(value!==null)publish(value);
  },clock);
  return {
    enqueue(compute:()=>T|null){preview.enqueue({compute});},
    finish():T|null{
      const request=preview.finish();
      return request?evaluate(request):null;
    },
    clear:preview.clear,
    dispose:preview.dispose,
  };
}

/** Absolute outline edits need a final sample only when the pointer has
 * actually changed position. A tap must not snap a handle to the contact. */
export function hasNewOutlinePointer(
  previous:{x:number;y:number}, next:{x:number;y:number},
):boolean{
  return Number.isFinite(next.x)&&Number.isFinite(next.y)&&
    (previous.x!==next.x||previous.y!==next.y);
}
