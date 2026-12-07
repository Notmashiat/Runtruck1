// The town centre: glass towers and the mid-rise blocks round them, with their shops.
//
// A tower is built as a real one is: a dark frame of floors (the spandrel band at each floor's slab) clad in a
// curtain wall of glass panes, each pane a hair different in tone from the next, so that the sky it mirrors is
// broken up as a real wall's is; slim dark mullions between them (where the frame shows between two panes) and
// every few bays a deeper one, standing out, that throws a fine line of shade; its corner toward the camera cut
// off at a slant, glazed, catching the light. At its foot a double-height lobby set back under the floors, on
// stone columns, its glass lit from inside, an entrance canopy and a revolving door. At its head the top floor
// set back behind a glass balustrade, a parapet, and on the roof the plant: chillers with their fans, vents, the
// lift's overrun, the window cleaners' cradle on its rail, and on the tallest a mast with a red lamp at its tip.
// By night every room is lit, or not, on its own: warm ribbons of light broken by dark rooms and quiet floors.
//
// A mid-rise block: sand stone or rendered walls with punched windows, balconies with glass balustrades, and on
// the ground floor shops: deep shop windows with their interiors lit warm (shelves, a counter), striped
// awnings, a signboard over each (a shape, never words), and at their feet a café's terrace, planters and a bike
// rack.
//
// Only the faces the camera sees (toward +x and +y) are detailed; the others are plain, for the shadow.
import { BufferGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import type { Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import { Quads } from './quads';
import { fb, frontOf, hash, sideOf, type Face } from './buildings';

// (A unit square facing the world's +y, about its middle: one pane. Made once.)
const PANE = (() => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  return g;
})();
const m4 = new Matrix4(), pv = new Vector3(), sv = new Vector3(), qY = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2), q0 = new Quaternion();

// One pane on a face, `off` in front of its plane, its tone a little lighter or darker (-1..1).
function pane(out: Shapes, f: Face, u0: number, u1: number, z0: number, z1: number, off: number, m: MaterialName, tone: number) {
  const from = out.size;
  const cu = (u0 + u1) / 2, cz = (z0 + z1) / 2;
  if (f.along === 'x') m4.compose(pv.set(cu, cz, f.plane + off), q0, sv.set(u1 - u0, z1 - z0, 1));
  else m4.compose(pv.set(f.plane + off, cz, cu), qY, sv.set(u1 - u0, z1 - z0, 1));
  out.add(PANE, m4, m);
  if (tone) out.tone(from, tone * 0.045);
}

// How a room's glass shows: lit (warm by night), its lights off, or lit bright (warm even by day).
function roomGlass(seed: number, floorQuiet: boolean): MaterialName {
  const r = hash(seed, seed * 0.37 + 11);
  if (floorQuiet) return r < 0.8 ? 'curtainoff' : 'curtain';
  return r < 0.16 ? 'curtainoff' : r > 0.93 ? 'roomlit' : 'curtain';
}

// — a tower's parts —

interface Tier {
  z0: number; z1: number;       // from, to (its roof)
  inset: number;                // how far it stands back from the footprint's seen faces
  skin: 'glass' | 'fins' | 'stone';
  lobby?: boolean;              // a glazed lobby at its foot
  top?: boolean;                // the highest: a set-back top floor, the parapet and the plant
}
interface TowerSpec {
  tiers: Tier[];
  chamfer: number;              // the seen corner cut off by this much (0: square)
  pier?: number;                // a sand stone pier up the front this far along it (share of the width)
  crown?: MaterialName;         // a band round the head in this colour
  mast?: boolean;
  floor: number;                // a floor's height
}

const FLOOR = 3.6, SPAN = 1.15;   // (the spandrel's height at each floor)

// The body of a tier: its floors' frame, with the seen corner cut at a slant (two boxes and the wedge between).
function body(out: Shapes, q: Quads, x: number, y: number, w: number, d: number, z0: number, h: number, c: number, side: MaterialName, top: MaterialName) {
  if (c <= 0) { out.box(x, y, z0, w, d, h, { top, side }); return; }
  out.box(x, y, z0, w, d - c, h, { top, side });
  out.box(x, y + d - c, z0, w - c, c, h, { top, side });
  const X = x + w, Y = y + d, Z = z0 + h;
  q.quad(side, [X - c, Y, z0], [X, Y - c, z0], [X, Y - c, Z], [X - c, Y, Z], [1, 1, 0]);
  q.tri(top, [X - c, Y - c, Z], [X, Y - c, Z], [X - c, Y, Z], [0, 0, 1]);
}

// A curtain wall over a face, `u0`..`u1` along it, floors from `zb` to `zt`.
function curtain(out: Shapes, q: Quads, f: Face, u0: number, u1: number, zb: number, zt: number, fl: number, seed: number, fins: boolean) {
  const n = Math.max(1, Math.round((zt - zb) / fl)), s = (zt - zb) / n;
  const bays = Math.max(2, Math.round((u1 - u0) / 1.55)), bw = (u1 - u0) / bays;
  const GAP = 0.09;
  for (let k = 0; k < n; k++) {
    const z0 = zb + k * s + SPAN * (s / FLOOR), z1 = zb + (k + 1) * s - 0.05;
    const quiet = hash(seed + k * 3.3, f.plane) < 0.1;
    let room = 0, left = 0;
    let m: MaterialName = 'curtain';
    for (let i = 0; i < bays; i++) {
      if (left <= 0) { room++; left = 2 + Math.floor(hash(seed + k * 7.1 + room, f.plane + i) * 3); m = roomGlass(seed * 1.7 + k * 13.1 + room * 5.3 + f.plane, quiet); }
      left--;
      const a = u0 + i * bw + GAP, b = u0 + (i + 1) * bw - GAP;
      // (Each pane split in two, a vision pane over a lower one, its tone each its own.)
      const t = hash(i * 3.7 + seed, k * 2.9 + f.plane) * 2 - 1;
      // (By day the sky and its clouds mirrored in the glass: soft diagonal streaks of paler panes.)
      const sky = Math.sin((a - u0) * 0.33 + z0 * 0.21 + seed) + Math.sin((a - u0) * 0.11 - z0 * 0.07 + seed * 0.3) * 0.8 + t * 0.35;
      pane(out, f, a, b, z0, z1, 0.04, m === 'curtain' && sky > 1.15 ? 'curtainsky' : m, t);
    }
    // The transom at the head of each floor's glass: a slim bar standing out, with its shaded underside.
    if (f.along === 'x') q.box('mullion', u0, f.plane, z1 - 0.02, u1 - u0, 0.16, 0.14);
    else q.box('mullion', f.plane, u0, z1 - 0.02, 0.16, u1 - u0, 0.14);
  }
  // The deeper mullions (or the stone fins), every few bays, floor to roof.
  const every = fins ? 2 : 3;
  for (let i = every; i < bays; i += every) {
    const u = u0 + i * bw;
    if (fins) {
      if (f.along === 'x') q.box('stone', u - 0.2, f.plane, zb, 0.4, 0.75, zt - zb);
      else q.box('stone', f.plane, u - 0.2, zb, 0.75, 0.4, zt - zb);
    } else if (f.along === 'x') q.box('mullion', u - 0.11, f.plane, zb, 0.22, 0.3, zt - zb);
    else q.box('mullion', f.plane, u - 0.11, zb, 0.3, 0.22, zt - zb);
  }
}

// The glass on the cut corner, floor by floor, and a bright metal edge either side of it.
function cornerGlass(q: Quads, X: number, Y: number, c: number, zb: number, zt: number, fl: number) {
  const n = Math.max(1, Math.round((zt - zb) / fl)), s = (zt - zb) / n, o = 0.04;
  for (let k = 0; k < n; k++) {
    const z0 = zb + k * s + SPAN * (s / FLOOR), z1 = zb + (k + 1) * s - 0.05;
    q.quad(hash(k, X + Y) < 0.15 ? 'curtainoff' : 'curtain', [X - c + 0.12 + o, Y + o, z0], [X + o, Y - c + 0.12 + o, z0], [X + o, Y - c + 0.12 + o, z1], [X - c + 0.12 + o, Y + o, z1], [1, 1, 0]);
  }
  // (The chamfer's two edges: slim posts in pale metal, the highlight down the corner.)
  q.box('metal', X - c - 0.02, Y - 0.06, zb, 0.2, 0.2, zt - zb);
  q.box('metal', X - 0.14, Y - c - 0.02, zb, 0.2, 0.2, zt - zb);
}

// A glazed lobby, `lh` high, set back under the floors; stone columns along the line of the floors above; an
// entrance on the front with a canopy and a revolving door; lit warm inside.
function lobby(out: Shapes, q: Quads, x: number, y: number, w: number, d: number, z0: number, lh: number, c: number) {
  const SET = 1.6;
  const lx = x, ly = y, lw = w - SET, ld = d - SET;
  out.box(lx, ly, z0, lw, ld, lh, { top: 'spandrel', side: 'lobby' });
  const faces = [frontOf(lx, ly, lw, ld), sideOf(lx, ly, lw, ld)];
  for (const f of faces) {
    // Mullions and a transom at the first floor's height inside: the double-height glass in tall panes.
    for (let u = f.u0 + 1.2; u < f.u0 + f.len - 0.6; u += 1.9) q.plate('mullion', f.along, f.plane, u, u + 0.12, z0, z0 + lh, 0.03);
    q.plate('mullion', f.along, f.plane, f.u0, f.u0 + f.len, z0 + 3.1, z0 + 3.22, 0.03);
    // A glimpse in: the mezzanine's edge behind the glass, and its lit ceiling.
    q.plate('interior', f.along, f.plane, f.u0 + 0.5, f.u0 + f.len - 0.5, z0 + lh - 0.5, z0 + lh - 0.05, 0.02);
    q.plate('concrete', f.along, f.plane, f.u0, f.u0 + f.len, z0, z0 + 0.25, 0.04);
  }
  // The columns, at the line of the floors above, and the soffit's edge over them.
  const F = frontOf(x, y, w, d), S = sideOf(x, y, w, d);
  for (const f of [F, S]) {
    const len = f.len - c - 1;
    const cols = Math.max(2, Math.round(len / 5.2));
    for (let i = 0; i <= cols; i++) {
      const u = f.u0 + 0.6 + (i * (len - 0.6)) / cols;
      if (f === F && Math.abs(u - (x + w * 0.5)) < 3) continue;
      if (f.along === 'x') q.box('stone', u - 0.4, f.plane - 0.8, z0, 0.8, 0.8, lh); else q.box('stone', f.plane - 0.8, u - 0.4, z0, 0.8, 0.8, lh);
    }
  }
  // The soffit: the floors above seen from under, pale, with a line of lights in it.
  out.box(x, y, z0 + lh - 0.4, w - c * 0.5, d - c * 0.5, 0.4, { top: 'spandrel', side: 'stone', bottom: 'white' });
  // The entrance: a canopy reaching out, its edge in mint; a revolving door under it in a glass drum; steps.
  const ex = x + w * 0.5, ey = y + d - SET;
  out.box(ex - 3.6, ey - 0.2, z0 + 3.9, 7.2, SET + 3.4, 0.32, { top: 'white', side: 'sun', bottom: 'white' }, 0.06);
  for (const u of [ex - 3.2, ex + 3.2]) out.rod([u, ey + 0.2, z0 + 5.6], [u, ey + SET + 2.9, z0 + 4.22], 0.06, 'steel', 4);
  out.cylinder(ex, ey + 0.4, z0, 1.35, 2.7, { top: 'mullion', side: 'lobby' }, 1.35, 14);
  out.cylinder(ex, ey + 0.4, z0 + 2.7, 1.45, 0.35, 'mullion', 1.45, 14);
  for (const a of [0, Math.PI / 2]) out.box(ex - 1.3 * Math.abs(Math.cos(a)) - 0.05, ey + 0.4 - 1.3 * Math.abs(Math.sin(a)) - 0.05, z0, 2.6 * Math.abs(Math.cos(a)) + 0.1, 2.6 * Math.abs(Math.sin(a)) + 0.1, 0.06, 'mullion');
  // (Its side doors, framed.)
  for (const u of [ex - 2.9, ex + 1.7]) { q.plate('mullion', 'x', ey, u, u + 1.2, z0, z0 + 2.6, 0.05); q.plate('lobby', 'x', ey, u + 0.1, u + 1.1, z0, z0 + 2.5, 0.06); }
  out.box(ex - 3.4, ey, z0, 6.8, SET + 1.4, 0.14, 'concrete');
  out.box(ex - 3.4, ey + SET + 1.4, z0, 6.8, 0.6, 0.07, 'concrete');
}

// The roof's plant: chillers with their fans, a plant room with louvres, the lift's overrun, vents, the window
// cleaners' cradle on its rail by the parapet; a mast with a red lamp at its tip, on the tallest.
function plant(out: Shapes, q: Quads, x: number, y: number, w: number, d: number, z: number, mast: boolean) {
  // The plant room, at the back, in metal, with louvres on its two seen faces.
  const pw = w * 0.45, pd = d * 0.38, px = x + 1.4, py = y + 1.4;
  out.box(px, py, z, pw, pd, 3.0, { top: 'roofmetal', side: 'white' });
  for (let k = 0; k < 5; k++) {
    q.plate('mullion', 'x', py + pd, px + 0.8, px + pw * 0.62, z + 0.5 + k * 0.45, z + 0.66 + k * 0.45, 0.03);
    q.plate('mullion', 'y', px + pw, py + 0.6, py + pd - 0.6, z + 0.5 + k * 0.45, z + 0.66 + k * 0.45, 0.03);
  }
  q.plate('door', 'x', py + pd, px + pw - 1.9, px + pw - 0.8, z, z + 2.2, 0.04);
  // The lift's overrun, a taller box beside it.
  out.box(px + pw * 0.15, py + pd, z, 3.4, 3.2, 4.4, { top: 'roofmetal', side: 'stone' });
  // Chillers: two long units, each with three fans in its top.
  const cx0 = px + pw + 1.4, cw = Math.min(7, x + w - 2.2 - cx0);
  if (cw > 3) for (let j = 0; j < 2; j++) {
    const cy = py + j * 3.1;
    out.box(cx0, cy, z, cw, 2.5, 1.7, { top: 'metal', side: 'white' });
    for (let k = 0; k < 4; k++) q.plate('steel', 'y', cx0 + cw, cy + 0.2, cy + 2.3, z + 0.3 + k * 0.32, z + 0.42 + k * 0.32, 0.03);
    for (let k = 0; k < Math.floor(cw / 2.2); k++) {
      const fx = cx0 + 1.1 + k * 2.2;
      out.cylinder(fx, cy + 1.25, z + 1.7, 0.9, 0.3, { top: 'dark', side: 'steel' }, 0.9, 10);
      q.box('steel', fx - 0.06, cy + 0.4, z + 2.0, 0.12, 1.7, 0.04);
    }
  }
  // Vents, each under its cap, and ducts.
  for (let k = 0; k < 3; k++) {
    const vx = x + w * 0.2 + k * 2.2, vy = y + d - 4.2;
    out.cylinder(vx, vy, z, 0.35, 1.0, 'metal', 0.35, 8);
    out.cylinder(vx, vy, z + 1.0, 0.65, 0.2, { top: 'steel', side: 'metal' }, 0.5, 8);
  }
  out.box(px + pw, py + pd - 1.2, z + 0.4, 2.5, 0.9, 0.9, 'metal');
  // The cradle's rail round the parapet's inside, and the cradle parked at its corner on its arm.
  const r = 0.8;
  out.rod([x + r, y + d - r, z + 0.25], [x + w - r, y + d - r, z + 0.25], 0.08, 'steel', 4);
  out.rod([x + w - r, y + r, z + 0.25], [x + w - r, y + d - r, z + 0.25], 0.08, 'steel', 4);
  out.box(x + w - 4.2, y + d - 3.6, z, 2.4, 2.0, 1.5, { top: 'steel', side: 'hivis' });
  out.rod([x + w - 3.0, y + d - 2.6, z + 1.5], [x + w - 3.0, y + d - 2.6, z + 3.6], 0.12, 'steel', 6);
  out.rod([x + w - 3.0, y + d - 2.6, z + 3.6], [x + w - 1.2, y + d - 0.8, z + 3.6], 0.1, 'steel', 6);
  out.rod([x + w - 1.2, y + d - 0.8, z + 3.6], [x + w - 1.2, y + d - 0.8, z + 2.6], 0.03, 'steel', 3);
  if (mast) {
    // The mast: banded white and coral, tapering, on a stepped foot; its stays; a red lamp at its tip and one
    // half way up; and a red lamp at each seen corner of the parapet.
    const mx = px + pw * 0.6, my = py + pd * 0.5, mz = z + 3.0, MH = 15;
    out.box(mx - 0.9, my - 0.9, mz, 1.8, 1.8, 0.6, 'steel');
    for (let k = 0; k < 5; k++) {
      const z0 = mz + 0.6 + (k * (MH - 0.6)) / 5, z1 = mz + 0.6 + ((k + 1) * (MH - 0.6)) / 5;
      const r0 = 0.5 - k * 0.07, r1 = 0.5 - (k + 1) * 0.07;
      out.cylinder(mx, my, z0, r0, z1 - z0, k % 2 ? 'awning' : 'white', r1, 6);
    }
    out.cylinder(mx, my, mz + 7, 0.75, 0.14, 'steel', 0.75, 6);
    out.blob(mx, my, mz + MH + 0.45, 0.55, 0.55, 0.55, 'aviation');
    out.blob(mx, my, mz + 7.4, 0.3, 0.3, 0.3, 'aviation');
    for (const [dx, dy] of [[-2.6, -2.0], [2.6, -2.0], [0, 2.8]]) out.rod([mx, my, mz + 10], [mx + dx, my + dy, mz], 0.025, 'steel', 3);
    for (const [cx, cy] of [[x + w - 0.5, y + d - 0.5], [x + 0.5, y + d - 0.5], [x + w - 0.5, y + 0.5]]) {
      out.rod([cx, cy, z + 1.3], [cx, cy, z + 2.1], 0.06, 'steel', 4);
      out.blob(cx, cy, z + 2.3, 0.4, 0.4, 0.4, 'aviation');
    }
    // Dishes on the plant room.
    out.cylinder(px + 1.6, py + 1.6, z + 3, 0.12, 1.0, 'steel', 0.12, 5);
    out.blob(px + 1.6, py + 1.6, z + 4.2, 0.9, 0.9, 0.9, 'white', 1);
  }
}

// A tower, tier by tier.
function tower(out: Shapes, x: number, y: number, w: number, d: number, spec: TowerSpec) {
  const q = new Quads();
  const fl = spec.floor;
  spec.tiers.forEach((t, ti) => {
    const tw = w - t.inset, td = d - t.inset, c = spec.chamfer > 0 && t.skin !== 'stone' ? spec.chamfer : 0;
    const seed = x * 0.37 + y * 0.11 + ti * 17;
    const LH = t.lobby ? 6.8 : 0;
    // A top floor set back behind a balustrade, under a parapet: its height.
    const TOP = t.top ? 4.2 : 0, PAR = t.top ? 1.3 : 0.9, SETB = 1.4;
    const zb = t.z0 + LH, zt = t.z1 - TOP;
    const side: MaterialName = t.skin === 'stone' ? 'stone' : 'spandrel';
    if (t.lobby) lobby(out, q, x, y, tw, td, t.z0, LH, c);
    body(out, q, x, y, tw, td, zb, zt - zb, c, side, t.top ? 'roofdeck' : 'deck');
    const F = frontOf(x, y, tw, td), S = sideOf(x, y, tw, td);
    if (t.skin === 'stone') {
      // A podium in sand stone: tall windows between piers, two floors to a band.
      for (const f of [F, S]) {
        const n = Math.max(1, Math.round((zt - zb) / 4.2)), s = (zt - zb) / n;
        const bays = Math.max(2, Math.round(f.len / 3.4)), bw = f.len / bays;
        for (let k = 0; k < n; k++) for (let i = 0; i < bays; i++) {
          const a = f.u0 + i * bw + 0.45, b = f.u0 + (i + 1) * bw - 0.45, z0 = zb + k * s + 0.9, z1 = zb + (k + 1) * s - 0.35;
          pane(out, f, a, b, z0, z1, 0.03, roomGlass(seed + k * 7 + i * 3, false), hash(i, k + seed) * 2 - 1);
          q.plate('mullion', f.along, f.plane, (a + b) / 2 - 0.06, (a + b) / 2 + 0.06, z0, z1, 0.05);
          fb(out, f, a - 0.15, b - a + 0.3, z0 - 0.22, 0.22, 0, 0.25, 'white');
        }
        fb(out, f, f.u0, f.len, zt - 0.6, 0.6, 0, 0.3, 'stone');
      }
    } else {
      curtain(out, q, F, F.u0, F.u0 + F.len - c, zb, zt, fl, seed, t.skin === 'fins');
      curtain(out, q, S, S.u0, S.u0 + S.len - c, zb, zt, fl, seed + 5, t.skin === 'fins');
      if (c) cornerGlass(q, x + tw, y + td, c, zb, zt, fl);
      // (A pier of sand stone up the front, standing out of the glass, as the core of the building.)
      if (spec.pier !== undefined && ti === spec.tiers.length - 1) {
        const u = x + tw * spec.pier;
        fb(out, F, u, 3.6, t.z0, t.z1 + 1.6 - t.z0, -0.2, 0.55, 'stone', 0.08);
        for (let z = zb + fl; z < zt; z += fl) q.plate('mullion', 'x', F.plane + 0.55, u + 0.5, u + 3.1, z - 0.9, z - 0.3, 0.01);
      }
    }
    if (t.top) {
      // The set-back top floor: glass behind a balustrade; then the parapet; then the plant on the roof.
      const z0 = zt, rx = tw - SETB, ry = td - SETB;
      body(out, q, x, y, rx, ry, z0, TOP, 0, 'spandrel', 'roofdeck');
      for (const f of [frontOf(x, y, rx, ry), sideOf(x, y, rx, ry)]) {
        const bays = Math.max(2, Math.round(f.len / 2.2)), bw = f.len / bays;
        for (let i = 0; i < bays; i++) pane(out, f, f.u0 + i * bw + 0.08, f.u0 + (i + 1) * bw - 0.08, z0 + 0.3, z0 + TOP - 0.5, 0.04, i % 4 === 1 ? 'curtainoff' : 'lobby', hash(i, seed) - 0.5);
      }
      // The terrace's floor and its glass balustrade with a rail on top.
      out.box(x, y + ry, z0, tw - c, SETB, 0.12, 'deck');
      out.box(x + rx, y, z0, SETB, ry, 0.12, 'deck');
      for (const f of [F, S]) {
        q.plate('glasscab', f.along, f.plane, f.u0, f.u0 + f.len - c, z0 + 0.12, z0 + 1.15, -0.12);
        if (f.along === 'x') q.box('steel', f.u0, f.plane - 0.2, z0 + 1.15, f.len - c, 0.1, 0.08);
        else q.box('steel', f.plane - 0.2, f.u0, z0 + 1.15, 0.1, f.len - c, 0.08);
      }
      // The parapet: a deep band in the crown's colour (or the frame's), its louvres, a mint line under its lip.
      const pz = t.z1, crown = spec.crown ?? 'mullion';
      body(out, q, x, y, rx, ry, pz, PAR, 0, crown, 'roofdeck');
      for (const f of [frontOf(x, y, rx, ry), sideOf(x, y, rx, ry)]) {
        for (let k = 0; k < 3; k++) q.plate('spandrel', f.along, f.plane, f.u0 + 0.4, f.u0 + f.len - 0.4, pz + 0.2 + k * 0.36, pz + 0.34 + k * 0.36, 0.02);
        q.plate('sun', f.along, f.plane, f.u0, f.u0 + f.len, pz - 0.18, pz - 0.04, 0.03);
      }
      // (The coping's lip, in pale metal.)
      out.box(x, y + ry - 0.35, pz + PAR, rx, 0.45, 0.14, 'metal');
      out.box(x + rx - 0.35, y, pz + PAR, 0.45, ry - 0.35, 0.14, 'metal');
      plant(out, q, x, y, rx, ry, pz + 0.05, !!spec.mast);
    } else {
      // A roof terrace on the step: decking, a glass balustrade at its edge, planters, two parasols.
      const z = t.z1, nx = spec.tiers[ti + 1]?.inset ?? t.inset;
      const ux = x + w - nx, uy = y + d - nx;
      out.box(x, y, z, tw, td, 0.12, { top: 'deck', side: 'spandrel' });
      for (const f of [F, S]) {
        q.plate('glasscab', f.along, f.plane, f.u0, f.u0 + f.len - c, z + 0.12, z + 1.1, -0.1);
        if (f.along === 'x') q.box('metal', f.u0, f.plane - 0.18, z + 1.1, f.len - c, 0.1, 0.08);
        else q.box('metal', f.plane - 0.18, f.u0, z + 1.1, 0.1, f.len - c, 0.08);
      }
      if (x + tw - ux > 2.6) {
        out.box(ux + 0.6, y + 0.8, z + 0.12, 1.0, uy - y - 0.8, 0.7, { top: 'bush', side: 'concrete' });
        for (let k = 0; k < 2; k++) {
          const px = (ux + 1.6 + x + tw - 0.6) / 2, py = y + (uy - y) * (0.3 + k * 0.4);
          out.cylinder(px, py, z + 0.12, 0.05, 2.4, 'steel', 0.05, 4);
          out.cylinder(px, py, z + 2.1, 1.3, 0.45, k ? 'awning' : 'sun', 0.06, 8);
        }
      }
      if (y + td - uy > 2.6) out.box(x + 0.8, uy + 0.6, z + 0.12, ux - x - 0.8, 1.0, 0.7, { top: 'bush', side: 'concrete' });
    }
  });
  q.into(out);
}

// — mid-rise blocks and their shops —

// A shop's front, `u0`..`u1` along a face, its window deep enough to see in: the lit room behind, shelves and a
// counter; a striped awning over it; a signboard above (a coloured panel with a raised shape); the door.
function shopfront(out: Shapes, q: Quads, f: Face, u0: number, u1: number, sh: number, k: number) {
  const IN = 1.2, len = u1 - u0;
  const colours: MaterialName[] = ['awning', 'sun', 'wine', 'stone'];
  const c = colours[k % colours.length];
  // The opening: its back wall lit, a floor, shelves along the back, a counter.
  fb(out, f, u0, len, 0, 0.2, -IN, 0, 'concrete');
  q.plate('interior', f.along, f.plane, u0, u1, 0.2, sh - 1.0, -IN);
  const P = f.plane;
  const bx = (m: MaterialName, u: number, w: number, z: number, h: number, a: number, b: number, top: MaterialName = m) => {
    if (f.along === 'x') q.box(m, u, P + a, z, w, b - a, h, top); else q.box(m, P + a, u, z, b - a, w, h, top);
  };
  for (let s = 0; s < 2; s++) {
    const z = 0.9 + s * 0.95;
    bx('white', u0 + 0.3, len - 0.6, z, 0.08, -IN + 0.02, -IN + 0.45);
    for (let u = u0 + 0.5; u < u1 - 0.7; u += 0.75 + hash(u, z) * 0.4) bx((['awning', 'sun', 'wine', 'sand', 'white'] as MaterialName[])[Math.floor(hash(u * 3, z + k) * 5)], u, 0.4, z + 0.08, 0.3 + hash(z, u) * 0.25, -IN + 0.06, -IN + 0.36);
  }
  bx(c, u0 + len * 0.55, len * 0.3, 0.2, 1.0, -IN + 0.5, -IN + 1.0, 'white');
  // The frame: a stall riser under the glass, mullions, the door's frame; its glass only in the transom.
  bx('mullion', u0, len, 0.2, 0.5, -0.12, 0.05);
  for (const u of [u0, u0 + len * 0.4, u1 - 0.14]) bx('mullion', u, 0.14, 0.2, sh - 1.2, -0.14, 0.04);
  bx('mullion', u0, len, sh - 1.5, 0.12, -0.14, 0.04);
  q.plate('lobby', f.along, f.plane, u0 + 0.14, u1 - 0.14, sh - 1.38, sh - 1.0, -0.06);
  // The signboard, over the opening: a panel in the shop's colour, a raised shape on it (a disc and a bar).
  fb(out, f, u0 - 0.1, len + 0.2, sh - 1.0, 1.0, 0, 0.12, c === 'stone' ? 'wine' : c);
  const mid = u0 + len * 0.5;
  bx('white', mid - 1.8, 0.7, sh - 0.85, 0.7, 0.12, 0.2);
  bx('white', mid - 0.9, 2.6, sh - 0.65, 0.3, 0.12, 0.18);
  // The awning: a striped canvas falling from the board, its valance hanging at its edge.
  const reach = 1.7, zt = sh - 1.05, zb = zt - 1.0, stripes = Math.max(4, Math.round(len / 0.7));
  for (let s = 0; s < stripes; s++) {
    const b0 = u0 + (len * s) / stripes, b1 = u0 + (len * (s + 1)) / stripes, m: MaterialName = s % 2 ? 'white' : c === 'stone' || c === 'wine' ? 'awning' : c;
    if (f.along === 'x') {
      q.quad(m, [b0, f.plane + 0.1, zt], [b1, f.plane + 0.1, zt], [b1, f.plane + reach, zb], [b0, f.plane + reach, zb], [0, 1, 1]);
      q.quad(m, [b0, f.plane + 0.1, zt], [b1, f.plane + 0.1, zt], [b1, f.plane + reach, zb], [b0, f.plane + reach, zb], [0, -1, -1]);
    } else {
      q.quad(m, [f.plane + 0.1, b0, zt], [f.plane + 0.1, b1, zt], [f.plane + reach, b1, zb], [f.plane + reach, b0, zb], [1, 0, 1]);
      q.quad(m, [f.plane + 0.1, b0, zt], [f.plane + 0.1, b1, zt], [f.plane + reach, b1, zb], [f.plane + reach, b0, zb], [-1, 0, -1]);
    }
    q.plate(m, f.along, f.plane + reach, b0, b1, zb - 0.32, zb, 0.005);
  }
}

// A café's terrace on the pavement in front of a face: tables under parasols, chairs round them.
function terrace(out: Shapes, q: Quads, f: Face, u0: number, u1: number, depth: number) {
  const n = Math.max(1, Math.floor((u1 - u0) / 3.4));
  for (let i = 0; i < n; i++) {
    const u = u0 + 1.7 + i * 3.4, o = depth * (0.45 + (i % 2) * 0.2);
    const [cx, cy] = f.along === 'x' ? [u, f.plane + o] : [f.plane + o, u];
    out.cylinder(cx, cy, 0, 0.08, 0.75, 'steel', 0.08, 4);
    out.cylinder(cx, cy, 0.75, 0.55, 0.06, 'white', 0.55, 8);
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + i;
      q.box(k % 2 ? 'wine' : 'sun', cx + Math.cos(a) * 0.95 - 0.2, cy + Math.sin(a) * 0.95 - 0.2, 0, 0.4, 0.4, 0.45);
      q.box('steel', cx + Math.cos(a) * 1.15 - 0.2, cy + Math.sin(a) * 1.15 - 0.06, 0.45, 0.4, 0.12, 0.45);
    }
    if (i % 2 === 0) {
      out.cylinder(cx, cy, 0.81, 0.04, 1.6, 'steel', 0.04, 4);
      out.cylinder(cx, cy, 2.2, 1.55, 0.5, (i / 2) % 2 ? 'sun' : 'white', 0.05, 8);
    }
  }
}

interface Block { shops: boolean; wall: MaterialName; balconies: boolean; cafe?: 'x' | 'y'; floor: number }

// A mid-rise block: shops on the ground floor, then floors of punched windows in stone or render, balconies on
// its two seen faces, a cornice, and on the roof the plant and a green corner.
function midrise(out: Shapes, x: number, y: number, w: number, d: number, h: number, o: Block) {
  const q = new Quads();
  const SH = o.shops ? 5 : 0, fl = o.floor, CORN = 1.2;
  const F = frontOf(x, y, w, d), S = sideOf(x, y, w, d);
  // The body: the shop floor's walls set back 1.2 behind the shopfronts, then the floors.
  out.box(x, y, 0, w - 1.2, d - 1.2, SH + 0.1, { top: 'concrete', side: 'stone' });
  out.box(x, y, SH, w, d, h - SH, { top: 'roof', side: o.wall });
  // A band over the shops, in stone.
  for (const f of [F, S]) fb(out, f, f.u0, f.len, SH - 0.05, 0.5, 0, 0.25, 'stone');
  if (o.shops) {
    // Piers between the shops, at the line of the walls above.
    for (const f of [F, S]) {
      const n = Math.max(1, Math.round(f.len / 8.5)), sw = f.len / n;
      for (let i = 0; i < n; i++) {
        const a = f.u0 + i * sw + 0.6, b = f.u0 + (i + 1) * sw - 0.6;
        fb(out, f, f.u0 + i * sw, 0.6, 0, SH, -1.2, 0, 'stone');
        shopfront(out, q, f, a, b, SH, i + (f.along === 'y' ? 2 : 0) + Math.floor(x));
      }
      fb(out, f, f.u0 + f.len - 0.6, 0.6, 0, SH, -1.2, 0, 'stone');
    }
  }
  // The floors: punched windows, each with its reveal and sill; balconies on every other bay.
  const z0 = SH + 0.6, n = Math.max(1, Math.floor((h - CORN - z0) / fl));
  const seed = x * 0.7 + y * 0.3;
  for (const f of [F, S]) {
    const bays = Math.max(2, Math.round(f.len / 3.2)), bw = f.len / bays;
    for (let k = 0; k < n; k++) {
      const zf = z0 + k * fl;
      for (let i = 0; i < bays; i++) {
        const a = f.u0 + i * bw + 0.55, b = f.u0 + (i + 1) * bw - 0.55;
        const balcony = o.balconies && (i + k) % 2 === 0 && i > 0 && i < bays - 1;
        const wz0 = balcony ? zf + 0.05 : zf + 0.85, wz1 = zf + fl - 0.55;
        // (The reveal: the window set back in the wall's depth, its frame dark.)
        q.plate('steel', f.along, f.plane, a, b, wz0, wz1, 0.02);
        pane(out, f, a + 0.1, b - 0.1, wz0 + 0.08, wz1 - 0.08, 0.04, roomGlass(seed + k * 11 + i * 3 + f.plane, false), hash(i + seed, k) * 2 - 1);
        q.plate('mullion', f.along, f.plane, (a + b) / 2 - 0.05, (a + b) / 2 + 0.05, wz0, wz1, 0.06);
        if (balcony) {
          // The balcony: a slab out from the wall, a glass balustrade with its rail, and a plant pot.
          if (f.along === 'x') q.box('white', a - 0.4, f.plane, zf - 0.1, b - a + 0.8, 1.4, 0.22, 'deck'); else q.box('white', f.plane, a - 0.4, zf - 0.1, 1.4, b - a + 0.8, 0.22, 'deck');
          q.plate('canvas', f.along, f.plane + 1.38, a - 0.4, b + 0.4, zf + 0.12, zf + 1.1, 0);
          if (f.along === 'x') { q.box('steel', a - 0.4, f.plane + 1.3, zf + 1.1, b - a + 0.8, 0.1, 0.07); q.box('canvas', a - 0.45, f.plane, zf + 0.12, 0.05, 1.4, 0.98); }
          else { q.box('steel', f.plane + 1.3, a - 0.4, zf + 1.1, 0.1, b - a + 0.8, 0.07); q.box('canvas', f.plane, a - 0.45, zf + 0.12, 1.4, 0.05, 0.98); }
          if (hash(i, k + seed) > 0.5) {
            const [px, py] = f.along === 'x' ? [a + 0.3, f.plane + 0.7] : [f.plane + 0.7, a + 0.3];
            q.box('stone', px - 0.22, py - 0.22, zf + 0.12, 0.44, 0.44, 0.4);
            q.tip(hash(k, i) > 0.5 ? 'leaf' : 'leaf2', px, py, zf + 0.5, 0.36, 0.7);
          }
        } else if (f.along === 'x') q.box('white', a - 0.1, f.plane, wz0 - 0.18, b - a + 0.2, 0.18, 0.18); else q.box('white', f.plane, a - 0.1, wz0 - 0.18, 0.18, b - a + 0.2, 0.18);
      }
    }
    // The cornice.
    fb(out, f, f.u0, f.len, h - CORN, CORN, 0, 0.35, 'white');
    fb(out, f, f.u0, f.len, h - CORN - 0.3, 0.3, 0, 0.12, 'stone');
  }
  // The roof: a parapet, the plant, a green corner.
  out.box(x, y + d - 0.4, h, w, 0.4, 0.7, 'white');
  out.box(x + w - 0.4, y, h, 0.4, d - 0.4, 0.7, 'white');
  out.box(x + 2, y + 2, h, 3.2, 2.4, 1.4, { top: 'metal', side: 'white' });
  out.cylinder(x + 3.6, y + 3.2, h + 1.4, 0.7, 0.18, { top: 'dark', side: 'steel' }, 0.7, 8);
  out.box(x + 6, y + 1.6, h, 2.4, 2.6, 2.3, { top: 'roofmetal', side: 'stone' });
  if (w > 16 && d > 14) {
    out.box(x + w - 8, y + d - 7, h, 6.5, 5.5, 0.3, { top: 'grass', side: 'concrete' });
    for (const [bx, by] of [[x + w - 6, y + d - 5], [x + w - 3.5, y + d - 3.2]]) out.blob(bx, by, h + 0.9, 0.9, 0.9, 0.8, 'bush', 1);
  }
  // At its feet: the café's terrace, planters, a bike rack.
  if (o.cafe) {
    const f = o.cafe === 'x' ? F : S;
    terrace(out, q, f, f.u0 + 1, f.u0 + Math.min(f.len - 1, 14), 3.4);
  }
  const g = o.cafe === 'x' ? S : F;
  for (let k = 0; k < 2; k++) {
    const u = g.u0 + 2 + k * 6;
    fb(out, g, u, 2.2, 0, 0.7, 2.0, 3.0, { top: 'soil', side: 'concrete' });
    const [bx, by] = g.along === 'x' ? [u + 1.1, g.plane + 2.5] : [g.plane + 2.5, u + 1.1];
    out.blob(bx, by, 1.15, 1.0, 0.6, 0.6, 'bush', 1);
  }
  {
    // (The bike rack: hoops in a row, a bike in two of them.)
    const u = g.u0 + 15;
    if (u + 4 < g.u0 + g.len) for (let k = 0; k < 4; k++) {
      const uu = u + k * 1.0;
      const [ax, ay, bx, by] = g.along === 'x' ? [uu, g.plane + 2.2, uu, g.plane + 3.0] : [g.plane + 2.2, uu, g.plane + 3.0, uu];
      out.rod([ax, ay, 0], [ax, ay, 0.8], 0.04, 'steel', 3);
      out.rod([bx, by, 0], [bx, by, 0.8], 0.04, 'steel', 3);
      out.rod([ax, ay, 0.8], [bx, by, 0.8], 0.04, 'steel', 3);
      if (k % 2 === 0) {
        const m: MaterialName = k ? 'wine' : 'awning';
        // (A bike: two wheels, thin discs on edge, and its frame between them in a colour.)
        const P = (a: number, o: number, z: number): [number, number, number] => g.along === 'x' ? [uu + 0.15 + a, g.plane + o, z] : [g.plane + o, uu + 0.15 + a, z];
        for (const o of [1.85, 3.35]) out.rod(P(-0.03, o, 0.36), P(0.03, o, 0.36), 0.36, 'tyre', 8);
        out.rod(P(0, 1.85, 0.4), P(0, 2.6, 0.75), 0.04, m, 3);
        out.rod(P(0, 2.6, 0.75), P(0, 3.35, 0.4), 0.04, m, 3);
        out.rod(P(0, 2.6, 0.75), P(0, 2.7, 0.95), 0.04, 'dark', 3);
        out.rod(P(0, 1.95, 0.95), P(0, 1.85, 0.4), 0.04, m, 3);
        out.rod(P(-0.3, 1.95, 0.98), P(0.3, 1.95, 0.98), 0.03, 'dark', 3);
      }
    }
  }
  q.into(out);
}

// — which building is which (by where it stands: miniature.ts) —

type Plan = (out: Shapes, x: number, y: number, w: number, d: number, h: number) => void;
const PLANS: Record<string, Plan> = {
  // The customer's tower: the tallest, its corner cut, a stone pier up its front, its crown in the brand's teal.
  '420,262': (out, x, y, w, d, h) => tower(out, x, y, w, d, { floor: FLOOR, chamfer: 3, pier: 0.18, crown: 'wine', mast: true, tiers: [{ z0: 0, z1: h, inset: 0, skin: 'glass', lobby: true, top: true }] }),
  // A slab with sand stone fins.
  '456,268': (out, x, y, w, d, h) => tower(out, x, y, w, d, { floor: FLOOR, chamfer: 0, tiers: [{ z0: 0, z1: h, inset: 0, skin: 'fins', lobby: true, top: true }] }),
  // A stepped tower: two set-backs, each a terrace.
  '470,196': (out, x, y, w, d, h) => tower(out, x, y, w, d, { floor: FLOOR, chamfer: 2, mast: true, tiers: [
    { z0: 0, z1: 29, inset: 0, skin: 'glass', lobby: true },
    { z0: 29, z1: 42, inset: 4, skin: 'glass' },
    { z0: 42, z1: h, inset: 8, skin: 'glass', top: true },
  ] }),
  // A tower on a podium of sand stone.
  '366,194': (out, x, y, w, d, h) => tower(out, x, y, w, d, { floor: FLOOR, chamfer: 2.4, crown: 'sun', tiers: [
    { z0: 0, z1: 13, inset: 0, skin: 'stone', lobby: true },
    { z0: 13, z1: h, inset: 5, skin: 'glass', top: true },
  ] }),
  // The mid-rise blocks with their shops.
  '358,270': (out, x, y, w, d, h) => midrise(out, x, y, w, d, h, { shops: true, wall: 'wallsand', balconies: true, cafe: 'x', floor: 3.4 }),
  '420,190': (out, x, y, w, d, h) => midrise(out, x, y, w, d, h, { shops: true, wall: 'white', balconies: true, cafe: 'y', floor: 3.4 }),
  '496,254': (out, x, y, w, d, h) => midrise(out, x, y, w, d, h, { shops: true, wall: 'wallmint', balconies: true, floor: 3.4 }),
};

// Draws the town-centre building that stands at (x, y), if it is one: true if it drew it.
export function townBuilding(out: Shapes, x: number, y: number, w: number, d: number, h: number): boolean {
  const plan = PLANS[`${x},${y}`];
  if (!plan) return false;
  plan(out, x, y, w, d, h);
  return true;
}
