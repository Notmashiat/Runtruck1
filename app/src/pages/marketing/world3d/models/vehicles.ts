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
const tyreOf = (small: boolean) => (fine ? capped(small ? 12 : 14) : capped(small ? 8 : 10));
const hubOf = () => (fine ? capped(8) : capped(6));

// A side view (corners (x, z) going round, anticlockwise as seen from +y), made solid `depth` deep across y
// about y = 0, its edges bevelled by `r`. The bevel is cut into the shape, so it keeps the size it is given: a
// cab, a bonnet, a car's body, a locomotive.
function prism(pts: number[], depth: number, r: number): BufferGeometry {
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

const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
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

// A band, a seam or a lamp along both sides of a body: a plate on each side, 0.1 thick, its outer face `wide`/2 out
// (a little proud of the body's side), from its corner (x, z), `w` long and `h` tall. Never one solid through the
// body: faces buried inside a closed body, metres behind its walls, show through at their edges as stray pixels
// that twinkle as the camera moves (on every graphics card a little, on some a lot).
function sides(out: Shapes, x: number, z: number, w: number, wide: number, h: number, paint: Paint) {
  for (const s of [-1, 1]) box(out, x, s > 0 ? wide / 2 - 0.1 : -wide / 2, z, w, 0.1, h, paint);
}
// (The same for a shape of a side view, `pts` going round in (x, z).)
function sidePlates(out: Shapes, pts: number[], wide: number, paint: Paint) {
  for (const s of [-1, 1]) put(out, prism(pts, 0.1, 0), 0, s * (wide / 2 - 0.05), 0, paint);
}

// The brand's mark (components/Logo.tsx): two chevrons, the large one pointing back and the small one forward,
// laid on both sides of a body `wide` across, `h` tall, its middle at (x, z): each stroke a plate on each side
// (see sides), nothing of it inside the body.
const MARK_LARGE = [75.5, 10.5, 10.5, 75.5, 75.5, 140.5];
const MARK_SMALL = [83.5, 41.5, 117.5, 75.5, 83.5, 109.5];
function mark(out: Shapes, x: number, z: number, h: number, wide: number, large: MaterialName, small: MaterialName) {
  const s = h / 151, stroke = 21 * s;
  for (const [pts, paint] of [[MARK_LARGE, large], [MARK_SMALL, small]] as const) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = x + (pts[i] - 64) * s, az = z + (75.5 - pts[i + 1]) * s;
      const bx = x + (pts[i + 2] - 64) * s, bz = z + (75.5 - pts[i + 3]) * s;
      const l = Math.hypot(bx - ax, bz - az) + stroke;
      for (const sd of [-1, 1]) put(out, UNIT, (ax + bx) / 2, sd * (wide / 2 - 0.05), (az + bz) / 2, paint, l, 0.1, stroke, Math.atan2(bz - az, bx - ax));
    }
  }
}

// The mark on anything else (a warehouse's fascia, a container's side): drawn about the origin, its plate `thick`
// across y, then moved into place by `m` (the 3D drawing's coordinates).
export function brandMark(out: Shapes, m: Matrix4, h: number, large: MaterialName, small: MaterialName, thick = 0.1) {
  const s = new Shapes();
  mark(s, 0, 0, h, thick, large, small);
  s.into(out, m);
}

// The shade right under a vehicle, where the sky's light cannot reach: a film on the ground between its wheels
// (from x0 to x1, `half` either side of its middle line), darker toward the middle, so that it stands on the
// ground.
const shade = (out: Shapes, x0: number, x1: number, half: number) => {
  box(out, x0, -half, 0.01, x1 - x0, 2 * half, 0.02, 'tarmac2');
  box(out, x0 + 0.3, 0.45 - half, 0.02, x1 - x0 - 0.6, 2 * half - 0.9, 0.02, 'door');
};

// Whether a model's lamps are lit (on the road) or not (parked).
interface Lamps { head: MaterialName; tail: MaterialName }
const LIT: Lamps = { head: 'headlamp', tail: 'taillamp' };
const OFF: Lamps = { head: 'metal', tail: 'brand' };

// A rig's colours: its body, the band and plinth along it, the thin line, and the mark's two chevrons. Your truck
// wears the page's action colour (coral), as it always has, so the eye follows it; the rigs parked about the
// world are teal.
interface Livery { body: MaterialName; band: MaterialName; line: MaterialName; large: MaterialName; small: MaterialName }
const YOURS: Livery = { body: 'brand', band: 'white', line: 'wine', large: 'sign', small: 'wine' };
const FLEET: Livery = { body: 'wine', band: 'sun', line: 'brand', large: 'sign', small: 'brand' };

// — your truck —

// The tractor (the logo's small chevron): a long-nosed cab with a sleeper, about its turning point (the fifth
// wheel), facing +x. It stands within miniature.ts's TRACTOR: x -2.8 to 9.4, y ±2.9, up to 8.8.
function tractor(out: Shapes, lamps: Lamps = LIT, c: Livery = YOURS) {
  shade(out, -2.0, 7.4, 2.0);
  // The chassis: rails, the fifth wheel, the tail with its lamps.
  box(out, -2.6, -1.3, 0.95, 11.4, 2.6, 0.6, 'dark');
  out.cylinder(-0.7, 0, 1.5, 1.25, 0.28, 'steel', 1.25, 6);
  box(out, -2.65, -2.3, 0.85, 0.3, 4.6, 0.55, 'dark');
  for (const s of [-1, 1]) box(out, -2.8, s > 0 ? 1.5 : -2.2, 0.95, 0.15, 0.7, 0.35, lamps.tail);
  // Wheels: the steer axle, and the two drive axles with their double tyres under a mudguard each side.
  pair(out, 7.15, 0.95, 2.25, 2.88);
  for (const x of [-1.45, 0.75]) pair(out, x, 0.95, 1.95, 2.88);
  for (const s of [-1, 1]) box(out, -2.7, s * 2.35 - 0.55, 2.0, 4.65, 1.1, 0.22, 'dark');
  // Fairings along the chassis between the axles, hiding the tanks, with the steps let into them.
  for (const s of [-1, 1]) {
    box(out, 1.95, s * 2.55 - 0.08, 0.85, 3.85, 0.16, 1.45, c.body);
    box(out, 4.55, s > 0 ? 2.62 : -2.65, 1.0, 1.0, 0.03, 0.5, 'dark');
    if (fine) box(out, 4.55, s > 0 ? 2.62 : -2.67, 1.48, 1.0, 0.05, 0.07, 'metal');
  }
  // The cab and sleeper, the roof's fairing (up to the trailer's roof), the bonnet, and the front wings cut
  // round the wheels, dark inside.
  out.add(prism([1.2, 2.35, 6.5, 2.35, 6.5, 4.7, 6.0, 7.2, 5.45, 7.6, 1.2, 7.6], 5.2, 0.32), m4.identity(), c.body);
  out.add(prism([1.3, 7.4, 4.95, 7.4, 3.2, 8.5, 1.3, 8.5], 4.8, 0.22), m4.identity(), c.body);
  out.add(prism([6.3, 2.15, 9.05, 2.15, 9.05, 3.95, 8.65, 4.4, 6.3, 4.75], 4.4, 0.26), m4.identity(), c.body);
  const arch: number[] = [];
  for (const deg of [160, 130, 100, 80, 50, 20]) arch.push(7.15 + 1.22 * Math.cos((deg * Math.PI) / 180), 0.95 + 1.22 * Math.sin((deg * Math.PI) / 180));
  out.add(prism([5.85, 1.3, ...arch, 8.6, 1.3, 8.92, 1.7, 8.92, 2.55, 8.4, 3.05, 6.3, 3.05, 5.85, 2.55], 5.5, 0), m4.identity(), c.body);
  if (fine) for (const s of [-1, 1]) across(out, DRUM, 7.15, s * 1.75, 0.95, 1.18, 0.9, 'rubber');
  // Glass: the windscreen in its rubber surround, and the doors' windows reaching forward to it.
  if (fine) skin(out, 6.5, 4.7, 6.0, 7.2, 4.62, 0.06, 'rubber', 0.06);
  skin(out, 6.5, 4.7, 6.0, 7.2, 4.4, 0.16, 'glasscab');
  sidePlates(out, [3.75, 4.85, 6.3, 4.85, 5.9, 6.95, 3.75, 6.95], 5.28, 'glasscab');
  sidePlates(out, [3.6, 4.75, 3.75, 4.75, 3.75, 7.05, 3.6, 7.05], 5.3, c.body);
  // The livery: a band under the windows, and a line above it.
  sides(out, 1.55, 2.75, 4.65, 5.26, 0.38, c.band);
  sides(out, 1.55, 3.22, 4.65, 5.26, 0.12, c.line);
  // The grille: a chrome surround, upright chrome bars, the bumper and the headlamps. (Each layer stands a
  // little proud of the one behind it, never level with it: surround 9.08, grille 9.12, bars and strip 9.16-9.17.)
  box(out, 9.0, -1.5, 2.3, 0.08, 3.0, 1.75, 'metal');
  front(out, 9.12, -1.25, 2.5, 2.5, 1.35, 'dark');
  if (fine) for (let k = 0; k < 6; k++) front(out, 9.16, -1.1 + k * 0.42, 2.5, 0.1, 1.35, 'metal');
  front(out, 9.17, -1.25, 3.1, 2.5, 0.12, 'metal');
  bevelled(out, 8.95, 0, 1.15, 0.45, 5.0, 0.95, 'metal', 0.14);
  for (const s of [-1, 1]) box(out, 9.0, s > 0 ? 1.62 : -2.12, 2.55, 0.1, 0.5, 0.55, lamps.head);
  // Mirrors on their arms, and the exhaust stacks behind the cab.
  for (const s of [-1, 1]) {
    if (fine) for (const z of [4.95, 6.25]) out.rod([6.05, s * 2.55, z], [6.15, s * 2.95, z], 0.04, 'metal', 3);
    box(out, 6.05, s * 3.0 - 0.11, 4.75, 0.22, 0.22, 1.7, 'dark');
    if (fine) box(out, 6.27, s > 0 ? 2.91 : -3.09, 4.85, 0.03, 0.18, 1.5, 'metal');
    out.cylinder(0.85, s * 2.2, 1.6, 0.25, 7.2, { top: 'dark', side: 'metal' }, 0.25, fine ? 8 : 6);
  }
  // Panel lines: the doors' seams, the sleeper's, the bonnet's; a sun visor over the windscreen, and the
  // marker lamps along its top.
  for (const x of [3.6, 6.12]) sides(out, x - 0.03, 2.6, 0.05, 5.26, x > 5 ? 2.0 : 4.4, 'dark');
  if (fine) {
    box(out, 6.4, -2.23, 3.95, 2.55, 4.46, 0.04, 'dark');
    sides(out, 1.8, 2.6, 0.05, 5.26, 4.9, 'dark');
  }
  put(out, UNIT, 6.12, 0, 7.12, c.body, 0.5, 4.6, 0.12, -0.25);
  for (const y of [-1.4, -0.47, 0.47, 1.4]) top(out, 5.25, y - 0.15, 7.62, 0.24, 0.3, lamps.head);
}

// The trailer (the logo's large chevron): a refrigerated box van about its own middle, its kingpin HITCH behind
// the tractor's turning point. It stands within miniature.ts's TRAILER: x -9.65 to 8.1, y ±2.9, up to 8.7.
// `back` is where its tail is (shorter for the parked rigs, which stand in less room).
function trailer(out: Shapes, lamps: Lamps = LIT, back = -9.65, c: Livery = YOURS) {
  const x0 = back + 0.25, len = 7.6 - x0, mid = (x0 + 7.6) / 2;
  shade(out, back + 1.6, 6.6, 2.0);
  // The frame, the sliding bogie and the landing legs.
  box(out, x0 + 0.2, -1.6, 1.3, len - 0.4, 3.2, 0.85, 'dark');
  box(out, back + 1.1, -1.5, 1.0, 5.1, 3.0, 0.4, 'dark');
  for (const s of [-1, 1]) {
    box(out, 2.55, s > 0 ? 1.05 : -1.55, 0.25, 0.5, 0.5, 1.2, 'dark');
    box(out, 2.4, s > 0 ? 0.95 : -1.65, 0, 0.8, 0.7, 0.25, 'steel');
  }
  box(out, 2.65, -1.1, 0.8, 0.3, 2.2, 0.2, 'dark');
  // Two axles of double tyres, with mudflaps behind them.
  for (const x of [back + 2.4, back + 4.6]) pair(out, x, 0.95, 2.0, 2.88);
  for (const s of [-1, 1]) box(out, back + 1.05, s > 0 ? 2.0 : -2.85, 0.35, 0.1, 0.85, 1.55, 'rubber');
  // Side skirts between the bogie and the landing legs.
  const s0 = back + 5.9, s1 = 2.2;
  if (s1 - s0 > 1) for (const s of [-1, 1]) box(out, s0, s * 2.52 - 0.06, 0.8, s1 - s0, 0.12, 1.35, c.body);
  // The box: a mint plinth along its foot, the body, a coral line, and the brand's mark on each side.
  bevelled(out, x0, 0, 2.15, len, 5.24, 0.55, c.band, 0.12);
  bevelled(out, x0, 0, 2.6, len, 5.2, 6.1, c.body, 0.3);
  sides(out, x0 + 0.35, 3.05, len - 0.7, 5.26, 0.16, c.line);
  mark(out, mid - 0.4, 5.75, 4.6, 5.28, c.large, c.small);
  // Marker lamps along its foot, lit by night.
  if (lamps === LIT) for (const k of [0.12, 0.5, 0.88]) sides(out, x0 + k * len - 0.15, 2.3, 0.3, 5.3, 0.2, 'lamp');
  // The rear: two doors with their lock bars, a bumper bar, the tail lamps.
  box(out, back + 0.08, -2.3, 2.95, 0.2, 4.6, 5.45, 'white');
  box(out, back + 0.03, -0.04, 2.95, 0.06, 0.08, 5.45, 'dark');
  for (const y of [-1.75, -0.55, 0.55, 1.75]) box(out, back, y - 0.06, 3.2, 0.08, 0.12, 4.95, 'metal');
  box(out, back + 0.1, -2.3, 1.0, 0.3, 4.6, 0.3, 'dark');
  for (const s of [-1, 1]) box(out, back + 0.02, s > 0 ? 1.55 : -2.25, 2.25, 0.12, 0.7, 0.32, lamps.tail);
  // The refrigeration unit on the front, white, with its grille.
  bevelled(out, 7.5, 0, 4.4, 0.55, 3.8, 3.9, 'white', 0.14);
  box(out, 8.02, -1.4, 4.85, 0.08, 2.8, 2.3, 'steel');
  along(out, capped(6), 8.07, 0, 7.6, 0.4, 0.06, 'dark');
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

// — the traffic —

// Car bodies in the world's paints; a car painted 'glass' (as a window is) is a blue-grey one, so that by
// night it does not light up as windows do.
const paintOf = (m: Mat): MaterialName => (m === 'glass' ? 'steel' : m === 'lamp' || m === 'beam' ? 'white' : m);

// A car: a body with a bonnet and a boot, a glasshouse with a roof in the body's paint, bumpers, lamps and four
// wheels. Within miniature.ts's car: x ±3, y ±1.5, up to 3.
function car(out: Shapes, body: MaterialName, lamps: Lamps = LIT) {
  shade(out, -2.1, 2.1, 1.05);
  out.add(prism([-3.0, 0.42, 3.0, 0.42, 3.0, 1.25, 2.72, 1.62, 1.0, 1.88, -2.55, 1.95, -3.0, 1.62], 2.9, 0.18), m4.identity(), body);
  out.add(prism([-2.55, 1.8, 1.0, 1.8, -0.05, 2.72, -2.05, 2.72], 2.56, 0.1), m4.identity(), 'glasscab');
  out.add(prism([-2.15, 2.66, -0.05, 2.66, -0.2, 2.94, -2.0, 2.94], 2.7, 0.08), m4.identity(), body);
  box(out, -0.95, -1.29, 1.8, 0.22, 2.58, 0.9, body);
  for (const x of [-2.95, 2.85]) bevelled(out, x, 0, 0.35, 0.1, 2.95, 0.4, 'rubber', 0.04);
  for (const s of [-1, 1]) {
    box(out, 2.93, s > 0 ? 0.75 : -1.25, 1.05, 0.08, 0.5, 0.28, lamps.head);
    box(out, -3.0, s > 0 ? 0.8 : -1.3, 1.2, 0.08, 0.5, 0.3, lamps.tail);
  }
  for (const x of [-1.85, 1.85]) pair(out, x, 0.52, 1.0, 1.5, true);
}

// A van: a tall body with a short bonnet, a sloping windscreen, glass in the front doors, a rubbing strip and a
// band of colour. Within miniature.ts's van: x -3.5 to 3.7, y ±1.6, up to 3.9.
function van(out: Shapes, body: MaterialName, band: MaterialName, lamps: Lamps = LIT) {
  shade(out, -2.5, 2.5, 1.15);
  out.add(prism([-3.5, 0.45, 3.5, 0.45, 3.6, 1.55, 3.3, 2.0, 2.3, 3.72, 1.95, 3.9, -3.5, 3.9], 3.1, 0.2), m4.identity(), body);
  skin(out, 3.3, 2.0, 2.3, 3.72, 2.7, 0.14, 'glasscab');
  out.add(prism([1.25, 2.35, 2.95, 2.35, 2.25, 3.5, 1.25, 3.5], 3.16, 0), m4.identity(), 'glasscab');
  box(out, -3.25, -1.58, 1.0, 6.6, 3.16, 0.22, 'rubber');
  box(out, -3.25, -1.58, 2.05, 4.2, 3.16, 0.34, band);
  box(out, 1.0, -1.58, 1.3, 0.05, 3.16, 2.2, 'dark');
  box(out, -3.53, -0.03, 1.0, 0.05, 0.06, 2.7, 'dark');
  for (const s of [-1, 1]) {
    box(out, 3.48, s > 0 ? 0.85 : -1.35, 1.45, 0.12, 0.5, 0.3, lamps.head);
    box(out, -3.52, s > 0 ? 1.1 : -1.4, 1.3, 0.08, 0.3, 1.1, lamps.tail);
  }
  for (const x of [-3.45, 3.45]) bevelled(out, x - 0.05, 0, 0.35, 0.15, 3.1, 0.45, 'rubber', 0.05);
  for (const x of [-2.25, 2.2]) pair(out, x, 0.55, 1.1, 1.6, true);
}

// A box truck in the fleet's colours, smaller than ours: a cab over the engine and a white box with the mark.
// Within miniature.ts's box truck: x ±5, y ±2, up to 5.5.
function boxTruck(out: Shapes, lamps: Lamps = LIT) {
  shade(out, -3.2, 3.6, 1.45);
  box(out, -4.9, -1.2, 0.6, 9.6, 2.4, 0.5, 'dark');
  // The box.
  bevelled(out, -4.9, 0, 1.15, 6.9, 4.0, 4.35, 'white', 0.22);
  sides(out, -4.55, 1.5, 6.2, 4.06, 0.3, 'wine');
  sides(out, -4.55, 1.88, 6.2, 4.06, 0.1, 'sun');
  mark(out, -1.6, 3.9, 2.9, 4.06, 'wine', 'brand');
  box(out, -5.0, -1.75, 1.3, 0.12, 3.5, 4.0, 'roof');
  box(out, -5.0, -0.03, 1.3, 0.13, 0.06, 4.0, 'dark');
  for (const s of [-1, 1]) box(out, -5.0, s > 0 ? 1.3 : -1.8, 0.75, 0.1, 0.5, 0.3, lamps.tail);
  // The cab, its glass, the grille, the bumper and the lamps.
  out.add(prism([2.15, 1.0, 4.95, 1.0, 4.95, 2.7, 4.62, 4.2, 4.2, 4.45, 2.15, 4.45], 3.9, 0.22), m4.identity(), 'wine');
  skin(out, 4.95, 2.7, 4.62, 4.2, 3.3, 0.1, 'glasscab');
  out.add(prism([3.3, 2.9, 4.88, 2.9, 4.65, 3.95, 3.3, 3.95], 3.94, 0), m4.identity(), 'glasscab');
  sides(out, 2.25, 1.95, 2.55, 3.96, 0.28, 'sun');
  box(out, 4.9, -0.95, 1.45, 0.08, 1.9, 0.95, 'dark');
  bevelled(out, 4.7, 0, 0.6, 0.3, 3.9, 0.6, 'metal', 0.1);
  for (const s of [-1, 1]) box(out, 4.9, s > 0 ? 1.15 : -1.65, 1.3, 0.1, 0.5, 0.35, lamps.head);
  // Wheels: one at the front, two at the back.
  pair(out, 3.55, 0.75, 1.4, 1.98);
  pair(out, -2.9, 0.75, 1.05, 1.98);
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
  traffic2: (out) => car(out, 'wine'),
  traffic3: (out) => boxTruck(out),
  traffic4: (out) => car(out, 'sun'),
  traffic5: (out) => van(out, 'white', 'wine'),
  forklift, forkload, stack, person, ferry, rotor,
  // (The train runs on the rails' heads: rail.ts.)
  train: (out) => { const s = new Shapes(); train(s); s.into(out, new Matrix4().makeTranslation(0, RAIL_TOP - 0.02, 0)); },
};

// — parked, standing in the world —

// Each parked model is made once and then copied where each one stands (turned to its heading), its lamps off.
const parkedModels = new Map<string, Shapes>();
function parkedModel(key: string, draw: (out: Shapes) => void): Shapes {
  let s = parkedModels.get(key);
  if (!s) { s = new Shapes(); fine = false; draw(s); fine = true; parkedModels.set(key, s); }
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
export const parkedCar: Drawer = (tag, boxes, out) => {
  const body = bodyOf(boxes);
  parkedModel(`car:${body}`, (s) => car(s, body, OFF)).into(out, standing(tag, boxes, 0.1));
};
export const parkedVan: Drawer = (tag, boxes, out) => {
  const body = bodyOf(boxes);
  parkedModel(`van:${body}`, (s) => van(s, body, body === 'white' ? 'wine' : 'white', OFF)).into(out, standing(tag, boxes, 0.1));
};
export const parkedBoxTruck: Drawer = (tag, boxes, out) =>
  parkedModel('boxtruck', (s) => boxTruck(s, OFF)).into(out, standing(tag, boxes, 0.4));
