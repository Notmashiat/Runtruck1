// Trees, bushes, the orchard and the mountains, shaped as a model maker would for a close look: broad-leaved
// crowns as clusters of soft, rounded lobes of leaves (smooth, no facets), lit lighter on top and deeper beneath,
// on trunks that taper from a root flare and fork into limbs under the crown; firs and pines as layered,
// drooping skirts of boughs; bushes as soft mounds; and mountains as one smooth surface where meadow, scree,
// rock and snow grade into one another.
//
// There are about a thousand trees in view at once, so each kind of tree is a few shapes made once and shared
// (each a smooth surface whose triangles share their corners: geometry.ts, `smooth`), moved, turned, leant and
// scaled for each tree. What makes one tree unlike its neighbour (which kind and shape, its turn, its lean, its
// size, its green) comes from where it stands, so the forest grows the same every time.
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import type { Drawer } from './common';
import { bouldersOf, heightAt, noise, terrainOf } from './terrain';

// A number from 0 to 1 that depends only on a place (and which of several numbers is wanted there).
const hash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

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

// — smooth shapes —

const P = (x: number, y: number, z: number) => new Vector3(x, y, z);

// A smooth surface being made (in the 3D drawing's coordinates, y up): corners, each with its normal (given, or
// else the mean of the triangles round it), its part (which of the shape's materials) and its tone (a little
// lighter or darker: geometry.ts); and triangles of shared corners, each turned to face away from a point inside.
class Mesher {
  private p: number[] = [];
  private n: number[] = [];
  private given: boolean[] = [];
  private part: number[] = [];
  private tone: number[] = [];
  private ix: number[] = [];
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();

  get size() { return this.p.length / 3; }

  vert(at: Vector3, part: number, tone: number, normal?: Vector3): number {
    this.p.push(at.x, at.y, at.z);
    if (normal) this.n.push(normal.x, normal.y, normal.z); else this.n.push(0, 0, 0);
    this.given.push(!!normal);
    this.part.push(part);
    this.tone.push(tone);
    return this.size - 1;
  }

  // A triangle of three corners, turned to face away from `inside`.
  tri(i: number, j: number, k: number, inside: Vector3) {
    const p = this.p;
    this.a.set(p[j * 3] - p[i * 3], p[j * 3 + 1] - p[i * 3 + 1], p[j * 3 + 2] - p[i * 3 + 2]);
    this.b.set(p[k * 3] - p[i * 3], p[k * 3 + 1] - p[i * 3 + 1], p[k * 3 + 2] - p[i * 3 + 2]);
    this.c.crossVectors(this.a, this.b);
    const out = (p[i * 3] + p[j * 3] + p[k * 3]) / 3 - inside.x;
    const up = (p[i * 3 + 1] + p[j * 3 + 1] + p[k * 3 + 1]) / 3 - inside.y;
    const side = (p[i * 3 + 2] + p[j * 3 + 2] + p[k * 3 + 2]) / 3 - inside.z;
    const flip = this.c.x * out + this.c.y * up + this.c.z * side < 0;
    if (flip) { this.ix.push(i, k, j); this.c.negate(); } else this.ix.push(i, j, k);
    // (Corners with no normal of their own take the mean of their triangles', weighted by their size.)
    for (const v of [i, j, k]) if (!this.given[v]) { this.n[v * 3] += this.c.x; this.n[v * 3 + 1] += this.c.y; this.n[v * 3 + 2] += this.c.z; }
  }

  // A surface of revolution about the upright through `base`: rings of `sides` corners, each ring at a radius
  // and a height (`ring` says each one's radius, height and tone, and how far round it is: 0..1), joined ring to
  // ring, all round; `apex`: the last ring closes to a point. Facing away from the upright.
  lathe(base: Vector3, rings: number, sides: number, ring: (i: number, u: number) => [number, number, number], part: number, apex?: [number, number]) {
    const first = this.size;
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const u = j / sides, a = u * Math.PI * 2;
      const [r, y, t] = ring(i, u);
      this.vert(P(base.x + Math.cos(a) * r, base.y + y, base.z + Math.sin(a) * r), part, t);
    }
    const inside = new Vector3();
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < sides; j++) {
      const a = first + i * sides + j, b = first + i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
      const ya = this.p[a * 3 + 1], yc = this.p[c * 3 + 1];
      inside.set(base.x, (ya + yc) / 2, base.z);
      this.tri(a, b, c, inside);
      this.tri(b, d, c, inside);
    }
    if (apex) {
      const top = this.vert(P(base.x, base.y + apex[0], base.z), part, apex[1]);
      const last = first + (rings - 1) * sides;
      inside.set(base.x, base.y + apex[0] - 1, base.z);
      for (let j = 0; j < sides; j++) this.tri(last + j, last + (j + 1) % sides, top, inside);
    }
  }

  // A limb: a tapering tube from `a` (radius ra) to `b` (radius rb), open at its ends (its foot is in the trunk,
  // its head in the crown).
  limb(a: Vector3, b: Vector3, ra: number, rb: number, part: number, tone: number) {
    const axis = b.clone().sub(a).normalize();
    const u = Math.abs(axis.y) < 0.9 ? P(0, 1, 0).cross(axis).normalize() : P(1, 0, 0).cross(axis).normalize();
    const w = axis.clone().cross(u);
    const sides = 5, first = this.size;
    for (const [at, r] of [[a, ra], [b, rb]] as const) for (let j = 0; j < sides; j++) {
      const t = (j / sides) * Math.PI * 2;
      const d = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
      this.vert(at.clone().addScaledVector(d, r), part, tone, d);
    }
    const mid = a.clone().add(b).multiplyScalar(0.5);
    for (let j = 0; j < sides; j++) {
      const i0 = first + j, i1 = first + (j + 1) % sides;
      this.tri(i0, i1, i0 + sides, mid);
      this.tri(i1, i1 + sides, i0 + sides, mid);
    }
  }

  // A lumpy body of leaves (or of stone): the outside of several overlapping balls (`lobes`: centre and radius),
  // their unions smoothed over by `soft`, a ripple of leaf clumps over it (`clump`: how deep), cut flat below
  // `floor` (a crown's underside) and lit lighter toward the top. Made as a ball of corners (`detail`: 2, 92
  // corners; 3, 162) each moved out to the surface along its own line from the middle, its normal the surface's
  // own (so the clumps catch the light even where the corners are too few to show them in the outline).
  body(lobes: [Vector3, number][], detail: number, soft: number, clump: number, floor: number, part: number, seed: number, toneK = 1) {
    const mid = new Vector3();
    let w = 0;
    for (const [c, r] of lobes) { mid.addScaledVector(c, r); w += r; }
    mid.multiplyScalar(1 / w);
    let reach = 0;
    for (const [c, r] of lobes) reach = Math.max(reach, c.distanceTo(mid) + r);
    let lo = Infinity, hi = -Infinity;
    for (const [c, r] of lobes) { lo = Math.min(lo, c.y - r); hi = Math.max(hi, c.y + r); }
    const rand = seeded(seed);
    const ph = [rand() * 6, rand() * 6, rand() * 6, rand() * 6, rand() * 6, rand() * 6];
    const lobeTone = lobes.map(() => (rand() - 0.5) * 0.36);
    const q = new Vector3();
    // How far outside the surface a point is (less than 0: inside).
    const field = (x: number, y: number, z: number) => {
      let d = 1e9;
      for (const [c, r] of lobes) {
        const dx = x - c.x, dy = y - c.y, dz = z - c.z, e = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
        // (A smooth union: where two balls meet, a soft hollow rather than a crease.)
        const h = Math.max(soft - Math.abs(d - e), 0) / soft;
        d = Math.min(d, e) - h * h * soft * 0.25;
      }
      // (Clumps of leaves: two broad ripples that show in the outline, and a fine one that only the light shows.)
      const ripple = Math.sin(x * 3.1 + ph[0]) * Math.sin(y * 3.7 + ph[1]) * Math.sin(z * 3.3 + ph[2]) * 0.65
        + Math.sin(x * 6.3 + ph[3]) * Math.sin(y * 5.9 + ph[4]) * Math.sin(z * 6.7 + ph[5]) * 0.35
        + Math.sin(x * 11.3 + ph[1]) * Math.sin(y * 10.7 + ph[2]) * Math.sin(z * 11.9 + ph[0]) * 0.22;
      return Math.max(d + ripple * clump, floor - y);
    };
    const ball = mergeVertices(new IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'));
    const bp = ball.getAttribute('position'), bi = ball.index!;
    const first = this.size, dir = new Vector3(), nrm = new Vector3(), E = 0.03;
    for (let v = 0; v < bp.count; v++) {
      dir.fromBufferAttribute(bp, v).normalize();
      // (From outside every ball inward, to the first point inside: then narrowed down to the surface.)
      const step = reach / 18;
      let t = reach + 0.2;
      while (t > step && field(mid.x + dir.x * t, mid.y + dir.y * t, mid.z + dir.z * t) > 0) t -= step;
      let a = t, b = t + step;
      for (let k = 0; k < 7; k++) {
        const m = (a + b) / 2;
        if (field(mid.x + dir.x * m, mid.y + dir.y * m, mid.z + dir.z * m) > 0) b = m; else a = m;
      }
      q.copy(mid).addScaledVector(dir, (a + b) / 2);
      const f0 = field(q.x, q.y, q.z);
      nrm.set(field(q.x + E, q.y, q.z) - f0, field(q.x, q.y + E, q.z) - f0, field(q.x, q.y, q.z + E) - f0).normalize();
      if (!(nrm.dot(dir) > 0.05)) nrm.copy(dir);
      // Lighter toward the top and where it faces the sky, deeper beneath; each lobe a shade its own.
      let near = 0, best = 1e9;
      lobes.forEach(([c, r], k) => { const e = q.distanceTo(c) - r; if (e < best) { best = e; near = k; } });
      const up = (q.y - lo) / Math.max(0.01, hi - lo);
      const tone = toneK * (0.2 * nrm.y + 0.3 * (up - 0.5) + lobeTone[near]);
      this.vert(q, part, tone, nrm);
    }
    for (let i = 0; i < bi.count; i += 3) this.tri(first + bi.getX(i), first + bi.getX(i + 1), first + bi.getX(i + 2), mid);
    ball.dispose();
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.n.slice();
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
      n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    g.setAttribute('part', new BufferAttribute(new Float32Array(this.part), 1));
    g.setAttribute('tone', new BufferAttribute(new Float32Array(this.tone), 1));
    g.setIndex(this.ix);
    return g;
  }
}

// — the kinds of tree —

// A trunk: from a little under the ground (so it stands in it on a slope too), flaring out at its roots, tapering
// up to `top` where it is lost in the crown. (Radius `r` at breast height; part 0.)
function trunk(m: Mesher, r: number, top: number, sides = 7) {
  const prof: [number, number, number][] = [[r * 1.7, -0.7, -0.3], [r * 1.55, 0, -0.25], [r * 1.12, 0.35, -0.1], [r, 0.9, 0], [r * 0.62, top, 0.1]];
  m.lathe(P(0, 0, 0), prof.length, sides, (i, u) => {
    const [rr, y, t] = prof[i];
    // (The roots: the flare bulges out a little more over each of four of them.)
    const k = i < 2 ? 1 + 0.16 * Math.max(0, Math.cos(u * Math.PI * 8)) : 1;
    return [rr * k, y, t];
  }, 0);
}

// A broad-leaved tree's limbs: from the trunk at `fork` out and up into the crown, to each of `ends`.
function limbs(m: Mesher, fork: number, r: number, ends: Vector3[]) {
  for (const e of ends) m.limb(P(0, fork, 0), e, r * 0.55, r * 0.22, 0, 0);
}

type Lobes = [Vector3, number][];

// A crown's lobes round a middle at height `y`: one big one there, `n` about it at `out` from the middle (each of
// radius about `r`, rising and falling by `rise`), and one on top.
function cluster(rand: () => number, y: number, core: number, n: number, out: number, r: number, rise: number, top: number): Lobes {
  const lobes: Lobes = [[P(0, y, 0), core]];
  const turn = rand() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.7, d = out * (0.8 + rand() * 0.35);
    lobes.push([P(Math.cos(a) * d, y + (rand() - 0.5) * 2 * rise, Math.sin(a) * d), r * (0.82 + rand() * 0.3)]);
  }
  if (top) lobes.push([P((rand() - 0.5) * 0.5, y + core * 0.75, (rand() - 0.5) * 0.5), top]);
  return lobes;
}

// Each kind made in a tree of size 1 (about 7 high, 5 across, standing at the origin), parts 0 the trunk and 1
// the crown. (The ends of its limbs: inside its lobes.)
type Kind = 'oak' | 'maple' | 'poplar' | 'birch' | 'bush' | 'orchard' | 'spruce' | 'pine' | 'stone' | 'fruit';
function make(kind: Kind, rand: () => number, seed: number): BufferGeometry {
  const m = new Mesher();
  const ends = (lobes: Lobes, k: number) => lobes.slice(1, 1 + k).map(([c]) => c.clone().multiplyScalar(0.62).setY(c.y - 0.2));
  if (kind === 'oak') {
    const lobes = cluster(rand, 4.7, 1.75, 5, 1.45, 1.15, 0.55, 1.0);
    trunk(m, 0.34, 4.6);
    limbs(m, 2.9, 0.34, ends(lobes, 3));
    m.body(lobes, 3, 0.55, 0.12, 3.25, 1, seed);
  } else if (kind === 'maple') {
    const lobes = cluster(rand, 4.4, 1.45, 6, 1.8, 1.1, 0.4, 0.95);
    trunk(m, 0.3, 4.2);
    limbs(m, 2.6, 0.3, ends(lobes, 4));
    m.body(lobes, 3, 0.5, 0.12, 3.3, 1, seed);
  } else if (kind === 'poplar') {
    const lobes: Lobes = [];
    const n = 5;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      lobes.push([P((rand() - 0.5) * 0.5, 3.2 + k * 5.6, (rand() - 0.5) * 0.5), 1.25 - k * 0.55 + (rand() - 0.5) * 0.15]);
    }
    lobes.unshift([P(0, 5.2, 0), 1.3]);
    trunk(m, 0.28, 6.5, 6);
    m.body(lobes, 3, 0.9, 0.07, 2.7, 1, seed);
  } else if (kind === 'birch') {
    const lobes = cluster(rand, 5.2, 1.1, 4, 1.15, 0.95, 0.85, 0.8);
    trunk(m, 0.2, 5.8, 6);
    limbs(m, 3.6, 0.22, ends(lobes, 2));
    m.body(lobes, 3, 0.45, 0.12, 3.9, 1, seed);
  } else if (kind === 'orchard') {
    const lobes = cluster(rand, 3.15, 1.45, 4, 1.05, 1.0, 0.25, 0.85);
    trunk(m, 0.26, 3.0, 6);
    limbs(m, 1.7, 0.26, ends(lobes, 3));
    m.body(lobes, 3, 0.8, 0.06, 2.25, 1, seed);
  } else if (kind === 'bush') {
    const lobes = cluster(rand, 0.45, 0.85, 3, 0.75, 0.62, 0.15, 0);
    m.body(lobes, 2, 0.6, 0.07, -0.25, 1, seed, 0.8);
  } else if (kind === 'fruit') {
    m.body([[P(0, 0, 0), 1]], 1, 0.5, 0, -2, 0, seed, 0.3);
  } else if (kind === 'stone') {
    // (A boulder: a few lumps run together, less softly, with a coarse ripple: weathered stone.)
    const lobes = cluster(rand, 0.1, 0.8, 3, 0.45, 0.6, 0.25, 0);
    m.body(lobes, 2, 0.3, 0.05, -0.9, 0, seed, 0.5);
  } else {
    // A conifer: a slim trunk through skirts of boughs, each a drooping cone with a ragged hem of bough tips,
    // closed beneath (so it casts its shadow), narrower and shorter up the tree, the top one coming to a soft tip.
    // A spruce is skirted nearly to the ground; a pine stands on a taller bare trunk with fewer, rounder skirts.
    const spruce = kind === 'spruce';
    // (Each bough three corners round the hem, its tip, and its sides, so the hem is a soft scallop, not a saw.)
    const tiers = spruce ? 4 : 3, boughs = 6, sides = boughs * 3;
    const foot = spruce ? 1.0 : 2.9, height = spruce ? 9.8 : 9.2;
    trunk(m, spruce ? 0.24 : 0.27, height - 1.2, 6);
    for (let i = 0; i < tiers; i++) {
      const k = i / (tiers - 1);
      const hem = foot + (height - 1.9 - foot) * (spruce ? Math.pow(k, 0.92) : k * 0.9);
      const R = (spruce ? 2.75 - 1.75 * k : 2.45 - 1.15 * k) * (0.94 + rand() * 0.12);
      const h = spruce ? 2.9 - 0.6 * k : 2.3 - 0.3 * k;
      const last = i === tiers - 1;
      const top = last ? height - hem : h;
      const phase = rand() * 6.28, droop = spruce ? 0.42 : 0.3, round = spruce ? 0.5 : 0.62;
      // (Rings: the skirt's head (narrow, inside the skirt above), its shoulder, the hem, and back in beneath.)
      const ring = (j: number, u: number): [number, number, number] => {
        const tip = Math.cos(u * Math.PI * 2 * boughs + phase), t = 0.5 + 0.5 * tip;
        if (j === 0) return [last ? R * 0.22 : R * 0.16, top * (last ? 0.72 : 1), last ? 0.05 : -0.2];
        if (j === 1) return [R * round * (1 + 0.05 * tip), top * 0.48, 0.05];
        if (j === 2) return [R * (1 + 0.1 * tip), -droop * h * t * 0.5 - 0.05, 0.3 + 0.12 * t];
        return [R * 0.3, h * 0.12, -0.45];
      };
      const first = m.size;
      m.lathe(P(0, hem, 0), 4, sides, ring, i + 1, last ? [top, 0.2] : undefined);
      void first;
    }
  }
  return m.geometry();
}

// (The shared shapes, made once when first wanted: several of each kind, so that neighbours differ.)
const VARIANTS = 2;
const kit = new Map<Kind, BufferGeometry[]>();
function shapesOf(kind: Kind): BufferGeometry[] {
  let list = kit.get(kind);
  if (!list) {
    const base = [...kind].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
    list = Array.from({ length: kind === 'bush' || kind === 'stone' ? 3 : kind === 'fruit' ? 1 : VARIANTS }, (_, i) => make(kind, seeded(base + i * 977), base + i * 131));
    kit.set(kind, list);
  }
  return list;
}

// (Reused for every placing, so drawing a forest makes no garbage.)
const m4 = new Matrix4(), q = new Quaternion(), lean = new Quaternion(), at = new Vector3(), size = new Vector3();
const AXIS_Y = new Vector3(0, 1, 0), tilt = new Vector3();

// Places a shared shape: at world point (x, y, z), turned by `yaw` about the upright, leant over by `leanBy`
// toward the direction `leanTo` (radians, as a heading on the ground), and scaled rx, ry across the ground and
// rz up; painted part by part from `paint`, a little lighter or darker by `k`.
function put(out: Shapes, g: BufferGeometry, paint: readonly MaterialName[], x: number, y: number, z: number, rx: number, ry: number, rz: number, yaw: number, leanBy = 0, leanTo = 0, k = 0) {
  q.setFromAxisAngle(AXIS_Y, yaw);
  if (leanBy) {
    tilt.set(Math.sin(leanTo), 0, -Math.cos(leanTo));
    lean.setFromAxisAngle(tilt, leanBy);
    q.premultiply(lean);
  }
  m4.compose(at.set(x, z, y), q, size.set(rx, rz, ry));
  out.smooth(g, m4, paint, k);
}

// — trees —

// The greens of broad leaves, from the freshest, yellowest to the deepest, bluest.
const GREENS: MaterialName[] = ['leaf3', 'leaf', 'bush', 'leaf2', 'leaf4'];
// Which green a tree (or a bush) at (x, y) is: neighbours lean to the same green, as a stand of one kind does,
// and no two quite alike.
const greenAt = (x: number, y: number, k: number, n: number) =>
  Math.min(n - 1, Math.max(0, Math.floor((noise(x / 34, y / 34, 11 + k) * 0.7 + hash(x, y, k) * 0.45 - 0.08) * n)));
const pick = (list: BufferGeometry[], h: number) => list[Math.min(list.length - 1, Math.floor(h * list.length))];

// A broad-leaved tree, of one of four kinds, as they grow together in stands: round oaks, spreading maples,
// birches with pale trunks and lighter, airier crowns, and now and then a tall, narrow poplar. Each leans a
// little and is turned its own way. (A tree with no trunk, `h` 0, is a bush.)
export const tree: Drawer = (tag, _boxes, out) => {
  if (tag.h === 0) { bush(tag.x, tag.y, tag.z ?? 0, tag.s ?? 1, out); return; }
  const { x, y } = tag, z = tag.z ?? 0, s = (tag.s ?? 1) * (0.86 + hash(x, y, 1) * 0.28);
  const yaw = hash(x, y, 3) * Math.PI * 2;
  const leanBy = 0.02 + hash(x, y, 4) * 0.05, leanTo = hash(x, y, 5) * Math.PI * 2;
  const stand = noise(x / 40, y / 40, 21) * 0.75 + hash(x, y, 2) * 0.35;
  const kind: Kind = stand > 0.86 ? 'poplar' : stand > 0.66 ? 'birch' : stand > 0.42 ? 'maple' : 'oak';
  let green = GREENS[greenAt(x, y, 0, GREENS.length)];
  if (kind === 'birch') green = hash(x, y, 9) < 0.6 ? 'leaf3' : 'leaf';
  if (kind === 'poplar') green = hash(x, y, 9) < 0.5 ? 'leaf2' : 'bush';
  const wide = 0.92 + hash(x, y, 7) * 0.16;
  put(out, pick(shapesOf(kind), hash(x, y, 6)), [kind === 'birch' ? 'birch' : 'trunk', green], x, y, z, s * wide, s * (2 - wide), s, yaw, leanBy, leanTo, (hash(x, y, 8) - 0.5) * 0.03);
};

// A bush: a low, soft mound of leaves sunk a little into the ground, and now and then a smaller one at its side.
function bush(x: number, y: number, z: number, s: number, out: Shapes) {
  const list = shapesOf('bush');
  const n = 1 + Math.floor(hash(x, y, 7) * 1.8), turn = hash(x, y, 3) * Math.PI * 2;
  const green = GREENS[Math.min(GREENS.length - 1, greenAt(x, y, 1, GREENS.length) + 1)];
  const r0 = s * (1.0 + hash(x, y, 30) * 0.3);
  put(out, pick(list, hash(x, y, 40)), ['trunk', green], x, y, z, r0 * 1.1, r0 * 1.1, r0 * 0.95, turn, 0, 0, (hash(x, y, 8) - 0.5) * 0.03);
  for (let i = 1; i < n; i++) {
    const a = turn + i * 2.3, off = r0 * (1.0 + hash(x, y, 20 + i) * 0.3), r = r0 * (0.6 + hash(x, y, 30 + i) * 0.15);
    put(out, pick(list, hash(x, y, 40 + i)), ['trunk', green], x + Math.cos(a) * off, y + Math.sin(a) * off, z, r, r, r * 0.9, a, 0, 0, 0.012);
  }
}

// A conifer: mostly spruces, skirted nearly to the ground; here and there a pine on its taller bare trunk. Its
// greens the pine's own, a little bluer or fresher from stand to stand. High on a mountain its top skirt carries
// snow.
const NEEDLES: MaterialName[] = ['pine', 'pine', 'leaf4', 'pine', 'leaf2'];
export const pine: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, z = tag.z ?? 0, s = (tag.s ?? 1) * (0.88 + hash(x, y, 1) * 0.24);
  const yaw = hash(x, y, 3) * Math.PI * 2, slim = 0.86 + hash(x, y, 2) * 0.22;
  const leanBy = hash(x, y, 4) * 0.04, leanTo = hash(x, y, 5) * Math.PI * 2;
  const kind: Kind = noise(x / 30, y / 30, 23) * 0.8 + hash(x, y, 12) * 0.3 > 0.78 ? 'pine' : 'spruce';
  const green = NEEDLES[greenAt(x, y, 2, NEEDLES.length)];
  const tiers = kind === 'spruce' ? 4 : 3;
  const paint: MaterialName[] = ['trunk'];
  for (let i = 0; i < tiers; i++) paint.push(i === tiers - 1 && z > 34 ? 'snow' : green);
  put(out, pick(shapesOf(kind), hash(x, y, 6)), paint, x, y, z, s * slim, s * slim, s, yaw, leanBy, leanTo, (hash(x, y, 8) - 0.5) * 0.03);
};

// An orchard tree: a short trunk and a tidy, round crown, pruned as fruit trees are, with a few fruit on the side
// the page looks at.
export const orchard: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag;
  const yaw = hash(x, y, 3) * Math.PI * 2, s = 0.94 + hash(x, y, 1) * 0.12;
  put(out, pick(shapesOf('orchard'), hash(x, y, 6)), ['trunk', 'bush'], x, y, 0, s * 1.05, s * 1.05, s, yaw, 0, 0, (hash(x, y, 8) - 0.5) * 0.02);
  const fruit = shapesOf('fruit')[0];
  for (let i = 0; i < 3; i++) {
    const a = 0.2 + i * 0.7 + hash(x, y, 20 + i) * 0.3, r = 2.05 * s;
    put(out, fruit, ['brand'], x + Math.cos(a) * r, y + Math.sin(a) * r, (2.6 + i * 0.4 + hash(x, y, 30 + i) * 0.3) * s, 0.26, 0.26, 0.26, a);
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
const CELL = 2.6;
export const massif: Drawer = (_tag, boxes, out) => {
  const land = terrainOf([...boxes].sort((a, b) => a.z - b.z).map(({ x, y, w, d }) => ({ x, y, w, d })));
  const foot = land.tiers[0];
  const nx = Math.max(2, Math.round(foot.w / CELL)), ny = Math.max(2, Math.round(foot.d / CELL));
  const cx = foot.w / nx, cy = foot.d / ny;
  // The corners of the grid, each moved a little off its square's corner (all but those round the edge, which
  // lie under the plain), so the facets are not all alike; the ground's height at each, and its normal from the
  // slope of the ground there: one surface, smooth across its facets.
  //
  // What the ground is, as smooth measures at every corner, each above 0 where it holds: snow (above the snow
  // line, where it can lie), old snow round it, rock (where it is steep, steeper low down than high up), two
  // bands of scree round the rock, and the deeper of the two greens (in broad patches, more of it higher up).
  // Where a facet's corners disagree, the facet is cut along the line where the measure is 0 between them, so
  // that snow, rock and meadow meet on smooth lines across the facets rather than along their edges.
  // (Worked out on the grid and one more corner all round it, for the slopes at its edge.)
  const G = nx + 3, gp = new Float32Array(G * (ny + 3) * 3);
  for (let j = -1; j <= ny + 1; j++) for (let i = -1; i <= nx + 1; i++) {
    const inner = i > 0 && j > 0 && i < nx && j < ny, o = ((j + 1) * G + i + 1) * 3;
    const x = foot.x + (i + (inner ? (hash(i, j, 1) - 0.5) * 0.6 : 0)) * cx, y = foot.y + (j + (inner ? (hash(i, j, 2) - 0.5) * 0.6 : 0)) * cy;
    gp[o] = x; gp[o + 1] = heightAt(land, x, y); gp[o + 2] = y;
  }
  const V = 12; // a corner: where (3), its normal (3), its six measures
  const corners = new Float32Array((nx + 1) * (ny + 1) * V);
  let top = 0;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const c = ((j + 1) * G + i + 1) * 3, l0 = c - 3, r0 = c + 3, d0 = c - G * 3, u0 = c + G * 3;
    const gx = (gp[r0 + 1] - gp[l0 + 1]) / (gp[r0] - gp[l0]), gy = (gp[u0 + 1] - gp[d0 + 1]) / (gp[u0 + 2] - gp[d0 + 2]);
    const l = Math.sqrt(gx * gx + 1 + gy * gy), o = (j * (nx + 1) + i) * V, z = gp[c + 1];
    corners[o] = gp[c]; corners[o + 1] = z; corners[o + 2] = gp[c + 2];
    corners[o + 3] = -gx / l; corners[o + 4] = 1 / l; corners[o + 5] = -gy / l;
    if (z > top) top = z;
  }
  const snowy = top > 28;
  for (let o = 0; o < corners.length; o += V) {
    const x = corners[o], z = corners[o + 1], y = corners[o + 2], level = corners[o + 4], up = z / top;
    const snowLine = top * 0.8 + (noise(x / 9, y / 9, 5) - 0.5) * 7;
    const rocky = 0.4 + 0.32 * up + (noise(x / 9, y / 9, 6) - 0.5) * (0.1 + 0.2 * up) + (snowy && z > snowLine - 4 ? 0.06 : 0);
    // (Each edge wanders on a finer scale too, so rock breaks through the meadow in ragged outcrops and the snow
    // ends in tongues down the gullies, never along a ruled line.)
    const fine = (noise(x / 6, y / 6, 14) - 0.5) * 3.6;
    const snow = snowy ? Math.min((z - snowLine) / 2 + fine * 0.5, (level - 0.5) * 12) : -9;
    const rock = Math.max((rocky - level) * 12 + fine, snowy ? (z - snowLine) / 2 : -9);
    corners[o + 6] = snow;
    // Between snow and rock, a band of old snow greyed with grit; between rock and meadow, two of scree, the grass
    // thinning over the stones: so each grades into the next in steps too small to read as edges.
    corners[o + 7] = snowy ? snow + 1.3 + (noise(x / 6, y / 6, 16) - 0.5) * 0.8 : -9;
    corners[o + 8] = rock;
    corners[o + 9] = rock + 1.1 + (noise(x / 7, y / 7, 17) - 0.5) * 0.9;
    corners[o + 10] = rock + 2.3 + (noise(x / 8, y / 8, 18) - 0.5) * 1.4;
    corners[o + 11] = (noise(x / 30, y / 30, 7) + up * 0.35 - 0.66) * 12;
  }
  const lists = new Map<MaterialName, { p: number[]; n: number[]; w: number[] }>();
  // (The meadow's two greens are not cut but blended, over a broad soft band of the deeper green's measure; and
  // at the mountain's foot the meadow fades into the plain's own colour, unevenly, so no rim shows: scene.ts.)
  const ramp = (a: number, b: number, t: number) => { const s = Math.min(1, Math.max(0, (t - a) / (b - a))); return s * s * (3 - 2 * s); };
  // A piece of a facet (a convex shape, corners in order), into its material's list as a fan of triangles.
  const face = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  const emit = (paint: MaterialName, poly: Float32Array[]) => {
    let list = lists.get(paint);
    if (!list) { list = { p: [], n: [], w: [] }; lists.set(paint, list); }
    const green = paint === 'grass';
    // (Rock keeps a little of its facets' own slopes, so it reads as stone, not as a cloth over the hill.)
    const crisp = paint === 'rock' ? 0.08 : 0;
    for (let t = 1; t < poly.length - 1; t++) {
      const tri = [poly[0], poly[t], poly[t + 1]];
      if (crisp) {
        e1.set(tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]);
        e2.set(tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]);
        face.crossVectors(e1, e2).normalize();
        if (!(face.y > 0)) face.set(0, 1, 0);
      }
      for (const c of tri) {
        const l = Math.sqrt(c[3] * c[3] + c[4] * c[4] + c[5] * c[5]);
        const fx = (c[3] / l) * (1 - crisp) + face.x * crisp, fy = (c[4] / l) * (1 - crisp) + face.y * crisp, fz = (c[5] / l) * (1 - crisp) + face.z * crisp;
        const m = Math.sqrt(fx * fx + fy * fy + fz * fz);
        list.p.push(c[0], c[1], c[2]);
        list.n.push(fx / m, fy / m, fz / m);
        if (green) list.w.push(ramp(-5, 5, c[11]), 1 - ramp(0.2, 3.4, c[1] + (noise(c[0] / 11, c[2] / 11, 12) - 0.5) * 2.4));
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
  const PAINTS: MaterialName[] = ['snow', 'firn', 'rock', 'scree2', 'scree'];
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
  const stones = shapesOf('stone');
  for (const { x, y, z, r, steep, shape, yaw } of bouldersOf(land)) {
    put(out, pick(stones, shape), ['rock'], x, y, z + r * (0.15 - steep * 0.5), r, r * 0.85, r * 0.75, yaw);
  }
};

