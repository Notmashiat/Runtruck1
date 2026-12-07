// Putting shapes together into one mesh: the world is thousands of small things, and the graphics card draws
// a few big meshes far faster than thousands of small ones. A Shapes collects boxes, rounded boxes, cylinders
// and the like, each with its material (palette.ts), and makes one geometry of them all.
//
// Coordinates. The world's model (miniature.ts) has x and y on the ground and z up. The 3D drawing has y up,
// as three.js does: a point (x, y, z) of the world is (x, z, y) here. Shapes takes the world's coordinates
// (`box`, `at`...) and turns them, so a model is written as the world is.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, IcosahedronGeometry, Matrix3, Matrix4, Quaternion,
  SphereGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M, type MaterialName } from './palette';

// The world's point as the 3D drawing has it.
export const w2t = (x: number, y: number, z: number) => new Vector3(x, z, y);

// How a shape's surfaces get their material: one for all, or one for its top (what faces up) and one for the rest.
export type Paint = MaterialName | { top: MaterialName; side: MaterialName; bottom?: MaterialName };

const UP = new Vector3(0, 1, 0);
// (What counts as thin: a radius under this, in world units.)
export const THIN = 0.3;
const thinRod = (r: number) => (r < THIN ? 1 + Math.round((r / THIN) * 126) : 0);
const thinPole = (r: number, h: number) => (r < THIN && h > r * 8 ? 128 + Math.round((r / THIN) * 127) : 0);
const v = new Vector3(), n = new Vector3();
const nm = new Matrix3();

// A list of numbers that grows, kept as the geometry has them in the end (32-bit floats): a good deal quicker to
// fill than a plain array, and handed over without being copied number by number.
class Floats {
  a = new Float32Array(256);
  length = 0;
  room(more: number) {
    if (this.length + more <= this.a.length) return;
    const b = new Float32Array(Math.max(this.a.length * 2, this.length + more));
    b.set(this.a.subarray(0, this.length));
    this.a = b;
  }
  push(x: number) { this.room(1); this.a[this.length++] = x; }
  push3(x: number, y: number, z: number) { this.room(3); const a = this.a, i = this.length; a[i] = x; a[i + 1] = y; a[i + 2] = z; this.length = i + 3; }
  // (What it holds: a copy, of its own.)
  copy() { return this.a.slice(0, this.length); }
}

export class Shapes {
  private pos = new Floats();
  private nor = new Floats();
  private mat = new Floats();
  private thin = new Floats();
  // (A meadow's greens, blended rather than cut: how far its 'grass' goes toward the deeper 'hill' green, and
  // toward the plain's own colour, at each corner, 0..1. Taken from a geometry's own 'meadow' attribute, if it
  // has one; 0 for everything else. Kept only once something has it.)
  private meadow: number[] | null = null;
  // (Which corners make each triangle, once anything shared its corners between triangles (`smooth`): until then
  // every three corners in a row are a triangle of their own, and no list is kept.)
  private idx: number[] | null = null;

  get size() { return this.pos.length / 3; }

  // Adds a geometry (in the 3D drawing's own coordinates), moved by `m`, painted with `paint`; `thin`, how thin
  // the shape is (see above; 0 for not thin).
  add(g: BufferGeometry, m: Matrix4, paint: Paint, thin = 0) {
    this.put(g, m, paint, thin, false);
  }

  // A smooth shape: a geometry whose triangles share their corners (indexed), each corner's normal the mean of
  // the surface round it, so it shades as one smooth surface with no facets. It may say, per corner, which of
  // several materials it has (a `part` attribute: 0, 1, ... into `paint`, a list; the parts must not share
  // corners) and a little lighter or darker (`tone`: -0.45..0.45, as `tone` below has it). `k`: all of it a
  // little lighter or darker still (as `tone`).
  smooth(g: BufferGeometry, m: Matrix4, paint: MaterialName | readonly MaterialName[], k = 0) {
    this.put(g, m, paint, 0, true, k);
  }

  private put(g: BufferGeometry, m: Matrix4, paint: Paint | readonly MaterialName[], thin: number, keep: boolean, k = 0) {
    const shared = keep && g.index !== null;
    const geo = g.index && !shared ? g.toNonIndexed() : g;
    const base = this.size;
    if (shared && !this.idx) this.idx = Array.from({ length: base }, (_, i) => i);
    const p = geo.getAttribute('position'), q = geo.getAttribute('normal');
    const part = Array.isArray(paint) ? geo.getAttribute('part') : null, tn = geo.getAttribute('tone');
    const list = Array.isArray(paint) ? (paint as readonly MaterialName[]) : null;
    const lift = k * 10;
    const mw = geo.getAttribute('meadow');
    if (mw && !this.meadow) this.meadow = new Array<number>(this.pos.length / 3 * 2).fill(0);
    const meadow = this.meadow;
    nm.getNormalMatrix(m);
    const one = typeof paint === 'string' ? M[paint] : list ? -2 : -1;
    // (Plain arrays of numbers, as most shapes have: read straight from them, a good deal faster than one corner
    // at a time through the attribute; the same arithmetic.)
    const pa = p.array, na = q.array;
    if (one !== -1 && pa instanceof Float32Array && na instanceof Float32Array && (!mw || mw.array instanceof Float32Array)) {
      const e = m.elements, k3 = nm.elements, wa = mw ? mw.array : null;
      const pr = part ? part.array : null, ta = tn ? tn.array : null;
      this.pos.room(p.count * 3); this.nor.room(p.count * 3); this.mat.room(p.count); this.thin.room(p.count);
      for (let i = 0; i < p.count; i++) {
        const x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2];
        this.pos.push3(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        const a = na[i * 3], b = na[i * 3 + 1], c = na[i * 3 + 2];
        const nx = k3[0] * a + k3[3] * b + k3[6] * c, ny = k3[1] * a + k3[4] * b + k3[7] * c, nz = k3[2] * a + k3[5] * b + k3[8] * c;
        const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        this.nor.push3(nx * l, ny * l, nz * l);
        this.thin.push(thin);
        if (meadow) meadow.push(wa ? wa[i * 2] : 0, wa ? wa[i * 2 + 1] : 0);
        const mi = one >= 0 ? one : M[list![pr ? Math.round(pr[i]) : 0]];
        this.mat.push(mi + Math.max(-0.45, Math.min(0.45, (ta ? ta[i] : 0) + lift)));
      }
    } else for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize();
      this.pos.push3(v.x, v.y, v.z);
      this.nor.push3(n.x, n.y, n.z);
      this.thin.push(thin);
      if (meadow) meadow.push(mw ? mw.getX(i) : 0, mw ? mw.getY(i) : 0);
      if (one >= 0 && !tn && !lift) this.mat.push(one);
      else if (one !== -1) {
        const mi = one >= 0 ? one : M[list![part ? Math.round(part.getX(i)) : 0]];
        this.mat.push(mi + Math.max(-0.45, Math.min(0.45, (tn ? tn.getX(i) : 0) + lift)));
      } else {
        const pp = paint as Exclude<Paint, string>;
        this.mat.push(M[n.y > 0.5 ? pp.top : n.y < -0.5 && pp.bottom ? pp.bottom : pp.side]);
      }
    }
    if (shared) {
      const ix = g.index!.array, out = this.idx!;
      for (let i = 0; i < ix.length; i++) out.push(base + ix[i]);
    } else if (this.idx) for (let i = base; i < this.size; i++) this.idx.push(i);
    if (geo !== g) geo.dispose();
  }

  // A little lighter or darker, everything added since vertex `from` (as `size` was then): by `k`, a share of its
  // colour from -0.045 to 0.045 (one container among many not quite the same paint as the next). It rides on the
  // material's number as a fraction, which the surface's shader reads back (scene.ts).
  tone(from: number, k: number) {
    const f = Math.max(-0.45, Math.min(0.45, k * 10));
    const m = this.mat.a;
    for (let i = from; i < this.mat.length; i++) m[i] = Math.round(m[i]) + f;
  }

  // A box in the world's coordinates: from (x, y, z), w along x, d along y, h up. `round`: how round its edges
  // are (world units; 0 for sharp).
  box(x: number, y: number, z: number, w: number, d: number, h: number, paint: Paint, round = 0) {
    if (w <= 0 || d <= 0 || h <= 0) return;
    const r = Math.min(round, w / 2, d / 2, h / 2);
    const g = r > 0.02 ? roundedBox(w, h, d, r) : unitBox;
    const m = new Matrix4().makeTranslation(x + w / 2, z + h / 2, y + d / 2);
    if (g === unitBox) m.multiply(new Matrix4().makeScale(w, h, d));
    this.add(g, m, paint);
  }

  // An upright cylinder (or a cone, with a different top) standing at (x, y, z) on the ground: radius r at its
  // foot and `top` at its head, h tall, with `sides` sides.
  cylinder(x: number, y: number, z: number, r: number, h: number, paint: Paint, top = r, sides = 10) {
    const g = cylinderOf(top, r, sides);
    this.add(g, new Matrix4().makeTranslation(x, z + h / 2, y).multiply(new Matrix4().makeScale(1, h, 1)), paint, thinPole(Math.max(r, top), h));
  }

  // A cylinder lying along a direction: from `a` to `b` (world points), radius r.
  rod(a: [number, number, number], b: [number, number, number], r: number, paint: Paint, sides = 8) {
    const A = w2t(...a), B = w2t(...b);
    const len = A.distanceTo(B);
    if (len <= 0) return;
    const q = new Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize());
    const m = new Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new Vector3(r, len, r));
    // (A thin one is open at its ends, which are too small to see: so it can be widened all round.)
    const thin = thinRod(r);
    this.add(cylinderOf(1, 1, sides, thin > 0), m, paint, thin);
  }

  // A rounded blob (a tree's crown, a cloud's puff): a faceted ball at (x, y, z), radii rx, ry (across the
  // ground) and rz (up). `detail` 0 is twenty facets, 1 eighty.
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Paint, detail = 0) {
    const m = new Matrix4().makeTranslation(x, z, y).multiply(new Matrix4().makeScale(rx, rz, ry));
    this.add(detail >= 2 ? smoothBall : detail === 1 ? ball1 : ball0, m, paint);
  }

  // Everything added, moved by `m` (in the 3D drawing's coordinates), into another Shapes.
  into(other: Shapes, m: Matrix4) {
    const g = this.geometry();
    other.put(g, m, 'white', 0, true);
    // (Keeps each surface's own material.)
    const at = other.mat.length - this.mat.length;
    other.mat.a.set(this.mat.a.subarray(0, this.mat.length), at);
    other.thin.a.set(this.thin.a.subarray(0, this.thin.length), at);
    for (let i = 0; i < this.mat.length; i++) {
      if (this.meadow) {
        other.meadow ??= new Array<number>(at * 2).fill(0);
        other.meadow[(at + i) * 2] = this.meadow[i * 2]; other.meadow[(at + i) * 2 + 1] = this.meadow[i * 2 + 1];
      } else if (other.meadow) { other.meadow[(at + i) * 2] = 0; other.meadow[(at + i) * 2 + 1] = 0; }
    }
    g.dispose();
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos.copy(), 3));
    g.setAttribute('normal', new BufferAttribute(this.nor.copy(), 3));
    g.setAttribute('mat', new BufferAttribute(this.mat.copy(), 1));
    const at = new Uint8Array(this.thin.length * 2), thin = this.thin.a;
    for (let i = 0; i < this.thin.length; i++) at[i * 2 + 1] = thin[i];
    g.setAttribute('aothin', new BufferAttribute(at, 2, true));
    // (Only where there is a meadow: a mesh without one reads 0, 0, the generic default, never set otherwise.)
    const meadow = this.meadow;
    if (meadow) {
      const mw = new Uint8Array(this.thin.length * 2);
      for (let i = 0; i < mw.length; i++) mw[i] = Math.round(Math.min(1, Math.max(0, meadow[i] ?? 0)) * 255);
      g.setAttribute('meadow', new BufferAttribute(mw, 2, true));
    }
    if (this.idx) g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// (Shared shapes, made once.)
const unitBox = new BoxGeometry(1, 1, 1);
const ball0 = new IcosahedronGeometry(1, 0);
const ball1 = new IcosahedronGeometry(1, 1);
const smoothBall = new SphereGeometry(1, 14, 10);
const cylinders = new Map<string, BufferGeometry>();
function cylinderOf(top: number, bottom: number, sides: number, open = false): BufferGeometry {
  const key = `${top}|${bottom}|${sides}|${open}`;
  let g = cylinders.get(key);
  if (!g) { g = new CylinderGeometry(top, bottom, 1, sides, 1, open); cylinders.set(key, g); }
  return g;
}
const rounded = new Map<string, BufferGeometry>();
function roundedBox(w: number, h: number, d: number, r: number): BufferGeometry {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}|${r.toFixed(2)}`;
  let g = rounded.get(key);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, 1, r); rounded.set(key, g); }
  return g;
}
