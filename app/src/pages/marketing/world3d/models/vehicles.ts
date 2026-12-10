// Vehicles that move (scene.ts: Mover): your tractor and trailer, the traffic, the forklifts, the train, the
// ferry and the people. Each is drawn about its own centre, facing +x, in the world's coordinates. A kind left
// out here is drawn from the world's boxes for it (miniature.ts).
//
// Keys: 'tractor', 'trailer', 'coupled' (the two as one), 'traffic0' .. 'traffic5' (the traffic, by model: see
// TRAFFIC_MODELS and TRAFFIC_KINDS in miniature.ts),
// 'forklift', 'forkload', 'stack', 'person', 'ferry', 'train', 'rotor'.
//
// They are made as a model maker makes them for a model railway: bodies with bevelled edges that catch the
// light, cab glass, grilles, bumpers, mirrors, round wheels with hubs, and the fleet's livery (Cyprus teal with
// a mint and coral stripe, and the brand's mark of two chevrons on the side). Lamps are drawn in the lamp
// materials, so by night headlamps and tail lamps glow. The same models stand parked in the world (`parked`:
// the yard's rigs, the car parks' cars, the vans and the box truck), with their lamps off.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Matrix4, Quaternion, Shape,
  Vector3,
} from 'three';
import { HITCH, RIG_MID, type Box, type Heading, type Mat } from '../../miniature';
import { Shapes, type Paint } from '../geometry';
import type { MaterialName } from '../palette';
import type { Drawer } from './common';

// How high the railway's rails stand (rail.ts): the train runs on their heads.
export const RAIL_TOP = 0.52;

// — the parts every model is made of —

// Shapes made once and shared by every model (the 3D drawing's coordinates; each laid out flat, as Shapes
// takes them, so nothing has to be unpacked when it is added).
const made = new Map<string, BufferGeometry>();
function once(key: string, make: () => BufferGeometry): BufferGeometry {
  let g = made.get(key);
  if (!g) {
    g = make();
    if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
    made.set(key, g);
  }
  return g;
}
const UNIT = once('unit', () => new BoxGeometry(1, 1, 1));
const DRUM = once('drum', () => new CylinderGeometry(1, 1, 1, 8));
const AXLE = once('axle', () => new CylinderGeometry(1, 1, 1, 6));
const DRUM12 = once('drum12', () => new CylinderGeometry(1, 1, 1, 12));
// A cylinder closed at its +y end only: a wheel, whose inner face is never seen, is drawn with fewer facets.
function capped(sides: number): BufferGeometry {
  return once(`capped${sides}`, () => {
    const parts = [new CylinderGeometry(1, 1, 1, sides, 1, true), new CircleGeometry(1, sides).rotateX(-Math.PI / 2).translate(0, 0.5, 0)];
    const pos: number[] = [], nor: number[] = [];
    for (const part of parts) {
      const flat = part.toNonIndexed();
      pos.push(...flat.getAttribute('position').array);
      nor.push(...flat.getAttribute('normal').array);
      flat.dispose();
      part.dispose();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    return g;
  });
}
// (Round enough to read as round close up; the models parked about the world, only ever seen from further off
// and many times over, keep fewer facets: see parkedModel.)
let fine = true;
// (Parked: rounder corners in a single bevel, not two or three steps: a car park's cars are many, small on the
// screen and still, and drawn twice a frame with their shadows.)
let parked = false;
const tyreOf = (small: boolean) => (fine ? capped(small ? 12 : 14) : capped(small ? 8 : 10));
const hubOf = () => (fine ? capped(8) : capped(6));

// A side view (corners (x, z) going round, anticlockwise as seen from +y), made solid `depth` deep across y
// about y = 0, its edges bevelled by `r`. The bevel is cut into the shape, so it keeps the size it is given: a
// cab, a bonnet, a car's body, a locomotive.
export function prism(pts: number[], depth: number, r: number): BufferGeometry {
  return once(`p${pts.join(',')}|${depth}|${r}`, () => {
    const s = new Shape();
    s.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]);
    const g = new ExtrudeGeometry(s, {
      depth: depth - 2 * r, bevelEnabled: r > 0, bevelSegments: 1, bevelSize: r, bevelThickness: r, bevelOffset: -r, curveSegments: 1,
    });
    g.translate(0, 0, -(depth - 2 * r) / 2);
    return g;
  });
}
// A plan (corners (x, y) going round), made solid `h` tall from the ground up, its edges bevelled by `r`: a
// boat's hull, with its bow.
function plan(pts: number[], h: number, r: number): BufferGeometry {
  return once(`h${pts.join(',')}|${h}|${r}`, () => {
    const s = new Shape();
    s.moveTo(pts[0], -pts[1]);
    for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], -pts[i + 1]);
    const g = new ExtrudeGeometry(s, {
      depth: h - 2 * r, bevelEnabled: r > 0, bevelSegments: 1, bevelSize: r, bevelThickness: r, bevelOffset: -r, curveSegments: 1,
    });
    g.translate(0, 0, r);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}
// A sheet of corrugated steel, a unit square (x and y from -0.5 to 0.5) with `n` ribs standing out toward +z
// by up to 1: a container's sides.
function ribs(n: number): BufferGeometry {
  return once(`ribs${n}`, () => {
    const xs: number[] = [], zs: number[] = [];
    for (let i = 0; i < n; i++) {
      for (const [k, z] of [[0, 0], [0.14, 1], [0.62, 1], [0.76, 0]] as const) { xs.push(-0.5 + (i + k) / n); zs.push(z); }
    }
    xs.push(0.5); zs.push(0);
    const pos: number[] = [], nor: number[] = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const xa = xs[i], xb = xs[i + 1], za = zs[i], zb = zs[i + 1];
      const l = Math.hypot(xb - xa, zb - za), nx = -(zb - za) / l, nz = (xb - xa) / l;
      pos.push(xa, -0.5, za, xb, -0.5, zb, xb, 0.5, zb, xa, -0.5, za, xb, 0.5, zb, xa, 0.5, za);
      for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    return g;
  });
}

const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0);
const at = new Vector3(), size = new Vector3(), turn = new Quaternion(), m4 = new Matrix4();
// A shared shape, its middle at the world point (x, y, z), sized (sx along x, sy across y, sz up), and tipped
// by `pitch` (radians: its +x end up).
function put(out: Shapes, g: BufferGeometry, x: number, y: number, z: number, paint: Paint, sx = 1, sy = 1, sz = 1, pitch = 0) {
  turn.setFromAxisAngle(Z, pitch);
  out.add(g, m4.compose(at.set(x, z, y), turn, size.set(sx, sz, sy)), paint);
}
// A plain box, from its corner (x, y, z), w along x, d across y, h up.
const box = (out: Shapes, x: number, y: number, z: number, w: number, d: number, h: number, paint: Paint) =>
  put(out, UNIT, x + w / 2, y + d / 2, z + h / 2, paint, w, d, h);
// A single face of a box, the one toward +x (`front`) or up (`top`): a detail only ever seen from that side (a
// grille's bars, a lamp's lens, a marker lamp on a roof), at a sixth of a box's cost.
const FACE_X = once('facex', () => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]), 3));
  return g;
});
const FACE_Y = once('facey', () => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  return g;
});
const front = (out: Shapes, x: number, y: number, z: number, d: number, h: number, paint: Paint) => put(out, FACE_X, x, y + d / 2, z + h / 2, paint, 1, d, h);
const top = (out: Shapes, x: number, y: number, z: number, w: number, d: number, paint: Paint) => put(out, FACE_Y, x + w / 2, y + d / 2, z, paint, w, d, 1);
// A box with bevelled edges, from x and z up, but centred across y: y is its middle line.
const bevelled = (out: Shapes, x: number, y: number, z: number, w: number, d: number, h: number, paint: Paint, r: number) =>
  put(out, prism([-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2], d, r), x + w / 2, y, z + h / 2, paint);

// A thin plate lying on a sloping face of a side view, from (ax, az) to (bx, bz) (going round as the side view
// does, so its outside is to the right), `width` across y and short of each end by `inset`: a windscreen.
function skin(out: Shapes, ax: number, az: number, bx: number, bz: number, width: number, inset: number, paint: Paint, t = 0.08) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
  const nx = dz / l, nz = -dx / l, o = t / 2 - 0.02;
  put(out, UNIT, (ax + bx) / 2 + nx * o, 0, (az + bz) / 2 + nz * o, paint, l - 2 * inset, width, t, Math.atan2(dz, dx));
}

// A cylinder lying across the vehicle (an axle's wheel, a drum), its middle at (x, y, z); a capped one with its
// closed end toward +y, or toward -y if `side` is -1.
function across(out: Shapes, g: BufferGeometry, x: number, y: number, z: number, r: number, w: number, paint: Paint, side = 1) {
  turn.setFromAxisAngle(X, (side * Math.PI) / 2);
  out.add(g, m4.compose(at.set(x, z, y), turn, size.set(r, w, r)), paint);
}
// A cylinder lying along the vehicle (a fuel tank); a capped one with its closed end forward.
function along(out: Shapes, g: BufferGeometry, x: number, y: number, z: number, r: number, l: number, paint: Paint) {
  turn.setFromAxisAngle(Z, -Math.PI / 2);
  out.add(g, m4.compose(at.set(x, z, y), turn, size.set(r, l, r)), paint);
}
// A wheel: a tyre from `inner` to `outer` across y (the outer face's side is the wheel's side), radius r, its
// axle at x, with a hub on its outer face.
function wheel(out: Shapes, x: number, r: number, inner: number, outer: number, small = false) {
  const s = Math.sign(outer);
  across(out, tyreOf(small), x, (inner + outer) / 2 - s * 0.02, r, r, Math.abs(outer - inner) - 0.04, 'tyre', s);
  across(out, hubOf(), x, outer - s * 0.05, r, r * 0.56, 0.1, 'metal', s);
}
// Wheels on both sides.
const pair = (out: Shapes, x: number, r: number, inner: number, outer: number, small = false) => {
  wheel(out, x, r, inner, outer, small);
  wheel(out, x, r, -inner, -outer, small);
};

// A band, a seam or a lamp along both sides of a body: on each side one face, `wide`/2 out (a little proud of the
// body's side), from its corner (x, z), `w` long and `h` tall. Never one solid through the body: faces buried inside
// a closed body, metres behind its walls, show through at their edges as stray pixels that twinkle as the camera
// moves (on every graphics card a little, on some a lot). (Two that cross are given widths a little apart, so
// that they never lie in one plane.)
const sideFace = (s: number) => once(`side${s}`, () => {
  const g = new BufferGeometry();
  const a = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
  const b = [-0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0];
  g.setAttribute('position', new BufferAttribute(new Float32Array(s > 0 ? a : b), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({ length: 6 }, () => [0, 0, s]).flat()), 3));
  return g;
});
const FACE_R = sideFace(1), FACE_L = sideFace(-1);
function sides(out: Shapes, x: number, z: number, w: number, wide: number, h: number, paint: Paint) {
  put(out, FACE_R, x + w / 2, wide / 2, z + h / 2, paint, w, 1, h);
  put(out, FACE_L, x + w / 2, -wide / 2, z + h / 2, paint, w, 1, h);
}
// (The same for a shape of a side view, `pts` going round in (x, z), bulging nowhere inward.)
function sidePlates(out: Shapes, pts: number[], wide: number, paint: Paint) {
  for (const s of [-1, 1]) {
    const g = once(`poly${s}|${pts.join(',')}`, () => {
      const g = new BufferGeometry(), pos: number[] = [], nor: number[] = [];
      for (let i = 2; i + 3 < pts.length; i += 2) {
        const tri = [pts[0], pts[1], pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
        // (Wound so that its front is the side it faces.)
        const area = (tri[2] - tri[0]) * (tri[5] - tri[1]) - (tri[4] - tri[0]) * (tri[3] - tri[1]);
        for (const k of area * s > 0 ? [0, 1, 2] : [0, 2, 1]) { pos.push(tri[k * 2], tri[k * 2 + 1], 0); nor.push(0, 0, s); }
      }
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
      return g;
    });
    out.add(g, m4.makeTranslation(0, 0, (s * wide) / 2), paint);
  }
}

// The brand's mark (components/Logo.tsx): two chevrons, the large one pointing back and the small one forward,
// laid on both sides of a body `wide` across, `h` tall, its middle at (x, z): each stroke a plate on each side
// (see sides), nothing of it inside the body.
const MARK_LARGE = [75.5, 10.5, 10.5, 75.5, 75.5, 140.5];
const MARK_SMALL = [83.5, 41.5, 117.5, 75.5, 83.5, 109.5];
function mark(out: Shapes, x: number, z: number, h: number, wide: number, large: MaterialName, small: MaterialName, solid = false) {
  const s = h / 151, stroke = 21 * s;
  for (const [pts, paint] of [[MARK_LARGE, large], [MARK_SMALL, small]] as const) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = x + (pts[i] - 64) * s, az = z + (75.5 - pts[i + 1]) * s;
      const bx = x + (pts[i + 2] - 64) * s, bz = z + (75.5 - pts[i + 3]) * s;
      const l = Math.hypot(bx - ax, bz - az) + stroke, tip = Math.atan2(bz - az, bx - ax);
      for (const sd of [-1, 1]) {
        if (solid) put(out, UNIT, (ax + bx) / 2, sd * (wide / 2 - 0.05), (az + bz) / 2, paint, l, 0.1, stroke, tip);
        else put(out, sd > 0 ? FACE_R : FACE_L, (ax + bx) / 2, (sd * wide) / 2, (az + bz) / 2, paint, l, 1, stroke, tip);
      }
    }
  }
}

// The mark on anything else (a warehouse's fascia, a container's side): drawn about the origin, its plate `thick`
// across y, then moved into place by `m` (the 3D drawing's coordinates).
export function brandMark(out: Shapes, m: Matrix4, h: number, large: MaterialName, small: MaterialName, thick = 0.1) {
  const s = new Shapes();
  mark(s, 0, 0, h, thick, large, small, true);
  s.into(out, m);
}

// The shade right under a vehicle, where the sky's light cannot reach: a film on the ground between its wheels
// (from x0 to x1, `half` either side of its middle line), darker toward the middle, so that it stands on the
// ground.
const shade = (out: Shapes, x0: number, x1: number, half: number) => {
  box(out, x0, -half, 0.01, x1 - x0, 2 * half, 0.02, 'tarmac2');
  box(out, x0 + 0.3, 0.45 - half, 0.02, x1 - x0 - 0.6, 2 * half - 0.9, 0.02, 'door');
};

// — smooth shapes —
//
// A vehicle's body is no box: its skin runs smoothly round its edges and along its length, and that is what
// catches the light. These make such skins once (as every shared shape here), in the world's coordinates (x
// along the vehicle, y across it, z up), each corner with the way its surface faces, so that a rounded edge
// shades as one curve and not as facets.
type V3 = [number, number, number];
class Skin {
  private pos: number[] = [];
  private nor: number[] = [];
  // A triangle, each corner with its surface's way; wound so that its front is the side they face.
  tri(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3) {
    // (As the 3D drawing has them: x, up, across.)
    const ux = b[0] - a[0], uy = b[2] - a[2], uz = b[1] - a[1], vx = c[0] - a[0], vy = c[2] - a[2], vz = c[1] - a[1];
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    if (gx * gx + gy * gy + gz * gz < 1e-12) return;
    const facing = gx * (na[0] + nb[0] + nc[0]) + gy * (na[2] + nb[2] + nc[2]) + gz * (na[1] + nb[1] + nc[1]);
    const [p, q, np, nq] = facing >= 0 ? [b, c, nb, nc] : [c, b, nc, nb];
    this.pos.push(a[0], a[2], a[1], p[0], p[2], p[1], q[0], q[2], q[1]);
    for (const n of [na, np, nq]) { const l = Math.hypot(n[0], n[1], n[2]) || 1; this.nor.push(n[0] / l, n[2] / l, n[1] / l); }
  }
  quad(a: V3, b: V3, c: V3, d: V3, na: V3, nb: V3, nc: V3, nd: V3) { this.tri(a, b, c, na, nb, nc); this.tri(a, c, d, na, nc, nd); }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    return g;
  }
}

// A body lofted along its length: at each station `x` its cross-section is a rectangle with rounded corners,
// `hw` either side of `y` (0 by default), from z0 up to z1, its corners rounded by `r` (its lower ones by `rb`,
// r if not given). The skin runs from each station to the next (a taper, a slope: a bonnet, a raked windscreen);
// two stations at the same x make a step. `soft`: the skin bends smoothly through this station rather than
// creasing there. Closed at both ends.
export interface Ring { x: number; hw: number; z0: number; z1: number; r: number; rb?: number; y?: number; soft?: boolean }
export function loft(rings: Ring[], seg = 3, caps = 3): BufferGeometry {
  const key = `loft${seg}|${caps}|${rings.map((g) => `${g.x},${g.hw},${g.z0},${g.z1},${g.r},${g.rb ?? ''},${g.y ?? ''},${g.soft ? 1 : 0}`).join(';')}`;
  return once(key, () => {
    const sk = new Skin();
    const n = 4 * (seg + 1);
    const P: V3[][] = [], N: V3[][] = [];
    for (const g of rings) {
      const y = g.y ?? 0, r = Math.min(g.r, g.hw, (g.z1 - g.z0) / 2), rb = Math.min(g.rb ?? g.r, g.hw, (g.z1 - g.z0) / 2);
      const p: V3[] = [], q: V3[] = [];
      for (let c = 0; c < 4; c++) {
        const rr = c < 2 ? r : rb;
        const cy = y + (c === 0 || c === 3 ? g.hw - rr : rr - g.hw), cz = c < 2 ? g.z1 - rr : g.z0 + rr;
        for (let k = 0; k <= seg; k++) {
          const a = ((c + k / seg) * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
          p.push([g.x, cy + rr * ca, cz + rr * sa]);
          q.push([0, ca, sa]);
        }
      }
      P.push(p); N.push(q);
    }
    // Each strip's own slope at each point round the section (how far the skin leans along x).
    const lean: number[][] = [];
    for (let i = 0; i + 1 < rings.length; i++) {
      const row: number[] = [];
      for (let j = 0; j < n; j++) {
        const a = P[i][j], b = P[i + 1][j], m = N[i][j];
        const tx = b[0] - a[0], out = (b[1] - a[1]) * m[1] + (b[2] - a[2]) * m[2];
        // (A step between two stations at one x faces straight along the vehicle.)
        row.push(Math.abs(tx) < 1e-6 ? (out > 0 ? -1e6 : out < 0 ? 1e6 : 0) : -out / tx);
      }
      lean.push(row);
    }
    const way = (i: number, strip: number, j: number): V3 => {
      let l = lean[strip][j];
      if (rings[i].soft) {
        const other = i === strip ? strip - 1 : strip + 1;
        if (other >= 0 && other < lean.length && Math.abs(lean[other][j]) < 1e5 && Math.abs(l) < 1e5) l = (l + lean[other][j]) / 2;
      }
      const m = N[i][j];
      return Math.abs(l) > 1e5 ? [Math.sign(l), 0, 0] : [l, m[1], m[2]];
    };
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        sk.quad(P[i][j], P[i][k], P[i + 1][k], P[i + 1][j], way(i, i, j), way(i, i, k), way(i + 1, i, k), way(i + 1, i, j));
      }
    }
    for (const [i, s] of [[0, -1], [rings.length - 1, 1]] as const) {
      if (!(caps & (s < 0 ? 1 : 2))) continue;
      const g = rings[i], c: V3 = [g.x, g.y ?? 0, (g.z0 + g.z1) / 2], m: V3 = [s, 0, 0];
      for (let j = 0; j < n; j++) sk.tri(c, P[i][j], P[i][(j + 1) % n], m, m, m);
    }
    return sk.geometry();
  });
}
const lofted = (out: Shapes, rings: Ring[], paint: Paint, seg = fine ? 3 : parked ? 1 : 2) => out.add(loft(rings, seg), m4.identity(), paint);

// A shape turned on a lathe about an axle (the 3D drawing's own up, as a cylinder is made: `across` and `along`
// lay it down): its profile as (radius, place along the axle) pairs, the surface to the left of the way they
// run. `soft` lists the profile's points the surface bends smoothly through (the rest are creases).
function lathe(key: string, profile: number[], sides: number, soft: number[] = []): BufferGeometry {
  return once(`lathe${key}|${sides}`, () => {
    const sk = new Skin();
    const m = profile.length / 2;
    const band: [number, number][] = [];
    for (let i = 0; i + 1 < m; i++) {
      const dr = profile[i * 2 + 2] - profile[i * 2], da = profile[i * 2 + 3] - profile[i * 2 + 1], l = Math.hypot(dr, da) || 1;
      band.push([da / l, -dr / l]);
    }
    const way = (i: number, b: number): [number, number] => {
      if (!soft.includes(i)) return band[b];
      const o = i === b ? b - 1 : b + 1;
      return o >= 0 && o < band.length ? [band[b][0] + band[o][0], band[b][1] + band[o][1]] : band[b];
    };
    // (Laid out as the world has it, with the axle up: Skin turns it to the 3D drawing's.)
    const at = (r: number, a: number, t: number): V3 => [r * Math.cos(t), r * Math.sin(t), a];
    for (let i = 0; i + 1 < m; i++) {
      const r0 = profile[i * 2], a0 = profile[i * 2 + 1], r1 = profile[i * 2 + 2], a1 = profile[i * 2 + 3];
      const n0 = way(i, i), n1 = way(i + 1, i);
      for (let k = 0; k < sides; k++) {
        const t0 = (k / sides) * Math.PI * 2, t1 = ((k + 1) / sides) * Math.PI * 2;
        sk.quad(at(r0, a0, t0), at(r0, a0, t1), at(r1, a1, t1), at(r1, a1, t0), at(n0[0], n0[1], t0), at(n0[0], n0[1], t1), at(n1[0], n1[1], t1), at(n1[0], n1[1], t0));
      }
    }
    return sk.geometry();
  });
}
// Patches on a lathe-turned cone, between two of its profile's points (r0, a0) and (r1, a1): `count` of them
// evenly round it, each `share` of its turn wide, standing `proud` of the surface (a wheel's hand holes, which
// are what shows it rolling).
function patches(key: string, r0: number, a0: number, r1: number, a1: number, count: number, share: number, proud: number): BufferGeometry {
  return once(`patch${key}`, () => {
    const sk = new Skin();
    const dr = r1 - r0, da = a1 - a0, l = Math.hypot(dr, da) || 1, nr = da / l, na = -dr / l;
    const at = (r: number, a: number, t: number): V3 => [(r + nr * proud) * Math.cos(t), (r + nr * proud) * Math.sin(t), a + na * proud];
    for (let i = 0; i < count; i++) {
      const mid = (i / count) * Math.PI * 2, half = (share * Math.PI) / count;
      for (let k = 0; k < 2; k++) {
        const t0 = mid - half + k * half, t1 = t0 + half;
        const m0: V3 = [nr * Math.cos(t0), nr * Math.sin(t0), na], m1: V3 = [nr * Math.cos(t1), nr * Math.sin(t1), na];
        // (Narrower toward the hub, as a hole between two spokes is.)
        const pinch = 0.7, u0 = mid + (t0 - mid) * pinch, u1 = mid + (t1 - mid) * pinch;
        sk.quad(at(r0, a0, t0), at(r0, a0, t1), at(r1, a1, u1), at(r1, a1, u0), m0, m1, m1, m0);
      }
    }
    return sk.geometry();
  });
}

// A strip bent round an axle across the vehicle at (cx, cz): from radius r0 out to r1, from angle a0 round to a1
// (degrees, 0 pointing forward and 90 up), `w` wide about y = 0, in `n` steps: a mudguard over a wheel.
export function arch(cx: number, cz: number, r0: number, r1: number, a0: number, a1: number, w: number, n: number): BufferGeometry {
  return once(`arch${cx},${cz},${r0},${r1},${a0},${a1},${w},${n}`, () => {
    const sk = new Skin();
    const h = w / 2, L: V3 = [0, -1, 0], R: V3 = [0, 1, 0];
    for (let k = 0; k < n; k++) {
      const t0 = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180, t1 = ((a0 + ((a1 - a0) * (k + 1)) / n) * Math.PI) / 180;
      const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      const o0: V3 = [c0, 0, s0], o1: V3 = [c1, 0, s1], i0: V3 = [-c0, 0, -s0], i1: V3 = [-c1, 0, -s1];
      const p = (r: number, c: number, s: number, y: number): V3 => [cx + r * c, y, cz + r * s];
      sk.quad(p(r1, c0, s0, -h), p(r1, c0, s0, h), p(r1, c1, s1, h), p(r1, c1, s1, -h), o0, o0, o1, o1);
      sk.quad(p(r0, c0, s0, -h), p(r0, c0, s0, h), p(r0, c1, s1, h), p(r0, c1, s1, -h), i0, i0, i1, i1);
      sk.quad(p(r0, c0, s0, h), p(r1, c0, s0, h), p(r1, c1, s1, h), p(r0, c1, s1, h), R, R, R, R);
      sk.quad(p(r0, c0, s0, -h), p(r1, c0, s0, -h), p(r1, c1, s1, -h), p(r0, c1, s1, -h), L, L, L, L);
      if (k === 0 || k === n - 1) {
        const c = k === 0 ? c0 : c1, s = k === 0 ? s0 : s1, sg = k === 0 ? 1 : -1, e: V3 = [sg * s, 0, -sg * c];
        sk.quad(p(r0, c, s, -h), p(r0, c, s, h), p(r1, c, s, h), p(r1, c, s, -h), e, e, e, e);
      }
    }
    return sk.geometry();
  });
}
const arched = (out: Shapes, cx: number, y: number, cz: number, r0: number, r1: number, a0: number, a1: number, w: number, paint: Paint, n = fine ? 9 : 5) =>
  out.add(arch(cx, cz, r0, r1, a0, a1, w, n), m4.makeTranslation(0, 0, y), paint);

// A tank lying along the vehicle, its ends rounded: its middle at (x, y, z), radius r, l long.
function tank(out: Shapes, x: number, y: number, z: number, r: number, l: number, paint: Paint) {
  const e = Math.min(0.3 * r, l / 4), h = l / 2;
  const g = lathe(`tank${r},${l}`, [0, -h, r - e, -h, r, -h + e, r, h - e, r - e, h, 0, h], fine ? 14 : 8, [2, 3]);
  turn.setFromAxisAngle(Z, -Math.PI / 2);
  out.add(g, m4.compose(at.set(x, z, y), turn, size.set(1, 1, 1)), paint);
}

// — wheels —
//
// A wheel as a wheel: a tyre with a rounded shoulder and a sidewall, on a bright rim with a lip, a dished disc
// with hand holes round it (what shows it rolling), a ring of wheel nuts and a hub. A steering wheel's disc
// stands out to its hub; a driven or a trailer's pair of wheels is one deep dish with the hub in the middle of
// it, and a groove between its two tyres. Each is made about its own axle (the lathe's), its outer face at
// +`w`/2, and laid on the vehicle (`fixed`) or turned by the scene as it rolls (`rolling`, movers.ts).
export interface WheelKind { r: number; w: number; dish: 'out' | 'in'; twin?: boolean; flat?: boolean; holes: number; rim: MaterialName }
// (How many sides a wheel's tyre is turned with, and its bright work inside it: a big wheel seen close needs more to
// read as round than a car's, a few pixels across.)
const roundness = (k: WheelKind): [number, number] => (k.r > 0.9 ? [16, 12] : k.r > 0.7 ? [14, 10] : [12, 8]);
export function wheelParts(k: WheelKind): [BufferGeometry, MaterialName][] {
  const { r, w } = k, h = w / 2, s = Math.min(0.2 * r, 0.3 * w), rim = 0.6 * r, id = `${r},${w},${k.dish},${k.twin ? 1 : 0}`;
  const [sides, inner] = roundness(k);
  // The tyre: its tread (with the groove between a pair), its shoulder (one bevel, shaded round), its sidewall.
  const tread = k.twin ? [r, -h, r, -0.07, r - 0.24, 0, r, 0.07] : [r, -h];
  const tyre = lathe(`tyre${id}`, [...tread, r, h - s, r - s, h, rim + 0.03, h - 0.02], sides, k.twin ? [4, 5] : [1, 2]);
  // (And its back, never seen from outside: closed so that nothing shows through it.)
  const back = lathe(`back${id}`, [0, -h, r, -h], inner);
  const lip = [rim + 0.03, h - 0.02, rim - 0.05, h + 0.02];
  const u = r / 0.95;
  const disc = k.dish === 'out'
    ? [rim - 0.05, h + 0.02, 0.28 * r, h + (k.flat ? 0.04 : 0.13 * u)]
    : [rim - 0.1, h - 0.3 * Math.min(1, w), 0.27 * r, h - 0.25 * Math.min(1, w)];
  const hubTo = k.dish === 'out' ? h + (k.flat ? 0.07 : 0.28 * u) : h + 0.02;
  const on = (f: number): [number, number] => [disc[0] + (disc[2] - disc[0]) * f, disc[1] + (disc[3] - disc[1]) * f];
  const metal = lathe(`rim${id}`, [...lip, ...(k.dish === 'in' ? [disc[0], disc[1]] : []), disc[2], disc[3], 0.2 * r, hubTo, 0, hubTo + 0.03], inner);
  const holes = patches(`hole${id}`, ...on(0.1), ...on(0.74), k.holes, 0.6, 0.012);
  const parts: [BufferGeometry, MaterialName][] = [[tyre, 'tyre'], [back, 'tyre'], [metal, k.rim], [holes, 'rubber']];
  // (A ring of wheel nuts, on a wheel big enough to show them.)
  if (r > 0.7) parts.push([lathe(`nuts${id}`, [0.34 * r, disc[3] + 0.015, 0.25 * r, disc[3] + 0.025], inner), 'steel']);
  return parts;
}
// A wheel standing on the vehicle, its axle at x, `z` up, its outer face at y = `outer` (on the side that is).
function fixedWheel(out: Shapes, k: WheelKind, x: number, outer: number, z = k.r) {
  const s = Math.sign(outer);
  if (!fine) {
    // (Parked about the world, seen from further off and many times over: a plain tyre and a bright disc.)
    across(out, tyreOf(k.r < 0.7), x, outer - s * (k.w / 2 + 0.01), z, k.r, k.w - 0.02, 'tyre', s);
    across(out, hubOf(), x, outer - s * 0.04, z, k.r * 0.58, 0.1, k.rim, s);
    return;
  }
  turn.setFromAxisAngle(X, (s * Math.PI) / 2);
  m4.compose(at.set(x, z, outer - s * (k.w / 2)), turn, size.set(1, 1, 1));
  for (const [g, paint] of wheelParts(k)) out.add(g, m4, paint);
}
// A wheel (or, with `track`, an axle's two: their outer faces `track` either side of its middle) for the scene to
// roll: about its own axle, which lies along the drawing's x, the outer face toward +x.
export function rollingWheel(out: Shapes, k: WheelKind, track = 0) {
  for (const s of track ? [1, -1] : [1]) {
    turn.setFromAxisAngle(Z, (-s * Math.PI) / 2);
    m4.compose(at.set(track ? s * (track - k.w / 2) : 0, 0, 0), turn, size.set(1, 1, 1));
    for (const [g, paint] of wheelParts(k)) out.add(g, m4, paint);
  }
}
// Where a rolling wheel is, on a body that leaves it out (the scene rolls it there): a dark core inside it, which
// casts its shadow and closes it from behind.
function core(out: Shapes, k: WheelKind, x: number, outer: number) {
  const s = Math.sign(outer), h = k.w / 2;
  const a = -h + 0.04, b = k.dish === 'in' ? h - 0.3 * Math.min(1, k.w) - 0.08 : h - 0.14;
  across(out, DRUM, x, outer - s * (h - (a + b) / 2), k.r, k.r * 0.7, b - a, 'tyre');
}
// An axle's wheels on a body: standing on it, or left to the scene to roll.
function axle(out: Shapes, k: WheelKind, x: number, outer: number, rolling: boolean) {
  for (const s of [-1, 1]) { if (rolling) core(out, k, x, s * outer); else fixedWheel(out, k, x, s * outer); }
}
const STEER_WHEEL: WheelKind = { r: 0.95, w: 0.66, dish: 'out', holes: 5, rim: 'chrome' };
const TWIN_WHEEL: WheelKind = { r: 0.95, w: 0.98, dish: 'in', twin: true, holes: 5, rim: 'chrome' };
const CAR_WHEEL: WheelKind = { r: 0.54, w: 0.5, dish: 'out', flat: true, holes: 5, rim: 'metal' };
const VAN_WHEEL: WheelKind = { r: 0.58, w: 0.52, dish: 'out', flat: true, holes: 5, rim: 'metal' };
const BOX_FRONT: WheelKind = { r: 0.76, w: 0.58, dish: 'out', holes: 5, rim: 'metal' };
const BOX_REAR: WheelKind = { r: 0.76, w: 0.92, dish: 'in', twin: true, holes: 5, rim: 'metal' };
// (How far out the wheels' outer faces are: the rig's, a car's, a van's, the box truck's.)
const RIG_TRACK = 2.9, CAR_TRACK = 1.54, VAN_TRACK = 1.64, BOX_TRACK = 2.0;

// A plate lying on a sloping face of a side view (see skin), its middle at y.
function skinAt(out: Shapes, ax: number, az: number, bx: number, bz: number, y: number, width: number, inset: number, paint: Paint, t = 0.08, lift = 0) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
  const nx = dz / l, nz = -dx / l, o = t / 2 - 0.02 + lift;
  put(out, UNIT, (ax + bx) / 2 + nx * o, y, (az + bz) / 2 + nz * o, paint, l - 2 * inset, width, t, Math.atan2(dz, dx));
}

// Whether a model's lamps are lit (on the road) or not (parked).
interface Lamps { head: MaterialName; tail: MaterialName; amber: MaterialName; marker: MaterialName }
const LIT: Lamps = { head: 'headlamp', tail: 'taillamp', amber: 'awning', marker: 'lamp' };
const OFF: Lamps = { head: 'metal', tail: 'barn', amber: 'awning', marker: 'awning' };

// A rig's colours: its body, the band and plinth along it, the thin line, the mark's two chevrons, and the seams
// of its panels. Your truck wears the page's action colour (coral), as it always has, so the eye follows it; the
// rigs parked about the world are teal.
interface Livery { body: MaterialName; band: MaterialName; line: MaterialName; large: MaterialName; small: MaterialName; seam: MaterialName }
const YOURS: Livery = { body: 'brand', band: 'white', line: 'wine', large: 'sign', small: 'wine', seam: 'container2' };
const FLEET: Livery = { body: 'wine', band: 'sun', line: 'brand', large: 'sign', small: 'brand', seam: 'hull' };

// — your truck —

// The tractor (the logo's small chevron): an American conventional with a sleeper, about its turning point (the
// fifth wheel), facing +x. It stands within miniature.ts's TRACTOR: x -2.8 to 9.45, y ±2.9, up to 9.
// `rolling`: its wheels are left out for the scene to roll and steer (see ROLLING).
function tractor(out: Shapes, lamps: Lamps = LIT, c: Livery = YOURS, rolling = false) {
  shade(out, -2.0, 7.4, 2.0);
  // The chassis: two rails with their cross-members, the engine between the front wheels, the fifth wheel on its
  // plate with its ramps, and the tail's bar with its lamps.
  for (const s of [-1, 1]) box(out, -2.7, s * 0.85 - 0.2, 1.0, 11.3, 0.4, 0.55, 'dark');
  box(out, -2.7, -0.9, 1.05, 3.9, 1.8, 0.4, 'dark');
  box(out, 6.0, -1.35, 0.8, 2.9, 2.7, 1.7, 'dark');
  if (fine) for (const x of [1.4, 3.2, 5.0]) box(out, x, -0.9, 1.1, 0.3, 1.8, 0.35, 'dark');
  out.cylinder(-1.2, 0, 1.55, 1.2, 0.22, 'steel', 1.2, fine ? 12 : 6);
  if (fine) {
    out.cylinder(-1.2, 0, 1.77, 0.32, 0.04, 'rubber', 0.32, 8);
    for (const s of [-1, 1]) put(out, UNIT, -2.35, s * 0.55, 1.5, 'steel', 0.8, 0.5, 0.12, 0.3);
  }
  box(out, -2.82, -2.5, 1.0, 0.22, 5.0, 0.5, 'dark');
  for (const s of [-1, 1]) {
    box(out, -2.86, s > 0 ? 1.55 : -2.35, 1.08, 0.06, 0.8, 0.34, lamps.tail);
    box(out, -2.86, s > 0 ? 1.0 : -1.4, 1.08, 0.06, 0.4, 0.34, lamps.amber);
  }
  // Wheels: the steer axle, and the two drive axles with their twin tyres; a mudguard over each drive wheel, and
  // mud flaps behind the last.
  axle(out, STEER_WHEEL, 7.15, RIG_TRACK - 0.02, rolling);
  for (const x of [-1.45, 0.75]) axle(out, TWIN_WHEEL, x, RIG_TRACK - 0.02, rolling);
  for (const s of [-1, 1]) {
    if (fine) for (const x of [-1.45, 0.75]) arched(out, x, s * 2.4, 0.95, 1.08, 1.15, 28, 152, 1.02, 'dark', 5);
    else box(out, -2.7, s * 2.35 - 0.55, 2.0, 4.65, 1.1, 0.16, 'dark');
    box(out, -2.74, s * 2.4 - 0.48, 0.32, 0.07, 0.96, 1.5, 'rubber');
    if (fine) box(out, -2.76, s * 2.4 - 0.48, 0.32, 0.03, 0.96, 0.16, 'chrome');
  }
  // The cab and its sleeper, one skin: the back wall, the roof rising to the trailer's height and falling to the
  // windscreen, the raked windscreen down to the cowl. Then the bonnet, tapering to the nose and sloping down.
  lofted(out, [
    { x: 1.2, hw: 2.5, z0: 2.5, z1: 8.3, r: 0.5, rb: 0.12 }, { x: 1.36, hw: 2.62, z0: 2.35, z1: 8.52, r: 0.55, rb: 0.12, soft: true },
    { x: 3.5, hw: 2.62, z0: 2.35, z1: 8.5, r: 0.55, rb: 0.12, soft: true }, { x: 4.7, hw: 2.62, z0: 2.35, z1: 8.0, r: 0.5, rb: 0.12, soft: true },
    { x: 5.55, hw: 2.62, z0: 2.35, z1: 7.42, r: 0.42, rb: 0.12 }, { x: 6.55, hw: 2.62, z0: 2.35, z1: 4.82, r: 0.34, rb: 0.12 },
  ], c.body);
  lofted(out, [
    { x: 6.45, hw: 2.02, z0: 2.3, z1: 4.74, r: 0.4, rb: 0.1 }, { x: 8.2, hw: 1.66, z0: 2.3, z1: 4.42, r: 0.42, rb: 0.1, soft: true },
    { x: 8.95, hw: 1.5, z0: 2.3, z1: 4.26, r: 0.38, rb: 0.1 },
  ], c.body);
  // The grille: a bright shell round a dark mesh, with upright bars and one across.
  lofted(out, [{ x: 8.93, hw: 1.52, z0: 2.26, z1: 4.3, r: 0.4, rb: 0.14 }, { x: 9.1, hw: 1.5, z0: 2.28, z1: 4.28, r: 0.4, rb: 0.14, soft: true }, { x: 9.2, hw: 1.4, z0: 2.38, z1: 4.18, r: 0.32, rb: 0.1 }], 'chrome');
  front(out, 9.21, -1.2, 2.56, 2.4, 1.44, 'dark');
  if (fine) for (let k = 0; k < 7; k++) front(out, 9.23, -1.11 + k * 0.35, 2.56, 0.12, 1.44, 'chrome');
  front(out, 9.24, -1.2, 3.22, 2.4, 0.1, 'chrome');
  // The front wings over the steering wheels (open below, so the wheels can turn under them), dark inside; the
  // lamps on them in bright pods, each with its turn signal outside it.
  for (const s of [-1, 1]) {
    arched(out, 7.15, s * 2.24, 0.95, 1.3, 1.46, -12, 196, 1.36, c.body);
    if (fine) arched(out, 7.15, s * 2.24, 0.95, 1.24, 1.3, -10, 194, 1.3, 'rubber', 6);
    lofted(out, [{ x: 8.5, hw: 0.5, z0: 2.16, z1: 2.9, r: 0.2, y: s * 2.16 }, { x: 9.0, hw: 0.5, z0: 2.16, z1: 2.9, r: 0.2, y: s * 2.16, soft: true }, { x: 9.08, hw: 0.42, z0: 2.24, z1: 2.82, r: 0.16, y: s * 2.16 }], 'chrome', 2);
    front(out, 9.09, s * 2.16 - 0.36, 2.3, 0.72, 0.46, lamps.head);
    box(out, 8.6, s > 0 ? 2.66 : -2.84, 2.3, 0.42, 0.18, 0.4, lamps.amber);
    if (fine) box(out, 7.5, s * 2.16 - 0.08, 2.4, 1.1, 0.16, 0.12, 'dark');
  }
  // The bumper, bright, with its lower lamps and the plate; a bright strip along the bonnet's ridge, and louvres
  // in its flanks (following its taper).
  bevelled(out, 8.95, 0, 0.92, 0.52, 5.84, 0.95, 'chrome', 0.16);
  for (const s of [-1, 1]) front(out, 9.475, s * 2.0 - 0.3, 1.2, 0.6, 0.3, lamps.head);
  front(out, 9.475, -0.7, 1.15, 1.4, 0.4, 'dark');
  if (fine) {
    front(out, 9.48, -0.42, 1.19, 0.84, 0.32, 'sign');
    skinAt(out, 8.2, 4.42, 6.5, 4.731, 0, 0.16, 0, 'chrome', 0.05);
    skinAt(out, 8.93, 4.264, 8.2, 4.42, 0, 0.16, 0, 'chrome', 0.05);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
      turn.setFromAxisAngle(UP, s * 0.203);
      out.add(UNIT, m4.compose(at.set(7.5 + k * 0.26, 3.6, s * (1.816 - k * 0.0535)), turn, size.set(0.12, 0.62, 0.03)), 'dark');
    }
  }
  // Glass: the two-piece windscreen in its rubber, with a post down its middle and a bright visor over it; the
  // doors' windows reaching forward to it, and the sleeper's small one.
  skinAt(out, 6.55, 4.82, 5.55, 7.42, 0, 4.36, 0.1, 'rubber', 0.06);
  for (const s of [-1, 1]) skinAt(out, 6.55, 4.82, 5.55, 7.42, s * 1.07, 1.98, 0.22, 'glasscab', 0.08, 0.01);
  put(out, UNIT, 5.72, 0, 7.36, 'chrome', 0.95, 4.9, 0.1, -0.5);
  if (fine) sidePlates(out, [3.68, 4.82, 6.3, 4.82, 5.62, 7.02, 3.68, 7.02], 5.26, 'rubber');
  sidePlates(out, [3.8, 4.94, 6.12, 4.94, 5.52, 6.9, 3.8, 6.9], 5.28, 'glasscab');
  sidePlates(out, [1.9, 5.5, 2.9, 5.5, 2.9, 6.7, 1.9, 6.7], 5.28, 'glasscab');
  // The livery: a band under the windows, and a line above it, back along the sleeper.
  sides(out, 1.5, 2.9, 4.95, 5.26, 0.42, c.band);
  sides(out, 1.5, 3.42, 4.95, 5.26, 0.13, c.line);
  // The doors: their seams, a bright handle, the grab rail behind each, and the sleeper's own seam.
  for (const x of [3.56, 6.2]) sides(out, x, 2.6, 0.05, 5.275, x > 5 ? 2.2 : 4.6, 'dark');
  if (fine) {
    sides(out, 3.56, 7.2, 2.1, 5.26, 0.05, 'dark');
    sides(out, 3.75, 4.5, 0.42, 5.32, 0.1, 'chrome');
    for (const s of [-1, 1]) {
      out.rod([3.36, s * 2.74, 3.3], [3.36, s * 2.74, 6.5], 0.05, 'chrome', 5);
      for (const z of [3.4, 6.4]) out.rod([3.36, s * 2.6, z], [3.36, s * 2.74, z], 0.04, 'chrome', 4);
    }
  }
  // Under the cab each side: the fuel tank, bright, in its two straps, and the steps up to the door.
  for (const s of [-1, 1]) {
    tank(out, 3.05, s * 2.2, 1.62, 0.7, 2.5, 'chrome');
    if (fine) for (const x of [2.35, 3.75]) along(out, DRUM12, x, s * 2.2, 1.62, 0.725, 0.12, 'steel');
    box(out, 4.5, s * 2.25 - 0.6, 0.85, 1.3, 1.2, 0.5, 'dark');
    box(out, 4.5, s * 2.25 - 0.45, 1.35, 1.3, 1.05, 0.08, 'chrome');
    box(out, 4.62, s * 2.0 - 0.45, 1.43, 1.06, 0.9, 0.75, 'dark');
    box(out, 4.5, s * 2.05 - 0.45, 2.18, 1.3, 0.9, 0.08, 'chrome');
  }
  // Mirrors on their arms, the exhaust stacks behind the sleeper (each in its heat shield, its top cut on the
  // slant), and the fairings that close the gap to the trailer.
  for (const s of [-1, 1]) {
    if (fine) for (const z of [5.0, 6.5]) out.rod([6.0, s * 2.6, z], [6.2, s * 3.02, z], 0.045, 'chrome', 4);
    bevelled(out, 6.08, s * 3.08, 4.8, 0.3, 0.36, 1.9, 'chrome', 0.1);
    if (fine) box(out, 6.02, s > 0 ? 2.94 : -3.22, 4.92, 0.07, 0.28, 1.66, 'glasscab');
    out.cylinder(0.85, s * 2.2, 2.25, 0.25, 6.55, 'chrome', 0.25, fine ? 12 : 6);
    out.cylinder(0.85, s * 2.2, 2.9, 0.37, 3.4, 'chrome', 0.37, fine ? 12 : 6);
    if (fine) {
      for (const z of [3.3, 3.9, 4.5, 5.1, 5.7]) out.cylinder(0.85, s * 2.2, z, 0.385, 0.12, 'steel', 0.385, 12);
      out.rod([0.85, s * 2.2, 8.75], [0.58, s * 2.2, 9.08], 0.25, { top: 'dark', side: 'chrome' }, 12);
      // The air cleaner beside the bonnet: a bright canister standing on the wing, capped, its pipe into the
      // bonnet's flank.
      out.cylinder(6.98, s * 2.44, 2.36, 0.4, 2.3, 'chrome', 0.4, 12);
      out.cylinder(6.98, s * 2.44, 4.66, 0.43, 0.14, 'steel', 0.3, 12);
      out.cylinder(6.98, s * 2.44, 2.9, 0.42, 0.1, 'steel', 0.42, 12);
      out.rod([6.98, s * 2.3, 3.9], [6.98, s * 1.86, 3.9], 0.16, 'steel', 6);
    }
    box(out, 0.72, s * 2.58 - 0.05, 2.9, 0.62, 0.1, 5.3, c.body);
  }
  // On the roof: five marker lamps over the windscreen, and two bright horns.
  for (const y of [-1.6, -0.8, 0, 0.8, 1.6]) put(out, UNIT, 5.2, y, 7.74, lamps.marker, 0.26, 0.3, 0.14, -0.6);
  if (fine) for (const s of [-1, 1]) {
    out.rod([3.6, s * 0.7, 8.62], [4.9, s * 0.7, 8.2], 0.1, 'chrome', 6);
    out.rod([4.9, s * 0.7, 8.2], [5.2, s * 0.7, 8.1], 0.17, 'chrome', 6);
  }
}

// The trailer (the logo's large chevron): a 53 ft refrigerated van about its own middle, its kingpin HITCH behind
// the tractor's turning point. It stands within miniature.ts's TRAILER: x -9.65 to 8.2, y ±2.9, up to 8.7.
// `back` is where its tail is (shorter for the parked rigs, which stand in less room).
function trailer(out: Shapes, lamps: Lamps = LIT, back = -9.65, c: Livery = YOURS, rolling = false) {
  const x0 = back + 0.25, len = 7.6 - x0, mid = (x0 + 7.6) / 2;
  shade(out, back + 1.6, 6.6, 2.0);
  // Under the floor: the frame's two beams and its cross-members, the sliding bogie's rails, the landing gear
  // (two legs on their feet, braced, with its crank), and the kingpin's plate.
  for (const s of [-1, 1]) box(out, x0 + 0.3, s * 1.0 - 0.15, 1.82, len - 0.6, 0.3, 0.4, 'dark');
  box(out, back + 0.9, -1.25, 1.2, 5.6, 2.5, 0.6, 'dark');
  if (fine) for (let x = back + 7; x < 6.5; x += 1.3) box(out, x, -2.3, 2.0, 0.14, 4.6, 0.18, 'dark');
  for (const s of [-1, 1]) {
    box(out, 2.5, s * 1.35 - 0.2, 0.3, 0.4, 0.4, 1.9, 'steel');
    box(out, 2.3, s * 1.35 - 0.4, 0, 0.8, 0.8, 0.14, 'steel');
    if (fine) out.rod([2.7, s * 1.35, 0.5], [3.9, s * 1.35, 2.1], 0.07, 'steel', 4);
  }
  box(out, 2.62, -1.2, 1.0, 0.16, 2.4, 0.16, 'steel');
  if (fine) { out.rod([2.7, 1.55, 1.3], [2.7, 2.3, 1.3], 0.05, 'steel', 4); out.rod([2.7, 2.3, 1.3], [2.7, 2.3, 0.95], 0.05, 'steel', 4); }
  // Two axles of twin tyres, with mud flaps behind them.
  for (const x of [back + 2.4, back + 4.6]) axle(out, TWIN_WHEEL, x, RIG_TRACK - 0.02, rolling);
  for (const s of [-1, 1]) {
    box(out, back + 1.08, s * 2.4 - 0.48, 0.32, 0.07, 0.96, 1.6, 'rubber');
    if (fine) box(out, back + 1.06, s * 2.4 - 0.48, 0.32, 0.03, 0.96, 0.16, 'chrome');
  }
  // Skirts between the bogie and the landing gear.
  const s0 = back + 6.0, s1 = 2.1;
  if (s1 - s0 > 1) for (const s of [-1, 1]) box(out, s0, s * 2.5 - 0.05, 0.75, s1 - s0, 0.1, 1.45, 'white');
  // The box: its edges rounded along its length and round its nose, on a bottom rail with the reflective tape,
  // under a bright top rail; its sides in panels, a seam and a row of rivets between each; and the brand's mark,
  // large, on each side.
  lofted(out, [
    { x: x0, hw: 2.6, z0: 2.6, z1: 8.7, r: 0.16, rb: 0.05 }, { x: 7.36, hw: 2.6, z0: 2.6, z1: 8.7, r: 0.16, rb: 0.05, soft: true },
    { x: 7.6, hw: 2.42, z0: 2.6, z1: 8.56, r: 0.2, rb: 0.05 },
  ], c.body);
  sides(out, x0, 2.14, len - 0.2, 5.24, 0.5, c.band);
  // (The top rail: a bright extrusion along each upper edge and over the doors; the bottom rail's bright lip under
  // the band.)
  for (const s of [-1, 1]) box(out, x0 - 0.02, s > 0 ? 2.5 : -2.68, 8.38, len - 0.1, 0.18, 0.4, 'chrome');
  box(out, x0 - 0.04, -2.66, 8.42, 0.2, 5.32, 0.36, 'chrome');
  if (fine) sides(out, x0, 2.1, len - 0.2, 5.26, 0.07, 'chrome');
  if (fine) {
    const panels = Math.round(len / 1.42);
    for (let i = 1; i < panels; i++) {
      const x = x0 + (i * (len - 0.3)) / panels;
      // Each panel's post stands proud of the side (it catches the light on one flank and shades the other), a
      // seam's dark line beside it; a bow across the roof over it. (None across the mark.)
      const spans: [number, number][] = Math.abs(x - (mid - 0.4)) < 2.6 ? [[2.66, 0.5], [8.02, 0.34]] : [[2.66, 5.7]];
      for (const [z, h] of spans) {
        sides(out, x - 0.13, z, 0.05, 5.22, h, c.seam);
        for (const s of [-1, 1]) box(out, x - 0.08, s > 0 ? 2.6 : -2.67, z, 0.16, 0.07, h, c.body);
      }
      box(out, x - 0.07, -2.46, 8.7, 0.14, 4.92, 0.05, c.body);
      top(out, x - 0.13, -2.4, 8.705, 0.05, 4.8, c.seam);
    }
    // The tape along the bottom rail: red and white by turns.
    for (let x = x0 + 0.5, i = 0; x < 7.0; x += 0.62, i++) sides(out, x, 2.24, 0.56, 5.26, 0.2, i % 2 ? 'sign' : 'taillamp');
  }
  sides(out, x0 + 0.35, 3.2, len - 0.75, 5.235, 0.14, c.line);
  mark(out, mid - 0.4, 5.75, 4.6, 5.24, c.large, c.small);
  // Marker lamps along the bottom rail and along the top one, the last of each red.
  for (const k of [0.04, 0.5, 0.955]) sides(out, x0 + k * len - 0.14, 2.42, 0.28, 5.3, 0.16, k > 0.9 ? lamps.tail : lamps.marker);
  for (const k of [0.03, 0.27, 0.5, 0.73, 0.965]) sides(out, x0 + k * len - 0.15, 8.5, 0.3, 5.38, 0.15, k > 0.9 ? lamps.tail : lamps.marker);
  // The rear: a steel frame round two doors, each on three hinges with two lock rods and their handles; the lamps
  // in the sill, the markers over the doors, and the guard below with its tape.
  box(out, back + 0.1, -2.56, 2.14, 0.16, 5.12, 6.5, 'steel');
  for (const s of [-1, 1]) {
    // (Your rolling trailer's doors swing open at the docks: drawn on their own, as trailerDoors has them.)
    if (!rolling) {
      box(out, back + 0.04, s > 0 ? 0.03 : -2.33, 2.86, 0.1, 2.3, 5.5, 'white');
      for (const y of [0.62, 1.7]) out.rod([back + 0.0, s * y, 2.7], [back + 0.0, s * y, 8.5], 0.045, 'chrome', 4);
      if (fine) for (const y of [0.62, 1.7]) { box(out, back - 0.04, s * y - 0.14, 4.2, 0.06, 0.28, 0.09, 'chrome'); for (const z of [2.72, 8.4]) box(out, back - 0.04, s * y - 0.09, z, 0.07, 0.18, 0.14, 'steel'); }
    }
    if (fine) {
      for (const z of [3.3, 5.6, 7.9]) {
        if (rolling) box(out, back - 0.07, s > 0 ? 2.5 : -2.78, z, 0.2, 0.28, 0.3, 'chrome');
        else box(out, back + 0.0, s > 0 ? 2.3 : -2.52, z, 0.12, 0.22, 0.3, 'chrome');
      }
    }
    box(out, back + 0.03, s > 0 ? 1.5 : -2.3, 2.3, 0.1, 0.8, 0.34, lamps.tail);
    box(out, back + 0.03, s > 0 ? 0.95 : -1.35, 2.3, 0.1, 0.4, 0.34, lamps.amber);
    box(out, back + 0.03, s > 0 ? 2.25 : -2.5, 8.4, 0.1, 0.25, 0.16, lamps.tail);
    box(out, back + 0.25, s * 1.5 - 0.1, 1.0, 0.2, 0.2, 1.2, 'steel');
  }
  for (const y of [-0.45, 0, 0.45]) box(out, back + 0.03, y - 0.12, 8.4, 0.1, 0.24, 0.16, lamps.tail);
  box(out, back + 0.12, -2.5, 0.92, 0.26, 5.0, 0.34, 'steel');
  if (fine) for (let y = -2.4, i = 0; y < 2.3; y += 0.6, i++) box(out, back + 0.09, y, 0.98, 0.04, 0.56, 0.22, i % 2 ? 'sign' : 'taillamp');
  // The refrigeration unit on the nose: a white housing with rounded corners, its grille of slats above, its
  // doors below, and its fuel tank under the floor.
  lofted(out, [{ x: 7.55, hw: 2.0, z0: 4.2, z1: 8.4, r: 0.55, rb: 0.3 }, { x: 8.0, hw: 2.0, z0: 4.2, z1: 8.4, r: 0.55, rb: 0.3, soft: true }, { x: 8.2, hw: 1.84, z0: 4.36, z1: 8.24, r: 0.45, rb: 0.24 }], 'white');
  front(out, 8.21, -1.4, 6.3, 2.8, 1.6, 'dark');
  if (fine) {
    // (Slats either side of the condenser's fan, in its bright ring behind a guard of two bars.)
    for (const s of [-1, 1]) for (let z = 6.42; z < 7.85; z += 0.26) front(out, 8.23, s > 0 ? 0.95 : -1.4, z, 0.45, 0.1, 'steel');
    turn.setFromAxisAngle(Z, -Math.PI / 2);
    out.add(lathe('fanring', [0.86, -0.02, 0.86, 0.07, 0.74, 0.07], 14), m4.compose(at.set(FAN_AT[0], FAN_AT[2], FAN_AT[1]), turn, size.set(1, 1, 1)), 'chrome');
    if (!rolling) { const f = new Shapes(); reeferFan(f); f.into(out, new Matrix4().makeTranslation(FAN_AT[0] + 0.03, FAN_AT[2], FAN_AT[1])); }
    front(out, 8.29, -0.76, FAN_AT[2] - 0.035, 1.52, 0.07, 'steel');
    front(out, 8.29, -0.035, FAN_AT[2] - 0.76, 0.07, 1.52, 'steel');
    front(out, 8.21, -0.02, 4.55, 0.04, 1.6, 'dark');
    for (const s of [-1, 1]) front(out, 8.21, s * 1.5 - 0.02, 4.55, 0.04, 1.6, 'dark');
    front(out, 8.21, -1.5, 6.14, 3.0, 0.04, 'dark');
    front(out, 8.215, 1.0, 5.6, 0.3, 0.2, 'sun');
    tank(out, 4.6, 1.5, 1.6, 0.5, 1.6, 'metal');
  }
}

// The reefer's fan, about its hub facing +x (the scene spins it: movers.ts): five broad blades and a hub.
const FAN_AT: [number, number, number] = [8.22, 0, 7.1];
const FAN = once('fan', () => {
  const sk = new Skin(), n: V3 = [1, 0, 0];
  const p = (r: number, a: number, x = 0): V3 => [x, r * Math.cos(a), r * Math.sin(a)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    sk.quad(p(0.14, a - 0.5), p(0.7, a - 0.36), p(0.7, a + 0.3), p(0.14, a + 0.2), n, n, n, n);
  }
  for (let i = 0; i < 8; i++) sk.tri([0.02, 0, 0], p(0.2, (i / 8) * Math.PI * 2, 0.02), p(0.2, ((i + 1) / 8) * Math.PI * 2, 0.02), n, n, n);
  return sk.geometry();
});
function reeferFan(out: Shapes) {
  out.add(FAN, m4.identity(), 'steel');
}

// Your truck as one: the trailer moved back by RIG_MID - HITCH, the tractor forward by RIG_MID (miniature.ts:
// COUPLED).
function coupled(out: Shapes, lamps: Lamps = LIT, back = -9.65, c: Livery = YOURS) {
  const a = new Shapes(), b = new Shapes();
  trailer(a, lamps, back, c);
  tractor(b, lamps, c);
  a.into(out, new Matrix4().makeTranslation(RIG_MID - HITCH, 0, 0));
  b.into(out, new Matrix4().makeTranslation(RIG_MID, 0, 0));
}

// The lamps that come on and go off as the rig drives (movers.ts): each a plate just proud of its lamp, in a
// paint that shines by day too. The tractor's: its brake lamps on the tail, and its turn signals (on the wing,
// the cab's side and the tail), `s` the side (1: toward +y).
function tractorBrake(out: Shapes) {
  for (const s of [-1, 1]) box(out, -2.9, s > 0 ? 1.55 : -2.35, 1.06, 0.05, 0.8, 0.38, 'stoplamp');
}
function tractorSignal(out: Shapes, s: number) {
  box(out, 8.58, s > 0 ? 2.7 : -2.9, 2.28, 0.46, 0.2, 0.44, 'signal');
  box(out, -2.9, s > 0 ? 1.0 : -1.4, 1.06, 0.05, 0.4, 0.38, 'signal');
  box(out, 6.3, s > 0 ? 2.62 : -2.7, 3.9, 0.3, 0.08, 0.2, 'signal');
}
// The trailer's: the brake lamps in its sill and over its doors, its turn signals (in the sill, and the middle
// marker on that side), and its reversing lamps.
function trailerBrake(out: Shapes, back = -9.65) {
  for (const s of [-1, 1]) box(out, back - 0.01, s > 0 ? 1.5 : -2.3, 2.28, 0.05, 0.8, 0.38, 'stoplamp');
  for (const y of [-0.45, 0, 0.45]) box(out, back - 0.01, y - 0.12, 8.39, 0.05, 0.24, 0.18, 'stoplamp');
}
function trailerSignal(out: Shapes, s: number, back = -9.65) {
  const x0 = back + 0.25, len = 7.6 - x0;
  box(out, back - 0.01, s > 0 ? 0.95 : -1.35, 2.28, 0.05, 0.4, 0.38, 'signal');
  box(out, x0 + 0.5 * len - 0.16, s > 0 ? 2.62 : -2.67, 2.4, 0.32, 0.05, 0.2, 'signal');
}

// Your trailer's rear doors, which swing open at the docks (movers.ts: Rig.doors). Each is drawn about its hinge,
// which stands just outside the trailer's rear corner (DOOR_HINGE, from the trailer's turning point), so that the
// door can swing out round it through three quarters of a turn and lie folded back flat against the trailer's
// side; `s` is its side (+1: toward +y). Shut, the two are drawn as part of the trailer's body ('doors'), so that
// they ride on its springs with it; open, the body shows its hold behind them ('hold'), and the load at its tail
// while there is one ('cargo').
export const DOOR_HINGE = { x: -9.65 - 0.02, y: 2.72 };
export function trailerDoor(out: Shapes, s: number, x = 0, y = 0) {
  // (Its panel from 0.2 to 2.69 in from the hinge, toward the trailer's middle; its outer face toward -x.)
  const y0 = y - s * 2.69, y1 = y - s * 0.2;
  box(out, x + 0.06, Math.min(y0, y1), 2.86, 0.1, Math.abs(y1 - y0), 5.5, 'white');
  if (fine) box(out, x + 0.03, Math.min(y0, y1) + 0.12, 3.0, 0.04, Math.abs(y1 - y0) - 0.24, 5.2, 'concrete');
  for (const k of [0.62, 1.7]) {
    const ry = y0 + s * k;
    out.rod([x + 0.02, ry, 2.7], [x + 0.02, ry, 8.5], 0.045, 'chrome', 4);
    if (fine) { box(out, x - 0.02, ry - 0.14, 4.2, 0.06, 0.28, 0.09, 'chrome'); for (const z of [2.72, 8.4]) box(out, x - 0.02, ry - 0.09, z, 0.07, 0.18, 0.14, 'steel'); }
  }
}
function trailerDoorsShut(out: Shapes) {
  for (const s of [-1, 1]) trailerDoor(out, s, DOOR_HINGE.x, s * DOOR_HINGE.y);
}
// The hold behind the doors, seen when they stand open: dark inside, its floor's bright plate at the sill and its
// walls catching a little light at the edges.
function trailerHold(out: Shapes, back = -9.65) {
  box(out, back + 0.05, -2.36, 2.8, 0.05, 4.72, 5.6, 'dark');
  box(out, back + 0.0, -2.36, 2.72, 0.12, 4.72, 0.14, 'steel');
  for (const s of [-1, 1]) box(out, back + 0.03, s > 0 ? 2.1 : -2.36, 2.86, 0.04, 0.26, 5.5, 'concrete');
  box(out, back + 0.03, -2.36, 8.1, 0.04, 4.72, 0.28, 'concrete');
}
// The load at the trailer's tail, seen through its open doors: a pallet of cartons, strapped, and one more behind.
function trailerCargo(out: Shapes, back = -9.65) {
  const x = back + 0.02;
  box(out, x, -1.6, 2.86, 0.03, 3.2, 0.4, 'trunk');
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    const y = -1.55 + i * 1.6, z = 3.3 + j * 1.15;
    box(out, x - 0.02 * ((i + j) % 2), y, z, 0.03, 1.5, 1.08, 'pallet');
    box(out, x - 0.025, y + 0.05, z + 1.06, 0.03, 1.4, 0.04, 'trunk');
  }
  for (const y of [-0.9, 0.9]) box(out, x - 0.05, y - 0.06, 3.2, 0.02, 0.12, 3.5, 'canvas');
}

// — light on the road —
//
// A vehicle's lamps' light lying on the road (movers.ts draws it see-through, by night only): flat shapes one in
// another, all from the lamps' line at `x` (`half` wide there) and reaching `reach` beyond it (behind it, if less
// than 0), `wide` either side at their round far end, each shorter and a little narrower than the last, and each
// so faint that no one of them is seen. Where more of them lie the light is stronger: brightest by the lamps,
// fading out along the beam and to its sides.
export function lightPool(out: Shapes, x: number, half: number, reach: number, wide: number, paint: MaterialName, layers = 34) {
  const g = once(`pool${x},${half},${reach},${wide},${layers}`, () => {
    const sk = new Skin(), up: V3 = [0, 0, 1], d = Math.sign(reach), len = Math.abs(reach), arc = 8;
    for (let k = 0; k < layers; k++) {
      const f = 1 - 0.94 * (k / layers) ** 0.7, w = wide * (0.25 + 0.75 * f), l = Math.max(len * f, w), z = 0.2 + k * 0.002, h = Math.min(w, half * (0.45 + 0.55 * f));
      const ring: V3[] = [[x, -h, z]];
      for (let j = 0; j <= arc; j++) { const a = (j / arc - 0.5) * Math.PI; ring.push([x + d * (l - w + w * Math.cos(a)), w * Math.sin(a), z]); }
      ring.push([x, h, z]);
      for (let j = 1; j + 1 < ring.length; j++) sk.tri(ring[0], ring[j], ring[j + 1], up, up, up);
    }
    return sk.geometry();
  });
  out.add(g, m4.identity(), paint);
}
// (A model's: its headlamps' beam from its nose at `nose`, its lamps `half` apart either side, `reach` long; and
// its tail lamps' glow behind its tail at `tail`.)
const glowOf = (nose: number, tail: number, half: number, reach: number): NonNullable<Rolling['glow']> => ({
  head: (out) => lightPool(out, nose, half, reach, half * 1.7, 'beam'),
  tail: (out) => lightPool(out, tail, half, -half * 3.4, half * 1.5, 'taillamp', 16),
});

// — the traffic —

// Car bodies in the world's paints; a car painted 'glass' (as a window is) is a blue-grey one, so that by
// night it does not light up as windows do.
const paintOf = (m: Mat): MaterialName => (m === 'glass' ? 'steel' : m === 'lamp' || m === 'beam' ? 'white' : m);

// A car: a body lofted from its tail to its nose (a boot, the doors' swell, a bonnet falling to the grille), a
// glasshouse under a roof in the body's paint with its pillars, dark arches round the wheels, bumpers, lamps and
// mirrors. Three shapes of it: a saloon, a hatchback (its roof runs on to the tail) and an estate car, taller.
// Within miniature.ts's car: x ±3, y ±1.5, up to 3.
type CarShape = 'saloon' | 'hatch' | 'estate';
function car(out: Shapes, body: MaterialName, lamps: Lamps = LIT, shape: CarShape = 'saloon', rolling = false) {
  shade(out, -2.1, 2.1, 1.05);
  const tall = shape === 'estate' ? 0.12 : 0, belt = 1.82 + tall;
  lofted(out, [
    { x: -3.0, hw: 1.2, z0: 0.62, z1: belt - 0.42, r: 0.3 }, { x: -2.8, hw: 1.42, z0: 0.46, z1: belt - 0.12, r: 0.34, soft: true },
    { x: -1.6, hw: 1.5, z0: 0.42, z1: belt, r: 0.32, soft: true }, { x: 1.1, hw: 1.5, z0: 0.42, z1: belt, r: 0.32, soft: true },
    { x: 2.5, hw: 1.44, z0: 0.46, z1: belt - 0.28, r: 0.36, soft: true }, { x: 2.9, hw: 1.3, z0: 0.56, z1: belt - 0.5, r: 0.34, soft: true },
    { x: 3.0, hw: 1.1, z0: 0.66, z1: belt - 0.66, r: 0.26 },
  ], body);
  // The glasshouse (all glass, dark), the roof on it, and the pillars between its windows.
  const roof = 2.84 + tall, back = shape === 'saloon' ? -1.5 : -2.35, tail = shape === 'saloon' ? -2.3 : -2.86;
  lofted(out, [
    { x: tail, hw: 1.2, z0: belt - 0.3, z1: belt + 0.05, r: 0.04 }, { x: back, hw: 1.24, z0: belt - 0.3, z1: roof - 0.06, r: 0.3, soft: shape === 'saloon' },
    { x: 0.0, hw: 1.24, z0: belt - 0.3, z1: roof - 0.02, r: 0.3 }, { x: 1.2, hw: 1.22, z0: belt - 0.3, z1: belt + 0.04, r: 0.04 },
  ], 'glasscab');
  lofted(out, [
    { x: back - 0.12, hw: 1.05, z0: roof - 0.12, z1: roof - 0.02, r: 0.05 }, { x: back + 0.2, hw: 1.14, z0: roof - 0.12, z1: roof + 0.06, r: 0.08, soft: true },
    { x: -0.3, hw: 1.14, z0: roof - 0.12, z1: roof + 0.06, r: 0.08, soft: true }, { x: 0.08, hw: 1.05, z0: roof - 0.12, z1: roof, r: 0.05 },
  ], body, 2);
  sides(out, -0.86, belt - 0.05, 0.2, 2.52, roof - belt - 0.02, body);
  if (shape !== 'saloon') sides(out, back + 0.02, belt - 0.05, 0.36, 2.52, roof - belt - 0.02, body);
  // Arches, sills, bumpers, a grille, lamps, a plate, mirrors, handles.
  for (const x of [-1.85, 1.85]) for (const s of [-1, 1]) across(out, capped(fine ? 12 : 8), x, s * 1.47, 0.54, 0.74, 0.1, 'rubber', s);
  sides(out, -1.1, 0.42, 2.2, 3.04, 0.2, 'rubber');
  for (const x of [-3.02, 2.92]) bevelled(out, x, 0, 0.5, 0.12, 2.5, 0.34, 'rubber', 0.05);
  front(out, 3.03, -0.5, 0.86, 1.0, 0.22, 'dark');
  for (const s of [-1, 1]) {
    box(out, 2.88, s > 0 ? 0.6 : -1.18, 1.02, 0.12, 0.58, 0.22, lamps.head);
    box(out, -3.02, s > 0 ? 0.55 : -1.15, 1.08, 0.1, 0.6, 0.24, lamps.tail);
    if (fine) {
      box(out, 2.84, s > 0 ? 1.18 : -1.3, 1.02, 0.12, 0.12, 0.2, lamps.amber);
      bevelled(out, 0.88, s * 1.62, belt - 0.08, 0.26, 0.3, 0.2, body, 0.06);
      sides(out, -0.6, belt - 0.28, 0.3, 3.04, 0.06, 'dark');
    }
  }
  if (fine) box(out, -3.04, -0.3, 0.92, 0.04, 0.6, 0.2, 'sign');
  for (const x of [-1.85, 1.85]) axle(out, CAR_WHEEL, x, CAR_TRACK, rolling);
}
function carBrake(out: Shapes) {
  for (const s of [-1, 1]) box(out, -3.06, s > 0 ? 0.55 : -1.15, 1.06, 0.05, 0.6, 0.28, 'stoplamp');
}
function carSignal(out: Shapes, s: number) {
  box(out, 2.82, s > 0 ? 1.16 : -1.34, 1.0, 0.16, 0.18, 0.24, 'signal');
  box(out, -3.06, s > 0 ? 1.12 : -1.3, 1.06, 0.1, 0.18, 0.28, 'signal');
}

// A van: a tall body with a short bonnet and a sloping windscreen, glass in the front doors, a rubbing strip, a
// sliding door's rail and a band of colour. Within miniature.ts's van: x -3.5 to 3.7, y ±1.6, up to 3.9.
function van(out: Shapes, body: MaterialName, band: MaterialName, lamps: Lamps = LIT, rolling = false) {
  shade(out, -2.5, 2.5, 1.15);
  lofted(out, [
    { x: -3.5, hw: 1.5, z0: 0.6, z1: 3.76, r: 0.3 }, { x: -3.3, hw: 1.6, z0: 0.48, z1: 3.9, r: 0.36, soft: true },
    { x: 1.9, hw: 1.6, z0: 0.48, z1: 3.9, r: 0.36, soft: true }, { x: 2.3, hw: 1.6, z0: 0.48, z1: 3.74, r: 0.36 },
    { x: 3.26, hw: 1.58, z0: 0.48, z1: 2.08, r: 0.32 }, { x: 3.58, hw: 1.5, z0: 0.52, z1: 1.82, r: 0.34, soft: true },
    { x: 3.7, hw: 1.3, z0: 0.62, z1: 1.6, r: 0.28 },
  ], body);
  skinAt(out, 3.26, 2.08, 2.3, 3.74, 0, 2.8, 0.14, 'glasscab');
  sidePlates(out, [1.2, 2.3, 3.0, 2.3, 2.26, 3.5, 1.2, 3.5], 3.22, 'glasscab');
  sides(out, -3.25, 1.0, 6.6, 3.22, 0.2, 'rubber');
  sides(out, -3.25, 2.05, 4.2, 3.22, 0.34, band);
  sides(out, 1.0, 1.25, 0.05, 3.235, 2.3, 'dark');
  if (fine) {
    sides(out, -1.4, 1.25, 0.05, 3.235, 2.3, 'dark');
    sides(out, -1.4, 3.5, 2.4, 3.22, 0.06, 'dark');
    for (const s of [-1, 1]) bevelled(out, 2.86, s * 1.76, 2.4, 0.2, 0.34, 0.5, 'dark', 0.07);
    box(out, -3.53, -0.03, 1.0, 0.05, 0.06, 2.7, 'dark');
    front(out, 3.71, -0.6, 0.95, 1.2, 0.3, 'dark');
  }
  for (const x of [-2.25, 2.2]) for (const s of [-1, 1]) across(out, capped(fine ? 12 : 8), x, s * 1.57, 0.58, 0.8, 0.1, 'rubber', s);
  for (const s of [-1, 1]) {
    box(out, 3.5, s > 0 ? 0.8 : -1.36, 1.3, 0.14, 0.56, 0.3, lamps.head);
    box(out, -3.53, s > 0 ? 1.12 : -1.4, 1.4, 0.08, 0.28, 1.0, lamps.tail);
  }
  for (const x of [-3.5, 3.56]) bevelled(out, x - 0.03, 0, 0.5, 0.14, 2.9, 0.36, 'rubber', 0.05);
  for (const x of [-2.25, 2.2]) axle(out, VAN_WHEEL, x, VAN_TRACK, rolling);
}
function vanBrake(out: Shapes) {
  for (const s of [-1, 1]) box(out, -3.57, s > 0 ? 1.12 : -1.4, 1.38, 0.05, 0.28, 0.6, 'stoplamp');
}
function vanSignal(out: Shapes, s: number) {
  box(out, 3.5, s > 0 ? 1.34 : -1.54, 1.28, 0.16, 0.2, 0.34, 'signal');
  box(out, -3.57, s > 0 ? 1.12 : -1.4, 2.0, 0.05, 0.28, 0.4, 'signal');
}

// A box truck in the fleet's colours, smaller than ours: a cab over the engine and a white box with the mark.
// Within miniature.ts's box truck: x ±5, y ±2, up to 5.5.
function boxTruck(out: Shapes, lamps: Lamps = LIT, rolling = false) {
  shade(out, -3.2, 3.6, 1.45);
  for (const s of [-1, 1]) box(out, -4.9, s * 0.7 - 0.18, 0.7, 9.4, 0.36, 0.45, 'dark');
  box(out, -4.2, -1.0, 0.7, 2.6, 2.0, 0.4, 'dark');
  // The box: its edges rounded, a bottom rail, the fleet's bands and its mark; the rear's roller door in its frame,
  // the lamps and the step.
  lofted(out, [{ x: -4.9, hw: 2.0, z0: 1.15, z1: 5.5, r: 0.14, rb: 0.04 }, { x: 1.86, hw: 2.0, z0: 1.15, z1: 5.5, r: 0.14, rb: 0.04, soft: true }, { x: 2.0, hw: 1.9, z0: 1.15, z1: 5.4, r: 0.14, rb: 0.04 }], 'white');
  sides(out, -4.9, 1.15, 6.8, 4.02, 0.2, 'metal');
  sides(out, -4.55, 1.55, 6.2, 4.04, 0.3, 'wine');
  sides(out, -4.55, 1.93, 6.2, 4.04, 0.1, 'sun');
  mark(out, -1.6, 3.9, 2.9, 4.06, 'wine', 'brand');
  box(out, -5.0, -1.9, 1.2, 0.12, 3.8, 4.2, 'steel');
  box(out, -5.04, -1.7, 1.4, 0.06, 3.4, 3.8, 'roof');
  if (fine) for (let z = 1.8; z < 5.1; z += 0.5) box(out, -5.06, -1.7, z, 0.03, 3.4, 0.05, 'dockdoor');
  box(out, -5.0, -1.8, 0.62, 0.3, 3.6, 0.2, 'steel');
  for (const s of [-1, 1]) box(out, -5.02, s > 0 ? 1.3 : -1.85, 0.86, 0.1, 0.55, 0.28, lamps.tail);
  // The cab: its skin from the back wall over the roof and down the windscreen to the bumper; its glass, the
  // grille, the bumper, the lamps, the mirrors and a wind deflector on the roof.
  lofted(out, [
    { x: 2.12, hw: 1.86, z0: 1.0, z1: 4.3, r: 0.3, rb: 0.1 }, { x: 2.3, hw: 1.95, z0: 1.0, z1: 4.46, r: 0.34, rb: 0.1, soft: true },
    { x: 4.1, hw: 1.95, z0: 1.0, z1: 4.46, r: 0.34, rb: 0.1, soft: true }, { x: 4.6, hw: 1.95, z0: 1.0, z1: 4.2, r: 0.34, rb: 0.1 },
    { x: 4.96, hw: 1.95, z0: 1.0, z1: 2.74, r: 0.3, rb: 0.1 }, { x: 5.0, hw: 1.9, z0: 1.04, z1: 2.6, r: 0.26, rb: 0.1 },
  ], 'wine');
  skinAt(out, 4.96, 2.74, 4.6, 4.2, 0, 3.4, 0.1, 'glasscab');
  sidePlates(out, [3.3, 2.9, 4.86, 2.9, 4.6, 3.98, 3.3, 3.98], 3.94, 'glasscab');
  sides(out, 2.3, 1.95, 2.6, 3.92, 0.28, 'sun');
  front(out, 5.01, -0.95, 1.5, 1.9, 0.8, 'dark');
  if (fine) {
    for (const z of [1.66, 1.86, 2.06]) front(out, 5.02, -0.95, z, 1.9, 0.06, 'metal');
    for (const s of [-1, 1]) { bevelled(out, 4.7, s * 2.12, 3.0, 0.2, 0.3, 0.9, 'dark', 0.07); sides(out, 3.2, 1.3, 0.05, 3.935, 2.9, 'dark'); }
    put(out, UNIT, 3.0, 0, 4.9, 'wine', 1.7, 3.3, 0.1, -0.5);
  }
  bevelled(out, 4.72, 0, 0.6, 0.34, 3.9, 0.6, 'metal', 0.12);
  for (const s of [-1, 1]) {
    box(out, 4.94, s > 0 ? 1.1 : -1.66, 1.32, 0.1, 0.56, 0.34, lamps.head);
    for (const x of [-2.9, 3.55]) arched(out, x, s * 1.62, 0.76, 0.92, 1.02, 15, 165, 0.8, 'dark', 5);
  }
  // Wheels: one each side at the front, twins at the back.
  axle(out, BOX_FRONT, 3.55, BOX_TRACK - 0.02, rolling);
  axle(out, BOX_REAR, -2.9, BOX_TRACK - 0.02, rolling);
}
function boxBrake(out: Shapes) {
  for (const s of [-1, 1]) box(out, -5.06, s > 0 ? 1.3 : -1.85, 0.84, 0.05, 0.55, 0.32, 'stoplamp');
}
function boxSignal(out: Shapes, s: number) {
  box(out, 4.92, s > 0 ? 1.66 : -1.86, 1.3, 0.16, 0.2, 0.38, 'signal');
  box(out, -5.06, s > 0 ? 1.62 : -1.85, 0.84, 0.05, 0.23, 0.32, 'signal');
}


// — the yard —

// A forklift with its driver: a mint body, a dark counterweight, the overhead guard, the mast and the forks.
// Within miniature.ts's FORKLIFT: x -1.6 to 3, y ±1, up to 4.1.
function forklift(out: Shapes) {
  bevelled(out, -1.3, 0, 0.35, 2.25, 1.7, 1.25, 'sun', 0.16);
  bevelled(out, -1.6, 0, 0.3, 0.6, 1.9, 1.55, 'dark', 0.18);
  pair(out, 0.5, 0.42, 0.55, 1.0, true);
  pair(out, -1.0, 0.36, 0.55, 0.95, true);
  // The seat, and the driver in a hi-vis vest and a white hard hat.
  box(out, -1.0, -0.4, 1.6, 0.55, 0.8, 0.3, 'dark');
  box(out, -1.15, -0.4, 1.6, 0.18, 0.8, 1.0, 'dark');
  bevelled(out, -0.85, 0, 1.9, 0.5, 0.66, 0.9, 'hivis', 0.1);
  out.blob(-0.6, 0, 3.05, 0.24, 0.24, 0.26, 'skin', 0);
  out.cylinder(-0.6, 0, 3.2, 0.29, 0.2, 'white', 0.2, 8);
  box(out, 0.1, -0.12, 1.7, 0.1, 0.24, 0.7, 'dark');
  // The overhead guard on its four posts, with a lamp.
  for (const x of [-1.1, 0.7]) for (const s of [-1, 1]) box(out, x, s * 0.75 - 0.05, 1.55, 0.1, 0.1, 2.0, 'dark');
  box(out, -1.2, -0.85, 3.5, 2.05, 1.7, 0.1, 'dark');
  box(out, 0.75, -0.1, 3.6, 0.2, 0.2, 0.15, 'pallet');
  // The mast, the carriage and the forks.
  for (const s of [-1, 1]) box(out, 1.0, s > 0 ? 0.5 : -0.75, 0.3, 0.25, 0.25, 3.8, 'steel');
  box(out, 1.0, -0.75, 3.8, 0.25, 1.5, 0.2, 'steel');
  box(out, 1.25, -0.8, 0.35, 0.1, 1.6, 1.35, 'dark');
  for (const s of [-1, 1]) box(out, 1.35, s > 0 ? 0.32 : -0.6, 0.33, 1.65, 0.28, 0.13, 'steel');
}

// A wooden pallet: three runners under a deck of boards.
export function pallet(out: Shapes, x: number, y: number, z: number, w: number, d: number) {
  for (const k of [0, 0.5, 1]) box(out, x + 0.05, y + k * (d - 0.35), z, w - 0.1, 0.35, 0.22, 'deck');
  for (let i = 0; i < 5; i++) box(out, x + (i * (w - 0.4)) / 4, y, z + 0.22, 0.4, d, 0.13, 'deck');
}
// Cartons on a pallet, `cols` by `cols` and `layers` high, each with a strip of tape across its top.
export function cartons(out: Shapes, x: number, y: number, z: number, w: number, cols: number, layers: number, h: number) {
  const c = w / cols;
  for (let k = 0; k < layers; k++) {
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < cols; j++) {
        const cx = x + i * c, cy = y + j * c, cz = z + k * h;
        bevelled(out, cx + 0.03, cy + c / 2, cz, c - 0.06, c - 0.06, h - 0.03, (i + j + k) % 3 === 0 ? 'sand' : 'pallet', 0.05);
        if (k === layers - 1) box(out, cx + c / 2 - 0.1, cy + 0.08, cz + h - 0.04, 0.2, c - 0.16, 0.03, 'sand');
      }
    }
  }
}
// The load on a forklift's forks (miniature.ts: LOAD_ON_FORKS, x 1.4 to 3.4, y ±1, from 0.5 up to 2.3).
function forkload(out: Shapes) {
  pallet(out, 1.4, -1, 0.5, 2, 2);
  cartons(out, 1.4, -1, 0.85, 2, 2, 2, 0.72);
}
// Freight on a pallet, standing on the ground (miniature.ts: STACK, ±1.7, up to 4).
function stack(out: Shapes) {
  pallet(out, -1.7, -1.7, 0, 3.4, 3.4);
  cartons(out, -1.6, -1.6, 0.35, 3.2, 2, 3, 1.2);
  // A strap over the top and down two sides.
  // (Plates over the cartons, none of it inside them.)
  box(out, -0.1, -1.63, 3.92, 0.2, 3.26, 0.08, 'white');
  for (const s of [-1, 1]) box(out, -0.1, s > 0 ? 1.55 : -1.63, 0.35, 0.2, 0.08, 3.6, 'white');
}

// A person in a hi-vis vest and a white hard hat (miniature.ts: PERSON, ±0.45, up to 3.4).
function person(out: Shapes) {
  for (const s of [-1, 1]) box(out, -0.14, s > 0 ? 0.03 : -0.29, 0, 0.28, 0.26, 1.5, 'dark');
  bevelled(out, -0.22, 0, 1.42, 0.44, 0.66, 1.18, 'hivis', 0.1);
  box(out, -0.23, -0.34, 1.75, 0.46, 0.68, 0.1, 'white');
  for (const s of [-1, 1]) bevelled(out, -0.1, s * 0.4, 1.55, 0.2, 0.14, 0.95, 'hivis', 0.05);
  out.blob(0, 0, 2.86, 0.24, 0.24, 0.27, 'skin', 0);
  out.cylinder(0, 0, 3.02, 0.28, 0.22, 'white', 0.18, 8);
  out.cylinder(0, 0, 3.02, 0.34, 0.05, 'white', 0.34, 8);
}

// — the water and the line —

// The little ferry: a dark hull with a pointed bow under a white one, a teal saloon with a band of windows
// (lit by night), a white wheelhouse, its funnel and mast. Within miniature.ts's FERRY: x ±6, y ±2.2.
function ferry(out: Shapes) {
  out.add(plan([-5.8, -2.0, 3.6, -2.0, 5.8, 0, 3.6, 2.0, -5.8, 2.0], 0.85, 0.12), m4.identity(), 'hull');
  out.add(plan([-6.0, -2.2, 3.8, -2.2, 6.0, 0, 3.8, 2.2, -6.0, 2.2], 0.9, 0.14), m4.makeTranslation(0, 0.8, 0), { top: 'deck', side: 'white' });
  // The saloon, with a band of windows round it and a roof that overhangs.
  bevelled(out, -3.6, 0, 1.7, 5.8, 3.3, 1.9, 'wine', 0.16);
  sides(out, -3.35, 2.3, 5.3, 3.36, 0.7, 'window');
  box(out, 2.15, -1.3, 2.3, 0.1, 2.6, 0.7, 'window');
  bevelled(out, -3.85, 0, 3.6, 6.3, 3.7, 0.2, 'white', 0.06);
  // The wheelhouse on top, the funnel and the mast.
  bevelled(out, -1.2, 0, 3.8, 2.2, 2.0, 1.1, 'white', 0.12);
  box(out, 0.95, -0.85, 4.15, 0.08, 1.7, 0.5, 'window');
  sides(out, -1.0, 4.15, 1.9, 2.06, 0.45, 'window');
  out.cylinder(-4.9, 0, 1.7, 0.5, 2.7, 'wine', 0.42, 8);
  out.cylinder(-4.9, 0, 4.4, 0.43, 0.35, 'dark', 0.43, 8);
  out.cylinder(0, 0, 4.9, 0.07, 1.6, 'dark', 0.05, 4);
  // Rails round the bow, and a lifebuoy on each side.
  for (const s of [-1, 1]) {
    out.rod([3.4, s * 2.0, 2.3], [5.6, 0, 2.3], 0.06, 'white', 4);
    for (const x of [3.9, 4.75]) box(out, x, s * (x < 4 ? 1.75 : 1.0) - 0.04, 1.7, 0.08, 0.08, 0.6, 'white');
    box(out, -2.6, s > 0 ? 1.66 : -1.76, 1.95, 0.5, 0.1, 0.25, 'brand');
  }
}

// A shipping container on a wagon, from its corner, as long as `l`: a frame round a side of corrugated steel,
// and lock bars on its doors. (The train only ever runs toward +x, and the world is always seen from the same
// side, so only its +y side and its +x end are ever seen: only those are drawn in detail.)
function container(out: Shapes, x: number, y: number, z: number, l: number, w: number, h: number, paint: MaterialName) {
  box(out, x, y, z, l, w, h, paint);
  turn.identity();
  out.add(ribs(Math.max(4, Math.round(l / 1.5))), m4.compose(at.set(x + l / 2, z + h / 2, y + w), turn, size.set(l - 0.5, h - 0.45, 0.08)), paint);
  box(out, x + l, y + w / 2 - 0.03, z + 0.2, 0.03, 0.06, h - 0.4, 'dark');
  for (const k of [0.13, 0.36, 0.64, 0.87]) box(out, x + l - 0.01, y + k * w - 0.05, z + 0.25, 0.06, 0.1, h - 0.5, 'steel');
}

// The goods train (miniature.ts: TRAIN): a locomotive in the fleet's teal with a cab at each end, and six flat
// wagons carrying containers, its front at 0, facing +x.
const LOADS: MaterialName[][] = [
  ['container4'], ['container3', 'container2'], ['container1'], ['container2', 'container3'], ['container3'], ['container1', 'container4'],
];
function bogie(out: Shapes, x: number, axles: number, gap: number) {
  for (const s of [-1, 1]) box(out, x - gap / 2 - 0.7, s > 0 ? 1.5 : -1.9, 0.3, gap + 1.4, 0.4, 0.7, 'dark');
  for (let i = 0; i < axles; i++) across(out, AXLE, x - gap / 2 + (i * gap) / Math.max(1, axles - 1), 0, 0.5, 0.48, 3.8, 'steel');
}
function train(out: Shapes) {
  // The locomotive.
  box(out, -15.6, -2.0, 1.0, 15.2, 4.0, 0.75, 'dark');
  for (const x of [-12.4, -3.6]) bogie(out, x, 2, 2.6);
  out.add(prism([-15.92, 1.7, -0.08, 1.7, -0.08, 4.4, -0.95, 6.6, -1.75, 7.0, -14.25, 7.0, -15.05, 6.6, -15.92, 4.4], 4.6, 0.3), m4.identity(), 'wine');
  skin(out, -0.08, 4.4, -0.95, 6.6, 3.8, 0.16, 'glasscab');
  skin(out, -15.05, 6.6, -15.92, 4.4, 3.8, 0.16, 'glasscab');
  sidePlates(out, [-2.5, 4.95, -0.33, 4.95, -0.82, 6.2, -2.5, 6.2], 4.66, 'glasscab');
  sidePlates(out, [-15.67, 4.95, -13.5, 4.95, -13.5, 6.2, -15.18, 6.2], 4.66, 'glasscab');
  sides(out, -15.3, 2.5, 14.9, 4.66, 0.5, 'sun');
  sides(out, -15.3, 3.1, 14.9, 4.66, 0.14, 'brand');
  // Grilles along the engine room.
  sides(out, -10.8, 4.45, 6.6, 4.64, 1.4, 'steel');
  for (let x = -10.5; x < -4.4; x += 0.55) sides(out, x, 4.6, 0.25, 4.7, 1.1, 'dark');
  for (const s of [-1, 1]) {
    box(out, -0.1, s > 0 ? 1.15 : -1.65, 2.9, 0.1, 0.5, 0.4, 'headlamp');
    box(out, -0.1, -0.25, 6.0, 0.1, 0.5, 0.3, 'headlamp');
  }
  // On the roof: the equipment, and a pantograph reaching for the wire.
  bevelled(out, -11.0, 0, 7.0, 6.5, 2.0, 0.4, 'steel', 0.1);
  for (const x of [-13.0, -3.2]) box(out, x - 0.6, -0.8, 7.0, 1.2, 1.6, 0.3, 'dark');
  out.rod([-3.2, 0, 7.3], [-4.4, 0, 8.4], 0.07, 'dark', 4);
  out.rod([-4.4, 0, 8.4], [-3.0, 0, 9.4], 0.07, 'dark', 4);
  box(out, -3.4, -1.0, 9.4, 0.4, 2.0, 0.1, 'dark');
  // The wagons, each a flat wagon on two bogies with its containers.
  LOADS.forEach((load, i) => {
    const x = -16 - (i + 1) * 15;
    box(out, x + 0.6, -1.9, 1.0, 13.8, 3.8, 0.55, 'dark');
    box(out, x + 0.5, -2.05, 1.5, 14.0, 4.1, 0.15, 'steel');
    box(out, x + 0.05, -0.3, 1.0, 0.55, 0.6, 0.4, 'dark');
    box(out, x + 14.4, -0.3, 1.0, 0.6, 0.6, 0.4, 'dark');
    for (const bx of [x + 2.7, x + 12.3]) bogie(out, bx, 2, 1.8);
    // (One forty-foot container, or two of twenty feet.)
    const l = (13.1 - (load.length - 1) * 0.1) / load.length;
    load.forEach((paint, k) => container(out, x + 1.0 + k * (l + 0.1), -2.3, 1.65, l, 4.6, 4.7, paint));
  });
  for (const s of [-1, 1]) box(out, -16 - LOADS.length * 15, s > 0 ? 1.2 : -1.6, 1.6, 0.1, 0.4, 0.4, 'taillamp');
}

// — the wind —

// A wind turbine's rotor, about its hub at the origin: a nose cone facing +x, and three slender blades in the
// y-z plane, broad near the root and tapering to the tip (spun about x).
const ROOT = once('root', () => new CylinderGeometry(1, 0.55, 1, 5).translate(0, 0.5, 0));
const BLADE = once('blade', () => new CylinderGeometry(0.12, 1, 1, 5).translate(0, 0.5, 0));
const NOSE = once('nose', () => new CylinderGeometry(0.08, 1, 1, 10));
function rotor(out: Shapes) {
  turn.setFromAxisAngle(Z, -Math.PI / 2);
  out.add(NOSE, m4.compose(at.set(3.6, 0, 0), turn, size.set(1.15, 1.9, 1.15)), 'blade');
  along(out, DRUM, 2.6, 0, 0, 1.0, 0.3, 'blade');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    turn.setFromAxisAngle(X, a);
    // (Turned about x by a, the blade's length runs up (z) and across (y) as cos a and sin a; its thin side
    // faces the wind.)
    out.add(ROOT, m4.compose(at.set(2.9, 0.9 * c, 0.9 * s), turn, size.set(0.32, 3.4, 1.05)), 'blade');
    out.add(BLADE, m4.compose(at.set(2.9, 4.3 * c, 4.3 * s), turn, size.set(0.3, 21.5, 1.05)), 'blade');
  }
}

export const VEHICLES: Record<string, (out: Shapes) => void> = {
  tractor: (out) => tractor(out),
  trailer: (out) => trailer(out),
  coupled: (out) => coupled(out),
  traffic0: (out) => car(out, 'white'),
  traffic1: (out) => van(out, 'sun', 'white'),
  traffic2: (out) => car(out, 'wine', LIT, 'hatch'),
  traffic3: (out) => boxTruck(out),
  traffic4: (out) => car(out, 'sun', LIT, 'estate'),
  traffic5: (out) => van(out, 'white', 'wine'),
  forklift, forkload, stack, person, ferry, rotor,
  // (The train runs on the rails' heads: rail.ts.)
  train: (out) => { const s = new Shapes(); train(s); s.into(out, new Matrix4().makeTranslation(0, RAIL_TOP - 0.02, 0)); },
};

// — what rolls —
//
// The same vehicles for the scene to drive (movers.ts): each one's body without its wheels, its axles (where
// along it, how far out its wheels' outer faces are, which kind of wheel, whether they steer) for the scene to
// roll, and the lamps that come and go: its brake lamps, and its turn signals on the side toward +y (`right`,
// the side it turns toward as its yaw grows) and the other (`left`).
export interface Axle { x: number; track: number; kind: WheelKind; steers?: boolean }
export interface Rolling {
  body: (out: Shapes) => void;
  axles: Axle[];
  // (Something on it that spins by itself: where its hub is, and its shape about that, facing +x.)
  fan?: { at: [number, number, number]; draw: (out: Shapes) => void };
  // (Its lamps' light on the road by night: its headlamps' beam, if it has any, and its tail lamps' glow as it brakes.)
  glow?: { head?: (out: Shapes) => void; tail: (out: Shapes) => void };
  lamps: { brake: (out: Shapes) => void; left: (out: Shapes) => void; right: (out: Shapes) => void; doors?: (out: Shapes) => void; hold?: (out: Shapes) => void; cargo?: (out: Shapes) => void };
}
const lampsOf = (brake: (out: Shapes) => void, signal: (out: Shapes, s: number) => void): Rolling['lamps'] =>
  ({ brake, left: (out) => signal(out, -1), right: (out) => signal(out, 1) });
const carAxles: Axle[] = [{ x: -1.85, track: CAR_TRACK, kind: CAR_WHEEL }, { x: 1.85, track: CAR_TRACK, kind: CAR_WHEEL }];
const vanAxles: Axle[] = [{ x: -2.25, track: VAN_TRACK, kind: VAN_WHEEL }, { x: 2.2, track: VAN_TRACK, kind: VAN_WHEEL }];
export const ROLLING: Record<string, Rolling> = {
  tractor: {
    body: (out) => tractor(out, LIT, YOURS, true),
    axles: [
      { x: 7.15, track: RIG_TRACK - 0.02, kind: STEER_WHEEL, steers: true },
      { x: 0.75, track: RIG_TRACK - 0.02, kind: TWIN_WHEEL }, { x: -1.45, track: RIG_TRACK - 0.02, kind: TWIN_WHEEL },
    ],
    lamps: lampsOf(tractorBrake, tractorSignal),
    glow: glowOf(9.5, -2.95, 2.3, 27),
  },
  trailer: {
    body: (out) => trailer(out, LIT, -9.65, YOURS, true),
    axles: [{ x: -9.65 + 4.6, track: RIG_TRACK - 0.02, kind: TWIN_WHEEL }, { x: -9.65 + 2.4, track: RIG_TRACK - 0.02, kind: TWIN_WHEEL }],
    lamps: { ...lampsOf((out) => trailerBrake(out), (out, s) => trailerSignal(out, s)), doors: trailerDoorsShut, hold: (out) => trailerHold(out), cargo: (out) => trailerCargo(out) },
    fan: { at: [FAN_AT[0] + 0.03, FAN_AT[1], FAN_AT[2]], draw: reeferFan },
    glow: { tail: glowOf(0, -9.7, 2.3, 0).tail },
  },
  traffic0: { body: (out) => car(out, 'white', LIT, 'saloon', true), axles: carAxles, lamps: lampsOf(carBrake, carSignal), glow: glowOf(3.05, -3.1, 1.25, 14) },
  traffic1: { body: (out) => van(out, 'sun', 'white', LIT, true), axles: vanAxles, lamps: lampsOf(vanBrake, vanSignal), glow: glowOf(3.75, -3.6, 1.35, 15) },
  traffic2: { body: (out) => car(out, 'wine', LIT, 'hatch', true), axles: carAxles, lamps: lampsOf(carBrake, carSignal), glow: glowOf(3.05, -3.1, 1.25, 14) },
  traffic3: {
    body: (out) => boxTruck(out, LIT, true),
    axles: [{ x: -2.9, track: BOX_TRACK - 0.02, kind: BOX_REAR }, { x: 3.55, track: BOX_TRACK - 0.02, kind: BOX_FRONT }],
    lamps: lampsOf(boxBrake, boxSignal),
    glow: glowOf(5.05, -5.1, 1.75, 18),
  },
  traffic4: { body: (out) => car(out, 'sun', LIT, 'estate', true), axles: carAxles, lamps: lampsOf(carBrake, carSignal), glow: glowOf(3.05, -3.1, 1.25, 14) },
  traffic5: { body: (out) => van(out, 'white', 'wine', LIT, true), axles: vanAxles, lamps: lampsOf(vanBrake, vanSignal), glow: glowOf(3.75, -3.6, 1.35, 15) },
};

// The traffic drawn plainly (a phone's: movers.ts): as the parked models are, lighter, their wheels on them, their
// lamps lit.
const plainly = (draw: (out: Shapes) => void) => (out: Shapes) => { fine = false; try { draw(out); } finally { fine = true; } };
export const PLAIN_TRAFFIC: Record<string, (out: Shapes) => void> = {
  traffic0: plainly((out) => car(out, 'white')),
  traffic1: plainly((out) => van(out, 'sun', 'white')),
  traffic2: plainly((out) => car(out, 'wine', LIT, 'hatch')),
  traffic3: plainly((out) => boxTruck(out)),
  traffic4: plainly((out) => car(out, 'sun', LIT, 'estate')),
  traffic5: plainly((out) => van(out, 'white', 'wine')),
};

// — parked, standing in the world —

// Each parked model is made once and then copied where each one stands (turned to its heading), its lamps off.
const parkedModels = new Map<string, Shapes>();
function parkedModel(key: string, draw: (out: Shapes) => void): Shapes {
  let s = parkedModels.get(key);
  if (!s) { s = new Shapes(); fine = false; parked = true; try { draw(s); } finally { fine = true; parked = false; } parkedModels.set(key, s); }
  return s;
}
const YAW: Record<Heading, number> = { x: 0, y: Math.PI / 2, '-x': Math.PI, '-y': -Math.PI / 2 };
// (Where a model's foot is: what it stands on lifts it.)
const standing = (tag: { x: number; y: number; heading?: Heading }, boxes: Box[], foot: number) => {
  const z = Math.min(...boxes.map((b) => b.z)) - foot;
  return new Matrix4().makeRotationY(-YAW[tag.heading ?? 'x']).setPosition(tag.x, Math.max(0, z), tag.y);
};
// The body's paint, as the world's model has it (the body is its largest box).
const bodyOf = (boxes: Box[]) => paintOf([...boxes].sort((a, b) => b.w * b.d * b.h - a.w * a.d * a.h)[0].mat);

// A parked rig stands in the room of miniature.ts's RIG (x -13 to 9.5), so its trailer is a shorter one.
export const rig: Drawer = (tag, boxes, out) =>
  parkedModel('rig', (s) => {
    const t = new Shapes();
    coupled(t, OFF, -6.1, FLEET);
    t.into(s, new Matrix4().makeTranslation(-RIG_MID + 0.1, 0, 0));
  }).into(out, standing(tag, boxes, 0));
// (A car park's cars are not all one shape: which, by where each stands.)
const SHAPES: CarShape[] = ['saloon', 'hatch', 'estate'];
export const parkedCar: Drawer = (tag, boxes, out) => {
  const body = bodyOf(boxes), shape = SHAPES[Math.abs(Math.round(tag.x * 7 + tag.y * 13)) % 3];
  parkedModel(`car:${body}:${shape}`, (s) => car(s, body, OFF, shape)).into(out, standing(tag, boxes, 0.1));
};
export const parkedVan: Drawer = (tag, boxes, out) => {
  const body = bodyOf(boxes);
  parkedModel(`van:${body}`, (s) => van(s, body, body === 'white' ? 'wine' : 'white', OFF)).into(out, standing(tag, boxes, 0.1));
};
export const parkedBoxTruck: Drawer = (tag, boxes, out) =>
  parkedModel('boxtruck', (s) => boxTruck(s, OFF)).into(out, standing(tag, boxes, 0.4));
