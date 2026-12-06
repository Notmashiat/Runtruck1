// The last of the world's things that its model has only as boxes, each drawn as what it is: your office's sign
// on its roof ('roofsign') and the glazed porch at its door ('porch'); a stack of freight on pallets ('crates');
// a plant room on a warehouse's roof ('plant'); the observatory on its hill ('observatory'); the airfield's
// control tower ('tower') and hangars ('hangar'); the radio mast ('mast'). Each keeps to its own boxes'
// footprint and height, and stands on the ground (or on what its boxes stand on).
import { Matrix4 } from 'three';
import type { Box } from '../../miniature';
import { Shapes, type Paint } from '../geometry';
import type { MaterialName } from '../palette';
import { airUnit, fb, frontOf, sideOf } from './buildings';
import type { Drawer } from './common';
import { profile, revolve, runY, turned } from './landmarks';
import { cartons, pallet, brandMark } from './vehicles';

const m = new Matrix4();

// Your office's sign up on its roof, facing the street: a teal board with the brand's mark, a mint line along
// its foot, on steel struts braced back to the roof, and a row of little lamps over it that light it by night.
export const roofsign: Drawer = (_tag, boxes, out) => {
  const b = boxes.reduce((a, c) => (c.h > a.h ? c : a));
  const x = b.x, w = b.w, z = b.z, H = b.h, y = b.y + b.d - 0.6;
  const lift = 1.0, bh = H - lift;
  // The struts: an upright behind the board and a brace back to the roof, every few units.
  const n = Math.max(2, Math.round(w / 6));
  for (let k = 0; k <= n; k++) {
    const sx = x + 0.8 + (k * (w - 1.6)) / n;
    out.box(sx - 0.12, y - 0.3, z, 0.24, 0.24, H - 0.2, 'steel');
    out.rod([sx, y - 0.2, z + H * 0.75], [sx, y - 2.4, z], 0.09, 'steel', 4);
  }
  out.box(x, y, z + lift, w, 0.45, bh, { top: 'white', side: 'wine' }, 0.06);
  fb(out, frontOf(x, y, w, 0.45), x + 0.15, w - 0.3, z + lift + 0.25, 0.4, -0.02, 0.03, 'sun');
  const mh = bh * 0.62;
  brandMark(out, m.makeTranslation(x + 1.4 + mh * 0.6, z + lift + bh * 0.55, y + 0.45 + 0.07), mh, 'white', 'sun', 0.08);
  // (A plain white bar where a name would be: no lettering.)
  fb(out, frontOf(x, y, w, 0.45), x + 2.6 + mh * 1.2, w - 4.2 - mh * 1.2, z + lift + bh * 0.42, bh * 0.26, -0.02, 0.04, 'white');
  // The lamps over it, on short arms.
  for (let k = 0; k < 4; k++) {
    const lx = x + w * (0.14 + k * 0.24);
    out.rod([lx, y + 0.3, z + H], [lx, y + 1.0, z + H + 0.25], 0.05, 'steel', 3);
    out.box(lx - 0.25, y + 0.85, z + H + 0.1, 0.5, 0.35, 0.22, { top: 'steel', side: 'steel', bottom: 'lamp' });
  }
};

// Your office's porch: a mint frame standing out from the door, its roof a slab with a white edge, glass doors
// between its sides (lit by night), a mat at its foot.
export const porch: Drawer = (_tag, boxes, out) => {
  const b = boxes[0];
  const x = b.x, y = b.y, w = b.w, d = b.d, H = b.h;
  for (const sx of [x, x + w - 0.45]) out.box(sx, y, 0, 0.45, d, H - 0.5, 'sun', 0.05);
  out.box(x - 0.2, y - 0.2, H - 0.5, w + 0.4, d + 0.4, 0.5, { top: 'white', side: 'sun' }, 0.08);
  fb(out, frontOf(x - 0.2, y - 0.2, w + 0.4, d + 0.4), x - 0.1, w + 0.2, H - 0.42, 0.12, -0.02, 0.02, 'white');
  // The glass doors, set back between the sides, in their frames.
  fb(out, frontOf(x, y, w, 0.3), x + 0.45, w - 0.9, 0, H - 0.5, -0.06, 0, 'window');
  for (const u of [x + 0.45, x + w / 2 - 0.08, x + w - 0.6]) fb(out, frontOf(x, y, w, 0.3), u, 0.15, 0, H - 0.5, -0.06, 0.04, 'white');
  out.box(x + 1.5, y + 0.4, 0, w - 3, d - 0.6, 0.04, 'dark');
};

// Freight waiting by a dock, on pallets: a pallet under each box, cartons in layers on it (each layer's cartons
// two by two), a strap over the top.
export const crates: Drawer = (_tag, boxes, out) => {
  for (const b of boxes) {
    const s = new Matrix4().makeTranslation(b.x + b.w / 2, b.z, b.y + b.d / 2);
    const sh = new Shapes();
    pallet(sh, -b.w / 2, -b.d / 2, 0, b.w, b.d);
    const layers = Math.max(1, Math.round((b.h - 0.35) / 1.0));
    cartons(sh, -b.w / 2 + 0.1, -b.d / 2 + 0.1, 0.35, b.w - 0.2, 2, layers, (b.h - 0.35) / layers);
    sh.into(out, s);
    // (The strap over the top, unless another pallet stands on it.)
    const under = boxes.some((o) => o !== b && Math.abs(o.z - (b.z + b.h)) < 0.01 && o.x < b.x + b.w && o.x + o.w > b.x && o.y < b.y + b.d && o.y + o.d > b.y);
    if (!under) out.box(b.x + b.w / 2 - 0.1, b.y + 0.07, b.z + 0.35, 0.2, b.d - 0.14, b.h - 0.33, 'white');
  }
};

// A plant room on a flat roof: a casing with louvres along its seen sides, a door, and fans on top.
export const plant: Drawer = (_tag, boxes, out) => {
  for (const b of boxes) {
    const ch = b.h - 0.8;
    out.box(b.x, b.y, b.z, b.w, b.d, ch, { top: 'roofmetal', side: 'wall2' });
    const f = frontOf(b.x, b.y, b.w, b.d), s = sideOf(b.x, b.y, b.w, b.d);
    for (let k = 0; k < 3; k++) fb(out, f, b.x + 0.6, b.w * 0.55, b.z + 0.5 + k * 0.42, 0.14, -0.02, 0.06, 'steel');
    fb(out, f, b.x + b.w * 0.7, 1.1, b.z, ch - 0.3, -0.02, 0.05, 'door');
    for (let k = 0; k < 3; k++) fb(out, s, b.y + 0.6, b.d - 1.2, b.z + 0.5 + k * 0.42, 0.14, -0.02, 0.06, 'steel');
    airUnit(out, b.x + 0.6, b.y + 0.8, b.z + ch, Math.min(3.6, b.w - 1.2), Math.min(2.6, b.d - 1.6));
  }
};

// The observatory on its hill: a white drum under a dome of steel with its shutter, toward the sky the camera
// sees; a low wing beside it with a door and windows; a mast with a light.
export const observatory: Drawer = (tag, boxes, out) => {
  const base = boxes.reduce((a, c) => (c.w > a.w ? c : a));
  const z = base.z, cx = tag.x, cy = tag.y, R = 7.2, H = 6.2;
  // The wing: a low block toward the camera's left, its door on the front.
  const wx = cx - 12, wy = cy - 4, ww = 8, wd = 10, wh = 4;
  out.box(wx, wy, z, ww, wd, wh, { top: 'roof', side: 'white' });
  fb(out, frontOf(wx, wy, ww, wd), wx + 1.2, 1.8, z, 3.2, -0.04, 0.08, 'door');
  fb(out, frontOf(wx, wy, ww, wd), wx + 4.4, 2.6, z + 1.5, 1.6, -0.04, 0.06, 'window');
  // The drum, its plinth and the ring the dome turns on.
  out.cylinder(cx, cy, z, R + 0.5, 0.8, 'concrete', R + 0.5, 24);
  out.cylinder(cx, cy, z + 0.8, R, H - 0.8, 'white', R, 24);
  turned(out, revolve([[R + 0.25, 0], [R + 0.25, 0.35]], 24), cx, cy, z + H - 0.35, 'steel');
  // The dome, and its shutter: a dark slot from its crown down toward the camera, its two leaves either side.
  const rings: number[][] = [];
  for (let i = 0; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2); rings.push([R * Math.cos(t), R * Math.sin(t)]); }
  rings.push([0, R]);
  turned(out, revolve(rings, 24), cx, cy, z + H, 'roofmetal');
  const a = Math.PI / 4;
  for (let i = 1; i < 8; i++) {
    const t0 = ((i - 0.5) / 8) * (Math.PI / 2), t1 = ((i + 0.5) / 8) * (Math.PI / 2);
    const r0 = R + 0.03, p0: [number, number, number] = [cx + Math.cos(a) * r0 * Math.cos(t0), cy + Math.sin(a) * r0 * Math.cos(t0), z + H + r0 * Math.sin(t0)];
    const p1: [number, number, number] = [cx + Math.cos(a) * r0 * Math.cos(t1), cy + Math.sin(a) * r0 * Math.cos(t1), z + H + r0 * Math.sin(t1)];
    out.rod(p0, p1, 0.8, { top: 'dark', side: 'dark' }, 6);
  }
  // The mast on the wing, and its light.
  out.cylinder(wx + 1.2, wy + 1.2, z + wh, 0.15, 7, 'steel', 0.08, 5);
  out.cylinder(wx + 1.2, wy + 1.2, z + wh + 7, 0.3, 0.45, 'lamp', 0.3, 6);
};

// The airfield's control tower: a shaft with a slot of windows up its seen faces and a door at its foot; the cab
// on top, eight sides of glass (lit by night) between slim frames, on a deck with a rail round it; a roof with a
// rim, aerials and a beacon.
export const tower: Drawer = (_tag, boxes, out) => {
  const [shaft, cab, roof] = [...boxes].sort((p, q) => p.z - q.z);
  const x = shaft.x, y = shaft.y, w = shaft.w, H = cab.z;
  out.box(x, y, 0, w, shaft.d, H, { top: 'roof', side: 'white' });
  for (const f of [frontOf(x, y, w, shaft.d), sideOf(x, y, w, shaft.d)]) {
    fb(out, f, f.u0 + f.len / 2 - 0.5, 1.0, 4, H - 6, -0.04, 0.05, 'window');
    fb(out, f, f.u0 + 0.3, 0.4, 0, H, -0.04, 0.12, 'concrete');
    fb(out, f, f.u0 + f.len - 0.7, 0.4, 0, H, -0.04, 0.12, 'concrete');
  }
  fb(out, frontOf(x, y, w, shaft.d), x + w / 2 - 1, 2, 0, 3.4, -0.04, 0.1, 'door');
  const cx = cab.x + cab.w / 2, cy = cab.y + cab.d / 2, R = cab.w / 2, ch = cab.h;
  // The deck under the cab, a little wider, and its rail.
  out.cylinder(cx, cy, H, R + 0.6, 0.5, { top: 'concrete', side: 'white' }, R + 0.6, 8);
  turned(out, revolve([[R + 0.55, 0], [R + 0.55, 0.08]], 8, 2, Math.PI / 8), cx, cy, H + 1.4, 'steel');
  for (let k = 0; k < 8; k++) {
    const t = Math.PI / 8 + (k / 8) * Math.PI * 2;
    if (Math.cos(t) + Math.sin(t) < -0.3) continue;
    out.box(cx + Math.cos(t) * (R + 0.55) - 0.04, cy + Math.sin(t) * (R + 0.55) - 0.04, H + 0.5, 0.08, 0.08, 0.95, 'steel');
  }
  // The cab: glass leaning out a little toward its top, slim frames at its eight corners.
  turned(out, revolve([[R - 0.6, 0], [R - 0.2, ch - 0.3]], 8, 2, Math.PI / 8), cx, cy, H + 0.5, 'window');
  for (let k = 0; k < 8; k++) {
    const t = Math.PI / 8 + (k / 8) * Math.PI * 2;
    out.rod([cx + Math.cos(t) * (R - 0.58), cy + Math.sin(t) * (R - 0.58), H + 0.5], [cx + Math.cos(t) * (R - 0.18), cy + Math.sin(t) * (R - 0.18), H + 0.2 + ch], 0.1, 'white', 4);
  }
  // The roof, overhanging, with its rim; aerials and the beacon.
  const rz = roof ? roof.z : H + 0.5 + ch - 0.3;
  out.cylinder(cx, cy, rz - 0.3, R + 0.5, 0.6, { top: 'roof', side: 'white' }, R + 0.3, 8);
  out.cylinder(cx, cy, rz + 0.3, 1.2, 0.6, 'steel', 1.0, 8);
  out.rod([cx + 1.5, cy - 1.0, rz + 0.3], [cx + 1.5, cy - 1.0, rz + 4.5], 0.08, 'steel', 4);
  out.rod([cx - 1.4, cy + 1.2, rz + 0.3], [cx - 1.4, cy + 1.2, rz + 3.0], 0.06, 'steel', 4);
  out.cylinder(cx, cy, rz + 0.9, 0.35, 0.5, 'lamp', 0.3, 6);
};

// A hangar: walls to the eaves, a barrel roof spanning across it, its great doors across the front in panels
// that slide, a band of windows high along its side.
const HANGAR_WALL: Record<string, MaterialName> = { roof: 'wall2', panel: 'wine', white: 'white' };
export const hangar: Drawer = (_tag, boxes, out) => {
  const body = boxes.reduce((a, c) => (c.w * c.d > a.w * a.d ? c : a));
  const door = boxes.find((b) => b !== body);
  const { x, y, w, d, h } = body;
  const wall = HANGAR_WALL[body.mat] ?? 'wall2';
  const eave = h * 0.68, rise = h - eave;
  out.box(x, y, 0, w, d, eave, { top: 'roof', side: wall });
  // The roof: a shallow arch across x, run along y, a little over the walls.
  const pts: number[] = [];
  const half = w / 2 + 0.3, n = 12;
  for (let i = 0; i <= n; i++) {
    const t = -1 + (2 * i) / n;
    pts.push(t * half, eave - 0.15 + rise * (1 - t * t));
  }
  for (let i = n; i >= 0; i--) {
    const t = -1 + (2 * i) / n;
    pts.push(t * (half - 0.3), eave - 0.4 + (rise - 0.25) * (1 - t * t));
  }
  runY(out, profile(pts), x + w / 2, y - 0.3, 0, d + 0.6, { top: 'roofmetal', side: 'white' });
  // The arch's end over the doors, closed.
  runY(out, profile(Array.from({ length: n + 1 }, (_, i) => { const t = -1 + (2 * i) / n; return [t * (w / 2), eave - 0.2 + (rise - 0.35) * (1 - t * t)]; }).flat()), x + w / 2, y + d - 0.4, 0, 0.35, wall);
  // The doors: panels the height of the door, a line between each, a track over them.
  const f = frontOf(x, y, w, d);
  const dx = door ? door.x : x + 2, dw = door ? door.w : w - 4, dh = door ? door.h : eave - 1;
  const panels = Math.max(3, Math.round(dw / 4.2));
  fb(out, f, dx - 0.3, dw + 0.6, dh, 0.6, -0.05, 0.25, 'steel');
  for (let k = 0; k < panels; k++) {
    const u = dx + (k * dw) / panels;
    fb(out, f, u + 0.06, dw / panels - 0.12, 0, dh, -0.05, 0.08 + (k % 2) * 0.08, 'dockdoor');
    fb(out, f, u + dw / panels / 2 - 0.08, 0.16, 0.3, dh - 0.6, 0, 0.12 + (k % 2) * 0.08, 'steel');
  }
  // Windows high along the side.
  const s = sideOf(x, y, w, d);
  for (let u = y + 1.2; u < y + d - 2; u += 3.2) fb(out, s, u, 2.4, eave - 2.6, 1.6, -0.04, 0.06, 'window');
};

// The radio mast: a lattice of three legs narrowing to its top, braced across in each section, in bands of
// the brand's teal and white; a platform near the top, aerials, and the warning light at its tip.
export const mast: Drawer = (tag, boxes, out) => {
  const top = Math.max(...boxes.map((b) => b.z + (b.mat === 'lamp' ? 0 : b.h)));
  const cx = tag.x, cy = tag.y, sec = 6, n = Math.round(top / sec);
  const at = (k: number, z: number): [number, number, number] => {
    const r = 1.5 - (z / top) * 0.9, a = (k / 3) * Math.PI * 2 + Math.PI / 4;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
  };
  for (let i = 0; i < n; i++) {
    const z0 = i * sec, z1 = z0 + sec;
    const paint: Paint = i % 2 ? 'white' : 'wine';
    for (let k = 0; k < 3; k++) {
      out.rod(at(k, z0), at(k, z1), 0.16, paint, 5);
      out.rod(at(k, z0), at(k + 1, z1), 0.06, paint, 3);
      out.rod(at(k, z1), at(k + 1, z1), 0.06, paint, 3);
    }
  }
  out.cylinder(cx, cy, 0, 2.2, 0.4, 'concrete', 2.0, 6);
  out.cylinder(cx, cy, top - 6, 1.4, 0.18, { top: 'steel', side: 'steel' }, 1.4, 6);
  for (const [dx, dy, l] of [[0.5, 0.2, 4], [-0.4, 0.4, 3.2]]) out.rod([cx + dx, cy + dy, top - 0.2], [cx + dx, cy + dy, top + l], 0.06, 'steel', 3);
  out.cylinder(cx, cy, top, 0.3, 0.3, 'steel', 0.3, 6);
  out.cylinder(cx, cy, top + 0.3, 0.32, 0.5, 'lamp', 0.32, 6);
};

// (So that Box stays a used type.)
export type { Box };
