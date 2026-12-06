// Trees, pines, the orchard and the mountains, as a model maker shapes them: faceted low-poly crowns in two or
// three greens on slim trunks, pines of stacked skirts, and mountains of rock terraces with rounded shoulders
// and a snow peak.
//
// There are about a thousand trees in view at once, so a tree is made of a few small shapes made once and
// shared (each a handful of flat facets), moved, turned, leant and scaled for each tree. What makes one tree
// unlike its neighbour (which shape, its turn, its lean, its size, its greens) comes from where it stands, so
// the forest grows the same every time.
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { Box } from '../../miniature';
import type { Paint, Shapes } from '../geometry';
import type { Drawer } from './common';

// — shapes made of flat facets —

// A number from 0 to 1 that depends only on a place (and which of several numbers is wanted there).
const hash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

// Triangles collected in the 3D drawing's coordinates (y up), each made to face away from a point inside the
// shape (or up, for a flat top), and given its own flat normal so each facet catches the light on its own.
class Facets {
  readonly p: number[] = [];
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly n = new Vector3();

  // A triangle, turned to face away from `inside` (or, with no `inside`, to face up).
  tri(a: Vector3, b: Vector3, c: Vector3, inside?: Vector3) {
    this.n.subVectors(b, a).cross(this.c.subVectors(c, a));
    const out = inside ? this.a.addVectors(a, b).add(c).multiplyScalar(1 / 3).sub(inside).dot(this.n) : this.n.y;
    if (out >= 0) this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    else this.p.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const pos = new Float32Array(this.p), nor = new Float32Array(this.p.length);
    for (let i = 0; i < pos.length; i += 9) {
      this.a.fromArray(pos, i);
      this.b.fromArray(pos, i + 3).sub(this.a);
      this.c.fromArray(pos, i + 6).sub(this.a);
      this.n.crossVectors(this.b, this.c).normalize();
      for (let k = 0; k < 3; k++) this.n.toArray(nor, i + 3 * k);
    }
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    return g;
  }
}

const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
const ORIGIN = P(0, 0, 0);

// A repeatable random sequence, for the shared shapes' irregularity.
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

// A crown of leaves: a lumpy ball of twenty facets (a point on top, two rings of five, a point below), its
// underside flatter than its top, as a tree's crown is. Radius about 1, about the origin.
function crownShape(rand: () => number, under: number): BufferGeometry {
  const f = new Facets();
  const lump = () => 0.86 + rand() * 0.26;
  const turn = rand() * 0.6;
  const top = P((rand() - 0.5) * 0.25, 1.02 * lump(), (rand() - 0.5) * 0.25);
  const bottom = P(0, -under, 0);
  const upper: Vector3[] = [], lower: Vector3[] = [];
  for (let i = 0; i < 5; i++) {
    const a = turn + (i / 5) * Math.PI * 2 + (rand() - 0.5) * 0.3, r = lump();
    upper.push(P(Math.cos(a) * r * 0.92, 0.42 + (rand() - 0.5) * 0.16, Math.sin(a) * r * 0.92));
    const b = a + Math.PI / 5, s = lump();
    lower.push(P(Math.cos(b) * s * 0.95, -0.38 * under - 0.05 + (rand() - 0.5) * 0.12, Math.sin(b) * s * 0.95));
  }
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    f.tri(top, upper[i], upper[j], ORIGIN);
    f.tri(upper[i], lower[i], upper[j], ORIGIN);
    f.tri(upper[j], lower[i], lower[j], ORIGIN);
    f.tri(bottom, lower[j], lower[i], ORIGIN);
  }
  return f.geometry();
}

// A small lobe of leaves bulging from a crown: ten facets (a little double pyramid of five).
function lobeShape(rand: () => number): BufferGeometry {
  const f = new Facets();
  const top = P((rand() - 0.5) * 0.2, 0.95 + rand() * 0.15, (rand() - 0.5) * 0.2), bottom = P(0, -0.65, 0);
  const ring = [0, 1, 2, 3, 4].map((i) => {
    const a = (i / 5) * Math.PI * 2 + (rand() - 0.5) * 0.4, r = 0.9 + rand() * 0.15;
    return P(Math.cos(a) * r, (rand() - 0.5) * 0.2, Math.sin(a) * r);
  });
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    f.tri(top, ring[i], ring[j], ORIGIN);
    f.tri(bottom, ring[j], ring[i], ORIGIN);
  }
  return f.geometry();
}

// A trunk: an open prism of `sides` sides from the ground (y 0) to y 1, radius 1 at its foot and `top` above.
// (No ends: its foot is in the ground and its head in the crown.)
function trunkShape(sides: number, top: number): BufferGeometry {
  const f = new Facets();
  const inside = P(0, 0.5, 0);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
    const A = P(Math.cos(a), 0, Math.sin(a)), B = P(Math.cos(b), 0, Math.sin(b));
    const C = P(Math.cos(b) * top, 1, Math.sin(b) * top), D = P(Math.cos(a) * top, 1, Math.sin(a) * top);
    f.tri(A, B, C, inside);
    f.tri(A, C, D, inside);
  }
  return f.geometry();
}

// One skirt of a pine's boughs: a point on top, a ring halfway down, and a ragged hem whose tips droop, so it
// reads as boughs rather than a cone. Radius about 1 at the hem, from y 0 (the hem) to y 1. With `simple`, no
// middle ring (the small top skirt, where the detail would not show). Its underside is closed: the sun's
// shadow is drawn from the faces turned away from it, and a cone that steep turns almost none away.
function skirtShape(rand: () => number, simple: boolean): BufferGeometry {
  const f = new Facets();
  const n = 6, turn = rand();
  const inside = P(0, 0.3, 0);
  const apex = P((rand() - 0.5) * 0.08, 1, (rand() - 0.5) * 0.08);
  const hem: Vector3[] = [], mid: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.25, r = 0.9 + rand() * 0.18;
    hem.push(P(Math.cos(a) * r, -0.08 - rand() * 0.1, Math.sin(a) * r));
    const b = a + Math.PI / n, s = 0.55 + rand() * 0.08;
    mid.push(P(Math.cos(b) * s, 0.42 + rand() * 0.06, Math.sin(b) * s));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (simple) { f.tri(apex, hem[i], hem[j], inside); continue; }
    f.tri(apex, mid[i], mid[j], inside);
    f.tri(mid[i], hem[j], mid[j], inside);
    f.tri(mid[i], hem[i], hem[j], inside);
  }
  const below = P(0, 2, 0);
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [0, 3, 5], [3, 4, 5]]) f.tri(hem[a], hem[b], hem[c], below);
  return f.geometry();
}

// (The shared shapes, made once when first wanted: several of each, so that neighbours differ.)
interface Kit { crowns: BufferGeometry[]; flatCrowns: BufferGeometry[]; lobes: BufferGeometry[]; skirts: BufferGeometry[]; tips: BufferGeometry[]; trunk: BufferGeometry; stem: BufferGeometry }
let kit: Kit | null = null;
function shapes(): Kit {
  if (kit) return kit;
  const rand = seeded(90210);
  const many = <T,>(n: number, make: () => T) => Array.from({ length: n }, make);
  kit = {
    crowns: many(8, () => crownShape(rand, 0.72)),
    flatCrowns: many(4, () => crownShape(rand, 0.62)),
    lobes: many(4, () => lobeShape(rand)),
    skirts: many(6, () => skirtShape(rand, false)),
    tips: many(4, () => skirtShape(rand, true)),
    trunk: trunkShape(5, 0.6),
    stem: trunkShape(4, 0.55),
  };
  return kit;
}

// (Reused for every placing, so drawing a forest makes no garbage.)
const m4 = new Matrix4(), q = new Quaternion(), lean = new Quaternion(), at = new Vector3(), size = new Vector3();
const AXIS_Y = new Vector3(0, 1, 0), tilt = new Vector3();

// Places a shared shape: at world point (x, y, z), turned by `yaw` about the upright, leant over by `leanBy`
// toward the direction `leanTo` (radians, as a heading on the ground), and scaled rx, ry across the ground and
// rz up.
function put(out: Shapes, g: BufferGeometry, paint: Paint, x: number, y: number, z: number, rx: number, ry: number, rz: number, yaw: number, leanBy = 0, leanTo = 0) {
  q.setFromAxisAngle(AXIS_Y, yaw);
  if (leanBy) {
    tilt.set(Math.sin(leanTo), 0, -Math.cos(leanTo));
    lean.setFromAxisAngle(tilt, leanBy);
    q.premultiply(lean);
  }
  m4.compose(at.set(x, z, y), q, size.set(rx, rz, ry));
  out.add(g, m4, paint);
}

// — trees —

// The greens a broad-leaved crown is painted in: its upper facets, lit by the sky, in the lighter green.
const CROWNS: Paint[] = [
  { top: 'leaf', side: 'bush' },
  { top: 'leaf', side: 'leaf2' },
  { top: 'bush', side: 'leaf2' },
];

// A broad-leaved tree, of one of two forms: most are round, a lumpy faceted crown with two smaller lobes
// bulging from it in another green; some are tall and narrow, a single upright crown. Each leans a little and
// is turned its own way.
export const tree: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, s = (tag.s ?? 1) * (0.92 + hash(x, y, 1) * 0.16);
  const k = shapes();
  const kind = Math.floor(hash(x, y) * CROWNS.length), tall = hash(x, y, 2), yaw = hash(x, y, 3) * Math.PI * 2;
  const leanBy = 0.03 + hash(x, y, 4) * 0.06, leanTo = hash(x, y, 5) * Math.PI * 2;
  const upright = tall > 0.72;
  // (Every crown keeps within the tree's ground, about 2.6 across from its trunk.)
  const r = (upright ? 1.8 : 2.45 - tall * 0.3) * s, rz = (upright ? 4.4 : 2.7 + tall * 0.8) * s;
  const cz = (upright ? 1.5 : 2.0) * s + rz * 0.72;
  put(out, k.trunk, 'trunk', x, y, 0, 0.4 * s, 0.4 * s, cz, yaw, leanBy, leanTo);
  const cx = x + Math.cos(leanTo) * leanBy * cz, cy = y + Math.sin(leanTo) * leanBy * cz;
  put(out, k.crowns[Math.floor(hash(x, y, 6) * k.crowns.length)], CROWNS[kind], cx, cy, cz, r, r, rz, yaw, leanBy, leanTo);
  if (upright) return;
  // (One lobe high on the crown, one lower down, on different sides.)
  for (let i = 0; i < 2; i++) {
    const a = yaw + 0.8 + i * 2.4, lr = r * (0.6 - i * 0.06 + hash(x, y, 8 + i) * 0.1), off = r * (0.45 + i * 0.2);
    put(out, k.lobes[Math.floor(hash(x, y, 10 + i) * k.lobes.length)], CROWNS[(kind + i) % CROWNS.length], cx + Math.cos(a) * off,
      cy + Math.sin(a) * off, cz + rz * (0.42 - i * 0.4), lr, lr, lr * 0.95, -a);
  }
};

// A pine: a slim trunk and three skirts of boughs, each narrower than the one below and turned its own way.
// Pines high on a mountain carry snow on their top skirt.
export const pine: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, z = tag.z ?? 0, s = (tag.s ?? 1) * (0.92 + hash(x, y, 1) * 0.16);
  const k = shapes();
  const yaw = hash(x, y, 3) * Math.PI * 2, slim = 0.9 + hash(x, y, 2) * 0.2;
  const leanBy = hash(x, y, 4) * 0.05, leanTo = hash(x, y, 5) * Math.PI * 2;
  const pick = (i: number, list: BufferGeometry[]) => list[Math.floor(hash(x, y, 10 + i) * list.length)];
  const green: Paint = hash(x, y) < 0.78 ? 'pine' : { top: 'leaf2', side: 'pine' };
  put(out, k.stem, 'trunk', x, y, z, 0.38 * s, 0.38 * s, 2.6 * s, yaw);
  const tiers: [number, number, number][] = [[1.5, 2.9, 3.2], [3.8, 2.2, 2.9], [5.9, 1.45, 3.4]];
  tiers.forEach(([at, r, h], i) => {
    const top = i === tiers.length - 1;
    const sway = leanBy * at * s;
    const paint: Paint = top && z > 30 ? 'snow' : green;
    put(out, top ? pick(i, k.tips) : pick(i, k.skirts), paint, x + Math.cos(leanTo) * sway, y + Math.sin(leanTo) * sway, z + at * s,
      r * s * slim, r * s * slim, h * s, yaw + i * 1.9, leanBy, leanTo);
  });
};

// An orchard tree: a short trunk and a low, round crown, pruned wide and flat as fruit trees are.
export const orchard: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag;
  const k = shapes();
  const yaw = hash(x, y, 3) * Math.PI * 2, s = 0.94 + hash(x, y, 1) * 0.12;
  put(out, k.trunk, 'trunk', x, y, 0, 0.36, 0.36, 2.2, yaw);
  put(out, k.flatCrowns[Math.floor(hash(x, y, 6) * k.flatCrowns.length)], { top: 'bush', side: 'leaf2' }, x, y, 3.3 * s, 2.5 * s, 2.5 * s, 1.9 * s, yaw);
  // A few fruit, on the side the page looks at.
  for (let i = 0; i < 2; i++) {
    const a = 0.3 + i * 0.8 + hash(x, y, 20 + i) * 0.3, r = 2.25 * s;
    put(out, k.lobes[i], 'brand', x + Math.cos(a) * r, y + Math.sin(a) * r, 3.0 * s + i * 0.45, 0.34, 0.34, 0.34, a);
  }
};

// — mountains —

// A tier of a mountain: rock faces that slope in from its foot, a rounded grassy shoulder, and a flat top (the
// pines on it stand 4 in from its seen edges, so the top keeps its height at least that far out). The top tier
// is a peak instead, rock below and snow above, its summit a little off its middle. All of it stays within the
// tier's ground, so the road between the mountains stays clear.
function terrace(b: Box, peak: boolean, out: Shapes) {
  const { x, y, z, w, d, h } = b;
  const cx = x + w / 2, cy = y + d / 2, half = Math.min(w, d) / 2;
  // How each ring of the tier's sides lies: how far in from the foot (for the peak, the share of the way from
  // the foot to the summit), how high (a share of the tier's height), and how much it wanders in and out.
  const rings: [number, number, number][] = peak
    ? [[0, 0, 1.4], [0.3, 0.3, 0.08], [0.56, 0.6, 0.06], [0.8, 0.85, 0.04]]
    : [[0, 0, 2.0], [1.3, 0.42, 0.9], [2.25, 0.78, 0.55], [2.95, 0.94, 0.2], [3.5, 1, 0]];
  const H = peak ? h * 1.7 : h;
  const corner = Math.min(6, half * 0.6);
  // Places round the foot, the same for every ring: along each side, and round each corner. About 5 apart on
  // the two sides the page looks at (+x and +y), twice that on the two it never sees.
  const marks: [number, number][] = []; // (side or corner, how far along: 0..1)
  const sides = [w, d, w, d];
  for (let i = 0; i < 4; i++) {
    const n = Math.max(2, Math.round((sides[i] - 2 * corner) / (i === 1 || i === 2 ? 5 : 10)));
    for (let k = 0; k < n; k++) marks.push([i, k / n]);
    marks.push([4 + i, 0], [4 + i, 0.5]);
  }
  // A point of the ring `inset` in from the foot (its corners rounded about the same centres as the foot's).
  const point = (mark: [number, number], inset: number): [number, number] => {
    const [s, t] = mark;
    const c = Math.max(corner, inset + 0.4), r = c - inset;
    const x0 = x + c, x1 = x + w - c, y0 = y + c, y1 = y + d - c;
    if (s === 0) return [x0 + (x1 - x0) * t, y + inset];
    if (s === 1) return [x + w - inset, y0 + (y1 - y0) * t];
    if (s === 2) return [x1 - (x1 - x0) * t, y + d - inset];
    if (s === 3) return [x + inset, y1 - (y1 - y0) * t];
    // Corners: after side 0 (+x, -y), after 1 (+x, +y), after 2 (-x, +y), after 3 (-x, -y).
    const [ox, oy, a0] = [[x1, y0, -Math.PI / 2], [x1, y1, 0], [x0, y1, Math.PI / 2], [x0, y0, Math.PI]][s - 4];
    const a = a0 + (1 / 3 + t * (2 / 3)) * (Math.PI / 2);
    return [ox + Math.cos(a) * r, oy + Math.sin(a) * r];
  };
  // The summit stands off the middle, along the peak's length, so no two peaks are alike.
  const along = (hash(x, y, 5) - 0.5) * 0.3;
  const summit = P(cx + (w > d ? along * w : 0), z + H, cy + (w > d ? 0 : along * d));
  // (Each ring lies further in than the one below it, so the faces never overhang.)
  const was = marks.map(() => -1), pts0: Vector3[] = [];
  const pts: Vector3[][] = rings.map(([inset, up, wander], ri) => marks.map((mk, i) => {
    const px = point(mk, 0), j = hash(px[0], px[1], ri);
    const lift = ri === 0 || (ri === rings.length - 1 && !peak) ? 0 : (hash(px[0], px[1], ri + 7) - 0.5) * 0.14;
    if (peak && ri > 0) {
      // (A peak's rings close in on the summit, each a smaller copy of its foot.)
      const f = inset + (j - 0.5) * 2 * wander, foot = pts0[i];
      return P(foot.x + (summit.x - foot.x) * f, z + H * (up + lift), foot.z + (summit.z - foot.z) * f);
    }
    const e = Math.max(was[i] + 0.25, ri === 0 ? inset + j * wander : inset + (j - 0.5) * 2 * wander);
    was[i] = Math.min(e, half - 0.3);
    const [qx, qy] = point(mk, was[i]);
    const p = P(qx, z + H * (up + lift), qy);
    if (ri === 0) pts0[i] = p;
    return p;
  }));
  // The facets, by what they are: rock faces, grass on the shoulders and top, snow up high.
  const rock = new Facets(), grass = new Facets(), meadow = new Facets(), snow = new Facets();
  const inside = peak ? P(summit.x, z + H * 0.3, summit.z) : P(cx, z + H * 0.3, cy);
  const n = marks.length;
  const pick = (A: Vector3, B: Vector3, C: Vector3, ri: number, k: number): Facets => {
    const cy3 = (A.y + B.y + C.y) / 3 - z;
    if (peak) return cy3 > H * (0.3 + hash(A.x, A.z, k) * 0.2) ? snow : rock;
    if (ri >= rings.length - 2) return grass;
    // (Here and there grass clings to the rock, in patches, more of it low down.)
    const cx3 = (A.x + B.x + C.x) / 3, cz3 = (A.z + B.z + C.z) / 3;
    const patch = Math.sin(cx3 * 0.19 + Math.sin(cz3 * 0.13) * 2) * Math.sin(cz3 * 0.17 + Math.sin(cx3 * 0.11) * 2);
    return patch + hash(A.x, A.z, k) * 0.3 > (ri === 0 ? 0.45 : 0.75) ? meadow : rock;
  };
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const lo = pts[ri], hi = pts[ri + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      // (Facing away from the mountain's upright middle, at the facet's own height.)
      const away = inside.clone().setY((lo[i].y + hi[j].y) / 2 + (ri === rings.length - 2 ? -50 : 0));
      pick(lo[i], lo[j], hi[j], ri, 1).tri(lo[i], lo[j], hi[j], away);
      pick(lo[i], hi[j], hi[i], ri, 2).tri(lo[i], hi[j], hi[i], away);
    }
  }
  // The top: flat, a band round its edge where the grass grows in patches, and a fan from the middle within it.
  // (The peak closes in a fan to its summit.)
  const top = pts[pts.length - 1];
  const mid = P(cx, z + H, cy);
  if (peak) for (let i = 0; i < n; i++) snow.tri(summit, top[i], top[(i + 1) % n], inside);
  else {
    const inner = marks.map((mk) => { const [qx, qy] = point(mk, Math.min(11, half - 1)); return P(qx, z + H, qy); });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const mx = (top[i].x + inner[j].x) / 2, mz = (top[i].z + inner[j].z) / 2;
      const green = Math.sin(mx * 0.11 + Math.sin(mz * 0.05) * 2.5) * Math.sin(mz * 0.1 + Math.sin(mx * 0.07) * 2) > 0.25;
      (green ? meadow : grass).tri(top[i], top[j], inner[j]);
      (green ? meadow : grass).tri(top[i], inner[j], inner[i]);
      grass.tri(mid, inner[i], inner[j]);
    }
  }
  const pairs: [Facets, Paint][] = [[rock, 'rock'], [grass, 'grass'], [meadow, 'hill'], [snow, 'snow']];
  for (const [f, paint] of pairs) {
    if (!f.p.length) continue;
    const g = f.geometry();
    out.add(g, m4.identity(), paint);
    g.dispose();
  }
}

// A mountain: tiers of rock, one on another, the top one a snow peak (its tag is the lowest tier's corner; its
// boxes are the tiers, lowest first; the pines on the tiers are things of their own).
export const massif: Drawer = (_tag, boxes, out) => {
  const tiers = [...boxes].sort((a, b) => a.z - b.z);
  tiers.forEach((b, i) => terrace(b, i === tiers.length - 1 && tiers.length > 1, out));
  const k = shapes();
  tiers.forEach((b, i) => {
    const next = tiers[i + 1];
    // Along the two sides the page looks at: the edge's line (where it is, which way it runs, how long it is)
    // and how far in the next tier up begins.
    const sides: [number, number, number, number, number][] = [
      [b.x + b.w, b.y, 0, b.d, next ? b.x + b.w - (next.x + next.w) : 0],
      [b.y + b.d, b.x, 1, b.w, next ? b.y + b.d - (next.y + next.d) : 0],
    ];
    for (const [edge, from, across, len, gap] of sides) {
      const at = (along: number, inset: number): [number, number] => across ? [from + along, edge - inset] : [edge - inset, from + along];
      // Fallen rocks at the tier's foot, half sunk in the ground.
      for (let t = 7; t < len - 7; t += 9) {
        const [px, py] = at(t + hash(edge, t, 1) * 4, 0);
        if (hash(px, py, 2) > 0.45) continue;
        const r = 1.5 + hash(px, py, 3) * 1.3;
        const [bx, by] = at(t + hash(edge, t, 1) * 4, 0.4 + r * 0.6);
        put(out, k.crowns[Math.floor(hash(px, py, 4) * k.crowns.length)], 'rock', bx, by, b.z + r * 0.15, r, r * 0.8, r * 0.7, hash(px, py, 5) * 6);
      }
      // Round bushes on the tier's top, here and there between its row of pines and the cliff of the tier above.
      if (gap < 13) continue;
      for (let t = 8; t < len - 8; t += 8) {
        const [px, py] = at(t, 0);
        if (hash(px, py, 6) > 0.4) continue;
        const r = 1.3 + hash(px, py, 7) * 0.9;
        const [qx, qy] = at(t + hash(px, py, 8) * 4, 8 + hash(px, py, 9) * (gap - 12));
        put(out, k.crowns[Math.floor(hash(px, py, 10) * k.crowns.length)], CROWNS[Math.floor(hash(px, py, 11) * CROWNS.length)], qx, qy,
          b.z + b.h + r * 0.6, r, r, r * 0.85, hash(px, py, 12) * 6);
      }
    }
  });
};
