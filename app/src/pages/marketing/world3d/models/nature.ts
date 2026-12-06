// Trees, pines, the orchard and the mountains, as a model maker shapes them: faceted low-poly crowns in two or
// three greens on slim trunks, pines of stacked skirts, and mountains of rock terraces with rounded shoulders
// and a snow peak.
//
// There are about a thousand trees in view at once, so a tree is made of a few small shapes made once and
// shared (each a handful of flat facets), moved, turned, leant and scaled for each tree. What makes one tree
// unlike its neighbour (which shape, its turn, its lean, its size, its greens) comes from where it stands, so
// the forest grows the same every time.
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { Paint, Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import type { Drawer } from './common';
import { bouldersOf, heightAt, noise, terrainOf } from './terrain';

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

// The greens a broad-leaved crown is painted in: its upper facets, lit by the sky, in the lighter green. In
// order from the freshest, yellowest green to the deepest, bluest one.
const CROWNS: Paint[] = [
  { top: 'leaf3', side: 'leaf' },
  { top: 'leaf3', side: 'bush' },
  { top: 'leaf', side: 'bush' },
  { top: 'leaf', side: 'leaf2' },
  { top: 'bush', side: 'leaf2' },
  { top: 'bush', side: 'leaf4' },
  { top: 'leaf2', side: 'leaf4' },
];
// Which green a tree (or a bush) at (x, y) is: neighbours lean to the same green, as a stand of one kind does,
// and no two quite alike.
const greenAt = (x: number, y: number, k: number, n: number) =>
  Math.min(n - 1, Math.max(0, Math.floor((noise(x / 34, y / 34, 11 + k) * 0.7 + hash(x, y, k) * 0.45 - 0.08) * n)));

// A broad-leaved tree, of one of two forms: most are round, a lumpy faceted crown with two smaller lobes
// bulging from it in another green; some are tall and narrow, a single upright crown. Each leans a little and
// is turned its own way. (A tree with no trunk, `h` 0, is a bush.)
export const tree: Drawer = (tag, _boxes, out) => {
  if (tag.h === 0) { bush(tag.x, tag.y, tag.z ?? 0, tag.s ?? 1, out); return; }
  const { x, y } = tag, z = tag.z ?? 0, s = (tag.s ?? 1) * (0.86 + hash(x, y, 1) * 0.28);
  const k = shapes();
  const kind = greenAt(x, y, 0, CROWNS.length), tall = hash(x, y, 2), yaw = hash(x, y, 3) * Math.PI * 2;
  const leanBy = 0.03 + hash(x, y, 4) * 0.06, leanTo = hash(x, y, 5) * Math.PI * 2;
  const upright = tall > 0.72;
  // (Every crown keeps within the tree's ground, about 2.6 across from its trunk.)
  const r = (upright ? 1.8 : 2.45 - tall * 0.3) * s, rz = (upright ? 4.4 : 2.7 + tall * 0.8) * s;
  const cz = (upright ? 1.5 : 2.0) * s + rz * 0.72;
  put(out, k.trunk, 'trunk', x, y, z, 0.4 * s, 0.4 * s, cz, yaw, leanBy, leanTo);
  const cx = x + Math.cos(leanTo) * leanBy * cz, cy = y + Math.sin(leanTo) * leanBy * cz;
  put(out, k.crowns[Math.floor(hash(x, y, 6) * k.crowns.length)], CROWNS[kind], cx, cy, z + cz, r, r, rz, yaw, leanBy, leanTo);
  if (upright) return;
  // (One lobe high on the crown, one lower down, on different sides, a shade lighter or darker.)
  for (let i = 0; i < 2; i++) {
    const a = yaw + 0.8 + i * 2.4, lr = r * (0.6 - i * 0.06 + hash(x, y, 8 + i) * 0.1), off = r * (0.45 + i * 0.2);
    const shade = Math.min(CROWNS.length - 1, Math.max(0, kind + (i ? 1 : -1)));
    put(out, k.lobes[Math.floor(hash(x, y, 10 + i) * k.lobes.length)], CROWNS[shade], cx + Math.cos(a) * off,
      cy + Math.sin(a) * off, z + cz + rz * (0.42 - i * 0.4), lr, lr, lr * 0.95, -a);
  }
};

// A bush: a low, round mound of leaves on the ground, and now and then a smaller one or two huddled at its side.
function bush(x: number, y: number, z: number, s: number, out: Shapes) {
  const k = shapes();
  const n = 1 + Math.floor(hash(x, y, 7) * 2.4), turn = hash(x, y, 3) * Math.PI * 2;
  const kind = greenAt(x, y, 1, CROWNS.length);
  const r0 = s * (0.95 + hash(x, y, 30) * 0.3);
  put(out, k.crowns[Math.floor(hash(x, y, 40) * k.crowns.length)], CROWNS[kind], x, y, z + r0 * 0.42, r0 * 1.15, r0 * 1.15, r0 * 0.8, turn);
  for (let i = 1; i < n; i++) {
    const a = turn + i * 2.3, off = r0 * (0.95 + hash(x, y, 20 + i) * 0.3), r = r0 * (0.55 + hash(x, y, 30 + i) * 0.15);
    put(out, k.lobes[Math.floor(hash(x, y, 40 + i) * k.lobes.length)], CROWNS[Math.min(CROWNS.length - 1, kind + 1)],
      x + Math.cos(a) * off, y + Math.sin(a) * off, z + r * 0.3, r * 1.1, r * 1.1, r * 0.75, a);
  }
}

// The greens of a pine's boughs: mostly the pine's own, some with lighter or bluer tips.
const BOUGHS: Paint[] = ['pine', 'pine', { top: 'leaf2', side: 'pine' }, { top: 'leaf4', side: 'pine' }, { top: 'pine', side: 'leaf4' }];

// A pine: a slim trunk and three skirts of boughs, each narrower than the one below and turned its own way.
// Pines high on a mountain carry snow on their top skirt.
export const pine: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, z = tag.z ?? 0, s = (tag.s ?? 1) * (0.88 + hash(x, y, 1) * 0.24);
  const k = shapes();
  const yaw = hash(x, y, 3) * Math.PI * 2, slim = 0.86 + hash(x, y, 2) * 0.26;
  const leanBy = hash(x, y, 4) * 0.05, leanTo = hash(x, y, 5) * Math.PI * 2;
  const pick = (i: number, list: BufferGeometry[]) => list[Math.floor(hash(x, y, 10 + i) * list.length)];
  const green = BOUGHS[greenAt(x, y, 2, BOUGHS.length)];
  put(out, k.stem, 'trunk', x, y, z, 0.38 * s, 0.38 * s, 2.6 * s, yaw);
  const tiers: [number, number, number][] = [[1.5, 2.9, 3.2], [3.8, 2.2, 2.9], [5.9, 1.45, 3.4]];
  tiers.forEach(([at, r, h], i) => {
    const top = i === tiers.length - 1;
    const sway = leanBy * at * s;
    const paint: Paint = top && z > 34 ? 'snow' : green;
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

// A mountain: one smooth surface over all its ground (terrain.ts says how high it is everywhere), shaded
// smoothly from facet to facet, rising out of the plain a little inside the edge of its ground (so the road
// round its foot stays clear and nothing of it lies in the plain's own height). Its slopes are meadow in two
// greens, in broad patches; where they are steep, rock shows through, more of it the higher it is; the very top
// is under snow. A few boulders lie about its foot and on its rock. (Its tag is the lowest tier's corner; its
// boxes are its tiers, lowest first; the trees on it are things of their own, standing where terrain.ts says
// the ground is.)
const CELL = 3;
export const massif: Drawer = (_tag, boxes, out) => {
  const land = terrainOf([...boxes].sort((a, b) => a.z - b.z).map(({ x, y, w, d }) => ({ x, y, w, d })));
  const foot = land.tiers[0];
  const nx = Math.max(2, Math.round(foot.w / CELL)), ny = Math.max(2, Math.round(foot.d / CELL));
  const cx = foot.w / nx, cy = foot.d / ny;
  // The corners of the grid, each moved a little off its square's corner (all but those round the edge, which
  // lie under the plain), so the facets are not all alike; the ground's height at each, and its normal from the
  // slope of the ground there: one surface, smooth across its facets.
  //
  // What the ground is, as three smooth measures at every corner, each above 0 where it holds: snow (above the
  // snow line, where it can lie), rock (where it is steep, steeper low down than high up), and the deeper of
  // the two greens (in broad patches, more of it higher up). Where a facet's corners disagree, the facet is cut
  // along the line where the measure is 0 between them, so that snow, rock and meadow meet on smooth lines
  // across the facets rather than along their edges.
  // (Worked out on the grid and one more corner all round it, for the slopes at its edge.)
  const G = nx + 3, gp = new Float32Array(G * (ny + 3) * 3);
  for (let j = -1; j <= ny + 1; j++) for (let i = -1; i <= nx + 1; i++) {
    const inner = i > 0 && j > 0 && i < nx && j < ny, o = ((j + 1) * G + i + 1) * 3;
    const x = foot.x + (i + (inner ? (hash(i, j, 1) - 0.5) * 0.6 : 0)) * cx, y = foot.y + (j + (inner ? (hash(i, j, 2) - 0.5) * 0.6 : 0)) * cy;
    gp[o] = x; gp[o + 1] = heightAt(land, x, y); gp[o + 2] = y;
  }
  const V = 9; // a corner: where (3), its normal (3), its three measures
  const corners = new Float32Array((nx + 1) * (ny + 1) * V);
  let top = 0;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const c = ((j + 1) * G + i + 1) * 3, l0 = c - 3, r0 = c + 3, d0 = c - G * 3, u0 = c + G * 3;
    const gx = (gp[r0 + 1] - gp[l0 + 1]) / (gp[r0] - gp[l0]), gy = (gp[u0 + 1] - gp[d0 + 1]) / (gp[u0 + 2] - gp[d0 + 2]);
    const l = Math.hypot(gx, 1, gy), o = (j * (nx + 1) + i) * V, z = gp[c + 1];
    corners[o] = gp[c]; corners[o + 1] = z; corners[o + 2] = gp[c + 2];
    corners[o + 3] = -gx / l; corners[o + 4] = 1 / l; corners[o + 5] = -gy / l;
    if (z > top) top = z;
  }
  const snowy = top > 28;
  for (let o = 0; o < corners.length; o += V) {
    const x = corners[o], z = corners[o + 1], y = corners[o + 2], level = corners[o + 4], up = z / top;
    const snowLine = top * 0.8 + (noise(x / 9, y / 9, 5) - 0.5) * 7;
    const rocky = 0.42 + 0.34 * up + (noise(x / 9, y / 9, 6) - 0.5) * (0.1 + 0.2 * up) + (snowy && z > snowLine - 4 ? 0.06 : 0);
    corners[o + 6] = snowy ? Math.min((z - snowLine) / 2, (level - 0.5) * 12) : -1;
    corners[o + 7] = Math.max((rocky - level) * 12, snowy ? (z - snowLine) / 2 : -1);
    corners[o + 8] = (noise(x / 30, y / 30, 7) + up * 0.35 - 0.66) * 12;
  }
  const lists = new Map<MaterialName, { p: number[]; n: number[]; w: number[] }>();
  // (The meadow's two greens are not cut but blended, over a broad soft band of the deeper green's measure; and
  // at the mountain's foot the meadow fades into the plain's own colour, unevenly, so no rim shows: scene.ts.)
  const ramp = (a: number, b: number, t: number) => { const s = Math.min(1, Math.max(0, (t - a) / (b - a))); return s * s * (3 - 2 * s); };
  // A piece of a facet (a convex shape, corners in order), into its material's list as a fan of triangles.
  // (Rock keeps something of its facets' own slopes: it breaks the smooth meadow in crisp faces.)
  const face = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  const emit = (paint: MaterialName, poly: Float32Array[]) => {
    let list = lists.get(paint);
    if (!list) { list = { p: [], n: [], w: [] }; lists.set(paint, list); }
    const green = paint === 'grass';
    const crisp = paint === 'rock' ? 0.7 : 0;
    for (let t = 1; t < poly.length - 1; t++) {
      const tri = [poly[0], poly[t], poly[t + 1]];
      if (crisp) {
        e1.set(tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]);
        e2.set(tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]);
        face.crossVectors(e1, e2).normalize();
        if (!(face.y > 0)) face.set(0, 1, 0);
      }
      for (const c of tri) {
        const l = Math.hypot(c[3], c[4], c[5]);
        const fx = (c[3] / l) * (1 - crisp) + face.x * crisp, fy = (c[4] / l) * (1 - crisp) + face.y * crisp, fz = (c[5] / l) * (1 - crisp) + face.z * crisp;
        const m = Math.hypot(fx, fy, fz);
        list.p.push(c[0], c[1], c[2]);
        list.n.push(fx / m, fy / m, fz / m);
        if (green) list.w.push(ramp(-5, 5, c[8]), 1 - ramp(0.2, 3.4, c[1] + (noise(c[0] / 11, c[2] / 11, 12) - 0.5) * 2.4));
      }
    }
  };
  // The part of a shape where measure `m` is above 0 (or, `above` false, not), cut along the line where it is 0.
  const part = (poly: Float32Array[], m: number, above: boolean): Float32Array[] => {
    const res: Float32Array[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ina = a[6 + m] > 0 === above, inb = b[6 + m] > 0 === above;
      if (ina) res.push(a);
      if (ina !== inb) {
        const t = a[6 + m] / (a[6 + m] - b[6 + m]), c = new Float32Array(V);
        for (let k = 0; k < V; k++) c[k] = a[k] + (b[k] - a[k]) * t;
        res.push(c);
      }
    }
    return res;
  };
  const PAINTS: MaterialName[] = ['snow', 'rock'];
  const paint = (poly: Float32Array[], m: number) => {
    if (poly.length < 3) return;
    if (m === PAINTS.length) { emit('grass', poly); return; }
    let pos = 0;
    for (const c of poly) if (c[6 + m] > 0) pos++;
    if (pos === poly.length) emit(PAINTS[m], poly);
    else if (pos === 0) paint(poly, m + 1);
    else { emit(PAINTS[m], part(poly, m, true)); paint(part(poly, m, false), m + 1); }
  };
  const views = Array.from({ length: (nx + 1) * (ny + 1) }, (_, k) => corners.subarray(k * V, (k + 1) * V));
  const at = (i: number, j: number) => views[j * (nx + 1) + i];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    // (Each square of the grid cut along whichever diagonal follows the ground better; facing up.)
    const tris = Math.abs(a[1] - c[1]) <= Math.abs(b[1] - d[1]) ? [[a, c, b], [a, d, c]] : [[a, d, b], [b, d, c]];
    for (const t of tris) {
      // (Nothing wholly under the plain: it would never show.)
      if (t[0][1] < 0 && t[1][1] < 0 && t[2][1] < 0) continue;
      paint(t, 0);
    }
  }
  for (const [paint, { p, n, w }] of lists) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    if (w.length) g.setAttribute('meadow', new BufferAttribute(new Float32Array(w), 2));
    out.add(g, m4.identity(), paint);
    g.dispose();
  }
  // Boulders (terrain.ts says where they lie), each sunk into the slope so that no side of it stands off the
  // ground.
  const k = shapes();
  for (const { x, y, z, r, steep, shape, yaw } of bouldersOf(land)) {
    put(out, k.crowns[Math.floor(shape * k.crowns.length)], 'rock', x, y, z + r * (0.2 - steep * 0.5), r, r * 0.85, r * 0.65, yaw);
  }
};

