// How much the world's drawing asks of the graphics card, chosen to keep it smooth: four tiers, and a governor
// that watches how long frames take. What it wants is a smooth 60 frames a second (a frame in about 16.7 ms),
// whatever the screen's own refresh: a quick screen (144 or 167 times a second) leaves the same budget, not a
// smaller one. It steps down a tier only on real slowness that lasts (two windows of a second or so running);
// it steps up as readily, after two easy ones; and a step up that turns out too much is taken back and not
// tried again for a good while (longer each time), so it never see-saws.
//
//   ultra   up to 1.5 screen pixels a CSS pixel, 4 samples a pixel (8 where the picture is small enough),
//           plain soft shadows (9 reads), depth of field, the night's glow at 4 sizes
//           (where a computer with a graphics card of its own starts). (No tier draws at 2 screen pixels a CSS pixel,
//           or with shadows that widen away from what casts them: those cost some three times as much a frame. On a
//           2x screen, such as a laptop's Retina screen, every tier draws the world at 1, each of its pixels shown
//           as 2 by 2 of the screen's (see pixelRatio); the words and screens over it stay at the screen's own.)
//   high    the same with 4 samples (where any other computer starts)
//   medium  up to 1.5 screen pixels a CSS pixel (see pixelRatio), 4 samples, plain soft shadows (9 reads), no depth of field,
//           the glow at 4 sizes (the same glow: only the lean tier has none)
//   lean    a phone's: up to 1.5, 2 samples, a smaller shadow map, plain soft shadows, nothing else
//   light   lean, drawn at most 30 times a second: for a computer that cannot keep up even with lean (a laptop
//           whose graphics are built in, busy with other work); smooth and steady rather than quick and uneven
//
// Where it starts: at the top on a graphics card of its own; on a Mac's own graphics, medium; on a computer whose
// graphics are built in (most office laptops) or unknown, lean; and up from there in a few seconds if frames are
// easy. (The page opens with the world dimmed behind its headline, where the tiers look alike and a change is
// shown at once: a laptop starts light, so its first seconds are smooth, and has found its level by the time the
// reader scrolls to the world.) On real slowness it does not wait: frames under about 27 a second (or a card busy for more than a frame's
// worth) step it down after a single second, by two tiers when very slow, and that change is shown at once, not
// kept for a moment the camera moves (a lag the reader is sitting through is worse than one change of sharpness).
//
// The frame's cost is taken from the graphics card's own clock where it tells it (EXT_disjoint_timer_query);
// where it does not, from how often frames come (the page says when it draws only every other refresh, so that
// is not mistaken for a slow frame), and there a step up is a trial: kept if frames still come on time. What
// never counts: the first seconds (programs compile, the page settles), a stall (a hidden tab, a long task: any
// gap of a second or more, and the moment after it), and the frames just after a change of tier. What a change
// shows waits for a moment the picture is covered or the camera is moving (`pending`; scene.ts), except the
// depth of field, the glow and the shadow's softness, which fade (post.ts, scene.ts): nothing changes from one
// frame to the next where the reader looks. Until it is shown, nothing more is decided.
//
// To try a tier: ?quality=ultra|high|medium|lean|light on the page holds it there.
import { nameCard } from '../../../lib/card';

export type TierName = 'ultra' | 'high' | 'medium' | 'lean' | 'light';
export interface Tier {
  name: TierName;
  dpr: number;            // the most screen pixels to a CSS pixel
  samples: number;        // anti-aliasing samples a pixel
  taps: number;           // the shadow's grid of reads, on a side
  pcss: boolean;          // shadows softer away from what casts them
  radius: number;         // the spacing of the shadow's reads, in its pixels (without pcss)
  dof: boolean;
  bloomMips: number;
  map: number;            // the sun's shadow map, on a side
  half?: boolean;         // drawn at most 30 times a second
}
export const TIERS: Record<TierName, Tier> = {
  ultra: { name: 'ultra', dpr: 1.5, samples: 8, taps: 3, pcss: false, radius: 1.4, dof: true, bloomMips: 4, map: 2048 },
  high: { name: 'high', dpr: 1.5, samples: 4, taps: 3, pcss: false, radius: 1.4, dof: true, bloomMips: 4, map: 2048 },
  medium: { name: 'medium', dpr: 1.5, samples: 4, taps: 3, pcss: false, radius: 1.4, dof: false, bloomMips: 4, map: 2048 },
  lean: { name: 'lean', dpr: 1.5, samples: 2, taps: 3, pcss: false, radius: 1.1, dof: false, bloomMips: 0, map: 1024 },
  light: { name: 'light', dpr: 1.5, samples: 2, taps: 3, pcss: false, radius: 1.1, dof: false, bloomMips: 0, map: 1024, half: true },
};
const ORDER: TierName[] = ['light', 'lean', 'medium', 'high', 'ultra'];

// The drawing's own pixels to a CSS pixel, for a screen of `dpr` and a picture `area` CSS pixels large: the
// screen's ratio divided by a whole number, so that each pixel drawn is shown as a whole block of the screen's
// (1 by 1, 2 by 2...) and a camera moving by whole pixels of the drawing moves by whole pixels of the screen too:
// nothing is resampled at a new phase from one frame to the next, and edges never crawl as it glides. As many as
// the tier allows (a 3x phone on a tier of 1.5: 1.5; a 2x laptop on 2: 2). A screen of 2 or less that a tier of
// 1.5 would have to halve is drawn at its own ratio instead where the picture is small (a phone's), with fewer
// samples to pay for it (see samplesAt); a larger one (a laptop's) is halved.
const RAISE_MAX = 2.6e6;
export function pixelRatio(dpr: number, t: Tier, area: number): number {
  if (!(dpr > 0)) return 1;
  if (dpr <= t.dpr) return dpr;
  if (dpr <= 2 && t.dpr >= 1.5 && area * dpr * dpr <= RAISE_MAX) return dpr;
  return dpr / Math.ceil(dpr / t.dpr - 1e-6);
}
// Its samples a pixel: the tier's, or 2 where its ratio was raised above the tier's; and 4 at the most where
// the picture is large (eight only where it is small enough for them to be cheap). At two of the screen's pixels
// or more to a CSS pixel (a laptop's Retina screen, a 4K monitor at 200%), 2: each CSS pixel is already four
// pixels drawn, eight samples in all, and 4 a pixel look no smoother there, while costing twice the memory (the
// largest single thing the page asks of the card: some 90 MB on a 13-inch laptop) and twice the work.
export function samplesAt(ratio: number, t: Tier, area: number): number {
  const s = ratio > t.dpr ? Math.min(2, t.samples) : t.samples;
  if (ratio >= 2) return Math.min(2, s);
  return s > 4 && area * ratio * ratio > 4.2e6 ? 4 : s;
}

interface Timer {
  gl: WebGL2RenderingContext;
  ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
  free: WebGLQuery[];
  busy: WebGLQuery[];
  open: WebGLQuery | null;
}

// The budget: a frame of a smooth 60 a second, ms.
export const BUDGET = 1000 / 60;
// With the card's clock, a window is slow when its slow end (the 90th percentile of its frames' costs) is over
// this share of the budget (the rest is the page's own work and the browser's), and easy under this one.
const SLOW_COST = 0.72, EASY_COST = 0.42;
// Without it, by how often frames come: slow when a tenth of them took more than a frame and a fifth of the
// budget (under 50 a second); easy when they come on time.
const SLOW_GAP = 1.2, EASY_GAP = 1.08;
// Really slow, and stepped down at once (after one window, shown without waiting): three frames in four, with the
// card's clock, busy for more than this share of a frame; without it, this many budgets apart (under about 27 a
// second). Two tiers at once past the second of each.
const SEVERE_COST = [1.1, 1.8], SEVERE_GAP = [2.2, 3.2];
// How long a window is (ms) and the fewest frames in one; how many slow windows running step down, and how many
// easy ones step up.
const WINDOW = 1000, FRAMES = 20, DOWN_AFTER = 2, UP_AFTER = 2;
// What never counts: the first moments (ms), a gap this long (ms: the page hidden or stalled) and the moment after
// it, and the moment after a change of tier is shown.
const WARM = 1200, STALL = 1000, AFTER_STALL = 600, AFTER_CHANGE = 700;
// A step up taken back is not tried again for this long (ms), twice as long each time, and after this many never.
const RETRY = 30000, RETRIES = 3;

// Where it starts on a computer: at the top if the graphics card is one of its own (as its name tells), medium on
// a Mac's own (it does well, but the lighter Macs warm up), and lean where the graphics are built in, the name is
// not told, or there is none (the drawing done by the processor). It moves from there by what it measures.
export function startTier(card: string): TierName {
  const c = card.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(c)) return 'lean';
  if (/nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|\barc\b/.test(c)) return 'ultra';
  if (/apple m\d|apple gpu/.test(c)) return 'medium';
  return 'lean';
}

export class Governor {
  tier: Tier;
  // A change waiting for a moment it will not be seen (the picture's size and samples, the shadow's map and reads).
  pending: Tier | null = null;
  // Whether that change is to be shown at once (a step down on real slowness), not kept for a moment it is not seen.
  urgent = false;
  // Whether it may step up now. On a graphics card of its own, always; otherwise only while the page has the world
  // covered (behind its opening), where a change costs nothing to see: a step up on a laptop's screen makes the
  // picture's layers again at a higher density, a moment's hitch, and one tried in the middle of the drive (and
  // taken back if it was too much) was a stall the reader saw. Down there, it only steps down. (Set each frame by
  // the scene.)
  climb = true;
  private readonly ownCard: boolean;
  private readonly fixed: boolean;
  private readonly top: number;
  private readonly timer: Timer | null;
  private born = 0;
  private last = 0;
  private quiet = 0;                                   // nothing counts until this time (ms)
  private since = 0;                                   // when this window began
  private readonly cost = new Float32Array(240);       // this window's frame costs, ms
  private costN = 0;
  private slow = 0;                                    // slow windows running
  private easy = 0;                                    // easy windows running
  private waited = false;                              // a change was waiting to be shown last frame
  private tried = -1;                                  // the tier last stepped up to (its place in ORDER), on trial
  private readonly failed = [0, 0, 0, 0, 0];           // how often a step up to each tier was taken back
  private readonly barred = [0, 0, 0, 0, 0];           // and until when it is not tried again (ms)

  // (`card`: the graphics card's name, if the caller knows it; asked of the drawing otherwise.)
  constructor(gl: WebGL2RenderingContext | WebGLRenderingContext | null, opts: { lean: boolean; want?: string | null; card?: string }) {
    const want = opts.want && opts.want in TIERS ? (opts.want as TierName) : null;
    this.fixed = !!want;
    let card = opts.card ?? '';
    if (gl && opts.card === undefined) {
      const info = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
      if (info) { card = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? ''); nameCard(card); }
    }
    this.ownCard = startTier(card) === 'ultra';
    this.tier = TIERS[want ?? (opts.lean ? 'lean' : startTier(card))];
    // (A phone stays lean.)
    this.top = ORDER.indexOf(opts.lean && !want ? 'lean' : 'ultra');
    let timer: Timer | null = null;
    if (gl && 'createQuery' in gl) {
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer['ext'] | null;
      if (ext) timer = { gl, ext, free: [gl.createQuery(), gl.createQuery(), gl.createQuery(), gl.createQuery()].filter((q): q is WebGLQuery => !!q), busy: [], open: null };
    }
    this.timer = timer;
  }

  get measuring() { return !this.fixed; }

  // Around the frame's drawing: the graphics card's clock, where there is one.
  begin() {
    const t = this.timer;
    if (!t || this.fixed || t.open || !t.free.length) return;
    t.open = t.free.pop() ?? null;
    if (t.open) t.gl.beginQuery(t.ext.TIME_ELAPSED_EXT, t.open);
  }
  end() {
    const t = this.timer;
    if (!t || !t.open) return;
    t.gl.endQuery(t.ext.TIME_ELAPSED_EXT);
    t.busy.push(t.open);
    t.open = null;
  }

  // Each frame, before it is drawn. `every`: how many of the screen's refreshes the page draws one frame in (2
  // while it draws every other one: a still camera on a quick screen, the world behind the page's opening).
  // Returns true when the tier changed (what it shows through `pending`).
  frame(now: number, every = 1): boolean {
    if (this.fixed) return false;
    if (!this.born) this.born = now;
    const dt = this.last ? now - this.last : 0;
    this.last = now;
    // (What the card's clock has ready is always taken in, so its queries never run out.)
    const t = this.timer;
    let n = this.costN;
    if (t) {
      const disjoint = t.gl.getParameter(t.ext.GPU_DISJOINT_EXT);
      while (t.busy.length) {
        const q = t.busy[0];
        if (!t.gl.getQueryParameter(q, t.gl.QUERY_RESULT_AVAILABLE)) break;
        const ns = t.gl.getQueryParameter(q, t.gl.QUERY_RESULT) as number;
        t.busy.shift();
        t.free.push(q);
        if (!disjoint && n < this.cost.length) this.cost[n++] = ns / 1e6;
      }
    } else if (dt > 0 && n < this.cost.length) this.cost[n++] = dt / Math.max(1, every);
    // A long gap is the page resting, hidden or stalled, not a slow frame; nor does the moment after it count.
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (!dt || dt >= STALL || hidden) { this.quiet = Math.max(this.quiet, now + AFTER_STALL); return this.restart(now); }
    // A change of tier waiting to be shown: nothing is judged until it is, and for a moment after.
    if (this.pending) { this.waited = true; return this.restart(now); }
    if (this.waited) { this.waited = false; this.quiet = Math.max(this.quiet, now + AFTER_CHANGE); }
    if (now - this.born < WARM || now < this.quiet) return this.restart(now);
    this.costN = n;
    if (now - this.since < WINDOW || n < FRAMES) return false;
    // A window's worth: its slow end (the 90th percentile).
    const costs = Array.from(this.cost.subarray(0, n)).sort((a, b) => a - b);
    const p90 = costs[Math.floor(n * 0.9)];
    // (And its quick end, the 25th percentile: slow even there, three frames in four, is real slowness, never a
    // hitch.)
    const p25 = costs[Math.floor(n * 0.25)];
    // (And its middle: a step down for slowness short of real slowness waits until half of a window's frames are
    // slow, so that a hitch across the end of one window and the start of the next is never taken for it.)
    const p50 = costs[Math.floor(n * 0.5)];
    this.restart(now);
    const at = ORDER.indexOf(this.tier.name);
    if (p90 > BUDGET * (t ? SLOW_COST : SLOW_GAP)) {
      this.easy = 0;
      // (A step up that was too much is taken back at once, and not tried again for a while.)
      const trial = at === this.tried;
      const severe = t ? SEVERE_COST : SEVERE_GAP;
      const steps = p25 > BUDGET * severe[1] ? 2 : p25 > BUDGET * severe[0] ? 1 : 0;
      if (!trial && !steps && (++this.slow < DOWN_AFTER || p50 <= BUDGET * (t ? SLOW_COST : SLOW_GAP))) return false;
      this.slow = 0;
      if (trial) { this.failed[at]++; this.barred[at] = now + RETRY * 2 ** (this.failed[at] - 1); }
      this.tried = -1;
      if (at === 0) return false;
      this.urgent = steps > 0;
      return this.go(ORDER[Math.max(0, at - Math.max(1, steps))]);
    }
    this.slow = 0;
    if (at === this.tried) {
      // (It has held for a while: no longer on trial.)
      if (++this.easy >= UP_AFTER) { this.tried = -1; this.easy = 0; }
      return false;
    }
    if (p90 < BUDGET * (t ? EASY_COST : EASY_GAP)) {
      const up = at + 1;
      if (++this.easy >= UP_AFTER && up <= this.top && (this.ownCard || this.climb) && this.failed[up] < RETRIES && now >= this.barred[up]) {
        this.easy = 0;
        this.tried = up;
        return this.go(ORDER[up]);
      }
    } else this.easy = 0;
    return false;
  }

  private restart(now: number) {
    this.since = now;
    this.costN = 0;
    return false;
  }

  private go(name: TierName): boolean {
    this.tier = TIERS[name];
    this.pending = this.tier;
    this.waited = true;
    return true;
  }

  dispose() {
    const t = this.timer;
    if (!t) return;
    for (const q of [...t.free, ...t.busy]) t.gl.deleteQuery(q);
  }
}
