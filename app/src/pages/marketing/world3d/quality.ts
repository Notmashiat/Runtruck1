// How much the world's drawing asks of the graphics card, chosen to keep it smooth: four tiers, and a governor
// that watches how long frames take and steps down a tier when they run long, quickly, and up again only
// rarely (once, after a long run of easy frames), so it never see-saws.
//
//   ultra   the screen's pixels up to 2 to a CSS pixel, 4 samples a pixel (8 where the picture is small enough),
//           soft shadows that widen away from what casts them, depth of field, the night's glow at 4 sizes
//   high    the same with 4 samples (where it starts on a computer)
//   medium  up to 1.5 screen pixels a CSS pixel (see pixelRatio), 4 samples, plain soft shadows (9 reads), no depth of field,
//           the glow at 4 sizes (the same glow: only the lean tier has none)
//   lean    a phone's: up to 1.5, 2 samples, a smaller shadow map, plain soft shadows, nothing else
//
// The frame's cost is taken from the graphics card's own clock where it tells it (EXT_disjoint_timer_query),
// against the screen's beat (the quickest frames lately); where it does not, from how often frames come, and
// then it only ever steps down. The first frames are not counted (programs compile, the page settles). What a
// change shows waits for a moment the picture is covered or the camera is moving (`pending`; scene.ts), except
// the depth of field, the glow and the shadow's softness, which fade (post.ts, scene.ts): nothing changes from
// one frame to the next where the reader looks.
//
// To try a tier: ?quality=ultra|high|medium|lean on the page holds it there.
export type TierName = 'ultra' | 'high' | 'medium' | 'lean';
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
}
export const TIERS: Record<TierName, Tier> = {
  ultra: { name: 'ultra', dpr: 2, samples: 8, taps: 4, pcss: true, radius: 1, dof: true, bloomMips: 4, map: 2048 },
  high: { name: 'high', dpr: 2, samples: 4, taps: 4, pcss: true, radius: 1, dof: true, bloomMips: 4, map: 2048 },
  medium: { name: 'medium', dpr: 1.5, samples: 4, taps: 3, pcss: false, radius: 1.4, dof: false, bloomMips: 4, map: 2048 },
  lean: { name: 'lean', dpr: 1.5, samples: 2, taps: 3, pcss: false, radius: 1.1, dof: false, bloomMips: 0, map: 1024 },
};
const ORDER: TierName[] = ['lean', 'medium', 'high', 'ultra'];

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
// the picture is large (eight only where it is small enough for them to be cheap).
export function samplesAt(ratio: number, t: Tier, area: number): number {
  const s = ratio > t.dpr ? Math.min(2, t.samples) : t.samples;
  return s > 4 && area * ratio * ratio > 4.2e6 ? 4 : s;
}

interface Timer {
  gl: WebGL2RenderingContext;
  ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
  free: WebGLQuery[];
  busy: WebGLQuery[];
  open: WebGLQuery | null;
}

export class Governor {
  tier: Tier;
  // A change waiting for a moment it will not be seen (the picture's size and samples, the shadow's map and reads).
  pending: Tier | null = null;
  private readonly fixed: boolean;
  private readonly top: number;
  private readonly timer: Timer | null;
  private last = 0;
  private skip = 15;
  private since = 0;
  private readonly took = new Float32Array(240);       // the intervals between frames, ms (a ring)
  private tookAt = 0;
  private tookN = 0;
  private readonly cost = new Float32Array(120);       // this window's frame costs, ms
  private costN = 0;
  private easy = 0;                                    // how long frames have been easy, ms
  private wentUp = false;

  constructor(gl: WebGL2RenderingContext | WebGLRenderingContext, opts: { lean: boolean; want?: string | null }) {
    const want = opts.want && opts.want in TIERS ? (opts.want as TierName) : null;
    this.fixed = !!want;
    this.tier = TIERS[want ?? (opts.lean ? 'lean' : 'high')];
    // (A phone stays lean.)
    this.top = ORDER.indexOf(opts.lean && !want ? 'lean' : 'ultra');
    let timer: Timer | null = null;
    if ('createQuery' in gl) {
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

  // Each frame, before it is drawn. Returns true when the tier changed (what it shows through `pending`).
  frame(now: number): boolean {
    if (this.fixed) return false;
    const dt = this.last ? now - this.last : 0;
    this.last = now;
    // (A long gap is the page resting, not a slow frame.)
    if (!dt || dt > 500) { this.since = now; this.costN = 0; return false; }
    if (this.skip > 0) { this.skip--; this.since = now; this.costN = 0; return false; }
    this.took[this.tookAt] = dt;
    this.tookAt = (this.tookAt + 1) % this.took.length;
    this.tookN = Math.min(this.took.length, this.tookN + 1);
    const t = this.timer;
    if (t) {
      const disjoint = t.gl.getParameter(t.ext.GPU_DISJOINT_EXT);
      while (t.busy.length) {
        const q = t.busy[0];
        if (!t.gl.getQueryParameter(q, t.gl.QUERY_RESULT_AVAILABLE)) break;
        const ns = t.gl.getQueryParameter(q, t.gl.QUERY_RESULT) as number;
        t.busy.shift();
        t.free.push(q);
        if (!disjoint && this.costN < this.cost.length) this.cost[this.costN++] = ns / 1e6;
      }
    } else if (this.costN < this.cost.length) this.cost[this.costN++] = dt;
    if (now - this.since < 1000 || this.costN < 20) return false;
    // A second's worth: its slow end (the 90th percentile) against the screen's beat.
    const beat = this.beat();
    const costs = Array.from(this.cost.subarray(0, this.costN)).sort((a, b) => a - b);
    const p90 = costs[Math.floor(costs.length * 0.9)];
    const span = now - this.since;
    this.since = now;
    this.costN = 0;
    const at = ORDER.indexOf(this.tier.name);
    // (Without the card's clock, a frame is slow only when it missed the beat.)
    const slow = t ? p90 > beat * 0.8 : p90 > beat * 1.3;
    if (slow) {
      this.easy = 0;
      if (at > 0) return this.go(ORDER[at - 1]);
      return false;
    }
    if (t && p90 < beat * 0.5) {
      this.easy += span;
      if (this.easy > 5000 && !this.wentUp && at < this.top) { this.wentUp = true; this.easy = 0; return this.go(ORDER[at + 1]); }
    } else this.easy = 0;
    return false;
  }

  private beat() {
    const n = this.tookN;
    if (n < 30) return 1000 / 60;
    const s = Array.from(this.took.subarray(0, n)).sort((a, b) => a - b);
    // (No screen beats slower than about 57 Hz but the rarest: frames all slower than that are slow frames.)
    return Math.min(17.5, Math.max(4, s[Math.floor(n / 10)]));
  }

  private go(name: TierName): boolean {
    this.tier = TIERS[name];
    this.pending = this.tier;
    this.skip = 15;
    return true;
  }

  dispose() {
    const t = this.timer;
    if (!t) return;
    for (const q of [...t.free, ...t.busy]) t.gl.deleteQuery(q);
  }
}
