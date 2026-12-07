// The figures of the world's life (life.ts): people, forklifts, a pallet of cartons, birds. Each is one small
// model drawn many times over (instancing), and moved in the vertex shader: every part says which joint moves
// it and where that joint is, so a leg swings from the hip, a fork carriage rides up its mast and a wheel
// turns on its axle without any geometry being rebuilt.
//
// A model is drawn about its own middle, facing +x, in the world's coordinates (x forward, y to its left, z up).
import { BoxGeometry, BufferAttribute, type BufferGeometry, InstancedBufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { Shapes } from '../geometry';
import type { MaterialName } from '../palette';
import { arch, loft, wheelParts, type WheelKind } from './vehicles';

// Which joint moves a part (the puppet's shader, life.ts, reads these numbers).
export const JOINT = {
  none: 0,
  legL: 1, legR: 2, armL: 3, armR: 4,   // a person's limbs, swinging about the hip and the shoulder
  lift: 5,                               // slides up (a forklift's carriage and forks)
  wheel: 6, wheel2: 7,                   // turns on its axle (the second: a smaller wheel, turning faster)
  hat: 8,                                // there only if the instance wears one
  flash: 9,                              // grows from nothing and back (a beacon's flash)
  wingL: 10, wingR: 11,                  // a bird's wings, beating about its back
} as const;
// Which of an instance's own colours a part takes (0: the part's own material).
export const SLOT = { own: 0, a: 1, b: 2, c: 3, d: 4, band: 5 } as const;

// A model whose parts are tagged for the puppet's shader.
export class Rigged {
  readonly s = new Shapes();
  private readonly tags: number[] = [];
  // A part: what `draw` adds, moved by `joint` about the point (px forward, pz up), in the colour of `slot`.
  part(joint: number, px: number, pz: number, slot: number, draw: (s: Shapes) => void): this {
    const from = this.s.size;
    draw(this.s);
    this.tags.push(from, this.s.size, joint, slot, px, pz);
    return this;
  }
  // The geometry, for `count` instances: each with its pose (four numbers the joints read) and its colours.
  geometry(count: number): BufferGeometry {
    const g = this.s.geometry();
    const rig = new Float32Array(this.s.size * 4);
    for (let k = 0; k < this.tags.length; k += 6) {
      for (let i = this.tags[k]; i < this.tags[k + 1]; i++) rig.set([this.tags[k + 2], this.tags[k + 3], this.tags[k + 4], this.tags[k + 5]], i * 4);
    }
    g.setAttribute('rig', new BufferAttribute(rig, 4));
    g.setAttribute('aPose', new InstancedBufferAttribute(new Float32Array(count * 4), 4));
    g.setAttribute('aLook', new InstancedBufferAttribute(new Float32Array(count * 4), 4));
    return g;
  }
}

// — people —

// A person, about 3.7 tall (a truck's cab is about 7.5): shoes, legs, a torso with two bands round it (a vest's
// reflective bands, or nothing: the instance's colours say), arms with hands, a head with hair, and a hard hat
// for those who wear one. Colours: a the top, b the legs, c the hat (0: none), d the hair.
export const HIP = 1.62, SHOULDER = 2.72;
export function person(): Rigged {
  const r = new Rigged();
  for (const side of [1, -1]) {
    const y0 = side > 0 ? 0.07 : -0.43, leg = side > 0 ? JOINT.legL : JOINT.legR, arm = side > 0 ? JOINT.armL : JOINT.armR;
    r.part(leg, 0, HIP, SLOT.b, (s) => s.box(-0.19, y0, 0.14, 0.38, 0.36, 1.54, 'dark', 0.1));
    r.part(leg, 0, HIP, SLOT.own, (s) => s.box(-0.2, y0 - 0.01, 0, 0.52, 0.38, 0.2, 'rubber'));
    const ay = side > 0 ? 0.46 : -0.72;
    r.part(arm, 0, SHOULDER, SLOT.a, (s) => s.box(-0.14, ay, 1.78, 0.28, 0.26, 1.08, 'white', 0.1));
    r.part(arm, 0, SHOULDER, SLOT.own, (s) => s.blob(0.01, ay + 0.13, 1.7, 0.15, 0.14, 0.18, 'skin', 0));
  }
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => s.box(-0.3, -0.46, 1.56, 0.6, 0.92, 1.32, 'white', 0.17));
  r.part(JOINT.none, 0, 0, SLOT.band, (s) => {
    s.box(-0.31, -0.445, 1.92, 0.62, 0.89, 0.1, 'white');
    s.box(-0.31, -0.445, 2.32, 0.62, 0.89, 0.1, 'white');
  });
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.cylinder(0, 0, 2.82, 0.14, 0.2, 'skin', 0.14, 6);
    s.blob(0.02, 0, 3.26, 0.33, 0.32, 0.36, 'skin', 1);
  });
  r.part(JOINT.none, 0, 0, SLOT.d, (s) => s.blob(-0.08, 0, 3.34, 0.33, 0.34, 0.32, 'dark', 1));
  r.part(JOINT.hat, 0, 3.4, SLOT.c, (s) => {
    s.cylinder(0, 0, 3.4, 0.36, 0.3, 'white', 0.22, 10);
    s.cylinder(0.1, 0, 3.39, 0.4, 0.05, 'white', 0.4, 10);
  });
  return r;
}

// — the yard —

// How far ahead of a forklift's middle its forks begin, and how big its wheels are (life.ts turns them).
export const FORKS_FROM = 1.32, WHEEL_FRONT = 0.62, WHEEL_REAR = 0.5;
const LIFT_FRONT: WheelKind = { r: WHEEL_FRONT, w: 0.44, dish: 'out', holes: 5, rim: 'metal' };
const LIFT_REAR: WheelKind = { r: WHEEL_REAR, w: 0.4, dish: 'out', flat: true, holes: 5, rim: 'metal' };
// A forklift, about 4.5 long without its forks: the body (colour a) on its wheels, the counterweight with the
// gas bottle across it, the seat and the driver in a hi-vis vest and a hard hat, the overhead guard on four
// posts with its roof bars, work lamps and the beacon, the mast with its cross members and tilt rams; and, riding
// up the mast, the carriage with its load guard and the two forks.
export function forklift(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    s.add(loft([
      { x: -1.25, hw: 0.98, z0: 0.5, z1: 1.52, r: 0.2, rb: 0.1 },
      { x: -1.1, hw: 1.0, z0: 0.5, z1: 1.6, r: 0.26, rb: 0.1, soft: true },
      { x: 0.25, hw: 1.0, z0: 0.5, z1: 1.6, r: 0.26, rb: 0.1, soft: true },
      { x: 0.9, hw: 0.94, z0: 0.5, z1: 1.36, r: 0.22, rb: 0.1 },
    ]), new Matrix4(), 'white');
    s.box(0.2, -0.8, 1.5, 0.6, 1.6, 0.5, 'white', 0.14);
  });
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    // The counterweight, rounded, with the gas bottle on its brackets.
    s.box(-2.15, -1.05, 0.42, 1.0, 2.1, 1.7, 'dark', 0.32);
    s.rod([-1.72, -0.72, 2.44], [-1.72, 0.72, 2.44], 0.34, 'sand', 10);
    for (const y of [-0.45, 0.4]) s.box(-1.9, y, 2.1, 0.36, 0.06, 0.5, 'steel');
    // The floor, the seat, the dash and the steering column with its wheel.
    s.box(-1.2, -0.5, 1.6, 0.85, 1.0, 0.2, 'rubber');
    s.box(-1.38, -0.5, 1.7, 0.2, 1.0, 1.0, 'rubber', 0.07);
    s.rod([0.3, 0, 1.95], [-0.02, 0, 2.5], 0.06, 'dark', 5);
    s.rod([-0.02, 0, 2.42], [-0.08, 0, 2.52], 0.3, 'dark', 8);
    // The overhead guard: four posts, the roof's frame and its bars.
    for (const y of [-0.98, 0.86]) {
      s.box(-1.35, y, 2.0, 0.12, 0.12, 2.25, 'dark');
      s.rod([0.72, y + 0.06, 1.95], [0.3, y + 0.06, 4.2], 0.07, 'dark', 4);
      s.box(-1.4, y, 4.2, 1.85, 0.12, 0.12, 'dark');
    }
    for (const x of [-1.4, -0.95, -0.5, -0.05, 0.33]) s.box(x, -0.98, 4.22, 0.1, 1.96, 0.08, 'dark');
    // Work lamps on the guard, tail lamps on the counterweight, the beacon's foot and its amber dome.
    for (const y of [-0.92, 0.72]) s.box(0.36, y, 3.86, 0.16, 0.2, 0.2, 'headlamp');
    for (const y of [-0.85, 0.6]) s.box(-2.17, y, 1.5, 0.05, 0.25, 0.2, 'taillamp');
    s.cylinder(-1.1, 0, 4.3, 0.14, 0.08, 'dark', 0.14, 6);
    s.cylinder(-1.1, 0, 4.38, 0.15, 0.24, 'awning', 0.09, 8);
    // The mast: two uprights, tied across at the top and half way, the lift ram between them, the tilt rams.
    for (const y of [-0.74, 0.5]) s.box(0.98, y, 0.22, 0.26, 0.24, 4.4, 'steel');
    s.box(0.98, -0.74, 4.5, 0.26, 1.48, 0.16, 'steel');
    s.box(1.02, -0.74, 2.5, 0.16, 1.48, 0.14, 'steel');
    s.box(1.04, -0.08, 0.3, 0.14, 0.16, 3.7, 'metal');
    for (const y of [-0.62, 0.62]) s.rod([0.55, y, 1.25], [1.02, y, 1.9], 0.07, 'metal', 5);
    // The driver: seated, hands to the wheel.
    s.box(-1.12, -0.36, 1.8, 0.5, 0.72, 1.0, 'hivis', 0.12);
    s.box(-1.135, -0.375, 2.2, 0.53, 0.75, 0.12, 'white');
    for (const y of [-0.32, 0.08]) {
      s.box(-0.9, y, 1.78, 0.85, 0.24, 0.24, 'dark');
      s.box(-0.2, y, 1.2, 0.22, 0.24, 0.62, 'dark');
      s.rod([-0.85, y + 0.12 + Math.sign(y) * 0.14, 2.62], [-0.22, y * 0.5 + 0.12, 2.5], 0.1, 'hivis', 5);
    }
    s.blob(-0.84, 0, 3.12, 0.27, 0.27, 0.3, 'skin', 1);
    s.cylinder(-0.84, 0, 3.24, 0.31, 0.24, 'white', 0.19, 8);
    s.cylinder(-0.8, 0, 3.22, 0.38, 0.05, 'white', 0.38, 8);
  });
  // The beacon's flash: a brighter dome that swells over the amber one and shrinks away again.
  r.part(JOINT.flash, -1.1, 4.48, SLOT.own, (s) => s.cylinder(-1.1, 0, 4.34, 0.21, 0.34, 'lamp', 0.13, 8));
  // The carriage on the mast, its load guard, and the forks.
  r.part(JOINT.lift, 0, 0, SLOT.own, (s) => {
    s.box(1.2, -0.86, 0.2, 0.12, 1.72, 0.5, 'dark');
    for (const y of [-0.86, -0.3, 0.2, 0.76]) s.box(1.22, y, 0.7, 0.08, 0.1, 1.5, 'dark');
    s.box(1.22, -0.86, 2.15, 0.08, 1.72, 0.1, 'dark');
    s.box(1.22, -0.86, 1.4, 0.08, 1.72, 0.08, 'dark');
    for (const y of [-0.64, 0.36]) {
      s.box(FORKS_FROM, y, 0.05, 2.85, 0.28, 0.1, 'steel');
      s.box(FORKS_FROM - 0.02, y, 0.05, 0.13, 0.28, 0.72, 'steel');
    }
  });
  // The wheels: two large in front, two small behind (they steer), each in its dark arch on the body's side.
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    for (const sg of [1, -1]) {
      archOn(s, 0.45, WHEEL_FRONT, 0.72, sg * 1.005);
      archOn(s, -1.35, WHEEL_REAR, 0.6, sg * 1.06);
    }
  });
  for (const sg of [1, -1]) {
    r.part(JOINT.wheel, 0.45, WHEEL_FRONT, SLOT.own, (s) => wheelOn(s, LIFT_FRONT, 0.45, sg * 1.12));
    r.part(JOINT.wheel2, -1.35, WHEEL_REAR, SLOT.own, (s) => wheelOn(s, LIFT_REAR, -1.35, sg * 1.12));
  }
  return r;
}

// A pallet of cartons, about its middle on the ground: three runners under a deck of boards, eight cartons in
// two layers, taped, and a strap round them. (2.2 square, 2.1 tall.)
export function palletLoad(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    for (const k of [0, 0.5, 1]) s.box(-1.05, -1.1 + k * 1.86, 0, 2.1, 0.34, 0.22, 'deck');
    for (let i = 0; i < 5; i++) s.box(-1.1 + i * 0.45, -1.1, 0.22, 0.4, 2.2, 0.12, 'deck');
    for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = -1.04 + i * 1.05, y = -1.04 + j * 1.05, z = 0.34 + k * 0.86;
      s.box(x, y, z, 1.03, 1.03, 0.84, (i + j + k) % 3 === 0 ? 'sand' : 'pallet', 0.05);
      if (k === 1) s.box(x + 0.42, y + 0.06, z + 0.82, 0.19, 0.91, 0.03, 'sand');
    }
    s.box(-0.1, -1.07, 2.03, 0.2, 2.14, 0.05, 'white');
    for (const y of [-1.075, 1.035]) s.box(-0.1, y, 0.34, 0.2, 0.04, 1.72, 'white');
  });
  return r;
}

// — the container depot —

// (A wheel as the journey's own trucks have it (vehicles.ts): a tyre with its shoulder and sidewall on a rim
// with its dish, hand holes and nuts; its axle at x, `k.r` up, its outer face at y = `outer`.)
const turnQ = new Quaternion(), atV = new Vector3(), sizeV = new Vector3(), ONE = new Vector3(1, 1, 1);
const ACROSS = new Vector3(1, 0, 0), SIDEWAYS = new Vector3(0, 0, 1), UNIT = new BoxGeometry(1, 1, 1);
function wheelOn(s: Shapes, k: WheelKind, x: number, outer: number) {
  const sg = Math.sign(outer);
  const m = new Matrix4().compose(atV.set(x, k.r, outer - (sg * k.w) / 2), turnQ.setFromAxisAngle(ACROSS, (sg * Math.PI) / 2), ONE);
  for (const [g, paint] of wheelParts(k)) s.add(g, m, paint);
}
// (A thin plate lying on a sloping face of a side view, from (ax, az) to (bx, bz), its outside to the right of
// that way; its middle at y, `width` across, short of each end by `inset`, t thick: a windscreen, a ramp.)
function plate(s: Shapes, ax: number, az: number, bx: number, bz: number, y: number, width: number, inset: number, t: number, paint: MaterialName) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l;
  const m = new Matrix4().compose(atV.set((ax + bx) / 2 + (nx * t) / 2, (az + bz) / 2 + (nz * t) / 2, y), turnQ.setFromAxisAngle(SIDEWAYS, Math.atan2(dz, dx)), sizeV.set(l - 2 * inset, t, width));
  s.add(UNIT, m, paint);
}
// (A mudguard's strip bent over a wheel at x, its middle at y: see vehicles.ts's arch.)
function guard(s: Shapes, x: number, y: number, r0: number, r1: number, a0: number, a1: number, w: number, paint: MaterialName) {
  s.add(arch(x, YARD_WHEEL, r0, r1, a0, a1, w, 10), new Matrix4().makeTranslation(0, 0, y), paint);
}

// How big a yard tractor's and its trailer's wheels are (both roll by it), and where a container's middle is on
// the trailer, behind its kingpin.
export const YARD_WHEEL = 0.85, TRAILER_BOX = -6.4;
const YARD_STEER: WheelKind = { r: YARD_WHEEL, w: 0.62, dish: 'out', holes: 5, rim: 'metal' };
const YARD_TWIN: WheelKind = { r: YARD_WHEEL, w: 0.9, dish: 'in', twin: true, holes: 5, rim: 'metal' };
// A yard tractor, about its fifth wheel (over its drive axle), facing +x: a cab-over day cab (colour a) on the
// steer axle, its raked windscreen, doors with their windows, mirrors on arms, a sun visor and a beacon; the
// grille, the lamps in the skirt and the bumper; behind the cab the chassis's two rails, the fifth wheel on its
// mount with its ramps, the fuel tank and the battery box, the stack and the air intake, the air lines; twin
// tyres at the back under flat guards, mud flaps, the lamp bar. 8.2 long (-1.66 to 6.56), 4.2 wide, 7.3 tall.
export function yardTractor(): Rigged {
  const r = new Rigged();
  const FRONT = 4.5;
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    // The cab: one smooth skin from its back wall over the roof to the windscreen, the skirt under its nose,
    // the guards over the steering wheels.
    s.add(loft([
      { x: 2.9, hw: 1.98, z0: 1.9, z1: 6.22, r: 0.32, rb: 0.1 },
      { x: 3.06, hw: 2.08, z0: 1.9, z1: 6.44, r: 0.46, rb: 0.12, soft: true },
      { x: 5.72, hw: 2.08, z0: 1.9, z1: 6.44, r: 0.46, rb: 0.12, soft: true },
      { x: 6.08, hw: 2.08, z0: 1.9, z1: 6.16, r: 0.4, rb: 0.12 },
      { x: 6.3, hw: 2.04, z0: 1.9, z1: 3.62, r: 0.3, rb: 0.12 },
    ]), new Matrix4(), 'white');
    s.box(5.55, -2.02, 1.3, 0.73, 4.04, 0.68, 'white', 0.1);
    for (const sg of [1, -1]) guard(s, FRONT, sg * 1.68, 0.97, 1.06, -4, 184, 0.7, 'white');
  });
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    // Glass: the windscreen in its rubber, the doors' windows in theirs, the small back window.
    plate(s, 6.3, 3.62, 6.08, 6.16, 0, 3.72, 0.12, 0.05, 'rubber');
    plate(s, 6.3, 3.62, 6.08, 6.16, 0, 3.5, 0.22, 0.08, 'glasscab');
    for (const sg of [1, -1]) {
      s.box(3.98, sg > 0 ? 2.07 : -2.1, 3.78, 2.04, 0.03, 2.14, 'rubber');
      s.box(4.04, sg > 0 ? 2.07 : -2.13, 3.84, 1.92, 0.06, 2.02, 'glasscab');
      // The door's seam, its handle, a band in the fleet's teal under the window.
      s.box(3.9, sg > 0 ? 2.074 : -2.104, 1.98, 0.04, 0.03, 4.0, 'dark');
      s.box(4.12, sg > 0 ? 2.08 : -2.13, 3.48, 0.34, 0.05, 0.09, 'steel');
      s.box(3.08, sg > 0 ? 2.072 : -2.102, 3.12, 2.9, 0.03, 0.24, 'wine');
      // The mirror on its two arms, out ahead of the door.
      for (const z of [4.45, 5.5]) s.rod([6.0, sg * 2.04, z], [6.38, sg * 2.56, z], 0.04, 'dark', 4);
      s.box(6.3, sg > 0 ? 2.5 : -2.7, 4.25, 0.18, 0.2, 1.4, 'dark', 0.07);
      // The steps up to the door behind the steering wheel, their treads bright.
      s.box(2.96, sg > 0 ? 1.46 : -2.04, 0.72, 0.46, 0.58, 1.22, 'dark', 0.05);
      for (const z of [0.98, 1.44]) s.box(2.93, sg > 0 ? 1.52 : -2.07, z, 0.52, 0.55, 0.06, 'steel');
      // The lamps in the skirt, each with its turn signal outside it.
      s.box(6.27, sg > 0 ? 1.02 : -1.72, 1.5, 0.06, 0.7, 0.34, 'headlamp');
      s.box(6.27, sg > 0 ? 1.74 : -1.96, 1.5, 0.06, 0.22, 0.34, 'awning');
    }
    s.box(2.86, -0.8, 4.4, 0.06, 1.6, 1.05, 'glasscab');
    // The sun visor over the windscreen, the beacon's foot and its amber dome on the roof.
    s.box(5.96, -1.96, 6.1, 0.48, 3.92, 0.1, 'dark', 0.04);
    s.cylinder(4.3, 0, 6.42, 0.17, 0.1, 'dark', 0.17, 8);
    s.cylinder(4.3, 0, 6.5, 0.18, 0.28, 'awning', 0.1, 8);
    // The grille under the windscreen: a dark panel with bright bars across it; the bumper.
    s.box(6.29, -1.25, 2.12, 0.04, 2.5, 1.3, 'dark');
    for (let k = 0; k < 4; k++) s.box(6.31, -1.25, 2.26 + k * 0.3, 0.04, 2.5, 0.08, 'steel');
    s.box(6.1, -2.04, 0.78, 0.44, 4.08, 0.6, 'dark', 0.12);
    s.box(6.52, -0.5, 0.9, 0.04, 1.0, 0.36, 'steel');
    // Under the cab, between the guards: the engine's dark bulk.
    s.box(3.0, -1.3, 0.72, 2.6, 2.6, 1.22, 'dark');
    // The chassis: two rails, two members across, the fifth wheel's mount, the plate with its throat, its ramps.
    for (const y of [-0.85, 0.5]) s.box(-1.52, y, 0.72, 7.2, 0.35, 0.5, 'dark');
    for (const x of [-1.3, 1.7]) s.box(x, -0.5, 0.8, 0.26, 1.0, 0.34, 'dark');
    s.box(-0.92, -0.98, 1.14, 1.84, 1.96, 0.13, 'dark');
    s.cylinder(0, 0, 1.25, 1.02, 0.2, 'steel', 1.02, 16);
    s.box(-1.04, -0.16, 1.4, 0.86, 0.32, 0.068, 'dark');
    for (const sg of [1, -1]) plate(s, -1.58, 0.98, -0.94, 1.36, sg * 0.62, 0.34, 0, 0.06, 'steel');
    // The fuel tank on its straps; the battery box with its lid; the stack in its heat shield; the air intake.
    s.rod([1.12, -1.5, 1.06], [2.78, -1.5, 1.06], 0.5, 'steel', 14);
    for (const x of [1.4, 2.5]) s.rod([x, -1.5, 1.06], [x + 0.1, -1.5, 1.06], 0.515, 'dark', 14);
    s.box(1.12, 0.95, 0.62, 1.62, 0.98, 0.8, 'dark', 0.08);
    s.box(1.1, 0.93, 1.42, 1.66, 1.02, 0.06, 'steel');
    s.cylinder(2.55, 1.62, 1.3, 0.14, 5.95, 'steel', 0.14, 10);
    s.cylinder(2.55, 1.62, 3.6, 0.2, 1.7, 'chrome', 0.2, 10);
    s.cylinder(2.55, 1.62, 7.25, 0.16, 0.06, 'dark', 0.16, 10);
    s.rod([2.55, 1.62, 1.4], [2.55, 0.85, 1.0], 0.12, 'steel', 6);
    s.cylinder(2.5, -1.55, 1.5, 0.3, 4.5, 'dark', 0.3, 12);
    s.cylinder(2.5, -1.55, 6.0, 0.34, 0.2, 'steel', 0.3, 12);
    // The air lines, down from the cab's back to the trailer's nose.
    s.rod([2.86, 0.28, 3.3], [0.55, 0.28, 1.95], 0.05, 'brand', 5);
    s.rod([2.86, -0.18, 3.3], [0.55, -0.18, 1.95], 0.05, 'wine', 5);
    // The drive wheels' flat guards with their lips, the mud flaps under their back lips, the lamp bar.
    for (const sg of [1, -1]) {
      const y = sg > 0 ? 1.04 : -2.08;
      s.box(-1.06, y, 1.72, 2.12, 1.04, 0.05, 'dark');
      for (const x of [-1.06, 1.01]) s.box(x, y, 1.42, 0.05, 1.04, 0.32, 'dark');
      s.box(-1.06, sg > 0 ? 1.1 : -2.0, 0.28, 0.05, 0.9, 1.16, 'rubber');
      s.box(-1.66, sg > 0 ? 1.15 : -1.57, 0.8, 0.04, 0.42, 0.24, 'taillamp');
      s.box(-1.66, sg > 0 ? 0.88 : -1.12, 0.8, 0.04, 0.24, 0.24, 'awning');
    }
    s.box(-1.62, -1.75, 0.72, 0.14, 3.5, 0.38, 'dark');
  });
  r.part(JOINT.flash, 4.3, 6.62, SLOT.own, (s) => s.cylinder(4.3, 0, 6.48, 0.25, 0.4, 'lamp', 0.15, 8));
  for (const sg of [1, -1]) {
    r.part(JOINT.wheel, FRONT, YARD_WHEEL, SLOT.own, (s) => wheelOn(s, YARD_STEER, FRONT, sg * 1.98));
    r.part(JOINT.wheel, 0, YARD_WHEEL, SLOT.own, (s) => wheelOn(s, YARD_TWIN, 0, sg * 2.02));
  }
  return r;
}
// A container chassis, about its kingpin, facing +x (it reaches back to -12.75): two I-beams from the gooseneck
// on the tractor's fifth wheel to the tail, a bolster across at each end with its twist locks (where a
// container's corners sit, its deck DEPOT.deck up: miniature.ts), the landing legs drawn up, the tandem bogie on
// its springs with twin tyres under flat guards, mud flaps, and the tail's bar with its lamps.
const CHASSIS_TWIN: WheelKind = { r: YARD_WHEEL, w: 0.86, dish: 'in', twin: true, holes: 5, rim: 'metal' };
export const CHASSIS_AXLES = [-9.4, -11.3];
export function yardTrailer(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    const Z0 = 1.47, Z1 = 1.82;
    for (const sg of [1, -1]) {
      const y = sg * 0.66;
      s.box(-12.55, y - 0.05, Z0, 12.85, 0.1, Z1 - Z0, 'dark');
      s.box(-12.55, y - 0.17, Z1 - 0.06, 12.85, 0.34, 0.06, 'dark');
      s.box(-12.55, y - 0.17, Z0, 12.85, 0.34, 0.06, 'dark');
    }
    // The gooseneck's plate on the fifth wheel and its nose; members across between the beams.
    s.box(-0.95, -0.83, Z0, 1.25, 1.66, 0.1, 'dark');
    s.box(0.2, -0.83, Z0, 0.1, 1.66, Z1 - Z0, 'dark');
    for (const x of [-3.4, -6.4, -8.4, -12.2]) s.box(x, -0.62, 1.54, 0.2, 1.24, 0.24, 'dark');
    // The bolsters at each end, the twist locks at their corners (in the container's corners when it is on).
    for (const x of [-0.72, -12.5]) {
      s.box(x, -1.975, 1.8, 0.4, 3.95, 0.095, 'dark');
      for (const sg of [1, -1]) s.box(x === -0.72 ? -0.6 : -12.38, sg > 0 ? 1.72 : -1.92, 1.895, 0.18, 0.2, 0.07, 'awning');
    }
    // The landing legs, drawn up: two legs on their feet, braced, the gearbox and its crank.
    for (const sg of [1, -1]) {
      const y = sg * 0.66;
      s.box(-2.82, y - 0.12, 0.84, 0.24, 0.24, Z0 - 0.84, 'steel');
      s.box(-2.78, y - 0.08, 0.42, 0.16, 0.16, 0.5, 'metal');
      s.box(-2.98, y - 0.24, 0.32, 0.56, 0.48, 0.1, 'dark');
      s.rod([-2.7, y, 0.98], [-1.7, y, Z0], 0.05, 'steel', 4);
    }
    s.rod([-2.7, -0.62, 1.02], [-2.7, 0.62, 1.02], 0.06, 'steel', 5);
    s.box(-2.86, -0.98, 1.08, 0.32, 0.22, 0.32, 'dark');
    s.rod([-2.7, -0.98, 1.2], [-2.7, -1.3, 1.2], 0.04, 'dark', 4);
    s.rod([-2.7, -1.3, 1.2], [-2.7, -1.3, 0.85], 0.04, 'dark', 4);
    // The bogie: the springs under the beams on their hangers, the axles' seats, the flat guards over the
    // tyres, the mud flaps behind them.
    const [a0, a1] = CHASSIS_AXLES;
    for (const sg of [1, -1]) {
      const y = sg * 0.66;
      s.box(a1 - 0.6, y - 0.14, 1.12, a0 - a1 + 1.2, 0.28, 0.12, 'steel');
      for (const x of [a1 - 0.7, (a0 + a1) / 2 - 0.08, a0 + 0.55]) s.box(x, y - 0.12, 1.12, 0.16, 0.24, Z0 - 1.12, 'dark');
      for (const x of CHASSIS_AXLES) s.box(x - 0.16, y - 0.13, 0.86, 0.32, 0.26, 0.28, 'dark');
      const gy = sg > 0 ? 1.06 : -1.97;
      s.box(a1 - 0.95, gy, 1.72, a0 - a1 + 1.9, 0.91, 0.05, 'dark');
      for (const x of [a1 - 0.95, a0 + 0.9]) s.box(x, gy, 1.44, 0.05, 0.91, 0.3, 'dark');
      s.box(a1 - 0.98, sg > 0 ? 1.1 : -1.94, 0.3, 0.05, 0.84, 1.16, 'rubber');
    }
    for (const x of CHASSIS_AXLES) s.rod([x, -1.1, YARD_WHEEL], [x, 1.1, YARD_WHEEL], 0.1, 'dark', 6);
    // The tail: the bar under it on its hangers, and the lamp bar with its tail lamps and turn signals.
    s.box(-12.74, -1.62, 0.78, 0.16, 3.24, 0.28, 'dark');
    for (const sg of [1, -1]) s.box(-12.7, sg * 0.66 - 0.06, 0.95, 0.12, 0.12, Z0 - 0.95, 'dark');
    s.box(-12.62, -1.92, 1.2, 0.1, 3.84, 0.4, 'dark');
    for (const sg of [1, -1]) {
      s.box(-12.65, sg > 0 ? 1.2 : -1.8, 1.27, 0.04, 0.6, 0.26, 'taillamp');
      s.box(-12.65, sg > 0 ? 0.88 : -1.12, 1.27, 0.04, 0.24, 0.26, 'awning');
    }
  });
  for (const x of CHASSIS_AXLES) for (const sg of [1, -1]) {
    r.part(JOINT.wheel, x, YARD_WHEEL, SLOT.own, (s) => wheelOn(s, CHASSIS_TWIN, x, sg * 1.95));
  }
  return r;
}
// A gate's barrier, about its post's foot, its arm out along +x when down: the post with its drive's cabinet
// and a lamp on top, and (turning about the pivot, PIVOT up) the arm in coral and white with a weight at its heel.
export const BARRIER = { pivot: 1.55, arm: 6.6 };
export function barrier(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(-0.42, -0.36, 0, 0.84, 0.72, 1.9, 'white', 0.1);
    s.box(-0.44, -0.38, 0.25, 0.88, 0.76, 0.3, 'wine');
    s.cylinder(0, 0, 1.9, 0.16, 0.22, 'awning', 0.1, 8);
    s.rod([0, -0.4, BARRIER.pivot], [0, 0.44, BARRIER.pivot], 0.14, 'steel', 8);
  });
  r.part(JOINT.wheel, 0, BARRIER.pivot, SLOT.own, (s) => {
    const n = 8, seg = (BARRIER.arm - 0.2) / n;
    for (let i = 0; i < n; i++) s.box(0.2 + i * seg, 0.4, BARRIER.pivot - 0.1, seg, 0.14, 0.2, i % 2 ? 'white' : 'brand');
    s.box(-1.1, 0.38, BARRIER.pivot - 0.2, 1.3, 0.18, 0.4, 'dark');
    s.box(BARRIER.arm - 0.3, 0.37, BARRIER.pivot - 0.14, 0.24, 0.2, 0.28, 'taillamp');
  });
  return r;
}

// — the farm and the street —

// (A wheel's dark arch on a body's flat side: a half disc round the axle at x, `r` out, on the face at y.)
function archOn(s: Shapes, x: number, axleZ: number, r: number, y: number) {
  s.add(arch(x, axleZ, 0.02, r, 0, 180, 0.02, 9), new Matrix4().makeTranslation(0, 0, y), 'rubber');
}
// (A tractor's tyre: the carcass, the lugs across its tread in two staggered rows (what shows it turn), the rim
// in `rim` with its dark hub; axle at x, `rad` up, from y0 to y1 across.)
function lugged(s: Shapes, x: number, rad: number, y0: number, y1: number, lugs: number, rim: MaterialName) {
  const mid = (y0 + y1) / 2, out = Math.abs(y1) > Math.abs(y0) ? y1 : y0, sg = Math.sign(out);
  s.rod([x, y0, rad], [x, y1, rad], rad - 0.07, 'tyre', 16);
  const m = new Matrix4();
  for (let k = 0; k < lugs; k++) for (const half of [0, 1]) {
    const a = ((k + half * 0.5) / lugs) * Math.PI * 2, ya = half ? mid : y0, yb = half ? y1 : mid;
    m.compose(atV.set(x + Math.cos(a) * (rad - 0.07), rad + Math.sin(a) * (rad - 0.07), (ya + yb) / 2), turnQ.setFromAxisAngle(SIDEWAYS, a), sizeV.set(0.16, rad * 0.26, Math.abs(yb - ya) - 0.04));
    s.add(UNIT, m, 'tyre');
  }
  s.rod([x, out - sg * 0.1, rad], [x, out + sg * 0.005, rad], rad * 0.62, rim, 14);
  s.rod([x, out, rad], [x, out + sg * 0.06, rad], rad * 0.24, 'dark', 8);
}
// A farm tractor, about 6 long with its plough: the bonnet tapering to its grille and the cab's platform in the
// brand's teal, round guards over all four wheels, the cab's glass between its four posts under a white roof,
// the big lugged rear wheels and the front ones (turning: JOINT.wheel the rear, wheel2 the front, which are
// smaller by just the ratio wheel2 turns faster by, so neither slides), the exhaust stack, the beacon; and on
// its three-point hitch a three-furrow plough of steel discs. The farmer sits in the cab.
export const FARM_REAR = 1.2;
export function farmTractor(): Rigged {
  const r = new Rigged();
  const front = FARM_REAR * (WHEEL_REAR / WHEEL_FRONT), FX = 2.25;
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(-1.3, -0.5, 0.8, 4.2, 1.0, 0.5, 'dark', 0.1);
    s.add(loft([
      { x: 0.8, hw: 0.62, z0: 1.25, z1: 2.62, r: 0.22, rb: 0.08 },
      { x: 2.5, hw: 0.6, z0: 1.25, z1: 2.55, r: 0.3, rb: 0.08, soft: true },
      { x: 3.1, hw: 0.5, z0: 1.3, z1: 2.28, r: 0.28, rb: 0.08 },
    ]), new Matrix4(), 'wine');
    s.box(3.08, -0.36, 1.45, 0.06, 0.72, 0.68, 'dark');
    for (const y of [-0.42, 0.24]) s.box(3.05, y, 1.95, 0.08, 0.18, 0.16, 'headlamp');
    s.box(2.0, -0.85, 0.75, 0.3, 1.7, 0.2, 'dark');
    s.box(-1.4, -0.7, 1.3, 2.25, 1.4, 0.45, 'wine', 0.1);
    for (const sg of [1, -1]) {
      s.add(arch(-0.6, FARM_REAR, 1.27, 1.36, 8, 172, 0.72, 12), new Matrix4().makeTranslation(0, 0, sg * 1.06), 'wine');
      s.add(arch(FX, front, front + 0.06, front + 0.13, 25, 155, 0.48, 9), new Matrix4().makeTranslation(0, 0, sg * 0.88), 'wine');
      // The step up to the cab, and the stack and the beacon's side of the roof.
      s.box(0.62, sg > 0 ? 0.95 : -1.25, 0.6, 0.3, 0.3, 0.7, 'dark');
    }
    // The cab: its glass all round between four dark posts, its roof with the brim over the windscreen.
    s.box(-1.2, -0.68, 1.75, 2.0, 1.36, 2.12, 'glasscab', 0.06);
    for (const [x, y] of [[-1.24, -0.72], [0.7, -0.72], [-1.24, 0.6], [0.7, 0.6]]) s.box(x, y, 1.75, 0.12, 0.12, 2.15, 'dark');
    for (const z of [1.75, 2.45]) s.box(-1.24, -0.72, z, 2.06, 1.44, 0.07, 'dark');
    s.add(loft([
      { x: -1.42, hw: 1.0, z0: 3.86, z1: 4.06, r: 0.08 },
      { x: -1.3, hw: 1.04, z0: 3.86, z1: 4.16, r: 0.12, soft: true },
      { x: 0.82, hw: 1.04, z0: 3.86, z1: 4.16, r: 0.12, soft: true },
      { x: 0.98, hw: 1.0, z0: 3.88, z1: 4.04, r: 0.08 },
    ]), new Matrix4(), 'white');
    s.cylinder(-0.2, 0, 4.14, 0.13, 0.08, 'dark', 0.13, 8);
    s.cylinder(-0.2, 0, 4.2, 0.14, 0.2, 'signal', 0.08, 8);
    s.cylinder(1.9, 0.38, 2.5, 0.09, 2.0, 'dark', 0.08, 8);
    s.cylinder(1.9, 0.38, 4.5, 0.1, 0.06, 'steel', 0.1, 8);
    // The farmer: a cap and a shirt behind the glass, hands to the wheel.
    s.box(-0.65, -0.3, 2.2, 0.6, 0.6, 0.9, 'sun', 0.1);
    s.blob(-0.4, 0, 3.3, 0.26, 0.26, 0.28, 'skin', 1);
    s.box(-0.65, -0.28, 3.45, 0.56, 0.56, 0.16, 'wine', 0.05);
    s.rod([0.2, 0, 2.5], [0.05, 0, 2.95], 0.04, 'dark', 4);
    s.rod([0.05, 0, 2.95], [0.0, 0, 3.0], 0.22, 'dark', 8);
    // The hitch and the plough: a frame, three angled discs under it, and a gauge wheel.
    s.box(-2.3, -0.12, 1.0, 1.1, 0.24, 0.24, 'steel');
    for (const sg of [1, -1]) s.rod([-1.3, sg * 0.4, 1.1], [-2.3, sg * 0.15, 1.12], 0.06, 'steel', 5);
    s.box(-4.6, -1.05, 1.0, 2.4, 0.3, 0.3, 'wine', 0.05);
    s.rod([-4.6, -1.0, 1.15], [-2.3, 0.0, 1.15], 0.13, 'wine', 6);
    for (let k = 0; k < 3; k++) {
      const x = -2.6 - k * 0.8, y = -0.2 - k * 0.38;
      s.rod([x, y, 1.1], [x + 0.25, y, 0.45], 0.08, 'steel', 6);
      s.cylinder(x + 0.25, y, 0.08, 0.42, 0.12, 'chrome', 0.42, 10);
    }
  });
  for (const sg of [1, -1]) {
    r.part(JOINT.wheel, -0.6, FARM_REAR, SLOT.own, (s) => lugged(s, -0.6, FARM_REAR, sg * 0.74, sg * 1.38, 14, 'sun'));
    r.part(JOINT.wheel2, FX, front, SLOT.own, (s) => lugged(s, FX, front, sg * 0.66, sg * 1.1, 11, 'sun'));
  }
  return r;
}

// The mail van, about 5.5 long: a tall white body in one smooth skin, from its back doors over the roof to the
// raked windscreen, the short bonnet and the nose; a teal band and a mint line along it, the cab's windows, the
// sliding side door's seams and its handle, the back doors' seam, the grille and lamps, bumpers, mirrors on
// their arms, its wheels in dark arches (JOINT.wheel). Its amber hazard lamps (JOINT.flash) blink as it stands.
export const VAN_WHEEL = 0.5;
const VAN_WHEELS: WheelKind = { r: VAN_WHEEL, w: 0.32, dish: 'out', flat: true, holes: 5, rim: 'metal' };
export function mailVan(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.add(loft([
      { x: -2.78, hw: 1.02, z0: 0.46, z1: 2.92, r: 0.18, rb: 0.1 },
      { x: -2.64, hw: 1.07, z0: 0.42, z1: 3.02, r: 0.3, rb: 0.12, soft: true },
      { x: 1.3, hw: 1.07, z0: 0.42, z1: 3.02, r: 0.3, rb: 0.12, soft: true },
      { x: 1.52, hw: 1.07, z0: 0.42, z1: 2.9, r: 0.26, rb: 0.12 },
      { x: 2.2, hw: 1.04, z0: 0.42, z1: 1.78, r: 0.26, rb: 0.12, soft: true },
      { x: 2.76, hw: 0.98, z0: 0.46, z1: 1.42, r: 0.3, rb: 0.14 },
    ]), new Matrix4(), 'white');
    // The windscreen in its rubber; the cab's side windows; the band and the line along both sides.
    plate(s, 2.2, 1.78, 1.52, 2.9, 0, 1.9, 0.06, 0.04, 'rubber');
    plate(s, 2.2, 1.78, 1.52, 2.9, 0, 1.76, 0.12, 0.07, 'glasscab');
    for (const sg of [1, -1]) {
      const o = (t: number) => (sg > 0 ? 1.07 : -1.07 - t);
      s.box(0.42, o(0.05), 1.82, 1.05, 0.05, 0.86, 'glasscab');
      s.box(-2.62, o(0.025), 1.02, 3.95, 0.025, 0.36, 'wine');
      s.box(-2.62, o(0.03), 1.44, 3.95, 0.03, 0.09, 'sun');
      // The sliding door's seams and handle, the cab door's seam.
      for (const x of [-1.0, 0.32, 1.55]) s.box(x, o(0.035), 0.5, 0.03, 0.035, x > 1 ? 1.25 : 2.42, 'dark');
      s.box(-0.1, o(0.06), 1.62, 0.3, 0.06, 0.08, 'dark');
      // The wheels' dark arches; the mirror on its arm.
      for (const x of [1.75, -1.75]) archOn(s, x, VAN_WHEEL, 0.66, sg > 0 ? 1.075 : -1.075);
      s.rod([1.6, sg * 1.04, 2.1], [1.72, sg * 1.3, 2.15], 0.035, 'dark', 4);
      s.box(1.62, sg > 0 ? 1.26 : -1.44, 1.78, 0.14, 0.18, 0.5, 'dark', 0.05);
      // Lamps: the head lamps in the nose's corners, the tail lamps up the back's corners.
      s.box(2.72, sg > 0 ? 0.48 : -0.88, 1.08, 0.06, 0.4, 0.22, 'headlamp');
      s.box(-2.82, sg > 0 ? 0.62 : -0.92, 1.1, 0.06, 0.3, 0.75, 'taillamp');
    }
    s.box(2.74, -0.42, 0.78, 0.05, 0.84, 0.36, 'dark');
    s.box(-2.81, -0.015, 0.55, 0.03, 0.03, 2.2, 'dark');
    s.box(-2.81, -0.84, 2.3, 0.04, 1.68, 0.5, 'glasscab');
    s.box(2.62, -1.0, 0.42, 0.34, 2.0, 0.36, 'dark', 0.1);
    s.box(-2.95, -1.0, 0.42, 0.3, 2.0, 0.36, 'dark', 0.1);
  });
  for (const x of [1.75, -1.75]) for (const sg of [1, -1]) {
    r.part(JOINT.wheel, x, VAN_WHEEL, SLOT.own, (s) => wheelOn(s, VAN_WHEELS, x, sg * 1.1));
  }
  // (Hazard lamps at the four corners, amber.)
  for (const [x, y] of [[2.64, -1.0], [2.64, 0.82], [-2.84, -1.0], [-2.84, 0.82]]) {
    r.part(JOINT.flash, x, 1.0, SLOT.own, (s) => s.box(x, y, 0.88, 0.2, 0.18, 0.2, 'signal'));
  }
  return r;
}

// — the sky —

// A bird, wings spread 3 across: a body, a head, a tail, and two wings that beat about its back.
export function bird(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    s.blob(0, 0, 0, 0.62, 0.24, 0.22, 'white', 0);
    s.blob(0.55, 0, 0.06, 0.2, 0.17, 0.17, 'white', 0);
  });
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(0.72, -0.04, 0.02, 0.18, 0.08, 0.06, 'pallet');
    s.box(-0.95, -0.16, -0.03, 0.45, 0.32, 0.05, 'roof');
  });
  for (const side of [1, -1]) {
    r.part(side > 0 ? JOINT.wingL : JOINT.wingR, 0, 0.08, SLOT.b, (s) => {
      s.box(-0.3, side > 0 ? 0.1 : -0.9, 0.06, 0.62, 0.8, 0.05, 'white');
      s.box(-0.32, side > 0 ? 0.9 : -1.5, 0.06, 0.46, 0.6, 0.04, 'roof');
    });
  }
  return r;
}
