// Everything in the world that moves, made once for the scene (scene.ts: Mover), for the page to put where it
// is each frame (JourneyWorld.tsx). Vehicles are drawn by their kind's drawer where there is one
// (models/vehicles.ts), and otherwise from the world's own boxes for them (miniature.ts).
import {
  CLOUDS, FERRIES, FERRY, FORKLIFTS, FREIGHT, STACK, TRAFFIC,
  TRAIN, WALKERS, CLOUD_HEIGHT, trafficInto, type Box, type Driving, type World,
} from '../miniature';
import type { Shapes } from './geometry';
import { plain } from './models/common';
import { DOOR_HINGE, ROLLING, VEHICLES, rollingWheel, trailerDoor, type Rolling } from './models/vehicles';
import { alongInto, type Path, type Place } from './path';
import type { RigPose } from './rig';
import type { Mover, World3D } from './scene';

const boxes = (list: Box[]) => (out: Shapes) => list.forEach((b) => { if (b.mat !== 'beam') plain(b, out); });

// — vehicles as they drive —
//
// A vehicle is more than a body put somewhere: its wheels roll as far as it goes and its front ones steer into
// a bend; its body rides on springs, so it squats as it pulls away, dips as it brakes and leans out of a bend,
// and settles again, damped; its brake lamps come on while it slows and as it stands, and a turn signal blinks
// before a bend and through it. All of it is worked out here from where the page puts the vehicle each frame
// (how far it went, how fast its heading turns), with no allocation; the body and each axle's wheels are movers
// of their own (models/vehicles.ts: ROLLING), the lamps parts of the body that come and go.
//
// (A wheel is a mover that faces along its own axle, so that the scene's `spin` rolls it: an axle's pair as one,
// a steering wheel by itself. Wheels cast no shadow of their own: the body carries a dark core inside each.)
interface Wheel { m: Mover; x: number; y: number; r: number; side: number }
// How a kind of vehicle rides: how far its body pitches and rolls at most (radians), for what change of speed and
// what sideways pull (units a second, a second) it does about half of that, how quick and how damped its springs
// are, and how slow a braking still lights its brake lamps.
interface Ride { pitch: number; roll: number; pull: number; side: number; quick: number; damp: number; brake: number }
const RIG_RIDE: Ride = { pitch: 0.038, roll: 0.044, pull: 260, side: 420, quick: 9, damp: 0.42, brake: 14 };
const BOX_RIDE: Ride = { pitch: 0.024, roll: 0.05, pull: 260, side: 420, quick: 6.5, damp: 0.36, brake: 14 };
const CAR_RIDE: Ride = { pitch: 0.035, roll: 0.05, pull: 40, side: 30, quick: 11, damp: 0.5, brake: 3 };
// (A wheel is never shown turning more than this in a second, radians: quicker than that its holes would seem to
// stand still or run backwards from one frame to the next; up to it, it rolls exactly as far as it goes. And never
// more than SPIN_STEP in one frame, however long the frame.)
const SPIN_MOST = 15, SPIN_STEP = 0.42;
// (A turn signal's blink, seconds, and how much of it it is lit; how long a vehicle stands before it is parked
// and its lamps go out.)
const BLINK = 0.74, BLINK_ON = 0.42, PARKED_AFTER = 5;
// (How strong each layer of a lamp's light on the road is (models/vehicles.ts: lightPool), how quickly that light
// comes up and goes out, a second; how fast a refrigeration unit's fan turns, radians a second.)
const POOL = 0.034, POOL_QUICK = 4, FAN_SPEED = 7.5;
// Whether it is night (the page says: Movers.night): lamps throw their light on the road only then.
interface Sky { night: boolean }
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

class Vehicle {
  readonly body: Mover;
  private wheels: Wheel[] = [];
  private px = NaN; private py = 0; private pyaw = 0;
  speed = 0;
  private acc = 0; private lat = 0;
  private pitch = 0; private pitchV = 0; private roll = 0; private rollV = 0;
  private turned = 0;
  private hold = 0; private still = 0; private blink = 0; private signalled = 0;
  braking = false;
  private ride: Ride;
  private on = true;
  // (Its lamps' light on the road, and how much of it is up; whether its tail's glow can be seen (a tractor's under
  // its trailer cannot); its fan and how far that has turned.)
  private glow: Mover | null = null; private glowK = 0;
  tail = true;
  private fan: Mover | null = null; private fanTurn = 0;
  private sky: Sky;
  constructor(w3: World3D, model: Rolling, ride: Ride, sky: Sky, plainBody?: (out: Shapes) => void) {
    this.ride = ride;
    this.sky = sky;
    // (Drawn plainly, its wheels are on its body and stand still: a phone's traffic.)
    this.body = w3.mover({ draw: plainBody ?? model.body, parts: model.lamps });
    for (const name of ['brake', 'left', 'right']) this.body.part(name, false);
    if (plainBody) return;
    // (A phone's world is drawn without the lamps' light on the road.)
    if (model.glow && w3.quality !== 'lean') {
      this.glow = w3.mover({ see: true, shadow: false, draw: model.glow.head ?? (() => {}), parts: { brake: model.glow.tail } });
      this.glow.part('brake', false);
      this.glow.fade(0);
    }
    if (model.fan) this.fan = w3.mover({ draw: () => {}, shadow: false, rotor: model.fan });
    for (const a of model.axles) {
      if (a.steers) {
        for (const side of [1, -1]) {
          const m = w3.mover({ draw: () => {}, shadow: false, rotor: { at: [0, 0, 0], draw: (out) => rollingWheel(out, a.kind) } });
          this.wheels.push({ m, x: a.x, y: side * (a.track - a.kind.w / 2), r: a.kind.r, side });
        }
      } else {
        const m = w3.mover({ draw: () => {}, shadow: false, rotor: { at: [0, 0, 0], draw: (out) => rollingWheel(out, a.kind, a.track) } });
        this.wheels.push({ m, x: a.x, y: 0, r: a.kind.r, side: 0 });
      }
    }
  }
  show(on: boolean) {
    this.on = on;
    this.body.show(on);
    for (const w of this.wheels) w.m.show(on);
    this.fan?.show(on);
    if (!on && this.glow) { this.glowK = 0; this.glow.fade(0); }
  }
  // (As if it had always stood where it is put next.)
  rest() { this.px = NaN; }
  // Where it is this frame: on the ground at (x, y) facing `yaw`, `dt` seconds of the scene's time after the last
  // (0: put as it stands, nothing moves on), lifted and pitched by what it stands on (a level crossing's deck),
  // its front wheels turned by `steer`, signalling a turn toward +y (1) or the other way (-1), `lit`: its lamps
  // may show at all. `brake`: braking or not, whatever its own motion says (a trailer brakes with its tractor).
  move(x: number, y: number, yaw: number, dt: number, lift = 0, pitch = 0, steer = 0, signal = 0, lit = true, brake?: boolean) {
    const c = Math.cos(yaw), s = Math.sin(yaw), ride = this.ride;
    const far = !(Math.hypot(x - this.px, y - this.py) < 40);
    if (far) {
      // (Put somewhere else, not driven there: at rest.)
      this.speed = 0; this.acc = 0; this.lat = 0; this.pitch = 0; this.pitchV = 0; this.roll = 0; this.rollV = 0; this.hold = 0; this.still = PARKED_AFTER;
    } else if (dt > 0) {
      const step = Math.min(dt, 0.05);
      const went = (x - this.px) * c + (y - this.py) * s, v = went / dt;
      const was = this.speed;
      this.speed += (v - was) * Math.min(1, step * 12);
      this.acc += ((this.speed - was) / step - this.acc) * Math.min(1, step * 9);
      this.lat += ((this.speed * wrap(yaw - this.pyaw)) / dt - this.lat) * Math.min(1, step * 9);
      // The wheels, as far as it went (see SPIN_MOST).
      const most = Math.min(SPIN_MOST * step, SPIN_STEP), r = this.wheels.length ? this.wheels[0].r : 1;
      this.turned = wrap(this.turned + most * Math.tanh(went / r / most));
      // The body on its springs: toward where the pull has it, in steps short enough to stay steady.
      const wantPitch = ride.pitch * Math.tanh((this.acc / ride.pull) * 0.55), wantRoll = -ride.roll * Math.tanh((this.lat / ride.side) * 0.55);
      const n = Math.ceil(step / 0.009), h = step / n, k = ride.quick * ride.quick, d = 2 * ride.damp * ride.quick;
      for (let i = 0; i < n; i++) {
        this.pitchV += (k * (wantPitch - this.pitch) - d * this.pitchV) * h; this.pitch += this.pitchV * h;
        this.rollV += (k * (wantRoll - this.roll) - d * this.rollV) * h; this.roll += this.rollV * h;
      }
      // Its lamps: braking while it loses speed, and as it stands (until it has stood long enough to be parked).
      const pace = Math.abs(this.speed), slowing = this.acc * Math.sign(this.speed) < -Math.max(ride.brake, 0.3 * pace), stopped = pace < Math.max(0.6, ride.brake * 0.06);
      this.still = stopped ? this.still + step : 0;
      this.hold = slowing || (stopped && this.still < PARKED_AFTER) ? 0.28 : this.hold - step;
      this.braking = this.hold > 0;
      this.blink = signal !== 0 && signal === this.signalled ? this.blink + step : 0;
      this.signalled = signal;
    }
    this.px = x; this.py = y; this.pyaw = yaw;
    this.body.place(x, y, yaw, lift, pitch + this.pitch, this.roll);
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      // (Each wheel on the ground under its own place on the vehicle, however the body above it leans.)
      const face = yaw + (w.side ? steer : 0) + (w.side < 0 ? -Math.PI / 2 : Math.PI / 2);
      w.m.place(x + c * w.x - s * w.y, y + s * w.x + c * w.y, face, w.r + lift + w.x * Math.sin(pitch));
      w.m.spin(w.side < 0 ? this.turned : -this.turned);
    }
    const awake = lit && this.on && this.still < PARKED_AFTER;
    const stopping = lit && this.on && (brake ?? this.braking);
    this.body.part('brake', stopping);
    if (this.fan) {
      // (The refrigeration unit runs whether the rig drives or stands.)
      if (dt > 0) this.fanTurn = wrap(this.fanTurn + Math.min(dt, 0.05) * FAN_SPEED);
      this.fan.place(x, y, yaw, lift, pitch + this.pitch, this.roll);
      this.fan.spin(this.fanTurn);
    }
    if (this.glow) {
      // By night its lamps' light lies on the road before it, and red behind it as it brakes; it comes up and goes
      // out softly (as it is parked, and as day comes).
      const want = this.sky.night && awake ? 1 : 0;
      this.glowK = dt > 0 && !far ? this.glowK + (want - this.glowK) * Math.min(1, Math.min(dt, 0.05) * POOL_QUICK) : want;
      const k = this.glowK < 0.01 ? 0 : this.glowK * POOL;
      this.glow.fade(k);
      if (k > 0) { this.glow.place(x, y, yaw, lift); this.glow.part('brake', stopping && this.tail); }
    }
    const lamp = awake && signal !== 0 && this.blink % BLINK < BLINK_ON;
    this.body.part('left', lamp && signal < 0);
    this.body.part('right', lamp && signal > 0);
  }
}

// Your rig: its tractor and its trailer, each riding on its own springs (the trailer's softer, so it follows the
// cab's lean a moment later).
export interface Rig {
  // Where it is this frame: its tractor and its trailer `tractor` and `trailer` along `route` (miniature.ts:
  // journeyAt), which puts them at `pose` (rig.ts: poseRig), coupled or not; `dt` seconds of the scene's time
  // after the last frame (0: put as it stands).
  drive(route: Path, tractor: number, trailer: number, coupled: boolean, pose: RigPose, dt: number): void;
  // Standing somewhere (a bench's picture): its two halves put there, its front wheels turned by `steer`.
  stand(tractor: Place, trailer: Place, steer?: number, lit?: boolean): void;
  show(on: boolean): void;
  // Its trailer's rear doors (docks.ts): how far open, 0 shut to 1 folded back against its sides (the right one a
  // little ahead of the left), and whether a load stands at its tail to be seen through them. Put before drive.
  doors(open: number, cargo: boolean): void;
}
// The traffic, each of TRAFFIC by its place in that list.
export interface Fleet {
  // Where one is this frame (as Mover.place has it), `dt` seconds of the scene's time after the last, at the
  // world's clock `seconds` (its timetable says whether a bend is coming: it signals).
  drive(i: number, x: number, y: number, yaw: number, lift: number, pitch: number, dt: number, seconds: number): void;
  show(i: number, on: boolean): void;
}
// (Where the tractor's steering axle is along it, from its turning point: models/vehicles.ts. How much further the
// front wheels are shown turned than the path's own bend at them, so that it reads; and at most.)
const STEER_AT = 7.15, STEER_BY = 1.5, STEER_MOST = 0.72;
// (A bend this far ahead, in seconds of driving and at least and at most in units, is signalled; a bend being
// one that turns the road by more than SIGNAL_FROM radians.)
const SIGNAL_AHEAD = 1.1, SIGNAL_NEAR = 30, SIGNAL_FAR = 150, SIGNAL_FROM = 0.3;
const ahead: Place = { x: 0, y: 0, yaw: 0 };
const coming: Driving = { x: 0, y: 0, yaw: 0, shown: 0 };
const SOON = [0.5, 1.0];

export interface Movers {
  trailer: Mover; tractor: Mover;
  rig: Rig; fleet: Fleet;
  // The forklifts that load and unload your trailer.
  loaders: { pickup: Mover; drop: Mover };
  freight: { pickup: Mover[]; drop: Mover[] };
  cars: Mover[]; lifts: Mover[]; people: Mover[]; boats: Mover[];
  // (The yard forklifts' loads, each on its own: taken up and set down over a moment, never in a frame.)
  liftLoads: Mover[];
  train: Mover;
  rotors: Mover[];
  clouds: Mover[];
  // Night or day (as the scene's theme is): by night the vehicles' lamps throw their light on the road.
  night(dark: boolean): void;
}

export function makeMovers(w3: World3D, world: World): Movers {
  const vehicle = (kind: string, list: Box[]) => w3.mover({ draw: VEHICLES[kind] ?? boxes(list) });
  // Your rig.
  const sky: Sky = { night: false };
  const cab = new Vehicle(w3, ROLLING.tractor, RIG_RIDE, sky), box = new Vehicle(w3, ROLLING.trailer, BOX_RIDE, sky);
  // (The trailer's doors, each about its hinge, while they are open; shut, they are the body's own.)
  const doors = [1, -1].map((s) => w3.mover({ draw: (out) => trailerDoor(out, s) }));
  let doorsOpen = 0, cargo = false, rigShown = true;
  const placeDoors = (b: Place) => {
    const shut = doorsOpen <= 0;
    box.body.part('doors', shut);
    box.body.part('hold', !shut);
    box.body.part('cargo', !shut && cargo);
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1, d = doors[i];
      d.show(!shut && rigShown);
      if (shut) continue;
      // (Each swings through three quarters of a turn, eased in and out; the right one leads by a little.)
      const k = Math.min(1, Math.max(0, doorsOpen * 1.25 - (i ? 0.25 : 0))), e = k * k * (3 - 2 * k);
      const hx = DOOR_HINGE.x, hy = side * DOOR_HINGE.y;
      d.place(b.x + c * hx - s * hy, b.y + s * hx + c * hy, b.yaw - side * e * Math.PI * 1.5);
    }
  };
  const rig: Rig = {
    drive(route, tractor, _trailer, coupled, pose, dt) {
      const t = pose.tractor, b = pose.trailer;
      // Its front wheels follow the lane where they are on it.
      alongInto(route, tractor + STEER_AT, ahead);
      const steer = Math.max(-STEER_MOST, Math.min(STEER_MOST, wrap(ahead.yaw - t.yaw) * STEER_BY));
      // A bend coming, or one it is in: signalled the way it turns.
      const reach = Math.max(SIGNAL_NEAR, Math.min(SIGNAL_FAR, Math.abs(cab.speed) * SIGNAL_AHEAD));
      let turn = 0;
      for (let k = 1; k <= 4; k++) {
        alongInto(route, tractor + STEER_AT + (reach * k) / 4, ahead);
        const d = wrap(ahead.yaw - t.yaw);
        if (Math.abs(d) > Math.abs(turn)) turn = d;
      }
      const signal = Math.abs(turn) > SIGNAL_FROM ? Math.sign(turn) : Math.abs(steer) > 0.16 ? Math.sign(steer) : 0;
      // (Coupled, the tractor's tail is under the trailer's nose: its glow is the trailer's.)
      cab.tail = !coupled;
      cab.move(t.x, t.y, t.yaw, dt, 0, 0, steer, signal);
      box.move(b.x, b.y, b.yaw, dt, 0, 0, 0, signal, coupled, cab.braking);
      placeDoors(b);
    },
    doors(open, load) { doorsOpen = open; cargo = load; },
    stand(tractor, trailer, steer = 0, lit = false) {
      cab.rest(); box.rest();
      cab.tail = false;
      cab.move(tractor.x, tractor.y, tractor.yaw, 0, 0, 0, steer, 0, lit, lit);
      box.move(trailer.x, trailer.y, trailer.yaw, 0, 0, 0, 0, 0, lit, lit);
      placeDoors(trailer);
    },
    show(on) { cab.show(on); box.show(on); rigShown = on; for (const d of doors) d.show(on && doorsOpen > 0); },
  };
  // The traffic: on a phone its wheels stand on its bodies, and do not roll.
  const lean = w3.quality === 'lean';
  const cars = TRAFFIC.map((v) => {
    const kind = `traffic${v.model}`;
    return new Vehicle(w3, ROLLING[kind], kind === 'traffic3' ? BOX_RIDE : CAR_RIDE, sky, lean ? VEHICLES[kind] : undefined);
  });
  const fleet: Fleet = {
    drive(i, x, y, yaw, lift, pitch, dt, seconds) {
      // (A bend within a second or so on its timetable.)
      let turn = 0;
      for (const on of SOON) {
        trafficInto(TRAFFIC[i], seconds + on, coming);
        const d = wrap(coming.yaw - yaw);
        if (coming.shown && Math.abs(d) > Math.abs(turn)) turn = d;
      }
      cars[i].move(x, y, yaw, dt, lift, pitch, 0, Math.abs(turn) > SIGNAL_FROM ? Math.sign(turn) : 0);
    },
    show(i, on) { cars[i].show(on); },
  };
  // (The forklifts and the people are the world's own life now: world3d/life.ts draws and moves them. Those
  // that load your trailer are still placed by the page; the yards' own and the walkers go by themselves.)
  const life = w3.life;
  return {
    trailer: box.body,
    tractor: cab.body,
    rig, fleet,
    loaders: { pickup: life.forklift('pickup'), drop: life.forklift('drop') },
    freight: {
      pickup: FREIGHT.pickup.map(() => w3.mover({ draw: VEHICLES.stack ?? boxes(STACK) })),
      drop: FREIGHT.drop.map(() => w3.mover({ draw: VEHICLES.stack ?? boxes(STACK) })),
    },
    cars: cars.map((c) => c.body),
    lifts: FORKLIFTS.map(() => life.idle),
    liftLoads: FORKLIFTS.map(() => life.idle),
    people: WALKERS.map(() => life.idle),
    boats: FERRIES.map(() => vehicle('ferry', FERRY)),
    train: vehicle('train', TRAIN),
    // A turbine's rotor: three blades about the hub, turning to face the viewer's way.
    rotors: world.turbines.map(() => w3.mover({
      draw: () => {},
      rotor: {
        at: [0, 0, 27.2],
        draw: VEHICLES.rotor ?? ((out) => {
          out.blob(0.6, 0, 0, 1.6, 1.6, 1.6, 'blade', 1);
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            out.rod([0.6, 0, 0], [0.6, Math.cos(a) * 31, Math.sin(a) * 31], 0.75, 'blade', 6);
          }
        }),
      },
    })),
    // Clouds: seen only by their shadows, soft and faint, drifting over the world (a cloud drawn between the
    // viewer and the world would hide what matters; scene.ts: MoverSpec.cloud).
    clouds: CLOUDS.map((cl) => w3.mover({ see: true, shadow: false, cloud: { size: cl.size, height: CLOUD_HEIGHT }, draw: () => {} })),
    night(dark) { sky.night = dark; },
  };
}
