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
// it runs on, none at speed, and a faint breath now and then while it stands with its engine running. It is made
// of many faint puffs that overlap: each starts at a stack's top already a little wide and thin, carried on with
// the truck at first, then left behind as the drag lets it go; it rises well clear, spreads and thins to nothing.
// Both stacks let a puff out together, as often as it takes for the next to overlap the last where they drift
// apart most (not as they are born, where they are still close: they would part into a row of beads within a few
// frames), however long the frame was: two continuous wisps, never dots. They live in the scene's own time, so
// they rest when it rests. By night the plume is a pale wisp a little lighter than the dark ground, never lit.
const STACKS: [number, number][] = [[0.85, 2.2], [0.85, -2.2]];
const STACK_TOP = 9.1;
const LIFE = 1.5;
const NEARER = 4;
// (Its size at birth, and at the end of its life; how much of the truck's speed it is carried on with, and how
// quickly the air takes that away; how fast it rises, at first and after.)
const BORN = 1.9, GROWN = 5.0, CARRY = 0.45, DRAG = 2.6, RISE0 = 5.2, RISE = 1.9;
// (Neighbours drift apart fastest about MID seconds into their lives, at (1 - CARRY e^(-DRAG MID)) of the truck's
// speed: let out each time that apart is OVERLAP of a puff's size then; never more seldom than WAIT_MAX, and at
// most CATCH_UP in a frame, a long frame's share.)
const MID = 0.35, OVERLAP = 0.3, WAIT_MAX = 0.12, CATCH_UP = 5;
const SIZE_AT_MID = BORN + (GROWN - BORN) * Math.sqrt(MID / LIFE);
// (Two puffs let out a moment apart are that moment times this far apart at MID, for a truck going `v` and
// gathering speed by `a`: the later is let out further on, and carried on faster.)
const apartAtMid = (v: number, a: number) => v * (1 - CARRY * Math.exp(-DRAG * MID)) + (CARRY * Math.max(0, a) * (1 - Math.exp(-DRAG * MID))) / DRAG;
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; strength: number }
export class Exhaust {
  private puffs: Puff[];
  private next = 0;
  private idle = 0;
  private speed = 0;
  private acc = 0;
  private wait = 0;
  private wasX = NaN; private wasY = NaN;
  private smoke: Smoke;
  constructor(smoke: Smoke) {
    this.smoke = smoke;
    this.puffs = Array.from({ length: smoke.count }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, strength: 0 }));
    for (let i = 0; i < smoke.count; i++) smoke.set(i, 0, 0, 0, 0, 0);
  }
  // A frame: the tractor where it is now (`at`), `dt` seconds of the scene's time on, by night or by day.
  // `running`: its engine is on. Returns whether any puff is showing.
  step(at: Place, dt: number, dark: boolean, running: boolean): boolean {
    // (How thick a puff is at its thickest: faint, for many overlap.)
    this.thick = dark ? 0.2 : 0.2;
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
    this.wait -= dt;
    if (running && this.speed > 2) {
      // While it drives: thicker the harder it pulls away, thinner as it runs on, none at speed.
      const load = Math.min(1, Math.max(0, this.acc / 250));
      const slow = Math.min(1, Math.max(0, (150 - this.speed) / 100));
      const strength = (0.55 + 0.45 * load) * slow;
      if (strength > 0.08) {
        // (By how fast it goes this frame, not the evened-out speed, which lags as it pulls away.)
        // (Never more than CATCH_UP in a frame: spread evenly over it, not bunched at its start.)
        const every = Math.max(dt / CATCH_UP, Math.min(WAIT_MAX, (OVERLAP * SIZE_AT_MID) / apartAtMid(Math.max(this.speed, v), this.acc)));
        for (let n = 0; n < CATCH_UP && this.wait <= 0; n++) {
          any = this.emit(at, strength, Math.min(dt, -this.wait)) || any;
          this.wait += every;
        }
        if (this.wait <= 0) this.wait = 0;
      }
    } else if (running) {
      // Standing with its engine on: a faint breath now and then, a few puffs together so it is soft.
      this.idle -= dt;
      if (this.idle <= 0) { this.idle = 1.6; this.breath = 3; }
      if (this.breath > 0 && this.wait <= 0) { this.breath--; this.wait = 0.07; any = this.emit(at, 0.45, 0) || any; }
    }
    return any;
  }
  private breath = 0;
  private thick = 0.34;
  // (The truck's speed over the last frame, x and y.)
  private ux = 0; private uy = 0;
  private ax = 0; private ay = 0;
  // Puff i drawn as it is now.
  private show(i: number) {
    const p = this.puffs[i], k = p.age / p.life;
    const alpha = this.thick * p.strength * Math.min(1, k / 0.06) * (1 - k) * (1 - k);
    // (Drawn a little nearer the viewer along the line of sight, which leaves it where it is on the screen: so
    // the truck's own trailer and cab, just behind it, never cut into it, while a building in front still hides it.)
    this.smoke.set(i, p.x + NEARER, p.y + NEARER, p.z + NEARER, BORN + (GROWN - BORN) * Math.sqrt(k), alpha);
  }
  // A puff from each stack, let out `late` seconds ago (within the last frame): where the stack was then, carried
  // on with the truck since (and the breeze, and its rise).
  private emit(at: Place, strength: number, late: number): boolean {
    const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    let any = false;
    for (const [lx, ly] of STACKS) {
      // (A free slot: a puff is never cut short.)
      let free = -1;
      for (let k = 0; k < this.puffs.length && free < 0; k++) { const i = (this.next + k) % this.puffs.length; if (this.puffs[i].age >= this.puffs[i].life) free = i; }
      if (free < 0) return any;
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
      p.age = late; p.life = LIFE * (0.85 + 0.3 * strength); p.strength = strength;
      this.show(free);
      any = true;
    }
    return any;
  }
  clear() {
    for (let i = 0; i < this.puffs.length; i++) { this.puffs[i].age = 9; this.smoke.set(i, 0, 0, 0, 0, 0); }
    this.speed = 0; this.acc = 0; this.ux = 0; this.uy = 0; this.ax = 0; this.ay = 0; this.breath = 0;
  }
}
