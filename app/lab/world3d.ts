// A bench for the landing page's 3D world: one still picture of any part of it, close up, by day or night,
// with the things that move set out where they would be at a given moment. For working on how the world looks
// without loading the page. (Served by the dev server only: npx vite, then /lab/world3d.html?...)
//
//   x, y     the world point in the middle of the picture (miniature.ts coordinates)   default: your yard
//   zoom     the page's scale (the page uses 0.46 on a phone, 0.6 to 0.82 on a computer)  default 1.6
//   theme    light | dark                                                               default light
//   paid     seconds since the journey reached Paid (the customer's tower celebrates: world3d/story.ts)
//   sent     seconds since it reached Invoiced (the invoice flies from the truck to the tower; give truck= in that step)
//   t        the world's clock, in seconds (where the traffic, train... are)            default 20
//   truck    a moment of the journey, in its units (miniature.ts: journeyAt), to show your truck at
//   room     1: an empty showroom: every kind of vehicle in a row on bare ground, nothing else (turn: all turned
//            by so many degrees; steer: your rig's front wheels turned; apart=1: its trailer apart; lamps=1: lit)
//   info     1: what the picture took to draw (window.__info: draw calls and triangles)
//   lean     1: drawn as on a phone
//   quality  ultra | high | medium | lean: the quality tier (world3d/quality.ts)
//   nature   how much of nature is shown (0..1, as behind the page's opening)         default 1
//   focus    the screen's row in focus (0 top .. 1 bottom)                             default 0.5
//   smoke    1: a trail of exhaust puffs over the middle of the picture (World3D.smoke)
//   check    1: once every program is compiled (World3D.ready), change theme, fade things and nature, and
//            report how many programs that still had to make (should be 0): window.__linked
//   pan      n: before the picture, glide the camera for n frames (to try the quality governor: window.__quality)
//   follow   1: centre the picture on your truck (with `truck`)
//   shift    px the camera is moved by (x, and half as much in y), to try sub-pixel steps
//   grid     1: drawn as the page draws it, the camera on whole pixels of the screen (see draw)
//   carx     the first car put at (carx, cary) facing cardir (radians; default pi/2, +y): over the level crossing, ~623, 880
//   jobt     the forklifts loading and unloading your trailer, this many seconds into their scripts (and your
//            freight where that has it; miniature.ts: LOAD_JOBS)
//   run, du  n frames of a drive before the picture, your truck going du a frame up to `truck` (see below)
//   trainx   the train placed with its middle at this x on the rails (to see it at the level crossing, ~620)
//   whole    1: the whole laid-out world, nothing cut away (miniature.ts: seenArea), to compare with what is kept
//   calls    1: count the drawing's calls and triangles in the last frame drawn (window.__calls)
//   count    1: the static world's vertices by kind, its tiles, and each moving model's (window.__count)
//
// For frames in a row (a script's bursts), window.__lab.at(truck, t, follow?) sets everything out again for
// another moment and draws it; window.__lab.drive(truck, dt) puts your truck at another moment `dt` seconds on,
// with its exhaust, and draws it (a script calls it frame by frame).
// When the picture is drawn, window.__done is true (for a script taking screenshots).
import {
  buildWorld, iso, journeyAt, trafficInto, shuttleInto, forkLoadAt, trainAt, cloudAt, TRAFFIC, FORKLIFTS, WALKERS, FERRIES, CLOUDS,
  RAIL_Y, FREIGHT, OUR_LANE, TRAFFIC_AXLES, deckPose, loaderInto, type World, type Driving, type Shuttling,
  STOP_AT,
} from '../src/pages/marketing/miniature';
import { Exhaust, poseRig, rigPose } from '../src/pages/marketing/world3d/rig';
import { createWorld3D, makeMovers } from '../src/pages/marketing/world3d';
import { canvasPixels } from '../src/pages/marketing/world3d/scene';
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
// (Counting what a frame draws, for `calls`.)
const calls = { draws: 0, triangles: 0 };
if (q.get('calls') === '1') {
  const proto = WebGL2RenderingContext.prototype;
  const elements = proto.drawElements, arrays = proto.drawArrays, elementsI = proto.drawElementsInstanced, arraysI = proto.drawArraysInstanced;
  proto.drawElements = function (this: WebGL2RenderingContext, mode: number, n: number, type: number, off: number) { calls.draws++; calls.triangles += n / 3; elements.call(this, mode, n, type, off); };
  proto.drawArrays = function (this: WebGL2RenderingContext, mode: number, first: number, n: number) { calls.draws++; calls.triangles += n / 3; arrays.call(this, mode, first, n); };
  proto.drawElementsInstanced = function (this: WebGL2RenderingContext, mode: number, n: number, type: number, off: number, k: number) { calls.draws++; calls.triangles += (n / 3) * k; elementsI.call(this, mode, n, type, off, k); };
  proto.drawArraysInstanced = function (this: WebGL2RenderingContext, mode: number, first: number, n: number, k: number) { calls.draws++; calls.triangles += (n / 3) * k; arraysI.call(this, mode, first, n, k); };
}
const full = buildWorld(q.get('whole') === '1');
// The showroom: bare ground, the same size as the world.
const world: World = room ? { ...full, boxes: [], flats: [], turbines: [] } : full;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const b0 = performance.now();
const w3 = await createWorld3D(canvas, world, { dark, lean: q.get('lean') === '1' });
if (!w3) throw new Error('no WebGL');
const mv = makeMovers(w3, world);
mv.night(dark);
// (How long building the world took, in ms: window.__buildMs.)
(window as unknown as { __buildMs: number }).__buildMs = Math.round(performance.now() - b0);
const t = num('t', 20);

const x = num('x', room ? 300 : 380), y = num('y', room ? 300 : 690), z = num('zoom', 1.6);
const W = innerWidth, H = innerHeight;
const ox = -world.minX, oy = -world.minY;
// (vx, vy: where the picture is centred, when not at x, y: in the showroom, to look at one of the row.)
const s = iso(num('vx', x), num('vy', y), 0);
const view = { tx: W / 2 - (s.x + ox) * z, ty: H / 2 - (s.y + oy) * z, z, w: W, h: H, ox, oy, dpr: devicePixelRatio || 1, seconds: t };

const all = [mv.trailer, mv.tractor, mv.loaders.pickup, mv.loaders.drop, ...mv.freight.pickup, ...mv.freight.drop, ...mv.cars, ...mv.lifts, ...mv.people, ...mv.boats, mv.train, ...mv.rotors, ...mv.clouds];
all.forEach((m) => m.show(false));
mv.rig.show(false);
TRAFFIC.forEach((_, i) => mv.fleet.show(i, false));
const pose = rigPose();
const drive: Driving = { x: 0, y: 0, yaw: 0, shown: 0 };
const walk: Shuttling = { x: 0, y: 0, yaw: 0, face: 0, out: true, speed: 0, walked: 0 };
const tilt = { lift: 0, pitch: 0 };
// Your truck at a moment of the journey, and the camera on it if asked.
// (The scene's time since your truck, and the traffic, were last put somewhere: 0 for a still picture, a drive's
// step otherwise.)
let stepped = 0, lifeStep = 0;
const truckAt = (u: number, follow: boolean) => {
  const m = journeyAt(u);
  poseRig(OUR_LANE, m.tractor, m.trailer, m.coupled, pose);
  mv.rig.show(true);
  // (paid=s: the journey brought to Paid `s` seconds before the picture: world3d/story.ts.)
  if (q.has('paid') || q.has('sent')) { w3.life.update(view.seconds! - num(q.has('paid') ? 'paid' : 'sent', 0)); w3.life.story(0, pose.tractor.x, pose.tractor.y); if (q.has('sent')) w3.life.story(STOP_AT[5] + 1, pose.tractor.x, pose.tractor.y); }
  w3.life.story(u, pose.tractor.x, pose.tractor.y, pose.tractor.yaw);
  mv.rig.drive(OUR_LANE, m.tractor, m.trailer, m.coupled, pose, stepped);
  stepped = 0;
  if (follow) {
    const c = iso((pose.tractor.x + pose.trailer.x) / 2, (pose.tractor.y + pose.trailer.y) / 2, 0);
    view.tx = W / 2 - (c.x + ox) * z; view.ty = H / 2 - (c.y + oy) * z;
  }
};
// The world's life at moment t.
const lifeAt = (t: number) => {
  view.seconds = t;
  TRAFFIC.forEach((v, i) => {
    trafficInto(v, t, drive);
    // (carx/cary: the first car put there instead, facing cardir radians: to see it over the level crossing...)
    if (i === 0 && q.has('carx')) { drive.x = num('carx', 0); drive.y = num('cary', 0); drive.yaw = num('cardir', Math.PI / 2); drive.shown = 1; }
    const ax = TRAFFIC_AXLES[v.model];
    deckPose(drive.x, drive.y, drive.yaw, ax[0], ax[1], tilt);
    mv.fleet.drive(i, drive.x, drive.y, drive.yaw, tilt.lift, tilt.pitch, lifeStep, t); mv.cars[i].fade(1); mv.fleet.show(i, drive.shown > 0);
  });
  FORKLIFTS.forEach((sh, i) => {
    shuttleInto(sh, t, walk); mv.lifts[i].place(walk.x, walk.y, walk.face); mv.lifts[i].part('load', false); mv.lifts[i].show(true);
    const load = forkLoadAt(sh, t); mv.liftLoads[i].place(walk.x, walk.y, walk.face); mv.liftLoads[i].fade(load); mv.liftLoads[i].show(load > 0.001);
  });
  WALKERS.forEach((sh, i) => { shuttleInto(sh, t, walk); mv.people[i].place(walk.x, walk.y, walk.yaw, 0.07 * Math.min(1, walk.speed / 1.4) * (0.5 - 0.5 * Math.cos((walk.walked / 0.75) * Math.PI * 2))); mv.people[i].show(true); });
  FERRIES.forEach((sh, i) => { shuttleInto(sh, t, walk); mv.boats[i].place(walk.x, walk.y, walk.yaw, -0.1, 0.016 * Math.sin(t * 0.9 + i * 2.1), 0.035 * Math.sin(t * 1.3 + i)); mv.boats[i].show(true); });
  // (trainx: the train put at that x instead, wholly seen: to look at it on the rails, at the level crossing...)
  const tr = q.has('trainx') ? { x: num('trainx', 0), fade: 1 } : trainAt(t); mv.train.place(tr.x, RAIL_Y, 0); mv.train.fade(1); mv.train.show(tr.fade > 0);
  world.turbines.forEach((tb, i) => { mv.rotors[i].place(tb.x, tb.y, Math.PI / 4); mv.rotors[i].spin(t); mv.rotors[i].show(true); });
  CLOUDS.forEach((_, i) => { const p = cloudAt(i, t); mv.clouds[i].place(p.x, p.y, 0); mv.clouds[i].fade(0.82); mv.clouds[i].show(q.get('clouds') !== '0'); });
};

// The load jobs `t` seconds into their scripts.
const lifter = { x: 0, y: 0, yaw: 0 }, stackAt = new Float64Array(15);
function jobsAt(jt: number) {
  for (const at of ['pickup', 'drop'] as const) {
    loaderInto(at, jt, lifter, stackAt);
    mv.loaders[at].place(lifter.x, lifter.y, lifter.yaw); mv.loaders[at].part('load', false); mv.loaders[at].show(true);
    mv.freight[at].forEach((k, i) => { k.place(stackAt[i * 5], stackAt[i * 5 + 1], stackAt[i * 5 + 2], stackAt[i * 5 + 3]); k.show(stackAt[i * 5 + 4] > 0); });
  }
}

if (room) {
  // Your rig (coupled; apart=1: its trailer standing behind it), then every other kind in a row along x, all
  // turned by `turn` degrees; `steer`: the rig's front wheels turned by so many degrees; `lamps=1`: its brake
  // lamps and its turn signals lit.
  const yaw = (num('turn', 0) * Math.PI) / 180, c = Math.cos(yaw), s = Math.sin(yaw);
  const back = 8.3 + (q.get('apart') === '1' ? 14 : 0);
  mv.rig.show(true);
  // (doors=0..1: its trailer's rear doors that far open; cargo=1: a load at its tail.)
  mv.rig.doors(num('doors', 0), q.get('cargo') === '1');
  // (rigdx, rigdy: where the rig stands from the view's middle.)
  const rx = x + num('rigdx', -44), ry = y + num('rigdy', 0);
  mv.rig.stand({ x: rx, y: ry, yaw }, { x: rx - back * c, y: ry - back * s, yaw }, (num('steer', 0) * Math.PI) / 180, q.get('lamps') === '1');
  if (q.get('lamps') === '1') for (const half of [mv.tractor, mv.trailer]) for (const part of ['brake', 'left', 'right']) half.part(part, true);
  const row = [mv.loaders.pickup, mv.freight.pickup[0], mv.people[0], mv.boats[0]];
  row.forEach((m, i) => { m.show(true); m.fade(1); m.place(x - 26 + i * 10, y, yaw); });
  const firstOfModel = new Map<number, number>();
  TRAFFIC.forEach((v, i) => { if (!firstOfModel.has(v.model)) firstOfModel.set(v.model, i); });
  [...firstOfModel.entries()].sort((a, b) => a[0] - b[0]).forEach(([, i], k) => {
    mv.fleet.show(i, true); mv.cars[i].fade(1);
    mv.fleet.drive(i, x + 16 + k * 13, y, yaw, 0, 0, 0, 0);
    if (q.get('lamps') === '1') for (const part of ['brake', 'left', 'right']) mv.cars[i].part(part, true);
  });
  mv.loaders.pickup.part('load', true);
  mv.train.show(true); mv.train.fade(1); mv.train.place(x + 60, y + 24, 0);
  mv.rotors[0]?.show(true);
} else {
  // The world at moment t, and your truck where the journey has it.
  lifeAt(t);
  (['pickup', 'drop'] as const).forEach((at) => mv.freight[at].forEach((k, i) => { k.place(FREIGHT[at][i].x, FREIGHT[at][i].y, 0); k.show(true); }));
  if (q.has('jobt')) jobsAt(num('jobt', 0));
  truckAt(num('truck', q.has('sent') ? STOP_AT[5] : 0), q.get('follow') === '1');
}

w3.nature(num('nature', 1));
w3.focus(num('focus', 0.5));
// (Your truck's exhaust, for drives: made before the trail below, as making it clears every puff.)
const exhaust = new Exhaust(w3.smoke);
if (q.get('smoke') === '1') {
  // A trail of puffs rising and spreading from a point in the middle of the picture, thinning as they go.
  for (let i = 0; i < w3.smoke.count; i++) {
    const k = i / (w3.smoke.count - 1);
    w3.smoke.set(i, x + 2 + k * 9, y - 1 - k * 3, 2.5 + k * 7, 1.2 + k * 3.5, 0.75 * (1 - k) ** 1.4);
  }
}
(window as unknown as { __quality: string }).__quality = w3.quality;
// shift: px added to the camera's x (and half of it to y; or shifty, to y); grid=1 draws as the page does: the
// camera on whole pixels of the drawing's own (World3D.ratio), the canvas one pixel larger all round, shown at
// exactly its pixels' size, never slid (JourneyWorld.tsx).
const shift = num('shift', 0), shiftY = num('shifty', shift / 2), onGrid = q.get('grid') === '1';
const gridView = { ...view };
if (onGrid) Object.assign(canvas.style, { position: 'absolute', left: '-1px', top: '-1px', width: `${W + 2}px`, height: `${H + 2}px`, willChange: 'transform' });
let moved = false;
const draw = () => {
  calls.draws = 0; calls.triangles = 0;
  drawOnce();
  (window as unknown as { __calls: unknown }).__calls = { draws: calls.draws, triangles: Math.round(calls.triangles) };
};
const drawOnce = () => {
  const sx = view.tx + shift, sy = view.ty + shiftY;
  if (!onGrid) { w3.render({ ...view, tx: sx, ty: sy, moving: moved }); return; }
  Object.assign(gridView, view, { w: W + 2, h: H + 2, moving: moved });
  const g = w3.ratio(gridView), gx = Math.round(sx * g) / g, gy = Math.round(sy * g) / g;
  gridView.tx = gx + 1; gridView.ty = gy + 1;
  const kx = canvasPixels(W + 2, g) / g / (W + 2), ky = canvasPixels(H + 2, g) / g / (H + 2);
  canvas.style.transformOrigin = '0 0';
  canvas.style.transform = kx !== 1 || ky !== 1 ? `scale(${kx}, ${ky})` : '';
  w3.render(gridView);
  (window as unknown as { __ratio: number }).__ratio = g;
};
draw();
const finish = () => requestAnimationFrame(() => { draw(); requestAnimationFrame(() => { (window as unknown as { __done: boolean }).__done = true; }); });
let panning = num('pan', 0);
const tx0 = view.tx, panT0 = performance.now();
const glide = () => {
  if (panning-- <= 0) { console.log("pan ms/frame", Math.round((performance.now() - panT0) / num("pan", 1))); view.tx = tx0; draw(); draw(); (window as unknown as { __quality: string }).__quality = w3.quality; finish(); return; }
  view.tx = tx0 + Math.sin(panning * 0.05) * 40;
  moved = true;
  draw();
  moved = false;
  requestAnimationFrame(glide);
};
if (q.get('check') === '1') {
  void w3.ready.then(() => {
    const before = linked;
    w3.theme(!dark); draw();
    mv.cars.forEach((c) => c.fade(0.5)); mv.tractor.fade(0.4); w3.nature(0.5); draw();
    w3.theme(dark); draw();
    mv.cars.forEach((c) => c.fade(1)); mv.tractor.fade(1); w3.nature(1); draw();
    (window as unknown as { __linked: number }).__linked = linked - before;
    document.title = `linked ${linked - before}`;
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
  // (What lies flat, by kind: how many pieces, and how many corners they have between them.)
  const flats: Record<string, [number, number]> = {};
  for (const f of full.flats) { const e = (flats[f.kind] ??= [0, 0]); e[0]++; e[1] += f.points.length; }
  // (The tiles the standing world is cut into: world3d/scene.ts, 128 units a side.)
  const tiles = new Set<string>();
  for (const b of full.boxes) tiles.add(b.tag ? `${Math.floor(b.tag.x / 128)}|${Math.floor(b.tag.y / 128)}` : `${Math.floor((b.x + b.w / 2) / 128)}|${Math.floor((b.y + b.d / 2) / 128)}`);
  (window as unknown as { __count: unknown }).__count = { total, tiles: tiles.size, boxes: full.boxes.length, byKind, movers, flats };
}
// Frames in a row, for a script (see the top).
const at = (u: number, tt: number, follow = false) => { lifeAt(tt); truckAt(u, follow); draw(); };
// One frame of a drive: your truck at moment u, `dt` seconds after the last, its exhaust with it.
let clock = t;
const driveTo = (u: number, dt: number, follow = true) => {
  clock += dt;
  lifeStep = dt;
  lifeAt(clock);
  stepped = dt;
  truckAt(u, follow);
  exhaust.step(pose.tractor, dt, dark, true, pose.trailer);
  draw();
};
// run=n: before the picture, n frames of a drive from `truck` on (du: how far your truck goes each frame, in the
// journey's units; 0: it stands), a twentieth of a second each: lamps come on, bodies settle on their springs.
for (let i = 0, n = num('run', 0); i < n; i++) driveTo(num('truck', 0) + (i + 1 - n) * num('du', 0), 0.05, q.get('follow') === '1');
(window as unknown as { __lab: unknown }).__lab = { w3, mv, world, view, draw, at, drive: driveTo, pose, exhaust, jobs: (jt: number) => { jobsAt(jt); draw(); } };
