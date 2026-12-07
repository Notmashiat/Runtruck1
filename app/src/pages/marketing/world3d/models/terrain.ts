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
const RISE = 10, PEAK = 16;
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

// A mountain made ready to be asked about: its tiers, and how wide the slope up to each one is.
export interface Terrain {
  tiers: Tier[];
  rounds: number[];   // each tier's corner radius
  ramps: number[];    // how far in from a tier's edge its rise is complete
  leads: number[];    // how far out beyond a tier's edge its rise begins (none for the lowest: its edge stays at the plain)
  top: number;        // the highest the ground could be
}

export function terrainOf(tiers: Tier[]): Terrain {
  const n = tiers.length;
  const gap = (a: Tier, b: Tier) => Math.min(b.x - a.x, b.y - a.y, a.x + a.w - b.x - b.w, a.y + a.d - b.y - b.d);
  const rounds = tiers.map((t) => Math.min(t.w, t.d) * 0.42);
  const ramps: number[] = [], leads: number[] = [];
  tiers.forEach((t, i) => {
    const half = Math.min(t.w, t.d) / 2;
    const ahead = i < n - 1 ? gap(t, tiers[i + 1]) : half;
    ramps.push(i === n - 1 ? half * 1.5 : i === 0 ? Math.max(16, ahead * 2.4) : Math.max(12, ahead * 1.8));
    leads.push(i === 0 ? 0 : Math.max(4, gap(tiers[i - 1], t) * (i === n - 1 ? 1.6 : 1.1)));
  });
  return { tiers, rounds, ramps, leads, top: RISE * (n - 1) + PEAK + 4 };
}

// How high the ground is at (x, y): 0 (well, a little under: SINK) at the edge of the mountain's ground and
// beyond it.
export function heightAt(t: Terrain, x: number, y: number): number {
  const { tiers } = t, n = tiers.length;
  const edge = footOf(t, x, y);
  if (edge <= 0) return -SINK;
  // (Above the foot, the lines the tiers rise along wander in and out, so no slope is a straight bank.)
  const wander = (noise(x / 41, y / 41, 1) - 0.5) * 12 + (noise(x / 17, y / 17, 2) - 0.5) * 4;
  let h = 0;
  for (let i = 0; i < n; i++) {
    const s = i === 0 ? edge : inside(tiers[i], t.rounds[i], x, y) + wander;
    if (i === n - 1 && n > 1) {
      // The peak: a rounded cone, steeper than the slopes below it.
      const k = smooth(-t.leads[i], t.ramps[i], s);
      h += PEAK * (1 - (1 - k) * (1 - k)) * (0.6 + 0.4 * k);
    } else h += RISE * smooth(-t.leads[i], t.ramps[i], s);
  }
  // Rolling ground on the slopes: broad swells and hollows, none at the foot.
  const roll = (noise(x / 30, y / 30, 3) - 0.5) * 11 + (noise(x / 13, y / 13, 4) - 0.5) * 3;
  h += roll * smooth(3, 22, edge) * Math.min(1, h / 10);
  // Ridges and gullies, higher up: spurs running down from the heights with clefts between them, as weather
  // carves a mountain (sharp crests where the noise is middling, rounded hollows between).
  const rn = noise(x / 24, y / 24, 13), crest = 1 - Math.abs(rn * 2 - 1);
  h += (crest * crest - 0.42) * 6.5 * smooth(8, 30, edge) * Math.min(1, h / 20);
  return Math.max(0, h) - SINK;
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
  const foot = t.tiers[0], out: Boulder[] = [];
  const rand = seeded(Math.round(foot.x * 31 + foot.y * 17));
  const many = Math.round((foot.w * foot.d) / 260);
  for (let i = 0; i < many; i++) {
    const x = foot.x + rand() * foot.w, y = foot.y + rand() * foot.d, r = 0.8 + rand() * 1.3, roll = rand(), shape = rand(), yaw = rand() * 6;
    const edge = inFrom(t, x, y);
    if (edge < 2.5 + r || groveAt(x, y) > 0.3) continue;
    const z = heightAt(t, x, y), { steep } = slopeAt(t, x, y);
    const atFoot = edge < 16, onRock = steep > 0.55 && z < t.top * 0.7;
    if (!(atFoot ? roll < 0.5 : onRock && roll < 0.6) || steep > 1.1) continue;
    out.push({ x, y, z: Math.max(0, z), r, steep, shape, yaw });
  }
  return out;
}
