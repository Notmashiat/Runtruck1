// What moves keeps clear of what stands: nothing that goes about the world passes through a thing that stands in
// it (a real overlap), nor so close behind a taller thing, as the camera sees it, that its foot is hidden at that
// thing's top edge while its body shows above it, and it reads as standing on it or in it (a looks-like overlap:
// the yard truck the owner saw "in" a stack of containers). People's ways keep a body's width from each other.
// Every mover's way is walked here as its own module lays it, as plain boxes: no drawing, no clock.
import { describe, expect, it } from 'vitest';
import { DEPOT, FERRIES, TRAFFIC, TRAFFIC_MODELS, buildWorld, seenArea, shuttleInto, type Box } from '../miniature';
import { FLOCKS, POND, STANDS, WALKS } from './life';
import { alongInto, roundPath, type Place } from './path';
import { DOG_WALK, JOG, VAN_LOOP } from './rounds';

// An oriented box on the ground plan: its middle, heading (cos, sin), half its length and width, its height span.
interface Obb { cx: number; cy: number; c: number; s: number; hl: number; hw: number; z0: number; z1: number }
interface Mover extends Obb { what: string }
const obb = (cx: number, cy: number, yaw: number, hl: number, hw: number, z0: number, z1: number): Obb => ({ cx, cy, c: Math.cos(yaw), s: Math.sin(yaw), hl, hw, z0, z1 });

// How far two boxes overlap on the plan (the least of the four axes; above 0: they overlap).
function overlap(a: Obb, b: Obb): number {
  let least = Infinity;
  const tx = b.cx - a.cx, ty = b.cy - a.cy;
  for (const [ax, ay] of [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]]) {
    const ra = a.hl * Math.abs(a.c * ax + a.s * ay) + a.hw * Math.abs(-a.s * ax + a.c * ay);
    const rb = b.hl * Math.abs(b.c * ax + b.s * ay) + b.hw * Math.abs(-b.s * ax + b.c * ay);
    least = Math.min(least, ra + rb - Math.abs(tx * ax + ty * ay));
  }
  return least;
}

// The camera looks down (-1, -1, -1). From a ground point, the ray towards the eye meets a box (if at all) between
// lateral distances a and b; the heights above the point that the box hides run from its foot - b to its top - a.
// Returns [lowest hidden, highest hidden (its top edge's cut), how deep the ray runs through it, where it enters].
function hidden(px: number, py: number, o: Obb): [number, number, number, number] | null {
  const lx = (px - o.cx) * o.c + (py - o.cy) * o.s, ly = -(px - o.cx) * o.s + (py - o.cy) * o.c;
  let a = 0, b = Infinity;
  for (const [l, d, h] of [[lx, o.c + o.s, o.hl], [ly, -o.s + o.c, o.hw]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(l) > h) return null; continue; }
    let t0 = (-h - l) / d, t1 = (h - l) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    a = Math.max(a, t0); b = Math.min(b, t1);
  }
  return b > a ? [o.z0 - b, o.z1 - a, b - a, a] : null;
}

// What stands, as the visitor can see it, in a grid for looking up what is near.
const world = buildWorld();
const seen = seenArea();
interface Standing extends Obb { kind: string; nature: boolean; grounded: boolean; x0: number; y0: number; x1: number; y1: number }
const STANDING: Standing[] = world.boxes
  .filter((b) => b.h >= 0.15 && seen.has(b.x - b.y - b.d, b.x + b.y, b.x + b.w - b.y, b.x + b.w + b.y + b.d))
  .map((b: Box) => ({ ...obb(b.x + b.w / 2, b.y + b.d / 2, 0, b.w / 2, b.d / 2, b.z, b.z + b.h), kind: b.tag?.kind ?? b.mat, nature: !!b.nature, grounded: false, x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d }))
  .sort((a, b) => a.z0 - b.z0);
// (What stands on the ground, or on something that does, all the way down: a stack, a roof on its walls. Not what
// hangs in the air, as a lamp's head or a crane's girder.)
for (const b of STANDING) {
  b.grounded = b.z0 <= 0.3 || STANDING.some((u) => u.grounded && Math.abs(u.z1 - b.z0) <= 0.3 && b.cx >= u.x0 && b.cx <= u.x1 && b.cy >= u.y0 && b.cy <= u.y1);
}
const CELL = 16, grid = new Map<number, Standing[]>();
const key = (i: number, j: number) => i * 100003 + j;
for (const b of STANDING) {
  for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.y0 / CELL); j <= Math.floor(b.y1 / CELL); j++) {
    const k = key(i, j);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k)!.push(b);
  }
}
function near(x0: number, y0: number, x1: number, y1: number): Set<Standing> {
  const out = new Set<Standing>();
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (const b of grid.get(key(i, j)) ?? []) out.add(b);
  return out;
}
const where = (b: Standing) => `${b.kind} at ${b.x0.toFixed(1)},${b.y0.toFixed(1)} (${(b.x1 - b.x0).toFixed(1)} by ${(b.y1 - b.y0).toFixed(1)}, ${(b.z1 - b.z0).toFixed(1)} high)`;

// A mover's box against what stands: real overlaps (more than a twentieth of a unit, heights shared), and
// looks-like ones (its foot at or under a nearer thing's top edge on at least 3 of 8 points round its base, the
// edge cutting it below 0.6 of its height, or under its foot by less than 0.4 of its height and at most a unit:
// kissing it; not at that thing's side; the thing standing on the ground, above a kerb's height). A way is
// walked in steps; a looks-like overlap counts where it lasts (`Seems`: how far along the way it has lasted), as
// when a way runs along the thing's edge: passing behind a thing, crossing its edge, reads as going behind it.
type Seems = Map<Standing, { run: number; best: number; top: number; x: number; y: number }>;
function clash(m: Mover, out: Map<string, string>, seems?: Seems, step = 0) {
  const R = Math.hypot(m.hl, m.hw);
  const inner = { ...m, hl: Math.max(0.01, m.hl - 0.05), hw: Math.max(0.01, m.hw - 0.05) };
  for (const b of near(m.cx - R, m.cy - R, m.cx + R, m.cy + R)) {
    if (Math.min(m.z1, b.z1) - Math.max(m.z0, b.z0) < 0.1) continue;
    const p = overlap(inner, b);
    if (p > 0.05) out.set(`${m.what} through ${where(b)}`, `${p.toFixed(2)} at ${m.cx.toFixed(1)},${m.cy.toFixed(1)}`);
  }
  const H = m.z1 - m.z0;
  if (!seems || m.z0 > 1.2 || H < 0.8) return;
  const pts: [number, number][] = [];
  for (const a of [-0.85, 0, 0.85]) for (const c of [-0.85, 0, 0.85]) if (a || c) pts.push([m.cx + m.c * a * m.hl - m.s * c * m.hw, m.cy + m.s * a * m.hl + m.c * c * m.hw]);
  const now = new Set<Standing>();
  for (const b of near(m.cx - R, m.cy - R, m.cx + R + 40, m.cy + R + 40)) {
    if (!b.grounded || (b.z0 > 0.3 && b.z1 - b.z0 < 1) || b.z1 < m.z0 + 0.6 || b.kind === 'pavement' || b.kind === 'tree' || b.nature) continue;
    let n = 0, top = -Infinity;
    for (const [px, py] of pts) {
      const r = hidden(px, py, b);
      if (!r) continue;
      const [lo, hi] = [r[0] - m.z0, r[1] - m.z0], depth = r[2], enter = r[3];
      if (enter < 0.05 || depth < THIN || lo > 0.3) continue;
      if (hi > -Math.min(1, H * 0.4) && hi < H * SHOWS) { n++; top = Math.max(top, hi); }
    }
    if (n < 3) continue;
    now.add(b);
    const e = seems.get(b) ?? { run: 0, best: 0, top: -9, x: 0, y: 0 };
    e.run += step;
    if (e.run >= e.best) { e.best = e.run; e.top = Math.max(e.top, top); e.x = m.cx; e.y = m.cy; }
    seems.set(b, e);
  }
  for (const [b, e] of seems) if (!now.has(b)) e.run = 0;
}
// (What the camera sees through less deeply than THIN at that point shows no roof to stand on: a pole, a wall,
// a hedge, a box's side; what stands lower than a kerb hides nothing; nor has a tree's crown or a hill a roof's
// straight edge; nor a thin slab up on something, which stands for a pitched roof or the eaves round one.)
const THIN = 1.5;
// (And it reads as in or on it while most of it shows above that edge: up to 0.6 of its height hidden; a head
// and shoulders over a thing read as behind it.)
const SHOWS = 0.6;
// Looks-like overlaps that lasted LASTS units of a way or more, into `out`.
const LASTS = 4;
function lasting(what: string, seems: Seems, out: Map<string, string>) {
  for (const [b, e] of seems) if (e.best >= LASTS) out.set(`${what} seems to stand on ${where(b)}`, `its foot ${e.top.toFixed(2)} under the edge for ${e.best.toFixed(1)} units, at ${e.x.toFixed(1)},${e.y.toFixed(1)}`);
}
// Along a way, every `step` units: what is at each place on it.
function along(way: { x: number; y: number }[], loop: boolean, radius: number, step: number, at: (p: Place) => void) {
  const path = roundPath(way, loop, 0, radius), p: Place = { x: 0, y: 0, yaw: 0 };
  for (let d = 0; d <= path.length; d += step) at(alongInto(path, d, p));
}
// A mover of one size along a way, against what stands.
function goes(what: string, way: { x: number; y: number }[], loop: boolean, radius: number, size: { hl: number; hw: number; h: number }, out: Map<string, string>, z = 0) {
  const seems: Seems = new Map();
  along(way, loop, radius, 0.25, (p) => clash({ ...obb(p.x, p.y, p.yaw, size.hl, size.hw, z, z + size.h), what }, out, seems, 0.25));
  lasting(what, seems, out);
}
const pts = (w: readonly (readonly number[])[]) => w.map(([x, y]) => ({ x, y }));
// (A person: 3.7 tall, about 1.4 across from hand to hand, 0.9 from toe to heel: models/figures.ts.)
const PERSON = { hl: 0.45, hw: 0.72, h: 3.7 };
const report = (m: Map<string, string>) => [...m].map(([k, v]) => `${k}: ${v}`);

describe('what moves keeps clear of what stands', () => {
  it('people walking, standing, jogging and walking the dog: through nothing, and never seeming to stand on it', () => {
    const out = new Map<string, string>();
    WALKS.forEach((w, i) => goes(`walker ${i}`, pts(w.way), !!w.loop, 1.6, PERSON, out, w.z));
    // (Someone standing stays: a looks-like overlap there lasts.)
    STANDS.forEach((s, i) => {
      const seems: Seems = new Map();
      clash({ ...obb(s.at[0], s.at[1], s.yaw, PERSON.hl, PERSON.hw, 0, PERSON.h), what: `standing ${i}` }, out, seems, LASTS);
      lasting(`standing ${i}`, seems, out);
    });
    // (The two joggers keep to either side of their oval.)
    for (const k of [-JOG.keep, JOG.keep]) {
      const jog = Array.from({ length: 16 }, (_, i) => ({ x: JOG.x + Math.cos((i / 16) * Math.PI * 2) * (JOG.rx + k), y: JOG.y + Math.sin((i / 16) * Math.PI * 2) * (JOG.ry + k) }));
      goes('jogger', jog, true, 6, PERSON, out);
    }
    goes('dog walker', pts(DOG_WALK), false, 1, PERSON, out);
    // (The dog trots 2.6 ahead of its walker and 0.6 to one side, whichever way they go.)
    along(pts(DOG_WALK), false, 1, 0.25, (p) => {
      for (const back of [0, Math.PI]) {
        const yaw = p.yaw + back;
        clash({ ...obb(p.x + Math.cos(yaw) * 2.6 - Math.sin(yaw) * 0.6, p.y + Math.sin(yaw) * 2.6 + Math.cos(yaw) * 0.6, yaw, 0.85, 0.3, 0, 0.9), what: 'dog' }, out);
      }
    });
    expect(report(out)).toEqual([]);
  });

  it('traffic, the mail van and the yard trucks: through nothing, and never seeming to stand on it', () => {
    const out = new Map<string, string>();
    TRAFFIC.forEach((v, i) => {
      const boxes = TRAFFIC_MODELS[v.model];
      let x0 = Infinity, x1 = -Infinity, hw = 0, h = 0;
      for (const b of boxes) { x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.w); hw = Math.max(hw, Math.abs(b.y), Math.abs(b.y + b.d)); h = Math.max(h, b.z + b.h); }
      const p: Place = { x: 0, y: 0, yaw: 0 }, mid = (x0 + x1) / 2, seems: Seems = new Map(), own = new Map<string, string>();
      for (let d = 0; d <= v.lane.length; d += 0.5) {
        alongInto(v.lane, d, p);
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        clash({ ...obb(p.x + c * mid, p.y + s * mid, p.yaw, (x1 - x0) / 2, hw, 0, h), what: `vehicle ${i}` }, own, seems, 0.5);
      }
      lasting(`vehicle ${i}`, seems, own);
      // (Over the level crossings it drives on their deck: by design.)
      for (const [k, w] of own) if (!/ railway at /.test(k)) out.set(k, w);
    });
    goes('mail van', pts(VAN_LOOP), true, 2.4, { hl: 2.4, hw: 1.1, h: 2.7 }, out);
    // The yard trucks round the container depot, laden (a container's top at the deck plus its height), along its
    // two straight lanes, the gate's lane and the back lane behind the stacks.
    for (const y of [DEPOT.lane, DEPOT.back]) {
      const own = new Map<string, string>(), seems: Seems = new Map();
      for (let x = DEPOT.west + 16; x <= DEPOT.east - 16; x += 0.5) clash({ ...obb(x, y, 0, 9.5, 1.45, 0, DEPOT.deck + 2.6), what: `yard truck on y ${y}` }, own, seems, 0.5);
      lasting(`yard truck on y ${y}`, seems, own);
      // (The gantry crane's own rails and legs it drives between, and the gate it passes under the barrier of.)
      for (const [k, w] of own) if (!/ (crane|gate) at /.test(k)) out.set(k, w);
    }
    expect(report(out)).toEqual([]);
  });

  it('boats, on the sea and on the park pond: through nothing', () => {
    const out = new Map<string, string>();
    const o = { x: 0, y: 0, yaw: 0, face: 0, out: true, speed: 0, walked: 0 };
    FERRIES.forEach((f, i) => {
      for (let t = 0; t < f.period; t += 0.1) {
        shuttleInto(f, t, o);
        clash({ ...obb(o.x, o.y, o.yaw, 4.6, 2.2, 0, 3.5), what: `boat ${i}` }, out);
      }
    });
    // (A rowing boat 4.9 long, its oars out 5.3 across.)
    for (const r of POND.rings) {
      for (let a = 0; a < Math.PI * 2; a += 0.01) {
        const yaw = Math.atan2(Math.cos(a) * POND.ry, -Math.sin(a) * POND.rx);
        clash({ ...obb(POND.x + Math.cos(a) * POND.rx * r, POND.y + Math.sin(a) * POND.ry * r, yaw, 2.45, 2.65, 0, 1), what: `rowboat at ${r}` }, out);
      }
    }
    expect(report(out)).toEqual([]);
  });

  it('the birds fly clear of every roof, tower and crane, all their flock\'s width', () => {
    const hits: string[] = [];
    for (const [i, f] of FLOCKS.entries()) {
      const spread = Math.ceil(f.n / 2) * 2.6 + 1.2 + 1;
      for (let a = 0; a < Math.PI * 2; a += 0.005) {
        for (const k of [-1, 0, 1]) {
          const out = 1 + (k * spread) / f.rx, x = f.cx + Math.cos(a) * f.rx * out, y = f.cy + Math.sin(a) * f.ry * out;
          for (const b of near(x - 1, y - 1, x + 1, y + 1)) {
            if (x > b.x0 - 1 && x < b.x1 + 1 && y > b.y0 - 1 && y < b.y1 + 1 && b.z1 > f.z - 1.6 - 1) hits.push(`flock ${i} through ${where(b)} at ${x.toFixed(0)},${y.toFixed(0)}`);
          }
        }
      }
    }
    expect([...new Set(hits)].slice(0, 10)).toEqual([]);
  });
});

describe('people keep a body\'s width from each other', () => {
  it('no two ways that run side by side are less than two people\'s width apart, nor the dog walker\'s and theirs', () => {
    const ways: { what: string; way: (readonly number[])[] }[] = [...WALKS.map((w, i) => ({ what: `walk ${i}`, way: w.way as (readonly number[])[] })), { what: 'dog walk', way: DOG_WALK as (readonly number[])[] }];
    const hits: string[] = [];
    for (let i = 0; i < ways.length; i++) for (let j = i + 1; j < ways.length; j++) {
      const gap = ways[j].what === 'dog walk' ? 2.4 : 1.5; // (two people's width; the dog trots at the walker's side)
      for (let a = 0; a + 1 < ways[i].way.length; a++) for (let b = 0; b + 1 < ways[j].way.length; b++) {
        const [p0, p1] = [ways[i].way[a], ways[i].way[a + 1]], [q0, q1] = [ways[j].way[b], ways[j].way[b + 1]];
        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], L = Math.hypot(ux, uy), vx = q1[0] - q0[0], vy = q1[1] - q0[1], M = Math.hypot(vx, vy);
        if (Math.abs(ux * vy - uy * vx) / (L * M) > 0.2) continue; // (crossing: they pass, they do not walk side by side)
        const dx = ux / L, dy = uy / L;
        const s0 = (q0[0] - p0[0]) * dx + (q0[1] - p0[1]) * dy, s1 = (q1[0] - p0[0]) * dx + (q1[1] - p0[1]) * dy;
        if (Math.min(Math.max(s0, s1), L) - Math.max(Math.min(s0, s1), 0) < 1) continue; // (not side by side)
        const off = Math.abs((q0[0] - p0[0]) * dy - (q0[1] - p0[1]) * dx);
        if (off < gap) hits.push(`${ways[i].what} and ${ways[j].what}: ${off.toFixed(2)} apart`);
      }
    }
    expect(hits).toEqual([]);
  });
});
