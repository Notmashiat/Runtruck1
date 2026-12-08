// Houses, as a model maker builds them: walls of boards or brick on a plinth, with corner boards; roofs in
// courses of tiles with ridge, verge and fascia, gutters and downpipes, a chimney with its pot, dormers; windows
// in frames with sills, glazing bars, shutters and a glimpse of curtain; a door with its step and lamp, a porch
// on posts, a garage with a panelled door; and round it the plot: hedges, a picket fence and gate, a mailbox,
// flower beds, and a pool, a patio, a trampoline, a shed or a kitchen garden. Six kinds of house (houseplans.ts),
// each turned over or not, in the brand's colours, so that no two neighbours are alike.
//
// The camera only ever sees a thing's top and its faces toward +x and +y, so the fine parts are made of just
// those faces (Quads, below); what throws a shadow worth seeing stays a whole solid.
import type { Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import { GABLE, hash, put } from './buildings';
import type { Drawer } from './common';
import { Quads, add, mix, unit, type V3 } from './quads';
import { BARE, FLIP, LAST, PLOT, frontRuns, pick, planOf, type Block, type Plan } from './houseplans';

// — roofs —

interface Roofing { top: MaterialName; line: MaterialName }
const LIFT = 0.15, HAIR = 0.025, LINE = 0.24, UNDER = 0.26, FASCIA = 0.36, SEAT = 0.06;

// One slope of a roof: from its eave (a to b) up to its top edge (c over a, d over b; the same point on a hip's
// triangle), facing `toward`. With `rows` it is laid in courses, the lower edge of each a dark line; without,
// it is one plain face (a slope the camera barely sees). `eave`: a white fascia along its eave. Under it, its
// soffit, so that it throws its shadow. (The slope is one flat face and the courses' lines lie on it: steps
// between the courses, however low, would each throw a shadow across the next when the sun only grazes the
// slope, and a shadow that fine breaks up into dots.)
function slope(q: Quads, a: V3, b: V3, c: V3, d: V3, toward: V3, paint: Roofing, rows: number, eave: boolean) {
  const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = unit([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) n = [-n[0], -n[1], -n[2]];
  q.quad(paint.top, add(a, n, LIFT), add(b, n, LIFT), add(d, n, LIFT), add(c, n, LIFT), n);
  const dt = LINE / Math.max(0.5, Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
  for (let i = 1; i < rows; i++) {
    const t0 = i / rows - dt / 2, t1 = t0 + dt;
    q.quad(paint.line, add(mix(a, c, t0), n, LIFT + HAIR), add(mix(b, d, t0), n, LIFT + HAIR), add(mix(b, d, t1), n, LIFT + HAIR), add(mix(a, c, t1), n, LIFT + HAIR), n);
  }
  q.quad('white', add(a, n, -UNDER), add(b, n, -UNDER), add(d, n, -UNDER), add(c, n, -UNDER), [-n[0], -n[1], -n[2]]);
  if (eave) {
    const flat = unit([n[0], n[1], 0]);
    q.quad('white', add(a, n, LIFT), add(b, n, LIFT), [b[0], b[1], b[2] - FASCIA], [a[0], a[1], a[2] - FASCIA], flat);
  }
}
// The board along a slope's end (a verge), from its eave's end up to its ridge's, facing `toward`.
function verge(q: Quads, lo: V3, hi: V3, toward: V3) {
  q.quad('white', [lo[0], lo[1], lo[2] + LIFT], [hi[0], hi[1], hi[2] + LIFT], [hi[0], hi[1], hi[2] - FASCIA], [lo[0], lo[1], lo[2] - FASCIA], toward);
}

interface Gable {
  x0: number; y0: number; x1: number; y1: number; h: number; rise: number;
  axis: 'x' | 'y';                  // the way the ridge runs
  ends: [number, number];           // how far the roof runs on past the walls at the ridge's low end and its high end
  verges: [boolean, boolean];       // and whether it ends there in a verge board (not against a wall or in another roof)
  eaves: [number, number];          // the overhang on the hidden side and on the seen side (0: none, against a wall)
  wall: MaterialName | null;        // the gables' walls (null: none, a porch or dormer open underneath)
  course: number;                   // how deep a course is
}
// A pitched roof over walls from (x0, y0) to (x1, y1), their tops at h.
function gableRoof(q: Quads, out: Shapes, g: Gable, paint: Roofing) {
  const X = g.axis === 'x';
  const at = (al: number, ac: number, z: number): V3 => (X ? [al, ac, z] : [ac, al, z]);
  const al0 = (X ? g.x0 : g.y0) - g.ends[0], al1 = (X ? g.x1 : g.y1) + g.ends[1];
  const c0 = X ? g.y0 : g.x0, c1 = X ? g.y1 : g.x1, cm = (c0 + c1) / 2, half = (c1 - c0) / 2;
  const tan = g.rise / half, zr = g.h + g.rise + SEAT;
  const zs = g.h + SEAT - g.eaves[1] * tan, zh = g.h + SEAT - g.eaves[0] * tan;
  const rows = Math.max(2, Math.round(Math.hypot(half + g.eaves[1], zr - zs) / g.course));
  // The seen slope, and the one behind.
  const sa = at(al0, c1 + g.eaves[1], zs), sb = at(al1, c1 + g.eaves[1], zs), ra = at(al0, cm, zr), rb = at(al1, cm, zr);
  const ha = at(al0, c0 - g.eaves[0], zh), hb = at(al1, c0 - g.eaves[0], zh);
  slope(q, sa, sb, ra, rb, at(0, 1, 1), paint, rows, g.eaves[1] > 0);
  slope(q, ha, hb, ra, rb, at(0, -1, 1), paint, 0, false);
  if (g.verges[0]) { verge(q, sa, ra, at(-1, 0, 0)); verge(q, ha, ra, at(-1, 0, 0)); }
  if (g.verges[1]) { verge(q, sb, rb, at(1, 0, 0)); verge(q, hb, rb, at(1, 0, 0)); }
  // The ridge, capped.
  out.rod(at(al0 + 0.02, cm, zr + 0.1), at(al1 - 0.02, cm, zr + 0.1), 0.19, paint.line, 4);
  if (g.wall) put(out, GABLE, (g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2, g.h, half * 2 - 0.14, g.rise - 0.08, (X ? g.x1 - g.x0 : g.y1 - g.y0), g.wall, X ? Math.PI / 2 : 0);
  // (How high the seen slope is at a place across it.)
  return { tan, zr, cm, c1, at, zAt: (ac: number) => g.h + SEAT + (c1 - ac) * tan };
}

// A hipped roof: four slopes up to a short ridge (or a point).
function hipRoof(q: Quads, out: Shapes, x0: number, y0: number, x1: number, y1: number, h: number, rise: number, ov: number, paint: Roofing, course: number) {
  const w = x1 - x0, d = y1 - y0, half = Math.min(w, d) / 2, tan = rise / half;
  const ze = h + SEAT - ov * tan, zr = h + rise + SEAT;
  const ex0 = x0 - ov, ex1 = x1 + ov, ey0 = y0 - ov, ey1 = y1 + ov;
  const rx0 = x0 + half, rx1 = x1 - half, ry0 = y0 + half, ry1 = y1 - half;
  const rows = Math.max(2, Math.round(Math.hypot(half + ov, zr - ze) / course));
  const A: V3 = [ex0, ey0, ze], B: V3 = [ex1, ey0, ze], C: V3 = [ex1, ey1, ze], D: V3 = [ex0, ey1, ze];
  const R0: V3 = [rx0, ry0, zr], R1: V3 = [rx1, ry1, zr];
  // (The ridge runs along the longer way: R0 its end toward -x, -y; R1 toward +x, +y.)
  const alongX = w >= d;
  slope(q, D, C, alongX ? R0 : R1, R1, [0, 1, 1], paint, rows, true);
  slope(q, B, C, alongX ? R1 : R0, R1, [1, 0, 1], paint, rows, true);
  slope(q, A, B, R0, alongX ? R1 : R0, [0, -1, 1], paint, 0, false);
  slope(q, A, D, R0, alongX ? R0 : R1, [-1, 0, 1], paint, 0, false);
  const up = (p: V3): [number, number, number] => [p[0], p[1], p[2] + 0.1];
  if (alongX ? rx1 - rx0 > 0.2 : ry1 - ry0 > 0.2) out.rod(up(R0), up(R1), 0.19, paint.line, 4);
  out.rod(up(C), up(R1), 0.17, paint.line, 4);
  out.rod(up(D), up(alongX ? R0 : R1), 0.17, paint.line, 4);
  out.rod(up(B), up(alongX ? R1 : R0), 0.17, paint.line, 4);
  return { ze, zr };
}

// A lean-to roof: one slope from a high edge against a wall down to a low one. `fall`: the way it falls.
function leanRoof(q: Quads, x0: number, y0: number, x1: number, y1: number, h: number, rise: number, fall: '+x' | '-x' | '+y', ov: number, end: number, paint: Roofing, course: number, wall: MaterialName | null) {
  let lo0: V3, lo1: V3, hi0: V3, hi1: V3, toward: V3;
  if (fall === '+y') {
    const tan = rise / (y1 - y0), ze = h + SEAT - ov * tan, zh = h + rise + SEAT;
    lo0 = [x0 - end, y1 + ov, ze]; lo1 = [x1 + end, y1 + ov, ze]; hi0 = [x0 - end, y0, zh]; hi1 = [x1 + end, y0, zh]; toward = [0, 1, 1];
    verge(q, lo1, hi1, [1, 0, 0]); verge(q, lo0, hi0, [-1, 0, 0]);
  } else {
    const tan = rise / (x1 - x0), ze = h + SEAT - ov * tan, zh = h + rise + SEAT;
    const xl = fall === '+x' ? x1 + ov : x0 - ov, xh = fall === '+x' ? x0 : x1;
    lo0 = [xl, y0 - end, ze]; lo1 = [xl, y1 + end, ze]; hi0 = [xh, y0 - end, zh]; hi1 = [xh, y1 + end, zh]; toward = [fall === '+x' ? 1 : -1, 0, 1];
    verge(q, lo1, hi1, [0, 1, 0]); verge(q, lo0, hi0, [0, -1, 0]);
    // (The wall's own triangle under the slope, toward the street and behind.)
    if (wall) for (const y of [y1, y0]) q.tri(wall, [x0, y, h], [x1, y, h], [xh, y, h + rise], [0, y === y1 ? 1 : -1, 0]);
  }
  const rows = Math.max(2, Math.round(Math.hypot(lo0[0] - hi0[0], lo0[1] - hi0[1], lo0[2] - hi0[2]) / course));
  slope(q, lo0, lo1, hi0, hi1, toward, paint, fall === '-x' ? 0 : rows, true);
}

// — a house's colours —

interface Scheme { wall: MaterialName; line: MaterialName; roof: Roofing; accent: MaterialName; brick?: boolean }
const TEAL: Roofing = { top: 'roofteal', line: 'hull' }, SLATE: Roofing = { top: 'slate', line: 'dark' }, TILE: Roofing = { top: 'tile', line: 'tileline' };
const STONE: Roofing = { top: 'roof', line: 'rock' };
const SCHEMES: Scheme[] = [
  { wall: 'white', line: 'clap', roof: TEAL, accent: 'awning' },
  { wall: 'wallsand', line: 'clap', roof: SLATE, accent: 'wine' },
  { wall: 'wall3', line: 'clap', roof: TILE, accent: 'panel' },
  { wall: 'brick', line: 'brickline', roof: SLATE, accent: 'wine', brick: true },
  { wall: 'wallmint', line: 'clap', roof: STONE, accent: 'wine' },
  { wall: 'white', line: 'clap', roof: TILE, accent: 'wine' },
  { wall: 'wallpeach', line: 'clap', roof: TEAL, accent: 'panel' },
  { wall: 'wall2', line: 'clap', roof: TEAL, accent: 'pallet' },
  { wall: 'brick', line: 'brickline', roof: STONE, accent: 'panel', brick: true },
];
export const SCHEME_COUNT = SCHEMES.length;

// — walls and what is on them —

// A block as it stands in the world.
interface Solid extends Block { x0: number; y0: number; x1: number; y1: number }
// What of a wall is free at height z: the wall's own run (a0..a1) less what other blocks stand against. `front`:
// the wall toward +y (runs along x), else the one toward +x (runs along y). `roofs`: count their roofs too.
function free(all: Solid[], b: Solid, front: boolean, z: number, roofs = false): [number, number][] {
  let spans: [number, number][] = [front ? [b.x0, b.x1] : [b.y0, b.y1]];
  for (const o of all) {
    if (o === b || o.open) continue;
    const touches = front ? o.y0 <= b.y1 + 0.05 && o.y1 > b.y1 + 0.05 : o.x0 <= b.x1 + 0.05 && o.x1 > b.x1 + 0.05;
    if (!touches || z >= o.h + (roofs ? o.rise + 0.4 : 0)) continue;
    const c0 = front ? o.x0 : o.y0, c1 = front ? o.x1 : o.y1;
    spans = spans.flatMap(([s0, s1]): [number, number][] => (c1 <= s0 || c0 >= s1 ? [[s0, s1]] : [[s0, c0], [c1, s1]])).filter(([s0, s1]) => s1 - s0 > 0.05);
  }
  return spans;
}
const cut = (spans: [number, number][], c0: number, c1: number) =>
  spans.flatMap(([s0, s1]): [number, number][] => (c1 <= s0 || c0 >= s1 ? [[s0, s1]] : [[s0, c0], [c1, s1]])).filter(([s0, s1]) => s1 - s0 > 0.05);

interface WinLook { accent: MaterialName | null; lit: boolean; drawn: boolean; bars: boolean; sill: boolean }
// A window: its frame, glass, glazing bars and sill, shutters either side on some, a glimpse of curtain.
function win(q: Quads, along: 'x' | 'y', plane: number, uc: number, z: number, w: number, h: number, look: WinLook) {
  const u0 = uc - w / 2, u1 = uc + w / 2;
  if (look.accent) {
    q.plate(look.accent, along, plane, u0 - 0.62, u0 - 0.14, z - 0.06, z + h + 0.06, 0.06);
    q.plate(look.accent, along, plane, u1 + 0.14, u1 + 0.62, z - 0.06, z + h + 0.06, 0.06);
  }
  q.plate('white', along, plane, u0 - 0.17, u1 + 0.17, z - 0.14, z + h + 0.2, 0.09);
  q.plate(look.lit ? 'window' : 'glassoff', along, plane, u0, u1, z, z + h, 0.115);
  if (look.drawn) {
    q.plate('canvas', along, plane, u0, u0 + w * 0.24, z, z + h, 0.13);
    q.plate('canvas', along, plane, u1 - w * 0.24, u1, z, z + h, 0.13);
  }
  if (look.bars) {
    q.plate('white', along, plane, uc - 0.055, uc + 0.055, z, z + h, 0.145);
    q.plate('white', along, plane, u0, u1, z + h * 0.56, z + h * 0.56 + 0.1, 0.145);
  }
  if (look.sill) {
    if (along === 'x') q.box('white', u0 - 0.28, plane, z - 0.3, w + 0.56, 0.3, 0.17);
    else q.box('white', plane, u0 - 0.28, z - 0.3, 0.3, w + 0.56, 0.17);
  }
}

// — the drawer —

const POST = 0.3;

export const house: Drawer = (tag, _boxes, out) => {
  const X = tag.x, Y = tag.y, flags = tag.s ?? BARE, seed = tag.every ?? Math.floor(hash(X, Y) * 9973);
  const plan: Plan = planOf(tag.w ?? Math.floor(hash(Y, X) * 6), (flags & FLIP) !== 0, (flags & BARE) !== 0, seed);
  const sc = SCHEMES[(tag.h ?? Math.floor(hash(X + 3, Y) * SCHEMES.length)) % SCHEMES.length];
  const q = new Quads();
  const from = out.size;
  const all: Solid[] = plan.blocks.map((b) => ({ ...b, x0: X + b.u, y0: Y + b.v, x1: X + b.u + b.w, y1: Y + b.v + b.d }));
  const main = all[0];
  const COURSE = 0.78;
  let nth = 0;
  // (Each window's own look: lit or dark by night, curtains drawn or not.)
  const look = (shutters: boolean, small = false): WinLook => {
    const r = pick(seed, 40 + nth++);
    return { accent: shutters ? sc.accent : null, lit: r > 0.3, drawn: r > 0.55 && !small, bars: true, sill: true };
  };
  // What stands against a block on one of its sides, at least as high as `z`.
  const against = (b: Solid, side: '+x' | '-x' | '+y' | '-y', z: number) => all.find((o) => {
    if (o === b || o.open || o.h < z) return false;
    const overlapX = Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0) > 0.4, overlapY = Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) > 0.4;
    if (side === '+x') return overlapY && Math.abs(o.x0 - b.x1) < 0.1;
    if (side === '-x') return overlapY && Math.abs(o.x1 - b.x0) < 0.1;
    if (side === '+y') return overlapX && Math.abs(o.y0 - b.y1) < 0.1;
    return overlapX && Math.abs(o.y1 - b.y0) < 0.1;
  });
  // Whether such a block stands along most of that side (so the roof has no eave there).
  const covered = (b: Solid, side: '+x' | '-x' | '+y' | '-y', z: number) => {
    const o = against(b, side, z);
    if (!o) return false;
    return side.endsWith('x') ? Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) > 0.8 * b.d : Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0) > 0.8 * b.w;
  };
  // A roof's run on past a gable end: a verge's overhang, nothing against a higher wall, or on into the roof of
  // the block it meets, as far as its ridge goes before that roof's slope closes over it.
  const endOf = (b: Solid, side: '+x' | '-x' | '+y' | '-y'): [number, boolean] => {
    if (against(b, side, b.h + b.rise - 0.2)) return [0, false];
    const o = against(b, side, 0);
    if (!o) return [0.5, true];
    const run = side.endsWith('y') ? o.d / 2 : o.w / 2;
    return [Math.min(run, (run * (b.h + b.rise + 0.3 - o.h)) / Math.max(0.5, o.rise)), false];
  };

  for (const b of all) {
    const { x0, y0, x1, y1, h } = b;
    const wallTop = h;
    if (b.open) {
      // A car port: a flat roof on four posts.
      for (const [px, py] of [[x0, y0], [x1 - POST, y0], [x0, y1 - POST], [x1 - POST, y1 - POST]]) out.box(px, py, 0, POST, POST, h, 'white');
      out.box(x0 - 0.35, y0 - 0.35, h, b.w + 0.7, b.d + 0.7, 0.42, { top: 'roofmetal', side: 'white' });
      q.plate(sc.accent, 'x', y1 + 0.35, x0 - 0.3, x1 + 0.3, h + 0.1, h + 0.3, 0.02);
      q.plate(sc.accent, 'y', x1 + 0.35, y0 - 0.3, y1 + 0.3, h + 0.1, h + 0.3, 0.02);
      continue;
    }
    // The walls (square-edged, so that gables and roofs meet them without a seam).
    out.box(x0, y0, 0, b.w, b.d, h, { top: 'white', side: sc.wall });

    // The roof.
    let frontGable = false, sideGable = false;
    if (b.roof === 'gx' || b.roof === 'gy') {
      const X0 = b.roof === 'gx';
      const lo = endOf(b, X0 ? '-x' : '-y'), hi = endOf(b, X0 ? '+x' : '+y');
      const eaves: [number, number] = [covered(b, X0 ? '-y' : '-x', h - 0.5) ? 0 : 0.55, covered(b, X0 ? '+y' : '+x', h - 0.5) ? 0 : 0.55];
      const r = gableRoof(q, out, { x0, y0, x1, y1, h, rise: b.rise, axis: X0 ? 'x' : 'y', ends: [lo[0], hi[0]], verges: [lo[1], hi[1]], eaves, wall: sc.wall, course: COURSE }, sc.roof);
      if (X0) sideGable = hi[1]; else frontGable = hi[1];
      // Its gutter along the seen eave, and a downpipe at the wall's end.
      if (eaves[1] > 0) {
        const ze = h + SEAT - eaves[1] * r.tan - 0.2, c = r.c1 + eaves[1] + 0.1;
        const a0 = (X0 ? x0 : y0) - (lo[1] ? 0.4 : 0), a1 = (X0 ? x1 : y1) + (hi[1] ? 0.4 : 0);
        out.rod(r.at(a0, c, ze), r.at(a1, c, ze), 0.12, 'metal', 4);
        const pa = hi[1] ? a1 - 0.75 : a0 + 0.75;
        out.rod(r.at(pa, c, ze), r.at(pa, r.c1 + 0.12, ze - 0.5), 0.09, 'metal', 4);
        out.rod(r.at(pa, r.c1 + 0.12, ze - 0.5), r.at(pa, r.c1 + 0.12, 0.1), 0.09, 'metal', 4);
      }
      // Dormers on the seen slope: a little gabled window standing out of the roof.
      const n = b.dormers ?? 0;
      for (let i = 0; i < n; i++) {
        const big = n === 1, dw = big ? 4.4 : 2.3;
        const len = X0 ? b.w : b.d, ac = (X0 ? x0 : y0) + (big ? len * 0.5 : len * (i === 0 ? 0.27 : 0.73));
        const acF = r.c1 - (big ? 1.5 : 0.55), zb = r.zAt(acF), zt = zb + (big ? 2.5 : 2.05), dr = big ? 1.2 : 0.85;
        const acB = r.c1 - (zt - h - SEAT) / r.tan;
        if (X0) out.box(ac - dw / 2, acB, zb - 0.6, dw, acF - acB, zt - zb + 0.6, sc.wall);
        else out.box(acB, ac - dw / 2, zb - 0.6, acF - acB, dw, zt - zb + 0.6, sc.wall);
        gableRoof(q, out, {
          x0: X0 ? ac - dw / 2 : acB, x1: X0 ? ac + dw / 2 : acF, y0: X0 ? acB : ac - dw / 2, y1: X0 ? acF : ac + dw / 2, h: zt, rise: dr,
          axis: X0 ? 'y' : 'x', ends: [dr / r.tan + 0.1, 0.32], verges: [false, true], eaves: [0.25, 0.25], wall: 'white', course: 0.6,
        }, sc.roof);
        const al: 'x' | 'y' = X0 ? 'x' : 'y';
        q.plate('white', al, acF, ac - dw / 2, ac + dw / 2, zb, zt, 0.03);
        if (big) { win(q, al, acF, ac - 1.05, zb + 0.5, 1.3, 1.6, { ...look(false, true), sill: false }); win(q, al, acF, ac + 1.05, zb + 0.5, 1.3, 1.6, { ...look(false, true), sill: false }); }
        else win(q, al, acF, ac, zb + 0.42, 1.25, 1.3, { ...look(false, true), sill: false });
      }
    } else if (b.roof === 'hip') {
      const r = hipRoof(q, out, x0, y0, x1, y1, h, b.rise, 0.6, sc.roof, COURSE);
      out.rod([x0 - 0.5, y1 + 0.7, r.ze - 0.2], [x1 + 0.7, y1 + 0.7, r.ze - 0.2], 0.12, 'metal', 4);
      out.rod([x1 + 0.7, y0 - 0.5, r.ze - 0.2], [x1 + 0.7, y1 + 0.7, r.ze - 0.2], 0.12, 'metal', 4);
      out.rod([x1 - 0.4, y1 + 0.7, r.ze - 0.2], [x1 - 0.4, y1 + 0.12, r.ze - 0.75], 0.09, 'metal', 4);
      out.rod([x1 - 0.4, y1 + 0.12, r.ze - 0.75], [x1 - 0.4, y1 + 0.12, 0.1], 0.09, 'metal', 4);
    } else if (b.roof === 'lean') {
      leanRoof(q, x0, y0, x1, y1, h, b.rise, b.fall === -1 ? '-x' : '+x', 0.5, 0.4, sc.roof, COURSE, sc.wall);
    }

    // The walls' two seen faces: plinth, boards or brick courses, corner boards, a frieze under the eave.
    for (const front of [true, false]) {
      const along: 'x' | 'y' = front ? 'x' : 'y', plane = front ? y1 : x1;
      const gableHere = front ? frontGable : sideGable;
      const step = sc.brick ? 0.5 : 0.64, thick = sc.brick ? 0.06 : 0.08;
      // (The spans free at the wall's foot, at its middle, and above the lower blocks: lines are cut to them.)
      const levels = [...new Set([0.3, ...all.filter((o) => o !== b && !o.open && o.h < h - 0.4).map((o) => o.h + 0.01)])].sort((m, n) => m - n);
      const spanAt = (z: number) => free(all, b, front, levels.filter((l) => l <= z).pop() ?? 0.3);
      for (const [s0, s1] of free(all, b, front, 0.3)) q.plate('concrete', along, plane, s0, s1, 0, 0.6, 0.07);
      for (let z = 0.6 + step; z < wallTop - 0.25; z += step) for (const [s0, s1] of spanAt(z)) q.plate(sc.line, along, plane, s0, s1, z, z + thick, 0.03);
      if (gableHere) {
        // (Up the gable: the boards go on, each shorter than the last.)
        const lenA = front ? b.w : b.d, mid = front ? (x0 + x1) / 2 : (y0 + y1) / 2;
        for (let z = wallTop + step * 0.4; z < wallTop + b.rise - 0.9; z += step) {
          const hw = (lenA / 2) * (1 - (z + thick - wallTop) / b.rise) - 0.12;
          if (hw > 0.3) q.plate(sc.line, along, plane, mid - hw, mid + hw, z, z + thick, 0.03);
        }
      } else if (b.roof !== 'lean' || front === false) {
        for (const [s0, s1] of spanAt(wallTop - 0.2)) q.plate('white', along, plane, s0, s1, wallTop - 0.36, wallTop, 0.05);
      }
      if (!sc.brick) {
        // Corner boards, at each end of what is free of the wall.
        for (const [s0, s1] of spanAt(Math.min(wallTop - 0.2, 3))) {
          q.plate('white', along, plane, s0, s0 + 0.3, 0.6, wallTop, 0.055);
          q.plate('white', along, plane, s1 - 0.3, s1, 0.6, wallTop, 0.055);
        }
      }

      // What is on the wall: the garage's door; the front door and its porch; a bay; then windows wherever
      // there is room for them, on each floor.
      let ground = free(all, b, front, 2.6, true);
      if (front && b.garage) {
        const gw = Math.min(b.w - 1.3, 4.9), g0 = (x0 + x1) / 2 - gw / 2, gh = Math.min(3.9, h - 1);
        q.plate('white', 'x', plane, g0 - 0.22, g0 + gw + 0.22, 0, gh + 0.24, 0.08);
        q.plate('wall2', 'x', plane, g0, g0 + gw, 0.05, gh, 0.1);
        for (let k = 1; k < 4; k++) q.plate('clap', 'x', plane, g0, g0 + gw, 0.05 + (gh * k) / 4 - 0.04, 0.05 + (gh * k) / 4 + 0.04, 0.115);
        for (let k = 0; k < 4; k++) q.plate('glassoff', 'x', plane, g0 + 0.3 + k * (gw - 0.6) / 4 + 0.12, g0 + 0.3 + (k + 1) * (gw - 0.6) / 4 - 0.12, gh * 0.76 + 0.1, gh * 0.97, 0.12);
        // (A lamp over it.)
        q.box('lamp', (x0 + x1) / 2 - 0.2, plane, gh + 0.45, 0.4, 0.22, 0.2, 'white');
        ground = [];
      }
      if (front && b.door !== undefined) {
        const du = X + b.door, dw = 1.5, dh = 3.4, lit = pick(seed, 30) > 0.25;
        // The steps, or a porch's floor.
        const p = b.porch;
        if (p) {
          const low = (b.roof === 'gx' || b.roof === 'hip') && b.floors === 1;
          const px0 = X + p.u0, px1 = X + p.u1, pd = p.d, ph = low ? Math.min(3.9, h - 1.55) : 3.9;
          out.box(px0, plane, 0, px1 - px0, pd, 0.36, 'concrete');
          out.box(du - 1.1, plane + pd, 0, 2.2, 0.5, 0.18, 'concrete');
          const posts = px1 - px0 > 8 ? [px0 + 0.1, (px0 + px1) / 2 - POST / 2, px1 - POST - 0.1] : [px0 + 0.1, px1 - POST - 0.1];
          for (const px of posts) out.box(px, plane + pd - POST - 0.1, 0.36, POST, POST, ph - 0.36, 'white');
          // (A rail between the posts and the wall, on the side the camera sees through least.)
          q.box('white', px1 - 0.24, plane, 1.5, 0.12, pd - POST - 0.1, 0.12);
          for (let ry = plane + 0.4; ry < plane + pd - POST - 0.2; ry += 0.45) q.box('white', px1 - 0.21, ry, 0.4, 0.07, 0.07, 1.1);
          const beam = ph - 0.3;
          q.box('white', px0, plane + pd - POST - 0.1, beam, px1 - px0, POST, 0.3);
          if (p.roof === 'lean') leanRoof(q, px0, plane, px1, plane + pd, ph, low ? 0.75 : 1.1, '+y', 0.45, 0.4, sc.roof, 0.6, null);
          else if (p.roof === 'gable') {
            gableRoof(q, out, { x0: px0, x1: px1, y0: plane, y1: plane + pd, h: ph, rise: low ? 0.8 : 1.25, axis: 'y', ends: [0, 0.4], verges: [false, true], eaves: [0.3, 0.3], wall: null, course: 0.6 }, sc.roof);
            q.tri('white', [px0, plane + pd, ph], [px1, plane + pd, ph], [(px0 + px1) / 2, plane + pd, ph + (low ? 0.8 : 1.25)], [0, 1, 0]);
          } else out.box(px0 - 0.3, plane, ph, px1 - px0 + 0.6, pd + 0.4, 0.34, { top: 'roofmetal', side: 'white' });
        } else {
          out.box(du - 1.2, plane, 0, 2.4, 1.1, 0.36, 'concrete');
          out.box(du - 1.0, plane + 1.1, 0, 2.0, 0.5, 0.18, 'concrete');
          // (A little canopy over the door, on two brackets.)
          q.box('white', du - 1.25, plane, dh + 0.75, 2.5, 1.0, 0.16, sc.roof.top);
        }
        // The door in its frame, a light over it, its handle, and the lamp beside it.
        q.plate('white', 'x', plane, du - dw / 2 - 0.2, du + dw / 2 + 0.2, 0.36, 0.36 + dh + 0.22, 0.08);
        q.plate(sc.accent, 'x', plane, du - dw / 2, du + dw / 2, 0.36, 0.36 + dh, 0.1);
        q.plate(lit ? 'window' : 'glassoff', 'x', plane, du - dw / 2 + 0.22, du + dw / 2 - 0.22, 0.36 + dh * 0.62, 0.36 + dh - 0.25, 0.115);
        q.plate('white', 'x', plane, du - 0.045, du + 0.045, 0.36 + dh * 0.62, 0.36 + dh - 0.25, 0.13);
        q.plate('hivis', 'x', plane, du + dw / 2 - 0.34, du + dw / 2 - 0.18, 0.36 + dh * 0.42, 0.36 + dh * 0.42 + 0.16, 0.125);
        q.box('lamp', du + dw / 2 + 0.5, plane, 2.75, 0.3, 0.26, 0.42, 'dark');
        ground = cut(ground, du - dw / 2 - 1.0, du + dw / 2 + 1.25);
      }
      if (front && b.bay !== undefined) {
        // A bay window: a glazed box standing out of the wall, under a little roof of its own.
        const bu = X + b.bay, bw = 3.2, bd = 0.9;
        out.box(bu - bw / 2, plane, 0, bw, bd, 1.25, { top: 'white', side: sc.wall });
        q.box('white', bu - bw / 2, plane, 1.25, bw, bd, 2.5);
        q.plate('window', 'x', plane + bd, bu - bw / 2 + 0.2, bu + bw / 2 - 0.2, 1.45, 3.55, 0.03);
        for (const u of [bu - bw / 6, bu + bw / 6]) q.plate('white', 'x', plane + bd, u - 0.06, u + 0.06, 1.45, 3.55, 0.05);
        q.plate('window', 'y', bu + bw / 2, plane + 0.15, plane + bd - 0.15, 1.45, 3.55, 0.03);
        q.box(sc.roof.line, bu - bw / 2 - 0.15, plane, 3.75, bw + 0.3, bd + 0.2, 0.3, sc.roof.top);
        ground = cut(ground, bu - bw / 2 - 0.5, bu + bw / 2 + 0.5);
      }
      const rowsOf = (spans: [number, number][], z: number, wh: number, shutters: boolean) => {
        for (const [s0, s1] of spans) {
          const L = s1 - s0;
          if (L < 2.4) continue;
          const n = Math.max(1, Math.floor((L - 0.4) / 4.1)), ww = L / n > 4.4 ? 1.9 : L / n > 3.2 ? 1.6 : 1.2;
          for (let k = 0; k < n; k++) win(q, along, plane, s0 + (L * (k + 0.5)) / n, z, ww, wh, look(shutters && L / n > 3.9));
        }
      };
      const shut = pick(seed, 20) > 0.35;
      if (!(front && b.garage)) rowsOf(b.garage ? ground.map(([s0, s1]): [number, number] => [s0 + 1, s1 - 1]) : ground, 1.75, b.garage ? 1.5 : 2.15, shut && !b.garage);
      if (b.floors === 2) rowsOf(free(all, b, front, 7.4, true), 6.15, 1.95, shut);
      if (gableHere && b.gable) {
        // A window up in the gable.
        const mid = front ? (x0 + x1) / 2 : (y0 + y1) / 2;
        if (b.rise > 5) { win(q, along, plane, mid - 1.5, wallTop + 0.9, 1.5, 1.9, look(false)); win(q, along, plane, mid + 1.5, wallTop + 0.9, 1.5, 1.9, look(false)); }
        else win(q, along, plane, mid, wallTop + (b.floors === 2 ? 0.35 : 0.5), 1.15, 1.15, { ...look(false, true), sill: false });
      } else if (gableHere) {
        // (Or a louvred vent.)
        const mid = front ? (x0 + x1) / 2 : (y0 + y1) / 2, vz = wallTop + b.rise * 0.34;
        q.plate('white', along, plane, mid - 0.45, mid + 0.45, vz, vz + 0.8, 0.06);
        for (let k = 0; k < 3; k++) q.plate('clap', along, plane, mid - 0.33, mid + 0.33, vz + 0.12 + k * 0.22, vz + 0.22 + k * 0.22, 0.08);
      }
    }
  }

  // The chimney: brick, a cap, a pot.
  {
    const cx = X + plan.chimney[0], cy = Y + plan.chimney[1], top = main.h + main.rise + 1.25;
    out.box(cx - 0.65, cy - 0.65, main.h, 1.3, 1.3, top - main.h, sc.brick ? 'wall2' : 'brick');
    for (let z = main.h + main.rise * 0.45; z < top - 0.2; z += 0.5) { q.plate(sc.brick ? 'clap' : 'brickline', 'x', cy + 0.65, cx - 0.65, cx + 0.65, z, z + 0.06, 0.02); q.plate(sc.brick ? 'clap' : 'brickline', 'y', cx + 0.65, cy - 0.65, cy + 0.65, z, z + 0.06, 0.02); }
    out.box(cx - 0.82, cy - 0.82, top, 1.64, 1.64, 0.24, 'concrete');
    out.cylinder(cx - 0.2, cy, top + 0.24, 0.27, 0.6, { top: 'dark', side: 'tile' }, 0.22, 6);
  }

  if (!plan.bare) garden(q, out, plan, X, Y, sc, seed, (flags & LAST) !== 0);
  q.into(out);
  // (No two houses quite the same paint.)
  out.tone(from, (pick(seed, 11) - 0.5) * 0.07);
};

// — the plot —

const HEDGE: MaterialName[] = ['bush', 'leaf2', 'leaf', 'bush'];
const BLOOM: MaterialName[] = ['flower', 'awning', 'white', 'hivis', 'flower', 'sun'];

function garden(q: Quads, out: Shapes, plan: Plan, X: number, Y: number, sc: Scheme, seed: number, last: boolean) {
  const fu = (u: number, w = 0) => (plan.flip ? 12 - u - w : u);
  const hedge = HEDGE[Math.floor(pick(seed, 12) * HEDGE.length)];
  const x0 = X + PLOT.u0, x1 = X + PLOT.u1, y0 = Y + PLOT.v0, yf = Y + PLOT.v1 - 0.9;
  // The hedges behind and at the side (and, on the last plot of a row, at its far side too).
  q.bar(hedge, x0, y0, PLOT.u1 - PLOT.u0, 0.95, 1.6, 0.35);
  q.bar(hedge, x0, y0 + 0.95, 0.95, yf - y0 - 0.95 + 0.9, 1.35, 0.35);
  if (last) q.bar(hedge, x1 - 0.95, y0 + 0.95, 0.95, yf - y0 - 0.95 + 0.9, 1.35, 0.35);

  // Along the street: a picket fence or a low hedge, open at the path (a gate's posts there) and at the drive.
  const runs = frontRuns(plan, last).map(([r0, r1]): [number, number] => [X + r0, X + r1]);
  const gate: [number, number] = [X + plan.path.u - 1.05, X + plan.path.u + 1.05];
  if (plan.edge === 'hedge') for (const [r0, r1] of runs) { if (r1 - r0 > 0.8) q.bar(hedge, r0, yf, r1 - r0, 0.85, 1.05, 0.25); }
  if (plan.edge === 'fence') {
    for (const [r0, r1] of runs) {
      if (r1 - r0 < 0.8) continue;
      for (const z of [0.4, 0.92]) out.box(r0, yf + 0.3, z, r1 - r0, 0.09, 0.13, 'white');
      const n = Math.max(1, Math.round((r1 - r0) / 0.6));
      for (let k = 0; k <= n; k++) {
        const px = r0 + ((r1 - r0 - 0.24) * k) / n;
        q.plate('white', 'x', yf + 0.39, px, px + 0.24, 0.08, 1.15, 0.01);
        q.tri('white', [px, yf + 0.4, 1.15], [px + 0.24, yf + 0.4, 1.15], [px + 0.12, yf + 0.4, 1.36], [0, 1, 0]);
      }
    }
  }
  if (plan.edge !== 'open') {
    // The gate's posts, capped.
    for (const gx of [gate[0] - 0.02, gate[1] - 0.3]) {
      out.box(gx, yf + 0.22, 0, 0.32, 0.32, 1.5, 'white');
      q.tip(sc.accent, gx + 0.16, yf + 0.38, 1.5, 0.22, 0.24);
    }
  }
  // The mailbox by the gate, on its post, its flag up.
  {
    const mx = X + plan.path.u + (plan.flip ? -1.7 : 1.7), my = Y + PLOT.v1 + 0.55;
    out.rod([mx, my, 0], [mx, my, 1.25], 0.07, 'steel', 4);
    out.box(mx - 0.26, my - 0.5, 1.25, 0.52, 1.0, 0.5, sc.accent);
    q.box('awning', mx + 0.26, my + 0.1, 1.45, 0.05, 0.3, 0.38);
  }

  // Flower beds along the front of the house, either side of the door.
  const front = plan.blocks[0];
  const fy = Y + front.v + front.d;
  let beds: [number, number][] = [[X + front.u + 0.3, X + front.u + front.w - 0.3]];
  for (const b of plan.blocks) {
    if (b !== front && b.v + b.d > front.v + front.d - 0.1 && !b.open) beds = cut(beds, X + b.u - 0.2, X + b.u + b.w + 0.2);
    if (b.porch) beds = cut(beds, X + b.porch.u0 - 0.3, X + b.porch.u1 + 0.3);
    if (b.door !== undefined) beds = cut(beds, X + b.door - 1.4, X + b.door + 1.4);
    if (b.bay !== undefined) beds = cut(beds, X + b.bay - 1.9, X + b.bay + 1.9);
  }
  let f = 0;
  for (const [b0, b1] of beds) {
    if (b1 - b0 < 1.6) continue;
    q.box('soil', b0, fy + 0.08, 0, b1 - b0, 1.0, 0.16);
    for (let px = b0 + 0.35; px < b1 - 0.2; px += 0.62, f++) {
      const r = pick(seed, 60 + f);
      q.tip('leaf2', px, fy + 0.45 + r * 0.25, 0.16, 0.3, 0.42 + r * 0.3);
      q.tip(BLOOM[Math.floor(r * 97) % BLOOM.length], px + 0.08, fy + 0.5 + r * 0.25, 0.5 + r * 0.25, 0.17, 0.26);
    }
  }
  // Bins by the garage.
  if (plan.drive && plan.kind !== 5) {
    // (On the side of the drive away from the house; on the other where that side has no room inside the hedges,
    // as on a row's last plot with its garage by the far hedge: there they stood out into the pavement.)
    const near = X + plan.drive.u - 1.3, far = X + plan.drive.u + plan.drive.w + 0.4;
    const fits = (x: number) => x >= x0 + 0.95 && x + 0.8 <= x1 - (last ? 0.95 : 0);
    const bx = plan.flip ? (fits(near) ? near : far) : fits(far) ? far : near, by = Y + plan.drive.v - 2.6;
    out.box(bx, by, 0, 0.8, 0.8, 1.15, { top: 'dark', side: 'wine' });
    out.box(bx, by + 1.0, 0, 0.8, 0.8, 1.15, { top: 'dark', side: 'tyre' });
  }

  // The shed: boards, a pitched roof, a door.
  if (plan.shed) {
    const [su, sv, sw, sd] = plan.shed, sx = X + su, sy = Y + sv;
    out.box(sx, sy, 0, sw, sd, 2.5, 'pallet');
    gableRoof(q, out, { x0: sx, y0: sy, x1: sx + sw, y1: sy + sd, h: 2.5, rise: 1.1, axis: 'x', ends: [0.3, 0.3], verges: [true, true], eaves: [0.3, 0.3], wall: 'pallet', course: 0.6 }, sc.roof);
    q.plate('trunk', 'x', sy + sd, sx + 1.3, sx + 2.7, 0, 2.1, 0.05);
    q.plate('deck', 'x', sy + sd, sx + 1.42, sx + 2.58, 0.1, 2.0, 0.07);
    for (let z = 0.6; z < 2.4; z += 0.55) q.plate('trunk', 'y', sx + sw, sy, sy + sd, z, z + 0.06, 0.03);
  }

  // The side garden.
  const gx = X + fu(-6.5, 5), gy = Y + 0.6;
  if (plan.yard === 'pool') {
    // A pool: its coping, the water, a ladder, a lounger on the paving beside it.
    const pw = 4.6, pd = 7.4;
    q.box('concrete', gx - 0.5, gy - 0.5, 0, pw + 1.0, pd + 2.6, 0.09);
    q.box('white', gx, gy, 0.09, pw, 0.45, 0.25); q.box('white', gx, gy + pd - 0.45, 0.09, pw, 0.45, 0.25);
    q.box('white', gx, gy + 0.45, 0.09, 0.45, pd - 0.9, 0.25); q.box('white', gx + pw - 0.45, gy + 0.45, 0.09, 0.45, pd - 0.9, 0.25);
    q.quad('water', [gx + 0.45, gy + 0.45, 0.24], [gx + pw - 0.45, gy + 0.45, 0.24], [gx + pw - 0.45, gy + pd - 0.45, 0.24], [gx + 0.45, gy + pd - 0.45, 0.24], [0, 0, 1]);
    q.quad('foam', [gx + 0.45, gy + 0.45, 0.245], [gx + pw - 0.45, gy + 0.45, 0.245], [gx + pw - 0.45, gy + 0.62, 0.245], [gx + 0.45, gy + 0.62, 0.245], [0, 0, 1]);
    for (const lx of [gx + 1.5, gx + 2.1]) { out.rod([lx, gy + 0.2, 0.3], [lx, gy + 0.2, 1.0], 0.05, 'metal', 4); out.rod([lx, gy + 0.2, 1.0], [lx, gy + 0.6, 0.9], 0.05, 'metal', 4); }
    q.box('white', gx + 0.6, gy + pd + 0.35, 0.3, 0.8, 1.9, 0.14); q.box(sc.accent, gx + 0.65, gy + pd + 0.4, 0.44, 0.7, 1.2, 0.03);
    q.box('white', gx + 2.4, gy + pd + 0.35, 0.3, 0.8, 1.9, 0.14); q.box('sun', gx + 2.45, gy + pd + 0.4, 0.44, 0.7, 1.2, 0.03);
  } else if (plan.yard === 'trampoline') {
    const cx = gx + 2.5, cy = gy + 3.2, R = 2.25;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3, px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      out.rod([px, py, 0], [px, py, 2.9], 0.06, 'steel', 4);
      q.tip('sun', px, py, 2.9, 0.12, 0.14);
    }
    out.cylinder(cx, cy, 0.85, R, 0.16, { top: 'wine', side: 'sun' }, R, 14);
    out.cylinder(cx, cy, 1.0, R - 0.42, 0.03, 'dark', R - 0.42, 14);
  } else if (plan.yard === 'patio') {
    // A patio: paving, a table under a parasol, chairs round it, a barbecue.
    q.box('concrete', gx - 0.2, gy + 0.4, 0, 5.4, 5.6, 0.09);
    const cx = gx + 2.5, cy = gy + 3.2;
    out.cylinder(cx, cy, 0.95, 1.0, 0.1, 'white', 1.0, 10);
    out.rod([cx, cy, 0.09], [cx, cy, 3.5], 0.06, 'steel', 4);
    out.cylinder(cx, cy, 2.9, 2.3, 0.75, sc.accent === 'pallet' ? 'awning' : sc.accent, 0.08, 8);
    for (const [dx, dy] of [[1.55, 0], [-1.55, 0.1], [0.1, 1.55], [0, -1.55]]) {
      q.box('white', cx + dx - 0.3, cy + dy - 0.3, 0.09, 0.6, 0.6, 0.5);
      if (Math.abs(dx) > Math.abs(dy)) q.box('white', cx + dx + (dx > 0 ? 0.22 : -0.3), cy + dy - 0.3, 0.59, 0.08, 0.6, 0.6);
      else q.box('white', cx + dx - 0.3, cy + dy + (dy > 0 ? 0.22 : -0.3), 0.59, 0.6, 0.08, 0.6);
    }
    out.box(gx + 0.2, gy + 0.7, 0.5, 0.9, 0.6, 0.45, { top: 'steel', side: 'dark' });
    for (const lx of [gx + 0.3, gx + 1.0]) out.rod([lx, gy + 1.0, 0.09], [lx, gy + 1.0, 0.5], 0.05, 'steel', 4);
  } else if (plan.yard === 'beds') {
    // A kitchen garden: raised beds, rows of green in them.
    for (let k = 0; k < 3; k++) {
      const bx = gx + 0.2, by = gy + 0.6 + k * 2.5;
      q.box('pallet', bx, by, 0, 4.6, 1.8, 0.4, 'soil');
      for (let px = bx + 0.45; px < bx + 4.4; px += 0.7) for (const py of [by + 0.5, by + 1.25]) q.tip(k === 1 ? 'leaf3' : 'leaf2', px, py, 0.4, 0.24, 0.3 + (k === 2 ? 0.25 : 0));
    }
  } else {
    // A lawn with a washing line and a bench.
    q.box('pallet', gx + 0.6, gy + 5.6, 0.45, 2.6, 0.7, 0.12);
    q.box('pallet', gx + 0.6, gy + 5.6, 0.57, 2.6, 0.12, 0.6);
    for (const lx of [gx + 0.7, gx + 3.0]) q.box('dark', lx, gy + 5.7, 0, 0.14, 0.5, 0.45);
    out.rod([gx + 0.4, gy + 1.2, 0], [gx + 0.4, gy + 1.2, 2.6], 0.06, 'steel', 4);
    out.rod([gx + 4.4, gy + 1.2, 0], [gx + 4.4, gy + 1.2, 2.6], 0.06, 'steel', 4);
    out.rod([gx + 0.4, gy + 1.2, 2.5], [gx + 4.4, gy + 1.2, 2.5], 0.03, 'white', 3);
    q.plate('white', 'x', gy + 1.2, gx + 1.0, gx + 2.2, 1.3, 2.5, 0.02);
    q.plate(sc.accent, 'x', gy + 1.2, gx + 2.6, gx + 3.5, 1.5, 2.5, 0.02);
  }
}
