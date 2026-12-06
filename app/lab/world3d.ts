// A bench for the landing page's 3D world: one still picture of any part of it, close up, by day or night,
// with the things that move set out where they would be at a given moment. For working on how the world looks
// without loading the page. (Served by the dev server only: npx vite, then /lab/world3d.html?...)
//
//   x, y     the world point in the middle of the picture (miniature.ts coordinates)   default: your yard
//   zoom     the page's scale (the page uses 0.46 on a phone, 0.6 to 0.82 on a computer)  default 1.6
//   theme    light | dark                                                               default light
//   t        the world's clock, in seconds (where the traffic, train... are)            default 20
//   truck    a moment of the journey, in its units (miniature.ts: journeyAt), to show your truck at
//   room     1: an empty showroom: every kind of vehicle in a row on bare ground, nothing else
//   lean     1: drawn as on a phone
//   quality  ultra | high | medium | lean: the quality tier (world3d/quality.ts)
//   nature   how much of nature is shown (0..1, as behind the page's opening)         default 1
//   focus    the screen's row in focus (0 top .. 1 bottom)                             default 0.5
//   smoke    1: a trail of exhaust puffs over the middle of the picture (World3D.smoke)
//   check    1: once every program is compiled (World3D.ready), change theme, fade things and nature, and
//            report how many programs that still had to make (should be 0): window.__linked
//   pan      n: before the picture, glide the camera for n frames (to try the quality governor: window.__quality)
//   trainx   the train placed with its middle at this x on the rails (to see it at the level crossing, ~620)
//
// When the picture is drawn, window.__done is true (for a script taking screenshots).
import {
  buildWorld, iso, journeyAt, onRoute, trafficAt, shuttleAt, trainAt, cloudAt, TRAFFIC, FORKLIFTS, WALKERS, FERRIES, CLOUDS,
  RAIL_Y, RIG_MID, FREIGHT, type World, type Heading,
} from '../src/pages/marketing/miniature';
import { createWorld3D, makeMovers } from '../src/pages/marketing/world3d';
import { Shapes } from '../src/pages/marketing/world3d/geometry';
import { DRAWERS } from '../src/pages/marketing/world3d/models';
import { plain } from '../src/pages/marketing/world3d/models/common';
import { VEHICLES } from '../src/pages/marketing/world3d/models/vehicles';
import type { Box, Tag } from '../src/pages/marketing/miniature';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const dark = q.get('theme') === 'dark';
const room = q.get('room') === '1';
document.documentElement.dataset.theme = dark ? 'dark' : 'light';

// (Counting the programs linked, for `check`.)
let linked = 0;
if (q.get('check') === '1') {
  const link = WebGL2RenderingContext.prototype.linkProgram;
  WebGL2RenderingContext.prototype.linkProgram = function (this: WebGL2RenderingContext, p: WebGLProgram) { linked++; link.call(this, p); };
}
const full = buildWorld();
// The showroom: bare ground, the same size as the world.
const world: World = room ? { ...full, boxes: [], flats: [], turbines: [] } : full;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const b0 = performance.now();
const w3 = createWorld3D(canvas, world, { dark, lean: q.get('lean') === '1' });
if (!w3) throw new Error('no WebGL');
const mv = makeMovers(w3, world);
// (How long building the world took, in ms: window.__buildMs.)
(window as unknown as { __buildMs: number }).__buildMs = Math.round(performance.now() - b0);
const t = num('t', 20);

const x = num('x', room ? 300 : 380), y = num('y', room ? 300 : 690), z = num('zoom', 1.6);
const W = innerWidth, H = innerHeight;
const ox = -world.minX, oy = -world.minY;
// (vx, vy: where the picture is centred, when not at x, y: in the showroom, to look at one of the row.)
const s = iso(num('vx', x), num('vy', y), 0);
const view = { tx: W / 2 - (s.x + ox) * z, ty: H / 2 - (s.y + oy) * z, z, w: W, h: H, ox, oy, dpr: devicePixelRatio || 1, seconds: t };

const all = [mv.trailer, mv.tractor, mv.rig, mv.loader, ...mv.freight.pickup, ...mv.freight.drop, ...mv.cars, ...mv.lifts, ...mv.people, ...mv.boats, mv.train, ...mv.rotors, ...mv.clouds, ...mv.puffs];
all.forEach((m) => m.show(false));

if (room) {
  // Every kind in a row along x, facing +x, 14 units apart; your rig, then the tractor and the trailer apart.
  const row: [typeof mv.rig, number][] = [[mv.rig, 0], [mv.tractor, 0], [mv.trailer, 0], [mv.loader, 0], [mv.freight.pickup[0], 0], [mv.people[0], 0], [mv.boats[0], 0]];
  const firstOfModel = new Map<number, number>();
  TRAFFIC.forEach((v, i) => { if (!firstOfModel.has(v.model)) firstOfModel.set(v.model, i); });
  [...firstOfModel.values()].forEach((i) => row.push([mv.cars[i], 0]));
  row.forEach(([m], i) => { m.show(true); m.fade(1); m.place(x - 60 + i * 16, y, 'x'); });
  mv.loader.part('load', true);
  mv.train.show(true); mv.train.fade(1); mv.train.place(x + 60, y + 24, 'x');
  mv.rotors[0]?.show(true);
} else {
  // The world at moment t, and your truck where the journey has it.
  TRAFFIC.forEach((v, i) => { const a = trafficAt(v, t); mv.cars[i].place(a.at.x, a.at.y, a.heading); mv.cars[i].fade(a.fade); mv.cars[i].show(true); });
  FORKLIFTS.forEach((sh, i) => { const f = shuttleAt(sh, t); mv.lifts[i].place(f.at.x, f.at.y, f.heading); mv.lifts[i].part('load', f.out); mv.lifts[i].show(true); });
  WALKERS.forEach((sh, i) => { const f = shuttleAt(sh, t); mv.people[i].place(f.at.x, f.at.y, f.heading); mv.people[i].show(true); });
  FERRIES.forEach((sh, i) => { const f = shuttleAt(sh, t); mv.boats[i].place(f.at.x, f.at.y, f.heading); mv.boats[i].show(true); });
  // (trainx: the train put at that x instead, wholly seen: to look at it on the rails, at the level crossing...)
  const tr = q.has('trainx') ? { x: num('trainx', 0), fade: 1 } : trainAt(t); mv.train.place(tr.x, RAIL_Y, 'x'); mv.train.fade(tr.fade); mv.train.show(true);
  world.turbines.forEach((tb, i) => { mv.rotors[i].place(tb.x, tb.y, Math.PI / 4); mv.rotors[i].spin(t); mv.rotors[i].show(true); });
  CLOUDS.forEach((_, i) => { const p = cloudAt(i, t); mv.clouds[i].place(p.x, p.y, 'x'); mv.clouds[i].fade(0.82); mv.clouds[i].show(q.get('clouds') !== '0'); });
  (['pickup', 'drop'] as const).forEach((at) => mv.freight[at].forEach((k, i) => { k.place(FREIGHT[at][i].x, FREIGHT[at][i].y, 'x'); k.show(true); }));
  const m = journeyAt(num('truck', 0));
  const mid = onRoute((m.tractor + m.trailer) / 2);
  if (m.coupled) {
    mv.rig.show(true);
    mv.rig.place(mid.at.x, mid.at.y, mid.heading);
  } else {
    const cab = onRoute(m.tractor), behind = onRoute(m.trailer);
    mv.tractor.show(true); mv.trailer.show(true);
    mv.tractor.place(cab.at.x, cab.at.y, cab.heading as Heading);
    mv.trailer.place(behind.at.x, behind.at.y, behind.heading as Heading);
  }
  void RIG_MID;
}

w3.nature(num('nature', 1));
w3.focus(num('focus', 0.5));
if (q.get('smoke') === '1') {
  // A trail of puffs rising and spreading from a point in the middle of the picture, thinning as they go.
  for (let i = 0; i < w3.smoke.count; i++) {
    const k = i / (w3.smoke.count - 1);
    w3.smoke.set(i, x + 2 + k * 9, y - 1 - k * 3, 2.5 + k * 7, 1.2 + k * 3.5, 0.75 * (1 - k) ** 1.4);
  }
}
(window as unknown as { __quality: string }).__quality = w3.quality;
const draw = () => w3.render(view);
draw();
const finish = () => requestAnimationFrame(() => { draw(); requestAnimationFrame(() => { (window as unknown as { __done: boolean }).__done = true; }); });
let panning = num('pan', 0);
const tx0 = view.tx, panT0 = performance.now();
const glide = () => {
  if (panning-- <= 0) { console.log("pan ms/frame", Math.round((performance.now() - panT0) / num("pan", 1))); view.tx = tx0; draw(); draw(); (window as unknown as { __quality: string }).__quality = w3.quality; finish(); return; }
  view.tx = tx0 + Math.sin(panning * 0.05) * 40;
  draw();
  requestAnimationFrame(glide);
};
if (q.get('check') === '1') {
  void w3.ready.then(() => {
    const before = linked;
    w3.theme(!dark); draw();
    mv.cars.forEach((c) => c.fade(0.5)); mv.rig.fade(0.4); w3.nature(0.5); draw();
    w3.theme(dark); draw();
    mv.cars.forEach((c) => c.fade(1)); mv.rig.fade(1); w3.nature(1); draw();
    (window as unknown as { __linked: number }).__linked = linked - before;
    console.log('programs linked after ready:', linked - before, 'in all:', linked);
    finish();
  });
} else if (panning > 0) requestAnimationFrame(glide); else finish();
// count=1: the static world's vertices by kind of thing, and each moving model's (window.__count).
if (q.get('count') === '1') {
  const byKind: Record<string, number> = {};
  const things = new Map<Tag, Box[]>();
  let loose = 0;
  for (const b of full.boxes) {
    if (b.tag) { const l = things.get(b.tag); if (l) l.push(b); else things.set(b.tag, [b]); }
    else { const s = new Shapes(); plain(b, s); loose += s.size; }
  }
  for (const [tag, boxes] of things) {
    const s = new Shapes();
    const d = DRAWERS[tag.kind];
    if (d) d(tag, boxes, s); else boxes.forEach((b) => plain(b, s));
    byKind[tag.kind] = (byKind[tag.kind] ?? 0) + s.size;
  }
  byKind.loose = loose;
  const movers: Record<string, number> = {};
  for (const [k, draw] of Object.entries(VEHICLES)) { const s = new Shapes(); draw(s); movers[k] = s.size; }
  const total = Object.values(byKind).reduce((a, b) => a + b, 0);
  (window as unknown as { __count: unknown }).__count = { total, byKind, movers };
}
(window as unknown as { __lab: unknown }).__lab = { w3, mv, world, view, draw };
