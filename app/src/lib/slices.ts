// Long work done a little at a time, between the screen's frames: so that what moves on the page while it is
// done (the landing page's logo, drawing itself as the world is built behind it) never waits on it.
//
// The work asks `due()` as it goes (it costs next to nothing) and, when its moment is up, awaits `next()`: the
// browser draws its frame, and the work goes on just after. How long a moment is follows the screen, as
// measured while the work goes on: it grows a little while every frame comes on time, up to SHARE of one (and
// never more than BUDGET_MOST), and shrinks at once when one comes late; so a quick screen (144 a second and
// more) still gets every one of its frames, and the work is done as soon as that allows.
const BUDGET_MOST = 12;    // ms
const BUDGET_LEAST = 2;    // ms
const SHARE = 0.7;         // of a frame
// And when there is nothing on the screen to keep moving (someone is waiting for the work), much longer.
const BUDGET_WAITED = 40;  // ms

export interface Slices {
  // Whether the work has had its moment (and should await `next`).
  due(): boolean;
  // Waits for the next frame to be drawn; the work's next moment starts then.
  next(): Promise<void>;
  // The work's own time so far, and how many moments it took (for the load's marks).
  readonly busy: number;
  readonly count: number;
}

// (`waited`: whether someone is waiting for the work, asked as it goes.)
export function slices(waited?: () => boolean): Slices {
  let from = performance.now(), budget = 4, busy = 0, count = 1, frameWas = 0, beat = Infinity, wait = false;
  const channel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
  const queued: (() => void)[] = [];
  if (channel) channel.port1.onmessage = () => queued.shift()?.();
  // (Just after a frame: a message posted from the frame's own callback is taken once that frame is drawn.)
  const soon = (go: () => void) => { if (channel) { queued.push(go); channel.port2.postMessage(0); } else window.setTimeout(go, 0); };
  return {
    due: () => performance.now() - from >= (wait ? BUDGET_WAITED : budget),
    next: () => new Promise<void>((go) => {
      busy += performance.now() - from;
      count++;
      // (Whether anyone is waiting: asked once a moment.)
      const after = () => { wait = waited?.() ?? false; from = performance.now(); go(); };
      // (A page in a tab not shown is given no frames: the work goes on without them.)
      if (typeof document !== 'undefined' && document.hidden) { soon(after); return; }
      window.requestAnimationFrame((now) => {
        const took = frameWas ? now - frameWas : 0;
        frameWas = now;
        if (took) beat = Math.min(beat, took);
        if (took && beat < 100) {
          const most = Math.max(BUDGET_LEAST, Math.min(BUDGET_MOST, beat * SHARE));
          budget = took > beat * 1.5 ? Math.max(BUDGET_LEAST, budget * 0.6) : Math.min(most, budget + 0.5);
        }
        soon(after);
      });
    }),
    get busy() { return busy + performance.now() - from; },
    get count() { return count; },
  };
}
