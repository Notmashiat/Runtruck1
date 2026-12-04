// Day to night and back, as ink: when the theme is switched, the new one
// floods out from the switch like ink spreading through water, with fingers
// running ahead, droplets landing before the front, and a few islands of
// the old theme left behind that shrink away, until it covers the page.
//
// How: the browser's View Transitions API keeps a picture of the page as it
// was (the old theme) over the page as it now is (the new one); the new one
// is shown through a clip-path that grows as an ink blot. The blot's shape
// for each moment is worked out here as an SVG path (inkFrames), every frame
// with the same commands so the browser can morph smoothly from one to the
// next, and is played with the Web Animations API. No browser support, or
// reduced motion: the theme simply changes.

import { prefersReducedMotion } from './scrollFx';

export interface Point { x: number; y: number }

// A repeatable random sequence, so a given seed draws the same blot.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// A closed curve through the points: quadratic segments between their
// midpoints, so the edge is soft rather than a polygon's.
function curve(points: Point[]): string {
  const n = points.length;
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(points[n - 1], points[0]);
  let d = `M${r1(start.x)} ${r1(start.y)}`;
  for (let i = 0; i < n; i++) {
    const p = points[i], m = mid(p, points[(i + 1) % n]);
    d += `Q${r1(p.x)} ${r1(p.y)} ${r1(m.x)} ${r1(m.y)}`;
  }
  return `${d}Z`;
}

// A torn, uneven blot of ink (or a hole in it) round `c`: its radius
// wavers, and it is drawn out along `along` (radians), the way the flow
// stretches a splash into a streak.
interface Splash { c: Point; along: number; stretch: number; waver: number[] }
const blot = (sp: Splash, radius: number, count: number, clockwise: boolean): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const a = ((clockwise ? i : -i) / count) * Math.PI * 2;
    const r = radius * (1 + sp.waver[0] * Math.sin(2 * a + sp.waver[1]) + sp.waver[2] * Math.sin(3 * a + sp.waver[3]) + 0.08 * Math.sin(5 * a + sp.waver[1]));
    const u = Math.cos(a) * r * sp.stretch, v = Math.sin(a) * r;
    return { x: sp.c.x + u * Math.cos(sp.along) - v * Math.sin(sp.along), y: sp.c.y + u * Math.sin(sp.along) + v * Math.cos(sp.along) };
  });

const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const smooth = (n: number) => { const k = clamp01(n); return k * k * (3 - 2 * k); };

export const INK_FRAMES = 20;
const EDGE = 150; // points round the blot's edge
const DROPS = 14;
const ISLANDS = 6;
const DROP_POINTS = 12;
const ISLAND_POINTS = 16;

// The blot's outline at each of INK_FRAMES moments, as clip-path values for
// a page `width` × `height`, spreading from `origin`.
export function inkFrames(origin: Point, width: number, height: number, seed = 7): string[] {
  const rand = seeded(seed);
  // Far enough to cover the furthest corner, with the edge's wobble to spare.
  const far = Math.max(...[[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => Math.hypot(x - origin.x, y - origin.y)));

  // The edge's wobble: waves of several sizes round the blot, drifting as it
  // grows, so the front is never a circle.
  const waves = [3, 5, 8, 13, 21, 34].map((n, i) => ({ n, amp: [0.16, 0.11, 0.08, 0.055, 0.04, 0.03][i], phase: rand() * Math.PI * 2, drift: (rand() - 0.5) * 3 }));
  // Fingers of ink that run ahead of the front, then are caught up.
  const fingers = Array.from({ length: 9 }, () => ({ at: rand() * Math.PI * 2, width: 0.05 + rand() * 0.09, reach: 0.18 + rand() * 0.3, peak: 0.25 + rand() * 0.4 }));
  const splash = (a: number, d: number, stretch: number): Splash => ({
    c: { x: origin.x + Math.cos(a) * d, y: origin.y + Math.sin(a) * d },
    along: a + (rand() - 0.5) * 0.6, stretch,
    waver: [0.18 + rand() * 0.2, rand() * 6.3, 0.1 + rand() * 0.15, rand() * 6.3],
  });
  // Droplets that land ahead of the front, near the fingers.
  const drops = Array.from({ length: DROPS }, (_, i) => {
    const f = fingers[i % fingers.length];
    const a = f.at + (rand() - 0.5) * 0.35;
    const d = far * (0.25 + rand() * 0.75);
    return { sp: splash(a, d, 1 + rand() * 0.8), d, size: 5 + rand() * 20 };
  });
  // Torn streaks of the old theme left inside the ink, shrinking away.
  const islands = Array.from({ length: ISLANDS }, () => {
    const a = rand() * Math.PI * 2;
    const d = far * (0.4 + rand() * 0.45);
    return { sp: splash(a, d, 1.8 + rand() * 1.4), d, size: 14 + rand() * 30 };
  });

  return Array.from({ length: INK_FRAMES }, (_, k) => {
    const t = k / (INK_FRAMES - 1);
    // Quick to spread, slow to fill the last corners.
    const reach = far * 1.12 * (1 - (1 - t ** 1.35) ** 2);
    const last = k === INK_FRAMES - 1;

    const edge = Array.from({ length: EDGE }, (_, i) => {
      const a = (i / EDGE) * Math.PI * 2;
      let wobble = 0;
      for (const w of waves) wobble += w.amp * Math.sin(w.n * a + w.phase + w.drift * t);
      let ahead = 0;
      for (const f of fingers) {
        const gap = Math.atan2(Math.sin(a - f.at), Math.cos(a - f.at));
        ahead += f.reach * Math.exp(-((gap / f.width) ** 2)) * Math.sin(Math.PI * clamp01(t / (f.peak * 1.6)));
      }
      const r = last ? far * 2 : Math.max(0, reach * (1 + wobble * 0.55) + far * ahead * (1 - t) * 0.9);
      return { x: origin.x + Math.cos(a) * r, y: origin.y + Math.sin(a) * r };
    });

    // A droplet lands just before the front reaches it and stays.
    const dropRings = drops.map((dp) => {
      const size = last ? 0 : dp.size * smooth((reach - (dp.d - far * 0.16)) / (far * 0.08));
      return blot(dp.sp, size, DROP_POINTS, true);
    });
    // An island opens once even the front's deepest dip is past it, then
    // closes; drawn the other way round, so it cuts the ink rather than
    // adding to it.
    const islandRings = islands.map((is) => {
      const behind = (reach * 0.72 - is.d - is.size * 2.4) / far;
      const open = behind > 0 ? Math.sin(Math.PI * clamp01(behind / 0.3)) : 0;
      return blot(is.sp, last ? 0 : is.size * open, ISLAND_POINTS, false);
    });

    return `path(nonzero, "${[curve(edge), ...dropRings.map(curve), ...islandRings.map(curve)].join(' ')}")`;
  });
}

export const INK_DURATION = 1700;

type Transitioning = Document & { startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> } };

// Switch the theme (`change`, which must update the page synchronously) as
// ink spreading from `origin`.
export function inkSwitch(origin: Point, change: () => void): void {
  const doc = document as Transitioning;
  if (!doc.startViewTransition || prefersReducedMotion()) {
    change();
    return;
  }
  const root = document.documentElement;
  root.classList.add('ink-switching');
  const vt = doc.startViewTransition(change);
  vt.ready.then(() => {
    const frames = inkFrames(origin, window.innerWidth, window.innerHeight, Math.floor(Math.random() * 1e9));
    root.animate(
      { clipPath: frames },
      { duration: INK_DURATION, easing: 'linear', pseudoElement: '::view-transition-new(root)' }, // the frames ease themselves
    );
  }).catch(() => { /* skipped: the theme has changed all the same */ });
  vt.finished.finally(() => root.classList.remove('ink-switching'));
}
