// Flat faces for the fine parts of a model: a window's frame and glass, a roof's courses, a wall's boards. The
// camera only ever sees a thing's top and its faces toward +x and +y, so the fine parts are made of just those
// faces; what throws a shadow worth seeing stays a whole solid (geometry.ts: Shapes.box).
import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import type { Shapes } from '../geometry';
import type { MaterialName } from '../palette';

export type V3 = [number, number, number];   // a point of the world: x, y on the ground, z up
const IDENTITY = new Matrix4();
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Flat faces, gathered by material and added to the mesh in one go. Each face is given by its corners (world
// points) and the way it looks (`toward`): it is turned to face that way, whichever order its corners come in.
export class Quads {
  private by = new Map<MaterialName, { p: number[]; n: number[] }>();
  // (`lit`: the way it is lit from, where that is not the way it faces: a roof course's thin edge, lit as the
  // slope it lies on, so that it never glints by itself.)
  tri(m: MaterialName, a: V3, b: V3, c: V3, toward: V3, lit?: V3) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) return;
    const out = nx * toward[0] + ny * toward[1] + nz * toward[2] > 0;
    const s = (out ? 1 : -1) / l;
    nx *= s; ny *= s; nz *= s;
    if (lit) { nx = lit[0]; ny = lit[1]; nz = lit[2]; }
    let list = this.by.get(m);
    if (!list) { list = { p: [], n: [] }; this.by.set(m, list); }
    // (The drawing has y up: a world point (x, y, z) is (x, z, y) there, which turns a triangle over.)
    const [q, r] = out ? [c, b] : [b, c];
    list.p.push(a[0], a[2], a[1], q[0], q[2], q[1], r[0], r[2], r[1]);
    list.n.push(nx, nz, ny, nx, nz, ny, nx, nz, ny);
  }
  quad(m: MaterialName, a: V3, b: V3, c: V3, d: V3, toward: V3, lit?: V3) { this.tri(m, a, b, c, toward, lit); this.tri(m, a, c, d, toward, lit); }
  // A flat piece on a wall toward +y (`along` 'x') or +x ('y'), `off` proud of the wall's `plane`.
  plate(m: MaterialName, along: 'x' | 'y', plane: number, u0: number, u1: number, z0: number, z1: number, off: number) {
    if (u1 <= u0 || z1 <= z0) return;
    const p = plane + off;
    if (along === 'x') this.quad(m, [u0, p, z0], [u1, p, z0], [u1, p, z1], [u0, p, z1], [0, 1, 0]);
    else this.quad(m, [p, u0, z0], [p, u1, z0], [p, u1, z1], [p, u0, z1], [1, 0, 0]);
  }
  // A box's three seen faces: its top, and its sides toward +x and +y.
  box(m: MaterialName, x: number, y: number, z: number, w: number, d: number, h: number, top: MaterialName = m) {
    const X = x + w, Y = y + d, Z = z + h;
    this.quad(top, [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z], [0, 0, 1]);
    this.quad(m, [X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z], [1, 0, 0]);
    this.quad(m, [x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z], [0, 1, 0]);
  }
  // A long low solid with its top edges cut off at a slant (a clipped hedge): all its sides, so it throws a shadow.
  bar(m: MaterialName, x: number, y: number, w: number, d: number, h: number, c = 0.3) {
    const X = x + w, Y = y + d, s = h - c;
    this.quad(m, [x + c, y + c, h], [X - c, y + c, h], [X - c, Y - c, h], [x + c, Y - c, h], [0, 0, 1]);
    const side = (a: V3, b: V3, ai: V3, bi: V3, n: V3) => {
      this.quad(m, [a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], s], [a[0], a[1], s], n);
      this.quad(m, [a[0], a[1], s], [b[0], b[1], s], bi, ai, [n[0], n[1], 1]);
    };
    side([x, Y, 0], [X, Y, 0], [x + c, Y - c, h], [X - c, Y - c, h], [0, 1, 0]);
    side([X, y, 0], [X, Y, 0], [X - c, y + c, h], [X - c, Y - c, h], [1, 0, 0]);
    side([x, y, 0], [X, y, 0], [x + c, y + c, h], [X - c, y + c, h], [0, -1, 0]);
    side([x, y, 0], [x, Y, 0], [x + c, y + c, h], [x + c, Y - c, h], [-1, 0, 0]);
  }
  // A little four-sided point (a flower, a tuft, a post's cap).
  tip(m: MaterialName, x: number, y: number, z: number, r: number, h: number) {
    const t: V3 = [x, y, z + h];
    const c: V3[] = [[x - r, y - r, z], [x + r, y - r, z], [x + r, y + r, z], [x - r, y + r, z]];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4];
      this.tri(m, a, b, t, [(a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y, 0.5]);
    }
  }
  into(out: Shapes) {
    for (const [m, l] of this.by) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(l.p), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(l.n), 3));
      out.add(g, IDENTITY, m);
      g.dispose();
    }
    this.by.clear();
  }
}
