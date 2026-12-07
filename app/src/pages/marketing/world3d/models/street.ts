// What stands along the roads: traffic lights on mast arms at the main junctions, street lamps, road signs,
// guard rails, marker posts, bollards, bus shelters, bins and seats, and the pavements of the town's streets.
// Each is a small model of its own (the world's model, miniature.ts: streetFurniture, says where each stands and
// which way it faces); all of them are merged into the world's static tiles with everything else that stands.
//
// A traffic light's lamps are three materials of their own for each of the two ways across a junction
// ('sig1r'... 'sig2g': palette.ts), which the scene lights in turn (scene.ts: signals), so they cycle without
// anything here moving.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { Heading } from '../../miniature';
import type { Paint, Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import type { Drawer } from './common';

const DIR: Record<Heading, [number, number]> = { x: [1, 0], '-x': [-1, 0], y: [0, 1], '-y': [0, -1] };
type V2 = [number, number];
const left = ([fx, fy]: V2): V2 => [-fy, fx];

// A box in a thing's own frame: from (x, y), f0 to f1 the way it faces (`f`, along x or y), s0 to s1 to that
// way's left, from z up by h.
function part(out: Shapes, x: number, y: number, f: V2, f0: number, f1: number, s0: number, s1: number, z: number, h: number, paint: Paint, round = 0) {
  const [fx, fy] = f;
  const xa = x + fx * f0 - fy * s0, xb = x + fx * f1 - fy * s1, ya = y + fy * f0 + fx * s0, yb = y + fy * f1 + fx * s1;
  out.box(Math.min(xa, xb), Math.min(ya, yb), z, Math.abs(xb - xa), Math.abs(yb - ya), h, paint, round);
}
// A flat disc standing on edge at (x, y, z), its face looking the way `f`: radius r, `t` thick, with `sides`
// sides (3: a triangle, its point up; 4: a diamond).
const discs = new Map<number, CylinderGeometry>();
const Y = new Vector3(0, 1, 0), dirV = new Vector3(), posV = new Vector3(), sclV = new Vector3(), quat = new Quaternion(), mat4 = new Matrix4(), spin = new Matrix4();
function disc(out: Shapes, x: number, y: number, z: number, f: V2, r: number, t: number, paint: Paint, sides = 14, turn = 0) {
  let g = discs.get(sides);
  if (!g) { g = new CylinderGeometry(1, 1, 1, sides); discs.set(sides, g); }
  quat.setFromUnitVectors(Y, dirV.set(f[0], 0, f[1]));
  mat4.compose(posV.set(x, z, y), quat, sclV.set(r, t, r));
  if (turn) mat4.multiply(spin.makeRotationY(turn));
  out.add(g, mat4, paint);
}
// A straight bar from (ax, ay) to (bx, by) across the ground: `t` thick, from z up by h.
const unit = new BoxGeometry(1, 1, 1);
function bar(out: Shapes, ax: number, ay: number, bx: number, by: number, z: number, h: number, t: number, paint: Paint) {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 1e-3) return;
  quat.setFromAxisAngle(Y, -Math.atan2(by - ay, bx - ax));
  out.add(unit, mat4.compose(posV.set((ax + bx) / 2, z + h / 2, (ay + by) / 2), quat, sclV.set(len, h, t)), paint);
}

// — traffic lights —

// One head: a dark housing on its back plate, three lamps under their hoods (red over amber over green),
// looking the way `f`; `z`: its foot.
function head(out: Shapes, x: number, y: number, z: number, f: V2, phase: 1 | 2) {
  part(out, x, y, f, -0.3, -0.22, -0.72, 0.72, z - 0.2, 3.1, 'sighead');
  part(out, x, y, f, -0.24, 0.26, -0.46, 0.46, z, 2.7, 'sighead', 0.1);
  (['r', 'a', 'g'] as const).forEach((c, i) => {
    const lz = z + 2.25 - i * 0.88;
    disc(out, x + f[0] * 0.28, y + f[1] * 0.28, lz, f, 0.38, 0.12, `sig${phase}${c}` as MaterialName, 12);
    part(out, x, y, f, 0.26, 0.62, -0.4, 0.4, lz + 0.34, 0.07, 'sighead');
  });
}
// A pole at the kerb with a mast arm out over the lane that comes in (`heading`: the way the arm reaches, `w`
// how far), a head hung from the arm over the lane and another on the pole. `s`: which of the junction's two
// ways it stands for.
export const signal: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, a = DIR[tag.heading ?? 'x'];
  const f: V2 = [a[1], -a[0]];
  const reach = tag.w ?? 5, phase = tag.s === 2 ? 2 : 1;
  out.cylinder(x, y, 0, 0.55, 0.5, 'concrete', 0.46, 8);
  out.cylinder(x, y, 0.5, 0.24, 8.6, 'steel', 0.17, 8);
  out.cylinder(x, y, 9.1, 0.2, 0.18, 'sighead', 0.12, 8);
  out.rod([x, y, 8.3], [x + a[0] * (reach + 0.9), y + a[1] * (reach + 0.9), 8.75], 0.14, 'steel', 6);
  out.rod([x, y, 6.9], [x + a[0] * 2.1, y + a[1] * 2.1, 8.42], 0.08, 'steel', 5);
  const hx = x + a[0] * reach, hy = y + a[1] * reach;
  out.rod([hx, hy, 8.65], [hx, hy, 8.2], 0.07, 'steel', 5);
  head(out, hx, hy, 5.55, f, phase);
  head(out, x + f[0] * 0.5, y + f[1] * 0.5, 3.1, f, phase);
  // (The button's box for who crosses on foot.)
  part(out, x, y, f, 0.2, 0.42, -0.16, 0.16, 1.5, 0.5, 'sign');
};

// — street lamps —

// A tapered pole on a collar, an arm that curves up and out over the road (as its boxes show), and a real
// head: a hooded housing with its lens under it, lit by night.
export const streetLamp: Drawer = (tag, boxes, out) => {
  const { x, y } = tag;
  const hb = boxes[2] ?? boxes[0];
  const hx = hb.x + hb.w / 2, hy = hb.y + hb.d / 2;
  const len = Math.hypot(hx - x, hy - y) || 1, ux = (hx - x) / len, uy = (hy - y) / len;
  out.cylinder(x, y, 0, 0.5, 0.55, 'concrete', 0.4, 8);
  out.cylinder(x, y, 0.55, 0.24, 0.7, 'steel', 0.2, 8);
  out.cylinder(x, y, 1.25, 0.19, 7.3, 'steel', 0.12, 8);
  // (The arm, in three pieces round its curve.)
  const pts: [number, number, number][] = [[x, y, 8.5], [x + ux * 0.25, y + uy * 0.25, 9.25], [x + ux * 1.0, y + uy * 1.0, 9.62], [hx - ux * 0.6, hy - uy * 0.6, 9.62]];
  for (let i = 1; i < pts.length; i++) out.rod(pts[i - 1], pts[i], 0.1, 'steel', 5);
  const alongX = Math.abs(ux) > Math.abs(uy);
  const l = 2.5, w = 0.95;
  const cx = hx + ux * 0.25, cy = hy + uy * 0.25;
  const bw = alongX ? l : w, bd = alongX ? w : l;
  out.box(cx - bw / 2, cy - bd / 2, 9.5, bw, bd, 0.3, 'steel', 0.1);
  out.box(cx - bw / 2 + 0.12, cy - bd / 2 + 0.12, 9.28, bw - 0.24, bd - 0.24, 0.24, 'lamp');
};

// — road signs —

// A plate on a post, its face toward who comes (`heading`): by `s`, a round sign with a coral rim, a warning
// triangle, a teal square, or a wide teal board with pale bars (shapes only, no words).
export const roadsign: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, f = DIR[tag.heading ?? 'x'], shape = tag.s ?? 0;
  const px = x + f[0] * 0.09, py = y + f[1] * 0.09;
  out.cylinder(x, y, 0, 0.11, 4.6, 'steel', 0.09, 6);
  if (shape === 0) {
    disc(out, px, py, 3.7, f, 1.05, 0.08, 'brand', 16);
    disc(out, px + f[0] * 0.03, py + f[1] * 0.03, 3.7, f, 0.76, 0.08, 'sign', 16);
  } else if (shape === 1) {
    // (Turned so that one of its points is up, whichever way it faces.)
    const turn = f[0] > 0 ? Math.PI / 6 : f[0] < 0 ? -Math.PI / 6 : f[1] > 0 ? Math.PI / 3 : 0;
    disc(out, px, py, 3.55, f, 1.25, 0.08, 'brand', 3, turn);
    disc(out, px + f[0] * 0.03, py + f[1] * 0.03, 3.5, f, 0.78, 0.08, 'sign', 3, turn);
  } else if (shape === 2) {
    part(out, x, y, f, 0.05, 0.13, -0.85, 0.85, 2.85, 1.7, 'wine', 0.03);
    part(out, x, y, f, 0.1, 0.16, -0.5, 0.5, 3.55, 0.3, 'sign');
    part(out, x, y, f, 0.1, 0.16, -0.15, 0.15, 3.2, 1.0, 'sign');
  } else {
    part(out, x, y, f, 0.05, 0.13, -1.5, 1.5, 2.9, 1.7, 'wine', 0.03);
    part(out, x, y, f, 0.1, 0.16, -1.2, 0.5, 3.95, 0.26, 'sign');
    part(out, x, y, f, 0.1, 0.16, -1.2, 0.9, 3.5, 0.2, 'sun');
    part(out, x, y, f, 0.1, 0.16, -1.2, 0.2, 3.1, 0.2, 'sign');
  }
};

// — guard rails —

// A rail of pressed steel on posts every four units, its two ribs standing proud, its ends turned down to the
// ground: straight from (x, y) the way `heading` for `w` (`d`: which side of it the road is, 1 its left as it
// runs, -1 its right), or (`s` 1) round a bend about (x, y), radius `w`, from the angle `h` round by `d`.
export const guardrail: Drawer = (tag, _boxes, out) => {
  const span = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    // (The rail on the road's side of its posts: (nx, ny) is toward the road.)
    const ox = nx * 0.14, oy = ny * 0.14;
    bar(out, ax + ox, ay + oy, bx + ox, by + oy, 0.5, 0.42, 0.07, 'metal');
    bar(out, ax + ox * 1.5, ay + oy * 1.5, bx + ox * 1.5, by + oy * 1.5, 0.8, 0.09, 0.06, 'metal');
    bar(out, ax + ox * 1.5, ay + oy * 1.5, bx + ox * 1.5, by + oy * 1.5, 0.53, 0.09, 0.06, 'metal');
  };
  const post = (px: number, py: number) => out.box(px - 0.09, py - 0.09, 0, 0.18, 0.18, 0.86, 'steel');
  if (tag.s === 1) {
    const r = tag.w ?? 13, a0 = tag.h ?? 0, da = tag.d ?? 0, n = 8;
    const at = (i: number): V2 => [tag.x + Math.cos(a0 + (da * i) / n) * r, tag.y + Math.sin(a0 + (da * i) / n) * r];
    for (let i = 0; i <= n; i++) {
      const [px, py] = at(i);
      if (i % 2 === 0) post(px, py);
      if (i < n) { const [qx, qy] = at(i + 1), mx = (px + qx) / 2 - tag.x, my = (py + qy) / 2 - tag.y, ml = Math.hypot(mx, my) || 1; span(px, py, qx, qy, -mx / ml, -my / ml); }
    }
    return;
  }
  const u = DIR[tag.heading ?? 'x'], len = tag.w ?? 10, side = tag.d ?? 1;
  const n: V2 = [-u[1] * side, u[0] * side];
  const bx = tag.x + u[0] * len, by = tag.y + u[1] * len;
  span(tag.x, tag.y, bx, by, n[0], n[1]);
  for (let s = 0; s <= len + 0.01; s += len / Math.max(1, Math.round(len / 4))) post(tag.x + u[0] * s, tag.y + u[1] * s);
  // (Its ends, turned down into the ground.)
  out.rod([tag.x + n[0] * 0.14, tag.y + n[1] * 0.14, 0.7], [tag.x - u[0] * 1.6 + n[0] * 0.14, tag.y - u[1] * 1.6 + n[1] * 0.14, 0.02], 0.13, 'metal', 5);
  out.rod([bx + n[0] * 0.14, by + n[1] * 0.14, 0.7], [bx + u[0] * 1.6 + n[0] * 0.14, by + u[1] * 1.6 + n[1] * 0.14, 0.02], 0.13, 'metal', 5);
};

// — the small things —

// A marker post by a country road: white, a dark band near its top, a coral reflector in it toward the road
// (`heading`).
export const delineator: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, f = DIR[tag.heading ?? 'x'];
  part(out, x, y, f, -0.12, 0.12, -0.2, 0.2, 0, 1.5, 'sign', 0.04);
  part(out, x, y, f, -0.14, 0.14, -0.22, 0.22, 0.95, 0.38, 'sighead');
  part(out, x, y, f, 0.12, 0.17, -0.12, 0.12, 1.02, 0.24, 'reflector');
  part(out, x, y, f, -0.17, -0.12, -0.12, 0.12, 1.02, 0.24, 'sign');
};
// A bollard: a dark round post with a pale band and a domed top.
export const bollard: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag;
  out.cylinder(x, y, 0, 0.27, 1.2, 'sighead', 0.24, 8);
  out.cylinder(x, y, 0.82, 0.275, 0.18, 'sign', 0.27, 8);
  out.blob(x, y, 1.2, 0.24, 0.24, 0.16, 'sighead', 1);
};
// A litter bin: a ribbed drum on a foot, a mint band, a domed lid.
export const bin: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag;
  out.cylinder(x, y, 0, 0.3, 0.12, 'sighead', 0.3, 8);
  out.cylinder(x, y, 0.12, 0.4, 1.0, 'steel', 0.44, 10);
  out.cylinder(x, y, 0.8, 0.46, 0.14, 'sun', 0.46, 10);
  out.cylinder(x, y, 1.12, 0.47, 0.1, 'sighead', 0.4, 10);
};
// A seat: slats on two iron ends, a back to it; it faces `heading`.
export const seat: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, f = DIR[tag.heading ?? 'x'];
  for (const s of [-1.05, 1.05]) {
    part(out, x, y, f, -0.42, 0.4, s - 0.06, s + 0.06, 0, 0.55, 'sighead');
    part(out, x, y, f, -0.46, -0.36, s - 0.06, s + 0.06, 0.5, 0.75, 'sighead');
  }
  for (const d of [-0.28, -0.02, 0.24]) part(out, x, y, f, d, d + 0.2, -1.3, 1.3, 0.55, 0.07, 'pallet');
  for (const z of [0.82, 1.08]) part(out, x, y, f, -0.46, -0.4, -1.3, 1.3, z, 0.18, 'pallet');
};
// A bus shelter, open toward the road (`heading`): glass behind and at its ends in a dark frame, a teal roof
// with a mint edge, a seat inside, a lit panel at one end, and its stop's post beside it.
export const shelter: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, f = DIR[tag.heading ?? 'x'], s = left(f);
  const L = 3.0;
  for (const [fa, sa] of [[-0.8, -L], [-0.8, L], [0.7, -L], [0.7, L], [-0.8, 0]] as V2[]) part(out, x, y, f, fa - 0.07, fa + 0.07, sa - 0.07, sa + 0.07, 0, 2.9, 'sighead');
  part(out, x, y, f, -0.84, -0.78, -L, L, 0.35, 2.3, 'glass');
  part(out, x, y, f, -0.8, 0.35, -L - 0.03, -L + 0.03, 0.35, 2.3, 'glass');
  // (The lit panel at the other end.)
  part(out, x, y, f, -0.8, 0.7, L - 0.08, L + 0.08, 0.5, 2.1, 'sign');
  part(out, x, y, f, -0.7, 0.6, L - 0.11, L + 0.11, 0.7, 1.7, 'window');
  part(out, x, y, f, -1.05, 1.15, -L - 0.3, L + 0.3, 2.9, 0.16, 'wine', 0.05);
  part(out, x, y, f, 1.1, 1.2, -L - 0.3, L + 0.3, 2.84, 0.26, 'sun');
  // (The seat along its back.)
  part(out, x, y, f, -0.7, -0.25, -1.9, 1.9, 0.62, 0.09, 'pallet');
  for (const sa of [-1.6, 1.6]) part(out, x, y, f, -0.55, -0.45, sa - 0.05, sa + 0.05, 0, 0.62, 'sighead');
  // (The stop's post, a round mint plate on it.)
  const px = x + f[0] * 0.9 + s[0] * (L + 1.3), py = y + f[1] * 0.9 + s[1] * (L + 1.3);
  out.cylinder(px, py, 0, 0.1, 3.6, 'steel', 0.08, 6);
  disc(out, px + s[0] * 0.1, py + s[1] * 0.1, 3.2, s, 0.62, 0.08, 'sun', 14);
  disc(out, px + s[0] * 0.14, py + s[1] * 0.14, 3.2, s, 0.36, 0.08, 'sign', 14);
};
// A stretch of pavement: slabs, raised to the kerb's height, with a stone edge.
// (`s` 1: the piece round a junction's corner, behind its curved kerb: about the curve's centre (x, y), radius
// `w`, between the way `heading` and the way to its left, filling the corner out to the curve's centre.)
const PAVE_H = 0.3;
export const pavement: Drawer = (tag, boxes, out) => {
  if (tag.s !== 1) { for (const b of boxes) out.box(b.x, b.y, b.z, b.w, b.d, PAVE_H, { top: 'pave', side: 'kerb' }); return; }
  const d1 = DIR[tag.heading ?? 'x'], d2 = left(d1), r = tag.w ?? 7.3, F = r + 0.7, n = 10;
  // (From the curve's centre: the junction's corner is F back along both ways.)
  const at = (a: number, b: number): [number, number, number] => [tag.x + d1[0] * (a - F) + d2[0] * (b - F), 0, tag.y + d1[1] * (a - F) + d2[1] * (b - F)];
  const rim: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI / 2; rim.push(at(F - Math.sin(t) * r, F - Math.cos(t) * r)); }
  const hub = at(F, F);
  const pos: number[] = [];
  // (Each triangle turned so that it faces up, or out.)
  const up = (rim[1][2] - hub[2]) * (rim[0][0] - hub[0]) - (rim[1][0] - hub[0]) * (rim[0][2] - hub[2]) > 0;
  const tri = (a: number[], b: number[], c: number[], ha: number, hb: number, hc: number) => {
    if (up) pos.push(a[0], ha, a[2], b[0], hb, b[2], c[0], hc, c[2]); else pos.push(a[0], ha, a[2], c[0], hc, c[2], b[0], hb, b[2]);
  };
  const wall = (a: number[], b: number[]) => { tri(a, b, b, PAVE_H, PAVE_H, 0); tri(a, b, a, PAVE_H, 0, 0); };
  for (let i = 1; i < rim.length; i++) { tri(hub, rim[i], rim[i - 1], PAVE_H, PAVE_H, PAVE_H); wall(rim[i - 1], rim[i]); }
  // (And its two straight edges, where no pavement goes on from it.)
  wall(hub, rim[0]);
  wall(rim[n], hub);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  out.add(g, mat4.identity(), { top: 'pave', side: 'kerb' });
  g.dispose();
};
