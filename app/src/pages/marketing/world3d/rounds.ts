// The working rounds of the world where the camera looks, each a small story that loops without a seam:
//
// - the farm by the cold store: a tractor ploughing its strip of soil up and down, turning on the headland, a
//   plough behind it and a faint trail of dust; cows on the pasture strips that graze, lift their heads, look
//   about and amble on; a scarecrow in the wheat;
// - the park: two joggers round the pond, and a dog walker on the path, the dog trotting ahead on its lead and
//   stopping to sniff when its walker stops;
// - the suburb: the mail van on its round of two lanes, stopping at the mailboxes, its hazard lamps blinking,
//   the carrier stepping out to the box, posting, and back in;
// - and over the town a delivery drone, carrying a small parcel from your yard to the park's kiosk and back.
//
// All of it from the scene's clock alone (a pure function of the time: nothing is remembered from frame to frame,
// so a jump in time is simply where it should be); figures drawn by instancing with the puppet's shader (life.ts),
// their limbs and wheels moved there; each frame writes numbers into arrays made once. On a phone ('lean'): the
// tractor without its dust, two cows, the mail van and its carrier; no joggers, dog walker or drone.
import { DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial, Color, type Scene } from 'three';
import type { Shapes } from './geometry';
import { JOINT, Rigged, SLOT, person } from './models/figures';
import type { MaterialName } from './palette';
import { alongInto, roundPath, smooth, type Path, type Place } from './path';

const TAU = Math.PI * 2;
type Pt2 = [number, number];

// What life.ts lends: its way of drawing a figure many times, and of placing, posing and dressing each.
export interface Cast {
  mesh: { instanceMatrix: { needsUpdate: boolean } };
  m: Float32Array;
  pose: { needsUpdate: boolean; array: ArrayLike<number> };
  look: { needsUpdate: boolean };
}
export interface Kit {
  scene: Scene;
  lean: boolean;
  cast(model: Rigged, count: number): Cast;
  put(m: Float32Array, i: number, x: number, y: number, z: number, yaw: number, sx?: number, sy?: number, sz?: number): void;
  posed(c: Cast, i: number, a: number, b: number, cc: number, d: number): void;
  dressed(c: Cast, i: number, a: MaterialName | null, b?: MaterialName | null, cc?: MaterialName | null, d?: MaterialName | null): void;
  // A soft shade on the ground, drawn `count` times: its instances' matrices.
  shades(count: number): { m: Float32Array; done(): void };
}

// — models —

// A farm tractor, about 6 long with its plough: the bonnet and the cab in the brand's teal, a white roof, glass
// all round, the big rear wheels and the small front ones (turning: JOINT.wheel the rear, wheel2 the front), the
// exhaust stack, and on its three-point hitch a three-furrow plough of steel discs. The farmer sits in the cab.
const TRACTOR_REAR = 1.2;
function tractorModel(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(-1.3, -0.75, 0.9, 4.2, 1.5, 0.5, 'dark', 0.1);                         // the chassis
    s.box(0.9, -0.62, 1.3, 2.2, 1.24, 1.25, 'wine', 0.28);                       // the bonnet
    s.box(2.95, -0.55, 1.35, 0.22, 1.1, 0.95, 'dark', 0.05);                     // the grille
    for (const y of [-0.42, 0.3]) s.box(3.0, y, 2.05, 0.14, 0.14, 0.14, 'headlamp');
    s.box(-1.25, -0.95, 1.3, 2.2, 1.9, 0.5, 'wine', 0.12);                      // the cab's floor and mudguards
    for (const y of [-1.25, 0.85]) s.box(-1.6, y, 2.3, 2.0, 0.42, 0.18, 'wine', 0.06); // the rear wheels' guards
    s.box(-1.2, -0.85, 1.8, 2.0, 1.7, 2.1, 'glasscab', 0.05);                    // the cab's glass
    for (const [x, y] of [[-1.2, -0.85], [0.7, -0.85], [-1.2, 0.75], [0.7, 0.75]] as Pt2[]) s.box(x, y, 1.8, 0.1, 0.1, 2.15, 'dark');
    s.box(-1.35, -0.98, 3.9, 2.3, 1.96, 0.25, 'white', 0.1);                     // the roof
    s.box(-0.2, -0.15, 4.15, 0.3, 0.3, 0.16, 'signal');                         // the beacon
    s.cylinder(1.9, 0.45, 2.5, 0.09, 1.9, 'dark', 0.08, 6);                      // the exhaust
    // The farmer: a cap and a shirt behind the glass.
    s.box(-0.65, -0.3, 2.2, 0.6, 0.6, 0.9, 'sun', 0.1);
    s.blob(-0.4, 0, 3.3, 0.26, 0.26, 0.28, 'skin', 1);
    s.box(-0.65, -0.28, 3.45, 0.56, 0.56, 0.16, 'wine', 0.05);
    // The hitch and the plough: a frame, three angled discs under it, and a gauge wheel.
    s.box(-2.3, -0.12, 1.0, 1.1, 0.24, 0.24, 'steel');
    s.box(-4.6, -1.05, 1.0, 2.4, 0.3, 0.3, 'wine', 0.05);
    s.rod([-4.6, -1.0, 1.15], [-2.3, 0.0, 1.15], 0.13, 'wine', 6);
    for (let k = 0; k < 3; k++) {
      const x = -2.6 - k * 0.8, y = -0.2 - k * 0.38;
      s.rod([x, y, 1.1], [x + 0.25, y, 0.45], 0.08, 'steel', 6);
      s.cylinder(x + 0.25, y, 0.08, 0.42, 0.12, 'chrome', 0.42, 10);
    }
  });
  const wheel = (joint: number, x: number, rad: number, ys: number[], wide: number) => {
    for (const y of ys) {
      r.part(joint, x, rad, SLOT.own, (s) => {
        s.rod([x, y, rad], [x, y + wide, rad], rad, 'tyre', 12);
        s.rod([x, y - 0.02, rad], [x, y + wide + 0.02, rad], rad * 0.55, 'sun', 8);
        // (Lugs on the tread, so the wheel is seen to turn.)
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU;
          s.box(x + Math.cos(a) * rad - 0.09, y - 0.03, rad + Math.sin(a) * rad - 0.09, 0.18, wide + 0.06, 0.18, 'tyre');
        }
      });
    }
  };
  wheel(JOINT.wheel, -0.6, TRACTOR_REAR, [-1.35, 0.75], 0.6);
  wheel(JOINT.wheel2, 2.2, 0.68, [-1.0, 0.62], 0.38);
  return r;
}

// A cow, about 3.4 long: a deep body (colour a) with patches, four legs that walk (JOINT.legL / legR), a head on
// its neck that drops to graze and lifts to look (JOINT.armL: pose w), and a tail that swishes (JOINT.armR: z).
const COW_NECK: Pt2 = [1.25, 1.9];
function cowModel(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    s.box(-1.45, -0.62, 1.15, 2.9, 1.24, 1.15, 'white', 0.35);
    s.box(0.95, -0.42, 1.55, 0.6, 0.84, 0.75, 'white', 0.25);
  });
  r.part(JOINT.none, 0, 0, SLOT.b, (s) => {
    // Patches, on the flanks and the back (the instance's second colour: dark on a white cow, its own on others).
    s.box(-0.9, -0.64, 1.55, 0.9, 0.05, 0.6, 'dark');
    s.box(0.2, 0.59, 1.35, 0.8, 0.05, 0.7, 'dark');
    s.box(-0.3, -0.45, 2.28, 0.9, 0.7, 0.04, 'dark');
  });
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => s.blob(-0.2, 0, 1.05, 0.45, 0.35, 0.22, 'skin', 0)); // the udder
  for (const [x, y, j] of [[0.95, -0.55, JOINT.legL], [0.95, 0.25, JOINT.legR], [-1.25, -0.55, JOINT.legR], [-1.25, 0.25, JOINT.legL]] as [number, number, number][]) {
    r.part(j, x + 0.15, 1.3, SLOT.a, (s) => s.box(x, y, 0.15, 0.3, 0.3, 1.2, 'white', 0.08));
    r.part(j, x + 0.15, 1.3, SLOT.own, (s) => s.box(x - 0.01, y - 0.01, 0, 0.32, 0.32, 0.18, 'dark'));
  }
  r.part(JOINT.armL, COW_NECK[0], COW_NECK[1], SLOT.a, (s) => {
    s.box(1.3, -0.3, 1.75, 0.95, 0.6, 0.62, 'white', 0.2);
    s.box(1.9, -0.36, 1.55, 0.7, 0.72, 0.72, 'white', 0.22);
  });
  r.part(JOINT.armL, COW_NECK[0], COW_NECK[1], SLOT.own, (s) => {
    s.box(2.45, -0.3, 1.5, 0.3, 0.6, 0.42, 'skin', 0.1);                       // the muzzle
    for (const y of [-0.62, 0.42]) s.box(1.95, y, 2.05, 0.22, 0.2, 0.12, 'skin');  // the ears
    for (const y of [-0.3, 0.18]) s.box(2.05, y, 2.28, 0.1, 0.12, 0.22, 'white'); // the horns
  });
  r.part(JOINT.armR, -1.45, 2.1, SLOT.a, (s) => s.box(-1.6, -0.06, 0.9, 0.12, 0.12, 1.25, 'white'));
  r.part(JOINT.armR, -1.45, 2.1, SLOT.own, (s) => s.blob(-1.55, 0, 0.85, 0.1, 0.1, 0.18, 'dark', 0));
  return r;
}

// A dog, about 1.7 long: its body and head (colour a), legs that trot, a tail up; a collar in mint.
function dogModel(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.a, (s) => {
    s.box(-0.65, -0.24, 0.62, 1.3, 0.48, 0.48, 'white', 0.18);
    s.box(0.5, -0.2, 0.95, 0.5, 0.4, 0.42, 'white', 0.14);
    s.box(0.92, -0.12, 0.98, 0.3, 0.24, 0.22, 'white', 0.08);
    for (const y of [-0.2, 0.1]) s.box(0.55, y, 1.32, 0.14, 0.1, 0.2, 'white');
    s.rod([-0.62, 0, 0.98], [-0.95, 0, 1.4], 0.07, 'white', 5);
  });
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(0.48, -0.22, 0.9, 0.12, 0.44, 0.1, 'sun');
    s.box(1.2, -0.06, 1.05, 0.06, 0.12, 0.08, 'dark');
  });
  for (const [x, y, j] of [[0.42, -0.2, JOINT.legL], [0.42, 0.08, JOINT.legR], [-0.55, -0.2, JOINT.legR], [-0.55, 0.08, JOINT.legL]] as [number, number, number][]) {
    r.part(j, x + 0.06, 0.66, SLOT.a, (s) => s.box(x, y, 0, 0.13, 0.12, 0.7, 'white'));
  }
  return r;
}

// The mail van, about 5.4 long: a tall white body with a teal band and a mint line along it, a dark windscreen
// and cab windows, its sliding side door, bumpers, lamps, and four wheels (JOINT.wheel). Its amber hazard lamps
// (JOINT.flash) blink while it stands.
const VAN_WHEEL = 0.5;
function vanModel(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(-2.7, -1.05, 0.55, 5.0, 2.1, 2.45, 'white', 0.25);
    s.box(1.6, -1.0, 0.55, 1.15, 2.0, 1.15, 'white', 0.35);                     // the nose
    s.box(1.85, -0.95, 1.55, 0.55, 1.9, 0.95, 'glasscab', 0.12);                // the windscreen
    s.box(1.0, -1.07, 1.65, 0.8, 2.14, 0.75, 'glasscab', 0.05);                 // the cab's side windows
    s.box(-2.72, -1.07, 1.0, 5.0, 2.14, 0.38, 'wine');                           // the band
    s.box(-2.72, -1.07, 1.42, 3.6, 2.14, 0.1, 'sun');                            // the line
    s.box(-0.9, -1.08, 0.62, 1.5, 0.05, 2.2, 'clap');                            // the side door's seams
    s.box(-0.88, -1.1, 0.64, 1.46, 0.05, 2.16, 'white');
    s.box(-0.3, -1.14, 1.5, 0.3, 0.06, 0.08, 'dark');                            // its handle
    s.box(2.6, -1.0, 0.5, 0.3, 2.0, 0.35, 'dark', 0.1);                          // the bumpers
    s.box(-2.85, -1.0, 0.5, 0.3, 2.0, 0.35, 'dark', 0.1);
    for (const y of [-0.85, 0.6]) {
      s.box(2.7, y, 1.15, 0.08, 0.25, 0.2, 'headlamp');
      s.box(-2.8, y, 1.3, 0.08, 0.25, 0.45, 'taillamp');
    }
    for (const y of [-1.25, 1.05]) s.box(1.55, y, 1.85, 0.25, 0.2, 0.3, 'dark'); // the mirrors
  });
  for (const x of [1.75, -1.75]) {
    r.part(JOINT.wheel, x, VAN_WHEEL, SLOT.own, (s) => {
      for (const y of [-1.02, 0.72]) {
        s.rod([x, y, VAN_WHEEL], [x, y + 0.3, VAN_WHEEL], VAN_WHEEL, 'tyre', 10);
        s.rod([x, y - 0.02, VAN_WHEEL], [x, y + 0.32, VAN_WHEEL], 0.24, 'chrome', 6);
        s.box(x - 0.06, y - 0.03, VAN_WHEEL + 0.15, 0.12, 0.36, 0.12, 'steel');
      }
    });
  }
  // (Hazard lamps at the four corners, amber.)
  for (const [x, y] of [[2.62, -1.0], [2.62, 0.82], [-2.8, -1.0], [-2.8, 0.82]] as Pt2[]) {
    r.part(JOINT.flash, x, 1.0, SLOT.own, (s) => s.box(x, y, 0.9, 0.2, 0.2, 0.2, 'signal'));
  }
  return r;
}

// A delivery drone: a dark body with a mint stripe, four arms each with its rotor (a blurred disc), skids, and
// the parcel slung under it (JOINT.hat: shown only while it carries one).
function droneModel(): Rigged {
  const r = new Rigged();
  r.part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.box(-0.6, -0.45, 0.6, 1.2, 0.9, 0.42, 'white', 0.18);
    s.box(-0.62, -0.47, 0.75, 1.24, 0.94, 0.08, 'sun');
    s.box(0.55, -0.12, 0.66, 0.1, 0.24, 0.16, 'dark');
    for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as Pt2[]) {
      s.rod([0, 0, 0.85], [x * 1.05, y * 1.05, 0.95], 0.06, 'dark', 5);
      s.cylinder(x * 1.05, y * 1.05, 0.9, 0.08, 0.16, 'dark', 0.08, 6);
      s.cylinder(x * 1.05, y * 1.05, 1.08, 0.72, 0.03, 'glassoff', 0.72, 14);
    }
    for (const y of [-0.42, 0.42]) { s.box(-0.5, y - 0.04, 0, 1.0, 0.08, 0.08, 'dark'); s.box(-0.05, y - 0.04, 0.05, 0.1, 0.08, 0.6, 'dark'); }
    s.box(0.0, -0.1, 0.35, 0.2, 0.2, 0.2, 'signal');
  });
  r.part(JOINT.hat, 0, 0, SLOT.own, (s) => {
    s.box(-0.42, -0.42, -0.35, 0.84, 0.84, 0.78, { top: 'sand', side: 'pallet' }, 0.05);
    s.box(-0.44, -0.08, -0.36, 0.88, 0.16, 0.8, 'brand');
    for (const y of [-0.3, 0.3]) s.rod([0, y, 0.43], [0, y * 0.5, 0.62], 0.03, 'dark', 4);
  });
  return r;
}

// A jet of water: a thin column one unit tall (stretched to its height), with a crown of spray at its head.
function jetModel(): Rigged {
  return new Rigged().part(JOINT.none, 0, 0, SLOT.own, (s) => {
    s.cylinder(0, 0, 0, 0.24, 1, 'foam', 0.12, 8);
    s.blob(0, 0, 0.97, 0.55, 0.55, 0.2, 'foam', 1);
  });
}
// A ripple: a thin ring on the water, radius one (scaled as it spreads).
function rippleModel(): Rigged {
  return new Rigged().part(JOINT.none, 0, 0, SLOT.own, (s) => {
    const n = 24;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * TAU, a1 = ((k + 1) / n) * TAU;
      s.rod([Math.cos(a0), Math.sin(a0), 0], [Math.cos(a1), Math.sin(a1), 0], 0.035, 'foam', 3);
    }
  });
}

// — the dust behind the plough: soft puffs that rise a little, swell and fade, in the soil's colour —
const DUST = 14, DUST_EVERY = 0.42, DUST_LIFE = DUST * DUST_EVERY;
function dustMesh(dark: { value: number }) {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const at = new InstancedBufferAttribute(new Float32Array(DUST * 4), 4).setUsage(DynamicDrawUsage);
  g.setAttribute('iA', at);
  g.instanceCount = DUST;
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { uDark: dark, uDay: { value: new Color('#c9ae84') }, uNight: { value: new Color('#5d6b66') } },
    vertexShader: /* glsl */`
      attribute vec4 iA;
      varying vec2 vXy;
      varying float vA;
      void main() {
        vXy = position.xy;
        float k = clamp( iA.w / ${DUST_LIFE.toFixed(2)}, 0.0, 1.0 );
        vec3 at = iA.xyz + vec3( 0.894 * 3.5 * k, 0.6 + 1.6 * k, 0.447 * 3.5 * k );
        vA = smoothstep( 0.0, 0.12, k ) * ( 1.0 - k ) * ( 1.0 - k );
        vec4 p = viewMatrix * vec4( at, 1.0 );
        p.xy += position.xy * ( 0.7 + 2.3 * k );
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform float uDark;
      uniform vec3 uDay;
      uniform vec3 uNight;
      varying vec2 vXy;
      varying float vA;
      void main() {
        float r = length( vXy );
        if ( r >= 1.0 ) discard;
        float a = ( 1.0 - r * r ) * ( 1.0 - r * r ) * vA * 0.75;
        gl_FragColor = vec4( mix( uDay, uNight, uDark ) * ( 0.94 + 0.08 * vXy.y ), a );
      }`,
  });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, a: at.array as Float32Array, attr: at, dispose() { g.dispose(); m.dispose(); } };
}

// — where —

// The farm: the field south of the cold store (miniature.ts: field(640, 760, 350, 100), strips 12 wide along y:
// wheat, pasture, wheat, soil). The tractor ploughs the soil strip at x 724..736; the cows graze the pasture
// strips at 700..712 and 748..760; the scarecrow stands in the wheat at 712..724.
const PLOUGH = { x0: 727, x1: 733, y0: 768, y1: 852 };
const PLOUGH_SPEED = 3.2;
const COWS: { x: number; y: number; ry: number; off: number; paint: [MaterialName, MaterialName] }[] = [
  { x: 706, y: 790, ry: 10, off: 0, paint: ['white', 'dark'] },
  { x: 705.5, y: 822, ry: 9, off: 9.5, paint: ['trunk', 'trunk'] },
  { x: 754, y: 800, ry: 11, off: 4.2, paint: ['dark', 'dark'] },
  { x: 754.5, y: 834, ry: 8, off: 15.1, paint: ['white', 'dark'] },
  { x: 707, y: 842, ry: 7, off: 21.7, paint: ['white', 'dark'] },
];
const SCARECROW: Pt2 = [718, 806];
// The park (miniature.ts: the pond about (400, 410), 38 by 26; the path across it along x 470..474).
const JOG = { x: 400, y: 410, rx: 46, ry: 33 };
const DOG_WALK: Pt2[] = [[472, 372], [472, 470]];
// The fountain on the park's lawn by the corner of the loop (miniature.ts keeps the ground round it clear of
// trees): its middle, the basin's inner radius; and the ice-cream cart beside it with its queue.
const FOUNTAIN = { x: 346, y: 379, r: 4.4 };
const CART: Pt2 = [356.5, 372];
// (The queue: before the counter, and the place behind; the way the served one walks round and back; seconds each
// is served, and to step up.)
const QUEUE_AT: Pt2[] = [[CART[0] - 0.2, CART[1] + 2.1], [CART[0] - 0.2, CART[1] + 3.6]];
const QUEUE = 9, STEP_UP = 1.6, LEAVE = 1.4;
// The suburb's rows four and five (miniature.ts: rows of plots at y 360 + 32 j, each with its lane at +18.5..22.5;
// the lane down their east end at x 290..292.9; and the van's own link at their west end, x 117.5..122).
const VAN_LOOP: Pt2[] = [[291.4, 508.5], [119.8, 508.5], [119.8, 540.5], [291.4, 540.5]];
// Its stops: where along the loop it stands (x), and the mailbox it goes to (the box's x and y).
const MAIL: { x: number; box: Pt2 }[] = [
  { x: 271, box: [270, 505.7] }, { x: 215, box: [214, 505.7] }, { x: 159, box: [158, 505.7] },
  { x: 145, box: [146, 537.7] }, { x: 201, box: [202, 537.7] }, { x: 257, box: [258, 537.7] },
];
// The drone's way: from over your yard's shop (hovering over its roof) down to the lawn by the park's kiosk, and
// back (x, y; how high it cruises; how high it waits at each end).
const DRONE = { a: [476, 681] as Pt2, b: [357, 505] as Pt2, z: 26, padA: 15, padB: 0.45 };

export interface Rounds {
  // Static pieces (the scarecrow, the mailboxes), into the tile at a place.
  plant(tileAt: (x: number, y: number) => Shapes): void;
  update(seconds: number): void;
  dispose(): void;
}

const place: Place = { x: 0, y: 0, yaw: 0 };
const P0: [number, number] = [0, 0], P1: [number, number] = [0, 0], P2: [number, number] = [0, 0];
const ease = (q: number) => smooth(q);

export function createRounds(kit: Kit): Rounds {
  const { lean, put, posed, dressed } = kit;
  const owned: { dispose(): void }[] = [];
  const dark = { value: 0 };

  // — the farm —
  const tractor = kit.cast(tractorModel(), 1);
  const plough: Path = roundPath([{ x: PLOUGH.x0, y: PLOUGH.y0 }, { x: PLOUGH.x0, y: PLOUGH.y1 }, { x: PLOUGH.x1, y: PLOUGH.y1 }, { x: PLOUGH.x1, y: PLOUGH.y0 }], true, 0, 2.9);
  const tractorAt = (t: number, out: Place) => {
    // (Slower round the headland turns: its speed eases down into them and up out of them.)
    const L = plough.length, d = ((t * PLOUGH_SPEED) % L + L) % L;
    return alongInto(plough, d, out);
  };
  const dust = lean ? null : dustMesh(dark);
  if (dust) { kit.scene.add(dust.mesh); owned.push(dust); }
  const cows = kit.cast(cowModel(), lean ? 2 : COWS.length);
  const herd = lean ? COWS.slice(0, 2) : COWS;
  herd.forEach((c, i) => dressed(cows, i, c.paint[0], c.paint[1]));
  cows.look.needsUpdate = true;
  const herdWays = herd.map((c) => {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; pts.push({ x: c.x + Math.cos(a) * 2.6, y: c.y + Math.sin(a) * c.ry }); }
    return roundPath(pts, true, 0, 2.2);
  });

  // — people: the joggers, the dog walker, the mail carrier —
  const JOGGERS = lean ? 0 : 2, WALKER = lean ? -1 : JOGGERS, CARRIER = lean ? 0 : JOGGERS + 1;
  const folk = kit.cast(person(), CARRIER + 1);
  if (!lean) {
    dressed(folk, 0, 'brand', 'dark', null, 'dark');
    dressed(folk, 1, 'sun', 'panel', null, 'trunk');
    dressed(folk, WALKER, 'sand', 'wine', null, 'roof');
  }
  dressed(folk, CARRIER, 'wine', 'wine', 'wine', 'dark');
  folk.look.needsUpdate = true;
  const dog = lean ? null : kit.cast(dogModel(), 1);
  if (dog) { dressed(dog, 0, 'trunk'); dog.look.needsUpdate = true; }
  const lead = lean ? null : kit.cast(new Rigged().part(JOINT.none, 0, 0, SLOT.own, (s) => s.cylinder(0, 0, 0, 1, 1, 'dark', 1, 4)), 1);
  const jogWay = (() => {
    const pts = [];
    for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; pts.push({ x: JOG.x + Math.cos(a) * JOG.rx, y: JOG.y + Math.sin(a) * JOG.ry }); }
    return roundPath(pts, true, 0, 6);
  })();
  const walkWay = roundPath(DOG_WALK.map(([x, y]) => ({ x, y })), false, 0, 1);

  // — the mail van —
  const van = kit.cast(vanModel(), 1);
  const vanWay = roundPath(VAN_LOOP.map(([x, y]) => ({ x, y })), true, 0, 2.4);
  // (Each stop's distance along the loop.)
  const stopAt = MAIL.map((s) => (s.box[1] < 520 ? 291.4 - s.x : (291.4 - 119.8) + 32 + (s.x - 119.8)));
  const VAN_SPEED = 5.5, STOP = 7.5, BRAKE = 1.4;
  // The van's timetable for one round: for each stop, when it arrives and leaves; the round's length in seconds.
  const legs: { d0: number; d1: number; t0: number; t1: number }[] = [];
  let vanRound = 0;
  {
    let d = 0;
    for (const s of [...stopAt, vanWay.length + stopAt[0]]) {
      const run = s - d, time = run / VAN_SPEED + BRAKE;
      legs.push({ d0: d, d1: s, t0: vanRound, t1: vanRound + time });
      vanRound += time + STOP;
      d = s;
    }
    vanRound -= STOP;
  }
  // (Where it is at a moment of its round, and how long it has stood, or -1 while it drives.)
  const vanAt = (t: number) => {
    const u = ((t % vanRound) + vanRound) % vanRound;
    for (let k = 0; k < legs.length; k++) {
      const g = legs[k];
      if (u < g.t1) {
        // A leg: off from the stop, up to speed, and easing to a halt at the next (smoothstep in distance).
        const q = Math.max(0, (u - g.t0) / (g.t1 - g.t0));
        return { d: g.d0 + (g.d1 - g.d0) * ease(q), stood: -1, stop: k - 1, q };
      }
      if (k < legs.length - 1 && u < g.t1 + STOP) return { d: g.d1, stood: u - g.t1, stop: k, q: 1 };
    }
    return { d: 0, stood: -1, stop: -1, q: 0 };
  };

  // — the drone —
  const drone = lean ? null : kit.cast(droneModel(), 1);
  const DRONE_RUN = Math.hypot(DRONE.b[0] - DRONE.a[0], DRONE.b[1] - DRONE.a[1]) / 9, DRONE_UP = 4, DRONE_REST = 3.5;
  const DRONE_ROUND = 2 * (DRONE_UP * 2 + DRONE_RUN + DRONE_REST);

  // — the fountain: a tall jet in the middle that climbs and falls back, a ring of eight small ones around it that
  // leap in turn, and ripples spreading from the middle to the basin's wall —
  const JETS = 9, RIPPLES = lean ? 2 : 4;
  const jets = kit.cast(jetModel(), JETS), ripples = kit.cast(rippleModel(), RIPPLES);
  // The people round it: two who stand and talk by the basin, and the cart's queue of three (shuffling up).
  const CROWD = lean ? 0 : 5;
  const crowd = CROWD ? kit.cast(person(), CROWD) : null;
  const queueWay = roundPath([[CART[0] - 0.2, CART[1] + 2.1], [CART[0] - 2.8, CART[1] + 2.9], [CART[0] - 2.8, CART[1] + 6.4], [CART[0] - 0.2, CART[1] + 5.6], [CART[0] - 0.2, CART[1] + 3.6]].map(([x, y]) => ({ x, y })), false, 0, 1.2);
  if (crowd) {
    const looks: [MaterialName, MaterialName, MaterialName][] = [['sun', 'dark', 'trunk'], ['white', 'wine', 'dark'], ['wine', 'sand', 'roof'], ['sand', 'dark', 'dark'], ['brandlight', 'panel', 'trunk']];
    looks.forEach(([a, b, d], i) => dressed(crowd, i, a, b, null, d));
    crowd.look.needsUpdate = true;
  }

  // The soft shades on the ground: the tractor, each cow, each person, the dog, the van; the drone's.
  const nShade = 1 + herd.length + CARRIER + 1 + (dog ? 1 : 0) + 1 + (drone ? 1 : 0) + CROWD;
  const shades = kit.shades(nShade);

  // A person walking or running along: legs and arms swinging by the distance gone.
  const stride = (i: number, x: number, y: number, yaw: number, d: number, pace: number, run: number, s: number) => {
    const step = 1.35 + run * 0.9, phase = (d / step) * Math.PI, swing = Math.sin(phase);
    const bob = (0.07 + run * 0.16) * pace * (0.5 - 0.5 * Math.cos(phase * 2));
    put(folk.m, i, x, y, bob, yaw + run * 0.02 * swing, s);
    // (A runner's arms bent up and pumping; a walker's hanging and swinging.)
    posed(folk, i, (0.52 + run * 0.25) * pace * swing, (0.44 + run * 0.2) * pace * swing, run * 0.9, run * 0.9);
  };

  let shadeAt = 0;
  const shade = (x: number, y: number, yaw: number, sx: number, sy: number) => kit.put(shades.m, shadeAt++, x, y, 0.17, yaw, sx, 1, sy);

  return {
    plant(tileAt) {
      // The scarecrow: a post, its arms on a cross bar in an old mint shirt, a straw hat.
      const [sx, sy] = SCARECROW, o = tileAt(sx, sy);
      o.cylinder(sx, sy, 0, 0.14, 4.6, 'trunk', 0.12, 6);
      o.box(sx - 0.15, sy - 1.6, 3.2, 0.3, 3.2, 0.22, 'trunk');
      o.box(sx - 0.38, sy - 0.55, 2.4, 0.76, 1.1, 1.3, 'sun', 0.15);
      o.box(sx - 0.3, sy - 1.5, 3.05, 0.6, 0.95, 0.5, 'sun', 0.1);
      o.box(sx - 0.3, sy + 0.55, 3.05, 0.6, 0.95, 0.5, 'sun', 0.1);
      o.box(sx - 0.39, sy - 0.56, 2.4, 0.78, 1.12, 0.14, 'wine');
      o.blob(sx, sy, 4.1, 0.42, 0.42, 0.45, 'canvas', 1);
      o.cylinder(sx, sy, 4.45, 0.95, 0.08, 'wheat', 0.95, 12);
      o.cylinder(sx, sy, 4.5, 0.45, 0.42, 'wheat', 0.38, 10);
      // The fountain's basin: a low stone wall round the water, its coping, a pedestal in the middle with its bowl,
      // and lamps under the water's edge (lit by night).
      {
        const { x, y, r } = FOUNTAIN, f = tileAt(x, y);
        f.cylinder(x, y, 0, r + 0.9, 0.85, 'concrete', r + 0.9, 28);
        f.cylinder(x, y, 0.85, r + 1.05, 0.18, 'white', r + 1.05, 28);
        f.cylinder(x, y, 0.86, r, 0.18, 'water', r, 28);
        f.cylinder(x, y, 0.9, 0.7, 1.4, 'white', 0.5, 12);
        f.cylinder(x, y, 2.2, 1.7, 0.35, 'white', 2.0, 16);
        f.cylinder(x, y, 2.4, 1.5, 0.08, 'water', 1.5, 16);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU + 0.2;
          f.box(x + Math.cos(a) * (r - 0.35) - 0.18, y + Math.sin(a) * (r - 0.35) - 0.18, 0.7, 0.36, 0.36, 0.2, 'lamp');
        }
        // The cart: a box on two wheels under a striped awning, mint and sand, a handle and a stand.
        const [cx, cy] = CART, c = tileAt(cx, cy);
        c.box(cx - 1.5, cy - 0.8, 0.7, 3.0, 1.6, 1.5, 'white', 0.15);
        c.box(cx - 1.52, cy - 0.82, 1.6, 3.04, 1.64, 0.3, 'sun');
        c.box(cx - 1.4, cy - 0.7, 2.2, 2.8, 1.4, 0.12, 'steel');
        for (const y2 of [cy - 0.85, cy + 0.65]) c.rod([cx - 0.4, y2, 0.45], [cx - 0.4, y2 + 0.2, 0.45], 0.45, 'tyre', 10);
        c.box(cx + 1.3, cy - 0.06, 0.0, 0.12, 0.12, 0.75, 'dark');
        c.rod([cx - 1.5, cy, 1.9], [cx - 2.4, cy, 1.2], 0.06, 'dark', 4);
        c.cylinder(cx, cy, 2.3, 0.06, 2.2, 'dark', 0.06, 4);
        for (let k = 0; k < 8; k++) {
          const a0 = (k / 8) * TAU, a1 = ((k + 1) / 8) * TAU, R = 2.3;
          c.rod([cx + Math.cos(a0) * R, cy + Math.sin(a0) * R, 3.9], [cx + Math.cos(a1) * R, cy + Math.sin(a1) * R, 3.9], 0.12, k % 2 ? 'sun' : 'white', 4);
        }
        c.cylinder(cx, cy, 3.9, 2.3, 0.75, 'sun', 0.15, 8);
        c.cylinder(cx, cy, 3.92, 2.1, 0.55, 'white', 0.12, 8);
      }
      // The mailboxes on their posts by the lanes, each at the front of its plot: a dark box, a coral flag.
      for (const m of MAIL) {
        const [bx, by] = m.box, b = tileAt(bx, by);
        b.box(bx - 0.08, by - 0.08, 0, 0.16, 0.16, 1.25, 'dark');
        b.box(bx - 0.4, by - 0.28, 1.25, 0.8, 0.56, 0.55, 'wine', 0.12);
        b.box(bx + 0.28, by + 0.28, 1.45, 0.06, 0.06, 0.5, 'brand');
      }
    },
    update(t) {
      shadeAt = 0;
      dark.value += ((kit.scene.userData.dark === true ? 1 : 0) - dark.value) * 0.2;

      // The tractor and its plough's dust.
      tractorAt(t, place);
      const roll = -(((t * PLOUGH_SPEED) / TRACTOR_REAR) % TAU);
      // (A little rocking over the furrows.)
      put(tractor.m, 0, place.x, place.y, 0.03 * Math.sin(t * 7.1), place.yaw);
      posed(tractor, 0, 0, 0, 0, roll);
      shade(place.x - Math.cos(place.yaw) * 0.6, place.y - Math.sin(place.yaw) * 0.6, place.yaw, 4.2, 2.4);
      tractor.mesh.instanceMatrix.needsUpdate = true;
      tractor.pose.needsUpdate = true;
      if (dust) {
        const now = Math.floor(t / DUST_EVERY);
        for (let k = 0; k < DUST; k++) {
          const tb = (now - k) * DUST_EVERY, age = t - tb;
          tractorAt(tb, place);
          const bx = place.x - Math.cos(place.yaw) * 3.6, by = place.y - Math.sin(place.yaw) * 3.6;
          dust.a[k * 4] = bx; dust.a[k * 4 + 1] = 0; dust.a[k * 4 + 2] = by; dust.a[k * 4 + 3] = age;
        }
        dust.attr.needsUpdate = true;
      }

      // The cows: each on its own slow cycle of grazing, looking up and about, and ambling on a few steps.
      const C = 26;
      for (let i = 0; i < herd.length; i++) {
        const c = herd[i], u = t + c.off, lap = Math.floor(u / C), v = u - lap * C, way = herdWays[i];
        // (Ambles from 15 s to 21 s of each cycle: 4 along its round.)
        const walk = ease((v - 15) / 6), d = ((lap + walk) * 4) % way.length;
        alongInto(way, d, place);
        const moving = v > 15 && v < 21 ? Math.sin(((v - 15) / 6) * Math.PI) : 0;
        // Head down to the grass, nibbling; up at 10 s to look about, down again at 21.5 s.
        const up = ease((v - 10) / 1.4) * (1 - ease((v - 21.5) / 1.6));
        const nibble = (1 - up) * 0.06 * Math.sin(u * 5.5);
        const look = up * 0.35 * Math.sin(u * 0.7 + i);
        const legs = 0.38 * moving * Math.sin((d / 1.1) * Math.PI);
        put(cows.m, i, place.x, place.y, 0, place.yaw + look * 0.25, 1.3);
        posed(cows, i, legs, 0, 0.35 * Math.sin(u * 1.9 + i) + 0.12 * Math.sin(u * 4.3), -0.75 + up * 0.9 + nibble);
        shade(place.x, place.y, place.yaw, 2.8, 1.6);
      }
      cows.mesh.instanceMatrix.needsUpdate = true;
      cows.pose.needsUpdate = true;

      // The joggers round the pond, one each way, at a runner's pace.
      for (let i = 0; i < JOGGERS; i++) {
        const L = jogWay.length, dir = i ? -1 : 1, d = (((t * (5.2 - i * 0.5) + i * 60) % L) + L) % L;
        alongInto(jogWay, dir > 0 ? d : L - d, place);
        const yaw = place.yaw + (dir > 0 ? 0 : Math.PI);
        stride(i, place.x, place.y, yaw, d, 1, 1, 0.98);
        shade(place.x, place.y, yaw, 0.75, 0.75);
      }
      // The dog walker along the path and back, stopping at each end for the dog to sniff about.
      if (dog && lead && WALKER >= 0) {
        const L = walkWay.length, v = 1.7, pause = 4.5, leg = L / v, cycle = 2 * (leg + pause);
        const u = ((t % cycle) + cycle) % cycle, back = u >= leg + pause, r = back ? u - leg - pause : u;
        const q = Math.min(1, r / leg), e = ease(q), d = L * e, pace = r < leg ? Math.min(1, 4 * q * (1 - q) * 2.5) : 0;
        const turn = r >= leg ? ease((r - leg - pause * 0.55) / (pause * 0.4)) : 0;
        alongInto(walkWay, back ? L - d : d, place);
        const yaw = place.yaw + (back ? Math.PI : 0) + turn * Math.PI;
        const wx = place.x, wy = place.y;
        stride(WALKER, wx, wy, yaw, d, pace, 0, 1);
        // The lead hand forward a little.
        posed(folk, WALKER, 0.52 * pace * Math.sin((d / 1.35) * Math.PI), 0.3 * pace * Math.sin((d / 1.35) * Math.PI), 0.45, 0.05);
        shade(wx, wy, yaw, 0.75, 0.75);
        // The dog trots ahead; at a stop it noses about in front of its walker, and turns with them.
        const sniff = r >= leg ? Math.sin((r - leg) * 1.3) : 0;
        const dyaw = yaw + 0.5 * sniff * (1 - turn) + 0.2 * Math.sin(t * 1.1);
        const reach = 2.6 + 0.4 * sniff;
        const dx = wx + Math.cos(yaw) * reach + Math.cos(yaw + 1.57) * 0.6, dy = wy + Math.sin(yaw) * reach + Math.sin(yaw + 1.57) * 0.6;
        const trot = pace > 0.05 ? Math.sin((d / 0.55) * Math.PI) * 0.6 * pace : 0.1 * sniff;
        put(dog.m, 0, dx, dy, 0, dyaw, 1.1);
        posed(dog, 0, trot, 0, 0, 0);
        shade(dx, dy, dyaw, 0.9, 0.5);
        dog.mesh.instanceMatrix.needsUpdate = true;
        dog.pose.needsUpdate = true;
        // The lead: from the walker's hand to the dog's collar, sagging a little.
        const hx = wx + Math.cos(yaw) * 0.5 + Math.cos(yaw + 1.57) * 0.6, hy = wy + Math.sin(yaw) * 0.5 + Math.sin(yaw + 1.57) * 0.6, hz = 1.75;
        const cx = dx + Math.cos(dyaw) * 0.55, cy = dy + Math.sin(dyaw) * 0.55, cz = 1.0;
        const lm = lead.m;
        lm[0] = 0.03; lm[1] = 0; lm[2] = 0; lm[3] = 0;
        lm[4] = cx - hx; lm[5] = cz - hz; lm[6] = cy - hy; lm[7] = 0;
        lm[8] = 0; lm[9] = 0; lm[10] = 0.03; lm[11] = 0;
        lm[12] = hx; lm[13] = hz; lm[14] = hy; lm[15] = 1;
        lead.mesh.instanceMatrix.needsUpdate = true;
      }

      // The mail van on its round, and its carrier.
      const vs = vanAt(t);
      alongInto(vanWay, vs.d % vanWay.length, place);
      const vx = place.x, vy = place.y, vyaw = place.yaw;
      // (Settling on its springs as it stops, and a lean back as it pulls away.)
      const pitch = vs.stood >= 0 ? 0.04 * Math.exp(-vs.stood * 3) * Math.sin(vs.stood * 9) : 0;
      put(van.m, 0, vx, vy, Math.abs(pitch), vyaw);
      const blink = vs.stood >= 0 && vs.stood < STOP - 0.6 ? (Math.sin(vs.stood * TAU * 0.9) > 0 ? 1 : 0) : 0;
      posed(van, 0, blink, 0, 0, -((vs.d / VAN_WHEEL) % TAU));
      shade(vx, vy, vyaw, 3.4, 1.7);
      van.mesh.instanceMatrix.needsUpdate = true;
      van.pose.needsUpdate = true;
      // The carrier: in the van (out of sight, folded away) unless it stands at a stop: out of its side door, a
      // few steps to the box, the arm out to post, and back. (Their way: from the door to the box.)
      if (vs.stood >= 0 && vs.stop >= 0 && vs.stop < MAIL.length) {
        const s = vs.stood, box = MAIL[vs.stop].box, c = Math.cos(vyaw), sn = Math.sin(vyaw);
        // (Which side of the van the box is on, and three places: inside its side door, on the step out of it,
        // and before the box.)
        const side = (box[1] - vy) * c - (box[0] - vx) * sn > 0 ? 1 : -1;
        const at = (lat: number, fwd: number, out: [number, number]) => { out[0] = vx + c * fwd - sn * lat * side; out[1] = vy + sn * fwd + c * lat * side; };
        at(0.35, -0.2, P0); at(1.75, -0.2, P1);
        P2[0] = box[0] - c * 0.1; P2[1] = box[1] + (P1[1] > box[1] ? 1.0 : -1.0);
        // Out of the door (0.3..1 s), over to the box (1..2.4), posting (2.4..3.6), back (3.6..5), in (5..5.7).
        const k1 = ease((s - 0.3) / 0.7) * (1 - ease((s - 5) / 0.7)), k2 = ease((s - 1) / 1.4) * (1 - ease((s - 3.6) / 1.4));
        const px = P0[0] + (P1[0] - P0[0]) * k1 + (P2[0] - P1[0]) * k2, py = P0[1] + (P1[1] - P0[1]) * k1 + (P2[1] - P1[1]) * k2;
        const there = s > 0.15 && s < 6;
        const toBox = Math.atan2(P2[1] - P1[1], P2[0] - P1[0]);
        const yaw = s < 3.3 ? toBox : toBox + Math.PI * ease((s - 3.3) / 0.5);
        const moving = (s > 0.3 && s < 2.4) || (s > 3.6 && s < 5.7);
        const sw = moving ? Math.sin(s * 5.2) : 0;
        put(folk.m, CARRIER, px, py, 0, yaw, there ? 1 : 0);
        const posting = ease((s - 2.3) / 0.4) * (1 - ease((s - 3.5) / 0.4));
        posed(folk, CARRIER, 0.5 * sw, 0.4 * sw, 0.1 + posting * 1.35, 0.25);
        shade(px, py, yaw, there ? 0.75 : 0, there ? 0.75 : 0);
      } else {
        put(folk.m, CARRIER, vx, vy, 0, vyaw, 0);
        shade(vx, vy, 0, 0, 0);
      }

      // The drone: lifts off from over the yard, crosses at its cruising height nose down, lowers to the kiosk,
      // sets its parcel down, and goes back empty; then round again with the next.
      if (drone) {
        const u = ((t % DRONE_ROUND) + DRONE_ROUND) % DRONE_ROUND, half = DRONE_ROUND / 2, out = u < half, w = out ? u : u - half;
        const [ax, ay] = out ? DRONE.a : DRONE.b, [bx, by] = out ? DRONE.b : DRONE.a;
        const za = out ? DRONE.padA : DRONE.padB, zb = out ? DRONE.padB : DRONE.padA;
        let x = ax, y = ay, z = za;
        if (w < DRONE_UP) z = za + (DRONE.z - za) * ease(w / DRONE_UP);
        else if (w < DRONE_UP + DRONE_RUN) {
          const q = (w - DRONE_UP) / DRONE_RUN, e = ease(q);
          x = ax + (bx - ax) * e; y = ay + (by - ay) * e; z = DRONE.z + 1.2 * Math.sin(q * Math.PI);
        } else if (w < DRONE_UP * 2 + DRONE_RUN) { x = bx; y = by; z = DRONE.z + (zb - DRONE.z) * ease((w - DRONE_UP - DRONE_RUN) / DRONE_UP); }
        else { x = bx; y = by; z = zb; }
        const yaw = Math.atan2(by - ay, bx - ax), hover = 0.12 * Math.sin(t * 2.3);
        // (It carries the parcel out; it lets it go once it has set down at the kiosk.)
        const carrying = out && w < DRONE_UP * 2 + DRONE_RUN + 0.6;
        put(drone.m, 0, x, y, z + hover, yaw, 1.2);
        dressed(drone, 0, null, null, carrying ? 'white' : null);
        drone.look.needsUpdate = true;
        drone.mesh.instanceMatrix.needsUpdate = true;
        shade(x, y, yaw, 1.4 * Math.max(0.3, 1 - z / 40), 1.4 * Math.max(0.3, 1 - z / 40));
      }
      // The fountain.
      {
        const { x, y, r } = FOUNTAIN;
        // (The middle jet: up over 3 s to its full height, holds, falls back in 2 s; a pause; and again.)
        const P = 11, u = ((t % P) + P) % P;
        const up = ease(u / 3) * (1 - ease((u - 7) / 2)), h = 1.2 + 6.4 * up + 0.2 * Math.sin(t * 9.1);
        put(jets.m, 0, x, y, 2.45, 0, 1 + 0.4 * up, h, 1 + 0.4 * up);
        for (let k = 0; k < 8; k++) {
          // (The ring: each leaps in turn, chasing round the basin.)
          const a = (k / 8) * TAU, q = ((t * 0.55 - k / 8) % 1 + 1) % 1, leap = Math.sin(Math.PI * Math.min(1, q / 0.45)) * (q < 0.45 ? 1 : 0);
          const jh = 0.25 + 2.6 * leap;
          put(jets.m, 1 + k, x + Math.cos(a) * (r - 1.0), y + Math.sin(a) * (r - 1.0), 0.95, 0, 0.8, jh, 0.8);
        }
        for (let k = 0; k < RIPPLES; k++) {
          const q = ((t / 4 + k / RIPPLES) % 1 + 1) % 1, rr = 2.0 + (r - 2.1) * q;
          put(ripples.m, k, x, y, 1.05, 0, rr, 1, rr);
        }
        jets.mesh.instanceMatrix.needsUpdate = true;
        ripples.mesh.instanceMatrix.needsUpdate = true;
        if (crowd) {
          // Two by the basin, talking (a hand now and then); and the queue at the cart, its front one served
          // and stepping away round the cart, the others shuffling up a place, every 9 s.
          for (let i = 0; i < 2; i++) {
            const a = 2.45 + i * 0.5, px = x + Math.cos(a) * (r + 2.2), py = y + Math.sin(a) * (r + 2.2);
            const face = Math.atan2(y - py, x - px) + (i ? -1.1 : 1.1), sp = Math.max(0, Math.sin(t * 0.6 + i * 2.5));
            put(crowd.m, i, px, py, 0, face, 0.97 + i * 0.05);
            posed(crowd, i, 0.03 * Math.sin(t * 0.8 + i), 0, 0.1 + sp * (0.7 + 0.25 * Math.sin(t * 5.3 + i)), 0.05);
            shade(px, py, face, 0.75, 0.75);
          }
          // The cart's queue: three who take turns. Each is served at the counter (an arm out for the cone),
          // walks off round the lawn licking it and comes back to wait behind the next, who steps up.
          for (let k = 0; k < 3; k++) {
            const i = 2 + k, tau = (((t + k * QUEUE) % (3 * QUEUE)) + 3 * QUEUE) % (3 * QUEUE);
            let qx = QUEUE_AT[0][0], qy = QUEUE_AT[0][1], yaw = -Math.PI / 2, sw = 0, arm = 0.05;
            if (tau < QUEUE - STEP_UP - LEAVE) arm = 0.1 + 1.2 * ease((tau - 2) / 0.6) * (1 - ease((tau - 5) / 0.6));
            else if (tau < 2 * QUEUE) {
              // (Away a little before the next steps up, so the two never meet at the counter.)
              const d = ((tau - (QUEUE - STEP_UP - LEAVE)) / (QUEUE + STEP_UP + LEAVE)) * queueWay.length;
              alongInto(queueWay, d, place);
              qx = place.x; qy = place.y; yaw = place.yaw; sw = Math.sin(d * 2.3); arm = 0.9;
            } else {
              const e = ease((tau - (3 * QUEUE - STEP_UP)) / STEP_UP);
              qx = QUEUE_AT[1][0] + (QUEUE_AT[0][0] - QUEUE_AT[1][0]) * e; qy = QUEUE_AT[1][1] + (QUEUE_AT[0][1] - QUEUE_AT[1][1]) * e;
              sw = e > 0 && e < 1 ? Math.sin(e * Math.PI * 2) : 0;
            }
            put(crowd.m, i, qx, qy, 0, yaw, 1);
            posed(crowd, i, 0.45 * sw, 0.35 * sw, arm, 0.05);
            shade(qx, qy, yaw, 0.75, 0.75);
          }
          crowd.mesh.instanceMatrix.needsUpdate = true;
          crowd.pose.needsUpdate = true;
        }
      }
      folk.mesh.instanceMatrix.needsUpdate = true;
      folk.pose.needsUpdate = true;
      shades.done();
    },
    dispose() { for (const o of owned) o.dispose(); },
  };
}
