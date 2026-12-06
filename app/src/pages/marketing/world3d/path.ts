// Paths that things drive and walk along: a road's square-cornered line made round, so that nothing ever turns
// on the spot. A path is laid out once, as points a quarter of a unit apart along its own length, each with
// the way it faces there (its yaw, radians, 0 facing +x and turning toward +y, never jumping by a turn: it is
// counted on round a loop). Where a thing is at a distance along it, and which way it faces, are read off
// those points with no allocation (alongInto), so the page can ask every frame.
//
// It also keeps how long a vehicle takes to get somewhere along it (`tau`, in the time a unit of speed takes,
// scaled so the whole path takes as long as it is long): slower round its bends, quicker on the straight. Two
// vehicles on one path with the same speed then keep the same time between them, and never close up.

export interface Pt { x: number; y: number }
export type Heading = 'x' | '-y' | 'y' | '-x';

export interface Path {
  points: Pt[];          // the square-cornered line it rounds (a loop's first point again at its end)
  length: number;        // its own length, round its bends
  loop: boolean;
  n: number;             // how many points it is laid out as
  step: number;          // how far apart they are
  xs: Float64Array; ys: Float64Array; yaws: Float64Array;
  tau: Float64Array;     // the time to each point at a unit of speed, slowing for bends
  pace: number;          // (what that time was scaled by)
}

const HEADINGS: Heading[] = ['x', 'y', '-x', '-y'];
// The nearest of the four square ways to a yaw.
export const headingOfYaw = (yaw: number): Heading => HEADINGS[(((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4)];

// How far apart a path's points are laid (world units).
const STEP = 0.25;
// How much slower vehicles go round a bend: down to this share of their speed on the tightest (a radius of
// TIGHT or less), easing into it over SLOW_OVER units either side.
const SLOWEST = 0.62, TIGHT = 7, SLOW_OVER = 14;

// A road's centre line (square corners), made round: each corner a quarter circle of `radius`, the straight
// between them; and the line moved to the right of the way it runs by `offset` (a number, or one that varies
// with the distance along the centre line: 0 at its start). Round a right turn the moved line is the
// tighter (radius - offset), round a left turn the wider. A loop starts where its first corner's bend ends.
// `radius` may differ per corner (i: the corner's index in `centre`).
// (Its bends, as distances along the centre line, for an offset that changes round them: `turn` > 0 a right turn.)
export interface BendSpan { from: number; to: number; turn: number }
export function roundPath(centre: Pt[], loop: boolean, offset: number | ((s: number, bends: BendSpan[]) => number), radius: number | ((i: number) => number) = 10, pace?: number): Path {
  const pts = centre;
  const n = pts.length;
  const off = typeof offset === 'number' ? () => offset : offset;
  const spans: { i0: number; i1: number; turn: number }[] = [];
  const rad = typeof radius === 'number' ? () => radius : radius;
  // Each corner: where the bend begins and ends, and its centre.
  interface Bend { a: Pt; b: Pt; c: Pt; r: number; from: number; turn: number }
  const unit = (p: Pt, q: Pt) => { const l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / l, y: (q.y - p.y) / l }; };
  const segLen = (i: number) => { const p = pts[i], q = pts[(i + 1) % n]; return Math.hypot(q.x - p.x, q.y - p.y); };
  const bends: (Bend | null)[] = pts.map((p, i) => {
    if (!loop && (i === 0 || i === n - 1)) return null;
    const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
    const d1 = unit(prev, p), d2 = unit(p, next);
    const cross = d1.x * d2.y - d1.y * d2.x, dot = d1.x * d2.x + d1.y * d2.y;
    const turn = Math.atan2(cross, dot);
    if (Math.abs(turn) < 1e-6) return null;
    // (No more of either stretch than half of it, so two bends never overlap.)
    const t0 = Math.tan(Math.abs(turn) / 2);
    const r = Math.min(rad(i), (0.5 * segLen((i - 1 + n) % n)) / t0, (0.5 * segLen(i)) / t0);
    const k = r * t0;
    const a = { x: p.x - d1.x * k, y: p.y - d1.y * k }, b = { x: p.x + d2.x * k, y: p.y + d2.y * k };
    // (The centre is to the right of the way for a right turn, (−d.y, d.x), and to the left for a left one.)
    const side = Math.sign(cross);
    const c = { x: a.x - d1.y * r * side, y: a.y + d1.x * r * side };
    return { a, b, c, r, from: Math.atan2(a.y - c.y, a.x - c.x), turn };
  });
  // The centre line, finely: x, y, its way (yaw), and how far along it is.
  const cx: number[] = [], cy: number[] = [], cyaw: number[] = [];
  const push = (x: number, y: number, yaw: number) => { cx.push(x); cy.push(y); cyaw.push(yaw); };
  const straight = (p: Pt, q: Pt) => {
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (l < 1e-9) return;
    const yaw = Math.atan2(q.y - p.y, q.x - p.x);
    const k = Math.max(1, Math.ceil(l / 0.5));
    for (let j = 0; j < k; j++) push(p.x + ((q.x - p.x) * j) / k, p.y + ((q.y - p.y) * j) / k, yaw);
  };
  const arc = (bd: Bend) => {
    spans.push({ i0: cx.length, i1: 0, turn: bd.turn });
    const k = Math.max(4, Math.ceil((bd.r * Math.abs(bd.turn)) / 0.1));
    for (let j = 0; j < k; j++) {
      const t = bd.from + (bd.turn * j) / k;
      push(bd.c.x + bd.r * Math.cos(t), bd.c.y + bd.r * Math.sin(t), t + (Math.sign(bd.turn) * Math.PI) / 2);
    }
    spans[spans.length - 1].i1 = cx.length;
  };
  const startOf = (i: number) => bends[i]?.b ?? pts[i];
  const endOf = (i: number) => bends[i]?.a ?? pts[i];
  if (loop) {
    for (let i = 0; i < n; i++) {
      straight(startOf(i), endOf((i + 1) % n));
      const bd = bends[(i + 1) % n];
      if (bd) arc(bd);
    }
    push(cx[0], cy[0], cyaw[0]);
  } else {
    for (let i = 0; i < n - 1; i++) {
      straight(startOf(i), endOf(i + 1));
      const bd = bends[i + 1];
      if (bd) arc(bd);
    }
    const last = pts[n - 1], before = pts[n - 2];
    push(last.x, last.y, Math.atan2(last.y - before.y, last.x - before.x));
  }
  // Moved to its right, by the offset at each place along the centre line.
  const m = cx.length;
  const ox = new Float64Array(m), oy = new Float64Array(m), sc = new Float64Array(m);
  for (let i = 1; i < m; i++) sc[i] = sc[i - 1] + Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1]);
  const bendSpans: BendSpan[] = spans.map((b) => ({ from: sc[b.i0], to: sc[Math.min(m - 1, b.i1)], turn: b.turn }));
  for (let i = 0; i < m; i++) {
    const o = off(sc[i], bendSpans);
    ox[i] = cx[i] - Math.sin(cyaw[i]) * o;
    oy[i] = cy[i] + Math.cos(cyaw[i]) * o;
  }
  // Laid out again, evenly along its own length.
  const run = new Float64Array(m);
  for (let i = 1; i < m; i++) run[i] = run[i - 1] + Math.hypot(ox[i] - ox[i - 1], oy[i] - oy[i - 1]);
  const length = run[m - 1];
  const count = Math.max(2, Math.ceil(length / STEP) + 1);
  const step = length / (count - 1);
  const xs = new Float64Array(count), ys = new Float64Array(count), yaws = new Float64Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const d = i * step;
    while (j < m - 2 && run[j + 1] < d) j++;
    const span = run[j + 1] - run[j] || 1, t = Math.min(1, Math.max(0, (d - run[j]) / span));
    xs[i] = ox[j] + (ox[j + 1] - ox[j]) * t;
    ys[i] = oy[j] + (oy[j + 1] - oy[j]) * t;
  }
  if (loop) { xs[count - 1] = xs[0]; ys[count - 1] = ys[0]; }
  // Its way at each point, from the points either side, counted on without jumps.
  for (let i = 0; i < count; i++) {
    const a = i > 0 ? i - 1 : loop ? count - 2 : 0, b = i < count - 1 ? i + 1 : loop ? 1 : count - 1;
    let yaw = Math.atan2(ys[b] - ys[a], xs[b] - xs[a]);
    if (i) { const was = yaws[i - 1]; yaw += Math.round((was - yaw) / (2 * Math.PI)) * 2 * Math.PI; }
    yaws[i] = yaw;
  }
  // How slow round its bends: how sharply it turns at each point, eased either side.
  const bendAt = new Float64Array(count);
  for (let i = 0; i < count - 1; i++) bendAt[i] = Math.min(1, (Math.abs(yaws[i + 1] - yaws[i]) / step) * TIGHT);
  bendAt[count - 1] = loop ? bendAt[0] : bendAt[count - 2];
  const reach = Math.round(SLOW_OVER / step);
  const eased = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let best = 0;
    for (let k = -reach; k <= reach; k++) {
      let q = i + k;
      if (loop) q = ((q % (count - 1)) + (count - 1)) % (count - 1);
      else if (q < 0 || q >= count) continue;
      const fall = 1 - Math.abs(k) / (reach + 1);
      best = Math.max(best, bendAt[q] * fall * fall * (3 - 2 * fall));
    }
    eased[i] = best;
  }
  const tau = new Float64Array(count);
  for (let i = 1; i < count; i++) tau[i] = tau[i - 1] + step / (1 - (1 - SLOWEST) * 0.5 * (eased[i] + eased[i - 1]));
  // (Scaled so the whole path takes as long as it is long: a speed is then its average. Or by `pace`, to go
  // at the same pace as another path where they run together.)
  const scale = pace ?? length / tau[count - 1];
  for (let i = 1; i < count; i++) tau[i] *= scale;
  const corners = loop ? [...pts, pts[0]] : pts.slice();
  return { points: corners, length, loop, n: count, step, xs, ys, yaws, tau, pace: scale };
}

// (A distance along a path: round a loop it wraps, along a path that ends it stops at the ends.)
const clampTo = (route: Path, distance: number) => (route.loop ? ((distance % route.length) + route.length) % route.length : Math.min(Math.max(distance, 0), route.length));

// Where on a path a distance falls, and which way it faces there, into `out` (no allocation).
export interface Place { x: number; y: number; yaw: number }
export function alongInto(route: Path, distance: number, out: Place): Place {
  const d = clampTo(route, distance);
  const f = d / route.step;
  const i = Math.min(route.n - 2, Math.max(0, Math.floor(f))), t = f - i;
  out.x = route.xs[i] + (route.xs[i + 1] - route.xs[i]) * t;
  out.y = route.ys[i] + (route.ys[i + 1] - route.ys[i]) * t;
  out.yaw = route.yaws[i] + (route.yaws[i + 1] - route.yaws[i]) * t;
  return out;
}

// The same, as a new object, with the square way nearest its yaw (or the other way, for something driving
// it backwards).
export function along(route: Path, distance: number, backwards = false): { at: Pt; heading: Heading; yaw: number } {
  const p = alongInto(route, distance, { x: 0, y: 0, yaw: 0 });
  const yaw = backwards ? p.yaw + Math.PI : p.yaw;
  return { at: { x: p.x, y: p.y }, heading: headingOfYaw(yaw), yaw };
}

// How far along a path its nearest point to `p` is.
export function distanceTo(route: Path, p: Pt): number {
  let best = Infinity, at = 0;
  for (let i = 0; i < route.n - 1; i++) {
    const ax = route.xs[i], ay = route.ys[i], bx = route.xs[i + 1], by = route.ys[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.y - ay) * dy) / l2)) : 0;
    const qx = ax + dx * t - p.x, qy = ay + dy * t - p.y, dist = qx * qx + qy * qy;
    if (dist < best) { best = dist; at = (i + t) * route.step; }
  }
  return at;
}

// How far along a path a vehicle is, `time` after it set off from its start at a unit of speed (time in the
// path's own `tau`, which runs as long as the path is long; round a loop it wraps).
export function distanceAtTime(route: Path, time: number): number {
  const total = route.tau[route.n - 1];
  const t = route.loop ? ((time % total) + total) % total : Math.min(Math.max(time, 0), total);
  let lo = 0, hi = route.n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (route.tau[mid] <= t) lo = mid; else hi = mid; }
  const span = route.tau[hi] - route.tau[lo] || 1;
  return (lo + (t - route.tau[lo]) / span) * route.step;
}
// And the time it is at a distance (the other way round).
export function timeAtDistance(route: Path, distance: number): number {
  const d = clampTo(route, distance), f = d / route.step;
  const i = Math.min(route.n - 2, Math.floor(f));
  return route.tau[i] + (route.tau[i + 1] - route.tau[i]) * (f - i);
}

// Smoothstep.
export const smooth = (t: number) => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return k * k * (3 - 2 * k); };
