// The countryside's and the edges' landmarks, each drawn as the thing it is rather than as the world model's
// stack of boxes: the solar farm by Reno ('solar'), barns ('barn'), silos ('silo') and the grain elevator
// ('elevator'), the water tower ('watertower'), cows ('cow'), the quarry ('quarry') and its crusher ('crusher');
// the fair's big top ('bigtop'), carousel ('carousel'), marquees ('marquee'), stalls ('stall') and balloon
// ('balloon'); the stadium's stands ('stand') and floodlights ('floodlight'); screens ('screen': the drive-in's,
// the scoreboard); the park's kiosk ('kiosk') and benches ('bench'); swans ('swan'), rowboats ('rowboat'), the
// campsite's fire ('campfire'), jetties ('jetty'), cabins ('cabin': the campsite's shop, the island's, the
// reservoir's boathouse) and the islands' grassy mounds ('islet'). Each keeps to its own footprint and stands on
// the ground (or floats on the water).
//
// Nothing here paints a surface 'glass' or 'window' unless it really is a window that is lit by night: a tent,
// a canopy or a screen has its own material (canvas, awning, sign), so that by night it does not light up as a
// patchwork of windows.
import { BufferAttribute, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Matrix4, Shape, Vector3 } from 'three';
import type { Box, Mat } from '../../miniature';
import type { Paint, Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import { GABLE, SLAB, fb, frontOf, hash, pitched, put, sideOf, window } from './buildings';
import type { Drawer } from './common';
import { Frame, hullBand, pane, shell } from './port';

// — shapes of our own, made once —

const cache = new Map<string, BufferGeometry>();
function once(key: string, make: () => BufferGeometry): BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = make();
    if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
    cache.set(key, g);
  }
  return g;
}

// A side view (pairs u, z: across and up) made solid one unit deep (0..1 along its own z): a gable, a roof's
// profile, a ballast bed, a rail.
export function profile(pts: number[]): BufferGeometry {
  return once(`prof|${pts.map((n) => n.toFixed(3)).join(',')}`, () => {
    const s = new Shape();
    s.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]);
    return new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 1 });
  });
}
const mx = new Matrix4();
// The same along y from y0, its u across x about xc (u toward +x).
export function runY(out: Shapes, g: BufferGeometry, xc: number, y0: number, z: number, len: number, paint: Paint) {
  mx.set(1, 0, 0, xc, 0, 1, 0, z, 0, 0, len, y0, 0, 0, 0, 1);
  out.add(g, mx, paint);
}

// A surface turned about the upright: rings of (radius, height) from the bottom up, `sides` round. With
// `part` 0 or 1, only every other side (from the first or the second): two calls in two paints make the
// stripes of a tent, a balloon's gores. `phase` turns it (radians). `square` above 2 makes it a rounded square in
// plan rather than a circle (a superellipse of that power). Smooth round, sharp at its rings; or, `smooth`, smooth
// across its rings too (a grassy mound, whose rings would show as steps).
export function revolve(rings: number[][], sides: number, part = 2, phase = 0, square = 2, smooth = false): BufferGeometry {
  return once(`rev|${rings.flat().join(',')}|${sides}|${part}|${phase.toFixed(3)}|${square}|${smooth}`, () => {
    const sq = (t: number) => (square === 2 ? 1 : 1 / (Math.abs(Math.cos(t)) ** square + Math.abs(Math.sin(t)) ** square) ** (1 / square));
    const out = (t: number): [number, number] => {
      const c = Math.cos(t), s = Math.sin(t);
      if (square === 2) return [c, s];
      const x = Math.sign(c) * Math.abs(c) ** (square - 1), y = Math.sign(s) * Math.abs(s) ** (square - 1), l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    const pos: number[] = [], nor: number[] = [];
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
    const P = (r: number, z: number, k: number) => { const t = phase + (k / sides) * Math.PI * 2, f = sq(t); return [Math.cos(t) * r * f, z, Math.sin(t) * r * f]; };
    const tri = (p: number[], q: number[], s: number[], np: number[], nq: number[], ns: number[]) => {
      a.fromArray(p); b.fromArray(q); c.fromArray(s);
      n.fromArray(np).add(e1.fromArray(nq)).add(e2.fromArray(ns));
      e1.subVectors(b, a); e2.subVectors(c, a);
      const flip = e1.cross(e2).dot(n) < 0;
      const vs = flip ? [p, s, q] : [p, q, s], ns2 = flip ? [np, ns, nq] : [np, nq, ns];
      vs.forEach((v) => pos.push(...v));
      ns2.forEach((v) => nor.push(...v));
    };
    // (Each band's slope in the profile; with `smooth`, each ring's the mean of the two bands that meet there.)
    const bands = rings.slice(1).map(([r1, z1], i) => {
      const [r0, z0] = rings[i], dr = r1 - r0, dz = z1 - z0, l = Math.hypot(dr, dz) || 1;
      return [dz / l, -dr / l];
    });
    const ringNormal = (i: number, band: number) => {
      if (!smooth) return bands[band];
      const a = bands[Math.max(0, i - 1)], b = bands[Math.min(bands.length - 1, i)], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    };
    for (let i = 0; i + 1 < rings.length; i++) {
      const [r0, z0] = rings[i], [r1, z1] = rings[i + 1];
      const [nr0, nz0] = ringNormal(i, i), [nr1, nz1] = ringNormal(i + 1, i);
      for (let k = 0; k < sides; k++) {
        if (part !== 2 && k % 2 !== part) continue;
        const N = (kk: number, nr: number, nz: number) => { const [ox, oy] = out(phase + (kk / sides) * Math.PI * 2); return [ox * nr, nz, oy * nr]; };
        const p00 = P(r0, z0, k), p01 = P(r0, z0, k + 1), p10 = P(r1, z1, k), p11 = P(r1, z1, k + 1);
        if (r0 > 1e-3) tri(p00, p01, p11, N(k, nr0, nz0), N(k + 1, nr0, nz0), N(k + 1, nr1, nz1));
        if (r1 > 1e-3) tri(p00, p11, p10, N(k, nr0, nz0), N(k + 1, nr1, nz1), N(k, nr1, nz1));
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    return g;
  });
}
// A revolved shape stood at (x, y, z).
export function turned(out: Shapes, g: BufferGeometry, x: number, y: number, z: number, paint: Paint) {
  out.add(g, mx.makeTranslation(x, z, y), paint);
}
// Striped: the even sides in one paint, the odd in another.
function striped(out: Shapes, rings: number[][], sides: number, x: number, y: number, z: number, a: Paint, b: Paint, phase = 0, square = 2) {
  turned(out, revolve(rings, sides, 0, phase, square), x, y, z, a);
  turned(out, revolve(rings, sides, 1, phase, square), x, y, z, b);
}
// A square pyramid on the ground's axes: base w by d at z, apex h above.
const PYRAMID = once('pyramid', () => new CylinderGeometry(0, Math.SQRT1_2, 1, 4, 1, false, Math.PI / 4).translate(0, 0.5, 0));
function pyramid(out: Shapes, cx: number, cy: number, z: number, w: number, d: number, h: number, paint: Paint) {
  out.add(PYRAMID, mx.makeScale(w, h, d).setPosition(cx, z, cy), paint);
}
// A single upward face, a unit square about its middle (a line laid on a panel).
const TOP = once('top', () => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  return g;
});
// A slab leaning along a line of a side view across x (from (ua, za) to (ub, zb), u from cx), `len` along y
// from its middle cy, t thick, standing outward of the line: a roof's slope.
// (`over`: how far it runs on past each end, at a and at b.)
function slope(out: Shapes, cx: number, cy: number, ua: number, za: number, ub: number, zb: number, len: number, t: number, paint: Paint, over = 0.15, overB = over) {
  const a = Math.atan2(zb - za, ub - ua), l = Math.hypot(ub - ua, zb - za) + over + overB;
  const nu = -Math.sin(a), nz = Math.cos(a), on = (overB - over) / 2;
  put(out, SLAB, cx + (ua + ub) / 2 + (nu * t) / 2 + Math.cos(a) * on, cy, (za + zb) / 2 + (nz * t) / 2 + Math.sin(a) * on, l, t, len, paint, 0, 0, a);
}
// How far a steep slope `t` thick may run on past the knee `k` where a shallower one above it begins (from `k` to
// `u`), so that its top corner stays under the shallow one's top and never pokes up through it.
function kneeOver(k: [number, number], from: [number, number], u: [number, number], t: number) {
  const lo = Math.atan2(k[1] - from[1], k[0] - from[0]), up = Math.atan2(u[1] - k[1], u[0] - k[0]);
  // (Each slab lies on the outer, upper side of its line: the normals pointing up.)
  const sLo = Math.sign(Math.cos(lo)) || 1, nLo = [-Math.sin(lo) * sLo, Math.cos(lo) * sLo], dir = [Math.cos(lo), Math.sin(lo)];
  const sUp = Math.sign(Math.cos(up)) || 1, nUp = [-Math.sin(up) * sUp, Math.cos(up) * sUp];
  const along = dir[0] * nUp[0] + dir[1] * nUp[1], room = t * (1 - (nLo[0] * nUp[0] + nLo[1] * nUp[1])) - 0.03;
  return along > 1e-3 ? Math.max(0, Math.min(0.15, room / along)) : 0.15;
}

// — the solar farm —

// A row of the solar farm: tables of panels tilted 25° to the south and the sun (toward +y), each a dark blue
// slab in a light aluminium frame, its cells' lines on its face, on two rows of posts; gaps between the
// tables and between the rows, so the ground shows through.
const TILT = (25 * Math.PI) / 180;
export const solar: Drawer = (tag, _boxes, out) => {
  const x0 = tag.x, y0 = tag.y, W = tag.w ?? 104, D = tag.d ?? 6;
  const L = 4.8, LOW = 0.85, T = 0.14;
  const run = L * Math.cos(TILT), rise = L * Math.sin(TILT);
  const yLow = y0 + D / 2 + run / 2, yHigh = yLow - run;
  const cy = (yLow + yHigh) / 2, cz = LOW + rise / 2 + T / 2;
  // (The panel's face: a little above the slab's top, along its normal.)
  const o = T / 2 + 0.012, fy = cy + Math.sin(TILT) * o, fz = cz + Math.cos(TILT) * o;
  const n = 4, gap = 1.0, tl = (W - (n - 1) * gap) / n;
  for (let i = 0; i < n; i++) {
    const tx = x0 + i * (tl + gap), mid = tx + tl / 2;
    const from = out.size;
    put(out, SLAB, mid, cy, cz, tl, T, L, { top: 'solar', side: 'metal' }, 0, TILT);
    // (No two tables' glass quite alike.)
    out.tone(from, (hash(mid, y0) - 0.5) * 0.07);
    // The frame's lip round the face, the line between the two rows of modules, and the modules' joints.
    for (const s of [-1, 1]) put(out, TOP, mid, fy - s * Math.cos(TILT) * (L / 2 - 0.07), fz + s * Math.sin(TILT) * (L / 2 - 0.07), tl, 1, 0.14, 'metal', 0, TILT);
    put(out, TOP, mid, fy, fz, tl - 0.2, 1, 0.09, 'metal', 0, TILT);
    const m = Math.round(tl / 2.1);
    for (let k = 0; k <= m; k++) put(out, TOP, tx + 0.06 + (k * (tl - 0.12)) / m, fy, fz, k === 0 || k === m ? 0.14 : 0.09, 1, L - 0.1, 'metal', 0, TILT);
    // Posts: short ones at the low edge, tall ones at the high edge, a cross rail at the foot of each pair.
    const posts = Math.max(2, Math.round(tl / 8.4) + 1);
    for (let k = 0; k < posts; k++) {
      const px = tx + 0.6 + (k * (tl - 1.2)) / (posts - 1);
      const yf = yLow - 0.55, yb = yHigh + 0.55;
      const zf = LOW + (yLow - yf) * Math.tan(TILT) - 0.05, zb = LOW + (yLow - yb) * Math.tan(TILT) - 0.05;
      shell(out, px - 0.08, yf - 0.08, 0, 0.16, 0.16, zf, 'steel', 'xy');
      shell(out, px - 0.08, yb - 0.08, 0, 0.16, 0.16, zb, 'steel', 'xy');
      shell(out, px - 0.06, yb, 0.05, 0.12, yf - yb, 0.14, 'steel', 'xz');
    }
  }
  // At the end of the first row, the inverter station that gathers the farm's power.
  if (tag.y === 206) {
    out.box(x0 + W + 2, y0 - 0.5, 0, 3.2, 5, 2.6, { top: 'roofmetal', side: 'white' }, 0.12);
    fb(out, sideOf(x0 + W + 2, y0 - 0.5, 3.2, 5), y0 + 0.4, 1.4, 0.3, 1.9, -0.05, 0.04, 'dockdoor');
    out.box(x0 + W + 2.3, y0 + 4.9, 0, 2.6, 1.8, 1.8, { top: 'metal', side: 'steel' });
  }
};

// — the farm —

// A barn: timber walls, painted a weathered barn red, under a gambrel roof (its ridge front to back, its gable end to the camera), big double
// doors with white frames and cross braces, a hay door and its hood up in the gable, windows along the side,
// a cupola on the ridge. The larger barn in the west has a lean-to on its side, open, with hay bales.
export const barn: Drawer = (tag, boxes, out) => {
  const b0 = boxes[0];
  const x = tag.x, y = tag.y, w = tag.w ?? b0.w, d = tag.d ?? b0.d, h = tag.h ?? b0.h;
  const west = tag.s === 1;
  const wall: MaterialName = 'barn', roof: MaterialName = west ? 'steel' : 'roofmetal';
  const hw = h * 0.62, R = h * 0.62 + 1.2, half = w / 2, cx = x + w / 2, cy = y + d / 2;
  const knee = [half * 0.64, hw + R * 0.6];
  out.box(x, y, 0, w, d, hw, wall);
  runY(out, profile([-half + 0.04, hw - 0.01, half - 0.04, hw - 0.01, knee[0] - 0.03, knee[1], 0, hw + R - 0.04, -knee[0] + 0.03, knee[1]]), cx, y + 0.04, 0, d - 0.08, wall);
  // The roof: four slopes, over the walls' tops a little.
  const eave = [half + 0.4, hw - 0.4 * ((knee[1] - hw) / (half - knee[0]))];
  for (const s of [-1, 1]) {
    // (The steep lower slope stops at the knee under the shallow one, never through it.)
    const atKnee = kneeOver([s * knee[0], knee[1]], [s * eave[0], eave[1]], [0, hw + R], 0.26);
    slope(out, cx, cy, s < 0 ? -eave[0] : knee[0], s < 0 ? eave[1] : knee[1], s < 0 ? -knee[0] : eave[0], s < 0 ? knee[1] : eave[1], d + 0.8, 0.26, { top: roof, side: 'white' }, s < 0 ? 0.15 : atKnee, s < 0 ? atKnee : 0.15);
    slope(out, cx, cy, s < 0 ? -knee[0] : 0, s < 0 ? knee[1] : hw + R, s < 0 ? 0 : knee[0], s < 0 ? hw + R : knee[1], d + 0.8, 0.26, { top: roof, side: 'white' });
  }
  const front = frontOf(x, y, w, d), side = sideOf(x, y, w, d);
  // The doors: two leaves in a white frame, each with its cross.
  const dw = Math.min(w * 0.46, 9), dh = hw * 0.84, lw = dw / 2;
  // Its base: a low course of stone, a little proud of the walls, round the seen sides (not across the doors),
  // so the walls stand on something and do not meet the ground in a bare line. (The side's run takes the
  // corner, the front's stop short of it: no two tops in one plane.)
  const sb = 0.75, so = 0.16;
  fb(out, side, y, d + so, 0, sb, -0.02, so, 'rock', 0.05);
  fb(out, front, x - so, cx - dw / 2 - 0.35 - (x - so), 0, sb, -0.02, so, 'rock', 0.05);
  fb(out, front, cx + dw / 2 + 0.35, x + w - (cx + dw / 2 + 0.35), 0, sb, -0.02, so, 'rock', 0.05);
  // (And a worn timber sill across the doorway, flush with the ground.)
  fb(out, front, cx - dw / 2 - 0.35, dw + 0.7, 0, 0.12, 0.1, 0.42, 'trunk');
  fb(out, front, cx - dw / 2 - 0.35, dw + 0.7, 0, dh + 0.35, -0.02, 0.1, 'white');
  for (const k of [0, 1]) {
    const u = cx - dw / 2 + k * lw;
    fb(out, front, u + 0.08, lw - 0.16, 0.05, dh - 0.05, 0, 0.16, wall);
    for (const zz of [0.05, dh / 2 - 0.1, dh - 0.25]) fb(out, front, u + 0.08, lw - 0.16, zz, 0.2, 0.16, 0.22, 'white');
    for (const uu of [u + 0.08, u + lw - 0.28]) fb(out, front, uu, 0.2, 0.05, dh - 0.05, 0.16, 0.22, 'white');
    for (const half2 of [0, 1]) {
      const z0 = half2 ? dh / 2 + 0.1 : 0.25, z1 = half2 ? dh - 0.25 : dh / 2 - 0.1;
      const a = Math.atan2(z1 - z0, lw - 0.56), l = Math.hypot(z1 - z0, lw - 0.56);
      for (const sgn of [-1, 1]) put(out, SLAB, u + lw / 2, y + d + 0.19, (z0 + z1) / 2, l, 0.16, 0.06, 'white', 0, 0, sgn * a);
    }
  }
  // The hay door up in the gable, with its hood and the hoist's beam.
  const hz = hw + 0.5, hd = Math.min(2.6, R * 0.45);
  fb(out, front, cx - 1.3, 2.6, hz - 0.2, hd + 0.4, -0.02, 0.08, 'white');
  fb(out, front, cx - 1.1, 2.2, hz, hd, 0, 0.14, wall);
  for (const sgn of [-1, 1]) put(out, SLAB, cx, y + d + 0.16, hz + hd / 2, Math.hypot(2.0, hd - 0.2), 0.14, 0.05, 'white', 0, 0, sgn * Math.atan2(hd - 0.2, 2.0));
  put(out, GABLE, cx, y + d + 0.5, hw + R - 1.25, 1.6, 0.9, 1.3, roof, 0);
  fb(out, front, cx - 0.15, 0.3, hw + R - 1.45, 0.25, 0, 1.15, 'trunk');
  // Windows along the side.
  const nwin = Math.max(2, Math.round(d / 5.5));
  for (let i = 0; i < nwin; i++) {
    const u = y + (d * (i + 0.5)) / nwin - 0.7;
    fb(out, side, u - 0.15, 1.7, hw * 0.45 - 0.15, 1.5, -0.02, 0.08, 'white');
    fb(out, side, u, 1.4, hw * 0.45, 1.2, 0, 0.1, 'window');
  }
  fb(out, side, y, d, hw - 0.3, 0.3, -0.02, 0.08, 'white');
  // The cupola, its little roof and the weathervane.
  out.box(cx - 0.9, cy - 0.9, hw + R - 0.5, 1.8, 1.8, 1.7, { top: 'white', side: 'white' });
  pyramid(out, cx, cy, hw + R + 1.2, 2.5, 2.5, 1.3, roof);
  out.rod([cx, cy, hw + R + 2.4], [cx, cy, hw + R + 3.6], 0.05, 'dark', 4);
  out.box(cx - 0.5, cy - 0.04, hw + R + 3.3, 1.0, 0.08, 0.2, 'dark');
  if (west) {
    // A lean-to on the side, open, with bales of hay under it.
    const lx = x + w, lw2 = 5, lz = hw - 0.3;
    slope(out, lx, cy, -0.1, lz, lw2 + 0.4, 3.0, d - 1.5, 0.2, { top: roof, side: 'white' }, 0.05);
    for (const py of [y + 1, y + d - 1.3]) out.box(lx + lw2 - 0.3, py, 0, 0.3, 0.3, 3.1, 'trunk');
    for (let i = 0; i < 3; i++) out.box(lx + 0.6, y + 2 + i * 3.4, 0, 2.6, 3, 1.4, { top: 'wheat', side: 'pallet' }, 0.15);
    out.box(lx + 0.6, y + 3.6, 1.4, 2.6, 3, 1.3, { top: 'wheat', side: 'pallet' }, 0.15);
  }
};

// A silo: a tall round tower of concrete staves with steel hoops, a domed cap, a ladder up its seen side; on
// the farm in the west, a spout from the elevator to its top.
export const silo: Drawer = (_tag, boxes, out) => {
  const b = boxes[0];
  const r = b.w / 2 - 0.05, cx = b.x + b.w / 2, cy = b.y + b.d / 2, H = b.h;
  out.cylinder(cx, cy, 0, r, H, { top: 'roofmetal', side: 'white' }, r, 16);
  turned(out, revolve([[r + 0.08, 0], [r + 0.08, 0.6]], 16), cx, cy, 0, 'concrete');
  // Its footing: a wide, low ring of poured concrete round its foot, its top edge bevelled, so it stands on
  // something and not straight out of the ground.
  turned(out, revolve([[r + 0.8, 0], [r + 0.78, 0.22], [r + 0.6, 0.36], [r + 0.08, 0.38]], 20), cx, cy, 0, 'concrete');
  for (let z = 3; z < H - 1; z += H > 18 ? 4.5 : 3.6) turned(out, revolve([[r + 0.05, 0], [r + 0.05, 0.14]], 16), cx, cy, z, 'steel');
  turned(out, revolve([[r + 0.1, 0], [r * 0.82, r * 0.42], [r * 0.4, r * 0.7], [0, r * 0.78]], 16), cx, cy, H, 'roofmetal');
  out.cylinder(cx, cy, H + r * 0.74, 0.35, 0.5, 'steel', 0.35, 6);
  // The ladder, on the corner toward the camera.
  const lx = cx + r * 0.72, ly = cy + r * 0.72;
  for (const s of [-1, 1]) shell(out, lx + s * 0.32 - 0.05, ly - s * 0.32 - 0.05, 0.8, 0.1, 0.1, H - 0.6, 'steel', 'xy');
  for (let z = 1.4; z < H; z += 1.6) shell(out, lx - 0.33, ly - 0.02, z, 0.66, 0.04, 0.07, 'steel', 'xy');
  if (cx < 0) out.rod([cx, cy - r - 1.6, 28.5], [cx, cy - r * 0.2, H + r * 0.7], 0.22, 'steel', 6);
};

// The grain elevator behind the silos: a tall concrete block of bins, pilasters up its seen faces, the
// headhouse on top with its windows, and the bucket leg rising beside it.
export const elevator: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const x = tag.x, y = tag.y, w = tag.w ?? b.w, d = tag.d ?? b.d, H = (tag.h ?? b.h) - 4;
  out.box(x, y, 0, w, d, H, { top: 'roof', side: 'concrete' });
  const front = frontOf(x, y, w, d), side = sideOf(x, y, w, d);
  for (let u = x + 2.5; u < x + w - 1; u += 3.5) fb(out, front, u - 0.4, 0.8, 0, H, -0.05, 0.3, 'white');
  for (let u = y + 2.5; u < y + d - 1; u += 3.5) fb(out, side, u - 0.4, 0.8, 0, H, -0.05, 0.3, 'white');
  fb(out, front, x, w, H - 1.2, 1.2, -0.05, 0.36, 'white');
  // The headhouse.
  const hx = x + w * 0.5, hwid = 12;
  out.box(hx, y + 1, H, hwid, d - 2, 7, { top: 'roofmetal', side: 'wall2' });
  fb(out, frontOf(hx, y + 1, hwid, d - 2), hx + 1, hwid - 2, H + 3.2, 1.2, -0.05, 0.06, 'window');
  fb(out, sideOf(hx, y + 1, hwid, d - 2), y + 2.2, d - 4.4, H + 3.2, 1.2, -0.05, 0.06, 'window');
  fb(out, frontOf(hx, y + 1, hwid, d - 2), hx, hwid, H + 6.6, 0.4, -0.05, 0.2, 'white');
  out.box(x + w - 4, y + d - 2.5, 0, 2.2, 2.2, H + 9, { top: 'roofmetal', side: 'steel' });
};

// A farm's machine shed: walls of profiled steel, a shallow pitched roof, a roller door on its front.
export const shed: Drawer = (_tag, boxes, out) => {
  const b = boxes[0];
  const x = b.x, y = b.y, w = b.w, d = b.d, h = Math.max(2.6, b.h);
  const alongX = w >= d;
  out.box(x, y, 0, w, d, h, { top: 'roofmetal', side: 'wall3' });
  put(out, GABLE, x + w / 2, y + d / 2, h, (alongX ? d : w) + 0.5, 0.9, (alongX ? w : d) + 0.5, 'roofmetal', alongX ? Math.PI / 2 : 0);
  const front = frontOf(x, y, w, d), side = sideOf(x, y, w, d);
  for (let u = x + 0.6; u < x + w - 0.3; u += 0.9) fb(out, front, u, 0.18, 0.1, h - 0.15, -0.02, 0.06, 'steel');
  for (let u = y + 0.6; u < y + d - 0.3; u += 0.9) fb(out, side, u, 0.18, 0.1, h - 0.15, -0.02, 0.06, 'steel');
  fb(out, front, x + w * 0.2, w * 0.45, 0, h * 0.78, -0.02, 0.1, 'dockdoor');
};

// A fuel pump under the canopy: a white cabinet on an island, a teal head with its price display (a sign, softly
// lit by night), a hose on each side.
export const pump: Drawer = (_tag, boxes, out) => {
  const b = boxes[0];
  out.box(b.x - 0.4, b.y - 0.6, 0, b.w + 0.8, b.d + 1.2, 0.3, { top: 'concrete', side: 'kerb' });
  out.box(b.x + 0.25, b.y + 0.3, 0.3, b.w - 0.5, b.d - 0.6, b.h - 1.3, { top: 'white', side: 'white' }, 0.08);
  out.box(b.x + 0.15, b.y + 0.2, b.h - 1.0, b.w - 0.3, b.d - 0.4, 1.0, { top: 'wine', side: 'wine' }, 0.08);
  fb(out, sideOf(b.x + 0.15, b.y + 0.2, b.w - 0.3, b.d - 0.4), b.y + 0.6, b.d - 1.2, b.h - 0.85, 0.6, -0.02, 0.04, 'sign');
  for (const s of [-1, 1]) out.rod([b.x + b.w / 2, b.y + b.d / 2 + s * (b.d / 2 - 0.28), b.h - 1.5], [b.x + b.w / 2 + 0.3, b.y + b.d / 2 + s * (b.d / 2 + 0.05), 1.1], 0.06, 'dark', 3);
};

// The water tower: a round tank with a cone roof and a catwalk, on four splayed legs braced across.
export const watertower: Drawer = (tag, _boxes, out) => {
  const cx = tag.x, cy = tag.y, H = tag.h ?? 12, r = 6;
  const foot = 5.4, head = 3.9;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  corners.forEach(([sx, sy]) => out.rod([cx + sx * foot, cy + sy * foot, 0], [cx + sx * head, cy + sy * head, H + 0.4], 0.36, 'steel', 6));
  corners.forEach(([sx, sy], i) => {
    const [tx, ty] = corners[(i + 1) % 4];
    const at = (k: number, z: number): [number, number, number] => {
      const s = foot + (head - foot) * (z / (H + 0.4));
      return [cx + (sx + (tx - sx) * k) * s, cy + (sy + (ty - sy) * k) * s, z];
    };
    out.rod(at(0, 0.6), at(1, H * 0.5), 0.1, 'steel', 4);
    out.rod(at(1, 0.6), at(0, H * 0.5), 0.1, 'steel', 4);
    out.rod(at(0, H * 0.5), at(1, H * 0.5), 0.12, 'steel', 4);
  });
  for (const [sx, sy] of corners) out.cylinder(cx + sx * foot, cy + sy * foot, 0, 0.7, 0.5, 'concrete', 0.6, 6);
  turned(out, revolve([[0.8, H - 1.6], [r, H + 0.4]], 16), cx, cy, 0, 'white');
  out.cylinder(cx, cy, H + 0.4, r, 5.4, { top: 'roofmetal', side: 'white' }, r, 20);
  turned(out, revolve([[r + 0.02, 0], [r + 0.02, 0.8]], 20), cx, cy, H + 3.0, 'wine');
  turned(out, revolve([[r + 0.25, 0], [r * 0.18, 2.4], [0, 2.5]], 20), cx, cy, H + 5.8, 'roofmetal');
  out.rod([cx, cy, H + 8.2], [cx, cy, H + 9.6], 0.06, 'dark', 4);
  // The catwalk round the tank's foot, and its rail.
  turned(out, revolve([[r + 0.9, 0], [r + 0.9, 0.12], [r, 0.12]], 20), cx, cy, H + 0.4, 'steel');
  turned(out, revolve([[r + 0.88, 0], [r + 0.88, 0.08]], 20), cx, cy, H + 1.35, 'steel');
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    if (Math.cos(a) + Math.sin(a) < -0.4) continue;
    out.box(cx + Math.cos(a) * (r + 0.86) - 0.04, cy + Math.sin(a) * (r + 0.86) - 0.04, H + 0.5, 0.08, 0.08, 0.95, 'steel');
  }
};

// A cow, grazing: a body, four legs, its head down to the grass; black and white, black, or brown.
export const cow: Drawer = (tag, _boxes, out) => {
  const f = new Frame(out, tag.x, tag.y, tag.heading ?? 'x');
  const coat: MaterialName = tag.mat === 'dark' ? 'dark' : tag.mat === 'pallet' ? 'trunk' : 'white';
  const r = hash(tag.x, tag.y);
  f.box(-1.35, -0.58, 0.95, 2.6, 1.16, 1.0, coat);
  for (const lx of [-1.15, 0.85]) for (const ly of [-0.5, 0.24]) f.box(lx, ly, 0, 0.26, 0.26, 1.0, coat);
  // Grazing, or looking up.
  const down = r < 0.6;
  f.box(1.15, -0.3, down ? 0.35 : 1.5, 0.5, 0.6, down ? 0.95 : 0.6, coat);
  f.box(1.55, -0.32, down ? 0.1 : 1.45, 0.62, 0.64, 0.55, coat);
  f.box(2.12, -0.28, down ? 0.1 : 1.45, 0.16, 0.56, 0.34, 'skin');
  f.box(1.6, -0.48, down ? 0.62 : 1.95, 0.18, 0.96, 0.12, coat === 'white' ? 'white' : 'dark');
  f.rod([-1.35, 0, 1.85], [-1.55, 0.1, 0.9], 0.07, coat, 4);
  if (coat === 'white') {
    // Black patches.
    const px = -1.0 + r * 0.9;
    f.box(px, -0.6, 1.3, 0.9, 1.2, 0.68, 'dark');
    f.box(px + 1.1, -0.15, 1.6, 0.6, 0.77, 0.38, 'dark');
  }
};

// — the quarry —

// A quarry cut into the ground: terraced benches stepping down into the pit (the ground has a hole over it:
// miniature.ts), its rim flush with the plain, its floor DEEP below it; the camera looks down into it, at the far
// walls' steps, while the near walls' faces turn away from it under the plain's edge. A haul road comes down a
// ramp through a cut in the near benches; on the floor, heaps of broken rock, a dumper and an excavator at work
// (in a plant's yellow, which does not shine by night as a vest's does).
const DEEP = 14;
export const quarry: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const x0 = tag.x, y0 = tag.y, W = tag.w ?? b.w, D = tag.d ?? b.d;
  const IX = 9, IY = 11, STEP = DEEP / 4, BOTTOM = -DEEP - 0.3, BANK = 3;
  const face: Paint = { top: 'soil', side: 'rock' };
  // (The haul road comes in from the south, through the near benches.)
  const roadX = x0 + W * 0.42, roadW = 7;
  // Each bench one solid, round the pit and cut for the road (cut back on the slant where the cut's banks are:
  // below): no faces between pieces of it, which would meet its top along its seams and show there as dotted
  // lines.
  for (let k = 0; k < 4; k++) {
    const ax = x0 + k * IX, ay = y0 + k * IY, aw = W - 2 * k * IX, ad = D - 2 * k * IY;
    const top = -k * STEP, h = top - BOTTOM;
    const ring = [ax, ay, ax + aw, ay, ax + aw, ay + ad, roadX + roadW, ay + ad, roadX + roadW + BANK, ay + ad - IY, ax + aw - IX, ay + ad - IY,
      ax + aw - IX, ay + IY, ax + IX, ay + IY, ax + IX, ay + ad - IY, roadX - BANK, ay + ad - IY, roadX, ay + ad, ax, ay + ad];
    const s = new Shape();
    s.moveTo(ring[0], -ring[1]);
    for (let i = 2; i < ring.length; i += 2) s.lineTo(ring[i], -ring[i + 1]);
    const g = new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 1 });
    // (The shape's x, y on the ground as the world's x, -y; its depth up.)
    out.add(g, mx.set(1, 0, 0, 0, 0, 0, 1, BOTTOM, 0, -1, 0, 0, 0, 0, 0, 1), face);
    g.dispose();
  }
  // The cut's sides: banks of rock battered back from the ramp's edges at one slope all the way down, BANK out
  // from the road at each bench's top (the benches are cut back to them: see the ring above). Each bench's piece
  // of a bank is a wedge whose top lies in the one plane, so the cut's side reads as one face, sunlit, its top
  // edge stepping with the benches; never a row of upright triangles, one a bench, as a plain cut's wall would.
  const wedge = (pts: number[][]) => {
    // (A prism from its sloping top down to the pit's bottom, its faces turned outward.)
    const [p1, p2, p3] = pts, low = pts.map(([x, , z]) => [x, BOTTOM, z]);
    const c = [0, 1, 2].map((i) => (pts.reduce((sum, q) => sum + q[i], 0) + low.reduce((sum, q) => sum + q[i], 0)) / 6);
    const faces = [[p1, p2, p3], [low[0], low[2], low[1]], [p1, low[0], low[1], p2], [p2, low[1], low[2], p3], [p3, low[2], low[0], p1]];
    const tris: number[] = [];
    for (const f of faces) for (let i = 1; i + 1 < f.length; i++) {
      let [a, b, d] = [f[0], f[i], f[i + 1]];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]) < 0) [b, d] = [d, b];
      tris.push(...a, ...b, ...d);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(tris), 3));
    g.computeVertexNormals();
    out.add(g, mx.identity(), face);
    g.dispose();
  };
  for (let k = 0; k < 4; k++) {
    // (In the drawing's own axes: x, up, the world's y. The ramp falls one bench's height through each.)
    const yS = y0 + D - k * IY, yN = yS - IY, zS = -k * STEP, zN = -(k + 1) * STEP;
    wedge([[roadX, zS, yS], [roadX - BANK, zS, yN], [roadX, zN, yN]]);
    wedge([[roadX + roadW, zS, yS], [roadX + roadW + BANK, zS, yN], [roadX + roadW, zN, yN]]);
  }
  const fx = x0 + 4 * IX, fy = y0 + 4 * IY, fw = W - 8 * IX, fd = D - 8 * IY;
  out.box(fx, fy, BOTTOM, fw, fd, -DEEP - BOTTOM, 'sand');
  // The ramp: from the rim down to the floor, a slab laid on the slope of the cut.
  const run = y0 + D - (fy + fd), len = Math.hypot(run, DEEP), lean = Math.atan2(DEEP, run);
  put(out, SLAB, roadX + roadW / 2, fy + fd + run / 2, -DEEP / 2 - 0.3, roadW, 0.6, len, 'sand', 0, -lean);
  // (And the floor on under it, where the ramp's foot meets it.)
  out.box(roadX, fy + fd, BOTTOM, roadW, run, -DEEP - BOTTOM, 'sand');
  // Heaps of broken rock, at the foot of the far walls.
  const z = -DEEP;
  for (let i = 0; i < 6; i++) {
    const hx = fx + 2 + (i % 3) * (fw / 3), hy = fy + 2 + Math.floor(i / 3) * 4 + hash(i, x0) * 2;
    out.blob(hx + 1.5, hy + 1.5, z + 0.1, 2.4, 2.0, 1.2 + hash(x0, i) * 1.2, 'rock', 0);
  }
  // The dumper, its bed tipped up a little, and the excavator on its tracks, its arm in the rock.
  const dx = fx + fw * 0.55, dy = fy + fd * 0.6;
  out.box(dx, dy, z + 0.9, 7, 3.4, 0.5, 'dark');
  out.box(dx + 5, dy, z + 1.4, 2.2, 3.4, 2.6, 'plant');
  out.box(dx + 5.6, dy + 0.3, z + 2.9, 1.5, 2.8, 0.9, 'glasscab');
  put(out, SLAB, dx + 2.4, dy + 1.7, z + 2.8, 5.0, 2.2, 3.6, 'plant', Math.PI / 2, 0, 0.08);
  for (const wx of [dx + 1.2, dx + 2.8, dx + 6.1]) for (const wy of [dy - 0.1, dy + 2.9]) out.box(wx - 0.75, wy, z, 1.5, 0.6, 1.5, 'tyre', 0.3);
  const ex = fx + 4, ey = fy + fd - 7;
  for (const ty of [ey, ey + 3.2]) out.box(ex, ty, z + 0.1, 5.2, 1.1, 1.0, 'rubber', 0.3);
  out.box(ex + 0.6, ey + 0.4, z + 1.1, 4, 3.6, 1.4, 'plant', 0.2);
  out.box(ex + 2.6, ey + 0.6, z + 2.5, 1.6, 1.6, 1.6, { top: 'plant', side: 'glasscab' }, 0.1);
  out.rod([ex + 4.4, ey + 2.4, z + 2.4], [ex + 7.2, ey + 2.4, z + 5.4], 0.35, 'plant', 6);
  out.rod([ex + 7.2, ey + 2.4, z + 5.4], [ex + 8.8, ey + 2.4, z + 1.4], 0.28, 'plant', 6);
  out.box(ex + 8.2, ey + 1.6, z + 0.3, 1.4, 1.6, 1.2, 'dark');
};

// The quarry's crusher house, its conveyor climbing out over the stockpile of crushed stone.
export const crusher: Drawer = (_tag, boxes, out) => {
  const [house, belt] = boxes;
  const hx = house.x, hy = house.y, hwid = house.w, hd = house.d, hh = house.h - 1.5;
  out.box(hx, hy, 0, hwid, hd, hh, { top: 'roofmetal', side: 'wall3' });
  put(out, GABLE, hx + hwid / 2, hy + hd / 2, hh, hwid + 0.6, 1.6, hd + 0.6, 'roofmetal', 0);
  fb(out, frontOf(hx, hy, hwid, hd), hx + 2, 4, 0, 4.4, -0.04, 0.08, 'dockdoor');
  fb(out, sideOf(hx, hy, hwid, hd), hy + 1.2, hd - 2.4, hh - 2.4, 1.0, -0.04, 0.06, 'window');
  const bx0 = hx + hwid, bx1 = belt.x + belt.w - 1, z0 = hh - 0.6, z1 = 5.2, by = belt.y + belt.d / 2;
  const a = Math.atan2(z0 - z1, bx1 - bx0), l = Math.hypot(bx1 - bx0, z0 - z1);
  put(out, SLAB, (bx0 + bx1) / 2, by, (z0 + z1) / 2, 1.6, 0.45, l, { top: 'rubber', side: 'steel' }, Math.PI / 2, a);
  for (let k = 1; k < 4; k++) {
    const px = bx0 + (k / 4) * (bx1 - bx0), pz = z0 + (k / 4) * (z1 - z0);
    for (const s of [-1, 1]) out.rod([px, by + s * 0.6, 0], [px, by + s * 0.6, pz - 0.3], 0.1, 'steel', 4);
  }
  turned(out, revolve([[4.6, 0], [3.2, 2.4], [0.6, 4.4], [0, 4.5]], 12), bx1 + 0.5, by, 0, 'rock');
};

// — the fair —

// The big top: a striped drum and roof, peaked over two king poles with pennants, guy ropes to the ground, a
// porch over the way in, and a string of lights round its eave by night.
export const bigtop: Drawer = (tag, _boxes, out) => {
  // (In plan a rounded square, as the big tops that tour with four king poles are: it fills its ground.)
  const w = tag.w ?? 44, cx = tag.x + w / 2, cy = tag.y + w / 2, R = w / 2 - 1.6, SQ = 3.2;
  const A: MaterialName = 'wine', B: MaterialName = 'white';
  striped(out, [[R, 0], [R, 5.6]], 32, cx, cy, 0, B, A, 0, SQ);
  striped(out, [[R + 0.7, 5.4], [R * 0.8, 9.6], [R * 0.52, 14.6], [R * 0.22, 19.2], [1.2, 21.4], [0, 21.6]], 32, cx, cy, 0, A, B, 0, SQ);
  turned(out, revolve([[R + 0.72, 5.25], [R + 0.72, 5.45]], 32, 2, 0, SQ), cx, cy, 0, 'brandlight');
  // (Under the roof's eave, a face looking down: unseen, but it closes the roof, so that its shadow is whole.)
  turned(out, revolve([[0, 5.4], [R + 0.7, 5.4]], 32, 2, 0, SQ), cx, cy, 0, 'canvas');
  for (const s of [-1, 1]) {
    out.cylinder(cx + s * 3.5, cy, 18.4, 0.3, 8.2, 'white', 0.2, 6);
    out.rod([cx + s * 3.5, cy, 26.3], [cx + s * 3.5 + 2.6, cy + 0.01, 25.5], 0.35, 'awning', 3);
  }
  // Guy ropes and their pegs, round the side the camera sees.
  const edge = (a: number) => 1 / (Math.abs(Math.cos(a)) ** SQ + Math.abs(Math.sin(a)) ** SQ) ** (1 / SQ);
  for (let k = 0; k < 12; k++) {
    const a = -Math.PI * 0.35 + (k / 11) * Math.PI * 1.2;
    const ca = Math.cos(a) * edge(a), sa = Math.sin(a) * edge(a);
    out.rod([cx + ca * (R + 0.7), cy + sa * (R + 0.7), 5.4], [cx + ca * (R + 2.2), cy + sa * (R + 2.2), 0], 0.05, 'metal', 3);
  }
  // The porch over the way in, toward the camera.
  const a = Math.PI / 4, k = edge(a), px = cx + Math.cos(a) * (R * k + 1.2), py = cy + Math.sin(a) * (R * k + 1.2);
  put(out, GABLE, px, py, 0, 5.2, 4.6, 5, A, a);
  put(out, SLAB, px + Math.cos(a) * 2.48, py + Math.sin(a) * 2.48, 1.6, 2.6, 3.2, 0.06, 'dark', a);
};

// The carousel: a round platform, a striped canopy on its centre column with a valance and lights round it,
// and horses on their poles.
export const carousel: Drawer = (tag, _boxes, out) => {
  const cx = tag.x, cy = tag.y, R = 8.2;
  out.cylinder(cx, cy, 0, R, 1.0, { top: 'deck', side: 'white' }, R, 24);
  out.cylinder(cx, cy, 1.0, 1.4, 5.6, 'sun', 1.4, 12);
  striped(out, [[R + 1.0, 6.6], [R * 0.6, 8.4], [0.6, 9.8], [0, 9.9]], 16, cx, cy, 0, 'wine', 'white');
  striped(out, [[R + 1.0, 5.7], [R + 1.0, 6.65]], 16, cx, cy, 0, 'white', 'wine');
  turned(out, revolve([[R + 1.02, 5.85], [R + 1.02, 6.05]], 24), cx, cy, 0, 'brandlight');
  // (The canopy closed underneath, so that its shadow is whole: see bigtop.)
  turned(out, revolve([[0, 5.7], [R + 1.0, 5.7]], 16), cx, cy, 0, 'canvas');
  out.cylinder(cx, cy, 9.8, 0.25, 1.4, 'sun', 0.1, 6);
  const coats: MaterialName[] = ['white', 'pallet', 'sun', 'white', 'pallet', 'sun', 'white', 'pallet'];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2, hx = cx + Math.cos(a) * 5.8, hy = cy + Math.sin(a) * 5.8, z = 2.2 + (k % 2) * 0.7;
    const yaw = -a;
    out.rod([hx, hy, 1.0], [hx, hy, 6.6], 0.07, 'metal', 4);
    put(out, SLAB, hx, hy, z, 0.5, 0.8, 1.9, coats[k], yaw);
    put(out, SLAB, hx - Math.sin(a) * 1.0, hy + Math.cos(a) * 1.0, z + 0.65, 0.36, 0.95, 0.55, coats[k], yaw, -0.6);
  }
};

// A fair's marquee: canvas walls, a striped pyramid roof with a valance, a counter lit by night, a pennant.
const OWN: Partial<Record<Mat, MaterialName>> = { wine: 'wine', sun: 'sun', pallet: 'pallet', glass: 'awning', white: 'white' };
export const marquee: Drawer = (tag, _boxes, out) => {
  const w = tag.w ?? 12, x = tag.x, y = tag.y, cx = x + w / 2, cy = y + w / 2;
  const c = OWN[tag.mat ?? 'wine'] ?? 'wine';
  out.box(x + 0.5, y + 0.5, 0, w - 1, w - 1, 3.4, 'canvas');
  const r = (w / 2) * Math.SQRT2 + 0.3;
  striped(out, [[r, 3.4], [0, 3.4 + w * 0.42]], 8, cx, cy, 0, c, 'white', Math.PI / 4 - Math.PI / 8);
  striped(out, [[r - 0.05, 2.7], [r - 0.05, 3.45]], 8, cx, cy, 0, 'white', c, Math.PI / 4 - Math.PI / 8);
  turned(out, revolve([[0, 2.7], [r - 0.05, 2.7]], 8, 2, Math.PI / 4 - Math.PI / 8), cx, cy, 0, 'canvas');
  const front = frontOf(x + 0.5, y + 0.5, w - 1, w - 1);
  fb(out, front, cx - w * 0.3, w * 0.6, 1.1, 1.1, -0.02, 0.06, 'window');
  fb(out, front, cx - w * 0.32, w * 0.64, 0.95, 0.2, -0.02, 0.5, 'white');
  out.cylinder(cx, cy, 3.4 + w * 0.42 - 0.3, 0.1, 2.2, 'white', 0.08, 4);
  out.rod([cx, cy, 3.4 + w * 0.42 + 1.8], [cx + 1.6, cy + 0.01, 3.4 + w * 0.42 + 1.3], 0.22, c === 'sun' ? 'wine' : 'sun', 3);
};

// A stall: a booth with a striped awning over its counter, lit by night, and a sign board on its roof.
export const stall: Drawer = (tag, _boxes, out) => {
  const x = tag.x, y = tag.y, w = tag.w ?? 8, d = tag.d ?? 5;
  const c = OWN[tag.mat ?? 'wine'] ?? 'wine';
  out.box(x, y, 0, w, d, 3, { top: 'white', side: c });
  const front = frontOf(x, y, w, d);
  fb(out, front, x + 0.5, w - 1, 1.05, 1.25, -0.02, 0.05, 'window');
  fb(out, front, x + 0.4, w - 0.8, 0.9, 0.18, 0, 0.5, 'white');
  const n = 4;
  for (let i = 0; i < n; i++) put(out, SLAB, x + (w * (i + 0.5)) / n, y + d + 0.75, 2.75, w / n, 0.1, 1.7, i % 2 ? 'white' : 'awning', 0, 0.42);
  out.box(x + 0.6, y + d - 0.4, 3, w - 1.2, 0.25, 0.9, 'sign');
};

// A balloon going up: a basket of wicker on its ropes, under a teardrop envelope of striped gores.
export const balloon: Drawer = (tag, boxes, out) => {
  const basket = boxes[0];
  const cx = tag.x, cy = tag.y, z0 = basket.z;
  out.box(basket.x, basket.y, z0, basket.w, basket.d, 1.8, { top: 'dark', side: 'deck' }, 0.12);
  out.box(basket.x - 0.05, basket.y - 0.05, z0 + 1.6, basket.w + 0.1, basket.d + 0.1, 0.25, 'trunk');
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.rod([cx + sx * 1.3, cy + sy * 1.3, z0 + 1.8], [cx + sx * 1.6, cy + sy * 1.6, z0 + 5.8], 0.05, 'dark', 3);
  out.box(cx - 0.5, cy - 0.5, z0 + 3.6, 1, 1, 0.6, 'steel');
  const rings = [[1.7, 5.8], [3.2, 7.6], [5.4, 10.6], [6.9, 14.2], [7.4, 17.6], [6.9, 20.6], [5.2, 23.2], [2.6, 24.9], [0, 25.4]];
  striped(out, rings.map(([r, z]) => [r, z0 + z]), 16, cx, cy, 0, 'wine', 'sun');
};

// — the stadium —

// A stand: raked rows of seats stepping up away from the pitch (toward the way it faces, `heading`), aisles
// between blocks of seats, a wall at its back with pilasters, and over the tall stands a roof on columns.
export const stand: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const along = tag.heading === 'y' || tag.heading === '-y';
  const D = along ? b.d : b.w, Lg = along ? b.w : b.d, H = b.h;
  const f = new Frame(out, b.x + b.w / 2, b.y + b.d / 2, tag.heading ?? 'y');
  const n = Math.max(3, Math.round(H / 1.35)), sd = (D - 0.8) / n, rise = (H - 1.4) / n;
  for (let i = 0; i < n; i++) {
    const lx = D / 2 - (i + 1) * sd, z = 0.9 + i * rise;
    f.box(lx, -Lg / 2, 0, sd, Lg, z, { top: 'concrete', side: 'concrete' });
    // Seats, in blocks between the aisles.
    const blocks = Math.max(2, Math.round(Lg / 10)), bl = (Lg - 1.2) / blocks;
    for (let k = 0; k < blocks; k++) {
      const seat: MaterialName = k === Math.floor(blocks / 2) && i % 3 === 1 ? 'sun' : 'wine';
      f.shell(lx + sd * 0.15, -Lg / 2 + 0.6 + k * bl + 0.5, z, sd * 0.42, bl - 1.0, 0.32, seat);
    }
  }
  // The back wall, its pilasters, and a rail along its top.
  const top = 0.9 + (n - 1) * rise;
  f.box(-D / 2, -Lg / 2, 0, 0.8, Lg, top + 1.3, { top: 'white', side: 'white' });
  for (let u = -Lg / 2 + 2; u < Lg / 2 - 1; u += 4) f.box(-D / 2 - 0.3, u, 0, 0.32, 0.7, top + 1.3, 'white');
  if (H >= 10) {
    const rz = top + 4.6;
    for (let u = -Lg / 2 + 3; u < Lg / 2 - 1; u += 10) f.box(-D / 2 + 0.1, u, top + 1.3, 0.5, 0.5, rz - top - 1.3, 'steel');
    // (The roof and the fascia under its front edge, one solid of one section run along the stand: no face of one
    // piece lies against the other's, to show through along their seam as a dotted line.)
    const u0 = -D / 2 - 0.2, u1 = -D / 2 + D * 0.72 - 0.2, l0 = -Lg / 2 - 0.4, len = Lg + 0.8;
    const [ox, oy] = f.p(0, 0, 0), [ax, ay] = f.p(1, 0, 0), c = ax - ox, s = ay - oy;
    mx.set(c, 0, -s * len, ox - s * l0, 0, 1, 0, 0, s, 0, c * len, oy + c * l0, 0, 0, 0, 1);
    f.out.add(profile([u0, rz, u1 - 0.4, rz, u1 - 0.4, rz - 0.5, u1, rz - 0.5, u1, rz + 0.45, u0, rz + 0.45]), mx, { top: 'roofmetal', side: 'white' });
  }
};

// A floodlight: a tall tapering mast on a concrete foot, its head a bank of lamps angled down onto the pitch.
const PITCH = { x: 430, y: -96 };
export const floodlight: Drawer = (tag, _boxes, out) => {
  const x = tag.x, y = tag.y, H = 22;
  out.cylinder(x, y, 0, 0.9, 0.6, 'concrete', 0.8, 8);
  out.cylinder(x, y, 0.6, 0.45, H - 0.6, 'steel', 0.26, 8);
  const dx = PITCH.x - x, dy = PITCH.y - y, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
  const yaw = Math.atan2(dx, dy);
  const hx = x + ux * 0.7, hy = y + uy * 0.7;
  put(out, SLAB, hx - ux * 0.4, hy - uy * 0.4, H + 1.4, 4.6, 0.3, 0.3, 'steel', yaw);
  put(out, SLAB, hx, hy, H + 1.4, 4.4, 2.8, 0.6, { top: 'steel', side: 'steel', bottom: 'lamp' }, yaw, 0.75);
};

// A screen: the drive-in's, or the stadium's scoreboard. Its face is a sign, softly lit by night, never a
// patchwork of windows; the scoreboard stands on legs of its own, with the score on it.
export const screen: Drawer = (tag, boxes, out) => {
  for (const b of boxes) {
    if (b.mat === 'glass') out.box(b.x, b.y, b.z, b.w, b.d, b.h, 'sign');
    else out.box(b.x, b.y, b.z, b.w, b.d, b.h, { top: b.top ?? b.mat, side: b.mat } as Paint, 0.1);
  }
  if ((tag.w ?? 0) < 40) {
    const b = boxes[0], face = boxes[1];
    for (const lx of [b.x + 2, b.x + b.w - 3]) out.box(lx, b.y + 0.2, 0, 1, 1, b.z, 'steel');
    const fy = face.y + face.d + 0.015;
    for (const [u, w] of [[0.15, 0.12], [0.31, 0.12], [0.57, 0.12], [0.73, 0.12]]) pane(out, face.x + face.w * u, fy, face.z + 1.0, face.w * w, 0, face.h - 2.0, 'dark');
    pane(out, face.x + face.w * 0.46, fy, face.z + 1.9, face.w * 0.06, 0, 1.2, 'dark');
  } else {
    // The drive-in's: struts behind it, down to the ground.
    const b = boxes[2];
    for (let u = b.x + 8; u < b.x + b.w - 4; u += 14) out.rod([u, b.y + 0.4, b.z + 0.5], [u, b.y - 5, 0], 0.25, 'steel', 4);
  }
};

// — the park, the lake and the campsite —

// The park's kiosk: a little white booth, a serving hatch lit by night, under a pyramid roof.
export const kiosk: Drawer = (_tag, boxes, out) => {
  const [body, roof] = boxes;
  const cx = body.x + body.w / 2, cy = body.y + body.d / 2;
  out.box(body.x, body.y, 0, body.w, body.d, roof.z, 'white', 0.08);
  fb(out, frontOf(body.x, body.y, body.w, body.d), body.x + 0.4, body.w - 0.8, 1.6, 1.2, -0.02, 0.05, 'window');
  fb(out, sideOf(body.x, body.y, body.w, body.d), body.y + 0.4, body.d - 0.8, 1.6, 1.2, -0.02, 0.05, 'window');
  out.box(roof.x, roof.y, roof.z, roof.w, roof.d, 0.3, { top: 'wine', side: 'white' });
  pyramid(out, cx, cy, roof.z + 0.3, roof.w - 0.2, roof.d - 0.2, 2.2, 'wine');
  out.cylinder(cx, cy, roof.z + 2.4, 0.12, 0.8, 'white', 0.06, 4);
};

// A swan on the water: a round white body, its tail up, a long curved neck, an amber beak.
export const swan: Drawer = (tag, _boxes, out) => {
  const x = tag.x, y = tag.y;
  out.blob(x, y, 0.45, 1.35, 0.85, 0.62, 'white', 1);
  out.blob(x - 1.1, y, 0.75, 0.5, 0.4, 0.35, 'white', 0);
  out.rod([x + 0.85, y, 0.7], [x + 1.15, y, 1.9], 0.17, 'white', 6);
  out.rod([x + 1.15, y, 1.9], [x + 1.05, y, 2.55], 0.15, 'white', 6);
  out.blob(x + 1.2, y, 2.6, 0.3, 0.22, 0.22, 'white', 0);
  out.blob(x + 1.55, y, 2.52, 0.24, 0.1, 0.08, 'awning', 0);
};

// A rowing boat: a hull in its colour, pointed at the bow and square at the transom, a white strake along its
// gunwale; its boards and two thwarts; a pair of oars shipped along its sides.
export const rowboat: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const L = Math.max(b.w, b.d), B = Math.min(b.w, b.d), D = 0.9;
  const f = new Frame(out, tag.x, tag.y, tag.heading ?? 'x');
  const hull = OWN[tag.mat ?? 'pallet'] ?? 'pallet';
  const band = (z0: number, z1: number, paint: Paint, deck = false) => f.add(hullBand(0.4, 0.42, 0.12, z0 / D, z1 / D, deck), 0, 0, 0, L - 0.3, B - 0.25, D, paint);
  band(0, 0.62, hull);
  band(0.62, D, { top: 'deck', side: 'white' }, true);
  // The thwarts, and the oars shipped, along the gunwales.
  for (const lx of [-0.9, 0.5]) f.box(lx, -B / 2 + 0.4, D, 0.42, B - 0.8, 0.1, 'trunk');
  for (const s of [-1, 1]) f.rod([-L / 2 + 0.7, s * (B / 2 - 0.3), D + 0.14], [L / 2 - 0.6, s * (B / 2 - 0.25), D + 0.08], 0.06, 'trunk', 4);
};

// The campfire: a ring of stones, a few logs burning (glowing by night), and two logs to sit on.
export const campfire: Drawer = (tag, boxes, out) => {
  const x = tag.x, y = tag.y;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    out.blob(x + Math.cos(a) * 0.95, y + Math.sin(a) * 0.95, 0.12, 0.32, 0.32, 0.24, 'rock', 0);
  }
  out.rod([x - 0.5, y - 0.3, 0.15], [x + 0.4, y + 0.3, 0.45], 0.12, 'trunk', 5);
  out.rod([x + 0.4, y - 0.4, 0.15], [x - 0.3, y + 0.45, 0.45], 0.12, 'trunk', 5);
  out.cylinder(x, y, 0.1, 0.45, 0.9, 'taillamp', 0.05, 6);
  out.cylinder(x + 0.1, y + 0.05, 0.1, 0.25, 1.3, 'hivis', 0.02, 5);
  for (const b of boxes.slice(1)) {
    const alongX = b.w > b.d, r = Math.min(b.w, b.d) * 0.42;
    const cx = b.x + b.w / 2, cy = b.y + b.d / 2, half = Math.max(b.w, b.d) / 2 - 0.2;
    out.rod(alongX ? [cx - half, cy, r] : [cx, cy - half, r], alongX ? [cx + half, cy, r] : [cx, cy + half, r], r, { top: 'trunk', side: 'trunk' }, 7);
  }
};

// A park bench, for each long box the world's model gives (along x, facing the lawn and the camera, toward +y):
// cast-iron ends with their arms, a seat and a back of timber slats; for a small box, a litter bin.
export const bench: Drawer = (_tag, boxes, out) => {
  for (const b of boxes) {
    if (b.w < 2) {
      const cx = b.x + b.w / 2, cy = b.y + b.d / 2;
      out.cylinder(cx, cy, 0, 0.36, b.h - 0.12, 'wine', 0.4, 10);
      out.cylinder(cx, cy, b.h - 0.12, 0.44, 0.12, 'dark', 0.44, 10);
      continue;
    }
    const x0 = b.x, w = b.w, y0 = b.y, d = b.d, H = b.h, seat = H * 0.47;
    // The ends: a front leg, a back leg up to the top of the back, an arm between them.
    for (const ex of [x0 + 0.1, x0 + w - 0.28]) {
      out.box(ex, y0 + d - 0.36, 0, 0.18, 0.18, seat - 0.08, 'dark');
      put(out, SLAB, ex + 0.09, y0 + 0.3 - Math.tan(0.12) * H * 0.5, H / 2, 0.18, H, 0.18, 'dark', 0, -0.12);
      out.box(ex - 0.02, y0 + 0.3, seat + 0.5, 0.22, d - 0.55, 0.12, 'dark');
    }
    // The seat's three slats, and the back's two, leaning back as its legs do.
    const sd = (d - 0.55) / 3;
    for (let k = 0; k < 3; k++) out.box(x0, y0 + 0.3 + k * sd + 0.03, seat - 0.1, w, sd - 0.06, 0.1, { top: 'deck', side: 'trunk' });
    for (const z of [seat + 0.4, seat + 0.78]) put(out, SLAB, x0 + w / 2, y0 + 0.3 - Math.tan(0.12) * z - 0.1, z, w - 0.1, 0.3, 0.09, 'deck', 0, -0.12);
  }
};

// A timber jetty: a deck of planks laid across it on two stringers, on posts down into the water; at its end out
// over the water (`s`: 1 the end toward +x or +y, -1 the other), two mooring posts standing up and a ladder down.
export const jetty: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const alongX = b.w > b.d, L = alongX ? b.w : b.d, W = alongX ? b.d : b.w, top = b.z + b.h;
  // (A box in the jetty's own terms: u along it, v across.)
  const at = (u: number, v: number, z: number, lu: number, lv: number, h: number, paint: Paint) =>
    alongX ? out.box(b.x + u, b.y + v, z, lu, lv, h, paint) : out.box(b.x + v, b.y + u, z, lv, lu, h, paint);
  at(0, 0, top - 0.24, L, W, 0.24, { top: 'deck', side: 'pallet' });
  for (let u = 0.6; u < L - 0.3; u += 0.6) {
    if (alongX) pane(out, b.x + u, b.y + 0.04, top, 0.06, W - 0.08, 0.015, 'trunk');
    else pane(out, b.x + 0.04, b.y + u, top, W - 0.08, 0.06, 0.015, 'trunk');
  }
  // The stringers under the planks, the posts, and a cross beam at each pair.
  for (const v of [0.25, W - 0.55]) at(0, v, top - 0.62, L, 0.3, 0.38, 'trunk');
  const n = Math.max(2, Math.round(L / 3.2));
  for (let k = 0; k <= n; k++) {
    const u = 0.2 + (k * (L - 0.7)) / n;
    for (const v of [0.12, W - 0.42]) at(u, v, -0.8, 0.3, 0.3, top - 0.24 + 0.8, 'trunk');
    at(u - 0.02, 0.1, top - 0.62, 0.34, W - 0.2, 0.36, 'trunk');
  }
  // At its end: mooring posts proud of the deck, and a ladder down the side the camera sees.
  const far = (tag.s ?? 1) > 0;
  for (const v of [0.12, W - 0.42]) at(far ? L - 0.5 : 0.2, v, top, 0.3, 0.3, 0.9, { top: 'dark', side: 'trunk' });
  const lu = far ? L - 1.8 : 1.0;
  for (const du of [0, 0.7]) at(lu + du, W, -0.6, 0.1, 0.1, top + 0.55, 'steel');
  for (let z = -0.3; z < top - 0.2; z += 0.4) at(lu, W, z, 0.8, 0.08, 0.06, 'steel');
};

// A timber cabin: walls of planks under a pitched roof (its colour as the world's model has the roof), a door and
// windows (lit by night) on the two seen sides, a chimney if it has one. The campsite's shop (`s` 1) is painted
// white, with a porch over its front on posts and a sign board; the boathouse by the reservoir (`s` 2) has a wide
// door to the water.
const CABIN_ROOF: Partial<Record<Mat, MaterialName>> = { wine: 'wine', dark: 'roofmetal', roof: 'roofmetal', glass: 'panel', sun: 'sun' };
export const cabin: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const roofBox = boxes.find((r) => r !== b && r.w >= b.w);
  const chimney = boxes.find((r) => r !== b && r !== roofBox);
  const shop = tag.s === 1, boathouse = tag.s === 2;
  const x = b.x, y = b.y, w = b.w, d = b.d, z = b.z, H = b.h - (shop ? 0.6 : 0.4);
  const wall: MaterialName = shop ? 'white' : 'deck';
  const roof: MaterialName = shop ? 'wine' : CABIN_ROOF[(roofBox?.mat ?? b.top ?? 'roof') as Mat] ?? 'roofmetal';
  const alongX = w >= d, rise = Math.min(w, d) * 0.3;
  out.box(x, y, z, w, d, H, { top: 'white', side: wall });
  pitched(out, x + w / 2, y + d / 2, z + H, alongX ? d : w, alongX ? w : d, rise, alongX, wall, roof);
  const front = frontOf(x, y, w, d), side = sideOf(x, y, w, d);
  // (The planks: a fine line along each seen wall every so often.)
  for (let k = 0.7; k < H - 0.2; k += 0.7) {
    fb(out, front, x + 0.05, w - 0.1, z + k, 0.05, 0, 0.03, shop ? 'wall2' : 'trunk');
    fb(out, side, y + 0.05, d - 0.1, z + k, 0.05, 0, 0.03, shop ? 'wall2' : 'trunk');
  }
  // The door, and the windows.
  if (boathouse) {
    fb(out, side, y + d * 0.2, d * 0.6, z, H - 0.9, -0.05, 0.08, 'dockdoor');
    fb(out, side, y + d * 0.2 - 0.25, d * 0.6 + 0.5, z + H - 0.9, 0.3, -0.05, 0.14, 'white');
    window(out, front, x + w * 0.5 - 0.9, z + 1.8, 1.8, 1.6);
  } else {
    const du = x + w * (shop ? 0.3 : 0.5) - 0.9;
    fb(out, front, du, 1.8, z, 3.3, -0.05, 0.1, shop ? 'wine' : 'door');
    fb(out, front, du - 0.2, 2.2, z + 3.3, 0.25, -0.05, 0.16, 'white');
    window(out, front, shop ? x + w * 0.56 : x + 0.9, z + 1.6, shop ? w * 0.3 : 1.6, 1.7);
    if (!shop) window(out, front, x + w - 2.5, z + 1.6, 1.6, 1.7);
    window(out, side, y + d / 2 - 0.9, z + 1.6, 1.8, 1.7);
  }
  if (chimney) {
    out.box(chimney.x, chimney.y, z + H, chimney.w * 0.7, chimney.d * 0.7, rise + 1.6, { top: 'dark', side: 'concrete' });
    out.box(chimney.x - 0.12, chimney.y - 0.12, z + H + rise + 1.6, chimney.w * 0.7 + 0.24, chimney.d * 0.7 + 0.24, 0.25, 'concrete');
  }
  if (shop) {
    // The porch along the front: a lean-to roof on posts, a deck under it, a sign board along its edge.
    const py = y + d, pd = 2.6, pz = 3.9;
    out.box(x + 0.4, py, z, w - 0.8, pd, 0.25, { top: 'deck', side: 'trunk' });
    const fall = 0.6, run = pd + 0.4, tilt = Math.atan2(fall, run);
    put(out, SLAB, x + w / 2, py + run / 2 - 0.05, z + pz + fall / 2 + 0.1, w - 0.2, 0.16, Math.hypot(run, fall), { top: roof, side: 'white' }, 0, tilt);
    for (const px of [x + 0.6, x + w - 0.85]) out.box(px, py + pd - 0.3, z + 0.25, 0.25, 0.25, pz - 0.15, 'white');
    // (The sign on the wall over the porch's roof.)
    fb(out, front, x + w * 0.3, w * 0.4, z + pz + fall + 0.22, 0.5, -0.02, 0.08, 'sign');
  }
};

// An island's mound (in the lake, out at sea): a grassy rise from its beach, round in plan (a rounded square,
// filling its ground as an island's crown does), flat on top where its trees and cabin stand, a few rocks
// about its foot on the side the camera sees.
export const islet: Drawer = (tag, boxes, out) => {
  const b = boxes[0];
  const rx = (tag.w ?? b.w) / 2, ry = (tag.d ?? b.d) / 2, H = tag.h ?? b.h;
  // (An island's: a low rise from a wide beach. A hill's (`s` 1, the observatory's): a broad one, rising from its
  // foot in a long curve to a smaller top.)
  // (Its profile a smooth curve in many rings, shaded smooth across them: no steps, and a gentle foot, no lip.)
  const hill = tag.s === 1, foot = hill ? 1.0 : 1.12, topR = hill ? 0.43 : 0.86, z0 = hill ? -0.3 : -0.25, N = 16;
  const rings: number[][] = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N, k = s * s * (3 - 2 * s);
    rings.push([foot - (foot - topR) * s, z0 + (H - z0) * Math.pow(k, hill ? 1.15 : 0.8)]);
  }
  rings.push([0, H]);
  const g = revolve(rings, hill ? 60 : 40, 2, 0, 2.6, true);
  out.add(g, mx.makeScale(rx, 1, ry).setPosition(tag.x, 0, tag.y), 'hill');
  for (let k = 0; k < 7; k++) {
    const a = -0.5 + k * 0.45 + hash(k, tag.x) * 0.3, r = (tag.s === 1 ? 0.97 : 1.1) + hash(tag.y, k) * 0.06, s = (0.45 + hash(k, tag.y) * 0.45) * (tag.s === 1 ? 1.8 : 1);
    out.blob(tag.x + Math.cos(a) * rx * r, tag.y + Math.sin(a) * ry * r, -0.1, s * 1.2, s, s * 0.8, 'rock', 0);
  }
};

// The dock doors the world's model stands along a warehouse's front are drawn with the warehouse itself (see
// buildings.ts: warehouse), recessed into its wall.
export const dock: Drawer = () => {};

// (So that Box stays a used type for drawers above that take the world's boxes.)
export type { Box };
