// Long work done a little at a time, between the screen's frames: so that what moves on the page while it is
// done (the landing page's logo, drawing itself as the world is built behind it) never waits on it.
//
// The work asks `due()` as it goes (it costs next to nothing) and, when its moment is up, awaits `next()`: the
// browser draws its frame, and the work goes on just after. How long a moment is follows the screen: a little
// over half of one of its frames (as measured while the work goes on), and never more than BUDGET_MOST, so a
// quick screen (144 a second and more) still gets every one of its frames.
const BUDGET_MOST = 8;     // ms
const BUDGET_LEAST = 3;    // ms
const SHARE = 0.55;        // of a frame

export interface Slices {
  // Whether the work has had its moment (and should await `next`).
  due(): boolean;
  // Waits for the next frame to be drawn; the work's next moment starts then.
  next(): Promise<void>;
  // The work's own time so far, and how many moments it took (for the load's marks).
  readonly busy: number;
  readonly count: number;
}

export function slices(): Slices {
  let from = performance.now(), budget = BUDGET_MOST, busy = 0, count = 1, frameWas = 0, beat = Infinity;
  const channel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
  const queued: (() => void)[] = [];
  if (channel) channel.port1.onmessage = () => queued.shift()?.();
  // (Just after a frame: a message posted from the frame's own callback is taken once that frame is drawn.)
  const soon = (go: () => void) => { if (channel) { queued.push(go); channel.port2.postMessage(0); } else window.setTimeout(go, 0); };
  return {
    due: () => performance.now() - from >= budget,
    next: () => new Promise<void>((go) => {
      busy += performance.now() - from;
      if (performance.now() - from > 30) console.info(`3D: long slice ${(performance.now() - from).toFixed(0)} ${(globalThis as unknown as { __s: string }).__s}`);
      count++;
      const after = () => { from = performance.now(); go(); };
      // (A page in a tab not shown is given no frames: the work goes on without them.)
      if (typeof document !== 'undefined' && document.hidden) { soon(after); return; }
      window.requestAnimationFrame((now) => {
        if (frameWas) beat = Math.min(beat, now - frameWas);
        frameWas = now;
        if (beat < 100) budget = Math.max(BUDGET_LEAST, Math.min(BUDGET_MOST, beat * SHARE));
        soon(after);
      });
    }),
    get busy() { return busy + performance.now() - from; },
    get count() { return count; },
  };
}
