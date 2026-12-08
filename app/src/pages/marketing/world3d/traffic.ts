// The traffic as the page shows it: each vehicle where its timetable has it (miniature.ts: trafficInto), unless
// something is in its way. Your rig swings wide and its trailer cuts the corner as it turns, and it goes as the
// reader scrolls, so it can be in a junction at any moment: a vehicle about to run into it, or into another
// vehicle held up ahead of it, slows to a stop and waits, then goes on, a little quicker than before until it is
// back on its timetable. (So nothing ever drives through anything, and nothing jumps.) No allocation per frame.
import { CROSSING_XS, RAIL_Y, SIGNAL_JUNCTIONS, TRAFFIC, TRAFFIC_MODELS, TRAIN_LENGTH, TRAIN_SPEED, trafficInto, trainXAt, type Driving } from '../miniature';
import type { RigPose } from './rig';

// How far ahead a vehicle looks (seconds of its own way), how much room it keeps (units), how quickly it slows
// and picks up again, and how much quicker it goes while catching up.
const LOOK = 0.55, ROOM = 0.7, EASE = 5, CATCH = 1.3, FAR = 1.4;
// (And when your rig is about to sweep over where it is, a vehicle gets out of the way, quicker still.)
const FLEE = 1.7;
// A box about a point: centre (x, y), its way (c, s: cosine and sine of its yaw), half its length and width.
type Obb = Float64Array;   // [x, y, c, s, hl, hw]
const obb = () => new Float64Array(6);
function setObb(o: Obb, x: number, y: number, yaw: number, x0: number, x1: number, hw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), mid = (x0 + x1) / 2;
  o[0] = x + c * mid; o[1] = y + s * mid; o[2] = c; o[3] = s; o[4] = (x1 - x0) / 2; o[5] = hw;
}
// (Two boxes overlap unless one of their four sides' ways parts them.)
function meets(a: Obb, b: Obb): boolean {
  const tx = b[0] - a[0], ty = b[1] - a[1];
  if (Math.hypot(tx, ty) > Math.hypot(a[4], a[5]) + Math.hypot(b[4], b[5])) return false;
  for (let k = 0; k < 4; k++) {
    const src = k < 2 ? a : b;
    const ax = k % 2 === 0 ? src[2] : -src[3], ay = k % 2 === 0 ? src[3] : src[2];
    const ra = a[4] * Math.abs(a[2] * ax + a[3] * ay) + a[5] * Math.abs(-a[3] * ax + a[2] * ay);
    const rb = b[4] * Math.abs(b[2] * ax + b[3] * ay) + b[5] * Math.abs(-b[3] * ax + b[2] * ay);
    if (Math.abs(tx * ax + ty * ay) > ra + rb) return false;
  }
  return true;
}
// Each model's size, from the world's own boxes for it (half its length behind and ahead, half its width).
const SIZES = TRAFFIC_MODELS.map((boxes) => {
  let x0 = Infinity, x1 = -Infinity, w = 0;
  for (const b of boxes) { x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.w); w = Math.max(w, Math.abs(b.y), Math.abs(b.y + b.d)); }
  return { x0: x0 - 0.2, x1: x1 + 0.2, hw: w + 0.3 };
});
// Your rig as boxes: the tractor's and the trailer's (in their own frames, as models/vehicles.ts draws them).
const TRACTOR_BOX = { x0: -2.8, x1: 9.45, hw: 3.0 }, TRAILER_BOX = { x0: -9.7, x1: 8.1, hw: 2.95 };
// (Standing, only its body counts, mirrors in: the width above keeps room from a rig that is moving, and
// across a junction a rig at rest would hold the next lane with it for as long as the page rests.)
const BODY_HW = 2.65;
// The train, and the line ahead of it for as long as a vehicle takes to get over a level crossing (WARN seconds):
// a vehicle about to go onto a crossing with the train that near waits for it to pass; one already on it (on the
// line's width, TRACK either side of it) gets over it, quickly.
const WARN = 2.4, TRACK = 3.0;
// The traffic lights (scene.ts, signals): for each signalled junction and each way through it (0: along x, 1: along
// y), whether that way may not go on (red, or amber). A vehicle about to drive into a junction the way it is going
// waits short of it while its way may not go; one already on the junction drives on off it. (Written by the
// scene each frame; all green until it is.) BOX: half the junction's size.
export const SIGNAL_STOP = new Uint8Array(SIGNAL_JUNCTIONS.length * 2);
const BOX = 7.5;

export class Traffic {
  readonly at: Driving[] = TRAFFIC.map(() => ({ x: 0, y: 0, yaw: 0, shown: 0 }));
  private lag = new Float64Array(TRAFFIC.length);
  private rate = new Float64Array(TRAFFIC.length).fill(1);
  private now = TRAFFIC.map(obb);
  private ahead = TRAFFIC.map(obb);
  private close = TRAFFIC.map(obb);
  // (Where it would be FAR seconds on at its pace: a vehicle that stands, about to set off, looks that far ahead
  // for your rig, which may still be sweeping the way it is about to take, as a trailer cuts a corner.)
  private far = TRAFFIC.map(obb);
  private blocked = new Int16Array(TRAFFIC.length);
  private fleeing = new Uint8Array(TRAFFIC.length);
  private rig: Obb[] = [];
  // (And the rig as it is, no room kept round it: what a vehicle really touches.)
  private rigBody: Obb[] = [];
  // (What else stands in the road a while: the forklifts loading your trailer, by its side.)
  private other = [obb(), obb()];
  private otherOn = [false, false];
  private look: Driving = { x: 0, y: 0, yaw: 0, shown: 0 };
  private train = obb();
  private tracks = CROSSING_XS.map((x) => { const o = obb(); setObb(o, x, RAIL_Y, 0, -7, 7, TRACK); return o; });
  private junctions = SIGNAL_JUNCTIONS.map((j) => { const o = obb(); setObb(o, j.x, j.y, 0, -BOX, BOX, BOX); return o; });

  // Something else in the way for now (slot k), as a box about (x, y) facing yaw: x0 to x1 along it, hw either side.
  obstacle(k: number, on: boolean, x: number, y: number, yaw: number, x0: number, x1: number, hw: number) {
    this.otherOn[k] = on;
    if (on) setObb(this.other[k], x, y, yaw, x0, x1, hw);
  }

  // A frame: the world's clock `seconds`, `dt` seconds after the last; your rig where it is and where it is
  // about to be either way (the reader can scroll it on or back), or none. `parked`: your rig stands and cannot
  // move until the reader scrolls (only rigs[0] counts then): it is in the way only of what would really touch it,
  // so nothing waits beside it for ever, with room it keeps only from a rig that may set off.
  step(seconds: number, dt: number, rigs: RigPose[], parked = false) {
    const n = TRAFFIC.length;
    const used = parked ? Math.min(1, rigs.length) : rigs.length;
    const room = parked ? 0.3 : ROOM + 0.3, wide = parked ? 0.1 : 0.3;
    while (this.rig.length < rigs.length * 2) { this.rig.push(obb()); this.rigBody.push(obb()); }
    const tractorHw = parked ? BODY_HW : TRACTOR_BOX.hw, trailerHw = parked ? BODY_HW : TRAILER_BOX.hw;
    for (let k = 0; k < used; k++) {
      const rig = rigs[k];
      setObb(this.rig[k * 2], rig.tractor.x, rig.tractor.y, rig.tractor.yaw, TRACTOR_BOX.x0 - room, TRACTOR_BOX.x1 + room, tractorHw + wide);
      setObb(this.rig[k * 2 + 1], rig.trailer.x, rig.trailer.y, rig.trailer.yaw, TRAILER_BOX.x0 - room, TRAILER_BOX.x1 + room, trailerHw + wide);
      setObb(this.rigBody[k * 2], rig.tractor.x, rig.tractor.y, rig.tractor.yaw, TRACTOR_BOX.x0, TRACTOR_BOX.x1, tractorHw);
      setObb(this.rigBody[k * 2 + 1], rig.trailer.x, rig.trailer.y, rig.trailer.yaw, TRAILER_BOX.x0, TRAILER_BOX.x1, trailerHw);
    }
    const rigBoxes = used * 2;
    const front = trainXAt(seconds);
    setObb(this.train, front, RAIL_Y, 0, -TRAIN_LENGTH - 2, TRAIN_SPEED * WARN, TRACK);
    for (let i = 0; i < n; i++) {
      const v = TRAFFIC[i], size = SIZES[v.model];
      trafficInto(v, seconds - this.lag[i], this.at[i]);
      const p = this.at[i];
      setObb(this.now[i], p.x, p.y, p.yaw, size.x0, size.x1, size.hw);
      // (Where it will be a moment on, and the room it keeps: the way it is about to take.)
      trafficInto(v, seconds - this.lag[i] + LOOK * this.rate[i] + 0.2, this.look);
      const l = this.look;
      setObb(this.ahead[i], l.x, l.y, l.yaw, size.x0 - ROOM, size.x1 + ROOM, size.hw + 0.15);
      // (And without the room it keeps: where it would be, against a rig standing still.)
      setObb(this.close[i], l.x, l.y, l.yaw, size.x0, size.x1, parked ? size.hw - 0.15 : size.hw);
      if (!parked) {
        trafficInto(v, seconds - this.lag[i] + FAR, this.look);
        setObb(this.far[i], this.look.x, this.look.y, this.look.yaw, size.x0, size.x1, size.hw + 0.15);
      }
    }
    const against = parked ? this.close : this.ahead;
    for (let i = 0; i < n; i++) {
      this.blocked[i] = -1;
      if (!this.at[i].shown) continue;
      // (Your rig, scrolled, never waits: a vehicle already where it is or is about to sweep gets out of its way;
      // only one not yet in its path waits for it. Held up by anything else, it waits all the same.)
      let held = false, byRig = false, under = false;
      // (Already under it: touching the rig itself, not just the room it keeps; one only in that room, as one
      // waiting at a corner the rig turns past, waits there.)
      for (let k = 0; k < rigBoxes && !under; k++) under = meets(this.now[i], this.rigBody[k]);
      // (Standing, it sweeps nothing: then one already beside it waits, as it would for anything else.)
      for (let k = 0; k < rigBoxes && !byRig && (!under || parked); k++) byRig = meets(against[i], this.rig[k]);
      for (let k = 0; k < rigBoxes && !byRig && !under && !parked && this.rate[i] < 0.5; k++) byRig = meets(this.far[i], this.rig[k]);
      for (let k = 0; k < this.other.length && !held; k++) held = this.otherOn[k] && meets(this.close[i], this.other[k]);
      // (The train: wait for it short of the line; on the line already, get over it.)
      let onLine = false, near = false;
      for (const t of this.tracks) if (meets(this.now[i], t)) { onLine = true; near ||= meets(this.train, t); }
      if (onLine) under ||= near;
      else held ||= meets(this.ahead[i], this.train);
      // (A red light ahead, the way it is going: it waits short of the junction.)
      if (!held && !under) {
        const p = this.at[i], way = Math.abs(Math.cos(p.yaw)) >= Math.abs(Math.sin(p.yaw)) ? 0 : 1;
        for (let j = 0; j < this.junctions.length && !held; j++) {
          const jt = SIGNAL_JUNCTIONS[j];
          if (!SIGNAL_STOP[j * 2 + way] || Math.abs(p.x - jt.x) > 40 || Math.abs(p.y - jt.y) > 40) continue;
          if (Math.abs(p.x - jt.x) < BOX && Math.abs(p.y - jt.y) < BOX) continue;
          held = !meets(this.now[i], this.junctions[j]) && meets(this.close[i], this.junctions[j]);
        }
      }
      this.fleeing[i] = under && !held && !byRig ? 1 : 0;
      held ||= byRig;
      if (held) { this.blocked[i] = n; continue; }
      const p = this.at[i], c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      for (let j = 0; j < n; j++) {
        if (j === i || !this.at[j].shown) continue;
        // (Only what is in front of it: what is behind it waits for it.)
        if ((this.at[j].x - p.x) * c + (this.at[j].y - p.y) * s <= 0) continue;
        if (meets(this.ahead[i], this.now[j])) { this.blocked[i] = j; break; }
      }
    }
    for (let i = 0; i < n; i++) {
      // (Two in each other's way, across a junction: the first goes.)
      const j = this.blocked[i];
      if (j >= 0 && j < n && this.blocked[j] === i && i < j) this.blocked[i] = -1;
    }
    for (let i = 0; i < n; i++) {
      if (!this.at[i].shown) { this.lag[i] = 0; this.rate[i] = 1; continue; }
      const blocked = this.blocked[i] >= 0, fleeing = this.fleeing[i] === 1, lag = this.lag[i];
      const want = blocked ? 0 : fleeing ? FLEE : lag > 0.02 ? CATCH : lag < -0.02 ? 0.8 : 1;
      this.rate[i] += (want - this.rate[i]) * Math.min(1, dt * EASE);
      // (Out of the way, it may be a little ahead of its timetable for a while, and eases back onto it.)
      this.lag[i] = Math.max(-2, lag + dt * (1 - this.rate[i]));
      if (!blocked && !fleeing && lag !== 0 && Math.sign(this.lag[i]) !== Math.sign(lag)) this.lag[i] = 0;
    }
  }
}
