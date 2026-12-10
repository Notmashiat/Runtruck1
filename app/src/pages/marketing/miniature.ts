// The miniature world on the landing page: one load's round trip, laid out
// as a small isometric country the camera flies across.
//
// Everything here is plain geometry, worked out once: boxes in world units
// (x runs right-down on screen, y left-down, z up), and the flat shapes that
// lie on the ground. The scene is drawn in 3D from it (world3d/), with real
// light and shade; each thing is tagged with what it is (a tree, a building,
// a truck...) so that it can be drawn as that thing, and its colours are
// named by material (world3d/palette.ts gives them, by day and by night).
//
// The heart of the world is a square 1,000 units a side. A loop road leaves
// your yard, runs east past the orchards to the cold store in Fresno, climbs
// the switchbacks through the mountains, comes down to the warehouse
// district in Reno, passes through downtown, where the customer's tower
// stands, and returns home. Around it: farmland, forest, a suburb, a
// railway, wind turbines, a solar farm.
//
// The camera follows the truck, so it sees well past that square, and the
// world goes on as far as any screen can see (VIEW): east, the sea, with a
// container port, a beach and its pier, an island; south, a lake with a
// campsite and an airfield; north, a stadium, a fair and a drive-in; west,
// a farm and a quarry. No edge of the world is ever in sight.

import { along, alongInto, distanceAtTime, distanceTo, headingOfYaw, roundPath, smooth, timeAtDistance, type BendSpan, type Heading, type Path, type Place } from './world3d/path';
import { bouldersOf, groveAt, heightAt, inFrom, slopeAt, terrainOf } from './world3d/models/terrain';
import { BARE, FLIP, KINDS, LAST, PLOT, frontRuns, pick, planOf } from './world3d/models/houseplans';

const UNIT = 5; // screen pixels per world unit, at a zoom of 1
export const SIZE = 1000; // the world's width and depth, in world units
const COS = Math.cos(Math.PI / 6);

// The rectangle of the world that is laid out: on the screen, so given across it (u = x - y) and down it
// (v = x + y). What is kept of it, and drawn, is only what a screen can ever show (SEEN, below).
const VIEW = { u0: -660, u1: 1340, v0: 170, v1: 2170 };
// (And how far past that the ground goes on, all round.)
const BEYOND = 1600;
// The corners of VIEW, moved out by `pad` all round, on the ground ([x, y], in order round it).
const corners = (pad: number) => ([[VIEW.u0 - pad, VIEW.v0 - pad], [VIEW.u1 + pad, VIEW.v0 - pad], [VIEW.u1 + pad, VIEW.v1 + pad], [VIEW.u0 - pad, VIEW.v1 + pad]] as const)
  .map(([u, v]): [number, number] => [(u + v) / 2, (v - u) / 2]);
const inView = (x: number, y: number, pad = 0) => x - y > VIEW.u0 - pad && x - y < VIEW.u1 + pad && x + y > VIEW.v0 - pad && x + y < VIEW.v1 + pad;

// (`beam`: the light a headlamp throws on the road, seen only by night; `lamp`: a light that is lit.)
export type Mat =
  | 'ground' | 'white' | 'roof' | 'wine' | 'sun' | 'dark' | 'glass' | 'hill' | 'pallet' | 'pine' | 'panel' | 'beam' | 'lamp';
// (`glow`: a lamp's warm light on the ground, seen only by night; `flood`: a floodlight's, whiter.)
// (`wear`: what traffic has done to a road, laid over its asphalt along each stretch; `pave`: a pavement's slabs;
// `iron`: a manhole's cover, a drain's grate; `paint2`: road paint in the sand colour, a bus bay's, a yard's.)
export type Flat = 'asphalt' | 'lane' | 'wheat' | 'soil' | 'pasture' | 'plaza' | 'rail' | 'shadow' | 'water' | 'foam' | 'sand' | 'glow' | 'flood'
  | 'wear' | 'pave' | 'iron' | 'paint2';
export type Side = 't' | 'l' | 'r';

export interface Pt { x: number; y: number }
// A point in the world (x, y on the ground, z up).
export type Corner = [number, number, number];
// A flat shape lying on the ground (a field, a road, a lane mark), a little above it by its own z (each kind
// has its own height: see LAYER). `holes`: what is cut out of it (a pond out of a lawn, an island out of the
// sea). A curved piece of road has its kerb along `kerb` (the kerb's middle line), and the straight kerbs of the
// roads it joins stop at `cut` (x0, y0, x1, y1) (world3d/scene.ts: kerbs).
// A road's wear knows how its road runs (`road`, which world3d/scene.ts hands to its shading): [1, the centre
// line's y, from, to] for a stretch along x (2, its x, for one along y), fading out toward `from` and `to` along
// it (where the stretch ends at another road); [3, x, y, 0] for a bend about its inside corner (x, y). Where a
// pavement's kerb is dropped for a crossing: `drop` (the kerbs along there are low).
export interface Patch { kind: Flat; points: Corner[]; holes?: Corner[][]; kerb?: [number, number][]; cut?: [number, number, number, number]; road?: [number, number, number, number]; drop?: boolean }
// What a group of boxes is, so it can be drawn as that thing: every box of one thing shares one tag. `x`, `y`
// (and `z`) are where it stands; the rest says how it is made (see the function that makes it).
export type TagKind = 'tree' | 'pine' | 'orchard' | 'building' | 'house' | 'rig' | 'car' | 'van' | 'boxtruck' | 'plane'
  | 'sailboat' | 'tent' | 'crane' | 'container' | 'lamp' | 'turbine' | 'massif' | 'canopy' | 'dock'
  | 'ship' | 'tug' | 'lighthouse' | 'pier' | 'wheel' | 'buoy' | 'liner' | 'duck' | 'hut' | 'parasol'
  | 'solar' | 'railway' | 'barn' | 'silo' | 'elevator' | 'watertower' | 'cow' | 'quarry' | 'crusher' | 'bigtop' | 'carousel'
  | 'marquee' | 'stall' | 'balloon' | 'stand' | 'screen' | 'floodlight' | 'kiosk' | 'swan' | 'rowboat' | 'campfire' | 'shed' | 'pump'
  | 'bench' | 'jetty' | 'cabin' | 'islet' | 'roofsign' | 'porch' | 'crates' | 'plant' | 'observatory' | 'tower' | 'hangar' | 'mast'
  | 'signal' | 'guardrail' | 'delineator' | 'roadsign' | 'bollard' | 'shelter' | 'bin' | 'seat' | 'pavement';
export interface Tag { kind: TagKind; x: number; y: number; z?: number; s?: number; w?: number; d?: number; h?: number; heading?: Heading; mat?: Mat; every?: number; crown?: Mat }
// (`on`: a box that stands on another, wider one: what stands on a hill is nature with the hill, see wild.)
export interface Box { x: number; y: number; z: number; w: number; d: number; h: number; mat: Mat; top?: Mat; on?: { base: Box; at: Pt; order: number }; nature?: boolean; tag?: Tag }
// The things in a list of boxes marked as one: each gets the same tag.
const tagged = (tag: Tag, boxes: Box[]): Box[] => boxes.map((b) => ({ ...b, tag }));

// World to screen, before the world's own offset.
export const iso = (x: number, y: number, z = 0): Pt => ({ x: (x - y) * COS * UNIT, y: ((x + y) / 2 - z) * UNIT });

const pts = (corners: Corner[]): Corner[] => corners;
// A round patch on the ground (a pool of light under a lamp).
const disc = (x: number, y: number, r: number, z = 0.05) => pts(Array.from({ length: 12 }, (_, i): Corner => [x + r * Math.cos((i * Math.PI) / 6), y + r * Math.sin((i * Math.PI) / 6), z]));
// (And a rounder one, of `n` corners: a wide pool of light.)
const ring = (x: number, y: number, r: number, n: number, z = 0.05) => pts(Array.from({ length: n }, (_, i): Corner => [x + r * Math.cos((i * Math.PI * 2) / n), y + r * Math.sin((i * Math.PI * 2) / n), z]));
const rect = (x: number, y: number, w: number, d: number, z = 0) => pts([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]]);

// Things standing on a wide base: the tiers of a mountain, the trees on them, what is on a roof. (Whatever
// stands on a hill is nature with the hill: see wild.)
function standing(base: Box, tiers: Box[], things: Box[] = []): Box[] {
  const at = { x: base.x + base.w / 2, y: base.y + base.d / 2 };
  return [
    base,
    ...tiers.map((b) => ({ ...b, on: { base, at, order: 0.001 * b.z } })),
    ...things.map((b) => ({ ...b, on: { base, at, order: 1 + 0.0001 * (b.x + b.y) + 0.000001 * b.z } })),
  ];
}
const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// A repeatable random sequence, so the forests grow the same every time.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// — roads —
//
// What drives and walks along them follows round paths (world3d/path.ts): a road's square corners are bends
// there, so nothing ever turns on the spot, and each thing faces the way its path runs (its yaw).
export type { Heading, Path, Place } from './world3d/path';
export { along, alongInto, distanceTo } from './world3d/path';

// Roads keep to the right: a lane's corners are the centre line's moved to the right of the way it runs, by
// `by` (a path's `points`: what it rounds).
const rightOf = (a: Pt, b: Pt): Pt => {
  const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  return { x: -dy, y: dx };
};
function lane(points: Pt[], by: number, loop: boolean): Pt[] {
  return points.map((p, i) => {
    const prev = points[i - 1] ?? (loop ? points[points.length - 1] : null);
    const next = points[i + 1] ?? (loop ? points[0] : null);
    const nIn = prev ? rightOf(prev, p) : null;
    const nOut = next ? rightOf(p, next) : null;
    const a = nIn ?? nOut!, b = nOut ?? nIn!;
    const same = a.x === b.x && a.y === b.y;
    return { x: p.x + by * (same ? a.x : a.x + b.x), y: p.y + by * (same ? a.y : a.y + b.y) };
  });
}
const reversed = (points: Pt[]) => [...points].reverse();

// The loop, from your yard's gate and round, clockwise as seen from above.
const P = (x: number, y: number): Pt => ({ x, y });
export const LOOP: Pt[] = [
  P(300, 640), P(620, 640), P(620, 740), P(700, 740), // out east, past the orchards to Fresno
  P(700, 690), P(790, 690), P(790, 630), P(700, 630), P(700, 570), P(790, 570), // the switchbacks
  P(790, 330), P(300, 330), // down to Reno and through downtown
];
// Roads that run on out of sight (the first four carry traffic), and the side roads off them.
const SPURS: Pt[][] = [
  [P(300, 330), P(300, -170)], // the highway north
  [P(790, 330), P(1076, 330)], // east, to the port
  [P(620, 740), P(620, 1300)], // south, through the farmland
  [P(300, 640), P(-30, 640)], // west
  [P(400, 330), P(400, 170)], // downtown
  [P(300, 244), P(530, 244), P(530, 330)], // the street behind downtown, round the warehouse to the loop
  [P(1050, 330), P(1050, 584), P(1100, 584)], // the coast road, to the beach and the pier
  [P(566, 1040), P(700, 1040)], // the lake, and the airfield
  [P(300, -40), P(792, -40)], // past the stadium and the fair to the drive-in (to its lot's edge)
];
// Every road, by its centre line (for what runs along them all: the lights behind the page's opening).
export const ROADS: { points: Pt[]; loop: boolean }[] = [{ points: LOOP, loop: true }, ...SPURS.map((points) => ({ points, loop: false }))];
const HALF = 6; // half a road's width
const LANE_BY = 3;
// How round a road's corners are driven: on the road's centre line, a quarter circle TURN wide. Your
// truck keeps to that: 9 wide for its lane on the inside of a turn, 15 on the outside (the roads' asphalt is
// round about the inside corner out to twice HALF: roadSurface below). The traffic, which is smaller, turns
// tighter inside a turn (TRAFFIC_TURN.right: 5 for its lane) and keeps out about the corner's own centre outside
// it (TRAFFIC_TURN.left: 9), so that it is never in the way of your rig, whose trailer cuts inside its turns.
const TURN = 12;
const TRAFFIC_TURN = { right: 13, left: 6 };
// A lane along a road's centre line, round its corners. (Turns, by the way the line bends at each corner.)
function lanePath(centre: Pt[], loop: boolean, by: number | ((s: number, bends: BendSpan[]) => number) = LANE_BY, pace?: number, turn: { right: number; left: number } | null = TRAFFIC_TURN): Path {
  const n = centre.length;
  const radius = (i: number) => {
    if (!turn) return TURN;
    const a = centre[(i - 1 + n) % n], p = centre[i], q = centre[(i + 1) % n];
    const cross = (p.x - a.x) * (q.y - p.y) - (p.y - a.y) * (q.x - p.x);
    return cross > 0 ? turn.right : turn.left;
  };
  const p = roundPath(centre, loop, by, radius, pace);
  const corners = lane(centre, LANE_BY, loop);
  return { ...p, points: loop ? [...corners, corners[0]] : corners };
}

// Your truck's lane, once round the loop from the yard. Into a right turn your rig swings out toward the
// middle of the road (SWING), the way a long truck does, so that its trailer, which cuts the corner, keeps
// clear of the kerb inside it; and back once round.
const SWING = 0, SWING_OVER = 14;
const swung = (s: number, bends: BendSpan[]) => {
  let o = LANE_BY;
  for (const b of bends) {
    if (b.turn <= 0) continue;
    const k = s < b.from ? smooth(1 - (b.from - s) / SWING_OVER) : s > b.to ? smooth(1 - (s - b.to) / SWING_OVER) : 1;
    o = Math.min(o, LANE_BY - SWING * k);
  }
  return o;
};
export const OUR_LANE = lanePath(LOOP, true, swung, undefined, null);
// The oncoming lane round the loop.
export const ONCOMING = lanePath(reversed(LOOP), true);
export const ROUTE_LENGTH = OUR_LANE.length;
// (Not round and round: the journey is once round it, and ends where it began.)

// — round the bends, the way a driver takes them —
//
// Your rig slows into every bend and picks up again out of it: at the scene's top speed (CRUISE) its heading
// turns at most BEND_RATE radians a second, so the cab swings round a corner, and the trailer after it, over a
// third of a second or so instead of in a few frames. How fast it goes, as a share of its speed on the straight,
// is worked out once for every unit along its lane: slowest from a little before the bend (the cab looks
// BEND_EARLY ahead along its own wheelbase) until its trailer is round (BEND_LATE behind). It brakes into each bend
// and pulls away out of it as a driver does, its speed never changing by more than BEND_PULL units a second, a
// second (at CRUISE): a pass forward along the lane caps how fast it can have got up to speed, one backward how
// fast it can still stop for what is ahead; so braking takes about the same half second before every bend, and a
// short straight between two bends is driven at the speed it can reach, without a surge and a brake between them.
// (Then evened out over a few units, so that the braking sets in and lets go gently.) A drive then takes longer,
// in the journey's units (the page's scroll), where it bends: RIG_TIME is the units it takes to reach each unit of
// the lane, and journeyAt reads the drive through it.
export const CRUISE = 230;
const BEND_RATE = 7, BEND_EARLY = 6, BEND_LATE = 9, BEND_PULL = 350, BEND_SOFT = 12;
const RIG_PACE = (() => {
  // (At the lane's own points, a quarter of a unit apart, so the speed changes smoothly from one to the next.)
  const n = OUR_LANE.n, step = OUR_LANE.step, wrap = (i: number) => ((i % (n - 1)) + (n - 1)) % (n - 1);
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(OUR_LANE.yaws[Math.min(n - 1, i + 1)] - OUR_LANE.yaws[Math.min(n - 1, i + 1) - 1]) / step;
    raw[i] = k > 0 ? Math.min(1, BEND_RATE / (k * CRUISE)) : 1;
  }
  const early = Math.round(BEND_EARLY / step), late = Math.round(BEND_LATE / step), soft = Math.round(BEND_SOFT / step);
  const held = new Float64Array(n);
  for (let i = 0; i < n; i++) { let b = 1; for (let k = -late; k <= early; k++) b = Math.min(b, raw[wrap(i + k)]); held[i] = b; }
  // (Speeds squared, as shares of CRUISE's: a steady pull adds the same to them over each step of road.)
  const sq = held.map((b) => b * b);
  const gain = (2 * BEND_PULL * step) / (CRUISE * CRUISE);
  // (Twice round each way, so that the passes carry over where the loop closes.)
  for (let r = 0; r < 2; r++) {
    for (let i = 1; i < n; i++) sq[i] = Math.min(sq[i], sq[i - 1] + gain);
    sq[0] = Math.min(sq[0], sq[n - 1]);
    for (let i = n - 2; i >= 0; i--) sq[i] = Math.min(sq[i], sq[i + 1] + gain);
    sq[n - 1] = Math.min(sq[n - 1], sq[0]);
  }
  const limited = sq.map(Math.sqrt);
  const pace = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -soft; k <= soft; k++) sum += limited[wrap(i + k)];
    pace[i] = Math.min(held[i], sum / (2 * soft + 1));
  }
  return pace;
})();
const RIG_TIME = (() => {
  const t = new Float64Array(RIG_PACE.length);
  for (let i = 1; i < t.length; i++) t[i] = t[i - 1] + (2 * OUR_LANE.step) / (RIG_PACE[i] + RIG_PACE[i - 1]);
  return t;
})();
// The units your rig takes to reach a distance along its lane, and the distance it has reached in that many.
const rigTime = (d: number) => {
  const f = d / OUR_LANE.step, i = Math.min(RIG_TIME.length - 2, Math.max(0, Math.floor(f)));
  return RIG_TIME[i] + (RIG_TIME[i + 1] - RIG_TIME[i]) * (f - i);
};
function rigDistance(t: number): number {
  let lo = 0, hi = RIG_TIME.length - 1;
  if (t <= 0) return 0;
  if (t >= RIG_TIME[hi]) return hi * OUR_LANE.step;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (RIG_TIME[mid] <= t) lo = mid; else hi = mid; }
  return (lo + (t - RIG_TIME[lo]) / (RIG_TIME[hi] - RIG_TIME[lo])) * OUR_LANE.step;
}
// How fast your rig may go at a distance along its lane, as a share of its speed on the straight.
export const rigPaceAt = (d: number) => RIG_PACE[Math.min(RIG_PACE.length - 1, Math.max(0, Math.round(d / OUR_LANE.step)))];
const OUR_ROUTE: Path = { ...OUR_LANE, loop: false };
export const onRoute = (distance: number) => along(OUR_ROUTE, distance);

// The opening and the load's six steps.
export const STOPS = 7;

// How far round its lane the truck is at each stop: waiting at the gate,
// pulling out when dispatched, up in the mountains, at the Reno docks,
// downtown, and back home.
export const TRUCK_AT: number[] = [
  distanceTo(OUR_LANE, P(396, 640)),
  distanceTo(OUR_LANE, P(396, 640)),
  distanceTo(OUR_LANE, P(500, 640)),
  distanceTo(OUR_LANE, P(748, 630)),
  distanceTo(OUR_LANE, P(598, 330)),
  distanceTo(OUR_LANE, P(436, 330)),
  distanceTo(OUR_LANE, P(300, 620)),
];

// — the journey, as one line —
//
// The journey is measured in units of the page's scroll, and laid out so that the truck covers the same road
// for the same scroll wherever it is: a drive takes as many units as its road is long (and a few more, to get
// up to speed and to stop). A long way simply takes more of the page, at the same easy speed, and the step it
// belongs to is on screen all the while. Between drives the truck stands a while, at each stop and at what
// happens on the way:
//   it waits at home, a tractor alone, its trailer parked behind it;
//   dispatched: it backs under the trailer and couples (the logo: the small chevron into the large one),
//   then pulls out;
//   it stops at the cold store in Fresno and is loaded, then climbs into the mountains;
//   down to Reno, where it is unloaded;
//   through downtown, and home.
const REST = 45;           // units the truck stands at a stop: arriving, and again before it leaves
const RAMP = 70;           // units to get up to speed, and to stop
const GAP = 13;            // how far the tractor backs to its trailer
export const PALLETS = 22;
export const MILES = 478;  // the load's miles, as its page in Kyngpyn has them
// (Loaded on the straight before the bend by the cold store: standing there, your rig is clear of the oncoming
// lane, which it would reach across round the bend, so the traffic never waits on it.)
const PICKUP = distanceTo(OUR_LANE, P(676, 740));
type Kind = 'rest' | 'back' | 'couple' | 'drive' | 'load' | 'unload';
interface Phase { kind: Kind; units: number; from: number; to: number; start: number }
const [HOME, , OUT, HILLS, DROP, TOWN, HOME_AGAIN] = TRUCK_AT;
const stand = (kind: Kind, units: number, at: number) => ({ kind, units, from: at, to: at });
const drive = (from: number, to: number) => ({ kind: 'drive' as Kind, units: Math.abs(rigTime(to) - rigTime(from)) + RAMP, from, to });
const LEGS = [
  [stand('rest', 2 * REST, HOME)],
  [stand('rest', REST, HOME), { kind: 'back' as Kind, units: 40, from: HOME, to: HOME - GAP }, stand('couple', 30, HOME - GAP), drive(HOME - GAP, OUT), stand('rest', REST, OUT)],
  [stand('rest', REST, OUT), drive(OUT, PICKUP), stand('load', 140, PICKUP), drive(PICKUP, HILLS), stand('rest', REST, HILLS)],
  [stand('rest', REST, HILLS), drive(HILLS, DROP), stand('unload', 110, DROP), stand('rest', REST, DROP)],
  [stand('rest', REST, DROP), drive(DROP, TOWN), stand('rest', REST, TOWN)],
  [stand('rest', REST, TOWN), drive(TOWN, HOME_AGAIN), stand('rest', REST, HOME_AGAIN)],
];
const PHASES: Phase[] = [];
// Where along the journey each stop is, in units; and the whole of it.
export const STOP_AT: number[] = [0];
LEGS.forEach((leg, i) => {
  let at = STOP_AT[i];
  leg.forEach((ph) => { PHASES.push({ ...ph, start: at }); at += ph.units; });
  STOP_AT.push(at);
});
export const UNITS = STOP_AT[STOPS - 1];
const phaseAt = (u: number) => { for (let i = PHASES.length - 1; i > 0; i--) if (u >= PHASES[i].start) return PHASES[i]; return PHASES[0]; };
const first = (kind: Kind) => PHASES.find((ph) => ph.kind === kind)!;
const BACKING = first('back'), COUPLING = first('couple'), LOADING = first('load'), UNLOADING = first('unload');
// Where your tractor backs under its trailer and couples (units, from and to): a slow, careful move however fast
// the page is scrolled (JourneyWorld.tsx), never a lurch back and forth.
export const COUPLE_AT: [number, number] = [BACKING.start, COUPLING.start + COUPLING.units];
// The leg of the journey a moment is in (0: the opening to Booked … 5: Invoiced to Paid).
export const legAt = (u: number) => { let k = 0; while (k < STOPS - 2 && u >= STOP_AT[k + 1]) k++; return k; };
// The step on screen at a moment. Each takes over as the truck sets off for it, so its words and its
// Kyngpyn screen are there for the drive; En route, as it pulls away loaded; Delivered, as it reaches the dock.
export const TAKES_OVER = [0, REST, STOP_AT[1] + REST, LOADING.start + LOADING.units + 60, UNLOADING.start, STOP_AT[4] + REST, STOP_AT[5] + REST];
// On the long drives between Dispatched and Delivered the page shows more of what Kyngpyn does (data/site.ts:
// ASIDES), each where it matters on the trip: the dock's rules on the way to the pickup; the truck's chat as
// it is loaded; what the load earns once it is past the step's own stop; the truck's next load as it comes down
// to deliver.
export const ASIDE_AT = {
  dock: STOP_AT[2] + REST + 40,
  chat: LOADING.start,
  earns: STOP_AT[3] + REST + 25,
  next: STOP_AT[3] + REST + 25 + (UNLOADING.start - STOP_AT[3] - REST - 25) / 2,
};
// Where the loading and the unloading are along the journey (units: from, to): your rig stands at the dock.
export const JOB_STANDS: Record<'pickup' | 'drop', [number, number]> = {
  pickup: [LOADING.start, LOADING.start + LOADING.units],
  drop: [UNLOADING.start, UNLOADING.start + UNLOADING.units],
};
// Where your rig arrives at the dock and where it leaves it again (units): at the pickup it pulls out as the loading
// ends; at the drop it stands a while after the unloading, and sets off for town at the end of the next step's rest.
export const JOB_LEAVES: Record<'pickup' | 'drop', [number, number]> = {
  pickup: [LOADING.start, LOADING.start + LOADING.units],
  drop: [UNLOADING.start, STOP_AT[4] + REST],
};
export const stopAt = (u: number) => { let k = 0; while (k < STOPS - 1 && u >= TAKES_OVER[k + 1]) k++; return k; };

export type State = 'alone' | 'coupling' | 'empty' | 'loading' | 'loaded' | 'unloading' | 'delivered' | 'home';
export interface Moment {
  tractor: number;         // how far round its lane the tractor's turning point is
  trailer: number;         // and the trailer's
  coupled: boolean;
  state: State;
  loaded: number;          // how much of the loading at the pickup is done by now (0 to 1)
  unloaded: number;        // and of the unloading at the drop
  // A forklift at work on the load: where (the pickup or the drop), and how far through the job (0 to 1).
  lift: { at: 'pickup' | 'drop'; k: number } | null;
  miles: number;           // of the load's miles, how many are behind it
}
// (Up to speed over RAMP units: how far into the drive's time it has got, r units into it.)
const ramp = (r: number) => { const t = r / RAMP; return RAMP * (t * t * t - (t * t * t * t) / 2); };
// How far round its lane the tractor is at a moment (no allocation).
function tractorAt(units: number): number {
  const u = Math.min(UNITS, Math.max(0, units));
  const ph = phaseAt(u);
  const x = u - ph.start, k = clamp01(x / ph.units);
  if (ph.kind === 'drive') {
    // Up to speed over RAMP units, a unit of road a unit from there (slower round the bends: RIG_TIME), and
    // down to a stop over RAMP: its speed rises and falls in an S, so it neither jerks away nor stops dead.
    const t0 = rigTime(ph.from), t1 = rigTime(ph.to), len = Math.abs(t1 - t0);
    const gone = x < RAMP ? ramp(x) : x > ph.units - RAMP ? len - ramp(ph.units - x) : x - RAMP / 2;
    return x >= ph.units ? ph.to : rigDistance(t0 + Math.sign(t1 - t0) * Math.min(len, Math.max(0, gone)));
  }
  if (ph.kind === 'back') return lerp(ph.from, ph.to, k * k * (3 - 2 * k));
  return ph.from;
}
// What the camera follows at a moment: the middle of your rig, along its lane, evened out over the journey's
// moments either side of it (CAMERA_EVEN units, weighted toward the middle). The rig slows round a bend and the
// camera goes on almost as it was, the rig a few units off the middle of the picture there and back on it
// after; at a stop, where it stands a while either way, it is on it or within a unit or two. Worked out from the
// moment alone, never from what came before it: scrolled back, the picture is the same. (No allocation.)
const CAMERA_EVEN = 90, CAMERA_TAPS = 8;
const midAt = (u: number) => {
  const t = tractorAt(u);
  return u >= COUPLING.start ? t - HITCH / 2 : (t + HOME - GAP - HITCH) / 2;
};
export function cameraAt(units: number): number {
  let sum = 0, weight = 0;
  for (let i = -CAMERA_TAPS; i <= CAMERA_TAPS; i++) {
    const w = CAMERA_TAPS + 1 - Math.abs(i);
    sum += w * midAt(units + (i * CAMERA_EVEN) / CAMERA_TAPS);
    weight += w;
  }
  return sum / weight;
}
// How far out the camera may be at a moment of the journey (1: all the way out, as the page opens; 0: in): out
// only where the page opens, with your truck at home, and less the further down the road the camera is (by
// FAR_REACH units of it, not at all). So the world seen from far off is only ever the world about home.
const FAR_REACH = 60;
let cameraHome = NaN;
export function farShare(units: number): number {
  if (cameraHome !== cameraHome) cameraHome = cameraAt(0);
  const t = Math.min(1, Math.abs(cameraAt(units) - cameraHome) / FAR_REACH);
  return 1 - t * t * (3 - 2 * t);
}
export function journeyAt(units: number): Moment {
  const u = Math.min(UNITS, Math.max(0, units));
  const ph = phaseAt(u);
  const k = clamp01((u - ph.start) / ph.units);
  const tractor = tractorAt(u);
  const coupled = u >= COUPLING.start;
  const loaded = clamp01((u - LOADING.start) / LOADING.units), unloaded = clamp01((u - UNLOADING.start) / UNLOADING.units);
  const state: State = !coupled ? (u >= BACKING.start ? 'coupling' : 'alone')
    : ph.kind === 'couple' ? 'coupling'
    : u < LOADING.start ? 'empty'
    : loaded < 1 ? 'loading'
    : u < UNLOADING.start ? 'loaded'
    : unloaded < 1 ? 'unloading'
    : u >= UNITS - REST ? 'home' : 'delivered';
  return {
    tractor, trailer: coupled ? tractor - HITCH : HOME - GAP - HITCH, coupled, state, loaded, unloaded,
    lift: ph.kind === 'load' ? { at: 'pickup', k } : ph.kind === 'unload' ? { at: 'drop', k } : null,
    miles: Math.round(MILES * clamp01((tractor - PICKUP) / (DROP - PICKUP))),
  };
}
// The pallets aboard at a moment, and what the truck's label says. (The label is given the count it is
// showing, which the scene counts up and down a pallet at a time, however the page is scrolled.)
export const aboardAt = (m: Moment) => Math.round(PALLETS * m.loaded * (1 - m.unloaded));
export function tagOf(m: Moment, aboard = aboardAt(m), counting = aboard !== aboardAt(m)): string {
  if (m.state === 'alone') return 'Your truck';
  if (m.state === 'coupling') return 'Coupling up';
  if (m.state === 'unloading' || (counting && m.unloaded > 0)) return `Unloading · ${aboard} to go`;
  if (m.state === 'loading' || counting) return `Loading ${aboard} of ${PALLETS} pallets`;
  if (m.state === 'loaded') return `Loaded · ${m.miles} of ${MILES} mi`;
  if (m.state === 'empty') return 'Hooked up · empty';
  return m.state === 'home' ? 'Home · paid' : 'Delivered · heading home';
}
// (The most of the journey the scene goes through in a second, in units, CRUISE above: the truck's top speed on
// the road, however fast the page is scrolled.)
// Sent to a stop by a button, each leg takes this long, in seconds.
export const LEG_SECONDS = [0.8, 2.8, 6, 5.4, 2, 3.3];
// The forklifts that load and unload your trailer, one at each place, and your freight: three stacks on pallets,
// side by side in lanes across the trailer's length, standing in the yard by the cold store until the forklift
// takes them, and set down by the dock in Reno as they come off. The forklift works on the scene's own clock, at
// a forklift's pace, while your truck stands there (JourneyWorld.tsx), so it never races with the scroll and keeps
// at it when the reader stops. Each trip is a script: in its lane, forks to the stack (or to the trailer), lift,
// drive to the trailer's side (or back to the stack's place), the stack slid into the trailer (or out of it, or
// set down), back to the park line, and over to the next lane. The forklift only drives straight, forwards or
// backwards, and turns on the spot, as a forklift does; and never through a stack.
export type JobAt = 'pickup' | 'drop';
// (Lines across y: where the forklift parks, where a stack stands, where the forklift stands at the trailer's
// side; and the lanes' x. The trailer is toward +y of the park line at both places.)
interface JobLane { park: number; stack: number; trailer: number; lanes: number[] }
const JOB_LANES: Record<JobAt, JobLane> = {
  pickup: { park: 717.5, stack: 724, trailer: 735.5, lanes: [665.5, 670, 674.5] },
  drop: { park: 308.2, stack: 313.5, trailer: 319.35, lanes: [603, 607.5, 612] },
};
// Your freight on the ground: where each stack stands.
export const FREIGHT: Record<JobAt, Pt[]> = {
  pickup: JOB_LANES.pickup.lanes.map((x) => P(x, JOB_LANES.pickup.stack)),
  drop: JOB_LANES.drop.lanes.map((x) => P(x, JOB_LANES.drop.stack)),
};
// (A carried stack's middle, ahead of the forklift's own; how high it is lifted; how far it slides into the trailer.)
export const FORK_REACH = 3.05;
// (How high a stack is carried: just clear of the ground on the way, FORK_CARRY, and raised to the trailer's floor,
// FORK_DECK, over the last FORK_RAISE units to the trailer's side, as a forklift raises its load coming up to a deck.)
const FORK_CARRY = 0.42, FORK_DECK = 2.2, FORK_RAISE = 6.5, STOW = 3.6;
// How high each job's forklift has its forks, as last worked out (loaderInto): what draws the forklift raises its
// carriage by this (world3d/life.ts), with a stack on it or empty.
export const LOADER_FORKS: Record<JobAt, number> = { pickup: 0, drop: 0 };
// (How fast the forklift drives, units a second on average over a move; how long a quarter turn on the spot
// takes, and lifting, setting down or sliding a stack.)
const LIFT_SPEED = 9, QUARTER = 0.45, HANDLE = 0.45;
interface JobStep { t0: number; t1: number; kind: 'move' | 'turn' | 'wait'; ax: number; ay: number; bx: number; by: number; yaw0: number; yaw1: number; stack: number; what: 'lift' | 'stow' | 'unstow' | 'set' | '' }
export interface LoadJob {
  steps: JobStep[];
  trips: number[];          // when each trip is over (the script's seconds): trips[0] = 0, the start
  length: number;
  // For each stack, when it starts and stops being carried (its lift, or its slide out of the trailer; its slide
  // into the trailer, or its setting down).
  carry: [number, number][];
  unload: boolean;
}
function jobOf(at: JobAt): LoadJob {
  const L = JOB_LANES[at], unload = at === 'drop';
  const steps: JobStep[] = [];
  const face = Math.PI / 2;
  let t = 0, x = L.lanes[0], y = L.park, yaw = face;
  const move = (bx: number, by: number) => {
    // (Eased in and out: a short move takes a little longer than its length alone.)
    const time = Math.hypot(bx - x, by - y) / LIFT_SPEED + 0.35;
    steps.push({ t0: t, t1: t + time, kind: 'move', ax: x, ay: y, bx, by, yaw0: yaw, yaw1: yaw, stack: -1, what: '' });
    t += time; x = bx; y = by;
  };
  const turn = (to: number) => {
    const time = (Math.abs(to - yaw) / (Math.PI / 2)) * QUARTER;
    steps.push({ t0: t, t1: t + time, kind: 'turn', ax: x, ay: y, bx: x, by: y, yaw0: yaw, yaw1: to, stack: -1, what: '' });
    t += time; yaw = to;
  };
  const wait = (stack: number, what: JobStep['what']) => {
    steps.push({ t0: t, t1: t + HANDLE, kind: 'wait', ax: x, ay: y, bx: x, by: y, yaw0: yaw, yaw1: yaw, stack, what });
    t += HANDLE;
  };
  const trips = [0];
  const carry: [number, number][] = [];
  const fork = L.stack - FORK_REACH;
  L.lanes.forEach((lx, k) => {
    if (!unload) {
      move(lx, fork);
      const from = t;
      wait(k, 'lift');
      move(lx, L.trailer);
      wait(k, 'stow');
      carry.push([from, t]);
    } else {
      move(lx, L.trailer);
      const from = t;
      wait(k, 'unstow');
      move(lx, fork);
      wait(k, 'set');
      carry.push([from, t]);
    }
    move(lx, L.park);
    // (Over to the next lane: a quarter turn on the spot, along the park line, and back.)
    const next = L.lanes[k + 1];
    if (next !== undefined) {
      turn(next > lx ? 0 : Math.PI);
      move(next, L.park);
      turn(face);
    }
    trips.push(t);
  });
  return { steps, trips, length: t, carry, unload };
}
export const LOAD_JOBS: Record<JobAt, LoadJob> = { pickup: jobOf('pickup'), drop: jobOf('drop') };
// How many trips the scroll has the forklift on by a moment (a trip counts from when it starts).
export const tripsAt = (m: Moment, at: JobAt) => {
  const k = at === 'pickup' ? m.loaded : m.unloaded, n = JOB_LANES[at].lanes.length;
  return k >= 1 ? n : Math.min(n, Math.max(0, Math.ceil(k * n - 0.05)));
};
// Whether your truck stands where the job is, for its forklift to work: loading, or unloading and the rest after.
export const standsAt = (m: Moment, at: JobAt) => m.lift?.at === at || (at === 'drop' && m.unloaded >= 1 && Math.abs(m.tractor - DROP) < 0.01);
// Where a job's forklift is `time` seconds into its script, into `o`; and its freight, into `stacks`: five numbers
// a stack (x, y, yaw, how high it is lifted, and 1 shown or 0 not). No allocation.
export interface LoaderPose { x: number; y: number; yaw: number }
export function loaderInto(at: JobAt, time: number, o: LoaderPose, stacks: Float64Array): LoaderPose {
  const job = LOAD_JOBS[at], L = JOB_LANES[at];
  const t = Math.min(job.length, Math.max(0, time));
  let st = job.steps[job.steps.length - 1];
  for (const s of job.steps) if (t <= s.t1) { st = s; break; }
  const k = st.t1 > st.t0 ? Math.min(1, Math.max(0, (t - st.t0) / (st.t1 - st.t0))) : 1;
  const e = k * k * (3 - 2 * k);
  o.x = st.ax + (st.bx - st.ax) * e;
  o.y = st.ay + (st.by - st.ay) * e;
  o.yaw = st.yaw0 + (st.yaw1 - st.yaw0) * e;
  const c = Math.cos(o.yaw), sn = Math.sin(o.yaw);
  // (How near the trailer's side it is: the forks come up to the trailer's floor over the last of the way there,
  // and down again backing off, laden or not.)
  const near = smooth(1 - Math.abs(L.trailer - o.y) / FORK_RAISE);
  let forks = FORK_DECK * near;
  for (let i = 0; i < job.carry.length; i++) {
    const [from, to] = job.carry[i], b = i * 5;
    if (job.unload ? t >= to : t < from) {
      stacks[b] = L.lanes[i]; stacks[b + 1] = L.stack; stacks[b + 2] = Math.PI / 2; stacks[b + 3] = 0; stacks[b + 4] = 1;
      continue;
    }
    if (job.unload ? t < from : t >= to) { stacks[b + 4] = 0; continue; }
    // Carried: on the forks, lifted; being lifted (or set down), or sliding into the trailer (or out of it).
    let reach = FORK_REACH, lift = FORK_CARRY + (FORK_DECK - FORK_CARRY) * near;
    const h = st.stack === i ? k : -1;
    if (h >= 0 && st.what === 'lift') lift = FORK_CARRY * smooth(h);
    if (h >= 0 && st.what === 'set') lift = FORK_CARRY * (1 - smooth(h));
    forks = lift;
    if (h >= 0 && st.what === 'stow') reach += STOW * h * h;
    if (h >= 0 && st.what === 'unstow') reach += STOW * (1 - h) * (1 - h);
    stacks[b] = o.x + c * reach; stacks[b + 1] = o.y + sn * reach; stacks[b + 2] = o.yaw; stacks[b + 3] = lift; stacks[b + 4] = 1;
  }
  LOADER_FORKS[at] = forks;
  return o;
}
export function freightAt(m: Moment): { pickup: number; drop: number } {
  const n = FREIGHT.pickup.length, d = FREIGHT.drop.length;
  // Lifted at the start of a trip out to the trailer; set down at the end of a trip back from it.
  const gone = m.loaded >= 1 ? n : Math.min(n, Math.max(0, Math.ceil(m.loaded * n - 0.05)));
  const down = m.unloaded >= 1 ? d : Math.max(0, Math.floor(m.unloaded * d + 0.05));
  return { pickup: n - gone, drop: down };
}

// Scrolling through the scene: the page's scroll is the journey's units, with a little of the page before
// the truck's first stop and after its last.
const LEAD_IN = 70, LEAD_OUT = 90;
// The moment of the journey a share of the scroll is at, in units.
export const momentOf = (p: number) => Math.min(UNITS, Math.max(0, clamp01(p) * (UNITS + LEAD_IN + LEAD_OUT) - LEAD_IN));
// The share of the scroll at which the truck is at a stop.
export const shareOf = (stop: number) => (STOP_AT[stop] + LEAD_IN) / (UNITS + LEAD_IN + LEAD_OUT);

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// — models: things drawn about their own centre, facing +x —

// The model turned to face another way (quarter turns, so boxes stay square on).
function turned(boxes: Box[], heading: Heading): Box[] {
  return boxes.map((b) => {
    const x1 = b.x + b.w, y1 = b.y + b.d;
    switch (heading) {
      case 'x': return b;
      case '-x': return { ...b, x: -x1, y: -y1 };
      case 'y': return { ...b, x: -y1, y: b.x, w: b.d, d: b.w };
      case '-y': return { ...b, x: b.y, y: -x1, w: b.d, d: b.w };
    }
  });
}
// A model is a list of boxes about its own centre, facing +x (world3d/ turns it to face the way it goes).
const placed = (boxes: Box[], x: number, y: number, heading: Heading, kind?: TagKind): Box[] => {
  const out = turned(boxes, heading).map((b) => ({ ...b, x: b.x + x, y: b.y + y }));
  return kind ? tagged({ kind, x, y, heading }, out) : out;
};

// A tractor-trailer.
const RIG: Box[] = [
  { x: -13, y: -2, z: 0.6, w: 22.5, d: 4, h: 0.7, mat: 'dark' },
  { x: -13, y: -2.6, z: 1.3, w: 16, d: 5.2, h: 0.9, mat: 'sun' },
  { x: -13, y: -2.6, z: 2.2, w: 16, d: 5.2, h: 6.3, mat: 'wine' },
  { x: 4, y: -2.6, z: 1.3, w: 5.5, d: 5.2, h: 5.8, mat: 'wine' },
  { x: 9.5, y: -2.1, z: 4.4, w: 0.3, d: 4.2, h: 2.2, mat: 'dark' },
  { x: 4.6, y: 2.6, z: 4.4, w: 3, d: 0.3, h: 1.9, mat: 'dark' },
  ...[-11, -8, 1.5, 6.6].map((wx) => ({ x: wx, y: 2.3, z: 0, w: 2, d: 0.6, h: 1.8, mat: 'dark' as Mat })),
];

// Your truck is a tractor and its trailer, each drawn about its own turning point, so the tractor can run
// alone and back under the trailer. Coupled, the two are one thing (COUPLED, about its own middle), drawn in
// one order as everything here is, so no part of one is ever painted over the other. Wheels on both sides,
// glass, stacks, a reefer unit, lights.
export const HITCH = 7;
const wheels = (xs: number[]): Box[] => xs.flatMap((wx) => [
  { x: wx, y: 2.25, z: 0, w: 1.9, d: 0.65, h: 1.9, mat: 'dark' as Mat },
  { x: wx, y: -2.9, z: 0, w: 1.9, d: 0.65, h: 1.9, mat: 'dark' as Mat },
]);
const TRACTOR_BOXES: Box[] = [
  { x: -2.8, y: -2, z: 0.6, w: 11.6, d: 4, h: 0.5, mat: 'dark' },            // frame
  { x: -2, y: -1.5, z: 1.1, w: 2.6, d: 3, h: 0.1, mat: 'roof' },              // fifth wheel
  { x: 1.2, y: -2.6, z: 1.1, w: 5.2, d: 5.2, h: 6.5, mat: 'wine' },           // sleeper and cab
  { x: 1.4, y: -2.4, z: 7.6, w: 3.4, d: 4.8, h: 0.7, mat: 'wine' },           // roof fairing
  { x: 6.4, y: -2.3, z: 1.1, w: 2.6, d: 4.6, h: 3.4, mat: 'wine' },           // hood
  { x: 6.4, y: -2.2, z: 4.5, w: 0.25, d: 4.4, h: 2.3, mat: 'glass' },         // windscreen
  { x: 3.9, y: 2.6, z: 4.7, w: 2.2, d: 0.2, h: 2, mat: 'glass' },             // side windows
  { x: 3.9, y: -2.8, z: 4.7, w: 2.2, d: 0.2, h: 2, mat: 'glass' },
  { x: 0.6, y: 2, z: 1.1, w: 0.5, d: 0.5, h: 7.7, mat: 'white' },             // stacks
  { x: 0.6, y: -2.5, z: 1.1, w: 0.5, d: 0.5, h: 7.7, mat: 'white' },
  { x: 9, y: -2.4, z: 0.9, w: 0.4, d: 4.8, h: 1.1, mat: 'white' },            // bumper
  { x: 9.05, y: 1.5, z: 2.1, w: 0.3, d: 0.8, h: 0.8, mat: 'lamp' },           // headlamps
  { x: 9.05, y: -2.3, z: 2.1, w: 0.3, d: 0.8, h: 0.8, mat: 'lamp' },
  ...wheels([6.2, -2.4, -0.2]),
  { x: 9.4, y: -3.4, z: 0.06, w: 20, d: 6.8, h: 0.01, mat: 'beam' },          // their light on the road, brighter close to
  { x: 9.4, y: -2.6, z: 0.08, w: 10, d: 5.2, h: 0.01, mat: 'beam' },
];
const TRAILER_BOXES: Box[] = [
  { x: -9.2, y: -2, z: 1.2, w: 16.4, d: 4, h: 0.8, mat: 'dark' },             // frame
  { x: -9.4, y: -2.6, z: 2, w: 17, d: 5.2, h: 0.5, mat: 'sun' },              // floor rail
  { x: -9.4, y: -2.6, z: 2.5, w: 17, d: 5.2, h: 6.2, mat: 'wine' },           // the box
  { x: 7.6, y: -1.8, z: 4.6, w: 0.5, d: 3.6, h: 3.6, mat: 'white' },          // reefer unit
  { x: 2.6, y: -1.6, z: 0, w: 0.5, d: 0.5, h: 1.2, mat: 'dark' },             // landing gear
  { x: 2.6, y: 1.1, z: 0, w: 0.5, d: 0.5, h: 1.2, mat: 'dark' },
  { x: -9.6, y: -2.2, z: 2.9, w: 0.2, d: 4.4, h: 5.4, mat: 'roof' },          // doors
  { x: -9.65, y: 1.7, z: 2.2, w: 0.2, d: 0.7, h: 0.6, mat: 'pallet' },        // tail lamps
  { x: -9.65, y: -2.4, z: 2.2, w: 0.2, d: 0.7, h: 0.6, mat: 'pallet' },
  ...wheels([-8.2, -6]),
];
export const TRACTOR: Box[] = TRACTOR_BOXES;
export const TRAILER: Box[] = TRAILER_BOXES;
// (How far ahead of the coupled rig's middle the tractor's turning point is.)
export const RIG_MID = HITCH / 2;
const moved = (boxes: Box[], dx: number) => boxes.map((b) => ({ ...b, x: b.x + dx }));
export const COUPLED: Box[] = [...moved(TRAILER_BOXES, RIG_MID - HITCH), ...moved(TRACTOR_BOXES, RIG_MID)];

const car = (body: Mat): Box[] => [
  { x: -2.8, y: -1.3, z: 0.1, w: 5.6, d: 2.6, h: 0.4, mat: 'dark' },
  { x: -3, y: -1.5, z: 0.5, w: 6, d: 3, h: 1.4, mat: body },
  { x: -1.8, y: -1.3, z: 1.9, w: 3.2, d: 2.6, h: 1.1, mat: 'glass' },
];
const van = (body: Mat): Box[] => [
  { x: -3.3, y: -1.4, z: 0.1, w: 6.6, d: 2.8, h: 0.4, mat: 'dark' },
  { x: -3.5, y: -1.6, z: 0.5, w: 7, d: 3.2, h: 3.4, mat: body },
  { x: 3.5, y: -1.3, z: 2.3, w: 0.2, d: 2.6, h: 1.2, mat: 'glass' },
];
// A box truck in the fleet's colours, smaller than ours.
const boxTruck: Box[] = [
  { x: -5, y: -1.8, z: 0.4, w: 10, d: 3.6, h: 0.5, mat: 'dark' },
  { x: -5, y: -2, z: 0.9, w: 7, d: 4, h: 4.6, mat: 'white' },
  { x: 2.2, y: -2, z: 0.9, w: 2.8, d: 4, h: 3.4, mat: 'wine' },
];
export const TRAFFIC_MODELS: Box[][] = [car('white'), van('sun'), car('wine'), boxTruck, car('sun'), van('white')];
// (What each of those is.)
export const TRAFFIC_KINDS: TagKind[] = ['car', 'van', 'car', 'boxtruck', 'car', 'van'];
// (Where each one's axles are along it, rear and front: models/vehicles.ts draws its wheels there.)
export const TRAFFIC_AXLES: [number, number][] = [[-1.85, 1.85], [-2.25, 2.2], [-1.85, 1.85], [-2.9, 3.55], [-1.85, 1.85], [-2.25, 2.2]];

// A forklift, and the pallet on its forks.
export const FORKLIFT: Box[] = ([
  { x: -1.6, y: -1, z: 0.3, w: 2.6, d: 2, h: 1.7, mat: 'sun' },
  { x: -1.3, y: -0.8, z: 2, w: 1.4, d: 1.6, h: 1.5, mat: 'dark' },
  { x: 1, y: -0.9, z: 0.3, w: 0.3, d: 1.8, h: 3.8, mat: 'dark' },
  { x: 1.3, y: -0.7, z: 0.3, w: 1.7, d: 1.4, h: 0.2, mat: 'dark' },
]);
// A stack of freight on a pallet, standing on the ground.
export const STACK: Box[] = ([{ x: -1.7, y: -1.7, z: 0, w: 3.4, d: 3.4, h: 0.4, mat: 'dark' }, { x: -1.5, y: -1.5, z: 0.4, w: 3, d: 3, h: 2, mat: 'pallet' }, { x: -1.5, y: -1.5, z: 2.4, w: 3, d: 3, h: 1.6, mat: 'pallet' }]);
export const LOAD_ON_FORKS: Box[] = ([{ x: 1.4, y: -1, z: 0.5, w: 2, d: 2, h: 1.8, mat: 'pallet' }]);

// The container depot across the road from your yard (see buildWorld): its paved ground, x0..x1 by y0..y1; the
// gantry crane's middle along its rails, xc, and the two rails it stands on (y), which run from rails[0] to
// rails[1] (x); how high its girders' feet are; the lane the yard tractors take under it, eastward, and the back
// lane they come round by, with the two ends (x) of the loop they drive; the rows (y) and columns (x) of its
// stacks, each container 12 long and `wide`; where the gate's barrier crosses the lane; and how high a yard
// trailer's deck is (a container's foot on it).
export const DEPOT = {
  x0: 340, x1: 456, y0: 586, y1: 630, xc: 390, rail: [598.4, 627.2], rails: [372, 436], girder: 17.4, lane: 620.5, back: 590.4,
  west: 344.5, east: 452.5,
  rows: [601.6, 605.9, 610.2], cols: [371.7, 384, 396.3, 408.6, 420.9], wide: 3.95, gate: 367, deck: 1.9,
};
// (How many containers high each stack stands, by column and row. The crane's own column, the second, keeps
// room for the two it moves: one on the ground in the row by the lane, one on top of the middle row.)
const DEPOT_HIGH = [[2, 2, 1], [2, 1, 0], [1, 2, 1], [2, 1, 2], [2, 2, 0]];
const DEPOT_CRATES: Mat[] = ['wine', 'sun', 'pallet', 'white', 'glass', 'panel', 'wine', 'white'];

// A person in a hi-vis vest.
export const PERSON: Box[] = ([
  { x: -0.35, y: -0.35, z: 0, w: 0.7, d: 0.7, h: 1.6, mat: 'dark' },
  { x: -0.4, y: -0.45, z: 1.6, w: 0.8, d: 0.9, h: 1.2, mat: 'sun' },
  { x: -0.3, y: -0.3, z: 2.8, w: 0.6, d: 0.6, h: 0.6, mat: 'roof' },
]);

// A goods train: a locomotive and six wagons, facing +x, its front at 0.
const WAGONS: Mat[] = ['sun', 'white', 'wine', 'white', 'sun', 'wine'];
export const TRAIN_LENGTH = 16 + WAGONS.length * 15;
export const TRAIN: Box[] = ([
  { x: -16, y: -2.4, z: 0.4, w: 16, d: 4.8, h: 0.8, mat: 'dark' },
  { x: -16, y: -2.4, z: 1.2, w: 16, d: 4.8, h: 5, mat: 'wine' },
  { x: -4, y: -2.4, z: 6.2, w: 3, d: 4.8, h: 1, mat: 'dark' },
  ...WAGONS.flatMap((mat, i): Box[] => {
    const x = -16 - (i + 1) * 15;
    return [
      { x: x + 0.5, y: -2, z: 0.4, w: 14, d: 4, h: 0.8, mat: 'dark' },
      { x: x + 1, y: -2.4, z: 1.2, w: 13, d: 4.8, h: 5.2, mat },
    ];
  }),
]);
export const RAIL_Y = 880;
// The line runs from out of sight in the west to out of sight over the sea in the east.
const RAIL_FROM = 120, RAIL_TO = 1330;
export const TRAIN_SPEED = 26;
// Where a road crosses the line, a level crossing (models/rail.ts): its deck as high as the rails' heads across
// the line (DECK.flat either side of it), and eased down to the road either side, to DECK.foot. A vehicle
// crossing it rides up over it on its wheels (deckPose).
export const DECK = { top: 0.46, flat: 3.6, foot: 8.2 };
export const CROSSING_XS: number[] = ROADS.flatMap(({ points }) => points.slice(1).flatMap((b, i) => {
  const a = points[i];
  return a.x === b.x && Math.min(a.y, b.y) <= RAIL_Y && Math.max(a.y, b.y) >= RAIL_Y ? [a.x] : [];
}));
// The deck's height at (x, y): 0 off it.
export function deckAt(x: number, y: number): number {
  const dy = Math.abs(y - RAIL_Y);
  if (dy >= DECK.foot) return 0;
  for (const cx of CROSSING_XS) if (Math.abs(x - cx) < HALF) return DECK.top * smooth((DECK.foot - dy) / (DECK.foot - DECK.flat));
  return 0;
}
// A vehicle at (x, y) facing `yaw`, its axles `rear` and `front` along it: how high its middle is lifted and how
// far it is pitched (radians, nose up) where its wheels ride over a crossing's deck; into `out`.
export function deckPose(x: number, y: number, yaw: number, rear: number, front: number, out: { lift: number; pitch: number }) {
  out.lift = 0; out.pitch = 0;
  if (Math.abs(y - RAIL_Y) > DECK.foot + 6) return out;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const hr = deckAt(x + c * rear, y + s * rear), hf = deckAt(x + c * front, y + s * front);
  out.pitch = Math.atan2(hf - hr, front - rear);
  out.lift = hr + ((hf - hr) * -rear) / (front - rear);
  return out;
}
// (Where its front is at a moment, the same as trainAt's, without making anything.)
export const trainXAt = (seconds: number) => RAIL_FROM + ((seconds * TRAIN_SPEED) % (RAIL_TO - RAIL_FROM + TRAIN_LENGTH + 100));
export function trainAt(seconds: number): { x: number; fade: number } {
  const x = trainXAt(seconds);
  const fade = Math.min(1, Math.max(0, (x - RAIL_FROM - 10) / 40), Math.max(0, (RAIL_TO - (x - TRAIN_LENGTH) - 10) / 40));
  return { x, fade };
}

// A light aircraft, its tail in a colour.
const plane = (tail: Mat): Box[] => [
  { x: -9, y: -1.2, z: 1.2, w: 18, d: 2.4, h: 2.4, mat: 'white' },
  { x: -2, y: -9, z: 1.8, w: 4, d: 18, h: 0.6, mat: 'white' },
  { x: -9.5, y: -3.4, z: 2.2, w: 2.4, d: 6.8, h: 0.5, mat: 'white' },
  { x: -9, y: -0.4, z: 3.6, w: 3, d: 0.8, h: 2.8, mat: tail },
  { x: 7.4, y: -1, z: 2.5, w: 1.6, d: 2, h: 1.1, mat: 'glass' },
  { x: -1, y: -0.5, z: 0, w: 1, d: 1, h: 1.2, mat: 'dark' },
];
// Boats: one under sail, and the little ferry that plies between the pier and the island.
const sailboat = (x: number, y: number, sail: Mat): Box[] => tagged({ kind: 'sailboat', x, y, mat: sail }, [
  B(x - 4, y - 1.5, 0, 8, 3, 1.4, 'white'), B(x - 0.3, y - 0.3, 1.4, 0.6, 0.6, 9.5, 'dark'), B(x + 0.4, y - 0.2, 2.8, 3.8, 0.4, 7, sail),
]);
export const FERRY: Box[] = ([
  { x: -6, y: -2.2, z: 0, w: 12, d: 4.4, h: 1.6, mat: 'white' },
  { x: -3.5, y: -1.7, z: 1.6, w: 6, d: 3.4, h: 2.2, mat: 'wine' },
  { x: 2.5, y: -1.5, z: 2.2, w: 0.2, d: 3, h: 1.2, mat: 'glass' },
  { x: -5.4, y: -0.4, z: 1.6, w: 0.8, d: 0.8, h: 3.4, mat: 'glass' },
]);

// The sea's edge, north to south: the sea is everything east of it.
const COAST: Pt[] = [
  { x: 1040, y: -700 }, { x: 1040, y: -120 }, { x: 1100, y: -60 }, { x: 1100, y: 200 }, { x: 1090, y: 230 }, { x: 1090, y: 430 }, { x: 1120, y: 470 },
  { x: 1120, y: 700 }, { x: 1070, y: 760 }, { x: 1070, y: 840 }, { x: 1110, y: 900 }, { x: 1110, y: 1010 }, { x: 1060, y: 1200 }, { x: 900, y: 1400 },
];
// The coast as it is drawn: the line above with its corners rounded (each by its own radius: wide, so that no
// corner reads as a kink, a little less at the lighthouse's point; none at the quay's two corners, which stay
// exact), and a gentle wander in and out, so that no stretch of it is ruled straight: out on the open coast, and
// a little along the beach and the bay too (never along the quay, round the lighthouse's point or where the
// railway's causeway leaves the land). (Trees and what stands by the sea keep to the line above, a margin inside
// this one, so that they stand where they always have.)
function shoreline(line: Pt[], radii: number[]): Pt[] {
  const out: Pt[] = [];
  const open = (y: number) => (y < -900 || y > 1700 ? 0 : Math.min(1, Math.max(0, (175 - y) / 40, (y - 930) / 40, y > 485 && y < 760 ? 0.3 * Math.min(1, (y - 485) / 30, (760 - y) / 30) : 0)));
  const wander = (p: Pt): Pt => {
    const k = open(p.y);
    return k > 0 ? { x: p.x + k * (Math.sin((p.y / 83) * Math.PI * 2 + 1.3) * 3.2 + Math.sin((p.y / 29) * Math.PI * 2 + 0.4) * 1.1), y: p.y } : p;
  };
  // (A straight stretch from a to b, in steps of a few units where it wanders.)
  const leg = (a: Pt, b: Pt) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y), steps = open(a.y) > 0 || open(b.y) > 0 ? Math.ceil(len / 8) : 1;
    for (let s = 1; s < steps; s++) out.push(wander({ x: lerp(a.x, b.x, s / steps), y: lerp(a.y, b.y, s / steps) }));
  };
  let from = line[0];
  out.push(from);
  for (let i = 1; i < line.length; i++) {
    const b = line[i], r = radii[i] ?? 0, c = line[i + 1];
    if (!c || r <= 0) { leg(from, b); out.push(b); from = b; continue; }
    // A rounded corner: from where it leaves the leg in, along a smooth curve, to where it joins the leg out.
    const l1 = Math.hypot(b.x - from.x, b.y - from.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const u1 = { x: (b.x - from.x) / l1, y: (b.y - from.y) / l1 }, u2 = { x: (c.x - b.x) / l2, y: (c.y - b.y) / l2 };
    const turn = Math.acos(Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y)));
    const t = Math.min(r * Math.tan(turn / 2), l1 * 0.45, l2 * 0.45);
    const t1 = { x: b.x - u1.x * t, y: b.y - u1.y * t }, t2 = { x: b.x + u2.x * t, y: b.y + u2.y * t };
    leg(from, t1);
    const n = Math.max(2, Math.ceil((turn * r) / 3));
    for (let s = 0; s <= n; s++) {
      const k = s / n, m = 1 - k;
      out.push(wander({ x: m * m * t1.x + 2 * m * k * b.x + k * k * t2.x, y: m * m * t1.y + 2 * m * k * b.y + k * k * t2.y }));
    }
    from = t2;
  }
  return out;
}
function coastAt(y: number): number {
  if (y <= COAST[0].y) return COAST[0].x;
  for (let i = 1; i < COAST.length; i++) {
    if (y <= COAST[i].y) return lerp(COAST[i - 1].x, COAST[i].x, (y - COAST[i - 1].y) / (COAST[i].y - COAST[i - 1].y));
  }
  return COAST[COAST.length - 1].x;
}
// A pond or a lake: a rounded shape about a centre, never quite a circle. `wobble` is how far out it reaches
// (times its radii) at evenly spaced angles round it; between them the shore runs on in a smooth curve (a
// closed Catmull-Rom spline through them), a point every three units or so of shore.
function pond(cx: number, cy: number, rx: number, ry: number, wobble: number[]): Corner[] {
  const n = wobble.length, at = (i: number) => wobble[((i % n) + n) % n];
  const count = Math.max(48, Math.min(160, Math.round((Math.PI * (rx + ry)) / 3)));
  return pts(Array.from({ length: count }, (_, j): Corner => {
    const a = (j / count) * Math.PI * 2, s = (j / count) * n, i = Math.floor(s), t = s - i;
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, 0];
  }));
}
// A smooth closed outline moved out (or in, `by` < 0) by `by` units all round, each point along its normal.
function outset(outline: Corner[], by: number): Corner[] {
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const out = area > 0 ? 1 : -1;
  return outline.map((p, i): Corner => {
    const a = outline[(i + n - 1) % n], b = outline[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    return [p[0] + (dy / len) * by * out, p[1] - (dx / len) * by * out, p[2]];
  });
}
// A band along an open line (a coast), from `from` to `to` units off it, measured along the line's normal
// (dy, -dx): for a coast run north to south, toward the sea. (`from` may be given point by point, to taper it.)
function band(line: Pt[], from: number | ((i: number) => number), to: number): Corner[] {
  const side = (i: number, by: number): Corner => {
    const p = line[i];
    // (Mitred at a bend: the band keeps its width along both legs.)
    const n1 = i > 0 ? norm(line[i - 1], p) : null, n2 = i < line.length - 1 ? norm(p, line[i + 1]) : null;
    const nx = (n1?.x ?? 0) + (n2?.x ?? 0), ny = (n1?.y ?? 0) + (n2?.y ?? 0), nl = Math.hypot(nx, ny) || 1;
    const cos = n1 && n2 ? Math.max(0.5, (nx / nl) * n1.x + (ny / nl) * n1.y) : 1;
    return [p.x + (nx / nl) * (by / cos), p.y + (ny / nl) * (by / cos), 0];
  };
  return [...line.map((_, i) => side(i, typeof from === 'number' ? from : from(i))), ...line.map((_, i) => side(i, to)).reverse()];
}
const norm = (a: Pt, b: Pt): Pt => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: dy / l, y: -dx / l }; };
// The bank round a pond or a lake: a ring of sand from just over the water's edge to `wide` beyond it.
const shore = (outline: Corner[], wide = 1.8): Patch => ({ kind: 'sand', points: outset(outline, wide), holes: [outset(outline, -0.35)] });

// A line (the coast) that crosses a convex outline (the edge of the ground) once, in and out: where it comes in
// (on the outline's edge `inAt`, from its corner inAt to the next), the line's corners inside, and where it goes
// out (on edge `outAt`).
function across(line: Pt[], outline: [number, number][]) {
  const hits: { t: number; p: Pt; edge: number }[] = [];
  line.slice(1).forEach((b, i) => {
    const a = line[i];
    outline.forEach(([cx, cy], k) => {
      const [dx, dy] = outline[(k + 1) % outline.length];
      const den = (b.x - a.x) * (dy - cy) - (b.y - a.y) * (dx - cx);
      if (!den) return;
      const t = ((cx - a.x) * (dy - cy) - (cy - a.y) * (dx - cx)) / den, s2 = ((cx - a.x) * (b.y - a.y) - (cy - a.y) * (b.x - a.x)) / den;
      if (t >= 0 && t < 1 && s2 >= 0 && s2 <= 1) hits.push({ t: i + t, p: P(lerp(a.x, b.x, t), lerp(a.y, b.y, t)), edge: k });
    });
  });
  hits.sort((p, q) => p.t - q.t);
  const first = hits[0], last = hits[hits.length - 1];
  return { inAt: first.edge, outAt: last.edge, from: first.p, to: last.p, within: line.filter((_, i) => i > first.t && i < last.t + 1e-9 && i <= last.t) };
}

// The heights of what lies flat on the ground, kind by kind, so that nothing lies in the same plane as anything
// it overlaps (where the two would flicker as the camera moves): the water lowest, just over the ground; the
// fields over the ground; sand over the fields and over the water's edge; paving over that; roads over paving;
// paint on the roads; light over everything. (The railway keeps its own heights, its sleepers between the roads
// and the paint, its rails over all.)
// (A road's wear lies on its asphalt, a stretch along y over one along x where they cross, by its own z; iron
// covers over that, under the paint.)
const LAYER: Partial<Record<Flat, number>> = { water: 0.008, wheat: 0.016, soil: 0.016, pasture: 0.016, sand: 0.024, plaza: 0.032, pave: 0.0365, asphalt: 0.041, wear: 0.0455, iron: 0.054, lane: 0.06, paint2: 0.06, glow: 0.1, flood: 0.1 };
// The quay at the port: its wall along the sea from QUAY.y0 to QUAY.y1 at x = QUAY.x, the water at its foot
// `drop` lower than the land, coming back up to the sea's level `out` units from it (the water is a single level
// everywhere else; the slope is never seen, only the wall).
const QUAY = { x: 1090, y0: 230, y1: 430, drop: 1.3, out: 4 };
// How deep the water is at the foot of the quay at y along it: all of `drop`, easing to none at its ends.
const quayDrop = (y: number) => {
  const e = (d: number) => { const t = clamp01((d - 2) / 12); return t * t * (3 - 2 * t); };
  return QUAY.drop * e(y - QUAY.y0) * e(QUAY.y1 - y);
};

// — the world —

// — what a screen can ever show —
//
// The camera holds one point of the world (the road where your truck is: cameraAt) at one place on the screen,
// and shows the world at one of two scales: zoomed in along the whole journey, and zoomed out at its start, under
// the page's opening (and every scale between the two there, as the page scrolls from one to the other). So all
// a screen can ever show is a frame about that point: so far to its left, its right, above and below it, in the
// drawing's own pixels at a scale of 1. FRAMES are the frames the world is kept for, three shapes of window
// each: a wide, short one (to 32:9), an ordinary one (16:9 to square) and a tall, narrow one (a phone or a tablet
// held upright). A window that would show more than any of them is shown the world a little larger instead
// (leastScale: JourneyWorld.tsx), so no screen ever sees past what is kept. [left, right, up, down]
export const FRAMES: Record<'near' | 'far', [number, number, number, number][]> = {
  near: [[1300, 2873, 599, 838], [599, 1625, 992, 1385], [853, 853, 1488, 1612]],
  far: [[1593, 3090, 676, 941], [835, 2500, 1098, 1535], [842, 842, 1540, 1664]],
};
// The least scale at which a window `w` by `h` px, holding the camera's point at (fx, fy) in it, shows nothing
// outside the frames of that kind.
export function leastScale(kind: 'near' | 'far', w: number, h: number, fx: number, fy: number): number {
  let least = Infinity;
  for (const f of FRAMES[kind]) least = Math.min(least, Math.max(fx / f[0], (w - fx) / f[1], fy / f[2], (h - fy) / f[3]));
  return least;
}
// Where that is on the ground: every frame about every point the camera holds, a margin wider all round (what
// stands just outside a frame and leans into it, or throws its shadow in; the camera rounding a corner). Kept as
// a grid of cells across VIEW (u = x - y, v = x + y); `has` says whether a rectangle of it touches any of that.
const SEEN_CELL = 16, SEEN_MARGIN = 56;
export interface Seen { u0: number; u1: number; v0: number; v1: number; cells: number; has(u0: number, v0: number, u1: number, v1: number): boolean }
let seenWas: Seen | null = null;
export function seenArea(): Seen {
  if (seenWas) return seenWas;
  const nu = Math.ceil((VIEW.u1 - VIEW.u0) / SEEN_CELL), nv = Math.ceil((VIEW.v1 - VIEW.v0) / SEEN_CELL);
  const grid = new Uint8Array(nu * nv);
  const cu = (u: number) => Math.min(nu - 1, Math.max(0, Math.floor((u - VIEW.u0) / SEEN_CELL)));
  const cv = (v: number) => Math.min(nv - 1, Math.max(0, Math.floor((v - VIEW.v0) / SEEN_CELL)));
  const p: Place = { x: 0, y: 0, yaw: 0 };
  // (The frames at a moment of the journey: the near ones, or, as far out as the camera may be there, the far
  // ones and every one between: a frame grows by equal ratios as the camera goes out.)
  const stamp = (units: number) => {
    alongInto(OUR_LANE, Math.min(ROUTE_LENGTH, Math.max(0, cameraAt(units))), p);
    const u = p.x - p.y, v = p.x + p.y, out = farShare(units);
    FRAMES.near.forEach((near, k) => {
      const far = FRAMES.far[k], at = (i: number) => near[i] * (far[i] / near[i]) ** out;
      const a0 = cu(u - at(0) / (COS * UNIT) - SEEN_MARGIN), a1 = cu(u + at(1) / (COS * UNIT) + SEEN_MARGIN);
      const b0 = cv(v - at(2) / (UNIT / 2) - SEEN_MARGIN), b1 = cv(v + at(3) / (UNIT / 2) + SEEN_MARGIN);
      for (let j = b0; j <= b1; j++) grid.fill(1, j * nu + a0, j * nu + a1 + 1);
    });
  };
  for (let units = 0; units <= UNITS + 8; units += 4) stamp(units);
  let a0 = nu, a1 = -1, b0 = nv, b1 = -1, cells = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (grid[j * nu + i]) { cells++; a0 = Math.min(a0, i); a1 = Math.max(a1, i); b0 = Math.min(b0, j); b1 = Math.max(b1, j); }
  seenWas = {
    u0: VIEW.u0 + a0 * SEEN_CELL, u1: VIEW.u0 + (a1 + 1) * SEEN_CELL, v0: VIEW.v0 + b0 * SEEN_CELL, v1: VIEW.v0 + (b1 + 1) * SEEN_CELL, cells,
    has(u0, v0, u1, v1) {
      if (u1 < VIEW.u0 || u0 > VIEW.u1 || v1 < VIEW.v0 || v0 > VIEW.v1) return false;
      const i0 = cu(u0), i1 = cu(u1), j1 = cv(v1);
      for (let j = cv(v0); j <= j1; j++) for (let i = i0; i <= i1; i++) if (grid[j * nu + i]) return true;
      return false;
    },
  };
  return seenWas;
}

export interface World {
  // Everything that stands, each box marked `nature` if it is nature (what grows, the hills, and whatever stands
  // on a hill): behind the page's opening the world is shown without it.
  boxes: Box[];
  // What lies flat on the ground.
  flats: Patch[];
  turbines: Pt[];
  // The rectangle of the world a screen can show (seenArea), on the screen at a zoom of 1 (px, from iso).
  minX: number; minY: number; width: number; height: number;
  // The same on the ground: the corners of the world, as [x, y].
  ground: [number, number][];
  // The ground itself: much bigger than that, so that whatever a screen shows, and however far the camera goes,
  // it never shows the ground's edge; with a hole where the water at the quay's foot lies lower than the land.
  land: { outline: [number, number][]; holes: [number, number][][] };
}

// (What grows, and the hills, are marked as nature: behind the page's opening the world is shown without them.)
const grown = (boxes: Box[]): Box[] => boxes.map((b) => ({ ...b, nature: true }));
const tree = (x: number, y: number, s = 1, z = 0): Box[] => tagged({ kind: 'tree', x, y, z, s }, grown([
  { x: x - 0.6, y: y - 0.6, z, w: 1.2, d: 1.2, h: 2.5 * s, mat: 'pallet' },
  { x: x - 2.6 * s, y: y - 2.6 * s, z: z + 2.5 * s, w: 5.2 * s, d: 5.2 * s, h: 3.4 * s, mat: 'sun' },
  { x: x - 1.6 * s, y: y - 1.6 * s, z: z + 5.9 * s, w: 3.2 * s, d: 3.2 * s, h: 2.6 * s, mat: 'sun' },
]));
// A bush: a tree with no trunk (`h` 0), low and round.
const bush = (x: number, y: number, s = 1, z = 0): Box[] => tagged({ kind: 'tree', x, y, z, s, h: 0 }, grown([
  { x: x - 1.4 * s, y: y - 1.4 * s, z, w: 2.8 * s, d: 2.8 * s, h: 1.5 * s, mat: 'sun' },
]));
// A pine: a trunk and three tiers, each narrower than the one below.
const pine = (x: number, y: number, s = 1, z = 0): Box[] => tagged({ kind: 'pine', x, y, z, s }, grown([
  { x: x - 0.4 * s, y: y - 0.4 * s, z, w: 0.8 * s, d: 0.8 * s, h: 1.6 * s, mat: 'pallet' },
  { x: x - 2.6 * s, y: y - 2.6 * s, z: z + 1.6 * s, w: 5.2 * s, d: 5.2 * s, h: 2.6 * s, mat: 'pine' },
  { x: x - 1.8 * s, y: y - 1.8 * s, z: z + 4.2 * s, w: 3.6 * s, d: 3.6 * s, h: 2.6 * s, mat: 'pine' },
  { x: x - 1 * s, y: y - 1 * s, z: z + 6.8 * s, w: 2 * s, d: 2 * s, h: 2.4 * s, mat: 'pine' },
]));
const orchardTree = (x: number, y: number): Box[] => tagged({ kind: 'orchard', x, y }, grown([
  { x: x - 0.5, y: y - 0.5, z: 0, w: 1, d: 1, h: 1.6, mat: 'pallet' },
  { x: x - 2.2, y: y - 2.2, z: 1.6, w: 4.4, d: 4.4, h: 3.4, mat: 'sun' },
]));
const B = (x: number, y: number, z: number, w: number, d: number, h: number, mat: Mat, top?: Mat): Box => ({ x, y, z, w, d, h, mat, top });
// A building with bands of windows on its two seen sides. On the roof, as roofs have: a plant unit and a
// vent, and on a warehouse rows of skylights, lit from inside at night. (What is on the roof is drawn with the
// building, after it, wherever on the roof it is: see standing.)
function building(x: number, y: number, w: number, d: number, h: number, every = 6, crown?: Mat): Box[] {
  const base = B(x, y, 0, w, d, h, 'white', 'roof');
  const out = [base];
  for (let z = 4; z < h - 3; z += every) out.push(B(x + 2, y + d, z, w - 4, 0.4, 2, 'glass'), B(x + w, y + 2, z, 0.4, d - 4, 2, 'glass'));
  if (crown) out.push(B(x, y, h, w, d, 3, crown));
  const top = h + (crown ? 3 : 0);
  const roof: Box[] = [];
  if (w >= 18 && d >= 16) roof.push(B(x + w * 0.2, y + d * 0.22, top, 4.5, 3.4, 1.7, 'roof', 'white'), B(x + w * 0.62, y + d * 0.55, top, 2, 2, 1.1, 'white', 'dark'));
  if (every >= 20 && w >= 40 && d >= 30) {
    for (const ry of [y + d * 0.42, y + d * 0.74]) for (let sx = x + 6; sx <= x + w - 10; sx += 9) roof.push(B(sx, ry, top, 5, 2.6, 0.3, 'glass'));
  }
  return tagged({ kind: 'building', x, y, w, d, h, every, crown }, [...out, ...standing(base, [], roof).slice(1)]);
}
// A house on its plot (world3d/models/houseplans.ts: its kind, 0 to KINDS - 1; whether it is turned over; `bare`,
// the house alone, where there is no room for a plot; `last`, the last plot of its row; `look`, its colours;
// `seed`, what is in its garden). Its boxes are what stands (walls, eaves, porch, shed, hedges: the drawer draws
// the house itself, models/houses.ts); its flats, the drive and the path to the lane, and by night the pool of
// light at its door; and with them its garden's trees and the car on its drive.
function house(x: number, y: number, kind: number, o: { flip?: boolean; bare?: boolean; last?: boolean; look?: number; seed?: number } = {}): { boxes: Box[]; flats: Patch[] } {
  const seed = o.seed ?? Math.round(x * 7 + y * 13), last = o.last === true;
  const plan = planOf(kind, o.flip === true, o.bare === true, seed);
  const tag: Tag = { kind: 'house', x, y, w: kind, s: (plan.flip ? FLIP : 0) | (plan.bare ? BARE : 0) | (last ? LAST : 0), h: o.look ?? Math.floor(pick(seed, 0) * 9), every: seed };
  const own: Box[] = [];
  for (const b of plan.blocks) {
    if (b.open) { own.push(B(x + b.u - 0.35, y + b.v - 0.35, b.h, b.w + 0.7, b.d + 0.7, 0.42, 'white')); continue; }
    own.push(B(x + b.u, y + b.v, 0, b.w, b.d, b.h, 'white'), B(x + b.u - 0.5, y + b.v - 0.5, b.h, b.w + 1, b.d + 1, 0.5, 'roof'));
    if (b.porch) own.push(B(x + b.porch.u0, y + b.v + b.d, 3.4, b.porch.u1 - b.porch.u0, b.porch.d, 0.4, 'white'));
  }
  const flats: Patch[] = [];
  const more: Box[] = [];
  if (!plan.bare) {
    const x0 = x + PLOT.u0, y0 = y + PLOT.v0, yf = y + PLOT.v1 - 0.9, wide = PLOT.u1 - PLOT.u0;
    own.push(B(x0, y0, 0, wide, 0.95, 1.75, 'sun'), B(x0, y0 + 0.95, 0, 0.95, yf - y0, 1.55, 'sun'));
    if (last) own.push(B(x0 + wide - 0.95, y0 + 0.95, 0, 0.95, yf - y0, 1.55, 'sun'));
    if (plan.edge === 'hedge') for (const [r0, r1] of frontRuns(plan, last)) own.push(B(x + r0, yf, 0, r1 - r0, 0.85, 1.05, 'sun'));
    if (plan.shed) own.push(B(x + plan.shed[0], y + plan.shed[1], 0, plan.shed[2], plan.shed[3], 2.5, 'pallet'));
    if (plan.drive) flats.push({ kind: 'plaza', points: rect(x + plan.drive.u, y + plan.drive.v, plan.drive.w, PLOT.lane - plan.drive.v) });
    flats.push({ kind: 'plaza', points: rect(x + plan.path.u - 0.75, y + plan.path.v, 1.5, PLOT.lane - plan.path.v) });
    flats.push({ kind: 'glow', points: disc(x + plan.path.u, y + plan.path.v + 0.4, 3.4) });
    for (const [u, v, s] of plan.tree) more.push(...tree(x + u, y + v, s));
    for (const [u, v, s] of plan.bush) more.push(...bush(x + u, y + v, s));
    if (plan.car) more.push(...placed(car((['white', 'wine', 'sun', 'panel', 'roof', 'glass'] as Mat[])[Math.floor(pick(seed, 13) * 6)]), x + plan.car[0], y + plan.car[1], pick(seed, 14) < 0.5 ? 'y' : '-y', 'car'));
  }
  return { boxes: [...tagged(tag, own), ...more], flats };
}

// Fields: stripes of crops, running along x or y.
function field(x: number, y: number, w: number, d: number, kinds: Flat[], along: 'x' | 'y', every = 8): Patch[] {
  const out: Patch[] = [];
  const n = Math.ceil((along === 'x' ? d : w) / every);
  for (let i = 0; i < n; i++) {
    const kind = kinds[i % kinds.length];
    if (along === 'x') out.push({ kind, points: rect(x, y + i * every, w, Math.min(every, d - i * every), 0.02) });
    else out.push({ kind, points: rect(x + i * every, y, Math.min(every, w - i * every), d, 0.02) });
  }
  return out;
}

// Places kept clear of trees: the roads, and everything built.
type Rect = [number, number, number, number];
function roadRects(points: Pt[], loop: boolean, pad: number): Rect[] {
  const all = loop ? [...points, points[0]] : points;
  return all.slice(1).map((b, i) => {
    const a = all[i];
    return [Math.min(a.x, b.x) - pad, Math.min(a.y, b.y) - pad, Math.abs(b.x - a.x) + 2 * pad, Math.abs(b.y - a.y) + 2 * pad];
  });
}

// — the roads' surface —
//
// Each stretch of road is a strip of asphalt HALF either side of its centre line. Where two roads meet at a right
// angle, the corner between them is filled out in a curve (FILLET round), as kerbs are laid at a junction; where a
// road bends with nothing else there, the outside of the bend is round as well (twice HALF round, about the inside
// corner), its edge line and its kerb with it, and a dash of its centre line follows the curve. Painted on: the
// centre line's dashes, a thin line along each edge (open where another road comes in), a stop line where a side
// road meets a main one, and zebra crossings by downtown. A road that runs on out of sight (`onward`) runs on, as
// asphalt, well past where any screen could see it end.
const FILLET = 8;
// (Inside a bend the corner is rounder: your trailer, which cuts inside a turn, keeps clear of its kerb.)
const BEND_FILLET = 12;
const ONWARD = 700;
// Where the zebra crossings are: across a side road where it meets the main one (its junction and the way the
// side road leaves it), or across a road at a point along it.
const ZEBRAS: { at: Pt; arm?: Pt }[] = [
  { at: P(400, 330), arm: P(0, -1) },     // downtown, at the foot of its street
  { at: P(300, 244), arm: P(1, 0) },      // downtown, its north street
  { at: P(472, 330) },                    // from the customer's square to the park's path
];
// Where three or more roads meet, and the ways they leave.
interface Junction { at: Pt; arms: Pt[] }
// What a stretch of road is: 3 the highway north, 4 the mountain's switchbacks, 1 a street of downtown and Reno,
// 2 a main road.
function roadOf(a: Pt, b: Pt): number {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  if (x0 === 300 && x1 === 300 && y1 <= 330) return 3;
  if (x0 >= 700 && x1 <= 790 && y0 >= 570 && y1 <= 740) return 4;
  if (x0 >= 300 && x1 <= 790 && y0 >= 170 && y1 <= 330) return 1;
  // (And the loop's west side, past the houses and the park: a street as well.)
  if (x0 === 300 && x1 === 300 && y0 >= 330 && y1 <= 640) return 1;
  return 2;
}
// The junctions with traffic lights (a stop line where a road comes in; elsewhere, give-way teeth).
const SIGNALS = new Set(['300,330', '790,330', '400,330', '620,740', '300,640', '530,330']);
// (Where they are, for whoever lights them: world3d/scene.ts.)
export const SIGNAL_JUNCTIONS: Pt[] = [...SIGNALS].map((k) => { const [x, y] = k.split(',').map(Number); return P(x, y); });
// (Half the road between its edge lines: its wear's lanes; the shoulders lie outside that.)
const LANES = HALF - 0.9;
function roadSurface(paths: [Pt[], boolean, boolean?][], junctions: Junction[] = []): Patch[] {
  const out: Patch[] = [];
  const key = (p: Pt) => `${p.x},${p.y}`;
  const nodes = new Map<string, { at: Pt; arms: Pt[] }>();
  const arm = (p: Pt, d: Pt) => {
    let n = nodes.get(key(p));
    if (!n) { n = { at: p, arms: [] }; nodes.set(key(p), n); }
    if (!n.arms.some((a) => a.x === d.x && a.y === d.y)) n.arms.push(d);
  };
  // Every stretch: from a to b, its way u (a unit step along x or y), how long, and whether it runs on past b.
  const runs = paths.flatMap(([points, loop, onward]) => {
    const all = loop ? [...points, points[0]] : points;
    return all.slice(1).map((b0, i) => {
      const a = all[i], u = { x: Math.sign(b0.x - a.x), y: Math.sign(b0.y - a.y) };
      const last = !loop && i === all.length - 2 && onward === true;
      const b = last ? P(b0.x + u.x * ONWARD, b0.y + u.y * ONWARD) : b0;
      return { a, b, u, len: Math.abs(b.x - a.x) + Math.abs(b.y - a.y), seen: last ? b0 : null };
    });
  });
  for (const r of runs) { arm(r.a, r.u); arm(r.b, { x: -r.u.x, y: -r.u.y }); }
  // (A stretch that passes through a junction without a corner there: a road that ends on it, or crosses it.)
  const within = (r: (typeof runs)[number], p: Pt) => {
    const s = (p.x - r.a.x) * r.u.x + (p.y - r.a.y) * r.u.y;
    const off = (p.x - r.a.x) * -r.u.y + (p.y - r.a.y) * r.u.x;
    return Math.abs(off) < 1e-6 && s > 1e-6 && s < r.len - 1e-6 ? s : -1;
  };
  for (const n of [...nodes.values()]) for (const r of runs) if (within(r, n.at) > 0) { arm(n.at, r.u); arm(n.at, { x: -r.u.x, y: -r.u.y }); }
  for (const r of runs) for (const q of runs) {
    if (r.u.x === 0 || q.u.y === 0) continue;
    const p = P(q.a.x, r.a.y);
    if (within(r, p) > 0 && within(q, p) > 0) for (const d of [r.u, q.u]) { arm(p, d); arm(p, { x: -d.x, y: -d.y }); }
  }
  const bend = (p: Pt) => { const n = nodes.get(key(p)); return !!n && n.arms.length === 2 && n.arms[0].x * n.arms[1].x + n.arms[0].y * n.arms[1].y === 0; };
  for (const n of nodes.values()) if (n.arms.length >= 3) junctions.push({ at: n.at, arms: [...n.arms] });
  // (A road's end that goes nowhere else: it ends on its lot's edge, square, its lines painted right to it.)
  const deadEnd = (p: Pt) => { const n = nodes.get(key(p)); return !!n && n.arms.length === 1; };
  const at = (c: Pt, d1: Pt, s1: number, d2: Pt, s2: number): Corner => [c.x + d1.x * s1 + d2.x * s2, c.y + d1.y * s1 + d2.y * s2, 0];
  // A quarter of a circle about c, radius r, from the way -d2 round to the way -d1.
  const arc = (c: Pt, r: number, d1: Pt, d2: Pt, n: number, t0 = 0, t1 = Math.PI / 2): Corner[] => Array.from({ length: n + 1 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / n;
    return at(c, d2, -Math.cos(t) * r, d1, -Math.sin(t) * r);
  });
  // A thin curved band (a painted line along a curve) about c, between radii r0 and r1.
  const curve = (c: Pt, r0: number, r1: number, d1: Pt, d2: Pt, n: number, t0?: number, t1?: number): Corner[] => [...arc(c, r1, d1, d2, n, t0, t1), ...arc(c, r0, d1, d2, n, t0, t1).reverse()];
  const xy = (p: Corner): [number, number] => [p[0], p[1]];
  const span = (ps: Corner[]): [number, number, number, number] => [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1])), Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))];
  const paint = (points: Corner[]) => out.push({ kind: 'lane', points });
  // A painted bar from s0 to s1 along a stretch from p the way u, from t0 to t1 across it (toward u's right, (-u.y, u.x)).
  const bar = (p: Pt, u: Pt, s0: number, s1: number, t0: number, t1: number) => {
    const r = P(-u.y, u.x);
    paint([at(p, u, s0, r, t0), at(p, u, s1, r, t0), at(p, u, s1, r, t1), at(p, u, s0, r, t1)]);
  };

  // The asphalt, stretch by stretch: past its ends by HALF (to fill the junction), or short of a bend by HALF, or
  // to a dead end exactly.
  for (const r of runs) {
    const ea = bend(r.a) ? -HALF : deadEnd(r.a) ? 0 : HALF, eb = bend(r.b) ? -HALF : deadEnd(r.b) ? 0 : HALF;
    const x0 = r.a.x - r.u.x * ea, y0 = r.a.y - r.u.y * ea, x1 = r.b.x + r.u.x * eb, y1 = r.b.y + r.u.y * eb;
    const [ax, bx] = r.u.x ? [Math.min(x0, x1), Math.max(x0, x1)] : [x0 - HALF, x0 + HALF];
    const [ay, by] = r.u.y ? [Math.min(y0, y1), Math.max(y0, y1)] : [y0 - HALF, y0 + HALF];
    if (!r.seen) { out.push({ kind: 'asphalt', points: rect(ax, ay, bx - ax, by - ay) }); continue; }
    // (A road that runs on out of sight: where no screen sees it, without kerbs.)
    const e = P(r.seen.x + r.u.x * HALF, r.seen.y + r.u.y * HALF);
    const [sx0, sx1] = r.u.x ? [Math.min(x0, e.x), Math.max(x0, e.x)] : [ax, bx], [sy0, sy1] = r.u.y ? [Math.min(y0, e.y), Math.max(y0, e.y)] : [ay, by];
    const [fx0, fx1] = r.u.x ? [Math.min(e.x, x1), Math.max(e.x, x1)] : [ax, bx], [fy0, fy1] = r.u.y ? [Math.min(e.y, y1), Math.max(e.y, y1)] : [ay, by];
    out.push({ kind: 'asphalt', points: rect(sx0, sy0, sx1 - sx0, sy1 - sy0) }, { kind: 'asphalt', points: rect(fx0, fy0, fx1 - fx0, fy1 - fy0), cut: [fx0, fy0, fx1, fy1] });
  }
  // The wear of each stretch, over its asphalt: a strip between its edge lines, from end to end (a bend's own
  // wear goes on round it; where the stretch ends at another road it stops at that road's edge, faded out before
  // it; where another stretch goes straight on, it runs to their meeting). Its shoulders, outside the edge
  // lines, are laid with them (below).
  const NEVER = 1e6;
  const wearOf = new Map<(typeof runs)[number], [number, number, number, number]>();
  for (const r of runs) {
    const ending = (p: Pt, w: Pt, onward: boolean): [number, boolean] => {
      if (onward) return [0, false];
      if (bend(p)) return [HALF, false];
      if (deadEnd(p)) return [0, true];
      const n = nodes.get(key(p));
      return n && n.arms.some((d) => d.x === -w.x && d.y === -w.y) ? [0, false] : [HALF, true];
    };
    const [sa, fa] = ending(r.a, r.u, false), [sb, fb] = ending(r.b, P(-r.u.x, -r.u.y), !!r.seen);
    const alongX = r.u.x !== 0, wa = alongX ? r.a.x : r.a.y, sign = alongX ? r.u.x : r.u.y;
    const p0 = wa + sign * sa, p1 = wa + sign * (r.len - sb);
    const lo = Math.min(p0, p1), hi = Math.max(p0, p1);
    const fadeLo = (p0 < p1 ? fa : fb) ? lo : -NEVER, fadeHi = (p0 < p1 ? fb : fa) ? hi : NEVER;
    const road: [number, number, number, number] = [alongX ? 1 : 2, alongX ? r.a.y : r.a.x, fadeLo, fadeHi];
    wearOf.set(r, road);
    if (hi - lo < 1) continue;
    const z = alongX ? 0 : 0.004;
    out.push({ kind: 'wear', road, points: alongX ? rect(lo, r.a.y - LANES - 0.05, hi - lo, 2 * LANES + 0.1, z) : rect(r.a.x - LANES - 0.05, lo, 2 * LANES + 0.1, hi - lo, z) });
  }
  for (const n of nodes.values()) {
    const { at: k, arms } = n;
    // Each corner between two arms at right angles: filled out in a curve, its kerb along the curve.
    for (const d1 of arms) for (const d2 of arms) {
      if (d1.x * d2.x + d1.y * d2.y !== 0 || (d1.x === 0 && d2.x !== 0)) continue;
      const F = bend(k) ? BEND_FILLET : FILLET;
      const c = P(k.x + HALF * (d1.x + d2.x), k.y + HALF * (d1.y + d2.y));
      const f = P(c.x + F * (d1.x + d2.x), c.y + F * (d1.y + d2.y));
      // (A little over the asphalt on both sides, so that it never only meets it at an edge.)
      const points = [at(c, d1, -1, d2, -1), at(c, d1, F, d2, -1), ...arc(f, F, d1, d2, 12), at(c, d1, -1, d2, F)];
      const curb = arc(f, F - 0.35, d1, d2, 10).map(xy);
      out.push({ kind: 'asphalt', points, kerb: curb, cut: span([at(c, d1, 0, d2, 0), at(c, d1, F, d2, F)]) });
    }
    if (!bend(k)) continue;
    // A bend: the outside of it round, about its inside corner.
    const [d1, d2] = arms, c = P(k.x + HALF * (d1.x + d2.x), k.y + HALF * (d1.y + d2.y)), R = 2 * HALF;
    const points = [at(c, d1, 1, d2, 0), at(c, d1, 1, d2, -R), ...arc(c, R, d1, d2, 16), at(c, d1, -R, d2, 1), at(c, d1, 0, d2, 1), [c.x, c.y, 0] as Corner];
    out.push({ kind: 'asphalt', points, kerb: arc(c, R + 0.35, d1, d2, 12).map(xy), cut: [k.x - HALF, k.y - HALF, k.x + HALF, k.y + HALF] });
    out.push({ kind: 'wear', road: [3, c.x, c.y, 0], points: [[c.x, c.y, 0.002] as Corner, ...arc(c, R, d1, d2, 20).map(([x, y]): Corner => [x, y, 0.002])] });
    paint(curve(c, R - 1.05, R - 0.75, d1, d2, 16));
    paint(curve(c, HALF - 0.35, HALF + 0.35, d1, d2, 6, 0.42, 1.15));
  }

  // What is painted along each stretch: where its centre line's dashes are left out (a crossing), and where its
  // edge lines are open (where a road comes in from that side), as distances along it.
  for (const r of runs) {
    const right = P(-r.u.y, r.u.x);
    const skip: [number, number][] = [];
    const open: Record<number, [number, number][]> = { [-1]: [], [1]: [] };
    for (const n of nodes.values()) {
      const s = within(r, n.at);
      if (s < 0) continue;
      for (const d of n.arms) {
        const side = d.x * right.x + d.y * right.y;
        if (side) open[side].push([s - HALF - FILLET, s + HALF + FILLET]);
      }
      // (Lights here: a stop line each way before the junction, and no centre line across it.)
      if (SIGNALS.has(key(n.at))) {
        bar(r.a, r.u, s - HALF - 1.5, s - HALF - 0.9, 0.3, HALF - 0.4);
        bar(r.a, r.u, s + HALF + 0.9, s + HALF + 1.5, -(HALF - 0.4), -0.3);
        skip.push([s - HALF - 3, s + HALF + 3]);
      }
    }
    // Crossings and stop lines on this stretch.
    for (const z of ZEBRAS) {
      const s = within(r, z.at);
      if (!z.arm && s > 0) {
        for (let t = -HALF + 0.6; t < HALF - 0.5; t += 1.2) bar(r.a, r.u, s - 1.5, s + 1.5, t, t + 0.6);
        bar(r.a, r.u, s - 2.9, s - 2.3, 0.3, HALF - 0.4);
        bar(r.a, r.u, s + 2.3, s + 2.9, -HALF + 0.4, -0.3);
        skip.push([s - 4, s + 4]);
      }
    }
    for (const end of [r.a, r.b]) {
      const n = nodes.get(key(end));
      if (!n || n.arms.length < 3) continue;
      // (This stretch is a side road where it meets another: along it from the junction, the way `w`.)
      const w = end === r.a ? r.u : P(-r.u.x, -r.u.y);
      const straight = n.arms.some((d) => d.x === -w.x && d.y === -w.y);
      const lit = SIGNALS.has(key(end));
      if (straight && n.arms.length < 4 && !lit) continue;
      if (n.arms.length === 4 && w.x === 0 && !lit) continue;
      const zebra = ZEBRAS.some((z) => z.arm && z.at.x === end.x && z.at.y === end.y && z.arm.x === w.x && z.arm.y === w.y);
      const s0 = zebra ? HALF + FILLET + 0.5 : HALF + 0.9;
      if (zebra) for (let t = -HALF + 0.6; t < HALF - 0.5; t += 1.2) bar(end, w, s0, s0 + 3, t, t + 0.6);
      // (The stop line: across the lane that comes in, on its right as it comes.)
      const stop = zebra ? s0 + 4 : s0;
      const rt = P(-w.y, w.x);
      if (lit) bar(end, w, stop, stop + 0.6, -(HALF - 0.4), -0.3);
      // (No lights: give-way teeth across the lane that comes in, their points toward who comes.)
      else for (let t = -(HALF - 0.55); t < -0.9; t += 1.05) paint([at(end, w, stop, rt, t), at(end, w, stop, rt, t + 0.75), at(end, w, stop + 1.0, rt, t + 0.375)]);
      // An arrow in the lane that comes in, a little before the line: to the right where the road ends here,
      // straight on where it goes on.
      if (r.len > 60) {
        const A = stop + 11, mid = -2.75;
        const arrow = (ps: [number, number][]) => paint(ps.map(([f, l]) => at(end, w, A - f, rt, mid - l)));
        if (straight) arrow([[0, -0.26], [3.1, -0.26], [3.1, -0.85], [5, 0], [3.1, 0.85], [3.1, 0.26], [0, 0.26]]);
        else arrow([[0, -0.86], [3.3, -0.86], [3.3, 0.24], [3.86, 0.24], [3.02, 1.4], [2.18, 0.24], [2.74, 0.24], [2.74, -0.34], [0, -0.34]]);
      }
      const d = end === r.a ? 0 : r.len;
      skip.push([Math.abs(d - (stop + 1.5)), Math.abs(d - (zebra ? s0 - 1 : 0))].sort((p, q) => p - q) as [number, number]);
    }
    const free = (s: number, e: number, gaps: [number, number][]) => !gaps.some(([g0, g1]) => e > g0 && s < g1);
    const road = roadOf(r.a, r.seen ?? r.b);
    // The centre line: dashes; on the highway two unbroken lines, on the mountain road one (no overtaking).
    if (road >= 3) {
      let solid: [number, number][] = [[bend(r.a) ? HALF : 8, r.len - (bend(r.b) ? HALF : 8)]];
      for (const [g0, g1] of skip) solid = solid.flatMap(([p, q]): [number, number][] => (g1 <= p || g0 >= q ? [[p, q]] : [...(g0 > p ? [[p, g0] as [number, number]] : []), ...(g1 < q ? [[g1, q] as [number, number]] : [])]));
      for (const [p, q] of solid) {
        if (q - p < 1) continue;
        if (road === 3) { bar(r.a, r.u, p, q, -0.52, -0.2); bar(r.a, r.u, p, q, 0.2, 0.52); } else bar(r.a, r.u, p, q, -0.2, 0.2);
      }
    } else for (let s = 8; s < r.len - 8; s += 9) if (free(s, s + 4.5, skip)) bar(r.a, r.u, s, s + 4.5, -0.35, 0.35);
    // The edge lines, from HALF + 2 after a junction to HALF + 2 before the next (to the asphalt's end on the
    // outside of a bend, where the curved line takes over).
    for (const side of [-1, 1]) {
      const outside = (p: Pt, way: Pt) => { const n = nodes.get(key(p)); return bend(p) && !!n && n.arms.some((d) => (d.x * right.x + d.y * right.y) === -side && !(d.x === way.x && d.y === way.y)); };
      const s0 = deadEnd(r.a) ? 0 : outside(r.a, r.u) ? HALF : HALF + 2, s1 = r.len - (deadEnd(r.b) ? 0 : outside(r.b, P(-r.u.x, -r.u.y)) ? HALF : HALF + 2);
      let cuts: [number, number][] = [[s0, s1]];
      for (const [g0, g1] of open[side]) cuts = cuts.flatMap(([p, q]): [number, number][] => (g1 <= p || g0 >= q ? [[p, q]] : [...(g0 > p ? [[p, g0] as [number, number]] : []), ...(g1 < q ? [[g1, q] as [number, number]] : [])]));
      const off = side * (HALF - 0.9);
      for (const [p, q] of cuts) {
        if (q - p <= 1) continue;
        bar(r.a, r.u, p, q, off - 0.15, off + 0.15);
        // (The shoulder outside the line, to the kerb: the road's wear there, dust and the gutter.)
        const a0 = at(r.a, r.u, p, right, side * (LANES - 0.05)), a1 = at(r.a, r.u, q, right, side * HALF);
        const z = r.u.x !== 0 ? 0 : 0.004;
        out.push({ kind: 'wear', road: wearOf.get(r), points: rect(Math.min(a0[0], a1[0]), Math.min(a0[1], a1[1]), Math.abs(a1[0] - a0[0]), Math.abs(a1[1] - a0[1]), z) });
        // A storm drain in the gutter now and then, and on town's streets a manhole in the lane.
        for (let s = Math.ceil(p / 44) * 44 + (side > 0 ? 9 : 27); s < q - 2 && !r.seen; s += 44) {
          const g = at(r.a, r.u, s, right, side * (HALF - 0.42));
          out.push({ kind: 'iron', points: r.u.x !== 0 ? rect(g[0] - 0.7, g[1] - 0.3, 1.4, 0.6) : rect(g[0] - 0.3, g[1] - 0.7, 0.6, 1.4) });
          if (road === 1 && side > 0) { const m = at(r.a, r.u, s + 13, right, 2.7); out.push({ kind: 'iron', points: ring(m[0], m[1], 0.8, 14, 0) }); }
        }
      }
    }
  }
  return out;
}

// On phones (a lean build, scene.ts) only every other one of the small things along the streets is built: bins,
// seats, bollards and marker posts (shelters and signals all stay). Which: by where each stands, the same every time.
const THIN_ON_LEAN = new Set<Tag['kind']>(['bin', 'seat', 'bollard', 'delineator']);
export const thinnedOnLean = (tag: Tag): boolean => THIN_ON_LEAN.has(tag.kind) && (Math.floor(tag.x / 3) + Math.floor(tag.y / 3)) % 2 === 1;

// — what stands along the roads —
//
// The furniture of the roads, each a tagged thing that world3d/models/street.ts draws: pavements along the
// streets of town; traffic lights at the main junctions (SIGNALS: a pole at the kerb by each road that comes in,
// its arm out over that lane); guard rails along the highway and the mountain road, round the outside of its
// bends too; white marker posts along the roads through the country; road signs on posts; bus shelters and
// their bays in town; bollards by the crossings; seats and bins on the pavements. Nothing goes where anything
// already stands, on another road or on a yard. And what is painted on the yards: each bay's number, as pips.
function streetFurniture(paths: [Pt[], boolean][], junctions: Junction[], boxes: Box[], flats: Patch[]): { boxes: Box[]; flats: Patch[] } {
  const out: Box[] = [], paint: Patch[] = [];
  // (What is taken, by squares of the ground: every box standing on the ground, the roads, and the yards. Its
  // `tier`: 1 a pole or a trunk, which a pavement is laid round; 2 the curved corner of a junction, in which a
  // traffic light's pole stands, behind its kerb.)
  const cells = new Map<number, [number, number, number, number, number][]>();
  const keep = (x0: number, y0: number, x1: number, y1: number, thin = 0) => {
    for (let i = Math.floor(x0 / 16); i <= Math.floor(x1 / 16); i++) for (let j = Math.floor(y0 / 16); j <= Math.floor(y1 / 16); j++) {
      const k = i * 8192 + j, l = cells.get(k);
      if (l) l.push([x0, y0, x1, y1, thin]); else cells.set(k, [[x0, y0, x1, y1, thin]]);
    }
  };
  for (const b of boxes) if (b.z <= 0.5) keep(b.x, b.y, b.x + b.w, b.y + b.d, b.w < 1.5 && b.d < 1.5 ? 1 : 0);
  for (const f of flats) {
    if (f.kind !== 'asphalt' && f.kind !== 'plaza' && f.kind !== 'sand' && f.kind !== 'soil' && f.kind !== 'water') continue;
    const xs = f.points.map((q) => q[0]), ys = f.points.map((q) => q[1]);
    // (A road keeps its kerb clear as well.)
    const m = f.kind === 'asphalt' ? 0.75 : 0.3;
    keep(Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m, f.kind === 'asphalt' && f.kerb && f.points.length < 20 ? 2 : 0);
  }
  // (`but`: the tiers that do not count, as bits.)
  const free = (x0: number, y0: number, x1: number, y1: number, but = 0) => {
    for (let i = Math.floor(x0 / 16); i <= Math.floor(x1 / 16); i++) for (let j = Math.floor(y0 / 16); j <= Math.floor(y1 / 16); j++) {
      for (const [a0, b0, a1, b1, tier] of cells.get(i * 8192 + j) ?? []) if (!((but >> tier) & 1) && x1 > a0 && x0 < a1 && y1 > b0 && y0 < b1) return false;
    }
    return true;
  };
  const freeAt = (x: number, y: number, r: number) => free(x - r, y - r, x + r, y + r);
  const put = (tag: Tag, bs: Box[]) => { out.push(...tagged(tag, bs)); for (const b of bs) if (b.z <= 0.5) keep(b.x, b.y, b.x + b.w, b.y + b.d, 1); };
  const headingOf = (d: Pt): Heading => (d.x > 0 ? 'x' : d.x < 0 ? '-x' : d.y > 0 ? 'y' : '-y');
  const isJunction = (p: Pt) => junctions.some((j) => j.at.x === p.x && j.at.y === p.y);
  const pole = (x: number, y: number, h: number, r = 0.3): Box => B(x - r, y - r, 0, 2 * r, 2 * r, h, 'roof');

  // Traffic lights: for each road that comes in to a junction with lights, a pole on the kerb to the right of
  // its lane (in the corner the kerb makes there, if another road leaves that way), its arm out over the lane.
  // (`s`: the roads along x take their turn, then the roads along y: world3d/scene.ts.)
  for (const j of junctions) {
    if (!SIGNALS.has(`${j.at.x},${j.at.y}`)) continue;
    for (const d of j.arms) {
      const rt = P(d.y, -d.x);
      const corner = j.arms.some((a) => a.x === rt.x && a.y === rt.y);
      const zebra = ZEBRAS.some((z) => z.arm && z.at.x === j.at.x && z.at.y === j.at.y && z.arm.x === d.x && z.arm.y === d.y);
      const s = zebra ? HALF + FILLET + 5.4 : HALF + 3.4, lat = zebra || !corner ? HALF + 1.7 : HALF + 3.4;
      const x = j.at.x + d.x * s + rt.x * lat, y = j.at.y + d.y * s + rt.y * lat;
      if (!free(x - 0.6, y - 0.6, x + 0.6, y + 0.6, lat > HALF + 2 ? 4 : 0)) continue;
      put({ kind: 'signal', x, y, heading: headingOf(P(-rt.x, -rt.y)), w: lat - 2.9, s: d.x !== 0 ? 1 : 2 }, [pole(x, y, 9, 0.4)]);
    }
  }

  // The pavement round each corner of a junction of town's streets, behind its curved kerb (`s` 1: about the
  // curve's centre (x, y), `w` its radius, between the ways `heading` and, `d` to that way's left, the other).
  for (const j of junctions) for (const d1 of j.arms) for (const d2 of j.arms) {
    if (d1.x * d2.x + d1.y * d2.y !== 0 || -d1.y * d2.x + d1.x * d2.y <= 0) continue;
    const town = (d: Pt) => roadOf(j.at, P(j.at.x + d.x * 20, j.at.y + d.y * 20)) === 1;
    if (!town(d1) || !town(d2)) continue;
    const c = P(j.at.x + HALF * (d1.x + d2.x), j.at.y + HALF * (d1.y + d2.y));
    const x0 = Math.min(c.x + d1.x * 0.8 + d2.x * 0.8, c.x + (d1.x + d2.x) * FILLET), x1 = Math.max(c.x + d1.x * 0.8 + d2.x * 0.8, c.x + (d1.x + d2.x) * FILLET);
    const y0 = Math.min(c.y + d1.y * 0.8 + d2.y * 0.8, c.y + (d1.y + d2.y) * FILLET), y1 = Math.max(c.y + d1.y * 0.8 + d2.y * 0.8, c.y + (d1.y + d2.y) * FILLET);
    if (!free(x0 + 2.4, y0 + 2.4, x1 - 0.01, y1 - 0.01, 6)) continue;
    out.push(...tagged({ kind: 'pavement', x: c.x + (d1.x + d2.x) * FILLET, y: c.y + (d1.y + d2.y) * FILLET, s: 1, w: FILLET - 0.7, heading: headingOf(d1), d: 1 }, [B(x0 + 3.2, y0 + 3.2, 0, 0.8, 0.8, 0.3, 'ground')]));
  }

  const walks: { a: Pt; u: Pt; rt: Pt; from: number; to: number; side: number }[] = [];
  for (const [points, loop] of paths) {
    const all = loop ? [...points, points[0]] : points;
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1], b = all[i], road = roadOf(a, b);
      const u = P(Math.sign(b.x - a.x), Math.sign(b.y - a.y)), rt = P(-u.y, u.x), len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      const at = (s: number, lat: number) => P(a.x + u.x * s + rt.x * lat, a.y + u.y * s + rt.y * lat);
      // (Ends: a junction keeps its corners clear; a bend's own furniture goes round it.)
      const bendAt = (p: Pt, idx: number) => !isJunction(p) && (loop || (idx > 0 && idx < all.length - 1));
      const near = (p: Pt, idx: number, by = 3) => (isJunction(p) ? HALF + FILLET + by : bendAt(p, idx) ? HALF : 0);
      const s0 = near(a, i - 1), s1 = len - near(b, i);
      // (Junctions along the stretch, where other roads come in.)
      const cross = junctions.map((j) => ({ s: (j.at.x - a.x) * u.x + (j.at.y - a.y) * u.y, off: (j.at.x - a.x) * rt.x + (j.at.y - a.y) * rt.y }))
        .filter((c) => Math.abs(c.off) < 1e-6 && c.s > 1 && c.s < len - 1).map((c) => c.s);
      const clear = (s: number, by = 3) => s >= s0 && s <= s1 && !cross.some((c) => Math.abs(c - s) < HALF + FILLET + by);
      // (Whether the inside of a bend at an end is on this side: there a rail stops short of the corner's curve.)
      const inside = (p: Pt, idx: number, side: number) => {
        if (!bendAt(p, idx)) return false;
        const other = all[p === b ? (idx + 1 < all.length ? idx + 1 : 1) : idx - 1 >= 0 ? idx - 1 : all.length - 2];
        const dn = P(Math.sign(other.x - p.x), Math.sign(other.y - p.y));
        return (dn.x * rt.x + dn.y * rt.y) * side > 0;
      };
      // (Each unbroken run along a side where `ok` holds, a unit at a time.)
      const runs = (lo: number, hi: number, least: number, ok: (s: number) => boolean, each: (from: number, to: number) => void) => {
        let from = -1;
        const flush = (to: number) => { if (from >= 0 && to - from >= least) each(from, to); from = -1; };
        for (let s = Math.ceil(lo); s <= hi; s += 1) { if (ok(s)) { if (from < 0) from = s; } else flush(s - 1); }
        flush(Math.floor(hi));
      };

      if (road === 1) {
        // A street of town: a pavement along each side, from the kerb, wherever nothing is built on it.
        for (const side of [-1, 1]) {
          const l0 = side * (HALF + 0.7), l1 = side * (HALF + 4), lc = side * (HALF + 0.8);
          const lo = near(a, i - 1, 0) + (inside(a, i - 1, side) ? BEND_FILLET : 0), hi = len - near(b, i, 0) - (inside(b, i, side) ? BEND_FILLET : 0);
          runs(lo, hi, 4, (s) => {
            if (cross.some((c) => Math.abs(c - s) < HALF + FILLET + 0.5)) return false;
            const p = at(s - 0.5, lc), q = at(s + 0.5, l1);
            // (A junction's curved corner does not count: the stretch's own ends keep clear of it, and the
            // pavement meets the corner's piece edge to edge.)
            return free(Math.min(p.x, q.x) + 0.01, Math.min(p.y, q.y) + 0.01, Math.max(p.x, q.x) - 0.01, Math.max(p.y, q.y) - 0.01, 6);
          }, (from, to) => {
            walks.push({ a, u, rt, from, to, side });
            const s0 = Math.max(lo, from - 0.5), s1 = Math.min(hi, to + 0.5);
            for (let s = s0; s < s1; s += 40) {
              const e = Math.min(s1, s + 40), p = at(s, l0), q = at(e, l1);
              const x0 = Math.min(p.x, q.x), y0 = Math.min(p.y, q.y);
              out.push(...tagged({ kind: 'pavement', x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, [B(x0, y0, 0, Math.abs(q.x - p.x), Math.abs(q.y - p.y), 0.3, 'ground')]));
            }
          });
        }
      }
      if (road >= 3) {
        // Guard rails, both sides, unbroken wherever there is room.
        for (const side of [-1, 1]) {
          const lat = side * (HALF + 1.3);
          const lo = s0 + (inside(a, i - 1, side) ? 13 : 0), hi = s1 - (inside(b, i, side) ? 13 : 0);
          runs(lo, hi, 6, (s) => { const p = at(s, lat); return clear(s) && freeAt(p.x, p.y, 0.25); }, (from, to) => {
            const p = at(from, lat), q = at(to, lat);
            const x0 = Math.min(p.x, q.x), y0 = Math.min(p.y, q.y);
            put({ kind: 'guardrail', x: p.x, y: p.y, heading: headingOf(u), w: to - from, d: side }, [B(x0 - 0.12, y0 - 0.12, 0, Math.abs(q.x - p.x) + 0.24, Math.abs(q.y - p.y) + 0.24, 0.75, 'roof')]);
          });
        }
      } else if (road === 2) {
        // White marker posts by a road through the country, both sides, every twenty-five units.
        for (const side of [-1, 1]) for (let s = Math.ceil(s0 / 25) * 25 + 12; s < s1; s += 25) {
          if (!clear(s)) continue;
          const p = at(s, side * (HALF + 1.4));
          if (!freeAt(p.x, p.y, 0.4)) continue;
          put({ kind: 'delineator', x: p.x, y: p.y, heading: headingOf(P(-rt.x * side, -rt.y * side)) }, [B(p.x - 0.15, p.y - 0.15, 0, 0.3, 0.3, 1.2, 'white')]);
        }
      }
      if (len > 60) {
        // A road sign for the traffic each way, on a post on its right, a little after a junction or a bend.
        for (const dir of [1, -1]) for (let s = 30; s < len - 20; s += 150) {
          const ss = dir > 0 ? s0 + s : s1 - s;
          if (!clear(ss) || ss < s0 + 10 || ss > s1 - 10) continue;
          const p = at(ss, dir * (HALF + (road === 1 ? 1.5 : 2.3)));
          if (!freeAt(p.x, p.y, 0.7)) continue;
          const shape = Math.abs(Math.round(p.x * 0.37 + p.y * 0.61)) % 4;
          put({ kind: 'roadsign', x: p.x, y: p.y, heading: headingOf(P(-u.x * dir, -u.y * dir)), s: shape }, [pole(p.x, p.y, 4.6, 0.12)]);
        }
      }
    }
  }

  // Round the outside of each bend of the highway and the mountain road, the guard rail follows the curve.
  for (const [points, loop] of paths) {
    const n = points.length;
    for (let i = 0; i < n; i++) {
      if (!loop && (i === 0 || i === n - 1)) continue;
      const k = points[i], prev = points[(i - 1 + n) % n], next = points[(i + 1) % n];
      if (isJunction(k) || roadOf(prev, k) < 3 || roadOf(k, next) < 3) continue;
      const d1 = P(Math.sign(prev.x - k.x), Math.sign(prev.y - k.y)), d2 = P(Math.sign(next.x - k.x), Math.sign(next.y - k.y));
      const c = P(k.x + HALF * (d1.x + d2.x), k.y + HALF * (d1.y + d2.y)), r = 2 * HALF + 1.3;
      // (Round from the way -d2 to the way -d1, about the bend's inside corner.)
      const a0 = Math.atan2(-d2.y, -d2.x), a1 = Math.atan2(-d1.y, -d1.x);
      let da = a1 - a0;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      const posts: Box[] = [];
      for (let t = 0; t <= 6; t++) {
        const ang = a0 + (da * t) / 6, x = c.x + Math.cos(ang) * r, y = c.y + Math.sin(ang) * r;
        posts.push(B(x - 0.12, y - 0.12, 0, 0.24, 0.24, 0.75, 'roof'));
      }
      if (posts.every((q) => free(q.x, q.y, q.x + q.w, q.y + q.d))) put({ kind: 'guardrail', x: c.x, y: c.y, s: 1, w: r, h: a0, d: da }, posts);
    }
  }

  // Bollards each side of the crossings, at the kerb.
  for (const z of ZEBRAS) {
    const w = z.arm ?? P(1, 0), mid = z.arm ? HALF + FILLET + 2 : 0;
    const across = P(-w.y, w.x);
    // (And the kerb is dropped between them, for who crosses: world3d/scene.ts lowers it over this.)
    for (const side of [-1, 1]) {
      const p = P(z.at.x + w.x * (mid - 1.9) + across.x * side * (HALF - 0.05), z.at.y + w.y * (mid - 1.9) + across.y * side * (HALF - 0.05));
      const q = P(z.at.x + w.x * (mid + 1.9) + across.x * side * (HALF + 0.75), z.at.y + w.y * (mid + 1.9) + across.y * side * (HALF + 0.75));
      paint.push({ kind: 'pave', drop: true, points: rect(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.abs(q.x - p.x), Math.abs(q.y - p.y)) });
    }
    for (const side of [-1, 1]) for (const ds of [-2.4, 2.4]) {
      const x = z.at.x + w.x * (mid + ds) + across.x * side * (HALF + 1.3), y = z.at.y + w.y * (mid + ds) + across.y * side * (HALF + 1.3);
      if (freeAt(x, y, 0.3)) put({ kind: 'bollard', x, y }, [B(x - 0.25, y - 0.25, 0, 0.5, 0.5, 1.2, 'dark')]);
    }
  }

  // Bus stops in town: a shelter on the pavement, and the bay painted on the road before it (in the sand colour:
  // its ends, and its long sides in dashes).
  for (const [ax, ay, ux, uy] of [[350, 330, -1, 0], [610, 330, -1, 0], [400, 285, 0, 1], [440, 244, 1, 0], [690, 330, 1, 0]] as const) {
    const u = P(ux, uy), rt = P(-u.y, u.x);
    const at = (s: number, lat: number) => P(ax + u.x * s + rt.x * lat, ay + u.y * s + rt.y * lat);
    const c = at(0, HALF + 2.6);
    const alongX = u.x !== 0, w = alongX ? 6.8 : 2.4, d = alongX ? 2.4 : 6.8;
    if (!free(c.x - w / 2 - 0.3, c.y - d / 2 - 0.3, c.x + w / 2 + 0.3, c.y + d / 2 + 0.3)) continue;
    put({ kind: 'shelter', x: c.x, y: c.y, heading: headingOf(P(-rt.x, -rt.y)) }, [B(c.x - w / 2, c.y - d / 2, 0, w, d, 3, 'glass')]);
    const bar = (s0: number, s1: number, l0: number, l1: number) => {
      const p = at(s0, l0), q = at(s1, l1);
      paint.push({ kind: 'paint2', points: rect(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.abs(q.x - p.x), Math.abs(q.y - p.y)) });
    };
    bar(-9, -8.65, 1.3, 4.7); bar(8.65, 9, 1.3, 4.7);
    for (let s = -8.65; s < 8.6; s += 2.2) { bar(s, Math.min(8.65, s + 1.2), 1.3, 1.6); bar(s, Math.min(8.65, s + 1.2), 4.4, 4.7); }
  }

  // On the pavements: a seat with a bin beside it now and then, their backs to the wall.
  walks.forEach((wk, n) => {
    for (let s = wk.from + 9 + (n % 3) * 5; s < wk.to - 6; s += 46) {
      const lat = wk.side * (HALF + 3.2);
      const p = P(wk.a.x + wk.u.x * s + wk.rt.x * lat, wk.a.y + wk.u.y * s + wk.rt.y * lat);
      const q = P(p.x + wk.u.x * 2.6, p.y + wk.u.y * 2.6);
      const alongX = wk.u.x !== 0;
      if (!free(p.x - (alongX ? 1.5 : 0.6), p.y - (alongX ? 0.6 : 1.5), p.x + (alongX ? 1.5 : 0.6), p.y + (alongX ? 0.6 : 1.5)) || !freeAt(q.x, q.y, 0.5)) continue;
      put({ kind: 'seat', x: p.x, y: p.y, heading: headingOf(P(-wk.rt.x * wk.side, -wk.rt.y * wk.side)) }, [B(p.x - (alongX ? 1.3 : 0.45), p.y - (alongX ? 0.45 : 1.3), 0, alongX ? 2.6 : 0.9, alongX ? 0.9 : 2.6, 1.2, 'pallet')]);
      put({ kind: 'bin', x: q.x, y: q.y }, [B(q.x - 0.45, q.y - 0.45, 0, 0.9, 0.9, 1.2, 'dark')]);
    }
  });

  // On the yards: each bay's number at its mouth, as pips (one for the first, two for the second...), in the
  // sand colour; and a hatched box where nothing may stand, by the fleet's bays.
  const pips = (x: number, y: number, n: number) => {
    for (let k = 0; k < n; k++) paint.push({ kind: 'paint2', points: rect(x - (n * 1.1 - 0.4) / 2 + k * 1.1, y, 0.7, 0.7) });
  };
  [330, 346, 362, 378].forEach((x, k) => pips(x, 707.2, k + 1));
  [645, 655, 665, 675].forEach((x, k) => pips(x, 720.2, k + 1));
  [559.5, 572.5, 585.5, 598.5, 611.5, 624.5].forEach((x, k) => pips(x, 317.2, k + 1));
  const hatch = (x: number, y: number, w: number, d: number) => {
    paint.push({ kind: 'paint2', points: rect(x, y, w, 0.3) }, { kind: 'paint2', points: rect(x, y + d - 0.3, w, 0.3) }, { kind: 'paint2', points: rect(x, y, 0.3, d) }, { kind: 'paint2', points: rect(x + w - 0.3, y, 0.3, d) });
    // (Stripes on the slant, each from the box's bottom or right edge to its left or top.)
    const on = (t: number): Corner[] => [[x + Math.min(t, w), y + t - Math.min(t, w), 0], [x + t - Math.min(t, d), y + Math.min(t, d), 0]];
    for (let t = 1.2; t < w + d - 1; t += 1.6) {
      const p = on(t), q = on(t + 0.45);
      paint.push({ kind: 'paint2', points: [p[0], q[0], q[1], p[1]] });
    }
  };
  hatch(388.5, 672.5, 9, 12);
  hatch(683, 704, 8, 12);

  // On the port's apron: the cranes' two rails along the quay, in iron; between them the lane the trucks take
  // under the cranes, its edges unbroken (open where the road east comes in), its middle in dashes, a box at
  // each crane where a truck stands to be loaded; a line round each row of stacks, and the row's number in pips.
  const line = (x: number, y: number, w: number, d: number, kind: Flat = 'paint2') => paint.push({ kind, points: rect(x, y, w, d) });
  for (const x of [1066.7, 1084.7]) for (const [y0, y1] of [[238, 323.5], [336.5, 422]]) line(x, y0, 0.6, y1 - y0, 'iron');
  for (const [y0, y1] of [[240, 322], [338, 420]]) {
    line(1070, y0, 0.35, y1 - y0);
    line(1081.65, y0, 0.35, y1 - y0);
    for (let y = y0 + 3; y < y1 - 3; y += 7) line(1075.8, y, 0.4, 3.5, 'lane');
  }
  for (const y of [244, 288, 384]) {
    line(1071.4, y + 0.4, 9.2, 0.35, 'lane'); line(1071.4, y + 9.25, 9.2, 0.35, 'lane');
    line(1071.4, y + 0.4, 0.35, 9.2, 'lane'); line(1080.25, y + 0.4, 0.35, 9.2, 'lane');
  }
  [246, 254, 262, 270, 278, 364, 372, 380, 388, 396, 404].forEach((y, k) => {
    const x1 = y > 330 ? 1041.5 : 1055;
    line(1012.8, y - 1.5, x1 - 1012.8, 0.3); line(1012.8, y + 6.2, x1 - 1012.8, 0.3);
    line(1012.8, y - 1.5, 0.3, 8); line(x1 - 0.3, y - 1.5, 0.3, 8);
    for (let n = 0; n <= k % 5; n++) line(1010.6, y + 0.3 + n * 1.1, 0.7, 0.7);
  });
  return { boxes: out, flats: paint };
}

// (`whole`: for the bench only, all that is laid out, nothing cut away: to compare with what is kept.)
export function buildWorld(whole = false): World {
  const steps = worldSteps(whole);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
// (The same a step at a time: a generator, yielding between the parts of the world, so that whoever builds it
// can give the page a moment between them. JourneyWorld.tsx does.)
export function* worldSteps(whole = false): Generator<void, World, void> {
  const boxes: Box[] = [];
  const add = (...bs: Box[]) => boxes.push(...bs);
  const flats: Patch[] = [];
  const turbines: Pt[] = [];
  // (The water inland: the ground has a hole under each.)
  const inland: Corner[][] = [];
  // (And holes in the ground where something is dug into it: the quarry.)
  const pits: Corner[][] = [];

  yield;
  // Your office, by the corner of the loop.
  add(...building(205, 566, 40, 28, 18, 6));
  add(...tagged({ kind: 'roofsign', x: 212, y: 576 }, [B(212, 576, 18, 22, 3, 5, 'wine'), B(212, 579, 18, 22, 0.4, 1, 'sun')]), ...tagged({ kind: 'porch', x: 220, y: 594.4 }, [B(220, 594.4, 0, 10, 3, 5.5, 'sun')]));
  add(...building(252, 578, 22, 18, 9, 9));
  // (Cars parked along the plaza.)
  ([[210, 'wine'], [220, 'sun'], [230, 'white'], [250, 'white']] as [number, Mat][]).forEach(([x, c]) => add(...tagged({ kind: 'car', x: x + 3, y: 607.7, heading: 'x' }, [B(x, 606, 0, 6, 3.4, 2.6, c)])));
  flats.push({ kind: 'plaza', points: rect(200, 600, 80, 16) });
  // (And its drive down to the road west: paving that meets the road's edge, where the kerb opens for it.)
  flats.push({ kind: 'plaza', points: rect(232, 616, 12, 18) });
  add(...tree(192, 560), ...tree(196, 600, 0.8), ...tree(284, 566), ...tree(286, 600, 0.9));

  yield;
  // The yard: the fleet, the fuel island and the shop. Home.
  flats.push({ kind: 'plaza', points: rect(310, 652, 200, 80) });
  add(B(310, 653, 0, 120, 0.8, 2, 'white'), B(450, 653, 0, 60, 0.8, 2, 'white'));
  [330, 346, 362, 378].forEach((x) => add(...placed(RIG, x, 690, '-y', 'rig')));
  // (Painted bays for the fleet, and light under the fuel island's canopy and at the shop's door.)
  [322, 338, 354, 370, 386].forEach((x) => flats.push({ kind: 'paint2', points: rect(x - 0.3, 672, 0.6, 34, 0.04) }));
  flats.push({ kind: 'paint2', points: rect(321.7, 705.4, 64.6, 0.6) }, ...[322, 338, 354, 370].map((x): Patch => ({ kind: 'paint2', points: rect(x + 5, 671.4, 6, 0.6) })));
  flats.push({ kind: 'glow', points: rect(403, 663, 30, 24, 0.05) }, { kind: 'glow', points: rect(409, 668, 18, 14, 0.05) }, { kind: 'glow', points: rect(460, 698.6, 20, 9, 0.05) });
  add(B(469, 698.4, 8.6, 2, 0.5, 0.5, 'lamp'));
  [[404, 664], [432, 664], [404, 686], [432, 686]].forEach(([x, y]) => add(B(x, y, 0, 1.2, 1.2, 9, 'white')));
  [[410, 670], [426, 670], [410, 680], [426, 680]].forEach(([x, y]) => add(...tagged({ kind: 'pump', x, y }, [B(x, y, 0, 2, 3, 4, 'white')])));
  add(...tagged({ kind: 'canopy', x: 401, y: 661, w: 34, d: 28, z: 9 }, [B(401, 661, 9, 34, 28, 2, 'wine', 'sun')]));
  add(...building(452, 664, 46, 34, 12, 20), ...tagged({ kind: 'dock', x: 462, y: 698 }, [B(462, 698, 0, 16, 0.4, 8, 'dark')]));
  add(...tree(322, 720, 0.8), ...tree(490, 724), ...tree(516, 668, 0.9));

  yield;
  // The container depot across the road from the yard: a paved yard with rows of stacked containers, a gantry
  // crane on rails spanning them and the lane the yard tractors drive under it, and a gate with a barrier. What
  // moves there (the crane's trolley and spreader, the two tractors with their trailers, the containers they
  // carry, the barrier's arm) is the world's life: world3d/life.ts. (Nothing here is left to chance: the numbers
  // drawn for the rest of the world stay as they were.)
  flats.push({ kind: 'plaza', points: rect(DEPOT.x0, DEPOT.y0, DEPOT.x1 - DEPOT.x0, DEPOT.y1 - DEPOT.y0, 0.02) });
  // (The two lanes' edges, the stop line at the gate and the bay under the crane, painted; light under the crane
  // and at the gate by night.)
  const depotLane = DEPOT.x1 - DEPOT.x0 - 36;
  flats.push(
    { kind: 'lane', points: rect(DEPOT.x0 + 18, DEPOT.lane - 3.1, depotLane, 0.3) },
    { kind: 'lane', points: rect(DEPOT.x0 + 18, DEPOT.lane + 2.8, depotLane, 0.3) },
    { kind: 'lane', points: rect(DEPOT.x0 + 18, DEPOT.back + 2.8, depotLane, 0.3) },
    { kind: 'lane', points: rect(DEPOT.gate - 1.6, DEPOT.lane - 2.8, 0.5, 5.6) },
    { kind: 'lane', points: rect(DEPOT.xc + 6.5, DEPOT.lane - 2.8, 0.4, 5.6) }, { kind: 'lane', points: rect(DEPOT.xc - 6.9, DEPOT.lane - 2.8, 0.4, 5.6) },
    { kind: 'glow', points: rect(DEPOT.xc - 9, DEPOT.lane - 5, 18, 10, 0.05) }, { kind: 'glow', points: disc(DEPOT.gate, DEPOT.lane + 2, 6) },
  );
  DEPOT.cols.forEach((x, c) => DEPOT.rows.forEach((y, r) => {
    for (let i = 0; i < DEPOT_HIGH[c][r]; i++) {
      const mat = DEPOT_CRATES[(c * 5 + r * 3 + i * 7) % DEPOT_CRATES.length];
      add(...tagged({ kind: 'container', x, y, z: i * 4, w: 12, d: DEPOT.wide, h: 4 }, [B(x, y, i * 4, 12, DEPOT.wide, 4, mat)]));
    }
  }));
  // (The crane: its four legs, for the shade at their feet, and the gate's cabin by the barrier; the whole of it
  // is drawn from its tag, whose heading 'y' says it is this one: world3d/models/port.ts.)
  add(...tagged({ kind: 'crane', x: DEPOT.xc, y: (DEPOT.rail[0] + DEPOT.rail[1]) / 2, heading: 'y' }, [
    ...DEPOT.rail.flatMap((y) => [-1, 1].map((k) => B(DEPOT.xc + k * 7.4 - 0.8, y - 0.8, 0, 1.6, 1.6, DEPOT.girder, 'wine'))),
    B(DEPOT.gate - 4.4, DEPOT.lane + 4.2, 0, 3.4, 2.6, 4.4, 'white', 'roof'),
  ]));

  yield;
  // The cold store in Fresno, a reefer at its door, and the farm around it.
  add(...building(640, 652, 44, 50, 14, 20));
  [642, 652, 662, 672].forEach((x) => {
    add(...tagged({ kind: 'dock', x, y: 702 }, [B(x, 702, 0, 6, 0.4, 7, 'dark')]), B(x + 2.4, 702.4, 7.6, 1.2, 0.5, 0.5, 'lamp'));
    flats.push({ kind: 'glow', points: rect(x - 1, 702.6, 8, 8, 0.05) });
  });
  add(...tagged({ kind: 'plant', x: 646, y: 662 }, [B(646, 662, 14, 8, 6, 3, 'roof'), B(664, 662, 14, 8, 6, 3, 'roof')]));
  // (Its loading apron, paved, a bay painted at each door.)
  flats.push({ kind: 'plaza', points: rect(630, 702.4, 64, 31.6) }, ...[640, 650, 660, 670, 680].map((x): Patch => ({ kind: 'paint2', points: rect(x - 0.3, 703, 0.6, 16) })));
  add(...placed(RIG, 655, 715, 'y', 'rig'));
  add(...tagged({ kind: 'barn', x: 540, y: 700, w: 18, d: 14, h: 8 }, [B(540, 700, 0, 18, 14, 8, 'wine', 'roof')]), ...tagged({ kind: 'silo', x: 562, y: 702 }, [B(562, 702, 0, 6, 6, 16, 'white', 'roof')]));
  for (let x = 430; x <= 596; x += 12) for (let y = 766; y <= 852; y += 12) add(...orchardTree(x, y));
  flats.push(...field(10, 700, 280, 160, ['wheat', 'soil'], 'x', 10));
  flats.push(...field(640, 760, 350, 100, ['wheat', 'pasture', 'wheat', 'soil'], 'y', 12));
  flats.push(...field(10, 900, 600, 90, ['pasture', 'wheat'], 'y', 14));
  flats.push(...field(630, 900, 360, 90, ['soil', 'wheat'], 'x', 9));

  yield;
  // The mountains: two massifs with snow on top, the switchbacks between, and a lower one by Reno.
  // Each is one rolling surface over its ground, rising through its tiers (terrain.ts says how high it is
  // anywhere); its lowest tier is its ground, a low slab that keeps lamps, trees and the clear ground off it (the
  // ground bake leaves it unshaded: the hill rises on its own line inside it). Trees stand on its slopes in groves where the ground is not too steep, fewer
  // and smaller the higher up, pines mostly, a few broad-leaved trees low down, bushes about the groves' edges;
  // each stands where the ground is, sunk into it a little.
  // (A step at a time: a row of its ground each.)
  const massif = function* (tiers: [number, number, number, number][], seed: number) {
    const land = terrainOf(tiers.map(([x, y, w, d]) => ({ x, y, w, d })));
    const slabs = tiers.map(([x, y, w, d], i) => B(x, y, i ? 12 * i : 0, w, d, i ? 12 : 0.6, i === tiers.length - 1 ? 'white' : 'hill'));
    add(...tagged({ kind: 'massif', x: tiers[0][0], y: tiers[0][1] }, standing(slabs[0], slabs.slice(1), [])));
    const rand = seeded(seed);
    const [x0, y0, w0, d0] = tiers[0];
    // (Room kept for the boulders the mountain's drawer lays about it.)
    const stood: [number, number, number][] = bouldersOf(land).map((b) => [b.x, b.y, b.r]);
    const room = (x: number, y: number, r: number) => stood.every(([sx, sy, sr]) => (sx - x) ** 2 + (sy - y) ** 2 > (r + sr) ** 2);
    const STEP = 5;
    for (let gy = y0; gy < y0 + d0; gy += STEP) {
      if (gy > y0) yield;
      for (let gx = x0; gx < x0 + w0; gx += STEP) {
        const x = gx + rand() * STEP, y = gy + rand() * STEP, r1 = rand(), r2 = rand(), r3 = rand();
        if (inFrom(land, x, y) < 6) continue;
        const { steep } = slopeAt(land, x, y), up = heightAt(land, x, y) / land.top;
        if (up > 0.66 || steep > 0.85) continue;
        // (The lowest of the ground round its foot, a little below it: the drawn ground is a mesh of facets,
        // never more than a few tenths from the ground's own height.)
        let z = heightAt(land, x, y);
        for (let a = 0; a < 6; a++) z = Math.min(z, heightAt(land, x + Math.cos(a * 1.047) * 1.3, y + Math.sin(a * 1.047) * 1.3));
        z = Math.max(0, z) - 0.3;
        // (Groves where the grove noise is high; a lone tree now and then between them.)
        const grove = groveAt(x, y);
        const thick = Math.min(1, Math.max(0, (grove - 0.45) / 0.22)) * (1 - up / 0.7) * (1 - steep * 0.6);
        if (r1 > thick + 0.05) {
          // Bushes about a grove's edge.
          const s = 1 + r2 * 0.5;
          if (grove > 0.36 && grove < 0.5 && r3 < 0.3 && steep < 0.6 && room(x, y, 1.3 * s)) {
            stood.push([x, y, 1.3 * s]);
            add(...bush(x, y, s, z));
          }
          continue;
        }
        const s = (0.72 + r2 * 0.45) * (1 - up * 0.4);
        if (!room(x, y, 2.3 * s)) continue;
        stood.push([x, y, 2.3 * s]);
        add(...(up < 0.22 && r3 < 0.3 ? tree(x, y, s, z) : pine(x, y, s, z)));
      }
    }
  };
  yield* massif([[598, 430, 92, 180], [606, 444, 68, 140], [616, 462, 44, 100], [626, 480, 24, 60], [631, 494, 13, 30]], 5101);
  yield* massif([[806, 430, 120, 300], [816, 452, 92, 246], [830, 484, 62, 180], [842, 516, 38, 110], [852, 544, 18, 54]], 5102);
  yield* massif([[704, 360, 76, 80], [714, 372, 52, 54], [726, 384, 26, 28]], 5103);
  turbines.push(P(952, 452), P(968, 520), P(950, 590), P(972, 660));
  turbines.forEach((t) => add(...tagged({ kind: 'turbine', x: t.x, y: t.y }, [B(t.x - 1, t.y - 1, 0, 2, 2, 26, 'white'), B(t.x - 1.6, t.y - 2, 26, 3.2, 4, 2.4, 'white')])));

  yield;
  // Reno: the distribution centre, two rigs at its docks, the solar farm.
  add(...building(550, 236, 90, 64, 15, 30));
  for (let x = 556; x < 636; x += 13) {
    add(...tagged({ kind: 'dock', x, y: 300 }, [B(x, 300, 0, 7, 0.4, 7.5, 'dark')]), B(x + 3, 304.4, 9.58, 1, 0.3, 0.45, 'lamp'));
    flats.push({ kind: 'glow', points: rect(x - 1, 300.6, 9, 9, 0.05) });
  }
  flats.push({ kind: 'plaza', points: rect(548, 300.4, 92, 23.6) }, ...[553, 566, 579, 592, 605, 618, 631].map((x): Patch => ({ kind: 'paint2', points: rect(x - 0.3, 301, 0.6, 15) })));
  add(...placed(RIG, 572, 313, 'y', 'rig'), ...placed(RIG, 598, 313, 'y', 'rig'));
  add(...tagged({ kind: 'crates', x: 604, y: 302 }, [B(604, 302, 0, 4, 4, 2.4, 'pallet'), B(604, 302, 2.4, 4, 4, 2.4, 'pallet'), B(610, 302, 0, 4, 4, 2.4, 'pallet')]));
  for (let y = 206; y < 300; y += 12) add(...tagged({ kind: 'solar', x: 662, y, w: 104, d: 6 }, [B(662, y, 1, 104, 6, 1.2, 'panel')]));

  yield;
  // Downtown: the customer's tower with its burgundy crown, and its neighbours.
  add(...building(420, 262, 26, 26, 64, 6, 'wine'));
  add(...building(456, 268, 22, 22, 40, 7), ...building(358, 270, 24, 22, 30, 7), ...building(470, 196, 24, 24, 52, 7));
  add(...building(366, 194, 24, 26, 46, 7), ...building(420, 190, 20, 20, 28, 7), ...building(496, 254, 18, 18, 22, 7));
  flats.push({ kind: 'plaza', points: rect(408, 252, 52, 44) });
  add(...tree(452, 300, 0.8), ...tree(412, 302, 0.8), ...tree(350, 300, 0.7));
  yield;
  // By night the lobbies' and the shops' light spilling out on the pavement at their feet (world3d/models/
  // towers.ts): a pool in front of each lobby's door, and one before each shop along the seen faces.
  for (const [x, y, w, d, shops] of [[420, 262, 26, 26, 0], [456, 268, 22, 22, 0], [470, 196, 24, 24, 0], [366, 194, 24, 26, 0], [358, 270, 24, 22, 1], [420, 190, 20, 20, 1], [496, 254, 18, 18, 1]] as const) {
    if (!shops) { flats.push({ kind: 'glow', points: rect(x + w / 2 - 6, y + d - 0.5, 12, 6, 0.05) }); continue; }
    for (let u = x + 1; u + 6 <= x + w; u += 8.5) flats.push({ kind: 'glow', points: rect(u, y + d - 0.5, 7, 4.5, 0.05) });
    for (let u = y + 1; u + 6 <= y + d; u += 8.5) flats.push({ kind: 'glow', points: rect(x + w - 0.5, u, 4.5, 7, 0.05) });
  }

  yield;
  // The suburb west of the highway.
  // Six rows of plots, each row along a paved lane that runs out to the pavement by the highway; every plot a
  // lawn inside its hedges, with a house of one of six kinds, turned one way or the other, no two neighbours in
  // the same colours. (A footpath runs behind the first row.)
  for (let j = 0; j < 6; j++) {
    const y = 360 + j * 32;
    flats.push({ kind: 'pasture', points: rect(130 + PLOT.u0, y + PLOT.v0, 6 * 28, PLOT.v1 - PLOT.v0) }, { kind: 'plaza', points: rect(130 + PLOT.u0, y + PLOT.lane, 6 * 28, PLOT.laneWide) });
    for (let i = 0; i < 6; i++) {
      const h = house(130 + i * 28, y, (i * 5 + j * 2 + (j >> 1)) % KINDS, { flip: (i + j * 3) % 4 === 1 || (i * 7 + j) % 5 === 2, last: i === 5, look: (i * 4 + j * 7 + (i >> 1)) % 9, seed: i * 31 + j * 17 + 5 });
      add(...h.boxes);
      flats.push(...h.flats);
    }
  }
  flats.push({ kind: 'plaza', points: rect(130 + PLOT.u1 + 5 * 28, 350.4, 2.9, 360 + 5 * 32 + PLOT.lane + PLOT.laneWide - 350.4) }, { kind: 'plaza', points: rect(130 + PLOT.u0, 350.4, 6 * 28, 2.4) });
  // (The lanes of rows four and five joined at their west end, for the mail van's round: world3d/rounds.ts.)
  flats.push({ kind: 'plaza', points: rect(130 + PLOT.u0 - 4.5, 360 + 4 * 32 + PLOT.lane, 4.5, 32 + PLOT.laneWide) });

  const keep: Rect[] = []; // ground kept clear of trees
  keep.push([358, 380, 84, 62], [326, 444, 250, 8], [468, 352, 8, 196]);
  keep.push([338, 364, 26, 23]); // the park's fountain and its cart (world3d/rounds.ts)
  keep.push([130 + PLOT.u0 - 5, 350, 6 * 28 + 8, 360 + 5 * 32 + PLOT.lane + PLOT.laneWide - 350]);
  yield;
  // The city park, between downtown and the yard: a pond, a bandstand, paths and trees.
  // (The pond is cut out of the lawn, and a bank of sand runs round it, over the water's very edge. The lawn's
  // hole is the bank's own outline: the two meet edge to edge and never lie one over the other, where their thin
  // triangles would fight over which shows.)
  const parkPond = pond(400, 410, 38, 26, [1, 0.9, 1.08, 0.94, 1, 1.06, 0.9, 1.03]);
  inland.push(parkPond);
  const parkBank = shore(parkPond);
  flats.push({ kind: 'pasture', points: rect(326, 352, 250, 196), holes: [parkBank.points] }, { kind: 'water', points: parkPond }, parkBank);
  yield;
  // The paths: along the park, past the pond with a strip of lawn between them, and across it by the bandstand.
  flats.push({ kind: 'plaza', points: rect(326, 446, 250, 4) }, { kind: 'plaza', points: rect(470, 352, 4, 196) });
  // (The bandstand goes with the park's trees: behind the page's opening it is not shown.)
  add(...grown([B(458, 432, 0, 12, 12, 1, 'white'), B(459, 433, 1, 1, 1, 5, 'white'), B(468, 433, 1, 1, 1, 5, 'white'), B(459, 442, 1, 1, 1, 5, 'white'), B(468, 442, 1, 1, 1, 5, 'white'), B(457, 431, 6, 14, 14, 1.6, 'wine'), B(461, 435, 7.6, 6, 6, 1.4, 'white')]));
  add(...tagged({ kind: 'swan', x: 400, y: 410 }, [B(399, 409, 0, 2.2, 2.2, 1.2, 'white'), B(400.6, 409.8, 1.2, 0.6, 0.6, 1.5, 'white')]), ...tagged({ kind: 'bench', x: 350, y: 480 }, [B(350.4, 480.9, 0, 3.4, 1.3, 1.5, 'pallet'), B(354.6, 481.1, 0, 0.8, 0.8, 1.1, 'dark'), B(356.2, 480.9, 0, 3.4, 1.3, 1.5, 'pallet')]), ...tagged({ kind: 'kiosk', x: 352, y: 500 }, [B(352, 500, 0, 3, 3, 5, 'glass'), B(349.5, 497.5, 5, 8, 8, 0.8, 'wine')]));

  // — beyond the square: what the camera sees as it follows the truck out to the edges —
  const rand2 = seeded(7741);
  const pick = <T,>(list: T[]) => list[Math.floor(rand2() * list.length)];
  const ground2 = (kind: Flat, x: number, y: number, w: number, d: number) => { flats.push({ kind, points: rect(x, y, w, d, 0.02) }); keep.push([x, y, w, d]); };

  yield;
  // East: the sea, out to far beyond any screen. At the port its edge is the quay: a wall, the water at its foot
  // lower than the land (see QUAY). Out at sea, the island is cut out of it, so that it has a shore of its own.
  const island = pond(1265, 560, 30, 27, [1, 0.9, 1.05, 0.95, 1, 1.1, 0.92, 1, 0.96, 1.06]);
  const quaySteps = Array.from({ length: (QUAY.y1 - QUAY.y0) / 4 + 1 }, (_, i) => QUAY.y0 + i * 4);
  // (Each corner's rounding, by the line's points in order: see shoreline.)
  const coastFar: Pt[] = shoreline([P(COAST[0].x, -2600), ...COAST, P(820, 1560), P(760, 3400)], [0, 0, 30, 30, 6, 0, 0, 30, 50, 50, 10, 10, 35, 40, 40, 40, 0]);
  // (The sea and the land meet along the coast, and each goes on to the ground's far edge, never one over the
  // other: the sea is the part of the ground's outline east of the coast.)
  const edge = corners(BEYOND), cut = across(coastFar, edge);
  const seaEdge: Corner[] = [cut.from, ...cut.within, cut.to].flatMap((c): Corner[] => c.x === QUAY.x && c.y === QUAY.y0
    ? [[QUAY.x, QUAY.y0, 0], ...quaySteps.map((y): Corner => [QUAY.x + QUAY.out, y, 0]), [QUAY.x, QUAY.y1, 0]]
    : c.x === QUAY.x && c.y === QUAY.y1 ? [] : [[c.x, c.y, 0]]);
  const back: Corner[] = [];
  for (let k = cut.outAt; k !== cut.inAt; k = (k + edge.length - 1) % edge.length) back.push([edge[k][0], edge[k][1], 0]);
  flats.push({ kind: 'water', points: pts([...seaEdge, ...back]), holes: [outset(island, -0.35)] });
  const landEdge: [number, number][] = [cut.from, ...cut.within, cut.to].map((c) => [c.x, c.y]);
  for (let k = (cut.outAt + 1) % edge.length; ; k = (k + 1) % edge.length) { landEdge.push(edge[k]); if (k === cut.inAt) break; }
  // (At the quay's foot, the water in strips, each sloping up from the wall to the sea's level.)
  quaySteps.slice(1).forEach((y) => flats.push({ kind: 'water', points: [[QUAY.x, y - 4, -quayDrop(y - 4)], [QUAY.x + QUAY.out, y - 4, 0], [QUAY.x + QUAY.out, y, 0], [QUAY.x, y, -quayDrop(y)]] }));
  yield;
  // The wall: concrete, from under the water to a coping just over the quay's paving, black fenders down its face
  // and bollards along its edge, clear of the ship's own (models/port.ts: ship).
  add(B(QUAY.x - 1.2, QUAY.y0, -QUAY.drop - 0.2, 1.2, QUAY.y1 - QUAY.y0, QUAY.drop + 0.5, 'roof'));
  // (Its foot dark and wet, where the water laps at it.)
  add(B(QUAY.x, QUAY.y0 + 12, -QUAY.drop - 0.1, 0.05, QUAY.y1 - QUAY.y0 - 24, 0.5, 'dark'));
  for (let y = QUAY.y0 + 10; y < QUAY.y1 - 8; y += 9) add(B(QUAY.x, y, -QUAY.drop - 0.05, 0.2, 1.2, QUAY.drop + 0.3, 'dark'));
  for (let y = QUAY.y0 + 6; y < QUAY.y1 - 4; y += 24) {
    if ([251, 256, 356, 361].some((s) => Math.abs(s - (y + 0.4)) < 3)) continue;
    add(B(QUAY.x - 0.9, y, 0.3, 0.8, 0.8, 0.7, 'dark'));
  }
  yield;
  // A shingle shore along the rest of the coast, from just over the water's edge up onto the land.
  const quayAt = coastFar.findIndex((c) => c.x === QUAY.x && c.y === QUAY.y0);
  flats.push({ kind: 'sand', points: band(coastFar.slice(0, quayAt + 1), -2.6, 0.35) }, { kind: 'sand', points: band(coastFar.slice(quayAt + 1), -2.6, 0.35) });
  // (The waves once drawn here as strokes of foam are now the water's own: world3d/water.ts. The same numbers
  // are drawn, so that what is placed after them is where it always was.)
  for (let i = 0; i < 150; i++) {
    const y = -420 + rand2() * 1700, x = coastAt(y) + 14 + rand2() * 560;
    if (inView(x, y)) rand2();
  }

  yield;
  // The container port, where the road east ends: stacks, three gantry cranes and a ship alongside.
  ground2('plaza', 1008, 236, 82, 188);
  const CRATES: Mat[] = ['wine', 'sun', 'pallet', 'panel', 'white', 'glass'];
  [246, 254, 262, 270, 278, 364, 372, 380, 388, 396, 404].forEach((y) => [1014, 1028, 1042].forEach((x) => {
    const high = Math.floor(rand2() * 4);
    for (let i = 0; i < high; i++) add(...tagged({ kind: 'container', x, y, z: i * 4.2, w: 12, d: 5, h: 4.2 }, [B(x, y, i * 4.2, 12, 5, 4.2, pick(CRATES))]));
  }));
  // (Two stand each over a row of the ship's deck cargo, which they work; the third beyond its stern. Their legs
  // stand wide enough apart for a container to pass between them lengthwise: world3d/models/port.ts.)
  [256, 295, 384].forEach((y) => add(...tagged({ kind: 'crane', x: 1058, y }, [
    B(1066, y - 2.5, 0, 2, 2, 24, 'wine'), B(1084, y - 2.5, 0, 2, 2, 24, 'wine'), B(1066, y + 12.5, 0, 2, 2, 24, 'wine'), B(1084, y + 12.5, 0, 2, 2, 24, 'wine'),
    B(1058, y + 2, 24, 58, 8, 2.4, 'wine', 'sun'), B(1072, y + 3, 26.4, 6, 6, 4, 'white', 'roof'),
  ])));
  add(...building(1014, 296, 28, 22, 10, 20), ...tagged({ kind: 'shed', x: 1056, y: 300 }, [B(1056, 300, 0, 8, 6, 5, 'white', 'roof')]));
  add(...tagged({ kind: 'ship', x: 1096, y: 250, w: 20, d: 112 }, [B(1096, 250, 0, 20, 112, 5, 'dark'), B(1096, 250, 5, 20, 112, 0.8, 'wine'), B(1098, 338, 5.8, 16, 18, 12, 'white'), B(1099, 339, 17.8, 14, 4, 3, 'glass'), B(1103, 348, 17.8, 6, 6, 6, 'wine')]));
  for (let y = 256; y <= 320; y += 13) [1098, 1107].forEach((x) => {
    const high = 1 + Math.floor(rand2() * 3);
    for (let i = 0; i < high; i++) add(...tagged({ kind: 'container', x, y, z: 5.8 + i * 4, w: 8, d: 12, h: 4 }, [B(x, y, 5.8 + i * 4, 8, 12, 4, pick(CRATES))]));
  });
  add(...tagged({ kind: 'tug', x: 1124, y: 384, w: 10, d: 5 }, [B(1124, 384, 0, 10, 5, 2, 'wine'), B(1126, 385, 2, 4, 3, 2.4, 'white')])); // a tug
  // The lighthouse on the point.
  add(...tagged({ kind: 'lighthouse', x: 1096, y: 448 }, [B(1089, 441, 0, 14, 14, 2, 'roof'), B(1093, 445, 2, 6, 6, 5, 'white'), B(1093, 445, 7, 6, 6, 5, 'wine'), B(1093, 445, 12, 6, 6, 5, 'white'),
    B(1092.5, 444.5, 17, 7, 7, 1, 'dark'), B(1094, 446, 18, 4, 4, 3, 'glass'), B(1093.5, 445.5, 21, 5, 5, 1.2, 'wine')]));

  yield;
  // The beach: sand, huts, umbrellas; the pier with the big wheel at its end.
  // (The beach's sand along the coast as it is drawn, round its rounded corners: none of it out in the sea.)
  // (Tapering to nothing over its last BEACH_TAPER units at either end, never cut off square.)
  const beach = coastFar.filter((c) => c.y >= 470 && c.y <= 760);
  const along = beach.map((_, i) => beach.slice(1, i + 1).reduce((d, c, k) => d + Math.hypot(c.x - beach[k].x, c.y - beach[k].y), 0));
  const beachLong = along[along.length - 1], BEACH_TAPER = 26;
  flats.push({ kind: 'sand', points: band(beach, (i) => -20 * smooth(Math.min(along[i], beachLong - along[i]) / BEACH_TAPER), 0.35) });
  keep.push([1084, 466, 40, 300]);
  const BRIGHT: Mat[] = ['wine', 'glass', 'sun', 'pallet'];
  for (let y = 474, i = 0; y < 566; y += 13, i++) add(...tagged({ kind: 'hut', x: 1086, y }, [B(1086, y, 0, 7, 8, 5, BRIGHT[i % 4]), B(1085.5, y - 0.5, 5, 8, 9, 1.4, 'white')]));
  for (let y = 482; y < 694; y += 15) {
    if (y > 570 && y < 600) continue;
    // (Clear of the waterline where it comes in round the beach's south corner.)
    const x = Math.min(1106 + rand2() * 9, y > 660 ? 1110 : 1115), yy = y + rand2() * 6;
    add(...tagged({ kind: 'parasol', x, y: yy }, [B(x, yy, 0, 0.5, 0.5, 3, 'white'), B(x - 2, yy - 2, 3, 4.5, 4.5, 0.8, pick(BRIGHT))]));
  }
  const pier: Tag = { kind: 'pier', x: 1100, y: 580, w: 80, d: 8 }, wheel: Tag = { kind: 'wheel', x: 1166, y: 584, z: 17.2 };
  add(...tagged(pier, [B(1100, 580, 0.3, 80, 8, 0.8, 'pallet'), B(1128, 581, 1.1, 6, 5, 4, 'wine', 'white'), B(1146, 584, 1.1, 5, 4, 3.4, 'glass', 'white')]));
  for (let x = 1108; x < 1180; x += 12) add(...tagged(pier, [B(x, 588, 0, 1, 1, 0.9, 'dark')]));
  add(...tagged(wheel, [B(1165.5, 581.6, 1.1, 1, 1, 16, 'white'), B(1165.5, 586.4, 1.1, 1, 1, 16, 'white'), B(1164.8, 582, 16, 2.4, 5, 2.4, 'wine')]));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    add(...tagged(wheel, [B(1166 + Math.cos(a) * 11.5 - 1.3, 583, 17.2 + Math.sin(a) * 11.5 - 1.3, 2.6, 2.6, 2.6, BRIGHT[i % 4])]));
  }
  yield;
  // A seaside row south of the pier.
  [[1066, 612, 5, 2], [1066, 632, 3, 5], [1066, 652, 1, 6], [1066, 672, 0, 0]].forEach(([x, y, kind, look], i) => add(...house(x, y, kind, { bare: true, flip: i % 2 === 1, look }).boxes));

  yield;
  // Out at sea: an island with a cabin, boats under sail, a liner, turbines, and a very large duck.
  flats.push({ kind: 'sand', points: island });
  add(...standing(tagged({ kind: 'islet', x: 1265, y: 560, w: 30, d: 28, h: 3 }, [B(1250, 546, 0, 30, 28, 3, 'hill')])[0], [], [...tagged({ kind: 'cabin', x: 1258, y: 553 }, [B(1258, 553, 3, 10, 8, 5, 'pallet', 'wine')]), ...pine(1255, 551, 0.9, 2.9), ...pine(1274, 566, 1.1, 2.9), ...pine(1272, 551, 0.8, 2.9)]), ...tagged({ kind: 'jetty', x: 1222, y: 558, s: -1 }, [B(1222, 558, 0.2, 12, 3, 0.6, 'pallet')]));
  add(...sailboat(1180, 640, 'sun'), ...sailboat(1215, 716, 'glass'), ...sailboat(1300, 430, 'sun'), ...sailboat(1182, 150, 'glass'), ...sailboat(1190, 830, 'pallet'), ...sailboat(1150, -10, 'sun'));
  add(...tagged({ kind: 'liner', x: 1290, y: 236, w: 18, d: 92 }, [B(1290, 236, 0, 18, 92, 4, 'white'), B(1292, 248, 4, 14, 66, 3, 'white'), B(1293.5, 256, 7, 11, 48, 3, 'white'), B(1306, 250, 5, 0.3, 62, 1.2, 'glass'), B(1304.5, 258, 8, 0.3, 44, 1.2, 'glass'), B(1296, 288, 10, 6, 8, 5, 'wine'), B(1296, 272, 10, 6, 8, 5, 'wine')]));
  add(...tagged({ kind: 'duck', x: 1170, y: 500 }, [B(1170, 500, 0, 11, 11, 6, 'glass'), B(1176, 502.5, 6, 6.5, 6.5, 5.5, 'glass'), B(1182.5, 504.4, 7.6, 2.6, 2.6, 1.4, 'pallet'), B(1168, 503, 3, 2, 5, 3, 'glass')]));
  [P(1200, 120), P(1252, 60), P(1312, 150)].forEach((t) => { turbines.push(t); add(...tagged({ kind: 'turbine', x: t.x, y: t.y, z: 0, s: 1 }, [B(t.x - 1, t.y - 1, 0, 2, 2, 26, 'white'), B(t.x - 1.6, t.y - 2, 26, 3.2, 4, 2.4, 'white'), B(t.x - 3, t.y - 3, 0, 6, 6, 1.2, 'glass')])); });
  [P(1150, 470), P(1210, 590), P(1140, 760), P(1160, 300)].forEach((b) => add(...tagged({ kind: 'buoy', x: b.x, y: b.y }, [B(b.x, b.y, 0, 1.2, 1.2, 1.8, 'pallet')])));
  yield;
  // The railway leaves the land on a causeway: a bank of rock armour out into the sea, its ballast on top (rail.ts).
  // (Standing in the water, it has the water's foam along both its sides: scene.ts, afloat.)
  add(...tagged({ kind: 'railway', x: 1090, y: RAIL_Y - 7, w: 250, s: 2 }, [B(1090, RAIL_Y - 7, 0, 250, 14, 0.7, 'dark')]));

  yield;
  // South: a lake with a pier, an island, boats and a swan; a campsite on its north shore.
  const lake = pond(480, 1130, 96, 62, [1, 0.94, 1.06, 0.9, 1, 1.08, 0.95, 1.02, 0.9, 1.05, 0.97, 1.03]);
  inland.push(lake);
  // (Its island, like the one at sea: cut out of the water, a beach of its own round a grassy mound.)
  const islet = pond(478, 1127, 10.5, 9, [1, 0.92, 1.06, 0.96, 1.04, 0.9, 1.02, 0.97]);
  flats.push({ kind: 'water', points: lake, holes: [outset(islet, -0.35)] }, shore(lake, 2.4), { kind: 'sand', points: islet });
  keep.push([378, 1062, 204, 136], [396, 1014, 180, 50]);
  add(...standing(tagged({ kind: 'islet', x: 478, y: 1127, w: 14, d: 12, h: 1.6 }, [B(471, 1121, 0, 14, 12, 1.6, 'hill')])[0], [], [...tree(479, 1127.5, 0.8, 1.5)]), ...tagged({ kind: 'jetty', x: 450, y: 1062 }, [B(450, 1062, 0.2, 4, 26, 0.7, 'pallet')]), ...tagged({ kind: 'rowboat', x: 460.5, y: 1093.2, heading: 'x', mat: 'pallet' }, [B(458, 1092, 0, 5, 2.4, 1, 'pallet')]), ...tagged({ kind: 'rowboat', x: 507.2, y: 1148.5, heading: 'y', mat: 'wine' }, [B(506, 1146, 0, 2.4, 5, 1, 'wine')]));
  add(...tagged({ kind: 'swan', x: 527, y: 1113 }, [B(526, 1112, 0, 2.2, 2.2, 1.2, 'white'), B(527.6, 1112.8, 1.2, 0.6, 0.6, 1.5, 'white')]), ...tagged({ kind: 'swan', x: 441, y: 1151 }, [B(440, 1150, 0, 2.2, 2.2, 1.2, 'white'), B(441.6, 1150.8, 1.2, 0.6, 0.6, 1.5, 'white')]));
  const tent = (x: number, y: number, c: Mat) => add(...tagged({ kind: 'tent', x, y, mat: c }, [B(x, y, 0, 6, 6, 1.6, c), B(x + 1, y + 1, 1.6, 4, 4, 1.4, c), B(x + 2.2, y + 2.2, 3, 1.6, 1.6, 1.2, c)]));
  tent(408, 1030, 'glass'); tent(424, 1042, 'wine'); tent(442, 1026, 'sun'); tent(498, 1036, 'pallet');
  add(...tagged({ kind: 'campfire', x: 433.8, y: 1054.8 }, [B(433, 1054, 0, 1.6, 1.6, 1, 'glass'), B(431, 1056.4, 0, 5, 1, 0.8, 'pallet'), B(435.6, 1051, 0, 1, 5, 0.8, 'pallet')]), ...placed(van('white'), 520, 1048, 'x', 'van'));
  add(...tagged({ kind: 'cabin', x: 540, y: 1020, s: 1 }, [B(540, 1020, 0, 14, 12, 6, 'pallet'), B(539, 1019, 6, 16, 14, 2.4, 'dark'), B(550, 1022, 8.4, 2, 2, 3, 'roof')]));
  // (The lake road ends in the campsite's little car park, up to the camp shop's porch, where the van stands.)
  ground2('plaza', 518, 1032, 48, 20);

  yield;
  // The airfield: a runway, a terminal and its tower, hangars, and aircraft out on the apron.
  flats.push({ kind: 'asphalt', points: rect(690, 1090, 330, 24, 0.04) }, { kind: 'asphalt', points: rect(770, 1058, 12, 34, 0.04) }, { kind: 'plaza', points: rect(700, 1012, 200, 46) });
  keep.push([684, 1006, 340, 114]);
  for (let x = 704; x < 1010; x += 16) flats.push({ kind: 'lane', points: rect(x, 1101.6, 8, 0.8, 0.08) });
  [1093, 1097, 1105, 1109].forEach((y) => flats.push({ kind: 'lane', points: rect(694, y, 6, 1.6, 0.08) }, { kind: 'lane', points: rect(1010, y, 6, 1.6, 0.08) }));
  add(...building(706, 1014, 64, 14, 9, 20), ...tagged({ kind: 'tower', x: 793.5, y: 1019.5 }, [B(790, 1016, 0, 7, 7, 24, 'white'), B(788, 1014, 24, 11, 11, 4, 'glass'), B(787.5, 1013.5, 28, 12, 12, 1, 'roof')]));
  add(...tagged({ kind: 'hangar', x: 820, y: 1014 }, [B(820, 1014, 0, 34, 22, 12, 'roof', 'white'), B(824, 1036, 0, 26, 0.4, 9, 'dark')]), ...tagged({ kind: 'hangar', x: 862, y: 1014 }, [B(862, 1014, 0, 30, 22, 11, 'panel', 'white'), B(866, 1036, 0, 22, 0.4, 8, 'dark')]));
  add(...placed(plane('wine'), 730, 1046, 'x', 'plane'), ...placed(plane('glass'), 838, 1048, '-y', 'plane'), ...placed(plane('sun'), 906, 1102, 'x', 'plane'), ...placed(plane('pallet'), 874, 1050, 'y', 'plane'));
  add(B(690, 1082, 0, 0.5, 0.5, 7, 'white'), B(690.5, 1082, 6, 4, 1, 1, 'pallet'));
  flats.push(...field(640, 1132, 330, 96, ['wheat', 'pasture', 'soil'], 'y', 13));
  keep.push([640, 1132, 330, 96]);

  yield;
  // North: the stadium, lit for a match, with its car park.
  ground2('plaza', 330, -148, 40, 58);
  // (Its drive in off the highway: paving that meets the road's edge, where the kerb opens for it.)
  ground2('plaza', 306, -126, 24, 12);
  for (let x = 336; x <= 362; x += 9) for (let y = -142; y <= -100; y += 8) if (rand2() < 0.8) add(...placed(car(pick(['white', 'wine', 'sun', 'glass', 'panel'] as Mat[])), x, y, 'y', 'car'));
  ground2('pasture', 402, -124, 56, 56);
  [[402, -124, 56, 0.7], [402, -68.7, 56, 0.7], [402, -124, 0.7, 56], [457.3, -124, 0.7, 56], [429.6, -124, 0.7, 56]].forEach(([x, y, w, d]) => flats.push({ kind: 'lane', points: rect(x, y, w, d, 0.06) }));
  add(...tagged({ kind: 'stand', x: 396, y: -138, heading: 'y' }, [B(396, -138, 0, 68, 12, 11, 'white', 'roof'), B(398, -130, 0, 64, 5, 5, 'roof')]), ...tagged({ kind: 'stand', x: 384, y: -126, heading: 'x' }, [B(384, -126, 0, 12, 60, 11, 'white', 'roof'), B(394, -124, 0, 5, 56, 5, 'roof')]));
  add(...tagged({ kind: 'stand', x: 398, y: -66, heading: '-y' }, [B(398, -66, 0, 64, 7, 4, 'white', 'roof')]), ...tagged({ kind: 'stand', x: 460, y: -124, heading: '-x' }, [B(460, -124, 0, 7, 56, 4, 'white', 'roof')]), ...tagged({ kind: 'screen', x: 420, y: -146, w: 20, h: 7 }, [B(420, -146, 11, 20, 1.4, 7, 'dark'), B(422, -144.4, 12, 16, 0.3, 5, 'glass')]));
  [[386, -146], [468, -146], [386, -58], [468, -58]].forEach(([x, y]) => add(...tagged({ kind: 'floodlight', x: x + 0.5, y: y + 0.5 }, [B(x, y, 0, 1, 1, 22, 'white'), B(x - 1.5, y - 1.5, 22, 4, 4, 2, 'glass')])));
  // (By night the floodlights light the pitch: a wide pool over it, brighter where each mast's beam lands, and
  // the light spilling over onto the car park's corner by the nearest mast, on its paving only.)
  flats.push({ kind: 'flood', points: ring(430, -96, 40, 32) });
  [[386, -146], [468, -146], [386, -58], [468, -58]].forEach(([x, y]) => flats.push({ kind: 'flood', points: ring(x + (430 - x) * 0.42, y + (-96 - y) * 0.42, 14, 20) }));
  flats.push({ kind: 'flood', points: ring(360, -136, 10, 20) });

  yield;
  // The fair: the big top, a carousel, stalls, food trucks, and a balloon going up.
  ground2('pasture', 552, -176, 160, 124);
  add(...tagged({ kind: 'bigtop', x: 596, y: -150, w: 44, d: 44 }, [B(596, -150, 0, 44, 44, 7, 'wine'), B(602, -144, 7, 32, 32, 5, 'white'), B(608, -138, 12, 20, 20, 4, 'wine'), B(614, -132, 16, 8, 8, 3, 'white'), B(617.5, -128.5, 19, 1, 1, 5, 'dark'), B(618, -128.4, 22.4, 3.4, 0.4, 1.6, 'glass')]));
  const carousel: Tag = { kind: 'carousel', x: 574, y: -88 };
  add(...tagged(carousel, [B(566, -96, 0, 16, 16, 1, 'white'), B(573.5, -88.5, 1, 1, 1, 5, 'dark'), B(565, -97, 6, 18, 18, 1.6, 'glass'), B(570, -92, 7.6, 8, 8, 1.4, 'wine')]));
  [[568, -94, 'white'], [578, -94, 'pallet'], [568, -84, 'pallet'], [578, -84, 'white']].forEach(([x, y, c]) => add(...tagged(carousel, [B(x as number, y as number, 1, 1.6, 2.6, 1.6, c as Mat)])));
  add(...tagged({ kind: 'marquee', x: 660, y: -150, w: 14, mat: 'wine' }, [B(660, -150, 0, 14, 14, 4, 'glass'), B(662, -148, 4, 10, 10, 3, 'white'), B(665, -145, 7, 4, 4, 2, 'glass')]), ...tagged({ kind: 'marquee', x: 684, y: -124, w: 12, mat: 'sun' }, [B(684, -124, 0, 12, 12, 4, 'sun'), B(686, -122, 4, 8, 8, 3, 'white'), B(688.5, -119.5, 7, 3, 3, 2, 'sun')]));
  add(...placed(van('glass'), 652, -70, 'x', 'van'), ...placed(van('wine'), 672, -66, 'x', 'van'), ...tagged({ kind: 'stall', x: 630, y: -76, w: 8, d: 5, mat: 'pallet' }, [B(630, -76, 0, 8, 5, 3, 'pallet', 'white')]), ...tagged({ kind: 'stall', x: 612, y: -74, w: 6, d: 5, mat: 'wine' }, [B(612, -74, 0, 6, 5, 3, 'wine', 'white')]));
  add(...tagged({ kind: 'balloon', x: 702, y: -159 }, [B(700.5, -160.5, 18, 3, 3, 2, 'pallet'), B(697, -164, 24, 10, 10, 6, 'wine'), B(695.5, -165.5, 30, 13, 13, 7, 'glass'), B(697, -164, 37, 10, 10, 4, 'wine'), B(699, -162, 41, 6, 6, 2, 'glass')]));

  yield;
  // The drive-in: tonight's film on the screen, a field of cars watching.
  // (Its lot runs out to the road's edge, so the road from the west opens onto it.)
  ground2('plaza', 792, -156, 104, 122);
  add(...tagged({ kind: 'screen', x: 796, y: -153, w: 92, h: 24 }, [B(800, -152, 0, 2, 2, 6, 'dark'), B(884, -152, 0, 2, 2, 6, 'dark'), B(796, -153, 6, 92, 2.4, 24, 'white'), B(802, -150.6, 9, 80, 0.3, 18, 'glass')]), ...tagged({ kind: 'stall', x: 838, y: -62, w: 9, d: 7, mat: 'wine' }, [B(838, -62, 0, 9, 7, 5, 'wine', 'roof')]));
  for (let y = -116; y <= -70; y += 15) for (let x = 802; x <= 886; x += 10) if (rand2() < 0.78) add(...placed(car(pick(['white', 'wine', 'sun', 'panel', 'roof'] as Mat[])), x, y, '-y', 'car'));

  yield;
  // Further north: a reservoir, an observatory on its hill, a radio mast.
  const reservoir = pond(770, -330, 120, 58, [1, 0.92, 1.05, 0.96, 1.08, 0.9, 1, 1.04, 0.94, 1.02]);
  inland.push(reservoir);
  flats.push({ kind: 'water', points: reservoir }, shore(reservoir, 2.4));
  keep.push([644, -394, 252, 128]);
  add(...tagged({ kind: 'cabin', x: 884, y: -322, s: 2 }, [B(884, -322, 0, 10, 14, 5, 'pallet', 'dark')]), ...tagged({ kind: 'jetty', x: 862, y: -318, s: -1 }, [B(862, -318, 0.2, 20, 4, 0.7, 'pallet')]), ...sailboat(760, -330, 'glass'));
  // (The hill: one rounded rise, its top 20 up; the observatory stands on it.)
  add(...standing(tagged({ kind: 'islet', x: 536, y: -297, w: 72, d: 66, h: 20, s: 1 }, [B(500, -330, 0, 72, 66, 20, 'hill')])[0], [], tagged({ kind: 'observatory', x: 537, y: -295 }, [B(523, -309, 20, 24, 24, 7, 'white'), B(527, -305, 27, 16, 16, 4, 'white')])));
  const mast: Tag = { kind: 'mast', x: 919, y: -243 };
  for (let z = 0, i = 0; z < 48; z += 6, i++) add(...tagged(mast, [B(918, -244, z, 2, 2, 6, i % 2 ? 'white' : 'wine')]));
  add(...tagged(mast, [B(917, -245, 48, 4, 4, 1, 'lamp')]));

  yield;
  // West: a farm, with its elevator, barn, water tower and cows; a quarry further up.
  ground2('pasture', -150, 410, 140, 110);
  for (let i = 0; i < 4; i++) add(...tagged({ kind: 'silo', x: -58 + i * 10, y: 556 }, [B(-58 + i * 10, 556, 0, 8, 8, 24, 'white', 'roof')]));
  add(...tagged({ kind: 'elevator', x: -60, y: 544, w: 42, d: 10, h: 30 }, [B(-60, 544, 0, 42, 10, 30, 'white', 'roof')]), ...tagged({ kind: 'shed', x: -74, y: 560 }, [B(-74, 560, 0, 12, 4, 3, 'dark')]), ...tagged({ kind: 'barn', x: -108, y: 470, w: 22, d: 16, h: 9, s: 1 }, [B(-108, 470, 0, 22, 16, 9, 'pallet'), B(-109, 469, 9, 24, 18, 3, 'dark'), B(-98, 486, 0, 6, 0.4, 6, 'white')]));
  add(...house(-70, 478, 4, { bare: true, look: 0 }).boxes, ...tagged({ kind: 'watertower', x: -19, y: 529, h: 12 }, [B(-24, 524, 0, 1, 1, 12, 'dark'), B(-15, 524, 0, 1, 1, 12, 'dark'), B(-24, 533, 0, 1, 1, 12, 'dark'), B(-15, 533, 0, 1, 1, 12, 'dark'), B(-26, 522, 12, 14, 14, 7, 'white', 'roof')]));
  for (let i = 0; i < 11; i++) {
    const x = -140 + rand2() * 118, y = 416 + rand2() * 46, along = rand2() < 0.5, c = pick(['white', 'dark', 'pallet'] as Mat[]);
    add(...tagged({ kind: 'cow', x: x + (along ? 1.5 : 0.7), y: y + (along ? 0.7 : 1.5), heading: along ? 'x' : 'y', mat: c }, [B(x, y, 0.6, along ? 3 : 1.4, along ? 1.4 : 3, 1.3, c), B(x + (along ? 2.8 : 0.3), y + (along ? 0.3 : 2.8), 1, 0.9, 0.9, 1.1, c)]));
  }
  // (The quarry is a pit: the ground has a hole over it, a little inside its rim, and its drawer builds it down
  // from the plain's level. Its box is only its ground, kept clear.)
  add(...tagged({ kind: 'quarry', x: -110, y: 262, w: 96, d: 124 }, [B(-110, 262, 0, 96, 124, 0.1, 'roof')]));
  pits.push(rect(-109.5, 262.5, 95, 123));
  // (A track of bare earth from the top of its haul road, along the pit's south side clear of the shed, and up to
  // the crusher: the dumper's road leads somewhere.)
  flats.push({ kind: 'soil', points: rect(-70.2, 386, 62, 5.5, 0.02) }, { kind: 'soil', points: rect(-8.2, 306, 6, 85.5, 0.02) });
  add(...tagged({ kind: 'crusher', x: -2, y: 300 }, [B(-2, 300, 0, 10, 8, 10, 'panel', 'roof'), B(8, 303, 6, 24, 2, 1, 'dark')]), ...tagged({ kind: 'shed', x: -40, y: 392 }, [B(-40, 392, 0, 6, 4, 3, 'white'), B(-36, 393.4, 3, 9, 1.2, 1.2, 'roof')]), ...placed(boxTruck, -16, 396, 'x', 'boxtruck'));

  yield;
  // The roads: their asphalt, corners rounded, and what is painted on them (see roadSurface); and street lamps
  // round the loop, lit, wherever there is room for one.
  const roadPaths: [Pt[], boolean][] = [[LOOP, true], ...SPURS.map((s): [Pt[], boolean] => [s, false])];
  const junctions: Junction[] = [];
  flats.push(...roadSurface(roadPaths.map(([points, loop], i): [Pt[], boolean, boolean] => [points, loop, [1, 3, 4].includes(i)]), junctions));
  const roadGround = roadPaths.flatMap(([points, loop]) => roadRects(points, loop, HALF + 0.5));
  const taken = (x: number, y: number) => roadGround.some(([rx, ry, w, d]) => x > rx && x < rx + w && y > ry && y < ry + d)
    || boxes.some((b) => b.z === 0 && x > b.x - 2 && x < b.x + b.w + 2 && y > b.y - 2 && y < b.y + b.d + 2);
  [...LOOP, LOOP[0]].slice(1).forEach((b, i) => {
    const a = LOOP[i];
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
    for (let s = 24; s < len - 16; s += 46) {
      // (Always on the far side of the road from the viewer, so whatever drives by passes in front of them.)
      const side = -1, off = side * (HALF + 2.2);
      const x = a.x + sx * s + (sy ? off : 0), y = a.y + sy * s + (sx ? off : 0);
      if (taken(x, y)) continue;
      // The arm reaches in over the road.
      const ax = sy ? -side * 2.4 : 0, ay = sx ? -side * 2.4 : 0;
      flats.push({ kind: 'glow', points: disc(x + ax, y + ay, 9) }, { kind: 'glow', points: disc(x + ax, y + ay, 4.5) });
      add(...tagged({ kind: 'lamp', x, y, heading: sx ? (side > 0 ? 'y' : '-y') : (side > 0 ? '-x' : 'x') }, [B(x - 0.3, y - 0.3, 0, 0.6, 0.6, 9, 'roof'), B(Math.min(x, x + ax) - 0.3, Math.min(y, y + ay) - 0.3, 9, Math.abs(ax) + 0.6, Math.abs(ay) + 0.6, 0.4, 'roof'), B(x + ax - 0.7, y + ay - 0.7, 8.5, 1.4, 1.4, 0.5, 'lamp')]));
    }
  });

  yield;
  // The railway along the south, sleepers and two rails, and on over the sea.
  for (let x = RAIL_FROM; x < RAIL_TO; x += 60) {
    const w = Math.min(60, RAIL_TO - x);
    add(...tagged({ kind: 'railway', x, y: RAIL_Y, w, s: x === RAIL_FROM ? 1 : 0 }, [B(x, RAIL_Y - 4.5, 0, w, 9, 0.9, 'dark')]));
  }

  yield;
  // Two more fields up north, kept clear of the woods round them.
  const northFields: Rect[] = [[180, -150, 100, 130], [940, -30, 90, 110]];
  flats.push(...field(180, -150, 100, 130, ['wheat', 'soil'], 'x', 10), ...field(940, -30, 90, 110, ['pasture', 'wheat'], 'y', 12));
  keep.push(...northFields);

  yield;
  // Forests, grown where nothing else is.
  const built: Rect[] = [
    ...roadPaths.flatMap(([points, loop]) => roadRects(points, loop, HALF + 6)),
    ...boxes.map((b): Rect => [b.x - 4, b.y - 4, b.w + 8, b.d + 8]),
  ];
  const clear: Rect[] = [
    ...built,
    [10, 700, 280, 160], [640, 760, 350, 100], [0, 860, 1120, 140], [420, 756, 190, 110], [300, 648, 220, 90], [190, 552, 110, 70],
    ...keep.map(([x, y, w, d]): Rect => [x - 4, y - 4, w + 8, d + 8]),
  ];
  // (Whether a point is in any of a list of rectangles, the rectangles sorted by squares of the ground first:
  // there are thousands of them.)
  const index = (rects: Rect[]) => {
    const cells = new Map<number, Rect[]>();
    for (const r of rects) {
      for (let i = Math.floor(r[0] / 32); i <= Math.floor((r[0] + r[2]) / 32); i++) for (let j = Math.floor(r[1] / 32); j <= Math.floor((r[1] + r[3]) / 32); j++) {
        const list = cells.get(i * 4096 + j);
        if (list) list.push(r); else cells.set(i * 4096 + j, [r]);
      }
    }
    return (x: number, y: number) => (cells.get(Math.floor(x / 32) * 4096 + Math.floor(y / 32)) ?? []).some(([cx, cy, w, d]) => x > cx && x < cx + w && y > cy && y < cy + d);
  };
  const inClear = index(clear), inBuilt = index(built);
  yield;
  // Nothing grows on what is built or kept clear, in the sea, or where no screen will ever show it.
  const isClear = (x: number, y: number) => x < coastAt(y) - 8 && inView(x, y, 40) && !inClear(x, y);
  const rand = seeded(40218);
  // (Where each tree and bush already stands, by squares of the ground, so no two grow into each other.)
  const stood = new Map<number, [number, number, number][]>();
  const cellOf = (i: number, j: number) => i * 4096 + j;
  const room = (x: number, y: number, r: number) => {
    const i = Math.floor(x / 12), j = Math.floor(y / 12);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      for (const [sx, sy, sr] of stood.get(cellOf(a, b)) ?? []) if ((sx - x) ** 2 + (sy - y) ** 2 < (r + sr) ** 2) return false;
    }
    return true;
  };
  const stand = (x: number, y: number, r: number) => {
    const k = cellOf(Math.floor(x / 12), Math.floor(y / 12));
    const list = stood.get(k);
    if (list) list.push([x, y, r]); else stood.set(k, [[x, y, r]]);
  };
  yield;
  // Woods grow in groves: a few trees of a kind close together, the biggest in the middle, a bush or two about
  // the grove's edge; now and then a tree on its own. (`count` is about how many trees a zone is given.) Away from
  // your truck's road (more than SPARSE from the loop) one tree in three is left out, the same ones every time:
  // its place is kept, so the woods round it grow as they did, only thinner. (Trees were most of what the
  // graphics card drew; the woods the camera passes close by stay whole.)
  const SPARSE = 60;
  const fromLoop = (x: number, y: number) => {
    let d = Infinity;
    for (let i = 0; i < LOOP.length; i++) {
      const a = LOOP[i], b = LOOP[(i + 1) % LOOP.length], dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    }
    return d;
  };
  const leftOut = (x: number, y: number) => fromLoop(x, y) > SPARSE && ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1 < 1 / 3;
  const grow = (zone: Rect, count: number, kind: 'pine' | 'tree' | 'mix') => {
    const groves = Math.round(count / 2.9);
    for (let g = 0; g < groves; g++) {
      const cx = zone[0] + rand() * zone[2], cy = zone[1] + rand() * zone[3];
      const n = rand() < 0.2 ? 1 : 3 + Math.floor(rand() * 5);
      const pines = kind === 'pine' || (kind === 'mix' && rand() < 0.6);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, d = i ? 2.5 + rand() * 6 : 0, odd = rand(), s0 = rand();
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        const s = (0.8 + s0 * 0.5) * (1 - d / 40);
        if (!isClear(x, y) || !room(x, y, 2.1 * s)) continue;
        stand(x, y, 2.1 * s);
        if (leftOut(x, y)) continue;
        add(...((kind === 'mix' && odd < 0.12 ? !pines : pines) ? pine(x, y, s) : tree(x, y, s)));
      }
      const bushes = Math.floor(rand() * 2.6);
      for (let i = 0; i < bushes; i++) {
        const a = rand() * Math.PI * 2, d = (n > 1 ? 8 : 4) + rand() * 3, s = 0.9 + rand() * 0.5;
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (!isClear(x, y) || !room(x, y, 1.2 * s)) continue;
        stand(x, y, 1.2 * s);
        add(...bush(x, y, s));
      }
    }
  };
  grow([10, 10, 180, 690], 170, 'mix');
  grow([310, 10, 680, 160], 170, 'mix');
  grow([930, 180, 60, 580], 50, 'pine');
  grow([706, 636, 78, 48], 14, 'pine');
  grow([706, 576, 78, 48], 14, 'pine');
  grow([640, 345, 144, 215], 60, 'pine');
  grow([520, 470, 80, 160], 30, 'pine');
  grow([150, 250, 140, 90], 25, 'tree');
  grow([500, 560, 100, 70], 20, 'tree');
  grow([330, 356, 240, 188], 46, 'tree');
  yield;
  // Beyond the square: woods and scattered trees between everything else, thinning out to open meadow.
  grow([1000, -160, 96, 380], 60, 'mix');
  grow([1000, 430, 80, 440], 46, 'tree');
  grow([1000, 900, 110, 300], 40, 'pine');
  grow([330, 1000, 290, 300], 120, 'mix');
  grow([630, 1000, 440, 320], 70, 'tree');
  grow([170, -200, 130, 200], 40, 'tree');
  grow([310, -330, 700, 300], 190, 'mix');
  grow([400, -600, 640, 280], 110, 'pine');
  grow([-230, 180, 240, 470], 90, 'mix');
  yield;
  // Hedgerows along the two sides of the north fields the page looks at: bushes close together, a tree now
  // and then.
  for (const [fx, fy, fw, fd] of northFields) {
    for (const [ax, ay, bx, by] of [[fx + fw + 3, fy + 2, fx + fw + 3, fy + fd + 3], [fx + 2, fy + fd + 3, fx + fw, fy + fd + 3]]) {
      const len = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < len; t += 2.3 + rand() * 1.1) {
        const x = ax + ((bx - ax) * t) / len + (rand() - 0.5) * 0.8, y = ay + ((by - ay) * t) / len + (rand() - 0.5) * 0.8;
        const big = rand() < 0.08, s = big ? 0.8 + rand() * 0.3 : 1.05 + rand() * 0.35;
        if (x > coastAt(y) - 8 || !inView(x, y, 40) || inBuilt(x, y) || !room(x, y, (big ? 2 : 0.8) * s)) continue;
        stand(x, y, (big ? 2 : 0.8) * s);
        add(...(big ? tree(x, y, s) : bush(x, y, s)));
      }
    }
  }

  yield;
  // What stands along the roads (streetFurniture), once everything else is where it is.
  const street = streetFurniture(roadPaths, junctions, boxes, flats);
  add(...street.boxes);
  flats.push(...street.flats);

  yield;
  // Every flat thing at its kind's height (LAYER); water keeps how far below its level it is (at the quay's foot).
  for (const f of flats) {
    const h = LAYER[f.kind];
    if (h === undefined) continue;
    const lay = (ps: Corner[]) => ps.map(([x, y, z]): Corner => [x, y, f.kind === 'water' ? h + Math.min(0, z) : f.kind === 'lane' || f.kind === 'paint2' ? Math.max(h, z) : f.kind === 'wear' ? h + z : h]);
    f.points = lay(f.points);
    if (f.holes) f.holes = f.holes.map(lay);
  }

  // (What grows, the hills, and whatever stands on a hill are nature: the page's opening shows the world without them.)
  const wild = (b: Box): boolean => b.nature === true || b.mat === 'hill' || (b.on ? wild(b.on.base) : false);
  yield;
  // Only what a screen can ever show is kept (seenArea): the rest is never built, held or drawn. A thing is kept
  // whole, if any part of it shows: its footprint, as far up the screen as it is tall, and as far round as its
  // shadow can reach.
  const area: Seen = whole ? { ...VIEW, cells: 0, has: () => true } : seenArea();
  const shows = (b: Box) => {
    const tall = Math.max(0, b.z + b.h);
    return area.has(b.x - b.y - b.d - tall, b.x + b.y - 3 * tall, b.x + b.w - b.y + tall, b.x + b.w + b.y + b.d + tall);
  };
  const kept = new Set<Tag>();
  // (A wind turbine's tower always: its rotor turns on it, wherever it is.)
  for (const b of boxes) if (b.tag && !kept.has(b.tag) && (b.tag.kind === 'turbine' || shows(b))) kept.add(b.tag);
  const seen = boxes.filter((b) => (b.tag ? kept.has(b.tag) : shows(b))).map((b) => (wild(b) && !b.nature ? { ...b, nature: true } : b));
  // (And of what lies flat, whatever reaches into it.)
  const lies = (f: Patch) => {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of f.points) { u0 = Math.min(u0, x - y); u1 = Math.max(u1, x - y); v0 = Math.min(v0, x + y); v1 = Math.max(v1, x + y); }
    return area.has(u0, v0, u1, v1);
  };
  const lying = flats.filter(lies);

  yield;
  // The drawing is the rectangle of the world a screen can show, and the ground fills it: there is no edge to see.
  const { minX, minY, width, height } = worldFrame(whole);
  // (Its corners on the ground: u = x - y across the screen, v = x + y down it.)
  const ground = ([[area.u0, area.v0], [area.u1, area.v0], [area.u1, area.v1], [area.u0, area.v1]] as const).map(([u, v]): [number, number] => [(u + v) / 2, (v - u) / 2]);
  // (The ground: to the coast, and on round the far edge; a hole under each pond and lake, a little bigger than
  // the water, under its bank.)
  const land = { outline: landEdge, holes: [...inland.map((w) => outset(w, 0.5)), ...pits].map((w) => w.map(([x, y]): [number, number] => [x, y])) };
  return { boxes: seen, flats: lying, turbines, ground, land, minX, minY, width, height };
}

// The rectangle of the world a screen can show, as the world has it (World: minX, minY, width, height), known
// without building the world.
export function worldFrame(whole = false): Pick<World, 'minX' | 'minY' | 'width' | 'height'> {
  const area = whole ? VIEW : seenArea();
  const minX = area.u0 * COS * UNIT, maxX = area.u1 * COS * UNIT, minY = (area.v0 / 2) * UNIT, maxY = (area.v1 / 2) * UNIT;
  return { minX, minY, width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY) };
}

// — the life of the world —

// The traffic. Round the loop, the oncoming lane carries a stream of vehicles, all at one speed and an eighth
// of the loop's time apart (each slows the same way round each bend, so none ever closes on the one ahead).
// The roads off the loop carry traffic through: each car comes in from out of sight on one of them, joins the
// oncoming lane between two of the stream (`slot`: the share of the time between them that it is behind the
// one ahead, where it `joins`), leaves it by another road and goes on out of sight, where it waits, hidden,
// for its next trip. So nothing appears or goes where it could be seen, and no two ever take the same place.
// (Your truck has its own lane: no traffic drives in it.)
export interface Vehicle { model: number; lane: Path; start: number; speed: number; period: number }
const LOOP_CARS = 8;
const TRAFFIC_SPEED = 16;
// (The time between two of the stream, at a unit of speed.)
const STREAM = ONCOMING.length / LOOP_CARS;
const THROUGH: { centre: Pt[]; joins: Pt; slot: number; cars: number }[] = [
  // In from the west, up the loop's west side, and on north up the highway.
  { centre: [P(-600, 640), P(300, 640), P(300, 330), P(300, -650)], joins: P(300, 600), slot: 0.25, cars: 2 },
  // Down the highway from the north, east through Reno, over the switchbacks, and south through the farmland.
  {
    centre: [P(300, -650), P(300, 330), P(790, 330), P(790, 570), P(700, 570), P(700, 630), P(790, 630), P(790, 690), P(700, 690), P(700, 740), P(620, 740), P(620, 1750)],
    joins: P(340, 330), slot: 0.5, cars: 3,
  },
  // Up from the south, past your yard, and out west.
  { centre: [P(620, 1750), P(620, 640), P(300, 640), P(-600, 640)], joins: P(620, 700), slot: 0.75, cars: 3 },
];
// (Timed at the loop's own pace, so that where they share its lane they go as the stream goes.)
export const TRAFFIC_ROUTES: Path[] = THROUGH.map((r) => lanePath(r.centre, false, LANE_BY, ONCOMING.pace));
export const TRAFFIC: Vehicle[] = [
  ...[0, 1, 2, 3, 4, 5, 0, 2].map((model, i): Vehicle => ({ model, lane: ONCOMING, start: i * STREAM, speed: TRAFFIC_SPEED, period: ONCOMING.length })),
  ...THROUGH.flatMap((r, ri) => {
    const route = TRAFFIC_ROUTES[ri];
    // Where it joins the stream: the time to there along its route, and along the loop.
    const onRoute = timeAtDistance(route, distanceTo(route, r.joins));
    const onLoop = timeAtDistance(ONCOMING, distanceTo(ONCOMING, r.joins));
    // (Its trip and its wait take a whole number of the stream's gaps, so it joins at the same place in it
    // every time.)
    const gaps = Math.ceil((route.tau[route.n - 1] + 40) / STREAM);
    const first = (((onRoute - onLoop - r.slot * STREAM) % STREAM) + STREAM) % STREAM;
    return Array.from({ length: r.cars }, (_, j): Vehicle => ({
      model: (ri * 3 + j + 1) % TRAFFIC_MODELS.length, lane: route, speed: TRAFFIC_SPEED, period: gaps * STREAM,
      start: first + Math.round((j * gaps) / r.cars) * STREAM,
    }));
  }),
];
// Where a vehicle is at a moment, which way it faces, and whether it is out on the road (`shown`: 0 while it
// waits out of sight for its next trip), into `out` (no allocation).
export interface Driving extends Place { shown: number }
export function trafficInto(v: Vehicle, seconds: number, out: Driving): Driving {
  const t = (((v.start + v.speed * seconds) % v.period) + v.period) % v.period;
  const total = v.lane.tau[v.lane.n - 1];
  alongInto(v.lane, distanceAtTime(v.lane, Math.min(t, total)), out);
  out.shown = v.lane.loop || t < total ? 1 : 0;
  return out;
}
export function trafficAt(v: Vehicle, seconds: number): { at: Pt; heading: Heading; yaw: number; fade: number } {
  const d = trafficInto(v, seconds, { x: 0, y: 0, yaw: 0, shown: 0 });
  return { at: { x: d.x, y: d.y }, heading: headingOfYaw(d.yaw), yaw: d.yaw, fade: d.shown };
}

// Things that go to and fro: forklifts fetching pallets to a trailer (carrying on the way out, and backing
// all the way back, facing the trailer), people walking (by way of `via`, round what stands in their way),
// boats. `period` is the seconds for the round trip; each waits a moment at either end and turns round there
// (`turn`: in how many seconds; a person about on the spot, a boat slowly).
// (`loop`: round and round a closed course through these points instead, at a steady pace, turning only under way.)
export interface Shuttle { from: Pt; to: Pt; period: number; offset: number; via?: Pt[]; turn?: number; berths?: Berths; loop?: Pt[] }
// A boat that comes alongside at each end (a ferry): at each, `from` and `to` are out in open water, `reach` short of
// where it berths, which it comes in to the way it lies there (`yaw`, radians), bow first, slowly; lies there a
// while; backs off, its stern swinging round as it goes; and sets off home, turning on to its course under way.
// It never turns on the spot. (`dwell`: seconds alongside.)
export interface Berths { from: number; to: number; reach: number; dwell: number }
export const FORKLIFTS: Shuttle[] = [
  { from: P(674, 709), to: P(661, 709), period: 7, offset: 0 }, // Fresno, into the reefer
  { from: P(592, 306), to: P(580, 306), period: 8, offset: 2.5 }, // Reno, out of a trailer
];
// Boats that go to and fro: the ferry between the pier and the island, and a fishing boat off the port.
export const FERRIES: Shuttle[] = [
  // (Bow on to the end of the pier, facing -x; and to the end of the island's jetty, facing +x: miniature's own.)
  { from: P(1193.5, 584), to: P(1208.5, 559.5), period: 56, offset: 0, turn: 3.2, berths: { from: Math.PI, to: 0, reach: 7, dwell: 3.5 } },
  // (The fishing boat: round a long loop off the port, turning only under way.)
  { from: P(1150, 196), to: P(1150, 60), period: 52, offset: 11, loop: [P(1146, 196), P(1146, 60), P(1170, 60), P(1170, 196)] },
];
export const WALKERS: Shuttle[] = [
  { from: P(212, 602), to: P(244, 602), period: 18, offset: 0 },
  { from: P(392, 664), to: P(392, 700), period: 14, offset: 5 },
  { from: P(560, 306), to: P(560, 322), period: 12, offset: 3 },
  { from: P(410, 305), to: P(458, 305), period: 16, offset: 8 },
  { from: P(609, 690), to: P(609, 660), period: 13, offset: 1 },
  { from: P(150, 352), to: P(260, 352), period: 30, offset: 4 },
  { from: P(1104, 576), to: P(1160, 576), period: 26, offset: 2 }, // along the pier
  { from: P(1059, 432), to: P(1059, 344), period: 34, offset: 9 }, // the quay
  { from: P(560, -60), to: P(650, -60), period: 28, offset: 6 }, // the fair
  { from: P(712, 1062), to: P(760, 1062), period: 22, offset: 3 }, // the apron
];
// Each one's path, round its corners.
const shuttlePaths = new Map<Shuttle, Path>();
export const shuttlePath = (s: Shuttle) => {
  let p = shuttlePaths.get(s);
  if (!p) { p = s.loop ? roundPath(s.loop, true, 0, 11) : roundPath([s.from, ...(s.via ?? []), s.to], false, 0, 2.5); shuttlePaths.set(s, p); }
  return p;
};
// Where it is at a moment, into `o` (no allocation): which way it faces (`yaw`: the way it goes, turning
// round at the ends; `face`: the way out, for a forklift, which backs the way back), whether it is on its way
// out, how fast it goes (units a second) and how far it has gone in all (for a walker's stride).
export interface Shuttling extends Place { face: number; out: boolean; speed: number; walked: number }
export function shuttleInto(s: Shuttle, seconds: number, o: Shuttling): Shuttling {
  if (s.berths) return berthInto(s, s.berths, seconds, o);
  if (s.loop) {
    // Round its loop at a steady pace, swelling and easing a little as it goes.
    const path = shuttlePath(s), L = path.length, t = (((seconds + s.offset) % s.period) + s.period) % s.period / s.period;
    const k = t + 0.012 * Math.sin(t * Math.PI * 4);
    alongInto(path, k * L, o);
    o.face = o.yaw; o.out = t < 0.5;
    o.speed = (L / s.period) * (1 + 0.048 * Math.PI * Math.cos(t * Math.PI * 4));
    o.walked = 0;
    return o;
  }
  const path = shuttlePath(s);
  const t = ((((seconds + s.offset) % s.period) + s.period) % s.period) / s.period;
  const out = t < 0.5;
  const leg = out ? t * 2 : (t - 0.5) * 2;
  const x = clamp01((leg - 0.12) / 0.76);
  const k = easeInOut(x);
  alongInto(path, (out ? k : 1 - k) * path.length, o);
  o.face = o.yaw;
  o.out = out;
  // (The ease's rate, times the leg's length over the time it moves in.)
  const rate = x <= 0 || x >= 1 ? 0 : x < 0.5 ? 12 * x * x : 3 * (2 - 2 * x) ** 2;
  o.speed = (rate * path.length) / (0.76 * s.period * 0.5);
  o.walked = (Math.floor((seconds + s.offset) / s.period) * 2 + (out ? k : 1 + k)) * path.length;
  // At an end it waits (the last 0.12 of the leg there and the first 0.12 of the next), and turns round in the
  // middle of that wait, over `turn` seconds, always the same way about: from the way it came to the way back.
  const legTime = s.period / 2, wait = 0.24 * legTime;
  const since = (leg > 0.88 ? leg - 0.88 : leg < 0.12 ? leg + 0.12 : -1) * legTime;
  if (since >= 0) {
    const atFar = out === leg > 0.88;
    const over = Math.min(wait * 0.9, s.turn ?? 0.5);
    o.yaw += (atFar ? 0 : Math.PI) + Math.PI * smooth((since - (wait - over) / 2) / over);
  } else if (!out) o.yaw += Math.PI;
  return o;
}
// A boat that berths at each end (Berths). Half its round trip: from where it backed off the last berth, ahead
// round on to its course, across, round on to the line of the next berth and in to it, bow first, slowing to a
// stop (one easing over the whole run); alongside a while; then astern, out the way it came, its stern swinging a
// little over half of the way round toward home as it goes (one easing). Its heading is always the way its run
// bends: it only ever turns under way, never on the spot, and never sweeps over the pier or the jetty.
// (Each run a path made once, its corners rounded: a boat's turning circle.)
interface Run { path: Path; astern: boolean }
const BERTH_SWING = 0.55, BOAT_TURN = 12, BOAT_TURN_ASTERN = 7, BERTH_OFF = 9;
const runs = new Map<Shuttle, Run[]>();
function runsOf(s: Shuttle, b: Berths): Run[] {
  let r = runs.get(s);
  if (r) return r;
  const dir = (a: number) => ({ x: Math.cos(a), y: Math.sin(a) });
  const short = (a: number, c: number) => Math.atan2(Math.sin(c - a), Math.cos(c - a));
  const add = (p: Pt, v: { x: number; y: number }, k: number): Pt => ({ x: p.x + v.x * k, y: p.y + v.y * k });
  const cx = s.to.x - s.from.x, cy = s.to.y - s.from.y, cl = Math.hypot(cx, cy), across = { x: cx / cl, y: cy / cl };
  // Each end: where it lies alongside and which way it faces there; how far round toward home its stern swings as
  // it backs off, and where that leaves it.
  const ends = [
    { r: s.from, yaw: b.from, away: across },
    { r: s.to, yaw: b.to, away: { x: -across.x, y: -across.y } },
  ].map((e) => {
    const face = dir(e.yaw), berth = add(e.r, face, b.reach);
    const swung = e.yaw + short(e.yaw, Math.atan2(e.away.y, e.away.x)) * BERTH_SWING;
    return { ...e, face, berth, swung, off: add(e.r, dir(swung + Math.PI), BERTH_OFF) };
  });
  type End = (typeof ends)[number];
  // Astern off an end: straight out the way it came in, its stern swinging round on to the way it leaves.
  const astern = (e: End): Run => ({ path: roundPath([e.berth, e.r, e.off], false, 0, BOAT_TURN_ASTERN), astern: true });
  // Ahead from there, round on to a course across, and round on to the line of the other end's berth and in.
  const ahead = (e: End, f: End): Run => ({
    path: roundPath([e.off, add(e.off, dir(e.swung), BOAT_TURN * 1.2), add(f.r, f.face, -BOAT_TURN * 1.2), f.r, f.berth], false, 0, BOAT_TURN),
    astern: false,
  });
  r = [ahead(ends[0], ends[1]), astern(ends[1]), ahead(ends[1], ends[0]), astern(ends[0])];
  runs.set(s, r);
  return r;
}
function runInto(r: Run, d: number, o: Place) {
  alongInto(r.path, Math.min(r.path.length, Math.max(0, d)), o);
  if (r.astern) o.yaw += Math.PI;
}
const BERTH_ASTERN = 7;
function berthInto(s: Shuttle, b: Berths, seconds: number, o: Shuttling): Shuttling {
  const [outRun, offTo, backRun, offFrom] = runsOf(s, b);
  const half = s.period / 2, run = Math.max(1, half - b.dwell - BERTH_ASTERN);
  const t = ((((seconds + s.offset) % s.period) + s.period) % s.period);
  const out = t < half;
  const r = out ? t : t - half;
  const ahead = out ? outRun : backRun, astern = out ? offTo : offFrom;
  o.speed = 0;
  if (r < run) {
    const x = r / run;
    runInto(ahead, smooth(x) * ahead.path.length, o);
    o.speed = (6 * x * (1 - x) * ahead.path.length) / run;
  } else if (r < run + b.dwell) runInto(ahead, ahead.path.length, o);
  else {
    const x = (r - run - b.dwell) / BERTH_ASTERN;
    runInto(astern, smooth(x) * astern.path.length, o);
  }
  o.face = o.yaw;
  o.out = out;
  o.walked = 0;
  return o;
}
// How much of a yard forklift's load is on its forks, `seconds` into its shuttle (0 to 1): taken up at the doors as
// it stands there, at the start of its way out, and set down at the trailer, at the start of its way back; each
// over LOAD_FADE seconds while it stands still, never in a single frame. (Its waits at the ends are longer.)
const LOAD_FADE = 0.6;
export function forkLoadAt(s: Shuttle, seconds: number): number {
  const P = s.period, tp = ((((seconds + s.offset) % P) + P) % P), F = LOAD_FADE;
  const on = (d: number) => smooth((d + F / 2) / F);
  return on(tp) * (1 - on(tp - P / 2)) + on(tp - P);
}
export function shuttleAt(s: Shuttle, seconds: number): { at: Pt; heading: Heading; yaw: number; out: boolean } {
  const o = shuttleInto(s, seconds, { x: 0, y: 0, yaw: 0, face: 0, out: true, speed: 0, walked: 0 });
  return { at: { x: o.x, y: o.y }, heading: headingOfYaw(o.yaw), yaw: o.yaw, out: o.out };
}

// Clouds drifting over the world at a height, their shadows on the ground.
export const CLOUDS = [
  { x: 100, y: 520, size: 1.2, speed: 2.4 },
  { x: 420, y: 760, size: 0.9, speed: 1.8 },
  { x: 640, y: 420, size: 1.4, speed: 2.1 },
  { x: 900, y: 220, size: 1.1, speed: 1.6 },
  { x: 260, y: 240, size: 1.0, speed: 2.0 },
];
export const CLOUD_HEIGHT = 80;
export function cloudAt(i: number, seconds: number): Pt {
  const c = CLOUDS[i];
  const span = 1900; // from out of sight in the west to out of sight in the east
  const x = ((((c.x + 300 + c.speed * seconds) % span) + span) % span) - 300;
  return { x, y: c.y };
}

// Labels over places in the world.
export const PLACES: { x: number; y: number; z: number; name: string; where?: string }[] = [
  { x: 225, y: 580, z: 26, name: 'Your office' },
  { x: 446, y: 704, z: 14, name: 'Home', where: 'Your yard' },
  { x: 660, y: 676, z: 20, name: 'Pickup', where: 'Fresno, CA' },
  { x: 750, y: 600, z: 10, name: 'The Sierra' },
  { x: 595, y: 268, z: 20, name: 'Delivery', where: 'Reno, NV' },
  { x: 433, y: 275, z: 72, name: 'The customer' },
  { x: 1070, y: 330, z: 34, name: 'The port' },
  { x: 1166, y: 584, z: 34, name: 'The pier' },
  { x: 800, y: 1020, z: 34, name: 'The airfield' },
  { x: 480, y: 1100, z: 8, name: 'The lake' },
  { x: 618, y: -128, z: 30, name: 'The fair' },
  { x: 430, y: -96, z: 28, name: 'The stadium' },
  { x: 842, y: -152, z: 36, name: 'The drive-in' },
];
