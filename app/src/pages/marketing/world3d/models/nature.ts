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
import { boulders, heightAt, noise, terrainOf } from './terrain';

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
    // (`fine`: how much of the finest ripple to take. The corners sample the normal; with 162 of them that ripple
    // or 252 it is finer than they are apart, so its normals alias into blotches: they leave it out below detail 5.)
    const fineN = detail > 4 ? 1 : 0;
    const field = (x: number, y: number, z: number, fine = 1) => {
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
        + (fine ? Math.sin(x * 11.3 + ph[1]) * Math.sin(y * 10.7 + ph[2]) * Math.sin(z * 11.9 + ph[0]) * 0.22 * fine : 0);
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
      const f0 = field(q.x, q.y, q.z, fineN);
      nrm.set(field(q.x + E, q.y, q.z, fineN) - f0, field(q.x, q.y + E, q.z, fineN) - f0, field(q.x, q.y, q.z + E, fineN) - f0).normalize();
      if (!(nrm.dot(dir) > 0.05)) nrm.copy(dir);
      // Lighter toward the top and where it faces the sky, deeper beneath; each lobe a shade its own, blended
      // softly into its neighbours' (never a jump between two corners that lie on different lobes).
      let best = 1e9;
      for (const [c, r] of lobes) best = Math.min(best, q.distanceTo(c) - r);
      let lt = 0, lw = 0;
      lobes.forEach(([c, r], k) => { const wk = Math.exp(-(q.distanceTo(c) - r - best) / (soft * 0.6)); lt += wk * lobeTone[k]; lw += wk; });
      const up = (q.y - lo) / Math.max(0.01, hi - lo);
      const tone = toneK * (0.2 * nrm.y + 0.3 * (up - 0.5) + lt / lw);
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
  if (forShadow) sides = 5;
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
  // (The crown's corners: fewer for a shadow's copy.)
  const crown = forShadow ? 2 : crownDetail();
  const ends = (lobes: Lobes, k: number) => lobes.slice(1, 1 + k).map(([c]) => c.clone().multiplyScalar(0.62).setY(c.y - 0.2));
  if (kind === 'oak') {
    const lobes = cluster(rand, 4.7, 1.75, 5, 1.45, 1.15, 0.55, 1.0);
    trunk(m, 0.34, 4.6);
    limbs(m, 2.9, 0.34, ends(lobes, 3));
    m.body(lobes, crown, 0.55, 0.12, 3.25, 1, seed);
  } else if (kind === 'maple') {
    const lobes = cluster(rand, 4.4, 1.45, 6, 1.8, 1.1, 0.4, 0.95);
    trunk(m, 0.3, 4.2);
    limbs(m, 2.6, 0.3, ends(lobes, 4));
    m.body(lobes, crown, 0.5, 0.12, 3.3, 1, seed);
  } else if (kind === 'poplar') {
    const lobes: Lobes = [];
    const n = 5;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      lobes.push([P((rand() - 0.5) * 0.5, 3.2 + k * 5.6, (rand() - 0.5) * 0.5), 1.25 - k * 0.55 + (rand() - 0.5) * 0.15]);
    }
    lobes.unshift([P(0, 5.2, 0), 1.3]);
    trunk(m, 0.28, 6.5, 6);
    m.body(lobes, crown, 0.9, 0.07, 2.7, 1, seed);
  } else if (kind === 'birch') {
    const lobes = cluster(rand, 5.2, 1.1, 4, 1.15, 0.95, 0.85, 0.8);
    trunk(m, 0.2, 5.8, 6);
    limbs(m, 3.6, 0.22, ends(lobes, 2));
    m.body(lobes, crown, 0.45, 0.12, 3.9, 1, seed);
  } else if (kind === 'orchard') {
    const lobes = cluster(rand, 3.15, 1.45, 4, 1.05, 1.0, 0.25, 0.85);
    trunk(m, 0.26, 3.0, 6);
    limbs(m, 1.7, 0.26, ends(lobes, 3));
    m.body(lobes, crown, 0.8, 0.06, 2.25, 1, seed);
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
    const tiers = spruce ? 4 : 3, boughs = 6, sides = boughs * (forShadow ? 2 : 3);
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
// How finely a broad-leaved crown is made: 162 corners (detail 3) on phones, 252 (detail 4) elsewhere, where
// close up the fewer corners showed as facets in the outline and the light.
let crown = 4;
const crownDetail = () => crown;
export function natureDetail(fine: boolean) {
  const d = fine ? 4 : 3;
  if (d === crown) return;
  crown = d;
  for (const list of [...kit.values(), ...shadowKit.values()]) for (const g of list) g.dispose();
  kit.clear();
  shadowKit.clear();
}
// A tree's shadow is cast by a lighter copy of it, made by the same recipe from the same numbers (so the same
// shape, standing in the same place), with fewer corners: its crown a ball of 92 (detail 2) where the tree's own
// has 252, its trunk five-sided, a conifer's skirts twelve-sided where its own are eighteen. On the ground its
// shadow is soft at its edge, and the two cast the same: the copy is only ever drawn into the sun's shadow map
// (scene.ts), and saves the graphics card more than half of all it draws there.
let forShadow = false;
const shadowKit = new Map<Kind, BufferGeometry[]>();
export function shadowCopies(on: boolean) { forShadow = on; }
function shapesOf(kind: Kind): BufferGeometry[] {
  const made = forShadow ? shadowKit : kit;
  let list = made.get(kind);
  if (!list) {
    const base = [...kind].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
    list = Array.from({ length: kind === 'bush' || kind === 'stone' ? 3 : kind === 'fruit' ? 1 : VARIANTS }, (_, i) => make(kind, seeded(base + i * 977), base + i * 131));
    made.set(kind, list);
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

// A mountain: one smooth surface over all its ground (terrain.ts says how high it is everywhere), its corners
// shared between its facets and its normals the ground's own, so it shades as one smooth surface; rising out of
// the plain a little inside the edge of its ground (so the road round its foot stays clear and nothing of it lies
// in the plain's own height). What it is made of (meadow in two greens, thin grass over stones, rock, old snow,
// snow) is worked out for every pixel as it is drawn (scene.ts: MAT_ALP), from smooth measures kept at each
// corner: how high it is (meadow, x: altitude, 0 at the plain, 1 some fifty units up), how far its foot has faded
// into the plain (meadow, y), and whether it lies in a hollow or on a ridge (its tone: + hollow, - ridge); its
// steepness the shader reads from its normal. So snow, rock and meadow meet on soft, broken lines that follow the
// ground and never a facet's edge. A few boulders lie about its foot and on its steeper ground. (Its tag is the
// lowest tier's corner; its boxes are its tiers, lowest first; the trees on it are things of their own, standing
// where terrain.ts says the ground is.)
const CELL = 1.45, ALTITUDE = 50;
export const massif: Drawer = function* (_tag, boxes, out) {
  const land = terrainOf([...boxes].sort((a, b) => a.z - b.z).map(({ x, y, w, d }) => ({ x, y, w, d })));
  const foot = land.tiers[0];
  const nx = Math.max(2, Math.round(foot.w / CELL)), ny = Math.max(2, Math.round(foot.d / CELL));
  const cx = foot.w / nx, cy = foot.d / ny;
  // The ground's height on the grid and one more corner all round it (for the slopes at its edge).
  const G = nx + 3, H = new Float32Array(G * (ny + 3));
  // (A great many points: a step at a time, a row each.)
  for (let j = -1; j <= ny + 1; j++) {
    for (let i = -1; i <= nx + 1; i++) H[(j + 1) * G + i + 1] = heightAt(land, foot.x + i * cx, foot.y + j * cy);
    yield;
  }
  const hAt = (i: number, j: number) => H[(Math.min(ny + 1, Math.max(-1, j)) + 1) * G + Math.min(nx + 1, Math.max(-1, i)) + 1];
  const count = (nx + 1) * (ny + 1);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), mw = new Float32Array(count * 2), tone = new Float32Array(count);
  // (Whether a point lies in a hollow or on a ridge: how far the ground round it, a few units off, is above or
  // below it.)
  const R = Math.max(2, Math.round(4.5 / CELL));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const v = j * (nx + 1) + i, x = foot.x + i * cx, y = foot.y + j * cy, z = hAt(i, j);
    const gx = (hAt(i + 1, j) - hAt(i - 1, j)) / (2 * cx), gy = (hAt(i, j + 1) - hAt(i, j - 1)) / (2 * cy);
    const l = Math.sqrt(gx * gx + 1 + gy * gy);
    pos[v * 3] = x; pos[v * 3 + 1] = z; pos[v * 3 + 2] = y;
    nor[v * 3] = -gx / l; nor[v * 3 + 1] = 1 / l; nor[v * 3 + 2] = -gy / l;
    const ring = (hAt(i + R, j) + hAt(i - R, j) + hAt(i, j + R) + hAt(i, j - R)) * 0.5
      + (hAt(i + R, j + R) + hAt(i - R, j - R) + hAt(i + R, j - R) + hAt(i - R, j + R)) * 0.25;
    const cav = Math.max(0, z) > 0 ? ring / 3 - z : 0;
    tone[v] = Math.max(-0.45, Math.min(0.45, cav * 0.16));
    mw[v * 2] = Math.min(1, Math.max(0, z) / ALTITUDE);
    // (Its foot fades into the plain unevenly, so no rim shows: scene.ts.)
    // (All the plain's where the surface meets it, so no line shows there; over the first few units up, unevenly.)
    const f = Math.min(1, Math.max(0, z / (2.2 + noise(x / 11, y / 11, 12) * 2.6)));
    mw[v * 2 + 1] = 1 - f * f * (3 - 2 * f);
  }
  yield;
  const index: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, c = d + 1;
    const za = pos[a * 3 + 1], zb = pos[b * 3 + 1], zc = pos[c * 3 + 1], zd = pos[d * 3 + 1];
    // (Nothing wholly under the plain: it would never show.)
    if (za < 0 && zb < 0 && zc < 0 && zd < 0) continue;
    // (Each square cut along whichever diagonal follows the ground better; facing up.)
    if (Math.abs(za - zc) <= Math.abs(zb - zd)) index.push(a, c, b, a, d, c);
    else index.push(a, d, b, b, d, c);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('meadow', new BufferAttribute(mw, 2));
  g.setAttribute('tone', new BufferAttribute(tone, 1));
  g.setIndex(index);
  yield;
  out.smooth(g, m4.identity(), 'alp');
  g.dispose();
  yield;
  // Boulders (terrain.ts says where they lie), each sunk into the slope so that no side of it stands off the
  // ground.
  const stones = shapesOf('stone');
  let asked = 0;
  for (const b of boulders(land)) {
    if (++asked % 24 === 0) yield;
    if (!b) continue;
    const { x, y, z, r, steep, shape, yaw } = b;
    put(out, pick(stones, shape), ['crag'], x, y, z + r * (0.15 - steep * 0.5), r, r * 0.85, r * 0.75, yaw);
  }
};

