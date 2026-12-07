// The figures of the world's life (life.ts): people, forklifts, a pallet of cartons, birds. Each is one small
// model drawn many times over (instancing), and moved in the vertex shader: every part says which joint moves
// it and where that joint is, so a leg swings from the hip, a fork carriage rides up its mast and a wheel
// turns on its axle without any geometry being rebuilt.
//
// A model is drawn about its own middle, facing +x, in the world's coordinates (x forward, y to its left, z up).
import { BufferAttribute, type BufferGeometry, InstancedBufferAttribute } from 'three';
import { Shapes } from '../geometry';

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
// A forklift, about 4.5 long without its forks: the body (colour a) on its wheels, the counterweight with the
// gas bottle across it, the seat and the driver in a hi-vis vest and a hard hat, the overhead guard on four
// posts with its roof bars, work lamps and the beacon, the mast with its cross members and tilt rams; and, riding
// up the mast, the carriage with its load guard and the two forks.
export function forklift(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    s.box(-1.25, -1.0, 0.5, 2.15, 2.0, 1.1, 'white', 0.18);
    s.box(0.25, -0.8, 1.5, 0.6, 1.6, 0.5, 'white', 0.12);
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
  // The wheels: two large in front, two small behind (they steer), each with a hub and two spokes that show it turn.
  const wheel = (joint: number, x: number, rad: number, y0: number, y1: number) => {
    for (const side of [1, -1]) {
      r.part(joint, x, rad, SLOT.own, (s) => {
        s.rod([x, side * y0, rad], [x, side * y1, rad], rad, 'tyre', 12);
        s.rod([x, side * y1, rad], [x, side * (y1 + 0.04), rad], rad * 0.56, 'metal', 8);
        const y = side > 0 ? y1 + 0.03 : -y1 - 0.06;
        s.box(x - rad * 0.5, y, rad - 0.05, rad, 0.03, 0.1, 'dark');
        s.box(x - 0.05, y, rad - rad * 0.5, 0.1, 0.03, rad, 'dark');
      });
    }
  };
  wheel(JOINT.wheel, 0.45, WHEEL_FRONT, 0.66, 1.1);
  wheel(JOINT.wheel2, -1.35, WHEEL_REAR, 0.6, 1.02);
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

// (A pair of wheels on one axle at x, radius `rad`, each tyre from y0 to y1 out from the middle, with its hub
// and two spokes that show it turn.)
function axle(r: Rigged, joint: number, x: number, rad: number, y0: number, y1: number) {
  for (const side of [1, -1]) {
    r.part(joint, x, rad, SLOT.own, (s) => {
      s.rod([x, side * y0, rad], [x, side * y1, rad], rad, 'tyre', 14);
      s.rod([x, side * y1, rad], [x, side * (y1 + 0.05), rad], rad * 0.58, 'metal', 10);
      s.rod([x, side * (y1 + 0.05), rad], [x, side * (y1 + 0.09), rad], rad * 0.22, 'dark', 6);
      const y = side > 0 ? y1 + 0.04 : -y1 - 0.07;
      s.box(x - rad * 0.52, y, rad - 0.06, rad * 1.04, 0.03, 0.12, 'dark');
      s.box(x - 0.06, y, rad - rad * 0.52, 0.12, 0.03, rad * 1.04, 'dark');
    });
  }
}
// How big a yard tractor's and its trailer's wheels are, and where a container's middle is on the trailer,
// behind its kingpin.
export const YARD_WHEEL = 0.8, TRAILER_BOX = -6.4;
// A yard tractor, about its fifth wheel (over its back axle), facing +x: a short frame, a one-man cab set to the
// left (colour a) with glass all round, the engine's hood beside it, its stack, tank and lamps, a beacon on the
// roof; 7.6 long, 3.9 wide, 5.6 tall.
export function yardTractor(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    // The frame, the fifth wheel on it, the back lamps, the bumper and the fenders over the front wheels.
    s.box(-1.9, -0.8, 0.55, 7.4, 1.6, 0.65, 'dark');
    s.cylinder(0, 0, 1.2, 0.95, 0.15, 'steel', 0.95, 12);
    s.box(-1.95, -1.1, 0.75, 0.12, 2.2, 0.4, 'steel');
    for (const y of [-1.05, 0.7]) s.box(-1.98, y, 0.8, 0.05, 0.35, 0.3, 'taillamp');
    s.box(5.35, -1.95, 0.6, 0.35, 3.9, 0.7, 'steel', 0.08);
    for (const y of [-1.95, 1.2]) s.box(2.8, y, 1.7, 2.3, 0.75, 0.12, 'dark');
    // The tank and the step under the cab, the stack behind the hood with its guard, the air tanks.
    s.rod([1.0, -1.45, 0.95], [2.5, -1.45, 0.95], 0.45, 'steel', 10);
    s.box(1.3, 1.25, 0.7, 1.2, 0.6, 0.14, 'steel');
    s.cylinder(2.05, -1.35, 1.2, 0.17, 4.2, 'steel', 0.17, 8);
    s.cylinder(2.05, -1.35, 3.0, 0.27, 1.5, 'dark', 0.27, 8);
    s.rod([0.9, 0.5, 1.45], [0.9, 1.5, 1.45], 0.24, 'steel', 8);
    // The grille and the lamps at the front, the mirrors, the wiper's bar, the seat's back seen through the glass.
    s.box(5.21, -1.75, 1.45, 0.06, 1.35, 1.2, 'dark');
    for (const y of [-1.8, 1.35]) s.box(5.36, y, 0.95, 0.36, 0.45, 0.3, 'headlamp');
    for (const y of [-0.42, 2.02]) { s.box(4.7, y - 0.12, 3.9, 0.1, 0.24, 0.7, 'dark'); }
    s.box(2.5, -0.05, 5.42, 2.3, 1.7, 0.1, 'dark');
    s.cylinder(3.3, 0.2, 5.5, 0.17, 0.1, 'dark', 0.17, 6);
    s.cylinder(3.3, 0.2, 5.6, 0.18, 0.28, 'awning', 0.1, 8);
  });
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    // The cab, and the hood beside it.
    s.box(2.2, -0.3, 1.2, 2.9, 2.2, 4.2, 'white', 0.28);
    s.box(2.5, -1.9, 1.2, 2.72, 1.62, 1.75, 'white', 0.22);
  });
  // (The glass: a band round the cab's front and sides, and the back window.)
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(2.75, -0.34, 3.35, 2.39, 2.28, 1.55, 'glasscab', 0.1);
    s.box(2.16, 0.0, 3.45, 0.1, 1.6, 1.3, 'glasscab');
  });
  r.part(JOINT.flash, 3.3, 5.72, SLOT.own, (s) => s.cylinder(3.3, 0.2, 5.58, 0.25, 0.4, 'lamp', 0.15, 8));
  axle(r, JOINT.wheel, 0, YARD_WHEEL, 1.02, 1.9);
  axle(r, JOINT.wheel, 3.9, YARD_WHEEL, 1.3, 1.9);
  return r;
}
// A yard trailer for a container, about its kingpin, facing +x (it reaches back to -13.2): a skeleton of two
// long beams, the four bolsters the container sits on with their locking pins, two axles, the landing legs
// drawn up, the bar and the lamps at its tail. Its deck is DEPOT.deck up (miniature.ts).
export function yardTrailer(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    for (const y of [-0.95, 0.55]) s.box(-12.9, y, 1.38, 13.8, 0.4, 0.5, 'dark');
    for (const x of [-12.6, -8.6, -4.6, -0.7]) {
      s.box(x, -1.95, 1.66, 0.5, 3.9, 0.24, 'steel');
      for (const y of [-1.93, 1.63]) s.box(x + 0.1, y, 1.9, 0.3, 0.3, 0.1, 'awning');
    }
    for (const x of [-11.2, -9.5]) { s.rod([x, -1.1, YARD_WHEEL], [x, 1.1, YARD_WHEEL], 0.16, 'steel', 6); s.box(x - 0.3, -0.95, YARD_WHEEL, 0.6, 1.9, 0.6, 'dark'); }
    for (const y of [-0.85, 0.55]) { s.box(-3.0, y, 0.5, 0.3, 0.3, 0.9, 'steel'); s.box(-3.15, y - 0.15, 0.42, 0.6, 0.6, 0.1, 'steel'); }
    s.box(-13.15, -1.9, 0.85, 0.2, 3.8, 0.38, 'steel');
    for (const y of [-1.85, 1.35]) s.box(-13.18, y, 0.9, 0.05, 0.5, 0.28, 'taillamp');
    for (const y of [-1.95, 1.9]) s.box(-8.2, y, 1.5, 3.4, 0.05, 0.14, 'sun');
    for (const x of [-12.2, -8.6]) for (const y of [-1.95, 1.05]) s.box(x, y, 1.72, 0.9, 0.9, 0.06, 'dark');
  });
  axle(r, JOINT.wheel, -11.2, YARD_WHEEL, 1.08, 1.95);
  axle(r, JOINT.wheel, -9.5, YARD_WHEEL, 1.08, 1.95);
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
