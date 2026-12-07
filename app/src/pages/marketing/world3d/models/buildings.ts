// Buildings and what stands by the road: warehouses, offices and towers ('building'), the
// fuel island's canopy ('canopy'), the campsite's tents ('tent') and the street lamps ('lamp'). Each is drawn
// from its tag (where it stands and how it is made: miniature.ts) and its boxes, as a model maker would build
// it: clad walls, roller doors and roof lights on a warehouse, a glazed grid of floors on an office, a pitched
// roof on a house. Everything stays on the thing's own footprint and at its own height.
//
// Only the two faces the camera sees (toward +x and toward +y: the world is always seen from that corner) are
// detailed; the other two are plain walls, which only ever show as a shadow.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Box } from '../../miniature';
import type { Paint, Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import type { Drawer } from './common';
import { Quads } from './quads';
import { brandMark } from './vehicles';
import { townBuilding } from './towers';

// — shapes made once, for every building —

// A solid made of triangles (each nine numbers), every face turned to face outward from the middle of the
// solid, with flat normals: the faceted look of a model.
export function solid(tris: number[][]): BufferGeometry {
  const all = tris.flat();
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < all.length; i += 3) { cx += all[i]; cy += all[i + 1]; cz += all[i + 2]; }
  const n = all.length / 3;
  cx /= n; cy /= n; cz /= n;
  const out: number[] = [];
  for (const t of tris) {
    const [ax, ay, az, bx, by, bz, qx, qy, qz] = t;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (ax + bx + qx) / 3 - cx, my = (ay + by + qy) / 3 - cy, mz = (az + bz + qz) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) out.push(ax, ay, az, qx, qy, qz, bx, by, bz);
    else out.push(...t);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
  g.computeVertexNormals();
  return g;
}
// (Two triangles of a four-cornered face.)
export const quad = (a: number[], b: number[], c: number[], d: number[]) => [[...a, ...b, ...c], [...a, ...c, ...d]];

// A rib of profiled steel cladding: a ridge with a flat face and two slanted sides, standing on a wall. Its
// own coordinates: across it -0.5..0.5 (x), up 0..1 (y), out from the wall 0..1 (z).
export const RIB = (() => {
  const p = (x: number, y: number, z: number) => [x, y, z];
  const A = -0.5, B = -0.2, C = 0.2, D = 0.5;
  return solid([
    ...quad(p(A, 0, 0), p(B, 0, 1), p(B, 1, 1), p(A, 1, 0)),
    ...quad(p(B, 0, 1), p(C, 0, 1), p(C, 1, 1), p(B, 1, 1)),
    ...quad(p(C, 0, 1), p(D, 0, 0), p(D, 1, 0), p(C, 1, 1)),
    ...quad(p(A, 1, 0), p(B, 1, 1), p(C, 1, 1), p(D, 1, 0)),
  ]);
})();
// A gable: a triangle 1 across (x, -0.5..0.5) and 1 high (y), its ridge running 1 long (z, -0.5..0.5). The
// end of a pitched roof, a ridge tent, a roof light.
export const GABLE = (() => {
  const p = (x: number, y: number, z: number) => [x, y, z];
  return solid([
    ...quad(p(-0.5, 0, -0.5), p(0, 1, -0.5), p(0, 1, 0.5), p(-0.5, 0, 0.5)),
    ...quad(p(0.5, 0, -0.5), p(0, 1, -0.5), p(0, 1, 0.5), p(0.5, 0, 0.5)),
    [...p(-0.5, 0, -0.5), ...p(0.5, 0, -0.5), ...p(0, 1, -0.5)],
    [...p(-0.5, 0, 0.5), ...p(0.5, 0, 0.5), ...p(0, 1, 0.5)],
  ]);
})();
// A dish (an aerial's): a shallow eight-sided bowl about its own middle, its open face up.
export const DISH = new CylinderGeometry(0.5, 0.18, 1, 8, 1, false).toNonIndexed();
// A plain box about its own middle, for things that lean (a roof's slopes, solar panels).
export const SLAB = new BoxGeometry(1, 1, 1).toNonIndexed();

// (Working values, reused: nothing is made anew for each thing drawn.)
const m4 = new Matrix4(), pos = new Vector3(), scl = new Vector3(), rot = new Quaternion(), eul = new Euler();

// One of the shapes above put down in the world: its origin (the middle of a rib's or a gable's foot, the
// middle of a slab) at the world's (x, y, z), turned `yaw` about the upright (0: its z toward the world's +y;
// π/2: toward +x), tipped `tilt` about its x or `roll` about its z, and sized (sx across, sy up, sz along).
export function put(out: Shapes, g: BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, paint: Paint, yaw = 0, tilt = 0, roll = 0) {
  eul.set(tilt, yaw, roll, 'YXZ');
  m4.compose(pos.set(x, z, y), rot.setFromEuler(eul), scl.set(sx, sy, sz));
  out.add(g, m4, paint);
}

// A face of a building the camera sees: the front (toward +y, running along x) or the side (toward +x,
// running along y). `plane` is where the face's outside is; a facade's parts are placed by how far along it
// they are (u) and how far in front of (+) or behind (-) that plane.
export interface Face { along: 'x' | 'y'; u0: number; len: number; plane: number }
export const frontOf = (x: number, y: number, w: number, d: number): Face => ({ along: 'x', u0: x, len: w, plane: y + d });
export const sideOf = (x: number, y: number, w: number, d: number): Face => ({ along: 'y', u0: y, len: d, plane: x + w });

// A box on a face: `u`..`u + len` along it, `z`..`z + h` up, `back`..`front` across its plane.
export function fb(out: Shapes, f: Face, u: number, len: number, z: number, h: number, back: number, front: number, paint: Paint, round = 0) {
  if (f.along === 'x') out.box(u, f.plane + back, z, len, front - back, h, paint, round);
  else out.box(f.plane + back, u, z, front - back, len, h, paint, round);
}
// A rib on a face, centred `u` along it, from `z` up `h`, standing `depth` proud of the plane's `back`.
export function rib(out: Shapes, f: Face, u: number, z: number, h: number, width: number, back: number, depth: number, paint: Paint) {
  if (f.along === 'x') put(out, RIB, u, f.plane + back, z, width, h, depth, paint, 0);
  else put(out, RIB, f.plane + back, u, z, width, h, depth, paint, Math.PI / 2);
}

// A steady random number for a place (the same every time the world is built).
export function hash(a: number, b: number) {
  let h = Math.imul(Math.round(a * 7) | 0, 73856093) ^ Math.imul(Math.round(b * 7) | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// A rooftop air handler: a casing with a fan on top.
export function airUnit(out: Shapes, x: number, y: number, z: number, w = 3.6, d = 2.6) {
  out.box(x, y, z, w, d, 1.4, { top: 'metal', side: 'white' });
  out.cylinder(x + w * 0.3, y + d / 2, z + 1.4, d * 0.3, 0.18, { top: 'dark', side: 'steel' }, d * 0.3, 6);
  out.cylinder(x + w * 0.72, y + d / 2, z + 1.4, d * 0.3, 0.18, { top: 'dark', side: 'steel' }, d * 0.3, 6);
}
// A low coping round the edge of a flat roof, standing `h` above the roof at `z`. (It reaches a little way
// down over the roof's edge, so that the rounded edge under it never shows as a seam.)
export function coping(out: Shapes, x: number, y: number, w: number, d: number, z: number, paint: Paint = 'white', t = 0.5, h = 0.45) {
  const z0 = z - 0.3, ht = h + 0.3;
  out.box(x, y, z0, w, t, ht, paint);
  out.box(x, y + d - t, z0, w, t, ht, paint);
  out.box(x, y + t, z0, t, d - 2 * t, ht, paint);
  out.box(x + w - t, y + t, z0, t, d - 2 * t, ht, paint);
}

// — warehouses —

// A warehouse's flat roof: a dark membrane, so the walls, the roof lights and the plant stand out against it.
const ROOF: MaterialName = 'roofdeck';

// The loading docks the world puts at a warehouse's front (miniature.ts: the dark door boxes it stands along
// the +y face, and a canopy where it has one), by where the warehouse stands. Each door's left edge along x,
// how wide and how tall it is; how far the canopy over them reaches out, and how high over the doors' heads it
// is; and the cladding's colour.
// The bays whose door docks.ts draws and rolls up whole (the cold store's second, Reno's fifth): left empty here.
const ROLLED = new Set(['636,652,652', '550,236,608']);
interface Docks { at: number[]; w: number; h: number; canopy: [number, number]; clad: MaterialName }
const DOCKS: Record<string, Docks> = {
  '636,652': { at: [642, 652, 662, 672], w: 6, h: 7, canopy: [2.6, 1.3], clad: 'white' },                 // the cold store
  '550,236': { at: [556, 569, 582, 595, 608, 621, 634], w: 7, h: 7.5, canopy: [4.4, 2.1], clad: 'wall3' }, // Reno
  '452,664': { at: [462], w: 16, h: 8, canopy: [2.6, 1.3], clad: 'wall2' },                                // the yard's shop
};

// A distribution centre: walls of profiled steel on a concrete plinth, a fascia in the brand's teal round the
// top (on the dock side a deep band of it, over the docks' canopy), roller doors with dark seals along the
// dock side, an office corner glazed in two rows, and on the flat roof long rows of roof lights (lit from
// inside by night) and air handlers.
function warehouse(out: Shapes, x: number, y: number, w: number, d: number, h: number) {
  const q = new Quads();
  const dock = DOCKS[`${x},${y}`];
  const drives = dock && dock.w >= 12 ? dock.at : [];
  const clad: MaterialName = dock?.clad ?? 'wall2';
  const IN = 0.35, FASCIA = h >= 14 ? 2.6 : 2.1, PLINTH = 1.1, PITCH = 1.7, REC = 1.2, HALL = 4.5;
  const front = frontOf(x, y, w, d), side = sideOf(x, y, w, d);
  const wallTop = h - FASCIA;
  // (Where the dock side's band of teal starts: just over the docks' canopy, if there is room for it.)
  const bandZ = dock && wallTop - (dock.h + 2) >= 1 ? dock.h + 2 : wallTop;

  // The walls behind the cladding, and the roof slab with its fascia, over everything. On the dock side the wall
  // is built round the dock bays: the doors are set back into it, and behind a door that is open the hall
  // goes on in (see docks, below).
  const deep = dock ? REC + HALL : 0;
  out.box(x, y, 0, w - IN, d - IN - deep, wallTop, clad);
  if (dock) {
    const yb = y + d - IN - deep;
    let u = x;
    for (const a of [...dock.at].sort((p, q) => p - q)) {
      if (a > u) out.box(u, yb, 0, a - u, deep, wallTop, clad);
      out.box(a, yb, dock.h, dock.w, deep, wallTop - dock.h, clad);
      u = a + dock.w;
    }
    if (x + w - IN > u) out.box(u, yb, 0, x + w - IN - u, deep, wallTop, clad);
  }
  // (The fascia stands a hair inside the coping, so that the two never fight over one surface.)
  out.box(x, y, wallTop, w - 0.06, d - 0.06, FASCIA, { top: ROOF, side: 'wine' });
  if (bandZ < wallTop) fb(out, front, x, w - 0.06, bandZ, wallTop - bandZ + 0.3, -IN - 0.05, -0.06, 'wine');
  fb(out, front, x, w, bandZ + 0.3, 0.26, -0.1, 0.02, 'sun');
  fb(out, side, y, d, wallTop + 0.3, 0.26, -0.1, 0.02, 'sun');
  coping(out, x, y, w, d, h, 'white', 0.5, 0.4);
  // The brand's mark on the teal: on the deep band over the docks, and on the side's fascia.
  if (dock && !drives.length) {
    const mh = Math.min(4.2, (h - bandZ) * 0.7);
    brandMark(out, new Matrix4().makeTranslation(x + mh * 1.1, (bandZ + h) / 2 - 0.1, y + d - 0.06 + 0.07), mh, 'white', 'sun', 0.1);
    const sh = FASCIA * 0.6;
    brandMark(out, new Matrix4().makeRotationY(Math.PI / 2).setPosition(x + w - 0.06 + 0.07, wallTop + FASCIA / 2 + 0.15, y + d - 14), sh, 'white', 'sun', 0.1);
  }
  // (The plinth runs along the front, but not across a drive-in door.)
  let pu = x;
  for (const a of drives) { if (a - 0.6 > pu) fb(out, front, pu, a - 0.6 - pu, 0, PLINTH, -IN, 0, 'concrete'); pu = a + dock!.w + 0.6; }
  fb(out, front, pu, x + w - pu, 0, PLINTH, -IN, 0, 'concrete');
  fb(out, side, y, d, 0, PLINTH, -IN, 0, 'concrete');

  // The office corner: on the side, the front end of it; on the front, what the doors leave free at its end.
  const office = Math.min(22, Math.max(10, d * 0.35));
  const lastDoor = dock ? Math.max(...dock.at) + dock.w + 1.5 : x;
  const frontOffice = x + w - lastDoor >= 10 ? x + w - lastDoor - 1 : 0;
  const rows = wallTop - PLINTH >= 8 ? 2 : 1;
  const glazing = (f: Face, u: number, len: number) => {
    fb(out, f, u, len, PLINTH, wallTop - PLINTH, -IN, -0.04, 'white');
    const rowH = Math.min(2.6, (wallTop - PLINTH - 1.6) / rows - 0.9);
    for (let r = 0; r < rows; r++) fb(out, f, u + 0.7, len - 1.4, PLINTH + 1.2 + r * (rowH + 1.4), rowH, -0.1, 0.06, 'window');
    for (let m = u + 0.7; m <= u + len - 0.6; m += 2.1) fb(out, f, m - 0.12, 0.24, PLINTH + 1.0, rows * (rowH + 1.4) - 1.0, -0.1, 0.16, 'white');
  };
  glazing(side, y + d - office, office);
  if (frontOffice) glazing(front, x + w - frontOffice, frontOffice);

  // The cladding's ribs, wherever there is wall and not a door or the office.
  const ribH = wallTop - PLINTH;
  const clear = (f: Face, u: number) => {
    if (f.along === 'x') {
      if (frontOffice && u > x + w - frontOffice - 0.6) return false;
      return !dock || dock.at.every((a) => u < a - 1.1 || u > a + dock.w + 1.1);
    }
    return u < y + d - office - 0.6;
  };
  for (const f of [front, side]) {
    for (let u = f.u0 + PITCH * 0.75; u < f.u0 + f.len - 0.8; u += PITCH) {
      if (clear(f, u)) rib(out, f, u, PLINTH, f.along === 'x' ? bandZ - PLINTH : ribH, 0.9, -IN, IN, clad);
    }
  }

  // The dock bays: each door set back into the wall, a black shelter round its opening, a leveller plate at its
  // sill over the dock face with its bumpers, and guide rails on the apron to back a trailer in. Some doors are
  // rolled up, part way or all but, and show the hall inside: a rack of pallets, a pallet waiting, the back
  // wall dark by day and lit warm by night. (A shop's door is a drive-in one, down to the ground.)
  if (dock) {
    const yf = y + d - IN, yd = yf - REC, yb = yf - REC - HALL, drive = dock.w >= 12;
    const sill = drive ? 0 : PLINTH + 0.1;
    dock.at.forEach((a, i) => {
      const dw = dock.w, dh = dock.h;
      const open = i % 3 === 1 ? (dh - sill) * 0.62 : i % 3 === 2 ? 1.1 : 0;
      // The bay's floor, and the hall behind the door.
      if (sill > 0) out.box(a, yd, 0, dw, REC, sill, { top: 'concrete', side: 'concrete' });
      out.box(a, yb, 0, dw, HALL, sill + (drive ? 0.06 : 0.01), { top: 'concrete', side: 'concrete' });
      out.box(a, yb, sill, dw, 0.3, dh - sill, 'glow');
      if (open > 2) {
        // A rack along the back wall, two levels of pallets on it, and a pallet of cartons by the door.
        for (const ux of [a + 0.4, a + dw - 0.6]) out.box(ux, yb + 0.35, sill, 0.2, 0.9, dh - sill - 0.3, 'panel');
        for (const lz of [sill + 1.6, sill + 3.4]) {
          out.box(a + 0.4, yb + 1.15, lz, dw - 0.8, 0.12, 0.22, 'awning');
          out.box(a + 0.8, yb + 0.35, lz + 0.22, dw * 0.38, 0.9, 1.2, { top: 'sand', side: 'pallet' });
          out.box(a + dw * 0.52, yb + 0.35, lz + 0.22, dw * 0.38, 0.9, 1.0, { top: 'pallet', side: 'sand' });
        }
        out.box(a + 0.6, yb + 2.2, sill, 1.8, 1.8, 0.2, 'deck');
        out.box(a + 0.7, yb + 2.3, sill + 0.2, 1.6, 1.6, 1.3, { top: 'sand', side: 'pallet' });
      }
      // The roller door, rolled up by `open`: dark, in slats that each lean out to a lip (so every one has a
      // lit face and a shaded one), a row of little windows in it, and a hi-vis rail at its foot.
      // (A bay whose door docks.ts rolls, all of it, as your truck stands there: no door is built in it here.)
      const ph = ROLLED.has(`${x},${y},${a}`) ? 0 : dh - sill - open;
      if (ph > 0.05) {
        const z0 = sill + open, SLAT = 0.42, n = Math.max(1, Math.round((ph - 0.3) / SLAT)), sh = (ph - 0.3) / n;
        out.box(a, yd - 0.12, z0, dw, 0.12, ph, 'shutter');
        const wz = z0 + 0.3 + Math.floor(n * 0.6) * sh;
        for (let k = 0; k < n; k++) {
          const s0 = z0 + 0.3 + k * sh, s1 = s0 + sh;
          if (ph > 3 && Math.abs(s0 - wz) < 0.01) continue;
          q.quad('shutter', [a, yd + 0.02, s1], [a + dw, yd + 0.02, s1], [a + dw, yd + 0.12, s0 + sh * 0.22], [a, yd + 0.12, s0 + sh * 0.22], [0, 1, 0.3]);
          q.quad('shutter', [a, yd + 0.12, s0 + sh * 0.22], [a + dw, yd + 0.12, s0 + sh * 0.22], [a + dw, yd + 0.02, s0], [a, yd + 0.02, s0], [0, 1, -1]);
        }
        if (ph > 3) {
          const nw = dw >= 12 ? 6 : 3, ww = (dw - 0.8) / nw;
          q.plate('steel', 'x', yd, a, a + dw, wz, wz + sh, 0.03);
          for (let k = 0; k < nw; k++) q.plate('glassoff', 'x', yd, a + 0.4 + k * ww + 0.14, a + 0.4 + (k + 1) * ww - 0.14, wz + 0.07, wz + sh - 0.07, 0.045);
        }
        q.plate('hivis', 'x', yd, a + 0.1, a + dw - 0.1, z0, z0 + 0.3, 0.13);
        for (let u = a + 0.5; u < a + dw - 0.4; u += 0.9) q.plate('dark', 'x', yd, u, u + 0.4, z0, z0 + 0.3, 0.14);
      }
      // The door's frame, in white, round the opening: jambs and a head standing proud of the wall.
      for (const u of [a - 1.0, a + dw + 0.5]) out.box(u, yf, sill, 0.5, 0.22, dh - sill + 1.05, 'white', 0.05);
      out.box(a - 1.0, yf, dh + 0.62, dw + 2.0, 0.22, 0.43, 'white', 0.05);
      // Its marker up on the band: a white tile with as many dots as the bay's number (no figures).
      if (wallTop - bandZ >= 2 && !drive) {
        const mu = a + dw / 2, mz = bandZ + (wallTop - bandZ) * 0.5 + 0.2, n = (i % 6) + 1;
        q.plate('white', 'x', yf + IN, mu - 0.95, mu + 0.95, mz - 0.95, mz + 0.95, -0.04);
        const pips: [number, number][] = [];
        if (n % 2) pips.push([0, 0]);
        if (n >= 2) pips.push([-0.5, 0.5], [0.5, -0.5]);
        if (n >= 4) pips.push([-0.5, -0.5], [0.5, 0.5]);
        if (n === 6) pips.push([-0.5, 0], [0.5, 0]);
        for (const [pu, pz] of pips) q.plate('wine', 'x', yf + IN, mu + pu - 0.19, mu + pu + 0.19, mz + pz - 0.19, mz + pz + 0.19, -0.025);
      }
      // A lamp over the bay, under the canopy; and a bollard either side of it on the apron.
      q.box('lamp', a + dw / 2 - 0.5, yf, dh + 0.75, 1.0, 0.3, 0.24, 'steel');
      if (!drive) for (const ux of [a - 1.25, a + dw + 0.85]) { q.box('hivis', ux, y + d + 0.55, 0, 0.4, 0.4, 1.3, 'dark'); q.plate('dark', 'x', y + d + 0.95, ux, ux + 0.4, 0.75, 0.95, 0.01); q.plate('dark', 'y', ux + 0.4, y + d + 0.55, y + d + 0.95, 0.75, 0.95, 0.01); }
      out.box(a, yd - 0.4, dh - 0.55, dw, 0.4, 0.55, 'steel');
      // The shelter round the opening: its sides stand out 0.5 from the wall, either side of a trailer backed in;
      // its head stops short of the wall's face, where a trailer's tail comes to rest (so the two never meet).
      for (const ux of [a - 0.5, a + dw]) out.box(ux, yf, sill, 0.5, 0.5, dh - sill + 0.6, 'rubber');
      out.box(a, yf, dh, dw, IN - 0.04, 0.6, 'rubber');
      if (!drive) {
        // The leveller, the bumpers on the dock face, and the guide rails.
        out.box(a + 0.35, yd, sill, dw - 0.7, REC + IN + 0.08, 0.06, 'steel');
        for (const ux of [a + 0.3, a + dw - 0.9]) {
          out.box(ux, y + d, 0.25, 0.6, 0.3, 0.7, 'rubber');
          out.box(ux + 0.05, y + d + 0.3, 0, 0.5, 3.2, 0.45, { top: 'dark', side: 'hivis' });
        }
      }
    });
    {
      // The canopy over the doors: a mint deck with a white edge, hung from the wall on ties, low enough to keep
      // the rain off a trailer's tail and high enough that the doors are seen under it.
      const [reach, over] = dock.canopy;
      const c0 = Math.max(x + 0.5, Math.min(...dock.at) - 2), c1 = Math.min(x + w - 0.5, Math.max(...dock.at) + dock.w + 2), cz = dock.h + over;
      fb(out, front, c0, c1 - c0, cz, 0.45, 0, reach, { top: 'sun', side: 'white' }, 0.1);
      const ties = Math.max(2, Math.round((c1 - c0) / 13));
      for (let k = 0; k <= ties; k++) {
        const u = c0 + 0.8 + ((c1 - c0 - 1.6) * k) / ties;
        out.rod([u, front.plane, cz + reach * 0.55 + 0.45], [u, front.plane + reach - 0.5, cz + 0.45], 0.09, 'steel', 4);
      }
    }
  }

  // On the roof: the membrane's seams; rows of roof lights, each a long glazed ridge on its kerb, in lengths
  // with a gap between them (lit from inside by night), and between the rows the smoke vents; at the back the
  // plant: a big air handler and its duct, a row of vents, two smaller units, a hatch and the walkway to it, and
  // the pipes that run from it along the roof on their sleepers; and along the dock side, floodlights on short
  // masts that light the yard.
  for (let sx = x + 6; sx < x + w - 3; sx += 6) q.quad('tarmac2', [sx - 0.16, y + 0.7, h + 0.02], [sx + 0.16, y + 0.7, h + 0.02], [sx + 0.16, y + d - 0.7, h + 0.02], [sx - 0.16, y + d - 0.7, h + 0.02], [0, 0, 1]);
  const rowsAt: number[] = [];
  for (let ry = y + d * (d >= 40 ? 0.4 : 0.45); ry < y + d - 5; ry += 9) rowsAt.push(ry);
  const segs = Math.max(1, Math.round((w - 10) / 13)), segL = (w - 10) / segs;
  rowsAt.forEach((ry, r) => {
    for (let i = 0; i < segs; i++) {
      const a0 = x + 5 + i * segL + 1.5, a1 = a0 + segL - 3, HW = 1.3, K = 0.45, zk = h + K, zr = zk + 0.95;
      q.box('white', a0 - 0.25, ry - HW - 0.25, h, a1 - a0 + 0.5, 2 * HW + 0.5, K);
      q.quad('sign', [a0, ry + HW, zk], [a1, ry + HW, zk], [a1, ry, zr], [a0, ry, zr], [0, 1, 1]);
      q.quad('sign', [a0, ry - HW, zk], [a1, ry - HW, zk], [a1, ry, zr], [a0, ry, zr], [0, -1, 1]);
      q.tri('sign', [a1, ry - HW, zk], [a1, ry + HW, zk], [a1, ry, zr], [1, 0, 0]);
      q.tri('sign', [a0, ry - HW, zk], [a0, ry + HW, zk], [a0, ry, zr], [-1, 0, 0]);
      // (Its glazing bars, and the cap along its ridge.)
      const bars = Math.max(2, Math.round((a1 - a0) / 2.4));
      for (let k = 0; k <= bars; k++) {
        const u = a0 + ((a1 - a0 - 0.26) * k) / bars;
        q.quad('white', [u, ry + HW + 0.02, zk + 0.02], [u + 0.26, ry + HW + 0.02, zk + 0.02], [u + 0.26, ry, zr + 0.03], [u, ry, zr + 0.03], [0, 1, 1]);
      }
      q.box('white', a0 - 0.05, ry - 0.16, zr - 0.04, a1 - a0 + 0.1, 0.32, 0.1);
      // A smoke vent in the gap after it, on every other row.
      if (i < segs - 1 && r % 2 === 0) {
        const vx = a1 + 1.5;
        out.box(vx - 0.9, ry - 0.9, h, 1.8, 1.8, 0.5, { top: 'steel', side: 'white' });
        out.cylinder(vx, ry, h + 0.5, 0.62, 0.3, { top: 'dark', side: 'metal' }, 0.62, 8);
      }
    }
  });
  const by = y + Math.min(4, d * 0.1), deepRoof = d >= 40;
  airUnit(out, x + w - 7, by - 1.2, h);
  airUnit(out, x + 4, by - 1.2, h);
  if (w >= 40) {
    // The big air handler: its casing with louvres, fans on top, and a duct along the roof to a drop.
    const ux = x + w * 0.42, uw = 8, ud = deepRoof ? 4.4 : 3.2;
    out.box(ux, by, h, uw, ud, 2.3, { top: 'metal', side: 'white' });
    for (let k = 0; k < 4; k++) q.plate('steel', 'x', by + ud, ux + 0.5, ux + uw * 0.55, h + 0.5 + k * 0.4, h + 0.66 + k * 0.4, 0.03);
    q.plate('door', 'x', by + ud, ux + uw * 0.68, ux + uw * 0.68 + 1.2, h + 0.1, h + 2.0, 0.03);
    for (const fx of [ux + 1.6, ux + 4, ux + 6.4]) out.cylinder(fx, by + ud / 2, h + 2.3, 0.95, 0.22, { top: 'dark', side: 'steel' }, 0.95, 8);
    out.box(ux + uw, by + 0.8, h + 0.45, w * 0.2, 1.1, 0.9, 'metal');
    for (let k = 1; k <= 2; k++) q.box('steel', ux + uw + (w * 0.2 * k) / 2.5, by + 0.7, h, 0.25, 1.3, 0.45);
    out.box(ux + uw + w * 0.2, by + 0.6, h, 1.5, 1.5, 1.6, { top: 'steel', side: 'metal' });
    // Vents, each under its cap.
    for (let k = 0; k < 3; k++) {
      const vx = x + w * 0.16 + k * 3.2, vy = by + 1.8;
      out.cylinder(vx, vy, h, 0.42, 0.8, 'metal', 0.42, 6);
      out.cylinder(vx, vy, h + 0.8, 0.75, 0.2, { top: 'steel', side: 'metal' }, 0.6, 6);
    }
    // The hatch, and the walkway's slabs from it to the plant.
    out.box(x + w - 6.5, by + 6, h, 1.8, 1.8, 0.55, { top: 'steel', side: 'white' });
    for (let px = ux + uw + w * 0.2 + 2.2; px < x + w - 7; px += 1.5) q.box('concrete', px, by + 6.4, h, 1.2, 1.0, 0.07);
  }
  if (rowsAt.length && rowsAt[0] - by > 13) {
    // The pipes from the plant along the roof, on sleepers, and where they drop through it.
    const py = (by + 8 + rowsAt[0]) / 2 + 1, p0 = x + 5, p1 = x + w * 0.62;
    for (let sx = p0 + 1; sx < p1; sx += 4.5) q.box('concrete', sx, py - 0.75, h, 0.5, 1.5, 0.28);
    out.rod([p0, py - 0.32, h + 0.5], [p1, py - 0.32, h + 0.5], 0.22, 'metal', 6);
    out.rod([p0, py + 0.3, h + 0.44], [p1 - 3, py + 0.3, h + 0.44], 0.15, 'sun', 5);
    out.box(p1 - 0.5, py - 0.9, h, 1.6, 1.8, 0.9, { top: 'steel', side: 'white' });
    out.box(p0 - 1.2, py - 0.9, h, 1.6, 1.8, 0.9, { top: 'steel', side: 'white' });
  }
  // A guard rail at the head of the ladder.
  for (const u of [y + 0.9, y + 3.6]) out.rod([x + w - 0.35, u, h + 0.4], [x + w - 0.35, u, h + 1.5], 0.06, 'hivis', 4);
  out.rod([x + w - 0.35, y + 0.9, h + 1.5], [x + w - 0.35, y + 3.6, h + 1.5], 0.06, 'hivis', 4);
  // The floodlights over the yard.
  if (dock) {
    const n = Math.max(2, Math.round(w / 30));
    for (let k = 0; k < n; k++) {
      const fx = x + (w * (k + 0.5)) / n + 3.5;
      out.rod([fx, y + d - 0.25, h], [fx, y + d - 0.25, h + 2.4], 0.09, 'steel', 4);
      out.rod([fx, y + d - 0.25, h + 2.4], [fx, y + d + 1.3, h + 2.9], 0.07, 'steel', 4);
      out.box(fx - 0.6, y + d + 0.9, h + 2.72, 1.2, 0.8, 0.32, { top: 'steel', side: 'lamp' });
    }
  }
  // Along the side: a ribbon of high windows over the cladding, downpipes, and a ladder up to the roof.
  {
    const s0 = y + 3, s1 = y + d - office - 1.6, z0 = wallTop - 3.1, px = x + w;
    if (s1 - s0 > 8 && z0 > PLINTH + 3) {
      q.plate('white', 'y', px, s0 - 0.2, s1 + 0.2, z0 - 0.2, z0 + 1.9, 0.02);
      q.plate('window', 'y', px, s0, s1, z0, z0 + 1.7, 0.04);
      for (let u = s0 + 2.4; u < s1 - 1; u += 2.4) q.plate('white', 'y', px, u - 0.08, u + 0.08, z0, z0 + 1.7, 0.06);
      q.box('white', px, s0 - 0.2, z0 - 0.4, 0.22, s1 - s0 + 0.4, 0.2);
    }
    for (const u of [y + d * 0.3, y + d - office - 0.5]) {
      out.rod([px + 0.14, u, wallTop], [px + 0.14, u, PLINTH], 0.11, 'metal', 4);
      q.box('metal', px, u - 0.3, wallTop - 0.5, 0.3, 0.6, 0.5);
    }
    const lu = y + 1.6;
    for (const u of [lu, lu + 0.7]) out.rod([px + 0.3, u, 0.6], [px + 0.3, u, h + 1.4], 0.05, 'steel', 4);
    for (let z = 1; z < h + 1.2; z += 0.6) out.rod([px + 0.3, lu, z], [px + 0.3, lu + 0.7, z], 0.035, 'steel', 3);
    for (const z of [h * 0.4, h * 0.8]) for (const u of [lu, lu + 0.7]) out.rod([px, u, z], [px + 0.3, u, z], 0.04, 'steel', 3);
  }
  // The way in, at the office corner: a mint frame standing out of the wall, glass doors in it, a step.
  {
    const pu = y + d - office * 0.5 - 2.8, px = x + w, pw = 5.6, ph = 4.9;
    out.box(px, pu, 0, 1.9, 0.5, ph, 'sun');
    out.box(px, pu + pw - 0.5, 0, 1.9, 0.5, ph, 'sun');
    out.box(px - 0.02, pu - 0.25, ph, 2.2, pw + 0.5, 0.55, { top: 'white', side: 'sun' });
    out.box(px, pu + 0.5, 0, 2.6, pw - 1.0, 0.16, 'concrete');
    q.plate('window', 'y', px, pu + 0.5, pu + pw - 0.5, 0.16, ph, 0.25);
    for (const u of [pu + 0.5, pu + pw / 2 - 0.9, pu + pw / 2, pu + pw / 2 + 0.9, pu + pw - 0.62]) q.plate('white', 'y', px, u, u + 0.12, 0.16, ph, 0.28);
    q.plate('white', 'y', px, pu + 0.5, pu + pw - 0.5, 3.5, 3.64, 0.28);
    q.plate('dark', 'y', px, pu + pw / 2 - 0.9, pu + pw / 2 + 1.02, 0.16, 0.3, 0.29);
  }
  q.into(out);
}

// — offices and towers —

// How an office's glass is framed, so that downtown's towers are not all alike: 'grid' (a curtain wall,
// slender floor lines and mullions), 'band' (ribbons of window between solid white spandrels), 'dark' (a
// sleek skin of glass, dark between the floors, so by night the lit floors stand out in stripes) and 'fins'
// (deep upright fins in front of the glass).
type Style = 'grid' | 'band' | 'dark' | 'fins';
// (How deep the spandrel under each floor's windows is, as a share of the floor's height, by style.)
const SPANDREL: Record<Style, number> = { grid: 0, band: 0.4, dark: 0.42, fins: 0 };

// A modern office: a glazed lobby set back under the floors above, on slender columns; floor by floor, the
// glass framed by slab edges and mullions, a few rooms dark by night; corner piers; a cornice and coping;
// and on the roof a plant room, air handlers and, on a low roof, rows of solar panels. A block can stand on
// another (a tower's upper floors, set back): then it starts at `z0`, without a lobby; and a block with one
// standing on it has a terrace for a roof, with planters, instead.
interface Block { z0?: number; lobby?: boolean; terrace?: boolean; crown?: MaterialName; shop?: boolean }
function officeBlock(out: Shapes, x: number, y: number, w: number, d: number, h: number, style: Style, o: Block = {}) {
  const z0 = o.z0 ?? 0, crown = o.crown, CORNICE = 1.0, IN = 0.6;
  const LOBBY = o.lobby === false ? 0 : h >= 14 ? 4.6 : 3.4;
  const H = z0 + h, top = H + (crown ? 3 : 0);
  const faces = [frontOf(x, y, w, d), sideOf(x, y, w, d)];
  const q = new Quads();
  const base = z0 + LOBBY, span = h - CORNICE - LOBBY;
  const n = Math.max(1, Math.round(span / 3.4)), s = span / n;
  const bay = style === 'fins' ? 3 : style === 'grid' ? 2.2 : 2.6;
  // (Where each floor's windows start, above its slab or spandrel; the first floor over a lobby, higher.)
  const sill = (k: number) => base + k * s + (k === 0 && LOBBY ? 0.8 : SPANDREL[style] ? s * SPANDREL[style] : 0.42);

  // The body: the floors' core, and the lobby's glass, set back further, lit by night.
  out.box(x, y, base, w - IN, d - IN, span, 'white');
  if (LOBBY) out.box(x, y, z0, w - 1.8, d - 1.8, LOBBY, { top: 'white', side: 'window' });
  out.box(x, y, H - CORNICE, w, d, CORNICE, { top: o.terrace ? 'roof' : 'roofdeck', side: 'white' });
  if (crown) {
    out.box(x, y, H, w, d, 3, crown, 0.3);
    for (const f of faces) fb(out, f, f.u0 + 1.2, f.len - 2.4, H + 1.1, 0.8, -0.2, 0.05, 'sun');
  }
  coping(out, x, y, w, d, top, 'white', 0.5, o.terrace ? 0.9 : 0.5);

  for (const f of faces) {
    const u0 = f.u0;
    // The glass, all the way up behind the frame.
    fb(out, f, u0 + 0.6, f.len - 1.2, base, span, -IN, -0.32, 'glass');
    // The floors' edges: slender lines on a curtain wall, deep spandrels on a ribbon-windowed one, dark glass
    // between the floors on a sleek one; the first, over the lobby, deeper.
    for (let k = 0; k < n; k++) {
      const z = base + k * s, t = sill(k) - z;
      if (style === 'dark' && (k > 0 || !LOBBY)) fb(out, f, u0 + 0.6, f.len - 1.2, z, t, -IN, -0.18, 'glasscab');
      else fb(out, f, u0, f.len, z, t, -IN, style === 'band' ? 0 : 0.05, 'white');
    }
    // Mullions (or fins), floor to roof.
    const m = Math.max(2, Math.round((f.len - 2) / bay)), step = (f.len - 2) / m;
    for (let i = 1; i < m; i++) {
      const u = u0 + 1 + i * step;
      if (style === 'fins') fb(out, f, u - 0.2, 0.4, base, span, -IN, 0.45, 'white');
      else fb(out, f, u - 0.13, 0.26, base + 0.8, span - 0.8, -IN, style === 'dark' ? -0.2 : -0.12, style === 'grid' ? 'white' : 'steel');
    }
    // The pier at the face's far end (the corner between the two faces has one post of its own, below).
    fb(out, f, u0, 1.0, z0, h - CORNICE, -IN, 0, 'white');
    // Rooms with the lights off by night: on each floor a run or two of bays dark, a floor here and there all but
    // dark, so a lit tower reads as ribbons of light broken by dark, never a lantern (the night's glow varies
    // the rest bay by bay: scene.ts). By day the same glass as the rest: 'glassoff'. And in the rooms that are
    // in use, blinds: drawn part way down behind the glass in one bay in three, each to its own height, pale by
    // day and dimly lit by night.
    for (let k = 0; k < n; k++) {
      const z = sill(k), zt = base + (k + 1) * s;
      const quiet = hash(u0 * 0.7 + k * 5.3, f.plane - z0) < 0.14;
      let i = quiet ? 0 : Math.floor(hash(u0 + k * 3.1, f.plane + k + z0) * 5), lit = 0;
      const blinds = (to: number) => {
        for (let j = lit; j < to; j++) {
          const r = hash(j * 2.3 + k * 7.7 + z0, u0 * 1.3 + f.plane);
          // (A room with its lamps on, warm behind the glass even by day: two or three bays together.)
          if (r > 0.36) {
            if (hash(Math.floor(j / 3) * 4.1 + k * 1.9, f.plane * 0.7 + u0 + z0) > 0.66) q.plate('roomlit', f.along, f.plane, u0 + 1 + j * step + 0.14, u0 + 1 + (j + 1) * step - 0.14, z, zt, -0.295);
            continue;
          }
          const drop = (zt - z - 0.1) * (0.3 + Math.floor(r * 11) * 0.12);
          q.plate('blind', f.along, f.plane, u0 + 1 + j * step + 0.14, u0 + 1 + (j + 1) * step - 0.14, zt - 0.05 - drop, zt - 0.05, -0.29);
        }
      };
      while (i < m) {
        blinds(i);
        const run = quiet ? m : 1 + Math.floor(hash(k * 1.7 + i, u0 + f.plane) * 3.4);
        const a0 = u0 + 1 + i * step + 0.14, a1 = u0 + 1 + Math.min(m, i + run) * step - 0.14;
        q.plate('glassoff', f.along, f.plane, a0, a1, z, zt, -0.3);
        lit = Math.min(m, i + run);
        i += run + 2 + Math.floor(hash(i + k * 9.1, f.plane - u0) * 6);
      }
      blinds(m);
    }
    // The lobby's columns, out at the line of the floors above.
    if (LOBBY) {
      const cols = Math.max(2, Math.round(f.len / 5));
      for (let i = 1; i < cols; i++) fb(out, f, u0 + (i * f.len) / cols - 0.3, 0.6, z0, LOBBY, -0.9, -0.3, 'white');
    }
  }
  // The corner the camera looks at: one post, its edges cut off so that the corner catches the light.
  out.box(x + w - 1.02, y + d - 1.02, z0, 1.0, 1.0, h - CORNICE + 0.3, 'white', 0.14);
  if (LOBBY) {
    // The lobby's glass in its frames: a mullion every bay, a rail at door height; on a shop, striped awnings.
    for (const f of faces) {
      const cols = Math.max(2, Math.round(f.len / 5));
      for (let u = f.u0 + 1.4; u < f.u0 + f.len - 2.6; u += 1.7) q.plate('white', f.along, f.plane, u, u + 0.1, z0 + 0.3, z0 + LOBBY, -1.78);
      q.plate('white', f.along, f.plane, f.u0, f.u0 + f.len - 1.8, z0 + 2.6, z0 + 2.72, -1.78);
      q.plate('concrete', f.along, f.plane, f.u0, f.u0 + f.len - 1.8, z0, z0 + 0.3, -1.77);
      if (o.shop) {
        for (let i = 0; i < cols; i++) {
          const a0 = f.u0 + (i * f.len) / cols + 0.5, a1 = f.u0 + ((i + 1) * f.len) / cols - 0.5;
          if (f.along === 'x' && a0 < x + w / 2 + 2 && a1 > x + w / 2 - 2) continue;
          const stripes = Math.max(3, Math.round((a1 - a0) / 0.8)), zt = z0 + LOBBY - 0.25, zb = zt - 1.0, reach = 1.5;
          for (let k = 0; k < stripes; k++) {
            const b0 = a0 + ((a1 - a0) * k) / stripes, b1 = a0 + ((a1 - a0) * (k + 1)) / stripes, m: MaterialName = k % 2 ? 'white' : 'awning';
            if (f.along === 'x') { q.quad(m, [b0, f.plane - 0.3, zt], [b1, f.plane - 0.3, zt], [b1, f.plane - 0.3 + reach, zb], [b0, f.plane - 0.3 + reach, zb], [0, 1, 1]); q.plate(m, 'x', f.plane - 0.3 + reach, b0, b1, zb - 0.3, zb, 0); }
            else { q.quad(m, [f.plane - 0.3, b0, zt], [f.plane - 0.3, b1, zt], [f.plane - 0.3 + reach, b1, zb], [f.plane - 0.3 + reach, b0, zb], [1, 0, 1]); q.plate(m, 'y', f.plane - 0.3 + reach, b0, b1, zb - 0.3, zb, 0); }
          }
        }
      }
    }
    // The entrance, in the middle of the front: a glazed vestibule under a mint frame, a wide canopy over it on
    // two ties, a step, and a planter either side.
    const ex = x + w / 2, ey = y + d, ch = Math.min(z0 + LOBBY - 0.55, z0 + 3.9);
    out.box(ex - 2.1, ey - 1.8, z0, 4.2, 1.9, ch - z0 - 0.5, { top: 'sun', side: 'window' });
    out.box(ex - 2.3, ey - 1.8, ch - 0.5, 4.6, 2.05, 0.5, { top: 'white', side: 'sun' });
    for (const u of [ex - 2.1, ex - 0.7, ex - 0.06, ex + 0.58, ex + 1.98]) q.plate('white', 'x', ey + 0.1, u, u + 0.12, z0, ch - 0.5, 0.02);
    out.box(ex - 4, ey - 0.3, ch, 8, 2.9, 0.3, { top: 'white', side: 'wine' });
    for (const u of [ex - 3.4, ex + 3.4]) out.rod([u, ey - 0.3, ch + 2.2], [u, ey + 2.3, ch + 0.3], 0.07, 'steel', 4);
    out.box(ex - 2.6, ey + 0.1, z0, 5.2, 1.6, 0.16, 'concrete');
    if (z0 === 0) for (const u of [ex - 5.4, ex + 3.6]) { out.box(u, ey + 0.4, 0, 1.8, 1.8, 0.9, { top: 'soil', side: 'concrete' }); out.blob(u + 0.9, ey + 1.3, 1.45, 0.85, 0.85, 0.75, 'bush'); }
  }

  // On the roof.
  if (o.terrace) {
    // A roof terrace: planters along its two open edges.
    out.box(x + 1.2, y + d - 2.4, top, w - 2.4, 1.2, 0.9, { top: 'bush', side: 'concrete' });
    out.box(x + w - 2.4, y + 1.2, top, 1.2, d - 3.6, 0.9, { top: 'bush', side: 'concrete' });
  } else if (h <= 12 && w >= 16) {
    // Rows of solar panels, tilted to the south and the low sun.
    for (let ry = y + 2.2; ry + 2.2 < y + d - 1; ry += 3.3) {
      put(out, SLAB, x + w / 2, ry + 1.1, top + 0.9, w - 5, 0.12, 2.2, { top: 'solar', side: 'metal' }, 0, 0.42);
    }
  } else if (H > 20) {
    const pw = Math.max(6, w * 0.42), pd = Math.max(5, d * 0.36), px = x + w * 0.18, py = y + d * 0.16;
    out.box(px, py, top, pw, pd, 2.8, { top: 'roofmetal', side: 'concrete' });
    fb(out, frontOf(px, py, pw, pd), px + 0.6, pw - 1.2, top + 0.7, 1.4, -0.1, 0.06, 'steel');
    airUnit(out, x + w - 6, y + d - 5.5, top);
    // The plant room's louvres and door; two cooling towers beside it, their fans in their tops; a cradle for
    // the window cleaners on its rail by the parapet.
    for (let k = 0; k < 4; k++) q.plate('steel', 'y', px + pw, py + 0.6, py + pd - 0.6, top + 0.5 + k * 0.45, top + 0.68 + k * 0.45, 0.03);
    q.plate('door', 'x', py + pd, px + pw - 2, px + pw - 0.9, top, top + 2.1, 0.07);
    if (w >= 20) for (const k of [0, 1]) {
      const cx = x + 3.2 + k * 3.4, cy = y + d - 3.6;
      out.cylinder(cx, cy, top, 1.35, 1.9, { top: 'dark', side: 'white' }, 1.2, 10);
      out.cylinder(cx, cy, top + 1.9, 1.0, 0.16, { top: 'steel', side: 'steel' }, 1.0, 8);
    }
    // A row of vents by the plant room, the stair's head with its door, and (on a tall one) a radome.
    for (let k = 0; k < 3; k++) {
      const vx = px + pw + 1.6, vy = py + 0.8 + k * 1.7;
      if (vx + 0.8 > x + w - 1) break;
      out.cylinder(vx, vy, top, 0.36, 0.7, 'metal', 0.36, 6);
      out.cylinder(vx, vy, top + 0.7, 0.62, 0.18, { top: 'steel', side: 'metal' }, 0.5, 6);
    }
    if (d >= 20) {
      out.box(px, py + pd + 1.2, top, 2.6, 3, 2.3, { top: 'roofmetal', side: 'white' });
      q.plate('door', 'y', px + 2.6, py + pd + 2, py + pd + 3.1, top, top + 2, 0.03);
    }
    if (H >= 40) {
      out.cylinder(px + 1.6, py + 1.6, top + 2.8, 1.0, 0.5, 'steel', 1.0, 8);
      out.blob(px + 1.6, py + 1.6, top + 4.2, 1.25, 1.25, 1.25, 'white', 2);
    }
    out.box(x + w - 3.4, y + 1.2, top, 2.2, 1.3, 1.1, { top: 'steel', side: 'hivis' });
    out.rod([x + w - 2.3, y + 1.85, top + 1.1], [x + w + 0.7, y + 1.85, top + 1.9], 0.08, 'steel', 4);
    out.rod([x + w - 1.4, y + 0.9, top + 0.12], [x + w - 1.4, y + d - 0.9, top + 0.12], 0.06, 'steel', 4);
    if (H >= 50) {
      // A mast, with a warning light at its tip.
      out.rod([px + pw * 0.7, py + pd * 0.5, top + 2.8], [px + pw * 0.7, py + pd * 0.5, top + 11], 0.14, 'steel', 5);
      out.cylinder(px + pw * 0.7, py + pd * 0.5, top + 11, 0.3, 0.6, 'lamp', 0.3, 6);
      // (Its stays, and two dishes on the plant room's roof.)
      for (const [dx, dy] of [[-2.2, -1.6], [2.2, -1.6], [0, 2.4]]) out.rod([px + pw * 0.7, py + pd * 0.5, top + 8.5], [px + pw * 0.7 + dx, py + pd * 0.5 + dy, top + 2.8], 0.03, 'steel', 3);
      for (const k of [0, 1]) {
        const cx = px + 1.4 + k * 2.2, cy = py + pd - 1.3;
        out.rod([cx, cy, top + 2.8], [cx, cy, top + 3.7], 0.07, 'steel', 4);
        put(out, DISH, cx, cy, top + 3.9, 1.5, 1.5, 0.45, { top: 'white', side: 'white' }, Math.PI / 4, -0.9);
      }
    }
  } else {
    // A lower office's roof: at the back the plant (air handlers, the stair's head with its door, a duct between
    // them); toward the street a terrace for the people who work there: a timber deck inside planters, a pergola
    // over a long table, parasols over two more; and beside it a patch of green roof with a path of slabs
    // across it and a roof light.
    airUnit(out, x + w - 7, y + 2.2, top);
    airUnit(out, x + w - 12, y + 2.2, top);
    out.box(x + 2, y + 1.8, top, 3.4, 3.8, 2.5, { top: 'roofmetal', side: 'white' });
    q.plate('door', 'x', y + 5.6, x + 3.1, x + 4.3, top, top + 2.05, 0.03);
    q.plate('door', 'y', x + 5.4, y + 2.4, y + 4.6, top + 0.5, top + 1.9, 0.03);
    out.box(x + 5.4, y + 2.6, top + 0.5, w - 17.6, 1.0, 0.8, 'metal');
    for (let sx = x + 8; sx < x + w - 13; sx += 4) q.box('steel', sx, y + 2.5, top, 0.3, 1.2, 0.5);
    const ty0 = y + Math.max(d * 0.56, d - 12), ty1 = y + d - 1.3, tx0 = x + w * 0.46, tx1 = x + w - 1.3;
    if (ty1 - ty0 > 5 && tx1 - tx0 > 10) {
      q.box('deck', tx0, ty0, top, tx1 - tx0, ty1 - ty0, 0.12);
      for (let u = tx0 + 1.1; u < tx1 - 0.3; u += 1.1) q.quad('trunk', [u - 0.07, ty0, top + 0.135], [u + 0.07, ty0, top + 0.135], [u + 0.07, ty1, top + 0.135], [u - 0.07, ty1, top + 0.135], [0, 0, 1]);
      // Planters round it (open toward the stair), each with its clipped green.
      out.box(tx0, ty1 - 1.1, top, tx1 - tx0, 1.1, 0.8, { top: 'bush', side: 'concrete' });
      out.box(tx1 - 1.1, ty0, top, 1.1, ty1 - ty0 - 1.1, 0.8, { top: 'bush', side: 'concrete' });
      out.box(tx0, ty0, top, 1.1, (ty1 - ty0) * 0.45, 0.8, { top: 'leaf2', side: 'concrete' });
      for (const [bx, by] of [[tx0 + 2.5, ty1 - 0.55], [(tx0 + tx1) / 2, ty1 - 0.55], [tx1 - 2.8, ty1 - 0.55], [tx1 - 0.55, ty0 + 2.2]]) out.blob(bx, by, top + 1.25, 0.8, 0.8, 0.7, 'leaf', 1);
      // The pergola: four posts, two beams, slats across; a long table and its benches under it.
      const gx0 = tx0 + 2.2, gx1 = gx0 + 6.2, gy0 = ty0 + 1.0, gy1 = Math.min(ty1 - 2, gy0 + 4.2), gz = top + 2.7;
      for (const px of [gx0, gx1 - 0.25]) for (const py of [gy0, gy1 - 0.25]) out.box(px, py, top + 0.12, 0.25, 0.25, 2.6, 'white');
      for (const py of [gy0 - 0.2, gy1 - 0.05]) out.box(gx0 - 0.5, py, gz, gx1 - gx0 + 1, 0.25, 0.28, 'white');
      for (let u = gx0 - 0.2; u < gx1; u += 0.75) q.box('pallet', u, gy0 - 0.5, gz + 0.28, 0.2, gy1 - gy0 + 1, 0.14);
      const my = (gy0 + gy1) / 2;
      q.box('white', gx0 + 1, my - 0.5, top + 0.85, gx1 - gx0 - 2, 1.0, 0.1);
      for (const u of [gx0 + 1.3, gx1 - 1.5]) q.box('steel', u, my - 0.35, top + 0.12, 0.2, 0.7, 0.73);
      for (const py of [my - 1.15, my + 0.75]) q.box('pallet', gx0 + 1.2, py, top + 0.5, gx1 - gx0 - 2.4, 0.4, 0.08);
      // Two round tables under parasols, stools round them.
      for (let i = 0; i < 2; i++) {
        const cx = gx1 + 2.6 + i * 4.3, cy = ty0 + 2.1 + (i % 2) * 1.6;
        if (cx + 1.8 > tx1 - 1.1) break;
        out.cylinder(cx, cy, top + 0.8, 0.75, 0.09, 'white', 0.75, 10);
        out.rod([cx, cy, top + 0.12], [cx, cy, top + 3.0], 0.06, 'steel', 4);
        out.cylinder(cx, cy, top + 2.5, 1.7, 0.6, i ? 'sun' : 'awning', 0.08, 8);
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.6; q.box(i ? 'awning' : 'sun', cx + Math.cos(a) * 1.15 - 0.22, cy + Math.sin(a) * 1.15 - 0.22, top + 0.12, 0.44, 0.44, 0.42); }
      }
      // The green roof beside it, a path of slabs across it, and a roof light.
      const gx = x + 1.6, gw = tx0 - 1.4 - gx, gyy = y + Math.max(d * 0.5, d - 13), gd = ty1 - gyy;
      if (gw > 5) {
        q.box('grass', gx, gyy, top, gw, gd, 0.14, 'grass');
        q.box('concrete', gx - 0.3, gyy - 0.3, top, gw + 0.6, 0.3, 0.2); q.box('concrete', gx - 0.3, gyy + gd, top, gw + 0.6, 0.3, 0.2);
        q.box('concrete', gx - 0.3, gyy, top, 0.3, gd, 0.2); q.box('concrete', gx + gw, gyy, top, 0.3, gd, 0.2);
        for (let sy = gyy + 0.5; sy < gyy + gd - 1; sy += 1.5) q.box('concrete', gx + gw * 0.62, sy, top + 0.1, 1.1, 1.1, 0.08);
        for (const [bx, by, r] of [[gx + gw * 0.2, gyy + gd * 0.3, 0.7], [gx + gw * 0.38, gyy + gd * 0.72, 0.55], [gx + gw * 0.85, gyy + gd * 0.4, 0.6]]) out.blob(bx, by, top + 0.3, r, r, r * 0.7, 'bush');
        for (let k = 0; k < 7; k++) q.tip(k % 2 ? 'flower' : 'hivis', gx + 0.8 + hash(k, x) * (gw * 0.5), gyy + 0.8 + hash(y, k) * (gd - 1.6), top + 0.14, 0.2, 0.3);
      }
    } else {
      q.box('white', x + w - 6.5, y + d - 5.5, top, 3, 3, 0.4);
      q.tip('sign', x + w - 5, y + d - 4, top + 0.4, 1.3, 0.7);
    }
  }
  q.into(out);
}

// Which offices are framed how, by where they stand (miniature.ts): your office in white ribbons, the
// customer's crowned tower a curtain wall, and its neighbours each a little different. Any other office
// takes one by chance.
const STYLES: Record<string, Style> = {
  '205,566': 'band', '252,578': 'grid',
  '420,262': 'grid', '456,268': 'fins', '358,270': 'band', '470,196': 'dark', '366,194': 'grid', '420,190': 'dark', '496,254': 'fins',
};
const ANY: Style[] = ['grid', 'band', 'dark', 'fins'];
const styleFor = (x: number, y: number): Style => STYLES[`${x},${y}`] ?? ANY[Math.floor(hash(x, y) * ANY.length)];
// Towers whose upper floors step back from the two seen faces, leaving a terrace: how high the step is, and
// how far back.
const SETBACKS: Record<string, { at: number; by: number }> = {
  '470,196': { at: 34, by: 6 },
  '366,194': { at: 28, by: 7 },
};

export const building: Drawer = (tag, boxes, out) => {
  const base = boxes[0];
  const { x, y } = tag, w = tag.w ?? base.w, d = tag.d ?? base.d, h = tag.h ?? base.h, every = tag.every ?? 6;
  const crown = tag.crown as MaterialName | undefined;
  if (every >= 20 && d >= 18) warehouse(out, x, y, w, d, h);
  // (A long, narrow building on the flat is the airfield's terminal: glazed, like an office.)
  else if (every >= 20) officeBlock(out, x, y, w, d, h, 'grid');
  else if (townBuilding(out, x, y, w, d, h)) return;
  else {
    const style = styleFor(x, y), step = SETBACKS[`${x},${y}`];
    if (!step) officeBlock(out, x, y, w, d, h, style, { crown, shop: h <= 12 });
    else {
      officeBlock(out, x, y, w, d, step.at, style, { terrace: true });
      officeBlock(out, x + 1, y + 1, w - 1 - step.by, d - 1 - step.by, h - step.at, style, { z0: step.at, lobby: false, crown });
    }
  }
};

// — houses —

// A pitched roof over walls `span` across and `len` long, the walls' tops at `z`: the gables in the walls'
// colour, two slopes of roofing with a white edge, overhanging all round.
export function pitched(out: Shapes, cx: number, cy: number, z: number, span: number, len: number, rise: number, alongX: boolean, wall: MaterialName, roof: MaterialName) {
  const OV = 0.6, T = 0.32, a = span / 2;
  const yaw = alongX ? Math.PI / 2 : 0;
  // (The gables stand a hair inside the slopes, so that the two never fight over one surface.)
  put(out, GABLE, cx, cy, z, span - 0.12, rise - 0.1, len, wall, yaw);
  const th = Math.atan2(rise, a), tan = rise / a;
  const es = a + OV, ev = z - OV * tan;
  const ls = Math.hypot(es, z + rise - ev) + T * tan;
  for (const sgn of [1, -1]) {
    const ms = (es / 2) * sgn + Math.sin(th) * (T / 2) * sgn, mv = (ev + z + rise) / 2 + Math.cos(th) * (T / 2);
    if (alongX) put(out, SLAB, cx, cy + ms, mv, len + 2 * OV, T, ls, { top: roof, side: 'white' }, 0, sgn * th);
    else put(out, SLAB, cx + ms, cy, mv, ls, T, len + 2 * OV, { top: roof, side: 'white' }, 0, 0, -sgn * th);
  }
  return { th };
}

// A window on a face, with a white sill under it.
export function window(out: Shapes, f: Face, u: number, z: number, w = 1.8, h = 2) {
  fb(out, f, u, w, z, h, -0.05, 0.1, 'window');
  fb(out, f, u - 0.2, w + 0.4, z - 0.3, 0.3, -0.05, 0.3, 'white');
}

// — the fuel island's canopy —

// A filling station's canopy: a deep fascia in the box's colour with a white lip under it and a lit band round
// it (a light line by day, glowing by night), a white soffit, and on top, inside a white coping, profiled
// roofing in the box's top colour falling to a gutter along its middle, with its outlets. Over the two seen
// faces the brand's mark stands on a raised panel; and each column has a concrete foot with a hi-vis band and
// a collar under the soffit.
export const canopy: Drawer = (tag, boxes, out) => {
  const b: Box = boxes[0];
  const side = b.mat as MaterialName, top = (b.top ?? b.mat) as MaterialName;
  const q = new Quads();
  const { x, y, z, w, d, h } = b, H = z + h;
  out.box(x, y, z + 0.25, w - 0.06, d - 0.06, h - 0.25, { top, side }, 0.12);
  out.box(x + 0.5, y + 0.5, z, w - 1, d - 1, 0.3, 'white');
  coping(out, x, y, w, d, H, 'white', 0.6, 0.45);
  const front = frontOf(x, y, w, d), sideF = sideOf(x, y, w, d);
  for (const f of [front, sideF]) {
    fb(out, f, f.u0 + 0.4, f.len - 0.8, z + 0.78, 0.42, -0.1, 0.03, 'brandlight');
    fb(out, f, f.u0, f.len, z + 0.2, 0.24, -0.1, 0.06, 'white');
  }
  // The roofing: ribs running down to the gutter from either side, each with a lit side and a shaded one.
  const gy = y + d / 2, PITCH = 1.7, RW = 1.0, RH = 0.13;
  for (const [y0, y1] of [[y + 0.75, gy - 0.9], [gy + 0.9, y + d - 0.75]]) {
    for (let u = x + 1.5; u < x + w - 1.2; u += PITCH) {
      const a0 = u - RW / 2, a1 = u - RW / 6, a2 = u + RW / 6, a3 = u + RW / 2, zt = H + RH;
      q.quad(top, [a1, y0, zt], [a2, y0, zt], [a2, y1, zt], [a1, y1, zt], [0, 0, 1]);
      q.quad(top, [a0, y0, H], [a1, y0, zt], [a1, y1, zt], [a0, y1, H], [-1, 0, 1]);
      q.quad(top, [a2, y0, zt], [a3, y0, H], [a3, y1, H], [a2, y1, zt], [1, 0, 1]);
      q.quad(top, [a0, y1, H], [a3, y1, H], [a2, y1, zt], [a1, y1, zt], [0, 1, 0]);
    }
  }
  q.box('roofmetal', x + 0.7, gy - 0.6, H, w - 1.4, 1.2, 0.05);
  for (const u of [x + w * 0.25, x + w * 0.75]) out.cylinder(u, gy, H + 0.05, 0.42, 0.14, { top: 'dark', side: 'steel' }, 0.42, 8);
  // The mark, on a panel standing over the fascia: toward the street and toward the road.
  const ph = 3.4, pw = 9;
  out.box(x + w / 2 - pw / 2, y + d - 0.5, H - 0.2, pw, 0.5, ph, 'wine', 0.1);
  brandMark(out, new Matrix4().makeTranslation(x + w / 2, H - 0.2 + ph / 2, y + d + 0.06), ph * 0.62, 'white', 'sun', 0.1);
  out.box(x + w - 0.5, y + d / 2 - pw / 2, H - 0.2, 0.5, pw, ph, 'wine', 0.1);
  brandMark(out, new Matrix4().makeRotationY(Math.PI / 2).setPosition(x + w + 0.06, H - 0.2 + ph / 2, y + d / 2), ph * 0.62, 'white', 'sun', 0.1);
  // The columns' feet and collars (the columns themselves are the world's: miniature.ts).
  if (tag.w && tag.d) {
    for (const cx of [x + 3, x + w - 3]) for (const cy of [y + 3, y + d - 3]) {
      out.box(cx - 0.5, cy - 0.5, 0, 2.2, 2.2, 1.1, 'concrete', 0.14);
      q.plate('hivis', 'x', cy + 1.7, cx - 0.5, cx + 1.7, 0.5, 0.86, 0.01);
      q.plate('hivis', 'y', cx + 1.7, cy - 0.5, cy + 1.7, 0.5, 0.86, 0.01);
      out.box(cx - 0.25, cy - 0.25, z - 0.9, 1.7, 1.7, 0.9, 'wine', 0.08);
    }
  }
  q.into(out);
};

// — the campsite's tents —

// Ridge tents and domes in the tag's colour, each with a dark door at its front.
export const tent: Drawer = (tag, _boxes, out) => {
  // (A tent the world's model paints 'glass' is a coral one: canvas, never a lit window.)
  const { x, y } = tag, c: MaterialName = tag.mat === 'glass' ? 'awning' : ((tag.mat ?? 'wine') as MaterialName);
  const cx = x + 3, cy = y + 3;
  if (hash(x, y) < 0.5) {
    put(out, GABLE, cx, cy, 0, 5.4, 3.4, 6, c, 0);
    put(out, GABLE, cx, y + 6.02, 0, 2.2, 2.3, 0.1, 'dark', 0);
    out.rod([cx, y - 0.5, 3.35], [cx, y + 6.5, 3.35], 0.07, 'metal', 4);
  } else {
    out.blob(cx, cy, 0, 3, 3, 3.3, c, 1);
    put(out, GABLE, cx + 0.4, y + 5.6, 0, 2.2, 2.2, 1.0, 'dark', 0);
  }
};

// — street lamps —

// A slender pole on a concrete foot, an arm reaching out over the road (as its boxes show), and a lamp head
// whose sides glow by night.
export const lamp: Drawer = (tag, boxes, out) => {
  const { x, y } = tag;
  const head = boxes[2] ?? boxes[0];
  const hx = head.x + head.w / 2, hy = head.y + head.d / 2;
  const alongX = Math.abs(hx - x) > Math.abs(hy - y);
  out.cylinder(x, y, 0, 0.42, 0.5, 'concrete', 0.34, 6);
  out.cylinder(x, y, 0.5, 0.19, 8.9, 'steel', 0.12, 6);
  out.rod([x, y, 9.15], [hx, hy, 9.45], 0.09, 'steel', 5);
  const lw = alongX ? 1.9 : 0.8, ld = alongX ? 0.8 : 1.9;
  out.box(hx - lw / 2, hy - ld / 2, 9.1, lw, ld, 0.4, { top: 'steel', side: 'lamp' });
};
