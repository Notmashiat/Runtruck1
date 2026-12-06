// Your truck as it moves (JourneyWorld.tsx places it, and its smoke, each frame): how a tractor and its
// trailer take a bend, and the exhaust from its stacks. Plain arithmetic, loaded with the page (the 3D world
// itself is fetched later: scene.ts, movers.ts).
import { alongInto, type Path, type Place } from './path';
import type { Smoke } from './smoke';

// — your truck, as a real rig turns —
//
// The tractor's two axles both keep to its path (so it faces along the chord between them, and its front
// swings out a little round a bend). The trailer hangs from the tractor's fifth wheel by its kingpin, and its
// axles follow the path behind: it faces from them to the kingpin, so round a bend it cuts inside, the way a
// trailer does, and never swings out over the kerb. (The places along the models, from models/vehicles.ts: the
// tractor about its turning point, the trailer about its own middle.) The kingpin rides at the back of the fifth
// wheel, SLACK behind where the models' HITCH puts it, so that the trailer's nose and its reefer unit clear the
// back of the cab however far the two turn to each other; a parked trailer stands as far back.
const DRIVE = -0.35, STEER = 7.15, FIFTH = -2.0, KINGPIN = 6.3, BOGIE = -6.15;
const SLACK = 1.3;
const BASE = KINGPIN - BOGIE;
export interface RigPose { tractor: Place; trailer: Place }
const ra: Place = { x: 0, y: 0, yaw: 0 }, rb: Place = { x: 0, y: 0, yaw: 0 };
// The rig with its tractor at `tractor` along `route`; coupled, or with its trailer parked at `trailer`. Into
// `out` (no allocation).
export function poseRig(route: Path, tractor: number, trailer: number, coupled: boolean, out: RigPose): RigPose {
  alongInto(route, tractor + DRIVE, ra);
  alongInto(route, tractor + STEER, rb);
  const t = out.tractor;
  t.yaw = Math.atan2(rb.y - ra.y, rb.x - ra.x);
  let cx = Math.cos(t.yaw), cy = Math.sin(t.yaw);
  t.x = ra.x - cx * DRIVE;
  t.y = ra.y - cy * DRIVE;
  const tr = out.trailer;
  if (!coupled) {
    alongInto(route, trailer - SLACK + BOGIE, ra);
    alongInto(route, trailer - SLACK + KINGPIN, rb);
    tr.yaw = Math.atan2(rb.y - ra.y, rb.x - ra.x);
    cx = Math.cos(tr.yaw); cy = Math.sin(tr.yaw);
    tr.x = rb.x - cx * KINGPIN;
    tr.y = rb.y - cy * KINGPIN;
    return out;
  }
  // The kingpin, on the fifth wheel; the trailer's axles on the path, as far behind it as they are.
  const kx = t.x + cx * FIFTH, ky = t.y + cy * FIFTH;
  let s = tractor + FIFTH - BASE;
  for (let k = 0; k < 4; k++) {
    alongInto(route, s, ra);
    s += Math.hypot(kx - ra.x, ky - ra.y) - BASE;
  }
  alongInto(route, s, ra);
  tr.yaw = Math.atan2(ky - ra.y, kx - ra.x);
  tr.x = kx - Math.cos(tr.yaw) * KINGPIN;
  tr.y = ky - Math.sin(tr.yaw) * KINGPIN;
  return out;
}
export const rigPose = (): RigPose => ({ tractor: { x: 0, y: 0, yaw: 0 }, trailer: { x: 0, y: 0, yaw: 0 } });

// — exhaust —
//
// A soft plume from the tractor's two stacks (World3D.smoke draws it): while it pulls away and climbs, thinner as
// it runs on, none at speed, and a faint wisp while it stands with its engine running. It is made of many faint
// puffs that overlap: each starts at a stack's top already a little wide and thin, carried on with the truck at
// first, then left behind as the drag lets it go; it rises well clear, spreads and thins to nothing. Both stacks
// let a puff out together each time the truck has gone SPACING further, so the trail is even along the road
// whatever the speed or the frame rate (two continuous wisps, never dots); and, slower than a crawl, each so much
// fainter as it is closer to the last, so that puffs let out in one place never pile up into a ball. Standing
// still, the truck lets out no puff of its driving at all, at once: only the idle wisp, a faint puff now and then
// that drifts off on its own. Over the trailer's roof a puff fades the lower it is, so the plume never lies on the
// box like paint. They live in the scene's own time, so they rest when it rests. By night the plume is a pale
// wisp a little lighter than the dark ground, never lit.
const STACKS: [number, number][] = [[0.85, 2.2], [0.85, -2.2]];
const STACK_TOP = 9.1;
const LIFE = 1.5;
const NEARER = 4;
// (Its size at birth, and at the end of its life; how much of the truck's speed it is carried on with, and how
// quickly the air takes that away; how fast it rises, at first and after.)
const BORN = 1.4, GROWN = 5.0, CARRY = 0.5, DRAG = 2.6, RISE0 = 7.5, RISE = 1.9;
// (How far the truck goes between puffs, units: neighbours then overlap by more than half where they drift apart
// most; at most this long apart in time, faint, when it creeps; never more than CATCH_UP in a frame.)
const SPACING = 0.9, WAIT_MAX = 0.12, CATCH_UP = 8;
// (Slower than this, units a second, it is standing: the idle wisp, a puff from each stack every IDLE seconds or
// so, this strong.)
const STILL = 1.5, IDLE = 0.26, IDLE_STRENGTH = 0.32;
// (The trailer's roof, and its box along it and across it from its place: models/vehicles.ts.)
const ROOF = 8.7, BOX_BACK = -9.65, BOX_FRONT = 8.1, BOX_HALF = 2.9;
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; strength: number }
const fade = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export class Exhaust {
  private puffs: Puff[];
  private next = 0;
  private idle = 0;
  private speed = 0;
  private acc = 0;
  private trail = 0;
  private since = 0;
  private seed = 1;
  private wasX = NaN; private wasY = NaN;
  private smoke: Smoke;
  // (The trailer as it is this frame, for the puffs over its roof.)
  private box: Place = { x: 0, y: 0, yaw: 0 };
  private hasBox = false;
  constructor(smoke: Smoke) {
    this.smoke = smoke;
    this.puffs = Array.from({ length: smoke.count }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, strength: 0 }));
    for (let i = 0; i < smoke.count; i++) smoke.set(i, 0, 0, 0, 0, 0);
  }
  // A frame: the tractor where it is now (`at`), `dt` seconds of the scene's time on, by night or by day.
  // `running`: its engine is on. `trailer`: where its trailer is, if it has one behind it. Returns whether any
  // puff is showing.
  step(at: Place, dt: number, dark: boolean, running: boolean, trailer?: Place): boolean {
    // (How thick a puff is at its thickest: faint, for many overlap.)
    this.thick = dark ? 0.5 : 0.55;
    this.hasBox = !!trailer;
    if (trailer) { this.box.x = trailer.x; this.box.y = trailer.y; this.box.yaw = trailer.yaw; }
    if (Number.isNaN(this.wasX)) { this.wasX = at.x; this.wasY = at.y; }
    const mx = at.x - this.wasX, my = at.y - this.wasY;
    this.wasX = at.x; this.wasY = at.y;
    const moved = Math.hypot(mx, my);
    if (moved > 40) { this.clear(); return false; }   // (a cut, not a drive)
    // Those already out, on by this frame.
    let any = false;
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      if (p.age >= p.life) continue;
      p.age += dt;
      if (p.age >= p.life) { this.smoke.set(i, 0, 0, 0, 0, 0); continue; }
      const drag = Math.exp(-DRAG * dt);
      p.vx *= drag; p.vy *= drag; p.vz = RISE + (p.vz - RISE) * drag;
      // (A light breeze, the way the shadows fall.)
      p.x += (p.vx + 0.9) * dt; p.y += (p.vy - 0.5) * dt; p.z += p.vz * dt;
      this.show(i);
      any = true;
    }
    if (!(dt > 0)) return any;
    // Then those let out during it: each where its stack was as it was let out, carried on since.
    const v = moved / dt;
    this.ax = (mx / dt - this.ux) / dt; this.ay = (my / dt - this.uy) / dt;
    if (!(Math.abs(this.ax) < 5000 && Math.abs(this.ay) < 5000)) { this.ax = 0; this.ay = 0; }
    this.ux = mx / dt; this.uy = my / dt;
    this.acc += ((v - this.speed) / dt - this.acc) * Math.min(1, dt * 5);
    this.speed += (v - this.speed) * Math.min(1, dt * 6);
    if (running && v > STILL) {
      // While it drives: thicker the harder it pulls away, thinner as it runs on, fading out toward 150 units a
      // second. (The speed this frame decides whether it puffs at all; the evened-out one how thickly.)
      const load = Math.min(1, Math.max(0, this.acc / 250));
      const slow = fade(150, 60, this.speed);
      const strength = (0.55 + 0.45 * load) * slow;
      this.trail += moved;
      this.since += dt;
      this.idle = 0;
      for (let n = 0; n < CATCH_UP && (this.trail >= SPACING || this.since >= WAIT_MAX); n++) {
        // (Let out where the truck had gone SPACING beyond the last, so many seconds ago within this frame; on a
        // crawl, now, as faint as it is close to the last.)
        const full = this.trail >= SPACING;
        const late = full ? Math.min(dt, (this.trail - SPACING) / v) : 0;
        const cover = full ? 1 : this.trail / SPACING;
        if (strength * cover > 0.02) any = this.emit(at, strength * cover, late, 0) || any;
        this.trail = full ? this.trail - SPACING : 0;
        this.since = 0;
      }
      if (this.trail > SPACING) this.trail = 0;
    } else if (running) {
      // Standing with its engine on: a faint wisp, a puff now and then, each drifting off a little its own way.
      this.trail = 0;
      this.since = 0;
      this.idle -= dt;
      if (this.idle <= 0) { this.idle = IDLE * (0.8 + 0.4 * this.random()); any = this.emit(at, IDLE_STRENGTH, 0, 1) || any; }
    }
    return any;
  }
  // (A number from 0 to 1, the same sequence every time: no allocation.)
  private random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private thick = 0.34;
  // (The truck's speed over the last frame, x and y.)
  private ux = 0; private uy = 0;
  private ax = 0; private ay = 0;
  // Puff i drawn as it is now.
  private show(i: number) {
    const p = this.puffs[i], k = p.age / p.life;
    const size = BORN + (GROWN - BORN) * Math.sqrt(k);
    let alpha = this.thick * p.strength * Math.min(1, k / 0.06) * (1 - k) * (1 - k);
    if (this.hasBox) {
      // Over the trailer's box (behind its front, where the stacks are), the lower its bottom edge is above the
      // roof the fainter it is: seen from above, its lower half would lie on the roof and the side like paint.
      const b = this.box, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const dx = p.x - b.x, dy = p.y - b.y, along = dx * c + dy * s, across = Math.abs(-dx * s + dy * c);
      const over = fade(BOX_FRONT, BOX_FRONT - 1.6, along) * fade(BOX_BACK - 1.5, BOX_BACK, along) * fade(BOX_HALF + size * 0.6, BOX_HALF, across);
      if (over > 0) alpha *= 1 - over * (1 - fade(0, 1.2, p.z - size * 0.55 - ROOF));
    }
    // (Drawn a little nearer the viewer along the line of sight, which leaves it where it is on the screen: so
    // the truck's own trailer and cab, just behind it, never cut into it, while a building in front still hides it.)
    this.smoke.set(i, p.x + NEARER, p.y + NEARER, p.z + NEARER, size, alpha);
  }
  // A puff from each stack, let out `late` seconds ago (within the last frame): where the stack was then, carried
  // on with the truck since (and the breeze, and its rise).
  private emit(at: Place, strength: number, late: number, drift: number): boolean {
    const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    let any = false;
    for (const [lx, ly] of STACKS) {
      // (A free slot; with none, the oldest puff's, which is all but gone: the plume is never cut off.)
      let free = -1, oldest = 0, most = -1;
      for (let k = 0; k < this.puffs.length && free < 0; k++) {
        const i = (this.next + k) % this.puffs.length, q = this.puffs[i];
        if (q.age >= q.life) free = i;
        else if (q.age / q.life > most) { most = q.age / q.life; oldest = i; }
      }
      if (free < 0) free = oldest;
      this.next = (free + 1) % this.puffs.length;
      const p = this.puffs[free];
      // (Carried along with the truck at first, and blown up out of the stack, the drag already taking that away
      // over the moment since: exactly as one let out at the start of a frame and moved on through it, so that
      // puffs let out in the same frame and in the next drift apart alike, never in clumps a frame apart.)
      const kept = Math.exp(-DRAG * late), carried = CARRY * (1 - kept) / DRAG, rose = RISE * late + (RISE0 - RISE) * (1 - kept) / DRAG;
      // (The truck as it was then, a little slower if it is gathering speed.)
      const bx = this.ux - this.ax * late, by = this.uy - this.ay * late;
      p.x = at.x + c * lx - s * ly - (this.ux + bx) * 0.5 * late + bx * carried + 0.9 * late;
      p.y = at.y + s * lx + c * ly - (this.uy + by) * 0.5 * late + by * carried - 0.5 * late;
      p.z = STACK_TOP + rose;
      p.vx = bx * CARRY * kept; p.vy = by * CARRY * kept; p.vz = RISE + (RISE0 - RISE) * kept;
      // (The idle wisp's puffs each drift off a little their own way, so they spread rather than stack.)
      if (drift) { p.vx += (this.random() - 0.5) * 2.4 * drift; p.vy += (this.random() - 0.5) * 2.4 * drift; p.vz += this.random() * 1.5 * drift; }
      p.age = late; p.life = LIFE * (0.85 + 0.3 * strength); p.strength = strength;
      this.show(free);
      any = true;
    }
    return any;
  }
  clear() {
    for (let i = 0; i < this.puffs.length; i++) { this.puffs[i].age = 9; this.smoke.set(i, 0, 0, 0, 0, 0); }
    this.speed = 0; this.acc = 0; this.ux = 0; this.uy = 0; this.ax = 0; this.ay = 0; this.trail = 0; this.since = 0;
  }
}
