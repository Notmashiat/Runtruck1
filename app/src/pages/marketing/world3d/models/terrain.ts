// The lie of the land on a mountain: how high its ground is at any point, as a smooth surface that rises from
// the plain at the edge of the mountain's ground, rolls up over the shoulders its tiers mark out, and comes to a
// peak. The world's model (miniature.ts) asks it where the trees on a mountain stand; the mountain's drawer
// (nature.ts) asks it for the surface it draws. Both ask the same question of the same tiers, so a tree always
// stands on the ground it is drawn on.
//
// Plain arithmetic, nothing of the 3D drawing's: the world's model uses it too.

// A tier of a mountain, lowest first: its ground (x, y, w, d) as the world's model has it.
export interface Tier { x: number; y: number; w: number; d: number }

// How high each tier lifts the ground, and how high the peak rises above the tier below it.
const RISE = 8, PEAK = 14;
// How far below the plain the surface lies at the very edge of the mountain's ground: the plain covers it
// there, so the mountain comes up out of the ground on a line of its own a little inside its edge, never
// lying in the plain's own height (where the two would fight over which shows).
export const SINK = 0.6;

// A number from 0 to 1 that depends only on a whole-numbered point (and a seed).
const lattice = (i: number, j: number, k: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
// Smooth noise, 0 to 1: the lattice's numbers eased between whole points.
export function noise(x: number, y: number, k = 0): number {
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = lattice(i, j, k), b = lattice(i + 1, j, k), c = lattice(i, j + 1, k), d = lattice(i + 1, j + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const smooth = (a: number, b: number, t: number) => {
  const s = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return s * s * (3 - 2 * s);
};

// How far inside a rectangle with rounded corners a point is (less than 0: outside it).
function inside(r: Tier, round: number, x: number, y: number): number {
  const hx = r.w / 2 - round, hy = r.d / 2 - round;
  const dx = Math.abs(x - (r.x + r.w / 2)) - hx, dy = Math.abs(y - (r.y + r.d / 2)) - hy;
  const ox = Math.max(dx, 0), oy = Math.max(dy, 0), out = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(dx, dy), 0);
  return round - out;
}

// How far in from the mountain's foot a point is: the footprint's rounded rectangle, its line wandering in from
// it by up to FOOT_IN (never out past it, onto the plain's roads), so the foot is no ruled curve.
const FOOT_IN = 7;
const footOf = (t: Terrain, x: number, y: number) => inside(t.tiers[0], t.rounds[0], x, y) - noise(x / 23, y / 23, 11) * FOOT_IN;

// A mountain made ready to be asked about: its tiers, how far apart each tier's outline is from the next one's,
// and where its peak is.
export interface Terrain {
  tiers: Tier[];
  rounds: number[];   // each tier's corner radius
  gaps: number[];     // how far in from each tier's outline the next one's lies (for the top tier, its peak)
  height: number;     // how high its peak rises
  top: number;        // the highest the ground could be
  cx: number; cy: number;   // the middle of its crest, in plan
  along: boolean;     // its crest runs along y (else along x)
  half: number;       // and half its length
}

export function terrainOf(tiers: Tier[]): Terrain {
  const n = tiers.length;
  const gap = (a: Tier, b: Tier) => Math.min(b.x - a.x, b.y - a.y, a.x + a.w - b.x - b.w, a.y + a.d - b.y - b.d);
  const rounds = tiers.map((t) => Math.min(t.w, t.d) * 0.42);
  const gaps = tiers.map((t, i) => (i < n - 1 ? Math.max(2, gap(t, tiers[i + 1])) : Math.min(t.w, t.d) * 0.5));
  const peak = tiers[n - 1], height = RISE * (n - 1) + PEAK;
  const along = peak.d > peak.w;
  return { tiers, rounds, gaps, height, top: height + 4, cx: peak.x + peak.w / 2, cy: peak.y + peak.d / 2, along, half: Math.abs(peak.d - peak.w) / 2 };
}

// How far up through its tiers a point is: 0 at the foot, 1 on the next tier's outline, and so on, to the number
// of tiers at the peak; rising evenly across each gap between two outlines (no flat shelf on a tier, no bank
// between them), the outlines wandering in and out so that no slope is a ruled curve.
function levelAt(t: Terrain, x: number, y: number): number {
  const { tiers } = t, n = tiers.length;
  const edge = footOf(t, x, y);
  if (edge <= 0) return 0;
  const wander = (noise(x / 41, y / 41, 1) - 0.5) * 12 + (noise(x / 17, y / 17, 2) - 0.5) * 4;
  let k = 0, s = edge, next = -1;
  for (let i = 1; i < n; i++) {
    const si = inside(tiers[i], t.rounds[i], x, y) + wander;
    if (si < 0) { next = si; break; }
    k = i; s = si;
  }
  // (On the top tier, rounding off to its crest: no fold along the line down its middle.)
  if (k === n - 1 && next === -1) { const f = 1 - Math.min(1, s / t.gaps[n - 1]); return n - f * f; }
  return k + s / Math.max(1e-3, s - next);
}

// How high the ground is at (x, y): 0 (well, a little under: SINK) at the edge of the mountain's ground and
// beyond it. The level through the tiers, softened (taken as the mean round a small ring, so that where one gap
// meets the next the slope bends, not breaks), lifted along a profile that eases out of the plain at the foot,
// steepens on the flanks and rounds off at the peak; then worked as weather works a mountain: ridges and
// valleys running down its flanks from the peak, broad swells across them.
const RING = 7, RING_R = 4.5;
const RX = Array.from({ length: RING }, (_, i) => Math.cos((i / RING) * Math.PI * 2) * RING_R);
const RY = Array.from({ length: RING }, (_, i) => Math.sin((i / RING) * Math.PI * 2) * RING_R);
// (Where a point is round the mountain: how far along the way round its crest, as a path round a running
// track, and how far out from the crest. Two ways of counting the way round, one starting at each end of the
// crest, so that where one comes back to its start the other has all the say.)
const ROUND_R = 20;
function aroundOf(t: Terrain, x: number, y: number): [number, number, number, number, number] {
  const ax = t.along ? y - t.cy : x - t.cx, ay = t.along ? x - t.cx : y - t.cy;
  const c = Math.max(-t.half, Math.min(t.half, ax)), qx = ax - c, out = Math.hypot(qx, ay);
  const phi = Math.atan2(ay, qx);   // -pi..pi; 0 off the crest's far end
  // (Round the far end, back along one side, round the near end and along the other, as one count; the
  // second count starts at the near end.)
  const a = (phi < 0 ? phi + Math.PI * 2 : phi) * ROUND_R + (ay >= 0 ? t.half - c : 3 * t.half + c);
  const b = (phi + Math.PI) * ROUND_R + (ay >= 0 ? 3 * t.half - c : t.half + c);
  return [a, b, Math.cos(phi / 2) ** 2, out, c];
}

export function heightAt(t: Terrain, x: number, y: number): number {
  const edge = footOf(t, x, y);
  if (edge <= 0) return -SINK;
  const n = t.tiers.length;
  const [ra, rb, wb, out, along] = aroundOf(t, x, y);
  let level = levelAt(t, x, y) * 2;
  for (let i = 0; i < RING; i++) level += levelAt(t, x + RX[i], y + RY[i]);
  level /= RING + 2;
  // Shoulders: some sides of the mountain broad and full, others drawn in.
  // (Neither these nor the ridges below on the crest itself, where its two sides' counts meet.)
  const crest = smooth(0, 8, out);
  const shoulder = ((noise(ra / 46, 3.7, 31) - 0.5) * (1 - wb) + (noise(rb / 46, 8.1, 33) - 0.5) * wb) * crest;
  const u0 = Math.min(1, level / n), u = u0 + shoulder * 0.9 * u0 * (1 - u0);
  const ease = u * u * (3 - 2 * u);
  let h = t.height * Math.pow(ease, 1.15);
  // (A long crest rises to a summit and dips to saddles along its length, not one level line.)
  h *= 1 + (noise(along / 17 + 4.2, 1.9, 35) - 0.55) * 0.3 * u * u * u;
  // (The foot: whatever else the surface does, it comes up out of the plain gently.)
  const foot = smooth(0, 14, edge);
  // Ridges and valleys running down the flanks: a pattern stretched along the way down, its crests rounded and
  // its valleys broad, deepest on the middle of the flanks and fading out toward the top and the foot.
  const warp = (noise(x / 21, y / 21, 22) - 0.5) * 1.2;
  const fold = (r: number, k: number) => {
    const v = noise(r / 15 + warp, out / 30 + warp * 0.5, k);
    const top = 1 - Math.abs(v * 2 - 1);
    return (v - 0.5) * 1.1 + (top * top - 0.33) * 0.5;
  };
  const folds = fold(ra, 21) * (1 - wb) + fold(rb, 23) * wb;
  const flank = smooth(0.06, 0.4, u) * (1 - smooth(0.7, 1, u) * 0.8) * crest;
  h += folds * 8 * flank * (t.height / 46);
  // Broad swells and hollows across the slopes; none at the foot.
  h += ((noise(x / 37, y / 37, 3) - 0.5) * 5 + (noise(x / 15, y / 15, 4) - 0.5) * 1.2) * Math.min(1, u * 3) * (1 - u * 0.5);
  return Math.max(0, h * foot) - SINK;
}

// Which way the ground slopes at (x, y), and how steeply (rise over run).
export function slopeAt(t: Terrain, x: number, y: number, e = 1): { gx: number; gy: number; steep: number } {
  const gx = (heightAt(t, x + e, y) - heightAt(t, x - e, y)) / (2 * e);
  const gy = (heightAt(t, x, y + e) - heightAt(t, x, y - e)) / (2 * e);
  return { gx, gy, steep: Math.hypot(gx, gy) };
}

// How far in from the edge of the mountain's ground a point is (less than 0: off it).
export const inFrom = (t: Terrain, x: number, y: number) => footOf(t, x, y);

// A repeatable random sequence.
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

// The boulders on a mountain: fallen about its foot, and lying on its steeper ground higher up, never in its
// groves (where the grove measure, which the trees on it follow, is high), each with its size, the slope it
// lies on, and which shape and turn it has.
export interface Boulder { x: number; y: number; z: number; r: number; steep: number; shape: number; yaw: number }
export const groveAt = (x: number, y: number) => noise(x / 22, y / 22, 9);
export function bouldersOf(t: Terrain): Boulder[] {
  return [...boulders(t)].filter((b): b is Boulder => b !== null);
}
// (The same one place at a time, null where none lies: so that whoever draws them can take a moment between.)
export function* boulders(t: Terrain): Generator<Boulder | null, void, void> {
  const foot = t.tiers[0];
  const rand = seeded(Math.round(foot.x * 31 + foot.y * 17));
  const many = Math.round((foot.w * foot.d) / 260);
  for (let i = 0; i < many; i++) {
    const x = foot.x + rand() * foot.w, y = foot.y + rand() * foot.d, r = 0.8 + rand() * 1.3, roll = rand(), shape = rand(), yaw = rand() * 6;
    const edge = inFrom(t, x, y);
    if (edge < 2.5 + r || groveAt(x, y) > 0.3) { yield null; continue; }
    const z = heightAt(t, x, y), { steep } = slopeAt(t, x, y);
    const atFoot = edge < 16, onRock = steep > 0.55 && z < t.top * 0.7;
    if (!(atFoot ? roll < 0.5 : onRock && roll < 0.6) || steep > 1.1) { yield null; continue; }
    yield { x, y, z: Math.max(0, z), r, steep, shape, yaw };
  }
}
