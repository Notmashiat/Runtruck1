// The port, the sea and the airfield: gantry cranes ('crane'), shipping containers ('container'), the ship at the
// quay ('ship') and its tug ('tug'), the lighthouse ('lighthouse'), the pier ('pier') and its big wheel ('wheel'),
// buoys ('buoy'), the liner out at sea ('liner'), a very large duck ('duck'), boats under sail ('sailboat'),
// aircraft ('plane') and the wind turbines' towers ('turbine'; their rotors turn, and are drawn in vehicles.ts).
// Each is drawn from its tag (miniature.ts) and its boxes, and stays on the ground its boxes stand on.
//
// The camera always looks at the world from the same side (from +x, +y and above: scene.ts), so a small detail
// is drawn only with the faces that can be seen (a `shell`): a container's ribs, a railing's posts. Larger
// parts are whole boxes, so that their shadows are whole too.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { DEPOT, type Heading, type Mat } from '../../miniature';
import type { Paint, Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import { lightOnWater } from '../water';
import { brandMark } from './vehicles';
import type { Drawer } from './common';

type P3 = readonly [number, number, number];

// — geometries of our own, each made once —

// Triangles given in the world's coordinates (x, y on the ground, z up), each turned to face away from a point
// inside the solid it bounds (so a part is never drawn inside out), with flat normals, or with the normals given.
export class Facets {
  private pos: number[] = [];
  private nor: number[] = [];
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly n = new Vector3();

  tri(p: P3, q: P3, r: P3, inside: P3, normals?: [P3, P3, P3]) {
    // (As the 3D drawing has them: x, z up, y.)
    this.a.set(p[0], p[2], p[1]);
    this.b.set(q[0], q[2], q[1]);
    this.c.set(r[0], r[2], r[1]);
    this.n.subVectors(this.b, this.a).cross(this.c.clone().sub(this.a));
    const out = (this.a.x - inside[0]) * this.n.x + (this.a.y - inside[2]) * this.n.y + (this.a.z - inside[1]) * this.n.z >= 0;
    const order = out ? [this.a, this.b, this.c] : [this.a, this.c, this.b];
    const ns = normals ? (out ? normals : [normals[0], normals[2], normals[1]]) : null;
    this.n.normalize().multiplyScalar(out ? 1 : -1);
    order.forEach((v, i) => {
      this.pos.push(v.x, v.y, v.z);
      if (ns) { const m = ns[i]; const l = Math.hypot(m[0], m[1], m[2]) || 1; this.nor.push(m[0] / l, m[2] / l, m[1] / l); } else this.nor.push(this.n.x, this.n.y, this.n.z);
    });
  }
  quad(p: P3, q: P3, r: P3, s: P3, inside: P3, normals?: [P3, P3, P3, P3]) {
    this.tri(p, q, r, inside, normals && [normals[0], normals[1], normals[2]]);
    this.tri(p, r, s, inside, normals && [normals[0], normals[2], normals[3]]);
  }
  // A box's faces: all six, or only those named of the three that face the camera ('x', 'y', 'z': +x, +y, top).
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, seen = '') {
    const i: P3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const all = !seen;
    if (all || seen.includes('x')) this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], i);
    if (all || seen.includes('y')) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], i);
    if (all || seen.includes('z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], i);
    if (!all) return;
    this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], i);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], i);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], i);
  }
  // A box with its edges and corners cut off at 45° by r: the cuts catch the light as a rounded edge does, at
  // under half a rounded box's cost.
  chamfered(w: number, d: number, h: number, r: number) {
    const size = [w, d, h];
    const inside: P3 = [w / 2, d / 2, h / 2];
    // (A point on the box: on each axis, its side (-1 low, 1 high), and whether it is set in from that side by r.)
    const pt = (side: number[], inset: boolean[]): P3 => side.map((sd, k) => {
      const lo = inset[k] ? r : 0, hi = size[k] - lo;
      return sd < 0 ? lo : hi;
    }) as unknown as P3;
    const sides = [-1, 1];
    for (let a = 0; a < 3; a++) for (const sa of sides) {
      // The face, set in from its four edges.
      const b = (a + 1) % 3, c = (a + 2) % 3;
      const corner = (sb: number, sc: number) => {
        const sd = [0, 0, 0], ins = [true, true, true];
        sd[a] = sa; sd[b] = sb; sd[c] = sc; ins[a] = false;
        return pt(sd, ins);
      };
      this.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), inside);
      // The cut along the edge where this face meets the next axis's faces (each edge once).
      for (const sb of sides) {
        const along = (sc: number, onA: boolean): P3 => {
          const sd = [0, 0, 0], ins = [true, true, true];
          sd[a] = sa; sd[b] = sb; sd[c] = sc; ins[onA ? a : b] = false;
          return pt(sd, ins);
        };
        this.quad(along(-1, true), along(1, true), along(1, false), along(-1, false), inside);
      }
    }
    // The corners.
    for (const sx of sides) for (const sy of sides) for (const sz of sides) {
      const sd = [sx, sy, sz];
      this.tri(pt(sd, [false, true, true]), pt(sd, [true, false, true]), pt(sd, [true, true, false]), inside);
    }
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    return g;
  }
}
const cache = new Map<string, BufferGeometry>();
const once = (key: string, make: () => BufferGeometry) => {
  let g = cache.get(key);
  if (!g) { g = make(); cache.set(key, g); }
  return g;
};

// A unit box's seen faces (all three, or some), to be moved and stretched to any small detail; a single face
// of one, facing +x, +y or up, is a pane: a window, a seam, a stripe on a wall.
const faceOf = (faces: string) => once(`faces|${faces}`, () => { const f = new Facets(); f.box(0, 0, 0, 1, 1, 1, faces); return f.geometry(); });
const PANE = { x: faceOf('x'), y: faceOf('y'), z: faceOf('z') };
const m4 = new Matrix4();
// A pane: the face a box from (x, y, z), w by d by h, shows on its thinnest side (+x, +y or the top).
export function pane(out: Shapes, x: number, y: number, z: number, w: number, d: number, h: number, paint: Paint) {
  const axis = w <= d && w <= h ? 'x' : d <= h ? 'y' : 'z';
  out.add(PANE[axis], m4.makeScale(Math.max(w, 1e-3), Math.max(h, 1e-3), Math.max(d, 1e-3)).setPosition(x, z, y), paint);
}
// A box with chamfered edges (see Facets.chamfered), r the size of the cut.
export function bevel(out: Shapes, x: number, y: number, z: number, w: number, d: number, h: number, paint: Paint, r = 0.2) {
  const k = Math.min(r, w / 2.5, d / 2.5, h / 2.5);
  const g = once(`bevel|${w.toFixed(2)}|${d.toFixed(2)}|${h.toFixed(2)}|${k.toFixed(2)}`, () => { const f = new Facets(); f.chamfered(w, d, h, k); return f.geometry(); });
  out.add(g, m4.makeTranslation(x, z, y), paint);
}
// A shell: a small box drawn with only its seen faces (all three, or those named: see Facets.box).
export function shell(out: Shapes, x: number, y: number, z: number, w: number, d: number, h: number, paint: Paint, faces = 'xyz') {
  if (w <= 0 || d <= 0 || h <= 0) return;
  out.add(faceOf(faces), m4.makeScale(w, h, d).setPosition(x, z, y), paint);
}

// A hull, a unit long (along x, the bow at +x), a unit across and a unit deep, cut to the band of its depth from
// z0 to z1 (so each band can have its own paint), its deck on top if `deck`. `bow` is how much of its length the
// bow takes; `flare` how much narrower it is at the keel than at the deck; `rake` how far the stem leans back.
export function hullBand(bow: number, flare: number, rake: number, z0: number, z1: number, deck: boolean): BufferGeometry {
  return once(`hull|${bow}|${flare}|${rake}|${z0}|${z1}|${deck}`, () => {
    const ring = (z: number): P3[] => {
      const half = 0.5 * (1 - flare * (1 - z));
      const tip = 0.5 - rake * (1 - z), stern = -0.5 + 0.4 * rake * (1 - z);
      const start = tip - bow;
      const side: [number, number][] = [[stern, 0.62 * half], [stern + 0.03, 0.94 * half], [stern + 0.09, half], [start, half]];
      for (const t of [0.3, 0.55, 0.75, 0.9]) side.push([start + (tip - start) * t, half * Math.cos((t * Math.PI) / 2) ** 0.8]);
      // (Round from the port side to the starboard side, through the tip.)
      return [...side.map(([x, y]): P3 => [x, -y, z]), [tip, 0, z], ...side.reverse().map(([x, y]): P3 => [x, y, z])];
    };
    const a = ring(z0), b = ring(z1);
    const f = new Facets();
    const inside: P3 = [0, 0, (z0 + z1) / 2];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      f.quad(a[i], a[j], b[j], b[i], inside);
    }
    if (deck) for (let i = 0; i < b.length; i++) f.tri([0, 0, z1], b[i], b[(i + 1) % b.length], [0, 0, z1 - 0.5]);
    if (z0 === 0) for (let i = 0; i < a.length; i++) f.tri([0, 0, 0], a[i], a[(i + 1) % a.length], [0, 0, 0.5]);
    return f.geometry();
  });
}

// A round body along x (a fuselage, an engine, a nacelle), smooth: stations of [x, radius, height of its axis].
export function lathe(key: string, stations: [number, number, number][], sides: number): BufferGeometry {
  return once(`lathe|${key}`, () => {
    const f = new Facets();
    const at = (s: [number, number, number], k: number): P3 => {
      const a = (k / sides) * Math.PI * 2;
      return [s[0], Math.cos(a) * s[1], s[2] + Math.sin(a) * s[1]];
    };
    for (let i = 0; i + 1 < stations.length; i++) {
      const s = stations[i], t = stations[i + 1];
      const slope = (s[1] - t[1]) / Math.max(1e-6, t[0] - s[0]);
      const inside: P3 = [(s[0] + t[0]) / 2, 0, (s[2] + t[2]) / 2];
      for (let k = 0; k < sides; k++) {
        const nrm = (kk: number): P3 => { const a = (kk / sides) * Math.PI * 2; return [slope, Math.cos(a), Math.sin(a)]; };
        f.quad(at(s, k), at(s, k + 1), at(t, k + 1), at(t, k), inside, [nrm(k), nrm(k + 1), nrm(k + 1), nrm(k)]);
      }
    }
    return f.geometry();
  });
}

// A flat plate with straight edges (a wing, a fin, a sail): a polygon in the x-y plane, `thick` deep, its outline
// convex. Turned upright with a matrix where it has to stand.
export function plate(key: string, outline: [number, number][], thick: number): BufferGeometry {
  return once(`plate|${key}`, () => {
    const f = new Facets();
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const inside: P3 = [cx, cy, 0];
    const lo = outline.map(([x, y]): P3 => [x, y, -thick / 2]), hi = outline.map(([x, y]): P3 => [x, y, thick / 2]);
    for (let i = 1; i + 1 < outline.length; i++) { f.tri(lo[0], lo[i], lo[i + 1], inside); f.tri(hi[0], hi[i], hi[i + 1], inside); }
    for (let i = 0; i < outline.length; i++) { const j = (i + 1) % outline.length; f.quad(lo[i], lo[j], hi[j], hi[i], inside); }
    return f.geometry();
  });
}

// — a thing's own frame —

// A thing is often made about its own centre, facing +x, then turned to face its way (a quarter turn at a time,
// as the world's model turns it: miniature.ts, placed). A Frame draws in those coordinates.
const YAW: Record<Heading, number> = { x: 0, y: Math.PI / 2, '-x': Math.PI, '-y': -Math.PI / 2 };
export class Frame {
  readonly out: Shapes;
  readonly x: number;
  readonly y: number;
  private readonly c: number;
  private readonly s: number;
  private readonly yaw: number;
  constructor(out: Shapes, x: number, y: number, heading: Heading = 'x') {
    this.out = out;
    this.x = x;
    this.y = y;
    this.yaw = YAW[heading];
    this.c = Math.round(Math.cos(this.yaw));
    this.s = Math.round(Math.sin(this.yaw));
  }
  p(lx: number, ly: number, z: number): [number, number, number] {
    return [this.x + this.c * lx - this.s * ly, this.y + this.s * lx + this.c * ly, z];
  }
  private rect(lx: number, ly: number, w: number, d: number) {
    const [ax, ay] = this.p(lx, ly, 0), [bx, by] = this.p(lx + w, ly + d, 0);
    return [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)] as const;
  }
  box(lx: number, ly: number, z: number, w: number, d: number, h: number, paint: Paint, round = 0) {
    const [x, y, ww, dd] = this.rect(lx, ly, w, d);
    if (round > 0) bevel(this.out, x, y, z, ww, dd, h, paint, round);
    else this.out.box(x, y, z, ww, dd, h, paint);
  }
  shell(lx: number, ly: number, z: number, w: number, d: number, h: number, paint: Paint) {
    const [x, y, ww, dd] = this.rect(lx, ly, w, d);
    shell(this.out, x, y, z, ww, dd, h, paint);
  }
  pane(lx: number, ly: number, z: number, w: number, d: number, h: number, paint: Paint) {
    const [x, y, ww, dd] = this.rect(lx, ly, w, d);
    pane(this.out, x, y, z, ww, dd, h, paint);
  }
  rod(a: P3, b: P3, r: number, paint: Paint, sides = 6) {
    this.out.rod(this.p(a[0], a[1], a[2]), this.p(b[0], b[1], b[2]), r, paint, sides);
  }
  cylinder(lx: number, ly: number, z: number, r: number, h: number, paint: Paint, top = r, sides = 10) {
    const [x, y] = this.p(lx, ly, 0);
    this.out.cylinder(x, y, z, r, h, paint, top, sides);
  }
  blob(lx: number, ly: number, z: number, rx: number, ry: number, rz: number, paint: Paint, detail = 0) {
    const [x, y] = this.p(lx, ly, 0);
    const across = this.s !== 0;
    this.out.blob(x, y, z, across ? ry : rx, across ? rx : ry, rz, paint, detail);
  }
  // A plate (see plate) stood upright in the thing's own plane, its outline's y as height.
  upright(g: BufferGeometry, lx: number, ly: number, paint: Paint) {
    const [x, y] = this.p(lx, ly, 0);
    const m = new Matrix4().makeTranslation(x, 0, y).multiply(new Matrix4().makeRotationY(-this.yaw)).multiply(new Matrix4().makeRotationX(-Math.PI / 2));
    this.out.add(g, m, paint);
  }
  // A light by the water, at (lx, ly) and height z (see water.ts).
  light(lx: number, ly: number, z: number, width: number, strength: number) {
    const [x, y] = this.p(lx, ly, 0);
    lightOnWater(x, y, z, width, strength);
  }
  // A geometry of our own (in the world's coordinates about the thing's centre, facing +x), moved to (lx, ly,
  // z) and stretched by (sx, sy, sz) along the thing's own axes.
  add(g: BufferGeometry, lx: number, ly: number, z: number, sx: number, sy: number, sz: number, paint: Paint) {
    const [x, y] = this.p(lx, ly, 0);
    const m = new Matrix4().makeRotationY(-this.yaw).multiply(new Matrix4().makeScale(sx, sz, sy));
    m.setPosition(x, z, y);
    this.out.add(g, m, paint);
  }
}

// — shipping containers —

// The world's crate colours, as containers are painted (never a colour that lights up by night).
const CRATE: Partial<Record<Mat, MaterialName>> = {
  wine: 'container1', sun: 'container4', pallet: 'pallet', panel: 'panel', white: 'container3', glass: 'container2',
};
const crateOf = (m: Mat): MaterialName => CRATE[m] ?? 'container3';

// A container, w by d by h, from its corner: a steel box with its frame (corner posts, top and bottom rails), the
// corrugation along its long side and the locking bars on its doors, at the end the camera sees.
function containerGeometry(w: number, d: number, h: number, body = true): BufferGeometry {
  return once(`container|${w}|${d}|${h}|${body}`, () => {
    const f = new Facets();
    const long = w >= d;
    // (In its own terms: u along its length L, v across it, W wide; the seen side is v = W, the seen end u = L.)
    const L = long ? w : d, W = long ? d : w;
    const at = (u: number, v: number, z: number): P3 => (long ? [u, v, z] : [v, u, z]);
    // (A part of the frame, with the seen faces named in its own terms: 'u' its end, 'v' its side, 'z' its top.)
    const part = (u0: number, v0: number, z0: number, u1: number, v1: number, z1: number, faces = 'uvz') => {
      const [x0, y0] = at(u0, v0, 0), [x1, y1] = at(u1, v1, 0);
      const seen = faces.replace('u', long ? 'x' : 'y').replace('v', long ? 'y' : 'x');
      f.box(Math.min(x0, x1), Math.min(y0, y1), z0, Math.max(x0, x1), Math.max(y0, y1), z1, seen);
    };
    const quad = (p: P3, q: P3, r: P3, s: P3, inside: P3) => f.quad(at(p[0], p[1], p[2]), at(q[0], q[1], q[2]), at(r[0], r[1], r[2]), at(s[0], s[1], s[2]), at(inside[0], inside[1], inside[2]));
    const P = 0.09, POST = 0.32, RAIL = 0.34;
    if (body) f.box(0, 0, 0, w, d, h);
    // The frame.
    part(L - POST, W - POST, 0, L + P, W + P, h);
    part(0, W - POST, 0, POST, W + P, h, 'uv');
    part(L - POST, 0, 0, L + P, POST, h, 'uv');
    part(POST, W - RAIL, h - RAIL, L - POST, W + P, h);
    part(L - RAIL, POST, h - RAIL, L + P, W - POST, h, 'uz');
    part(POST, W - RAIL, 0, L - POST, W + P, RAIL, 'v');
    // The corrugation: ribs standing out from the long side, each with its flat face and the slope that faces
    // the seen end (the slope away from it is edge on, and never seen).
    const ribs = Math.max(3, Math.round((L - 2 * POST) / 1.25));
    const pitch = (L - 2 * POST) / ribs, z0 = RAIL, z1 = h - RAIL, out = W + P * 0.75;
    for (let i = 0; i < ribs; i++) {
      const u0 = POST + i * pitch + pitch * 0.18, u1 = u0 + pitch * 0.38, u2 = u1 + pitch * 0.2;
      const inside: P3 = [u1, W - 0.5, (z0 + z1) / 2];
      quad([u0, out, z0], [u1, out, z0], [u1, out, z1], [u0, out, z1], inside);
      quad([u1, out, z0], [u2, W, z0], [u2, W, z1], [u1, out, z1], inside);
    }
    // The doors: two leaves, each with two locking bars, and the leaves' own corrugation between them (ribs
    // standing out from the end, each its flat face and the slope toward the seen side).
    for (const k of [0.17, 0.36, 0.64, 0.83]) part(L, W * k - 0.07, RAIL + 0.15, L + P * 0.9, W * k + 0.07, h - RAIL - 0.15, 'uv');
    for (const k of [0.08, 0.265, 0.5, 0.735, 0.92]) {
      const v0 = W * k - 0.12, v1 = W * k + 0.1, v2 = v1 + 0.08, uo = L + P * 0.55;
      const inside: P3 = [L - 0.5, W * k, (z0 + z1) / 2];
      quad([uo, v0, z0], [uo, v1, z0], [uo, v1, z1], [uo, v0, z1], inside);
      quad([uo, v1, z0], [L, v2, z0], [L, v2, z1], [uo, v1, z1], inside);
    }
    // The door's middle seam.
    part(L, W / 2 - 0.03, RAIL, L + P * 0.95, W / 2 + 0.03, h - RAIL, 'u');
    return f.geometry();
  });
}
function containerAt(out: Shapes, x: number, y: number, z: number, w: number, d: number, h: number, paint: MaterialName) {
  out.add(containerGeometry(w, d, h), m4.makeTranslation(x, z, y), paint);
}

// (Some containers wear the brand's mark on the side the camera sees, in a colour that shows on their paint.)
const MARKED: Partial<Record<MaterialName, [MaterialName, MaterialName]>> = {
  container1: ['white', 'sun'], container3: ['wine', 'sun'], container4: ['white', 'wine'], container2: ['white', 'wine'], panel: ['white', 'sun'],
};
const mm = new Matrix4();
const CRATES: MaterialName[] = ['container1', 'container2', 'container3', 'container4', 'pallet', 'panel'];
export const container: Drawer = (_tag, boxes, out) => {
  for (const whole of boxes) {
    // (A box twice a container's width is two, side by side with a gap between, the second in a paint of its own.)
    const two = Math.min(whole.w, whole.d) > 7;
    for (let half = 0; half < (two ? 2 : 1); half++) {
      const b = !two ? whole : whole.w < whole.d ? { ...whole, x: whole.x + half * (whole.w / 2 + 0.025), w: whole.w / 2 - 0.05 } : { ...whole, y: whole.y + half * (whole.d / 2 + 0.025), d: whole.d / 2 - 0.05 };
      const pick = Math.abs(Math.sin(b.x * 7.31 + b.y * 3.17 + b.z * 11.3) * 4373.1) % 1;
      const paint = half ? CRATES[Math.floor(pick * CRATES.length)] : crateOf(b.mat);
      const from = out.size;
      containerAt(out, b.x, b.y, b.z, b.w, b.d, b.h, paint);
      // (No two quite the same paint: a little lighter or darker, by chance.)
      out.tone(from, (Math.abs(Math.sin(b.x * 3.731 + b.y * 17.17 + b.z * 5.3) * 9631.7) % 1 - 0.5) * 0.08);
      const colours = MARKED[paint];
      const r = Math.abs(Math.sin(b.x * 12.9898 + b.y * 78.233 + b.z * 37.719) * 43758.5453) % 1;
      if (!colours || r > 0.22 || (two && !half)) continue;
      const mh = b.h * 0.56;
      if (b.w >= b.d) mm.makeTranslation(b.x + b.w * 0.5, b.z + b.h / 2, b.y + b.d + 0.1);
      else mm.makeRotationY(Math.PI / 2).setPosition(b.x + b.w + 0.1, b.z + b.h / 2, b.y + b.d * 0.5);
      brandMark(out, mm, mh, colours[0], colours[1], 0.06);
    }
  }
};

// — the ship-to-shore cranes —

// A crane at the quay: four legs on bogies that run along the quay's rails, braced, a portal beam over each
// pair; the boom out over the ship on two box girders, held up by stays from the A-frame over the legs; the
// machinery house at the back. Cyprus teal, with mint walkways. Its legs stand wide enough apart for a container
// to pass between them, lengthwise. What moves on it (the trolley with the driver's cab, the ropes, the spreader
// and the container it carries) is the world's life (life.ts), drawn from the parts below.
// (Where a crane's parts are, from its tag: the middle of its boom's width, how far apart its girders' inner
// faces are, the height of the girders' feet, where along the boom the quay's waiting trailer stands, how high
// the spreader is parked, and how high the trailer's deck is.)
export const CRANE = { mid: 6, clear: 13.2, girder: 24.2, quay: 18, park: 21, deck: 1.5 };
export const crane: Drawer = (tag, _boxes, out) => {
  // (The depot's own, across the road from your yard, is a gantry on rails: below.)
  if (tag.heading === 'y') { gantry(out); return; }
  const x0 = tag.x, y = tag.y, yc = y + CRANE.mid;
  const S: MaterialName = 'wine';
  const yA = yc - 8.5, yB = yc + 6.5, D = 17;
  const legX = [x0 + 8, x0 + 26], legY = [yA, yB];
  // Legs, each on a bogie of wheels, with a coral band at its foot.
  for (const lx of legX) {
    for (const ly of legY) {
      bevel(out, lx, ly, 2.6, 2, 2, 19.2, S, 0.18);
      shell(out, lx - 0.1, ly - 0.1, 1.6, 2.2, 2.2, 1.2, 'brand');
      const by = ly === yA ? yA : yB - 1.4;
      out.box(lx - 0.3, by, 0.5, 2.6, 3.4, 1.1, 'steel');
      for (const wy of [by + 0.85, by + 2.55]) out.rod([lx - 0.35, wy, 0.45], [lx + 2.35, wy, 0.45], 0.45, 'dark', 5);
    }
    // (The sill along the rails between the two legs, and the portal beam over them.)
    out.box(lx - 0.1, yA + 2, 1.6, 2.2, D - 4, 1.2, S);
    bevel(out, lx - 0.2, yA, 21.8, 2.4, D, 2.4, S, 0.2);
  }
  // Each side's frame: a tie between the legs and its braces.
  for (const ly of legY) {
    const yy = ly + 1;
    out.box(x0 + 10, ly + 0.3, 11.6, 16, 1.4, 1.2, S);
    out.rod([x0 + 10, yy, 3.2], [x0 + 18, yy, 11.6], 0.3, S, 4);
    out.rod([x0 + 26, yy, 3.2], [x0 + 18, yy, 11.6], 0.3, S, 4);
    out.rod([x0 + 10, yy, 12.8], [x0 + 26, yy, 21.8], 0.3, S, 4);
  }
  // The boom: two box girders the whole length, tied across at its ends, with mint walkways and handrails along
  // their tops, and the rail the trolley runs on along each one's inner edge.
  const gy = [yc - CRANE.clear / 2 - 1.6, yc + CRANE.clear / 2];
  for (const g of gy) {
    bevel(out, x0, g, CRANE.girder, 58, 1.6, 2.2, { top: 'sun', side: S }, 0.15);
    out.rod([x0 + 0.5, g + 0.8, 27.0], [x0 + 57.5, g + 0.8, 27.0], 0.1, 'sun', 4);
    for (let px = x0 + 0.5; px < x0 + 58; px += 5.7) out.rod([px, g + 0.8, 26.4], [px, g + 0.8, 27.0], 0.07, 'sun', 4);
  }
  for (const g of [gy[0] + 1.5, gy[1] - 0.25]) out.box(x0 + 9.5, g, CRANE.girder + 0.25, 48, 0.35, 0.2, 'steel');
  for (const px of [x0 + 1.5, x0 + 56]) shell(out, px, gy[0] + 1.5, CRANE.girder + 0.3, 0.9, CRANE.clear + 0.2, 0.9, S);
  // The A-frame over the legs, and the stays from its head to the boom's ends.
  const apex = x0 + 17.5, top = 33.2;
  for (const sy of [gy[0] + 0.8, gy[1] + 0.8]) {
    out.rod([x0 + 9, sy, 26.2], [apex, sy, top], 0.5, S);
    out.rod([x0 + 26, sy, 26.2], [apex, sy, top], 0.5, S);
    out.rod([apex, sy, top], [x0 + 57, sy, 26.5], 0.17, S, 3);
    out.rod([apex, sy, top], [x0 + 41, sy, 26.5], 0.17, S, 3);
    out.rod([apex, sy, top], [x0 + 1.5, sy, 26.5], 0.2, S, 3);
  }
  bevel(out, apex - 1, gy[0] + 0.1, top - 0.8, 2, CRANE.clear + 3, 1.4, S, 0.15);
  // Lights: red ones on the head and the boom's tip, floodlights under the girders over the ship and the quay.
  shell(out, apex - 0.3, yc - 0.3, top + 0.6, 0.6, 0.6, 0.6, 'taillamp');
  shell(out, x0 + 56.2, yc - 0.3, CRANE.girder + 1.2, 0.6, 0.6, 0.6, 'taillamp');
  for (const fx of [x0 + 14, x0 + 34, x0 + 50]) for (const g of gy) shell(out, fx, g + 0.4, 23.6, 0.9, 0.8, 0.6, 'headlamp');
  lightOnWater(x0 + 57.5, yc, 26.4, 1.2, 0.9);
  lightOnWater(x0 + 50, yc, 23.6, 4, 0.6);
  // The machinery house on the back of the boom.
  bevel(out, x0 + 0.6, yc - 5.6, 26.4, 8.4, 11.2, 3.6, { top: 'roofmetal', side: 'white' }, 0.3);
  pane(out, x0 + 1.6, yc + 5.62, 27.8, 6.2, 0, 0.9, 'window');
  pane(out, x0 + 9.02, yc - 4.4, 27.8, 0, 8.8, 0.9, 'window');
  shell(out, x0 + 2.5, yc - 2.5, 30, 2, 2, 0.7, 'steel');
  // On the quay between the legs of the two cranes that work the ship: a trailer waiting for its container, a
  // skeleton of two long beams on its axles and its landing legs, with the pins the container sits on.
  if (tag.y < 340) {
    const tx = x0 + CRANE.quay, ty = yc - 6.3;
    for (const bx of [tx - 1.0, tx + 0.6]) out.box(bx, ty, 1.0, 0.4, 12.6, 0.5, 'dark');
    for (const cy of [ty, ty + 4.1, ty + 8.2, ty + 12.2]) out.box(tx - 1.95, cy, 1.15, 3.9, 0.4, 0.35, 'steel');
    for (const ay of [ty + 9.3, ty + 11.2]) {
      out.rod([tx - 2.0, ay, 0.7], [tx - 1.1, ay, 0.7], 0.7, 'tyre', 10);
      out.rod([tx + 1.1, ay, 0.7], [tx + 2.0, ay, 0.7], 0.7, 'tyre', 10);
      out.rod([tx + 2.0, ay, 0.7], [tx + 2.04, ay, 0.7], 0.38, 'metal', 8);
    }
    for (const bx of [tx - 1.3, tx + 0.9]) { out.box(bx, ty + 2.2, 0.2, 0.4, 0.4, 0.85, 'steel'); out.box(bx - 0.15, ty + 2.05, 0, 0.7, 0.7, 0.2, 'steel'); }
    out.box(tx - 1.6, ty + 12.5, 0.9, 3.2, 0.12, 0.5, 'taillamp');
  }
};
// The trolley, about the middle of the boom's width where it stands along it (x along the boom): a frame across
// the two girders on its wheels, the hoist's machinery on it, a lamp under it, and the driver's cab hung behind.
export function craneTrolley(out: Shapes, clear = CRANE.clear, girder = CRANE.girder, drop = 0) {
  const half = clear / 2, z = girder + 0.5, house = Math.min(6.8, clear - 3);
  for (const tx of [-2.6, 1.9]) bevel(out, tx, -half + 0.1, z, 0.7, clear - 0.2, 0.8, 'brand', 0.12);
  for (const s of [-1, 1]) {
    bevel(out, -2.8, s > 0 ? half - 1.2 : -half + 0.1, z - 0.1, 5.6, 1.1, 1.0, 'brand', 0.15);
    for (const wx of [-2.0, 1.4]) out.rod([wx, s * (half - 0.2), z - 0.05], [wx + 0.6, s * (half - 0.2), z - 0.05], 0.3, 'dark', 6);
  }
  bevel(out, -2.0, -house / 2, z + 0.2, 4.0, house, 1.5, 'brand', 0.2);
  for (const dy of [-house * 0.32, house * 0.32]) out.rod([-1.4, dy - house * 0.13, z + 1.2], [-1.4, dy + house * 0.13, z + 1.2], 0.75, 'steel', 10);
  shell(out, 0.4, -1, z + 1.7, 1.4, 2, 0.5, 'steel');
  for (const ly of [-house * 0.38, house * 0.38 - 0.4]) shell(out, -0.3, ly, z - 0.25, 0.6, 0.4, 0.25, 'headlamp');
  // The cab: hung behind the trolley (lower by `drop`), glass all round and under the driver's feet.
  for (const hy of [-1.2, 1.0]) out.box(-5.3, hy, z - 0.3 - drop, 2.8, 0.2, 0.3 + drop, 'brand');
  bevel(out, -5.6, -1.5, z - 3.2 - drop, 3.0, 3.0, 2.9, 'white', 0.3);
  shell(out, -5.65, -1.55, z - 2.5 - drop, 3.1, 3.1, 1.3, 'glasscab');
}
// The spreader, about its middle, its foot (the container's top, when it holds one) at 0: the long frame with
// its end beams and the four corner guides, and the head block the ropes come down to.
export const SPREADER = { ropes: [[-1.1, -3], [1.1, -3], [-1.1, 3], [1.1, 3]] as [number, number][], head: 1.45 };
export function craneSpreader(out: Shapes) {
  for (const bx of [-1.1, 0.7]) out.box(bx, -5.6, 0.08, 0.4, 11.2, 0.42, 'plant');
  for (const ey of [-6, 5.3]) bevel(out, -1.95, ey, 0, 3.9, 0.7, 0.55, 'plant', 0.08);
  for (const cy of [-2.5, 2.1]) out.box(-1.1, cy, 0.1, 2.2, 0.4, 0.38, 'plant');
  for (const cx of [-2.02, 1.8]) for (const cy of [-6.07, 5.85]) out.box(cx, cy, -0.3, 0.22, 0.22, 0.55, 'dark');
  bevel(out, -1.4, -3.3, 0.5, 2.8, 6.6, 0.7, 'steel', 0.12);
  for (const [rx, ry] of SPREADER.ropes) out.cylinder(rx, ry, 1.2, 0.22, SPREADER.head - 1.2, 'dark', 0.22, 6);
}
// The container the cranes work: one of the ship's, lengthwise across the quay, about its middle, its foot at 0.
export const CRANE_BOX = { w: 3.95, d: 12, h: 4 };
export function craneBox(out: Shapes) {
  out.add(containerGeometry(CRANE_BOX.w, CRANE_BOX.d, CRANE_BOX.h), m4.makeTranslation(-CRANE_BOX.w / 2, 0, -CRANE_BOX.d / 2), 'white');
}

// — the depot's gantry —

// The gantry crane of the container depot (miniature.ts: DEPOT): a portal on two rails, astride the rows of
// stacks and the lane the yard tractors take. Four legs on bogies, a sill along each rail and a beam over each
// pair of legs, braced; across them two box girders, mint walkways along their tops, the trolley's rails on
// their inner edges; floodlights under them; a switch house and the cable reel at its foot; the rails it runs
// on, with their buffers. By the lane, the gate: a cabin with a window all round. What moves (the trolley, the
// spreader on its ropes, the container, the barrier's arm) is the world's life (life.ts).
// (How far apart the girders' inner faces are, how far along the rails each leg stands from the middle, and how
// much lower than a quay crane's the trolley's cab hangs: under the beams over the legs.)
export const GANTRY = { clear: 8.8, legs: 7.4, drop: 0.9 };
function gantry(out: Shapes) {
  const xc = DEPOT.xc, [ya, yb] = DEPOT.rail, G = DEPOT.girder, S: MaterialName = 'wine';
  // The rails, each on its strip of concrete, with a buffer at each end.
  for (const ry of [ya, yb]) {
    const [r0, r1] = DEPOT.rails;
    out.box(r0, ry - 0.7, 0, r1 - r0, 1.4, 0.1, 'concrete');
    out.box(r0 + 0.4, ry - 0.14, 0.1, r1 - r0 - 0.8, 0.28, 0.2, 'steel');
    for (const bx of [r0, r1 - 0.9]) { out.box(bx, ry - 0.5, 0.1, 0.9, 1.0, 1.0, 'awning'); shell(out, bx - 0.02, ry - 0.52, 0.5, 0.94, 1.04, 0.25, 'dark'); }
  }
  for (const ry of [ya, yb]) {
    for (const k of [-1, 1]) {
      const lx = xc + k * GANTRY.legs;
      // A leg: its bogie on the rail, and a coral band at its foot.
      out.box(lx - 1.5, ry - 0.55, 0.32, 3.0, 1.1, 0.95, 'steel');
      for (const wx of [lx - 0.95, lx + 0.95]) out.rod([wx, ry - 0.6, 0.62], [wx, ry + 0.6, 0.62], 0.5, 'dark', 8);
      bevel(out, lx - 0.75, ry - 0.8, 1.25, 1.5, 1.6, G - 1.25, S, 0.16);
      shell(out, lx - 0.83, ry - 0.88, 2.4, 1.66, 1.76, 1.1, 'brand');
    }
    // The sill along the rail, the beam over the two legs, a tie below it and the braces up to it.
    out.box(xc - GANTRY.legs, ry - 0.5, 1.3, GANTRY.legs * 2, 1.0, 1.0, S);
    bevel(out, xc - GANTRY.legs - 1.3, ry - 0.95, G, GANTRY.legs * 2 + 2.6, 1.9, 2.3, S, 0.2);
    for (const k of [-1, 1]) out.rod([xc + k * (GANTRY.legs - 0.4), ry, G - 6.2], [xc + k * 1.6, ry, G + 0.3], 0.3, S, 5);
    out.box(xc - GANTRY.legs + 0.7, ry - 0.3, G - 6.6, GANTRY.legs * 2 - 1.4, 0.6, 0.7, S);
  }
  // The two girders across, from beyond one rail to beyond the other, with their walkways' handrails; tied
  // across at their ends; the trolley's rails along their inner edges.
  const y0 = ya - 3.2, y1 = yb + 2.6, gx = [xc - GANTRY.clear / 2 - 1.6, xc + GANTRY.clear / 2];
  for (const g of gx) {
    bevel(out, g, y0, G, 1.6, y1 - y0, 2.3, { top: 'sun', side: S }, 0.15);
    out.rod([g + 0.8, y0 + 0.4, G + 3.0], [g + 0.8, y1 - 0.4, G + 3.0], 0.09, 'sun', 4);
    for (let i = 0; i <= 7; i++) { const py = y0 + 0.4 + ((y1 - y0 - 0.8) * i) / 7; out.rod([g + 0.8, py, G + 2.3], [g + 0.8, py, G + 3.0], 0.07, 'sun', 4); }
  }
  for (const g of [gx[0] + 1.5, gx[1] - 0.25]) out.box(g, y0 + 1.2, G + 0.25, 0.35, y1 - y0 - 2.4, 0.2, 'steel');
  for (const ey of [y0 + 0.2, y1 - 1.0]) shell(out, gx[0] + 1.5, ey, G + 0.4, GANTRY.clear + 0.2, 0.8, 1.2, S);
  // Lights: a red one on each girder's end over the lane, floodlights under the girders over the lane and the stacks.
  for (const g of gx) shell(out, g + 0.5, y1 - 0.5, G + 2.3, 0.6, 0.6, 0.5, 'taillamp');
  for (const fy of [DEPOT.lane - 0.5, DEPOT.rows[1] + 1.5]) for (const g of gx) shell(out, g + 0.35, fy, G - 0.55, 0.9, 1.0, 0.55, 'headlamp');
  // The switch house on the front sill, the cable reel by it, and the ladder up the leg.
  bevel(out, xc + 1.2, yb - 0.75, 2.3, 3.4, 1.5, 2.4, { top: 'roofmetal', side: 'white' }, 0.15);
  pane(out, xc + 1.6, yb + 0.76, 3.3, 1.1, 0, 0.9, 'dark');
  out.rod([xc - 3.6, yb - 0.5, 3.5], [xc - 3.6, yb + 0.5, 3.5], 1.25, 'steel', 12);
  out.rod([xc - 3.6, yb - 0.62, 3.5], [xc - 3.6, yb + 0.62, 3.5], 0.5, 'dark', 8);
  for (const fy of [yb - 0.56, yb + 0.5]) out.rod([xc - 3.6, fy, 3.5], [xc - 3.6, fy + 0.06, 3.5], 1.45, 'sun', 12);
  const lx = xc + GANTRY.legs + 0.85;
  for (const ly of [yb - 0.45, yb + 0.35]) out.box(lx, ly, 2.4, 0.1, 0.1, G - 2.4, 'sun');
  for (let rz = 3.0; rz < G; rz += 0.8) out.box(lx, yb - 0.4, rz, 0.1, 0.8, 0.09, 'sun');

  // The gate: the cabin by the lane (a plinth, a window band all round, an overhanging roof with a lamp under
  // its eave), a kerb island for the barrier's post, and a bollard at each side of the lane.
  const cx = DEPOT.gate - 4.4, cy = DEPOT.lane + 4.2;
  bevel(out, cx - 0.2, cy - 0.2, 0, 3.8, 3.0, 0.3, 'concrete', 0.08);
  bevel(out, cx, cy, 0.3, 3.4, 2.6, 3.7, 'white', 0.12);
  shell(out, cx - 0.04, cy - 0.04, 1.9, 3.48, 2.68, 1.3, 'window');
  for (const px of [cx - 0.06, cx + 1.64, cx + 3.3]) shell(out, px, cy - 0.06, 1.9, 0.16, 2.72, 1.3, 'white');
  shell(out, cx - 0.06, cy + 1.2, 1.9, 3.52, 0.16, 1.3, 'white');
  bevel(out, cx - 0.5, cy - 0.5, 4.0, 4.4, 3.6, 0.4, { top: 'roofmetal', side: 'wine' }, 0.12);
  shell(out, cx + 3.5, cy + 0.9, 3.75, 0.5, 0.8, 0.25, 'headlamp');
  bevel(out, DEPOT.gate - 0.7, DEPOT.lane + 3.5, 0, 1.4, 1.9, 0.3, 'kerb', 0.1);
  for (const by of [DEPOT.lane + 3.2, DEPOT.lane - 3.9]) out.cylinder(DEPOT.gate + 1.4, by, 0, 0.22, 1.3, 'awning', 0.22, 8);
}
// The container the depot's crane and tractors move: lengthwise along x, about its middle, its foot at 0, seen
// from every side as it goes round (its frame and its ribs on both sides, its doors at one end).
export const DEPOT_BOX = { w: 12, d: DEPOT.wide, h: 4 };
export function depotBox(out: Shapes) {
  const { w, d, h } = DEPOT_BOX;
  out.add(containerGeometry(w, d, h), m4.makeTranslation(-w / 2, 0, -d / 2), 'white');
  out.add(containerGeometry(w, d, h, false), m4.makeRotationY(Math.PI).setPosition(w / 2, 0, d / 2), 'white');
}

// — the ship —

// A container ship at the quay, its bow to the north (-y): a dark teal hull on a coral boot-top, a white sheer
// strake; containers on its deck (drawn as containers); the forecastle with its mast and winches; aft, the
// accommodation, deck on deck of windows, the bridge with its wings across the whole beam, the funnel in the
// brand's colours, a lifeboat at the side, the radar mast. Moored by lines to bollards on the quay.
export const ship: Drawer = (tag, _boxes, out) => {
  const L = tag.d ?? 112, B = tag.w ?? 20;
  const cx = tag.x + B / 2, cy = tag.y + L / 2;
  const f = new Frame(out, cx, cy, '-y');
  // (In its own frame: x along its length, the bow at +x; y across, its starboard side (+y) toward the sea.)
  const bow = 16 / L;
  const band = (z0: number, z1: number, paint: Paint, deck = false) => f.add(hullBand(bow, 0.16, 0.05, z0 / 5.8, z1 / 5.8, deck), 0, 0, 0, L, B, 5.8, paint);
  band(0, 0.8, 'brand');
  band(0.8, 4.9, 'hull');
  band(4.9, 5.8, { top: 'roofmetal', side: 'white' }, true);
  // The forecastle: a raised deck at the bow, its bulwark, the foremast with its light, the winches.
  f.add(hullBand(0.8, 0.04, 0.02, 0, 1, true), L / 2 - 2.75, 0, 5.8, 5.5, B * 0.9, 1.6, { top: 'roofmetal', side: 'white' });
  f.cylinder(L / 2 - 3, 0, 7.4, 0.35, 7, 'white', 0.25, 6);
  f.shell(L / 2 - 3.25, -0.25, 14.4, 0.5, 0.5, 0.5, 'lamp');
  for (const wy of [-4, 4]) {
    f.cylinder(L / 2 - 5, wy, 7.4, 0.9, 0.8, 'dark', 0.9, 8);
    // The anchor windlass's chain, along the deck to its hawse pipe at the bow.
    f.box(L / 2 - 4.2, wy * 0.85 - 0.12, 7.4, 3.2, 0.24, 0.07, 'dark');
    f.cylinder(L / 2 - 1.0, wy * 0.85, 7.4, 0.32, 0.08, 'steel', 0.32, 8);
  }
  // Bollards in pairs along both sides of the forecastle and of the poop deck aft.
  for (const [bx, bz, by] of [[L / 2 - 2.0, 7.4, 4.8], [L / 2 - 3.6, 7.4, 6.6], [-L / 2 + 1.8, 5.8, 6.6], [-L / 2 + 3.8, 5.8, 7.4]]) {
    for (const s2 of [-1, 1]) for (const k of [0, 0.75]) f.cylinder(bx + k, s2 * by, bz, 0.22, 0.6, { top: 'steel', side: 'dark' }, 0.22, 6);
  }
  // The accommodation: five decks, each a little set back, each with its row of windows on the seen sides.
  const ax = -L / 2 + 6, aw = 18, ab = 16;
  for (let k = 0; k < 5; k++) {
    const z = 5.8 + k * 2.4, inset = k * 0.25;
    f.box(ax + inset, -ab / 2 + inset * 0.5, z, aw - inset * 2, ab - inset, 2.4, { top: 'roofmetal', side: 'white' });
  }
  for (let k = 0; k < 5; k++) {
    const z = 6.9 + k * 2.4, inset = k * 0.25;
    // (Windows: the seen faces are the ship's starboard side (+x in the world) and its stern (+y).)
    for (let wx = ax + 1.4 + inset; wx < ax + aw - 1.2 - inset; wx += 1.6) f.pane(wx, ab / 2 - inset * 0.5, z, 0.9, 0.04, 0.8, 'window');
    for (let wy = -ab / 2 + 1.2 + inset; wy < ab / 2 - 1 - inset; wy += 1.6) f.pane(ax + inset - 0.04, wy, z, 0.04, 0.9, 0.8, 'window');
  }
  f.light(ax + aw / 2, ab / 2, 11, 8, 0.7);
  // The bridge, its wings across the whole beam, its windows all along; the radar mast on top.
  const bx0 = ax + aw - 5;
  f.box(bx0, -B / 2 + 0.6, 17.8, 4.4, B - 1.2, 2.8, { top: 'roofmetal', side: 'white' }, 0.15);
  f.pane(bx0 - 0.04, -B / 2 + 0.7, 18.6, 0.04, B - 1.4, 1.2, 'window');
  f.pane(bx0 + 0.3, B / 2 - 0.6, 18.6, 3.8, 0.04, 1.2, 'window');
  f.box(bx0 + 1, -B / 2 + 0.4, 20.6, 2.6, B - 0.8, 0.3, 'white');
  f.light(bx0, B / 2 - 2, 19, 6, 0.9);
  f.cylinder(bx0 + 1.6, 0, 20.9, 0.18, 4.2, 'white', 0.14, 6);
  f.box(bx0 + 1.2, -1.6, 23.4, 0.6, 3.2, 0.3, 'dark');
  f.shell(bx0 + 1.4, -0.2, 25.1, 0.4, 0.4, 0.4, 'lamp');
  // The funnel: teal, a mint band, a dark top.
  const fu = ax + 2;
  f.box(fu, -3, 17.8, 6, 6, 4.2, 'wine', 0.8);
  f.box(fu - 0.05, -3.05, 20.4, 6.1, 6.1, 1, 'sun', 0.5);
  f.box(fu + 0.2, -2.8, 22, 5.6, 5.6, 1.6, 'dark', 0.5);
  // A lifeboat at the side, under its davits.
  f.blob(ax + 9, ab / 2 + 0.9, 12.6, 3, 1.1, 0.9, 'brand', 1);
  f.box(ax + 8.6, ab / 2 + 0.6, 13.3, 0.8, 0.8, 0.5, 'white');
  for (const dx of [ax + 6.6, ax + 11.4]) f.rod([dx, ab / 2 - 0.2, 12], [dx, ab / 2 + 1, 14], 0.12, 'steel', 4);
  // Mooring lines to bollards on the quay, at the bow and the stern.
  for (const lx of [L / 2 - 10, L / 2 - 5, -L / 2 + 5, -L / 2 + 10]) {
    const [qx, qy] = f.p(lx + (lx > 0 ? 4 : -4), -B / 2 - 7, 0);
    out.cylinder(qx, qy, 0, 0.45, 0.9, 'dark', 0.35, 6);
    out.rod(f.p(lx, -B / 2 + 0.4, 5.6), [qx, qy, 0.9], 0.07, 'dark', 4);
  }
};

// — the tug —

// A harbour tug: a stout hull with a black rubber fender all round, the wheelhouse with windows on every side,
// its funnel and mast, the towing hook aft.
export const tug: Drawer = (tag, _boxes, out) => {
  const L = tag.w ?? 10, B = tag.d ?? 5;
  const f = new Frame(out, tag.x + L / 2, tag.y + B / 2, 'x');
  const band = (z0: number, z1: number, paint: Paint, deck = false) => f.add(hullBand(0.3, 0.22, 0.04, z0 / 2, z1 / 2, deck), 0, 0, 0, L, B, 2, paint);
  band(0, 0.4, 'brand');
  band(0.4, 1.3, 'wine');
  band(1.3, 2, 'white', true);
  f.add(hullBand(0.3, 0, 0, 0, 1, false), 0, 0, 1.0, L + 0.25, B + 0.25, 0.45, 'rubber');
  // The wheelhouse (where the world's model has it), a deck house under it, the funnel behind.
  f.box(-2.6, -1.5, 2, 4.6, 3, 1.2, { top: 'roofmetal', side: 'white' }, 0.15);
  f.box(-1.4, -1.25, 3.2, 3, 2.5, 1.4, { top: 'wine', side: 'white' }, 0.15);
  f.shell(-1.45, -1.3, 3.75, 3.1, 2.6, 0.6, 'window');
  f.box(-1.1, -1.4, 4.6, 2.4, 2.8, 0.2, 'wine');
  f.box(-3.4, -0.6, 2, 1.2, 1.2, 2.6, 'wine', 0.3);
  f.box(-3.45, -0.65, 4.2, 1.3, 1.3, 0.4, 'dark', 0.15);
  f.cylinder(0.2, 0, 4.8, 0.08, 2.2, 'white', 0.06, 4);
  f.shell(0.1, -0.1, 7, 0.25, 0.25, 0.25, 'lamp');
  f.cylinder(-4.2, 0, 2, 0.3, 0.6, 'dark', 0.3, 6);
  lightOnWater(tag.x + L / 2, tag.y + B / 2, 4, 2.5, 0.55);
};

// — the lighthouse —

// A lighthouse on a stone plinth at the point: a tapering round tower in bands of white and teal, a door and
// small windows up it, the gallery with its railing, the lantern (lit by night), and its domed cap.
export const lighthouse: Drawer = (tag, boxes, out) => {
  const base = boxes[0];
  const x = base.x + base.w / 2, y = base.y + base.d / 2;
  out.cylinder(x, y, 0, base.w / 2, 1.2, 'concrete', base.w / 2 - 0.3, 8);
  out.cylinder(x, y, 1.2, base.w / 2 - 1.2, 0.8, { top: 'concrete', side: 'rock' }, base.w / 2 - 1.4, 8);
  for (const [bx, by, r] of [[-5.2, 4.6, 1.5], [4.4, 5.4, 1.3], [5.8, -3.4, 1.2], [-6, -1.5, 1.1]] as const) out.blob(x + bx, y + by, 0.4, r, r * 0.9, r * 0.7, 'rock', 0);
  // The tower: three bands, tapering from 3.2 at its foot to 2.4 under the gallery.
  const r0 = 3.2, r1 = 2.4, z0 = 2, z1 = 17;
  const rAt = (z: number) => r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
  ([[2, 7, 'white'], [7, 12, 'wine'], [12, 17, 'white']] as const).forEach(([a, b, paint]) => out.cylinder(x, y, a, rAt(a), b - a, paint, rAt(b), 16));
  // (A door at its foot, small windows up the seen side.)
  const dx = Math.SQRT1_2;
  shell(out, x + dx * rAt(2.5) - 0.7, y + dx * rAt(2.5) - 0.7, 2, 1.3, 1.3, 2.4, 'door');
  for (const [z, s] of [[8.4, 1], [13.4, -1]] as const) {
    const a = Math.PI / 4 + s * 0.5, r = rAt(z) - 0.15;
    shell(out, x + Math.cos(a) * r - 0.4, y + Math.sin(a) * r - 0.4, z, 0.7, 0.7, 1.2, 'window');
  }
  // The gallery and its railing; the lantern; the cap.
  out.cylinder(x, y, 17, 3.6, 0.7, { top: 'roofmetal', side: 'dark' }, 3.6, 16);
  out.cylinder(x, y, 17.7, 3.4, 0.9, 'white', 3.4, 16);
  out.cylinder(x, y, 17.7, 3.3, 1.0, 'dark', 3.3, 16);
  out.cylinder(x, y, 17.7, 1.9, 0.5, 'dark', 1.9, 12);
  out.cylinder(x, y, 18.2, 1.75, 2.6, 'lamp', 1.75, 12);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    out.rod([x + Math.cos(a) * 1.8, y + Math.sin(a) * 1.8, 18.2], [x + Math.cos(a) * 1.8, y + Math.sin(a) * 1.8, 20.8], 0.08, 'dark', 4);
  }
  out.cylinder(x, y, 20.8, 2.3, 0.4, 'wine', 2.3, 12);
  out.cylinder(x, y, 21.2, 2.1, 1.4, 'wine', 0.5, 12);
  out.blob(x, y, 22.7, 0.4, 0.4, 0.4, 'wine', 1);
  out.rod([x, y, 22.9], [x, y, 24], 0.05, 'dark', 4);
  lightOnWater(x, y, 19.5, 3, 1.4);
  void tag;
};

// — the pier and its big wheel —

// The pier: a boardwalk on piles, railings along both sides, lamps on posts; two kiosks with striped awnings.
export const pier: Drawer = (tag, boxes, out) => {
  const deck = boxes[0];
  const { x, y, w, d } = deck, z = deck.z + deck.h;
  out.box(x, y, deck.z, w, d, deck.h, { top: 'deck', side: 'pallet' });
  // (Planks: a seam every so often, the light catching its edge.)
  for (let px = x + 1.6; px < x + w - 0.5; px += 1.6) pane(out, px, y + 0.05, z, 0.1, d - 0.1, 0.02, 'trunk');
  // Piles under it, where the world has them.
  for (const b of boxes.filter((bb) => bb.mat === 'dark')) {
    out.cylinder(b.x + b.w / 2, b.y + b.w / 2 - 0.4, 0, 0.42, deck.z + 0.05, 'dark', 0.42, 6);
  }
  // Railings along both sides: posts, a handrail and a rail halfway.
  for (const ry of [y + 0.15, y + d - 0.35]) {
    for (let px = x + 0.4; px <= x + w - 0.2; px += 3.2) shell(out, px, ry, z, 0.2, 0.2, 1.3, 'white', 'xy');
    out.box(x + 0.3, ry - 0.05, z + 1.25, w - 0.5, 0.3, 0.15, 'white');
    shell(out, x + 0.3, ry + 0.05, z + 0.65, w - 0.5, 0.12, 0.1, 'white');
  }
  // Lamps on posts, every so often on the seen side.
  for (let px = x + 8; px < x + w - 4; px += 16) {
    out.cylinder(px, y + d - 0.25, z, 0.12, 4.2, 'dark', 0.1, 4);
    shell(out, px - 0.35, y + d - 0.6, z + 4.2, 0.7, 0.7, 0.55, 'lamp');
    lightOnWater(px, y + d, z + 4.4, 1.2, 0.8);
  }
  // The kiosks: walls in their colour, a white roof that overhangs, a striped awning over the counter.
  for (const b of boxes.filter((bb) => bb.top === 'white')) {
    const wall: MaterialName = b.mat === 'glass' ? 'sun' : (b.mat as MaterialName);
    bevel(out, b.x + 0.2, b.y + 0.2, b.z, b.w - 0.4, b.d - 0.4, b.h - 0.6, wall, 0.12);
    bevel(out, b.x, b.y, b.z + b.h - 0.6, b.w, b.d, 0.6, { top: 'white', side: 'white' }, 0.12);
    pane(out, b.x + 0.8, b.y + b.d - 0.24, b.z + 1.2, b.w - 1.6, 0.06, 1.3, 'window');
    const stripes = 5, sw = (b.w - 0.4) / stripes;
    for (let k = 0; k < stripes; k++) shell(out, b.x + 0.2 + k * sw, b.y + b.d - 0.2, b.z + 2.6, sw, 1.2, 0.35, k % 2 ? 'white' : 'awning');
  }
  void tag;
};

// The big wheel: two rims on spokes about the hub, on A-frame legs, its gondolas round it in the beach's colours,
// and lights round the rims that come on by night.
export const wheel: Drawer = (tag, boxes, out) => {
  const hub = boxes.find((b) => b.d === 5);
  const cx = tag.x, cz = tag.z ?? 17.2;
  const front = 583.1, back = 585.5; // (the rims' planes, either side of the gondolas)
  const legs = boxes.filter((b) => b.mat === 'white' && b.h > 10);
  // Legs: an A each side, from the pier to the hub.
  for (const lg of legs) {
    const ly = lg.y + lg.d / 2;
    out.rod([cx - 6.5, ly, lg.z], [cx, ly, cz], 0.3, 'white');
    out.rod([cx + 6.5, ly, lg.z], [cx, ly, cz], 0.3, 'white');
    out.rod([cx - 3.4, ly, lg.z + 8], [cx + 3.4, ly, lg.z + 8], 0.18, 'white', 4);
  }
  if (hub) out.rod([cx, hub.y, cz], [cx, hub.y + hub.d, cz], 1.0, 'wine', 10);
  const R = 12.4, N = 20;
  for (const ry of [front, back]) {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
      out.rod([cx + Math.cos(a) * R, ry, cz + Math.sin(a) * R], [cx + Math.cos(b) * R, ry, cz + Math.sin(b) * R], 0.2, 'white', 3);
      if (i % 2 === 0) out.rod([cx, ry, cz], [cx + Math.cos(a) * R, ry, cz + Math.sin(a) * R], 0.08, 'white', 3);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    pane(out, cx + Math.cos(a) * R - 0.25, back + 0.12, cz + Math.sin(a) * R - 0.25, 0.5, 0.1, 0.5, 'lamp');
  }
  // The gondolas: hung from the rim, each a little cabin with a roof.
  for (const g of boxes.filter((b) => Math.abs(b.w - 2.6) < 0.01)) {
    const gx = g.x + g.w / 2, gz = g.z + g.h / 2;
    const paint: MaterialName = g.mat === 'glass' ? 'brand' : (g.mat as MaterialName);
    out.rod([gx, front, gz + 1.4], [gx, back, gz + 1.4], 0.08, 'dark', 3);
    out.box(gx - 1.1, front + 0.15, gz - 1.1, 2.2, back - front - 0.3, 1.9, { top: 'white', side: paint });
    pane(out, gx - 0.8, back - 0.15, gz - 0.4, 1.6, 0.02, 0.7, 'window');
  }
  lightOnWater(cx, 586, cz, 10, 1.1);
};

// — the beach —

// A beach hut: planked walls in a beach colour, a white door to the sea, a white gable roof over a little porch.
const GABLE = once('gable', () => {
  // (A unit roof: its ridge along x, at the top of the middle of y.)
  const f = new Facets();
  const inside: P3 = [0.5, 0.5, 0.3];
  f.quad([0, 0, 0], [1, 0, 0], [1, 0.5, 1], [0, 0.5, 1], inside);
  f.quad([0, 1, 0], [1, 1, 0], [1, 0.5, 1], [0, 0.5, 1], inside);
  f.tri([1, 0, 0], [1, 1, 0], [1, 0.5, 1], inside);
  f.tri([0, 0, 0], [0, 1, 0], [0, 0.5, 1], inside);
  f.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], inside);
  return f.geometry();
});
const HUT_OF: Partial<Record<Mat, MaterialName>> = { glass: 'awning' };
export const hut: Drawer = (_tag, boxes, out) => {
  const [walls, roof] = boxes;
  const paint = HUT_OF[walls.mat] ?? (walls.mat as MaterialName);
  out.box(walls.x, walls.y, 0, walls.w - 1.2, walls.d, walls.h - 0.4, paint);
  // (Planks: a seam every so often down the seen side.)
  for (let px = walls.x + 1; px < walls.x + walls.w - 1.4; px += 1) pane(out, px, walls.y + walls.d, 0.2, 0.1, 0.02, walls.h - 0.8, 'white');
  pane(out, walls.x + walls.w - 1.2, walls.y + walls.d / 2 - 1.2, 0, 0.02, 2.4, 3.4, 'white');
  out.box(walls.x + walls.w - 1.2, walls.y - 0.1, 0, 1.4, walls.d + 0.2, 0.3, 'deck');
  out.add(GABLE, m4.makeScale(roof.w, 2.2, roof.d).setPosition(roof.x, walls.h - 0.4, roof.y), 'white');
};

// A beach parasol: a pole and a round canopy in a beach colour, its ribs in white.
export const parasol: Drawer = (_tag, boxes, out) => {
  const [pole, top] = boxes;
  const x = pole.x + pole.w / 2, y = pole.y + pole.d / 2;
  const paint = HUT_OF[top.mat] ?? (top.mat as MaterialName);
  out.cylinder(x, y, 0, 0.1, 3.4, 'white', 0.1, 4);
  out.cylinder(x, y, 3.0, 2.3, 0.9, paint, 0.15, 8);
  out.cylinder(x, y, 2.85, 2.3, 0.15, 'white', 2.3, 8);
  out.blob(x, y, 4.0, 0.2, 0.2, 0.2, 'white', 0);
};

// — buoys —

// A channel buoy: a coral float with a white band, a lattice top and its light.
export const buoy: Drawer = (tag, boxes, out) => {
  const b = boxes[0], x = b.x + b.w / 2, y = b.y + b.d / 2;
  out.cylinder(x, y, 0, 0.75, 0.7, 'brand', 0.6, 8);
  out.cylinder(x, y, 0.7, 0.6, 0.25, 'white', 0.55, 8);
  out.cylinder(x, y, 0.95, 0.5, 1.0, 'brand', 0.18, 6);
  shell(out, x - 0.15, y - 0.15, 1.9, 0.3, 0.3, 0.3, 'lamp');
  lightOnWater(x, y, 2.1, 0.8, 0.5);
  void tag;
};

// — the liner —

// A cruise liner at anchor: a white hull on a teal boot-top, three decks of windows in long rows, lifeboats along
// its side, two funnels in the brand's colours.
export const liner: Drawer = (tag, boxes, out) => {
  const L = tag.d ?? 92, B = tag.w ?? 18;
  const f = new Frame(out, tag.x + B / 2, tag.y + L / 2, '-y');
  const band = (z0: number, z1: number, paint: Paint, deck = false) => f.add(hullBand(0.16, 0.14, 0.06, z0 / 4, z1 / 4, deck), 0, 0, 0, L, B, 4, paint);
  band(0, 0.7, 'hull');
  band(0.7, 2.9, 'white');
  band(2.9, 3.3, 'wine');
  band(3.3, 4, { top: 'roofmetal', side: 'white' }, true);
  pane(out, tag.x + B / 2 + 8.4, tag.y + 16, 1.9, 0.06, L - 32, 0.5, 'window');
  // The decks: as the world's model has them, each with its windows (lit by night) and a teal rail.
  const decks = boxes.filter((b) => b.mat === 'white' && b.z > 0);
  for (const d of decks) {
    bevel(out, d.x, d.y, d.z, d.w, d.d, d.h, { top: 'roofmetal', side: 'white' }, 0.2);
    pane(out, d.x + d.w - 0.04, d.y + 1, d.z + 1, 0.08, d.d - 2, 1.1, 'window');
    pane(out, d.x + 1, d.y + d.d - 0.04, d.z + 1, d.w - 2, 0.08, 1.1, 'window');
    shell(out, d.x + d.w - 0.1, d.y, d.z + d.h - 0.3, 0.12, d.d, 0.3, 'wine');
  }
  // A pool on the top deck, with its teak surround, and sun loungers.
  const top = decks.reduce((a, b) => (b.z > a.z ? b : a), decks[0]);
  if (top) {
    const px = top.x + top.w / 2 - 4.2, py = top.y + 2;
    out.box(px - 0.8, py - 0.8, top.z + top.h, 7.6, 11.6, 0.12, 'deck');
    out.box(px, py, top.z + top.h, 6, 10, 0.2, 'water');
    for (let k = 0; k < 4; k++) shell(out, px + 7.2, py + 0.6 + k * 2.4, top.z + top.h + 0.12, 0.9, 1.6, 0.3, 'white');
  }
  // Lifeboats in a row along the seen side.
  for (let ly = tag.y + 20; ly < tag.y + L - 24; ly += 6) f.blob(tag.y + L / 2 - ly, B / 2 - 1.2, 4.9, 2.2, 0.8, 0.6, 'brand', 0);
  // The funnels.
  for (const fb of boxes.filter((b) => b.mat === 'wine')) {
    bevel(out, fb.x + 0.5, fb.y + 0.5, fb.z, fb.w - 1, fb.d - 1, fb.h - 1.2, 'wine', 0.9);
    bevel(out, fb.x + 0.45, fb.y + 0.45, fb.z + fb.h - 2.4, fb.w - 0.9, fb.d - 0.9, 0.8, 'sun', 0.35);
    bevel(out, fb.x + 0.6, fb.y + 0.6, fb.z + fb.h - 1.2, fb.w - 1.2, fb.d - 1.2, 0.6, 'dark', 0.25);
  }
  out.cylinder(tag.x + B / 2, tag.y + 16, 13, 0.15, 5, 'white', 0.1, 4);
  lightOnWater(tag.x + B, tag.y + L / 2, 6, 30, 0.8);
};

// — the duck —

// A very large rubber duck, bobbing off the beach: round body, round head, an amber beak, a tail, two eyes. (In
// the plant's yellow, which is the vests' by day but by night is only lit by the moon: the vests' reflective paint
// would make it glow.)
export const duck: Drawer = (_tag, boxes, out) => {
  const [body, head, beak, tail] = boxes;
  const bx = body.x + body.w / 2, by = body.y + body.d / 2;
  out.blob(bx, by, 2.6, body.w / 2 + 0.2, body.d / 2, 3.6, 'plant', 2);
  out.blob(tail.x + 1.2, tail.y + tail.d / 2, 4.6, 1.8, 1.8, 1.6, 'plant', 1);
  const hx = head.x + head.w / 2, hy = head.y + head.d / 2, hz = head.z + head.h / 2;
  out.blob(hx, hy, hz, 3.2, 3.2, 3.0, 'plant', 2);
  out.blob(beak.x + beak.w / 2, beak.y + beak.d / 2, beak.z + beak.h / 2, 1.9, 1.5, 0.6, 'awning', 1);
  for (const s of [-1, 1]) out.blob(hx + 2.2, hy + s * 1.55, hz + 0.9, 0.42, 0.42, 0.5, 'dark', 1);
  out.blob(hx + 2.5, hy + 1.65, hz + 1.1, 0.13, 0.13, 0.13, 'white', 0);
};

// — boats under sail —

// A yacht: a white hull with a coloured sheer stripe, a teak deck, a little cabin; the mast, the boom, the
// mainsail and the jib, the jib in the boat's own colour.
const SAIL_OF: Partial<Record<Mat, MaterialName>> = { sun: 'sun', glass: 'brand', pallet: 'pallet', wine: 'wine' };
export const sailboat: Drawer = (tag, _boxes, out) => {
  const f = new Frame(out, tag.x, tag.y, 'x');
  const colour = SAIL_OF[tag.mat ?? 'sun'] ?? 'sun';
  const band = (z0: number, z1: number, paint: Paint, deck = false) => f.add(hullBand(0.42, 0.45, 0.08, z0 / 1.4, z1 / 1.4, deck), 0, 0, 0, 8, 3, 1.4, paint);
  band(0, 0.25, 'hull');
  band(0.25, 1.0, 'white');
  band(1.0, 1.4, { top: 'deck', side: colour }, true);
  f.box(-1.6, -0.8, 1.4, 2.8, 1.6, 0.6, { top: 'white', side: 'white' }, 0.2);
  f.shell(-1.4, 0.8, 1.6, 2.2, 0.05, 0.25, 'glasscab');
  // The mast and boom.
  f.cylinder(0, 0, 1.4, 0.12, 9.6, 'white', 0.07, 5);
  f.rod([0, 0, 2.6], [-3.6, 0, 2.6], 0.08, 'white', 4);
  // The sails: thin plates standing in the boat's own plane.
  f.upright(plate('main', [[-0.2, 2.75], [-3.4, 2.75], [-0.2, 10.6]], 0.08), 0, 0, 'canvas');
  f.upright(plate('jib', [[0.25, 1.6], [3.7, 1.6], [0.25, 9.8]], 0.08), 0, 0, colour);
};

// — aircraft —

// A twin-engined jet on the apron: a round fuselage with its row of windows and the cockpit's glass, swept wings
// with an engine under each, the tail with its fin in the aircraft's own colour, a stripe along its side in the
// same, and its wheels.
const TAIL_OF: Partial<Record<Mat, MaterialName>> = { wine: 'wine', sun: 'sun', pallet: 'pallet', glass: 'awning' };
const FUSELAGE: [number, number, number][] = [
  [-9.2, 0.05, 3.3], [-8.6, 0.45, 3.05], [-7.2, 0.95, 2.75], [-5.4, 1.2, 2.45], [4.2, 1.2, 2.4], [5.8, 1.08, 2.32], [7.0, 0.82, 2.2], [7.9, 0.45, 2.1], [8.5, 0.05, 2.05],
];
const WING_R: [number, number][] = [[2.6, 0.9], [-1.4, 0.9], [-4.2, 8.9], [-2.6, 8.9]];
const WING_L: [number, number][] = WING_R.map(([x, y]) => [x, -y]);
const STAB_R: [number, number][] = [[-6.6, 0.4], [-8.6, 0.4], [-9.4, 3.6], [-8.5, 3.6]];
const STAB_L: [number, number][] = STAB_R.map(([x, y]) => [x, -y]);
const FIN: [number, number][] = [[-5.8, 3.2], [-8.9, 3.2], [-9.4, 6.4], [-8.2, 6.4]];
export const plane: Drawer = (tag, boxes, out) => {
  const f = new Frame(out, tag.x, tag.y, tag.heading ?? 'x');
  const tailBox = boxes.find((b) => b.z > 3);
  const colour = TAIL_OF[tailBox?.mat ?? 'wine'] ?? 'wine';
  f.add(lathe('fuselage', FUSELAGE, 12), 0, 0, 0, 1, 1, 1, { top: colour, side: colour, bottom: 'white' });
  // The cabin's windows and a white cheat line under them, either side; the cockpit's glass.
  f.box(-5.6, -1.2, 2.62, 9.6, 2.4, 0.3, 'window');
  f.box(-6.8, -1.21, 2.16, 13.2, 2.42, 0.32, 'white');
  f.box(6.2, -0.75, 2.75, 1.0, 1.5, 0.42, 'glasscab', 0.15);
  // Wings, stabilisers, the fin.
  const flat = (key: string, pts: [number, number][], z: number, paint: MaterialName, thick = 0.3) => f.add(plate(key, pts, thick), 0, 0, z, 1, 1, 1, paint);
  flat('wingR', WING_R, 1.75, 'white', 0.32);
  flat('wingL', WING_L, 1.75, 'white', 0.32);
  flat('stabR', STAB_R, 3.3, 'white', 0.2);
  flat('stabL', STAB_L, 3.3, 'white', 0.2);
  f.upright(plate('fin', FIN, 0.28), 0, 0, colour);
  // Engines under the wings, their intakes dark.
  for (const s of [-1, 1]) {
    f.add(lathe('engine', [[-1.9, 0.5, 0], [-1.2, 0.72, 0], [0.9, 0.78, 0], [1.4, 0.74, 0]], 10), 0.2, s * 3.6, 1.05, 1, 1, 1, 'white');
    f.add(lathe('intake', [[1.42, 0.62, 0], [1.46, 0.62, 0]], 10), 0.2, s * 3.6, 1.05, 1, 1, 1, 'dark');
    f.box(-0.4, s * 3.6 - 0.12, 1.5, 1.6, 0.24, 0.35, 'white');
  }
  // The undercarriage: a nose wheel and two main gears.
  f.rod([5.6, 0, 1.25], [5.6, 0, 0.4], 0.1, 'steel', 4);
  f.rod([5.6, -0.3, 0.4], [5.6, 0.3, 0.4], 0.38, 'tyre', 8);
  for (const s of [-1, 1]) {
    f.rod([-1.1, s * 1.5, 1.6], [-1.1, s * 1.5, 0.45], 0.12, 'steel', 4);
    f.rod([-1.1, s * 1.5 - 0.35, 0.45], [-1.1, s * 1.5 + 0.35, 0.45], 0.45, 'tyre', 8);
  }
  // A light on the tail, and the wingtips' lights.
  f.shell(-9.0, -0.15, 6.4, 0.3, 0.3, 0.3, 'lamp');
};

// — wind turbines —

// A turbine's tower: slender and tapering, a door at its foot, the nacelle at its head turned the way its rotor
// faces (the rotor is drawn where it turns: movers.ts). Out at sea, it stands on a yellow transition piece with
// its platform and a boat landing, over a concrete foundation.
export const turbine: Drawer = (tag, boxes, out) => {
  const x = tag.x, y = tag.y;
  const atSea = boxes.some((b) => b.mat === 'glass');
  const z0 = atSea ? 3.4 : 0;
  if (atSea) {
    out.cylinder(x, y, 0, 2.9, 0.5, 'concrete', 2.7, 10);
    out.cylinder(x, y, 0.5, 1.5, 2.6, 'hivis', 1.45, 12);
    out.cylinder(x, y, 3.1, 2.9, 0.3, { top: 'steel', side: 'dark' }, 2.9, 10);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      shell(out, x + Math.cos(a) * 2.7 - 0.07, y + Math.sin(a) * 2.7 - 0.07, 3.4, 0.14, 0.14, 0.9, 'hivis');
    }
    out.box(x + 1.4, y + 1.4, 0, 0.3, 0.3, 3.1, 'hivis');
  }
  out.cylinder(x, y, z0, 1.0, 26.2 - z0, 'blade', 0.55, 12);
  if (!atSea) shell(out, x + 0.45, y + 0.45, 0.1, 0.5, 0.5, 1.7, 'door');
  // The nacelle, facing the rotor's way (a quarter turn between +x and +y).
  const m = new Matrix4().makeTranslation(x, 27.2, y).multiply(new Matrix4().makeRotationY(-Math.PI / 4));
  out.add(lathe('nacelle', [[-3.2, 0.05, 0], [-3.1, 0.7, 0], [-2.4, 1.05, 0], [0.4, 1.1, 0], [0.7, 0.9, 0]], 10), m, 'blade');
};
