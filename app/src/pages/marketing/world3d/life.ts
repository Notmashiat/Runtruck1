// The life of the world: everything that moves but the road's vehicles. People who walk with a stride, stand
// in pairs and talk, wave a truck back; forklifts that fetch a pallet, lift it, carry it and set it down; the
// port's cranes working a container between the ship and the quay; the container depot across the road from
// your yard, where a gantry crane on rails loads and unloads the yard tractors that come round to it through a
// gate whose barrier lifts for them; birds crossing high; and the wind in the trees and the flags.
//
// Nothing here is rebuilt as it moves. Each kind of figure is one small model drawn many times (instancing),
// its limbs, forks and wheels moved in the vertex shader by a few numbers per instance (models/figures.ts);
// the wind is a few lines in the standing world's own vertex shader, read from a byte or two per vertex. Each
// frame costs a loop over a few dozen figures writing numbers into arrays made once.
//
// It all runs on the scene's own clock (scene.ts: View3D.seconds), so it comes to rest, and goes on, with the
// rest of the world.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, type Material, MeshBasicMaterial, MeshDepthMaterial,
  type MeshStandardMaterial, type Scene,
} from 'three';
import { DEPOT, LOADER_FORKS, LOOP, type JobAt, type Tag, type World } from '../miniature';
import type { Shapes } from './geometry';
import {
  FORKS_FROM, JOINT, Rigged, SLOT, TRAILER_BOX, WHEEL_FRONT, WHEEL_REAR, YARD_WHEEL, barrier, bird, forklift, palletLoad, person,
  yardTractor, yardTrailer,
} from './models/figures';
import { CRANE, CRANE_BOX, DEPOT_BOX, GANTRY, SPREADER, craneBox, craneSpreader, craneTrolley, depotBox } from './models/port';
import { M, type MaterialName } from './palette';
import { alongInto, distanceTo, roundPath, smooth, type Heading, type Path, type Place } from './path';
import type { Mover } from './scene';
import { createAmbient } from './ambient';
import { createNightFx } from './nightfx';
import { createStory, type Story } from './story';
import { createRounds } from './rounds';

export interface LifeHost {
  scene: Scene;
  world: World;
  lean: boolean;
  // A surface as a mover's (scene.ts: surface), for the figures to be drawn with.
  surface(): MeshStandardMaterial;
  // The soft shade under what moves: its material is kept as dark as the theme has it.
  shade(mat: MeshBasicMaterial): void;
  // A moment for the page between one part and the next, if it is due (lib/slices.ts; scene.ts: breathe).
  breathe?(): Promise<void> | undefined;
}
export interface Life {
  // The wind, for a surface (or a shadow's) of the standing world: its vertices that say so sway.
  wind(m: Material): void;
  // A thing of the standing world just drawn into `out` from vertex `from`: noted if the wind moves it.
  grown(tag: Tag, out: Shapes, from: number): void;
  // What life itself stands in the world (flags on their poles), into the tile at a place.
  plant(tileAt: (x: number, y: number) => Shapes): void;
  // A tile's geometry, made from `shapes`: given what its vertices need for the wind.
  sway(shapes: Shapes, g: BufferGeometry): void;
  // One of the two forklifts that load and unload your trailer, placed by the page (JourneyWorld.tsx).
  forklift(at: JobAt): Mover;
  // What the page still places but life now moves itself (the yard's forklifts, the walkers): nothing.
  idle: Mover;
  update(seconds: number): void;
  // Where the journey is (the page's moment, miniature.ts), for what happens at its steps (story.ts).
  story: Story['at'];
  dispose(): void;
}

const HEADING_YAW: Record<Heading, number> = { x: 0, y: Math.PI / 2, '-x': Math.PI, '-y': -Math.PI / 2 };
const TAU = Math.PI * 2;
const hash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

// — the puppet's shader: what moves a figure's parts —

const RIG_HEAD = /* glsl */`
attribute vec4 rig;
attribute vec4 aPose;
attribute vec4 aLook;
vec2 rigTurn = vec2( 1.0, 0.0 );
float rigLift = 0.0;
float rigGrow = 1.0;
float rigRoll = 0.0;
void rigSet() {
  float j = rig.x, a = 0.0;
  if ( j > 0.5 ) {
    if ( j < 1.5 ) a = aPose.x;
    else if ( j < 2.5 ) a = -aPose.x;
    else if ( j < 3.5 ) a = aPose.w - aPose.y;
    else if ( j < 4.5 ) a = aPose.z + aPose.y;
    else if ( j < 5.5 ) rigLift = aPose.z;
    else if ( j < 6.5 ) a = aPose.w;
    else if ( j < 7.5 ) a = aPose.w * ${(WHEEL_FRONT / WHEEL_REAR).toFixed(4)};
    else if ( j < 8.5 ) rigGrow = aLook.z > 0.5 ? 1.0 : 0.0;
    else if ( j < 9.5 ) rigGrow = aPose.x;
    else if ( j < 10.5 ) rigRoll = aPose.x;
    else rigRoll = -aPose.x;
  }
  rigTurn = vec2( cos( a ), sin( a ) );
}
float rigMat( float own ) {
  float s = rig.y;
  return s < 0.5 ? own : s < 1.5 ? aLook.x : s < 2.5 ? aLook.y : s < 3.5 ? aLook.z : s < 4.5 ? aLook.w : ( aLook.z > 0.5 ? ${M.white.toFixed(1)} : aLook.x );
}
`;
const RIG_NORMAL = /* glsl */`
  rigSet();
  objectNormal.xy = vec2( rigTurn.x * objectNormal.x - rigTurn.y * objectNormal.y, rigTurn.y * objectNormal.x + rigTurn.x * objectNormal.y );
  if ( rigRoll != 0.0 ) {
    float rc = cos( rigRoll ), rs = sin( rigRoll );
    objectNormal.zy = vec2( rc * objectNormal.z - rs * objectNormal.y, rs * objectNormal.z + rc * objectNormal.y );
  }
`;
const RIG_POSITION = /* glsl */`
  {
    vec2 q = transformed.xy - rig.zw;
    q = vec2( rigTurn.x * q.x - rigTurn.y * q.y, rigTurn.y * q.x + rigTurn.x * q.y );
    if ( rigRoll != 0.0 ) {
      float rc = cos( rigRoll ), rs = sin( rigRoll ), rz = transformed.z;
      transformed.z = rc * rz - rs * q.y;
      q.y = rs * rz + rc * q.y;
    }
    transformed.xy = rig.zw + q * rigGrow;
    transformed.z *= rigGrow;
    transformed.y += rigLift;
  }
`;

// — the wind's shader: what sways the standing world —
// A vertex's `sway`: how much it moves (0: not at all), its own phase, and what it is (0 a tree's crown, 1 a
// flag's cloth, 2 what floats at its moorings). The wind blows toward WIND; gusts travel across the land.
const WIND: [number, number] = [0.894, 0.447];
const WIND_HEAD = /* glsl */`
attribute vec4 sway;
uniform float uWindT;
`;
const WIND_POSITION = /* glsl */`
  if ( sway.x > 0.0 ) {
    float wk = sway.z * 255.0, wp = sway.y * 6.2832, ww = sway.x;
    if ( wk < 0.5 ) {
      float gust = 0.55 + 0.45 * sin( uWindT * 0.5 - ( position.x * 0.894 + position.z * 0.447 ) * 0.05 );
      float a = sin( uWindT * 1.9 + wp ) + 0.4 * sin( uWindT * 3.3 + wp * 2.3 );
      float along = ww * ( 0.16 * gust + 0.25 * gust * a );
      float across = ww * 0.09 * sin( uWindT * 1.3 + wp * 1.7 );
      transformed.x += along * 0.894 - across * 0.447;
      transformed.z += along * 0.447 + across * 0.894;
      transformed.y += ww * 0.05 * sin( uWindT * 4.3 + position.x * 1.9 + position.z * 2.7 ) - abs( along ) * 0.12;
    } else if ( wk < 1.5 ) {
      float d = ww * 5.0;
      float f = ww * ( 0.42 * sin( uWindT * 6.3 - d * 1.9 + wp ) + 0.16 * sin( uWindT * 9.9 - d * 3.3 + wp * 2.0 ) );
      transformed.x += -f * 0.447;
      transformed.z += f * 0.894;
      transformed.y += ww * 0.14 * sin( uWindT * 5.1 - d * 1.4 + wp ) - ww * ww * 0.3;
    } else {
      transformed.y += ww * 0.2 * sin( uWindT * 0.85 + wp );
    }
  }
`;
// (What floats rises and falls by this, at moment t: the same as the shader's, for what is set down on it.)
export const heaveAt = (seconds: number, phase01: number) => 0.2 * Math.sin(seconds * 0.85 + phase01 * TAU);
const SHIP_PHASE = 0.31;

// — who is where —

// A person's clothes: the materials of their top, legs, hat (0: none) and hair.
type Clothes = [MaterialName, MaterialName, MaterialName | null, MaterialName];
const HAIR: MaterialName[] = ['dark', 'trunk', 'rubber', 'pallet', 'roof', 'dark', 'trunk'];
const TOPS: MaterialName[] = ['wine', 'sun', 'sand', 'white', 'panel', 'awning', 'roof', 'container4', 'brandlight', 'glass'];
const LEGS: MaterialName[] = ['dark', 'panel', 'trunk', 'rubber', 'steel', 'dark'];
const HATS: MaterialName[] = ['white', 'white', 'sun', 'white', 'awning'];
const clothesOf = (i: number, worker: boolean): Clothes => {
  const r = (k: number) => hash(i * 1.37 + 3.1, i * 0.61 + 7.7, k);
  return worker
    ? [r(1) < 0.8 ? 'hivis' : 'awning', LEGS[Math.floor(r(2) * 3)], HATS[Math.floor(r(3) * HATS.length)], HAIR[Math.floor(r(4) * HAIR.length)]]
    : [TOPS[Math.floor(r(1) * TOPS.length)], LEGS[Math.floor(r(2) * LEGS.length)], null, HAIR[Math.floor(r(4) * HAIR.length)]];
};

type Pt2 = [number, number];
// Someone walking: to and fro along a way (turning round at its ends after a pause), or round and round it.
// (`z`: how high the ground is that it walks on, as a pier's deck.)
interface Walk { way: Pt2[]; loop?: boolean; speed?: number; pause?: number; off?: number; worker?: boolean; z?: number }
// Someone standing: where, facing which way (radians), and what they are doing.
interface Stand { at: Pt2; yaw: number; act: 'talk' | 'beckon' | 'idle' | 'point'; off?: number; worker?: boolean }
const W = (way: Pt2[], more: Partial<Walk> = {}): Walk => ({ way, ...more });
// Two people facing each other, talking, `gap` apart about a point, along a direction.
const pair = (x: number, y: number, dir: number, worker: boolean, off = 0): Stand[] => {
  const c = Math.cos(dir) * 0.95, s = Math.sin(dir) * 0.95;
  return [
    { at: [x - c, y - s], yaw: dir, act: 'talk', off, worker },
    { at: [x + c, y + s], yaw: dir + Math.PI, act: 'talk', off: off + 3.1, worker },
  ];
};

export const WALKS: Walk[] = [
  // Your yard: behind the parked rigs, between the office and the pumps, across the forecourt.
  W([[336, 708], [374, 708]], { worker: true }),
  W([[448, 702], [438, 694], [437, 668]], { worker: true, off: 5 }),
  W([[392, 664], [392, 700]], { worker: true, off: 9 }),
  W([[318, 660], [318, 724], [388, 724], [388, 712]], { worker: true, off: 2 }),
  // The cold store at Fresno.
  W([[681, 706], [690, 706], [690, 730]], { worker: true, off: 3 }),
  W([[632, 728], [650, 728]], { worker: true, off: 11 }),
  // The grocers' depot at Reno.
  W([[618, 306], [637, 306], [637, 321]], { worker: true, off: 4 }),
  W([[551, 306], [551, 322], [566, 322]], { worker: true, off: 8 }),
  // The customer's plaza, and the office's.
  W([[410, 293], [458, 293]], { off: 1 }),
  W([[412, 256], [412, 295.5], [446, 295.5]], { off: 13 }),
  W([[456, 290.8], [404, 290.8]], { off: 21, speed: 2.9 }),
  W([[204, 610.6], [276, 610.6]], { off: 6 }),
  W([[226, 600.6], [243, 600.6], [243, 631]], { off: 15 }),
  W([[274, 612.4], [206, 612.4]], { off: 30, speed: 3.0 }),
  // The footpaths through the town and round the park.
  W([[330, 448], [574, 448]], { off: 0 }),
  W([[572, 449.5], [334, 449.5]], { off: 44, speed: 2.9 }),
  W([[473.5, 354], [473.5, 546]], { off: 17 }),
  W([[471, 546], [471, 477]], { off: 60, speed: 2.4 }),
  W([[440, 446.5], [330, 446.5]], { off: 71 }),
  // The houses: along the verge by the road, and down the lanes between the rows.
  W([[290.8, 351.2], [290.8, 468.5]], { off: 12 }),
  W([[210, 379.3], [284, 379.3]], { off: 3 }),
  W([[284, 412], [212, 412]], { off: 26 }),
  W([[228, 443.3], [288, 443.3]], { off: 7 }),
  W([[293.1, 468], [293.1, 352]], { off: 51, speed: 3.1 }),
  // Your yard's forecourt, by the office.
  W([[502.9, 660], [502.9, 728]], { worker: true, off: 14 }),
  // Along the pier and the quay, at the fair and on the apron.
  // (On the pier's deck, 1.1 up: past the kiosk on the shore side of it, and past the other on the sea side.)
  W([[1104, 586.9], [1143, 586.9]], { off: 2, z: 1.1 }),
  W([[1163.5, 581.8], [1152.8, 581.8]], { off: 20, z: 1.1 }),
  W([[1061, 430], [1061, 346]], { worker: true, off: 9 }),
  W([[1082.2, 268], [1082.2, 316]], { worker: true, off: 4 }),
  W([[560, -60], [650, -60]], { off: 6 }),
  W([[712, 1062], [760, 1062]], { worker: true, off: 3 }),
];
export const STANDS: Stand[] = [
  ...pair(386, 709, 0.4, true),
  ...pair(444, 660, 1.2, true, 2),
  { at: [414.6, 676.5], yaw: Math.PI, act: 'idle', worker: true, off: 1 },
  { at: [336, 676], yaw: -0.3, act: 'point', worker: true, off: 4 },
  // The depot: one waving the tractors on to their mark under the crane, two by the gate's cabin, one by the stacks.
  { at: [DEPOT.xc + 13.6, DEPOT.lane + 4.3], yaw: Math.PI * 0.94, act: 'beckon', worker: true, off: 3 },
  ...pair(DEPOT.gate + 4.6, DEPOT.lane + 5.3, 0.3, true, 5),
  { at: [DEPOT.cols[3] + 5, DEPOT.rows[2] + 5.6], yaw: Math.PI / 2, act: 'point', worker: true, off: 2 },
  // Fresno: two by the dock's corner, and one waving your trailer in.
  ...pair(687.4, 720, -0.5, true, 1),
  { at: [684.5, 731.5], yaw: Math.PI * 0.86, act: 'beckon', worker: true },
  { at: [649.5, 714], yaw: 0, act: 'idle', worker: true, off: 6 },
  // Reno: by the far doors, and one waving the trailer in.
  ...pair(630, 315, 0.9, true, 4),
  { at: [616.5, 322], yaw: Math.PI * 0.2 + Math.PI / 2, act: 'beckon', worker: true, off: 2 },
  { at: [579, 304.5], yaw: 0.3, act: 'point', worker: true, off: 2 },
  // The office and the customer's.
  ...pair(236, 604.5, 0.5, false, 0),
  ...pair(262, 603, 2.2, false, 5),
  ...pair(446, 250, 0.2, false, 2),
  ...pair(430, 297.5, 2.6, false, 7),
  { at: [222, 600], yaw: Math.PI / 2, act: 'idle', off: 3 },
  ...pair(196, 380.5, 0, false, 4), // at the lane's end, clear of its walkers
  ...pair(200, 411.4, 0.05, false, 8), // at the lane's end, clear of its walkers
  { at: [248.8, 374], yaw: Math.PI / 2, act: 'idle', off: 2 },
  { at: [276, 437], yaw: Math.PI / 2, act: 'point', off: 6 },
  ...pair(505, 692, 1.0, true, 6),
  // The park's path (and a child on the lawn flying a kite: the park, above), the port.
  { at: [496, 478], yaw: Math.atan2(0.447, 0.894), act: 'idle', off: 4 },
  ...pair(400, 451.6, 0, false, 3), // beside the footpath, not on it
  ...pair(475.3, 452.1, 1.57, false, 9),
  ...pair(1070, 334, 0.7, true, 1),
  { at: [1071.5, 268], yaw: 0, act: 'beckon', worker: true, off: 5 },
  { at: [1071.5, 307], yaw: 0, act: 'point', worker: true, off: 0 },
];

// — the yards' forklifts —
// A yard forklift moves two pallets round three places, one at a time to the place left free: fetch, lift,
// back out, turn, carry, set down, back out. Nothing appears or vanishes; after six trips all is as it began.
interface Spot { x: number; y: number; face: number }
const YARDS: { spots: Spot[]; paint: MaterialName; off: number }[] = [
  { spots: [{ x: 637.5, y: 706.3, face: -Math.PI / 2 }, { x: 634.2, y: 716, face: Math.PI }, { x: 634.2, y: 723, face: Math.PI }], paint: 'sun', off: 0 },
  { spots: [{ x: 585.5, y: 304.4, face: -Math.PI / 2 }, { x: 578.2, y: 313, face: Math.PI }, { x: 592.6, y: 319, face: 0 }], paint: 'plant', off: 17 },
  { spots: [{ x: 466, y: 700.4, face: -Math.PI / 2 }, { x: 474, y: 700.4, face: -Math.PI / 2 }, { x: 490, y: 709, face: 0 }], paint: 'sun', off: 31 },
  { spots: [{ x: 1050, y: 330, face: Math.PI }, { x: 1050, y: 337, face: Math.PI }, { x: 1066, y: 350, face: Math.PI / 2 }], paint: 'plant', off: 8 },
];
// (How far ahead of the forklift's middle a carried pallet's is; how high it is carried; how far back from a
// pallet the forklift turns.)
const REACH = FORKS_FROM + 0.12 + 1.1, CARRY = 0.5, AISLE = 3.7;
interface Step { t0: number; t1: number; ax: number; ay: number; bx: number; by: number; yaw0: number; yaw1: number; l0: number; l1: number }
interface Yard { steps: Step[]; length: number; spots: Spot[]; carries: { p: number; t0: number; t1: number; to: number }[]; off: number; at: number }
function yardOf(spots: Spot[], off: number): Yard {
  const steps: Step[] = [];
  const carries: Yard['carries'] = [];
  const back = (i: number, d: number): Pt2 => [spots[i].x - Math.cos(spots[i].face) * d, spots[i].y - Math.sin(spots[i].face) * d];
  const where = [0, 1];
  let free = 2, t = 0;
  let [x, y] = back(1, REACH + AISLE), yaw = spots[1].face;
  const push = (time: number, bx: number, by: number, yaw1: number, l0 = 0, l1 = 0) => {
    steps.push({ t0: t, t1: t + time, ax: x, ay: y, bx, by, yaw0: yaw, yaw1, l0, l1 });
    t += time; x = bx; y = by; yaw = yaw1;
  };
  const turn = (to: number) => {
    const d = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
    if (Math.abs(d) > 0.01) push(0.5 + (Math.abs(d) / (Math.PI / 2)) * 0.75, x, y, yaw + d);
  };
  const move = (p: Pt2, speed: number, lift = 0) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d > 0.01) push(d / speed + 0.55, p[0], p[1], yaw, lift, lift);
  };
  const go = (i: number, lift: number) => {
    const p = back(i, REACH + AISLE);
    if (Math.hypot(p[0] - x, p[1] - y) > 0.05) { turn(Math.atan2(p[1] - y, p[0] - x)); move(p, 4.6, lift); }
    turn(spots[i].face);
  };
  for (let trip = 0; trip < 6; trip++) {
    const p = trip % 2, i = where[p], j = free;
    go(i, 0);
    move(back(i, REACH), 2.6);
    const c0 = t;
    push(0.8, x, y, yaw, 0, CARRY);
    move(back(i, REACH + AISLE), 2.6, CARRY);
    go(j, CARRY);
    move(back(j, REACH), 2.6, CARRY);
    push(0.8, x, y, yaw, CARRY, 0);
    carries.push({ p, t0: c0, t1: t, to: j });
    move(back(j, REACH + AISLE), 2.8);
    push(0.9, x, y, yaw);
    where[p] = j; free = i;
  }
  return { steps, length: t, spots, carries, off, at: 0 };
}

// — the port's cranes —
// A crane that works the ship keeps two containers moving between the trailer waiting on the quay and two
// places side by side on the ship's deck: one out to the ship, the other back to the trailer, and so on; a
// container goes each way, and after four trips all is as it began. Each trip: the spreader comes down on its
// four ropes onto the container, locks, hoists it clear, the trolley runs along the boom, the spreader lowers
// it onto its place, lets go and comes up. (A Step's ax, bx: the trolley along the boom; l0, l1: the spreader's
// foot; yaw0, yaw1: whether that height is on the ship, which rises and falls.)
interface CraneJob { x0: number; yc: number; steps: Step[]; length: number; rests: [number, number, number][]; carries: Yard['carries']; off: number; at: number }
function craneJobs(world: World): CraneJob[] {
  const jobs: CraneJob[] = [];
  const cranes = new Set<Tag>();
  for (const b of world.boxes) if (b.tag?.kind === 'crane' && b.tag.heading !== 'y') cranes.add(b.tag);
  for (const tag of cranes) {
    const x0 = tag.x, yc = tag.y + CRANE.mid;
    const job: CraneJob = { x0, yc, steps: [], length: 1, rests: [], carries: [], off: jobs.length * 23, at: 0 };
    jobs.push(job);
    // The ship's stacks under the boom: the lower of the two is worked (the nearer, if they are alike).
    const tops = [1098, 1107].map((cx) => {
      let top = 0;
      for (const b of world.boxes) if (b.tag?.kind === 'container' && b.x === cx && Math.abs(b.y + b.d / 2 - yc) < 1) top = Math.max(top, b.z + b.h);
      return top;
    });
    if (!tops[0] || !tops[1]) continue;
    const col = tops[1] < tops[0] ? 1 : 0, cx = col ? 1107 : 1098, zs = tops[col] + 0.02;
    const half = CRANE_BOX.w / 2;
    job.rests = [[x0 + CRANE.quay, CRANE.deck + 0.02, 0], [cx + half, zs, 1], [cx + 8 - half, zs, 1]];
    const H = CRANE_BOX.h, top = (at: number) => job.rests[at][1] + H;
    const carry = Math.min(CRANE.park + 0.4, Math.max(zs + H + 2.4, col ? tops[0] + H + 1 : 0));
    let t = 0, x = job.rests[0][0], l = CRANE.park;
    const seg = (time: number, x1: number, l1: number, f0 = 0, f1 = 0) => {
      job.steps.push({ t0: t, t1: t + time, ax: x, ay: 0, bx: x1, by: 0, yaw0: f0, yaw1: f1, l0: l, l1 });
      t += time; x = x1; l = l1;
    };
    const hoist = (l1: number, f0: number, f1: number) => seg(Math.abs(l1 - l) / 3.4 + 0.9, x, l1, f0, f1);
    const run = (x1: number) => { if (Math.abs(x1 - x) > 0.01) seg(Math.abs(x1 - x) / 5.5 + 1.1, x1, l); };
    const hop = (p: number, from: number, to: number) => {
      const f = job.rests[from][2], g = job.rests[to][2];
      run(job.rests[from][0]);
      hoist(top(from), 0, f);
      const c0 = t;
      seg(0.9, x, l, f, f);
      hoist(carry, f, 0);
      run(job.rests[to][0]);
      hoist(top(to), 0, g);
      job.carries.push({ p, t0: c0, t1: t, to });
      seg(0.9, x, l, g, g);
      hoist(to ? carry : CRANE.park, g, 0);
    };
    hop(0, 0, 1);
    hop(1, 2, 0);
    seg(4.5, x, l);
    hop(1, 0, 2);
    hop(0, 1, 0);
    seg(4.5, x, l);
    job.length = t;
  }
  return jobs;
}

// — the container depot —
// Two yard tractors, each with a trailer, go round the depot one behind the other: along the lane, through the
// gate (whose barrier lifts as each draws up, and comes down behind it), to their mark under the gantry crane,
// then on, round the end of the stacks and back along the far lane. The crane sets a container down on one's
// trailer and it pulls away laden; next time round the crane lifts it off again and puts it back on the stack,
// and the tractor leaves light. Two containers go round so, each with its own tractor and its own place on the
// stacks; after two rounds all is as it began. Nothing appears or vanishes, and nothing is moved but by the
// crane or on a trailer.
// (A round takes ROUND seconds; the second tractor comes FOLLOW behind the first; each stands STAND under the
// crane, and WAIT at the gate, which is GATE_RUN from the crane. The crane's own time starts DEPOT_T0 after the
// first tractor's, when its spreader hangs empty over the lane.)
const ROUND = 52, FOLLOW = 22, STAND = 7.6, WAIT = 1.6, GATE_RUN = 8, DEPOT_T0 = 30;
// (How high the spreader's foot is with a container clear of everything; the trailer's axles behind its kingpin.)
const DEPOT_CARRY = 13.2, TRAILER_AXLES = 10.35;
// (A run from a stand to a stand: the share of the way gone at share q of the time, gathering way over the
// first r of it and losing it over the last, with no jolt.)
const glide = (q: number, r: number) => {
  if (q <= 0) return 0;
  if (q >= 1) return 1;
  const ramp = (x: number) => (r * (x * x * x - (x * x * x * x) / 2)) / (1 - r);
  return q < r ? ramp(q / r) : q > 1 - r ? 1 - ramp((1 - q) / r) : (q - r / 2) / (1 - r);
};
interface Depot {
  loop: Path; sC: number; gap: number;
  // (How far a trailer's heading is off its tractor's, at each of n places round the loop, the first again last.)
  dev: Float32Array; n: number;
  steps: Step[]; at: number;
  // (Where a container rests: 0, 1 its places on the stacks (y, z); 2, 3 on the first and second trailer.)
  places: [number, number][]; carries: Yard['carries'];
}
function depotOf(): Depot {
  const D = DEPOT, H = DEPOT_BOX.h;
  // (The bend into the back lane a little wider: the container's nose swings less close behind the cab there. The
  // first bend stays as it is: the loop begins where it ends, and the two tractors' timing hangs on that.)
  const loop = roundPath([{ x: D.west, y: D.lane }, { x: D.east, y: D.lane }, { x: D.east, y: D.back }, { x: D.west, y: D.back }], true, 0, (i) => (i === 2 ? 15 : 13));
  const sC = distanceTo(loop, { x: D.xc - TRAILER_BOX, y: D.lane }), sG = distanceTo(loop, { x: D.gate - 7.7, y: D.lane });
  // The trailer behind: its axles drawn along by the kingpin, twice round, so that it begins as it ends.
  const n = Math.ceil(loop.length / 0.25), dev = new Float32Array(n + 1);
  alongInto(loop, 0, place);
  let ax = place.x - Math.cos(place.yaw) * TRAILER_AXLES, ay = place.y - Math.sin(place.yaw) * TRAILER_AXLES;
  for (let lap = 0; lap < 2; lap++) for (let i = 0; i < n; i++) {
    const s = (i / n) * loop.length;
    alongInto(loop, s, place);
    const dx = place.x - ax, dy = place.y - ay, d = Math.hypot(dx, dy) || 1;
    ax = place.x - (dx / d) * TRAILER_AXLES; ay = place.y - (dy / d) * TRAILER_AXLES;
    const off = Math.atan2(dy, dx) - place.yaw;
    // (Dead straight on its mark under the crane, easing to that over the last of the way there.)
    dev[i] = Math.atan2(Math.sin(off), Math.cos(off)) * (s < sC - 0.5 ? 1 - smooth((s - sC + 14) / 13.5) : smooth((s - sC - 2) / 8));
  }
  dev[n] = dev[0];
  // The crane's work, from the moment its spreader hangs empty over the lane. (A Step's ax, bx: the trolley
  // along the girders; l0, l1: the spreader's foot.)
  const steps: Step[] = [], carries: Yard['carries'] = [];
  const places: [number, number][] = [[D.rows[1] + D.wide / 2, H], [D.rows[2] + D.wide / 2, 0]];
  const onDeck = D.deck + H, held = [0, 0];
  let t = 0, y = D.lane, l = DEPOT_CARRY;
  const seg = (time: number, y1: number, l1: number) => {
    steps.push({ t0: t, t1: t + time, ax: y, ay: 0, bx: y1, by: 0, yaw0: 0, yaw1: 0, l0: l, l1 });
    t += time; y = y1; l = l1;
  };
  const until = (t1: number) => { if (t1 > t) seg(t1 - t, y, l); };
  const hoist = (l1: number) => seg(Math.abs(l1 - l) / 3.4 + 0.9, y, l1);
  const run = (y1: number) => { if (Math.abs(y1 - y) > 0.01) seg(Math.abs(y1 - y) / 5.5 + 1.1, y1, l); };
  const lock = (p: number) => { held[p] = t; seg(0.7, y, l); hoist(DEPOT_CARRY); };
  const release = (p: number, to: number) => { carries.push({ p, t0: held[p], t1: t, to }); seg(0.7, y, l); hoist(DEPOT_CARRY); };
  const stack = (at: number) => { run(places[at][0]); hoist(places[at][1] + H); };
  const trailer = (when: number) => { run(D.lane); until(when - DEPOT_T0 + 0.3); hoist(onDeck); };
  // The first tractor comes back laden: its container off, and up onto the stack; then the second's, down by the lane.
  trailer(ROUND); lock(0); stack(0); release(0, 0);
  trailer(ROUND + FOLLOW); lock(1); stack(1); release(1, 1);
  // Then the first comes round light: its container fetched and set on its trailer; and so the second.
  stack(0); lock(0); trailer(2 * ROUND); release(0, 2);
  stack(1); lock(1); trailer(2 * ROUND + FOLLOW); release(1, 3);
  until(2 * ROUND);
  return { loop, sC, gap: sC - sG, dev, n, steps, at: 0, places, carries };
}

// The park's pond, as its rowing boats go round it (miniature.ts: the pond about (400, 410)): its middle, and the
// half-sizes of the oval they keep to; one pair rows at 0.95 of it, the other inside at 0.52, oars clear of oars.
export const POND = { x: 400, y: 410, rx: 21, ry: 13, rings: [0.95, 0.52] };

// — the birds —
// A flock keeps to a wide circuit high over a part of the world: an oval, flown at a steady pace.
export const FLOCKS: { cx: number; cy: number; rx: number; ry: number; z: number; n: number; pace: number; off: number; gull?: boolean }[] = [
  { cx: 560, cy: 668, rx: 170, ry: 70, z: 44, n: 5, pace: 11, off: 0 },
  { cx: 430, cy: 380, rx: 200, ry: 82, z: 50, n: 6, pace: 12, off: 40 },
  { cx: 1110, cy: 380, rx: 90, ry: 150, z: 38, n: 5, pace: 9, off: 10, gull: true },
  { cx: 700, cy: 520, rx: 110, ry: 150, z: 56, n: 4, pace: 13, off: 70 },
];

// — flags —
const FLAGS: { x: number; y: number; h?: number; paint: [MaterialName, MaterialName] }[] = [
  { x: 312.5, y: 655, paint: ['wine', 'sun'] }, { x: 312.5, y: 660, paint: ['brand', 'white'] }, { x: 312.5, y: 665, paint: ['wine', 'sun'] },
  { x: 502, y: 655.5, paint: ['wine', 'sun'] }, { x: 507, y: 655.5, paint: ['brand', 'white'] },
  { x: 631.5, y: 731.5, paint: ['wine', 'sun'] }, { x: 692.5, y: 704.5, paint: ['sun', 'white'] },
  { x: 549.5, y: 322.5, paint: ['wine', 'sun'] }, { x: 638.5, y: 322.5, paint: ['sun', 'white'] },
  { x: 201.5, y: 614, paint: ['wine', 'sun'] }, { x: 206.5, y: 614, paint: ['brand', 'white'] }, { x: 211.5, y: 614, paint: ['wine', 'sun'] },
  { x: 409.5, y: 294.5, h: 13, paint: ['sun', 'white'] }, { x: 458.5, y: 253.5, h: 13, paint: ['wine', 'sun'] },
  { x: 1010, y: 240, paint: ['wine', 'sun'] }, { x: 1010, y: 420, paint: ['sun', 'white'] },
];

const place: Place = { x: 0, y: 0, yaw: 0 };
const UNIT_BOX = new BoxGeometry(1, 1, 1);
const scaleM = new Matrix4();

export async function createLife(host: LifeHost): Promise<Life> {
  const { scene, lean } = host;
  // (Light in the air by night (nightfx.ts), and what happens at each step of the journey and about it (story.ts).)
  const breathe = () => host.breathe?.();
  const night = createNightFx(scene, lean);
  await breathe();
  const story = createStory(host, lean);
  await breathe();
  const ambient = createAmbient(scene, lean);
  await breathe();
  const windT = { value: 0 };
  const owned: Material[] = [];

  // — materials —
  const puppetDepth = new MeshDepthMaterial();
  puppetDepth.onBeforeCompile = (sh) => {
    sh.vertexShader = `${RIG_HEAD}${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n  rigSet();\n${RIG_POSITION}`);
  };
  puppetDepth.customProgramCacheKey = () => 'kyngpyn-puppet-depth';
  owned.push(puppetDepth);
  const puppet = () => {
    const m = host.surface();
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      base.call(m, sh, r);
      sh.vertexShader = `${RIG_HEAD}${sh.vertexShader}`
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${RIG_NORMAL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${RIG_POSITION}`)
        .replace('vMat = mat;', 'vMat = rigMat( mat );')
        .replace('vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;', 'vWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;')
        .replace('vNormalW = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz );', 'vNormalW = normalize( ( modelMatrix * instanceMatrix * vec4( objectNormal, 0.0 ) ).xyz );');
    };
    m.customProgramCacheKey = () => 'kyngpyn-puppet';
    return m;
  };
  const figureMat = puppet();
  // One kind of figure, drawn `count` times.
  const cast = (model: Rigged, count: number) => {
    const mesh = new InstancedMesh(model.geometry(count), figureMat, count);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = puppetDepth;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.array.fill(0);
    scene.add(mesh);
    return {
      mesh,
      m: mesh.instanceMatrix.array as Float32Array,
      pose: mesh.geometry.getAttribute('aPose') as BufferAttribute,
      look: mesh.geometry.getAttribute('aLook') as BufferAttribute,
    };
  };
  type Cast = ReturnType<typeof cast>;
  // An instance where it is: at (x, y), `z` up, facing yaw, scaled.
  const put = (m: Float32Array, i: number, x: number, y: number, z: number, yaw: number, sx = 1, sy = sx, sz = sx) => {
    const o = i * 16, c = Math.cos(yaw), s = Math.sin(yaw);
    m[o] = c * sx; m[o + 1] = 0; m[o + 2] = s * sx; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = sy; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = -s * sz; m[o + 9] = 0; m[o + 10] = c * sz; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = z; m[o + 14] = y; m[o + 15] = 1;
  };
  const posed = (c: Cast, i: number, a: number, b: number, cc: number, d: number) => {
    const p = c.pose.array as Float32Array, o = i * 4;
    p[o] = a; p[o + 1] = b; p[o + 2] = cc; p[o + 3] = d;
  };
  const dressed = (c: Cast, i: number, a: MaterialName | null, b: MaterialName | null = null, cc: MaterialName | null = null, d: MaterialName | null = null) => {
    const p = c.look.array as Float32Array, o = i * 4;
    p[o] = a ? M[a] : 0; p[o + 1] = b ? M[b] : 0; p[o + 2] = cc ? M[cc] : 0; p[o + 3] = d ? M[d] : 0;
  };

  // The soft shade on the ground under each figure: one small patch, dark in its middle and fading out, drawn
  // for each of them.
  const shadeGeometry = () => {
    const xs = [-1, -0.45, 0.45, 1], pos: number[] = [], col: number[] = [];
    const corner = (i: number, j: number) => { pos.push(xs[i], 0, xs[j]); col.push(0, 0, 0, i > 0 && i < 3 && j > 0 && j < 3 ? 1 : 0); };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { corner(i, j); corner(i, j + 1); corner(i + 1, j + 1); corner(i, j); corner(i + 1, j + 1); corner(i + 1, j); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
    return g;
  };
  const shadeMat = new MeshBasicMaterial({ color: '#000000', vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
  host.shade(shadeMat);
  owned.push(shadeMat);

  await breathe();
  // — people —
  // Who is out, the same on every device: everyone within NEAR of your truck's road (the people the camera passes
  // close by), and one in three of those further off. (Some forty in all, where there were seventy-five: figures
  // are drawn twice a frame, with their shadows, wherever they are.)
  const NEAR = 25;
  const fromLoop = (x: number, y: number) => {
    let d = Infinity;
    for (let i = 0; i < LOOP.length; i++) {
      const a = LOOP[i], b = LOOP[(i + 1) % LOOP.length], dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    }
    return d;
  };
  const walks = WALKS.filter((w, i) => Math.min(...w.way.map(([x, y]) => fromLoop(x, y))) <= NEAR || i % 3 === 0);
  const stands = STANDS.filter((s, i) => fromLoop(s.at[0], s.at[1]) <= NEAR || i % 3 === 0);
  const walkers = walks.map((w, i) => {
    const way = w.way.map(([x, y]) => ({ x, y }));
    const path: Path = roundPath(w.loop ? way : way, !!w.loop, 0, 1.6);
    const size = 0.94 + hash(i, 3.3, 9) * 0.14;
    return { ...w, path, size, speed: (w.speed ?? 2.3 + hash(i, 1.7, 5) * 0.5) * size, pause: w.pause ?? 1.6 + hash(i, 5.1, 2) * 2.2, off: (w.off ?? 0) + i * 3.7 };
  });
  const N_PEOPLE = walkers.length + stands.length;
  const people = cast(person(), N_PEOPLE);
  walkers.forEach((w, i) => dressed(people, i, ...clothesOf(i, !!w.worker)));
  stands.forEach((s, k) => dressed(people, walkers.length + k, ...clothesOf(k + 40, !!s.worker)));
  people.look.needsUpdate = true;
  const peopleShade = new InstancedMesh(shadeGeometry(), shadeMat, N_PEOPLE);
  peopleShade.frustumCulled = false;
  peopleShade.renderOrder = 1;
  scene.add(peopleShade);
  const peopleShadeM = peopleShade.instanceMatrix.array as Float32Array;
  // (A stride: how far a step carries, and how far the legs and arms swing at a walk.)
  const STEP = 1.35, LEG_SWING = 0.52, ARM_SWING = 0.44, ACCEL = 0.7;
  const movePeople = (t: number) => {
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i], L = w.path.length, v = w.speed;
      let d = 0, pace = 1, yaw = 0, turnAbout = 0;
      if (w.loop) {
        d = (((t + w.off) * v) % L + L) % L;
        alongInto(w.path, d, place);
        yaw = place.yaw;
      } else {
        // A leg of the way: off at a walk's pace, eased in and out; then a pause at the end, turning round.
        const leg = L / v + ACCEL, cycle = 2 * (leg + w.pause);
        const u = (((t + w.off) % cycle) + cycle) % cycle, back = u >= leg + w.pause, r = back ? u - leg - w.pause : u;
        if (r < leg) {
          if (r < ACCEL) { d = (v * r * r) / (2 * ACCEL); pace = r / ACCEL; } else if (r > leg - ACCEL) { const q = leg - r; d = L - (v * q * q) / (2 * ACCEL); pace = q / ACCEL; } else d = v * (r - ACCEL / 2);
        } else {
          d = L; pace = 0;
          turnAbout = smooth((r - leg - w.pause * 0.3) / (w.pause * 0.55));
        }
        alongInto(w.path, back ? L - d : d, place);
        yaw = place.yaw + (back ? Math.PI : 0) + turnAbout * Math.PI;
      }
      const phase = (d / STEP) * Math.PI;
      // (Turning round on the spot: small steps.)
      const shuffle = turnAbout > 0 && turnAbout < 1 ? Math.sin(turnAbout * Math.PI) : 0;
      const stride = pace + shuffle * 0.35, swing = Math.sin(phase + shuffle * turnAbout * 9);
      const bob = 0.07 * stride * (0.5 - 0.5 * Math.cos(phase * 2)) * w.size;
      put(people.m, i, place.x, place.y, (w.z ?? 0) + bob, yaw, w.size);
      posed(people, i, LEG_SWING * stride * swing, ARM_SWING * pace * swing, 0.04, 0.04);
      put(peopleShadeM, i, place.x, place.y, (w.z ?? 0) + 0.17, yaw, 0.75, 1, 0.75);
    }
    for (let k = 0; k < stands.length; k++) {
      const s = stands[k], i = walkers.length + k, u = t + (s.off ?? 0) + k * 1.9, size = 0.95 + hash(k, 8.8, 4) * 0.12;
      let yaw = s.yaw, right = 0.03, left = 0.03, lean2 = 0;
      if (s.act === 'talk') {
        // Now and then a hand comes up as they speak, and moves with the words; the other listens, and nods.
        const speak = smooth((Math.sin(u * 0.62) - 0.25) * 2.2);
        right = 0.05 + speak * (0.85 + 0.28 * Math.sin(u * 5.3) + 0.12 * Math.sin(u * 8.9));
        left = speak * 0.25 * (1 + Math.sin(u * 4.1 + 1));
        yaw += 0.1 * Math.sin(u * 0.43) + 0.03 * Math.sin(u * 2.1);
        lean2 = 0.012 * Math.sin(u * 1.3);
      } else if (s.act === 'beckon') {
        // Both arms up and drawn back, over and over: come on, come on; then a rest.
        const on = smooth((Math.sin(u * 0.45) + 0.55) * 2.5);
        const pull = 0.5 + 0.5 * Math.sin(u * 5.2);
        right = on * (1.25 + 0.75 * pull);
        left = on * (1.25 + 0.75 * (0.5 + 0.5 * Math.sin(u * 5.2 + 0.5)));
        yaw += 0.05 * Math.sin(u * 0.7);
      } else if (s.act === 'point') {
        // Looks about, then an arm out toward something for a while.
        const on = smooth((Math.sin(u * 0.33 + 1) - 0.3) * 2.5);
        right = on * (1.45 + 0.06 * Math.sin(u * 3.1));
        yaw += 0.35 * Math.sin(u * 0.21);
      } else yaw += 0.3 * Math.sin(u * 0.17) + 0.06 * Math.sin(u * 0.9);
      // (Their weight shifts from foot to foot.)
      const shift = 0.035 * Math.sin(u * 0.8);
      put(people.m, i, s.at[0] + Math.cos(yaw) * lean2, s.at[1] + Math.sin(yaw) * lean2, 0, yaw, size);
      posed(people, i, shift, 0, right, left);
      put(peopleShadeM, i, s.at[0], s.at[1], 0.17, yaw, 0.75, 1, 0.75);
    }
    people.mesh.instanceMatrix.needsUpdate = true;
    people.pose.needsUpdate = true;
    peopleShade.instanceMatrix.needsUpdate = true;
  };

  await breathe();
  // — the rounds: the farm, the park's joggers and dog walker, the mail van, the drone (rounds.ts) —
  const rounds = await createRounds({
    scene, lean, put, posed, dressed, cast,
    shades: (count) => {
      const mesh = new InstancedMesh(shadeGeometry(), shadeMat, count);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.instanceMatrix.array.fill(0);
      scene.add(mesh);
      return { m: mesh.instanceMatrix.array as Float32Array, done: () => { mesh.instanceMatrix.needsUpdate = true; } };
    },
  }, breathe);

  await breathe();
  // — forklifts —
  const yards = (lean ? YARDS.slice(0, 2) : YARDS).map((y) => ({ ...yardOf(y.spots, y.off), paint: y.paint }));
  const N_LIFTS = 2 + yards.length;
  const lifts = cast(forklift(), N_LIFTS);
  dressed(lifts, 0, 'sun'); dressed(lifts, 1, 'sun');
  yards.forEach((y, k) => dressed(lifts, 2 + k, y.paint));
  lifts.look.needsUpdate = true;
  const liftShade = new InstancedMesh(shadeGeometry(), shadeMat, N_LIFTS + yards.length * 2);
  liftShade.frustumCulled = false;
  liftShade.renderOrder = 1;
  scene.add(liftShade);
  const liftShadeM = liftShade.instanceMatrix.array as Float32Array;
  const loads = cast(palletLoad(), Math.max(1, yards.length * 2));
  // (Each forklift as last drawn: where, and how far its wheels have turned; and whether it has moved at all.)
  const liftState = Array.from({ length: N_LIFTS }, () => ({ x: NaN, y: 0, roll: 0, shown: true, px: 0, py: 0, yaw: 0 }));
  const driveLift = (i: number, x: number, y: number, yaw: number, forks: number, t: number) => {
    const s = liftState[i];
    let moving = 0;
    if (!Number.isNaN(s.x)) {
      const along = (x - s.x) * Math.cos(yaw) + (y - s.y) * Math.sin(yaw);
      if (Math.abs(along) < 3) { s.roll -= along / WHEEL_FRONT; moving = Math.abs(along) > 0.0005 ? 1 : 0; }
    }
    s.x = x; s.y = y;
    // (The beacon: a flash every second and a bit, swelling and gone.)
    const beat = ((t * 0.85 + i * 0.37) % 1 + 1) % 1;
    const flash = smooth(beat / 0.12) * (1 - smooth((beat - 0.2) / 0.16));
    put(lifts.m, i, x, y, 0, yaw, s.shown ? 1 : 0);
    posed(lifts, i, flash, 0, forks, s.roll % TAU);
    put(liftShadeM, i, x + Math.cos(yaw) * 0.2, y + Math.sin(yaw) * 0.2, 0.165, yaw, s.shown ? 3.3 : 0, 1, 1.75);
    return moving;
  };
  const stepOf = (y: Yard, t: number): Step => {
    const st = y.steps;
    if (t < st[y.at].t0) y.at = 0;
    while (y.at < st.length - 1 && t > st[y.at].t1) y.at++;
    return st[y.at];
  };
  const moveLifts = (t: number) => {
    // Your trailer's two: where the page has put them, their forks as high as the freight they carry.
    (['pickup', 'drop'] as const).forEach((at, i) => { const s = liftState[i]; driveLift(i, s.px, s.py, s.yaw, LOADER_FORKS[at], t); });
    // The yards' own, each at its script.
    for (let k = 0; k < yards.length; k++) {
      const y = yards[k], u = (((t + y.off) % y.length) + y.length) % y.length;
      const st = stepOf(y, u), e = smooth((u - st.t0) / (st.t1 - st.t0));
      const x = st.ax + (st.bx - st.ax) * e, yy = st.ay + (st.by - st.ay) * e, yaw = st.yaw0 + (st.yaw1 - st.yaw0) * e, lift = st.l0 + (st.l1 - st.l0) * e;
      driveLift(2 + k, x, yy, yaw, lift, t);
      for (let p = 0; p < 2; p++) {
        // (Where this pallet is: on the forks, or standing where it was last set down.)
        let spot = p, carried = false;
        for (const c of y.carries) {
          if (c.p !== p) continue;
          if (u >= c.t0 && u <= c.t1) { carried = true; break; }
          if (u > c.t1) spot = c.to;
        }
        const i = k * 2 + p;
        if (carried) {
          const lx = x + Math.cos(yaw) * REACH, ly = yy + Math.sin(yaw) * REACH;
          put(loads.m, i, lx, ly, lift + 0.02, yaw);
          put(liftShadeM, N_LIFTS + i, lx, ly, 0.165, yaw, 1.6, 1, 1.6);
        } else {
          const sp = y.spots[spot];
          put(loads.m, i, sp.x, sp.y, 0.02, sp.face);
          put(liftShadeM, N_LIFTS + i, sp.x, sp.y, 0.165, sp.face, 1.6, 1, 1.6);
        }
      }
    }
    lifts.mesh.instanceMatrix.needsUpdate = true;
    lifts.pose.needsUpdate = true;
    loads.mesh.instanceMatrix.needsUpdate = true;
    liftShade.instanceMatrix.needsUpdate = true;
  };
  const loader = (i: number): Mover => ({
    place(x, y, heading) { const s = liftState[i]; s.px = x; s.py = y; s.yaw = typeof heading === 'number' ? heading : HEADING_YAW[heading]; },
    fade() { /* (always whole) */ },
    show(on) { liftState[i].shown = on; },
    part() { /* (its load is your freight: the page's own movers) */ },
    scale() { /* (one size) */ },
    spin() { /* (nothing of it spins by the page's hand) */ },
  });
  const idle: Mover = { place() {}, fade() {}, show() {}, part() {}, scale() {}, spin() {} };

  await breathe();
  // — birds —
  const flocks = lean ? [] : FLOCKS;
  const N_BIRDS = flocks.reduce((n, f) => n + f.n, 0);
  const birds = N_BIRDS ? cast(bird(), N_BIRDS) : null;
  if (birds) {
    let i = 0;
    for (const f of flocks) for (let k = 0; k < f.n; k++) dressed(birds, i++, f.gull ? 'white' : 'dark', f.gull ? 'white' : 'rubber');
    birds.look.needsUpdate = true;
    birds.mesh.receiveShadow = false;
  }
  const moveBirds = (t: number) => {
    if (!birds) return;
    let i = 0;
    for (const f of flocks) {
      // (Round an oval at a steady angle's pace: near enough a steady speed for a flock.)
      const round = TAU * Math.sqrt((f.rx * f.rx + f.ry * f.ry) / 2), w = (f.pace / round) * TAU;
      for (let k = 0; k < f.n; k++, i++) {
        // Each keeps its own place in the flock (a loose V), drifting a little, and beats in its own time,
        // gliding now and then.
        const row = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
        const a = (t + f.off) * w - row * (3.4 / f.rx) + 0.01 * Math.sin(t * 0.7 + k);
        const out = 1 + (side * row * 2.6 + 1.2 * Math.sin(t * 0.31 + k * 2.1)) / f.rx;
        const x = f.cx + Math.cos(a) * f.rx * out, y = f.cy + Math.sin(a) * f.ry * out;
        const yaw = Math.atan2(Math.cos(a) * f.ry, -Math.sin(a) * f.rx);
        const z = f.z + 1.6 * Math.sin(t * 0.23 + k * 1.3) + row * 0.5;
        const glide = smooth((Math.sin(t * 0.37 + k * 1.9 + f.off) - 0.45) * 3);
        const beat = Math.sin(t * (f.gull ? 7.5 : 10) + k * 2.4);
        put(birds.m, i, x, y, z + 0.12 * beat * (1 - glide), yaw, f.gull ? 1.15 : 0.9);
        posed(birds, i, (1 - glide) * (0.1 + 0.62 * beat) + glide * 0.16, 0, 0, 0);
      }
    }
    birds.mesh.instanceMatrix.needsUpdate = true;
    birds.pose.needsUpdate = true;
  };

  await breathe();
  // — the port's cranes —
  const craneJob = craneJobs(host.world);
  const rigged = (draw: (s: Shapes) => void, slot: number = SLOT.own) => new Rigged().part(JOINT.none, 0, 0, slot, draw);
  const working = craneJob.filter((j) => j.steps.length);
  const trolleys = craneJob.length ? cast(rigged((s) => craneTrolley(s)), craneJob.length) : null;
  // (One more spreader, and four more ropes, for the depot's gantry: below.)
  const spreaders = cast(rigged(craneSpreader), craneJob.length + 1);
  const ropes = cast(rigged((s) => s.cylinder(0, 0, 0, 1, 1, 'dark', 1, 5)), craneJob.length * 4 + 4);
  const boxes = working.length ? cast(rigged(craneBox, SLOT.a), working.length * 2) : null;
  const BOX_PAINT: MaterialName[] = ['container2', 'container1', 'container4', 'container3'];
  if (boxes) { for (let i = 0; i < working.length * 2; i++) dressed(boxes, i, BOX_PAINT[i % BOX_PAINT.length]); boxes.look.needsUpdate = true; }
  const moveCranes = (t: number) => {
    if (!trolleys) return;
    const heave = heaveAt(t % 3600, SHIP_PHASE), railZ = CRANE.girder + 0.5, rm = ropes.m;
    let w = 0;
    for (let k = 0; k < craneJob.length; k++) {
      const j = craneJob[k];
      let tx = j.x0 + 23, foot = CRANE.park, sx = tx;
      if (j.steps.length) {
        const u = (((t + j.off) % j.length) + j.length) % j.length;
        if (u < j.steps[j.at].t0) j.at = 0;
        while (j.at < j.steps.length - 1 && u > j.steps[j.at].t1) j.at++;
        const st = j.steps[j.at], q = Math.min(1, Math.max(0, (u - st.t0) / (st.t1 - st.t0))), e = smooth(q);
        tx = st.ax + (st.bx - st.ax) * e;
        foot = st.l0 + (st.l1 - st.l0) * e + heave * (st.yaw0 + (st.yaw1 - st.yaw0) * e);
        // (The load hangs back a little as the trolley gathers way, and swings on as it slows: more on a long rope.)
        const v = ((st.bx - st.ax) * 6 * q * (1 - q)) / (st.t1 - st.t0), a = ((st.bx - st.ax) * 6 * (1 - 2 * q)) / ((st.t1 - st.t0) * (st.t1 - st.t0));
        sx = tx - Math.max(-0.9, Math.min(0.9, a * 0.11 + v * 0.02)) * Math.min(1, (railZ - foot) / 12);
        for (let p = 0; p < 2; p++) {
          let at = p ? 2 : 0, held = false;
          for (const c of j.carries) {
            if (c.p !== p) continue;
            if (u >= c.t0 && u <= c.t1) { held = true; break; }
            if (u > c.t1) at = c.to;
          }
          const r = j.rests[at];
          if (boxes) { if (held) put(boxes.m, w * 2 + p, sx, j.yc, foot - CRANE_BOX.h, 0); else put(boxes.m, w * 2 + p, r[0], j.yc, r[1] + heave * r[2], 0); }
        }
        w++;
      }
      put(trolleys.m, k, tx, j.yc, 0, 0);
      put(spreaders.m, k, sx, j.yc, foot, 0);
      // The four ropes, from the trolley down to the spreader's head: each a thin rod stretched between its ends.
      for (let r = 0; r < 4; r++) {
        const o = (k * 4 + r) * 16, [rx, ry] = SPREADER.ropes[r], z1 = foot + SPREADER.head;
        rm[o] = 0.07; rm[o + 1] = 0; rm[o + 2] = 0; rm[o + 3] = 0;
        rm[o + 4] = tx - sx; rm[o + 5] = railZ - z1; rm[o + 6] = 0; rm[o + 7] = 0;
        rm[o + 8] = 0; rm[o + 9] = 0; rm[o + 10] = 0.07; rm[o + 11] = 0;
        rm[o + 12] = sx + rx * 0.9; rm[o + 13] = z1; rm[o + 14] = j.yc + ry; rm[o + 15] = 1;
      }
    }
    trolleys.mesh.instanceMatrix.needsUpdate = true;
    if (boxes) boxes.mesh.instanceMatrix.needsUpdate = true;
  };

  await breathe();
  // — the park: rowing boats on the pond, and a kite over the lawn —
  // Two rowing boats go slowly round the pond (miniature.ts: the park's pond, about (400, 410)), each surging
  // forward with its rower's stroke and easing between strokes, rocking a little; on the lawn east of it a child
  // flies a kite in the brand's coral and mint, high downwind on its string, ducking and climbing in the gusts.
  const rowboat = rigged((o) => {
    o.box(-1.7, -0.6, 0, 3.4, 1.2, 0.45, { top: 'deck', side: 'white' }, 0.25);
    o.box(1.4, -0.32, 0.05, 0.6, 0.64, 0.38, 'white', 0.2);
    o.box(-1.75, -0.62, 0.3, 3.5, 1.24, 0.1, 'wine');
    // The rower on the middle thwart, facing aft, and the oars out over the water either side.
    o.box(-0.2, -0.3, 0.45, 0.5, 0.6, 0.65, 'sun', 0.12);
    o.blob(0.05, 0, 1.3, 0.2, 0.2, 0.22, 'skin', 1);
    for (const sd of [-1, 1]) o.rod([0.3, sd * 0.55, 0.75], [-0.5, sd * 2.0, 0.05], 0.05, 'pallet', 4);
  });
  const BOATS = 4, boats2 = lean ? null : cast(rowboat, BOATS);
  const kiteModel = rigged((o) => {
    // A diamond across the wind: coral, a mint cross on it, and its tail of bows hanging below.
    const m = new Matrix4().makeRotationX(Math.PI / 4).premultiply(new Matrix4().makeTranslation(0, 0, 0));
    o.add(UNIT_BOX, m.clone().multiply(scaleM.makeScale(0.06, 1.7, 1.7)), 'brand');
    o.add(UNIT_BOX, m.clone().multiply(scaleM.makeScale(0.1, 2.3, 0.14)), 'sun');
    o.add(UNIT_BOX, m.clone().multiply(scaleM.makeScale(0.1, 0.14, 2.3)), 'sun');
    for (let k = 0; k < 4; k++) {
      o.rod([0, 0, -1.2 - k * 0.9], [0, 0.15 * (k % 2 ? 1 : -1), -2.1 - k * 0.9], 0.03, 'dark', 3);
      o.box(-0.03, -0.22, -2.1 - k * 0.9, 0.06, 0.44, 0.16, k % 2 ? 'sun' : 'brand');
    }
  });
  const kite = lean ? null : cast(kiteModel, 1);
  const kiteLine = lean ? null : cast(rigged((o) => o.cylinder(0, 0, 0, 1, 1, 'dark', 1, 4)), 1);
  const FLYER = { x: 496, y: 478 };
  const movePark = (t: number) => {
    if (boats2) {
      for (let i = 0; i < BOATS; i++) {
        // (A stroke every 2.4 s: a quick surge, then the glide. Two go round one way, two the other, inside them.)
        const st = t / 2.4 + i * 0.37, surge = (st - Math.floor(st)), u = (t * 0.022 + i * 0.27 + 0.01 * Math.sin(surge * Math.PI * 2)) * TAU;
        const dir = i % 2 ? -1 : 1, a = dir * u, r = POND.rings[i % 2];
        const x = POND.x + Math.cos(a) * POND.rx * r, y = POND.y + Math.sin(a) * POND.ry * r;
        const yaw = Math.atan2(dir * Math.cos(a) * POND.ry, -dir * Math.sin(a) * POND.rx);
        put(boats2.m, i, x, y, 0.02 + 0.04 * Math.sin(t * 1.7 + i), yaw, 1.3);
      }
      boats2.mesh.instanceMatrix.needsUpdate = true;
    }
    if (kite && kiteLine) {
      // Downwind and high, wandering in a slow figure of eight, a gust now and then lifting it.
      const g = Math.sin(t * 0.37) * 0.5 + Math.sin(t * 0.11 + 1) * 0.5;
      const sx = Math.sin(t * 0.45) * 6, sz = Math.sin(t * 0.9) * 2.2 + g * 2;
      const kx = FLYER.x + WIND[0] * 24 - WIND[1] * sx, ky = FLYER.y + WIND[1] * 24 + WIND[0] * sx, kz = 30 + sz;
      put(kite.m, 0, kx, ky, kz, Math.atan2(WIND[1], WIND[0]) + Math.sin(t * 0.45) * 0.3, 1.7);
      kite.mesh.instanceMatrix.needsUpdate = true;
      const hx = FLYER.x + WIND[0] * 0.4, hy = FLYER.y + WIND[1] * 0.4, hz = 1.4, lm = kiteLine.m;
      lm[0] = 0.035; lm[1] = 0; lm[2] = 0; lm[3] = 0;
      lm[4] = kx - hx; lm[5] = kz - 1.5 - hz; lm[6] = ky - hy; lm[7] = 0;
      lm[8] = 0; lm[9] = 0; lm[10] = 0.035; lm[11] = 0;
      lm[12] = hx; lm[13] = hz; lm[14] = hy; lm[15] = 1;
      kiteLine.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  await breathe();
  // — the container depot —
  const depot = depotOf();
  const tractors = cast(yardTractor(), 2), trailers = cast(yardTrailer(), 2), gate = cast(barrier(), 1);
  const gantryTrolley = cast(rigged((s) => craneTrolley(s, GANTRY.clear, DEPOT.girder, GANTRY.drop)), 1);
  const crates = cast(rigged(depotBox, SLOT.a), 2);
  dressed(tractors, 0, 'white'); dressed(tractors, 1, 'sand');
  dressed(crates, 0, 'container2'); dressed(crates, 1, 'container4');
  for (const c of [tractors, crates]) c.look.needsUpdate = true;
  const depotShade = new InstancedMesh(shadeGeometry(), shadeMat, 6);
  depotShade.frustumCulled = false;
  depotShade.renderOrder = 1;
  scene.add(depotShade);
  const depotShadeM = depotShade.instanceMatrix.array as Float32Array;
  // (Each trailer's kingpin and heading, as last placed: for the container on it.)
  const hitch = [{ x: 0, y: 0, yaw: 0 }, { x: 0, y: 0, yaw: 0 }];
  const ROLL_LAP = (depot.loop.length / YARD_WHEEL) % TAU, AT_GATE = ROUND - GATE_RUN - WAIT, GATE_GO = ROUND - GATE_RUN;
  const gateYaw = -Math.PI / 2, railTop = DEPOT.girder + 0.5;
  const moveDepot = (t: number) => {
    const D = DEPOT, Lp = depot.loop.length, far = Lp - depot.gap;
    let open = 0;
    for (let k = 0; k < 2; k++) {
      // Where this tractor is on its round: standing under the crane, on its way round to the gate, waiting
      // there, or drawing up to the crane.
      const tt = t - k * FOLLOW, lap = Math.floor(tt / ROUND), u = tt - lap * ROUND;
      const d = u < STAND ? 0 : u < AT_GATE ? far * glide((u - STAND) / (AT_GATE - STAND), 0.16) : u < GATE_GO ? far : far + depot.gap * glide((u - GATE_GO) / GATE_RUN, 0.3);
      const s = (depot.sC + d) % Lp;
      alongInto(depot.loop, s, place);
      const f = (s / Lp) * depot.n, i0 = Math.min(depot.n - 1, Math.floor(f));
      const yaw = place.yaw, behind = yaw + depot.dev[i0] + (depot.dev[i0 + 1] - depot.dev[i0]) * (f - i0);
      const roll = -(((lap & 255) * ROLL_LAP + d / YARD_WHEEL) % TAU);
      const beat = ((t * 0.9 + k * 0.45) % 1 + 1) % 1, flash = smooth(beat / 0.12) * (1 - smooth((beat - 0.2) / 0.16));
      put(tractors.m, k, place.x, place.y, 0, yaw);
      posed(tractors, k, flash, 0, 0, roll);
      put(trailers.m, k, place.x, place.y, 0, behind);
      posed(trailers, k, 0, 0, 0, roll);
      const h = hitch[k];
      h.x = place.x; h.y = place.y; h.yaw = behind;
      put(depotShadeM, k, place.x + Math.cos(yaw) * 2.4, place.y + Math.sin(yaw) * 2.4, 0.165, yaw, 4.6, 1, 2.45);
      put(depotShadeM, 2 + k, place.x - Math.cos(behind) * 6.6, place.y - Math.sin(behind) * 6.6, 0.165, behind, 6.9, 1, 2.35);
      // (The barrier: up as it draws up to the gate, down once its trailer's tail is through.)
      open = Math.max(open, smooth((u - AT_GATE + 1.1) / 1.9) * (1 - smooth((u - GATE_GO - 5.3) / 2.1)));
    }
    put(gate.m, 0, D.gate, D.lane + 4.45, 0, gateYaw);
    posed(gate, 0, 0, 0, 0, open * 1.42);
    // The crane: where its trolley is along the girders and how high its spreader, at this moment of its work.
    const P = 2 * ROUND, v = (((t - DEPOT_T0) % P) + P) % P, st = depot.steps;
    if (v < st[depot.at].t0) depot.at = 0;
    while (depot.at < st.length - 1 && v > st[depot.at].t1) depot.at++;
    const step = st[depot.at], q = Math.min(1, Math.max(0, (v - step.t0) / (step.t1 - step.t0))), e = smooth(q);
    const ty = step.ax + (step.bx - step.ax) * e, foot = step.l0 + (step.l1 - step.l0) * e;
    // (The load hangs back a little as the trolley gathers way, and swings on as it slows: more on a long rope.)
    const span = step.t1 - step.t0, vel = ((step.bx - step.ax) * 6 * q * (1 - q)) / span, acc = ((step.bx - step.ax) * 6 * (1 - 2 * q)) / (span * span);
    const sy = ty - Math.max(-0.8, Math.min(0.8, acc * 0.11 + vel * 0.02)) * Math.min(1, (railTop - foot) / 12);
    put(gantryTrolley.m, 0, D.xc, ty, 0, Math.PI / 2);
    put(spreaders.m, craneJob.length, D.xc, sy, foot, Math.PI / 2);
    const rm = ropes.m, z1 = foot + SPREADER.head;
    for (let r = 0; r < 4; r++) {
      const o = (craneJob.length * 4 + r) * 16, [rx, ry] = SPREADER.ropes[r];
      rm[o] = 0.07; rm[o + 1] = 0; rm[o + 2] = 0; rm[o + 3] = 0;
      rm[o + 4] = 0; rm[o + 5] = railTop - z1; rm[o + 6] = ty - sy; rm[o + 7] = 0;
      rm[o + 8] = 0; rm[o + 9] = 0; rm[o + 10] = 0.07; rm[o + 11] = 0;
      rm[o + 12] = D.xc - ry; rm[o + 13] = z1; rm[o + 14] = sy + rx * 0.9; rm[o + 15] = 1;
    }
    // The two containers: on the spreader, on a trailer, or on the stack where last set down.
    for (let p = 0; p < 2; p++) {
      let rest = 2 + p, held = false;
      for (const c of depot.carries) {
        if (c.p !== p) continue;
        if (v >= c.t0 && v <= c.t1) { held = true; break; }
        if (v > c.t1) rest = c.to;
      }
      let shade = 0, bx = D.xc, by = sy, byaw = 0;
      if (held) put(crates.m, p, D.xc, sy, foot - DEPOT_BOX.h, 0);
      else if (rest < 2) {
        by = depot.places[rest][0];
        put(crates.m, p, D.xc, by, depot.places[rest][1], 0);
        shade = depot.places[rest][1] < 1 ? 1 : 0;
      } else {
        const h = hitch[rest - 2];
        bx = h.x + Math.cos(h.yaw) * TRAILER_BOX; by = h.y + Math.sin(h.yaw) * TRAILER_BOX; byaw = h.yaw;
        put(crates.m, p, bx, by, D.deck, byaw);
      }
      put(depotShadeM, 4 + p, bx, by, 0.165, byaw, shade * 6.9, 1, shade * 2.9);
    }
    for (const c of [tractors, trailers, gate]) { c.mesh.instanceMatrix.needsUpdate = true; c.pose.needsUpdate = true; }
    gantryTrolley.mesh.instanceMatrix.needsUpdate = true;
    crates.mesh.instanceMatrix.needsUpdate = true;
    depotShade.instanceMatrix.needsUpdate = true;
    spreaders.mesh.instanceMatrix.needsUpdate = true;
    ropes.mesh.instanceMatrix.needsUpdate = true;
  };

  await breathe();
  // — the wind —
  const wind = (m: Material) => {
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      base.call(m, sh, r);
      sh.uniforms.uWindT = windT;
      sh.vertexShader = `${WIND_HEAD}${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_POSITION}`);
    };
  };
  // (What sways, per Shapes: from, to, the foot's height, what kind, how much at the most, its phase.)
  const swaying = new Map<Shapes, number[]>();
  const note = (out: Shapes, from: number, z: number, kind: number, most: number, phase: number, x = 0, y = 0) => {
    if (out.size <= from) return;
    let list = swaying.get(out);
    if (!list) { list = []; swaying.set(out, list); }
    list.push(from, out.size, z, kind, most, phase, x, y);
  };
  const grown = (tag: Tag, out: Shapes, from: number) => {
    const k = tag.kind;
    night.note(tag);
    ambient.note(tag);
    if (k === 'tree') note(out, from, tag.z ?? 0, 0, tag.h === 0 ? 0.3 : 1, hash(tag.x, tag.y, 77));
    else if (k === 'pine') note(out, from, tag.z ?? 0, 0, 0.6, hash(tag.x, tag.y, 77));
    else if (k === 'orchard') note(out, from, 0, 0, 0.5, hash(tag.x, tag.y, 77));
    else if (k === 'ship' || (k === 'container' && tag.x >= 1096 && (tag.z ?? 0) > 5)) note(out, from, 0, 2, 1, SHIP_PHASE, 1095.2);
    else if (k === 'tug' || k === 'buoy') note(out, from, 0, 2, 0.7, hash(tag.x, tag.y, 3));
  };
  const flagCloth = new Matrix4();
  const plant = (tileAt: (x: number, y: number) => Shapes) => {
    night.build();
    story.build();
    ambient.build();
    rounds.plant(tileAt);
    for (const f of FLAGS) {
      const out = tileAt(f.x, f.y), h = f.h ?? 11;
      out.cylinder(f.x, f.y, 0, 0.4, 0.5, 'concrete', 0.3, 8);
      out.cylinder(f.x, f.y, 0.5, 0.13, h - 0.5, 'metal', 0.09, 6);
      out.blob(f.x, f.y, h + 0.1, 0.2, 0.2, 0.2, 'metal', 0);
      // The cloth: eight strips out from the pole down the wind, the upper two thirds one colour, a band below.
      const from = out.size, yaw = Math.atan2(WIND[1], WIND[0]), LEN = 5, N = 8, drop = 3.0;
      for (let i = 0; i < N; i++) {
        const d = 0.12 + ((i + 0.5) / N) * LEN, seg = LEN / N + 0.02;
        for (const [z0, z1, paint] of [[h - drop * 0.66, h - 0.15, f.paint[0]], [h - drop, h - drop * 0.66, f.paint[1]]] as const) {
          flagCloth.makeRotationY(-yaw).setPosition(f.x + WIND[0] * d, (z0 + z1) / 2, f.y + WIND[1] * d);
          flagCloth.multiply(scaleM.makeScale(seg, z1 - z0, 0.06));
          out.add(UNIT_BOX, flagCloth, paint);
        }
      }
      note(out, from, 0, 1, LEN, hash(f.x, f.y, 5), f.x, f.y);
    }
  };
  const sway = (shapes: Shapes, g: BufferGeometry) => {
    const list = swaying.get(shapes);
    if (!list) return;
    const pos = g.getAttribute('position'), a = new Uint8Array(pos.count * 4);
    for (let k = 0; k < list.length; k += 8) {
      const from = list[k], to = list[k + 1], z0 = list[k + 2], kind = list[k + 3], most = list[k + 4], phase = Math.round(list[k + 5] * 255);
      if (kind === 0) {
        // A tree: its crown sways, more toward its top; its trunk stands (the lowest fifth not at all).
        let top = 0;
        for (let i = from; i < to; i++) top = Math.max(top, pos.getY(i) - z0);
        for (let i = from; i < to; i++) {
          const h = (pos.getY(i) - z0) / Math.max(1, top), w = Math.max(0, (h - 0.2) / 0.8);
          a[i * 4] = Math.round(255 * Math.min(1, most * w * Math.sqrt(w) * Math.min(1.3, top / 8)));
          a[i * 4 + 1] = phase;
        }
      } else if (kind === 1) {
        // A flag: more the further from its pole.
        for (let i = from; i < to; i++) {
          const d = Math.hypot(pos.getX(i) - list[k + 6], pos.getZ(i) - list[k + 7]);
          a[i * 4] = Math.round(255 * Math.min(1, Math.max(0, (d - 0.14) / most)));
          a[i * 4 + 1] = phase; a[i * 4 + 2] = 1;
        }
      } else {
        // Afloat: all of it (a ship's lines ashore stay made fast at the quay's end).
        for (let i = from; i < to; i++) {
          a[i * 4] = list[k + 6] && pos.getX(i) < list[k + 6] ? 0 : Math.round(255 * most);
          a[i * 4 + 1] = phase; a[i * 4 + 2] = 2;
        }
      }
    }
    g.setAttribute('sway', new BufferAttribute(a, 4, true));
    swaying.delete(shapes);
  };

  let last = NaN;
  return {
    wind, grown, plant, sway, idle,
    forklift: (at) => loader(at === 'pickup' ? 0 : 1),
    update(seconds) {
      if (seconds === last) return;
      last = seconds;
      windT.value = seconds % 3600;
      movePeople(seconds);
      moveLifts(seconds);
      moveBirds(seconds);
      moveCranes(seconds);
      movePark(seconds);
      moveDepot(seconds);
      night.update(seconds);
      story.update(seconds);
      ambient.update(seconds);
      rounds.update(seconds);
    },
    story: story.at,
    dispose() {
      night.dispose();
      story.dispose();
      ambient.dispose();
      rounds.dispose();
      for (const m of owned) m.dispose();
    },
  };
}

