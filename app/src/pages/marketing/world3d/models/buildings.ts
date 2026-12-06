// Buildings and what stands by the road: warehouses, offices and towers ('building'), houses ('house'), the
// fuel island's canopy ('canopy'), the campsite's tents ('tent') and the street lamps ('lamp'). Each is drawn
// from its tag (where it stands and how it is made: miniature.ts) and its boxes, as a model maker would build
// it: clad walls, roller doors and roof lights on a warehouse, a glazed grid of floors on an office, a pitched
// roof on a house. Everything stays on the thing's own footprint and at its own height.
//
// Only the two faces the camera sees (toward +x and toward +y: the world is always seen from that corner) are
// detailed; the other two are plain walls, which only ever show as a shadow.
import { BoxGeometry, BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Box } from '../../miniature';
import type { Paint, Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import type { Drawer } from './common';
import { brandMark } from './vehicles';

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

// A warehouse's flat roof: a grey membrane, darker than the walls, so the roof lights stand out on it.
const ROOF: MaterialName = 'tarmac2';

// The loading docks the world puts at a warehouse's front (miniature.ts: the dark door boxes it stands along
// the +y face, and a canopy where it has one), by where the warehouse stands. Each door's left edge along x,
// how wide and how tall it is; whether the world already gives the docks a canopy; and the cladding's colour.
interface Docks { at: number[]; w: number; h: number; canopy: boolean; clad: MaterialName }
const DOCKS: Record<string, Docks> = {
  '636,652': { at: [642, 652, 662, 672], w: 6, h: 7, canopy: false, clad: 'white' },                 // the cold store
  '550,236': { at: [556, 569, 582, 595, 608, 621, 634], w: 7, h: 7.5, canopy: true, clad: 'wall3' }, // Reno
  '452,664': { at: [462], w: 16, h: 8, canopy: false, clad: 'wall2' },                                // the yard's shop
};

// A distribution centre: walls of profiled steel on a concrete plinth, a fascia in the brand's teal round the
// top (on the dock side a deep band of it, over the docks' canopy), roller doors with dark seals along the
// dock side, an office corner glazed in two rows, and on the flat roof long rows of roof lights (lit from
// inside by night) and air handlers.
function warehouse(out: Shapes, x: number, y: number, w: number, d: number, h: number) {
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
      // The roller door, rolled up by `open`, the lines of its slats, a window band.
      const ph = dh - sill - open;
      if (ph > 0.05) {
        out.box(a, yd - 0.12, sill + open, dw, 0.12, ph, 'dockdoor');
        for (let k = 1; k <= 3; k++) out.box(a, yd, sill + open + (ph * k) / 4 - 0.05, dw, 0.05, 0.1, 'steel');
      }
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
    if (!dock.canopy) {
      // A canopy over the doors, on two ties back to the wall.
      const c0 = Math.min(...dock.at) - 2, c1 = Math.max(...dock.at) + dock.w + 2, cz = dock.h + 1.3;
      fb(out, front, c0, c1 - c0, cz, 0.45, 0, 2.6, { top: 'roofmetal', side: 'wine' }, 0.12);
      for (const u of [c0 + 1, c1 - 1]) out.rod([u, front.plane, cz + 2.4], [u, front.plane + 2.4, cz + 0.45], 0.08, 'steel', 4);
    }
  }

  // On the roof: rows of roof lights, in lengths, and air handlers at the back.
  const fr = d >= 40 ? [0.42, 0.62, 0.82] : [0.5, 0.78];
  for (const f of fr) {
    const ry = y + d * f, x0 = x + 5, x1 = x + w - 5, n = Math.max(1, Math.round((x1 - x0) / 28));
    const piece = (x1 - x0 - (n - 1) * 1.6) / n;
    for (let i = 0; i < n; i++) {
      const px = x0 + i * (piece + 1.6);
      out.box(px, ry - 1.2, h, piece, 2.4, 0.35, 'white');
      put(out, GABLE, px + piece / 2, ry, h + 0.35, 2.0, 0.85, piece - 0.3, 'sign', Math.PI / 2);
    }
  }
  airUnit(out, x + w - 7, y + 2.5, h);
  airUnit(out, x + 4, y + 2.5, h);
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
interface Block { z0?: number; lobby?: boolean; terrace?: boolean; crown?: MaterialName }
function officeBlock(out: Shapes, x: number, y: number, w: number, d: number, h: number, style: Style, o: Block = {}) {
  const z0 = o.z0 ?? 0, crown = o.crown, CORNICE = 1.0, IN = 0.6;
  const LOBBY = o.lobby === false ? 0 : h >= 14 ? 4.6 : 3.4;
  const H = z0 + h, top = H + (crown ? 3 : 0);
  const faces = [frontOf(x, y, w, d), sideOf(x, y, w, d)];
  const base = z0 + LOBBY, span = h - CORNICE - LOBBY;
  const n = Math.max(1, Math.round(span / 3.4)), s = span / n;
  const bay = style === 'fins' ? 3 : style === 'grid' ? 2.2 : 2.6;
  // (Where each floor's windows start, above its slab or spandrel; the first floor over a lobby, higher.)
  const sill = (k: number) => base + k * s + (k === 0 && LOBBY ? 0.8 : SPANDREL[style] ? s * SPANDREL[style] : 0.42);

  // The body: the floors' core, and the lobby's glass, set back further, lit by night.
  out.box(x, y, base, w - IN, d - IN, span, 'white');
  if (LOBBY) out.box(x, y, z0, w - 1.8, d - 1.8, LOBBY, { top: 'white', side: 'window' });
  out.box(x, y, H - CORNICE, w, d, CORNICE, { top: 'roof', side: 'white' });
  if (crown) {
    out.box(x, y, H, w, d, 3, crown, 0.3);
    for (const f of faces) fb(out, f, f.u0 + 1.2, f.len - 2.4, H + 1.1, 0.8, -0.2, 0.05, 'sun');
  }
  coping(out, x, y, w, d, top, 'white', 0.5, o.terrace ? 0.9 : 0.5);

  for (const f of faces) {
    const u0 = f.u0, u1 = f.u0 + f.len;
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
    // Corner piers.
    fb(out, f, u0, 1.0, z0, h - CORNICE, -IN, 0, 'white');
    fb(out, f, u1 - 1.0, 1.0, z0, h - CORNICE, -IN, 0, 'white');
    // Rooms with the lights off: a bay or two dark, on a floor here and there (the night's glow varies the rest
    // by floor and bay: scene.ts), so a lit tower reads as clean ribbons of floors, not a patchwork. (By day the
    // same glass as the rest: 'glassoff'.)
    for (let k = 0; k < n; k++) {
      const r = hash(u0 + k * 3.1, f.plane + k + z0);
      if (r > 0.18) continue;
      const bays = 1 + Math.floor(hash(k, u0) * 2), at = Math.floor(r * 55) % Math.max(1, m - bays);
      const z = sill(k);
      fb(out, f, u0 + 1 + at * step + 0.15, bays * step - 0.3, z, base + (k + 1) * s - z, -0.33, -0.3, 'glassoff');
    }
    // The lobby's columns, out at the line of the floors above.
    if (LOBBY) {
      const cols = Math.max(2, Math.round(f.len / 5));
      for (let i = 1; i < cols; i++) fb(out, f, u0 + (i * f.len) / cols - 0.3, 0.6, z0, LOBBY, -0.9, -0.3, 'white');
    }
  }
  // The entrance: a canopy over the door in the middle of the front.
  if (LOBBY) fb(out, faces[0], x + w / 2 - 3, 6, z0 + LOBBY - 1.0, 0.35, -1.8, -0.05, { top: 'white', side: 'wine' });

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
    if (H >= 50) {
      // A mast, with a warning light at its tip.
      out.rod([px + pw * 0.7, py + pd * 0.5, top + 2.8], [px + pw * 0.7, py + pd * 0.5, top + 11], 0.14, 'steel', 5);
      out.cylinder(px + pw * 0.7, py + pd * 0.5, top + 11, 0.3, 0.6, 'lamp', 0.3, 6);
    }
  } else {
    airUnit(out, x + w - 7, y + 2.5, top);
    airUnit(out, x + 2.5, y + 2.5, top);
  }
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
  else {
    const style = styleFor(x, y), step = SETBACKS[`${x},${y}`];
    if (!step) officeBlock(out, x, y, w, d, h, style, { crown });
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

const WALLS: MaterialName[] = ['white', 'wall2', 'wall3'];

// A house: walls, a pitched roof in the tag's colour (its ridge along the house, or across it on some), a
// front door with a step, windows that light up by night, and a chimney.
export const house: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, W = 12, D = 10, HW = 5.4, RISE = 3.4;
  // (A roof painted 'glass' by the world's model is a slate-blue one, so that by night it does not light up.)
  const roof: MaterialName = tag.mat === 'glass' ? 'panel' : ((tag.mat ?? 'roof') as MaterialName);
  const r = hash(x, y);
  const wall = WALLS[Math.floor(r * 3) % 3];
  const alongX = r < 0.7;
  // (Square-edged walls, so that the gables meet them without a seam.)
  out.box(x, y, 0, W, D, HW, { top: 'white', side: wall });
  pitched(out, x + W / 2, y + D / 2, HW, alongX ? D : W, alongX ? W : D, RISE, alongX, wall, roof);
  const front = frontOf(x, y, W, D), side = sideOf(x, y, W, D);
  // The door, in a brand colour unless the roof already is one.
  const door: MaterialName = roof === 'wine' ? 'pallet' : roof === 'roof' ? 'wine' : 'door';
  fb(out, front, x + 5.1, 1.8, 0, 3.6, -0.05, 0.12, door);
  fb(out, front, x + 4.7, 2.6, 0, 0.35, 0, 0.9, 'concrete');
  window(out, front, x + 1.8, 1.8);
  window(out, front, x + 8.4, 1.8);
  window(out, side, y + 1.6, 1.8);
  window(out, side, y + 6.6, 1.8);
  // A small window up in the gable that faces the camera.
  if (alongX) fb(out, side, y + D / 2 - 0.6, 1.2, HW + 0.5, 1.2, -0.05, 0.1, 'window');
  else fb(out, front, x + W / 2 - 0.6, 1.2, HW + 0.5, 1.2, -0.05, 0.1, 'window');
  // The chimney, on the back slope, standing clear of the ridge.
  const cx = alongX ? x + W * 0.72 : x + 2.2, cy = alongX ? y + 2.2 : y + D * 0.3;
  out.box(cx, cy, HW, 1.2, 1.2, RISE + 1.4, { top: 'dark', side: 'concrete' });
  out.box(cx - 0.15, cy - 0.15, HW + RISE + 1.4, 1.5, 1.5, 0.3, 'concrete');
};

// — the fuel island's canopy —

// A deep fascia in the box's colour with a lit band round it (a light line by day, glowing by night, as a
// filling station's canopy has), a white soffit under it, the roof in the box's top colour inside a white
// coping.
export const canopy: Drawer = (_tag, boxes, out) => {
  const b: Box = boxes[0];
  const side = b.mat as MaterialName, top = (b.top ?? b.mat) as MaterialName;
  out.box(b.x, b.y, b.z + 0.25, b.w - 0.06, b.d - 0.06, b.h - 0.25, { top, side }, 0.3);
  out.box(b.x + 0.5, b.y + 0.5, b.z, b.w - 1, b.d - 1, 0.3, 'white');
  coping(out, b.x, b.y, b.w, b.d, b.z + b.h, 'white', 0.45, 0.3);
  const front = frontOf(b.x, b.y, b.w, b.d), sideF = sideOf(b.x, b.y, b.w, b.d);
  fb(out, front, b.x + 0.4, b.w - 0.8, b.z + 0.75, 0.42, -0.1, 0.02, 'brandlight');
  fb(out, sideF, b.y + 0.4, b.d - 0.8, b.z + 0.75, 0.42, -0.1, 0.02, 'brandlight');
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
