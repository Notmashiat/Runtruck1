// The miniature world on the landing page: one load's round trip, laid out
// as a small isometric country the camera flies across.
//
// Everything here is plain geometry, worked out once: boxes in world units
// (x runs right-down on screen, y left-down, z up), projected to the screen
// and drawn as SVG polygons by JourneyWorld.tsx. A box shows three faces
// (its top, its +y side on the left and its +x side on the right); the
// stylesheet colours each face by its material, so no colour is written here.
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

export const UNIT = 5; // screen pixels per world unit, at a zoom of 1
export const SIZE = 1000; // the world's width and depth, in world units
const COS = Math.cos(Math.PI / 6);

// All of the world a screen can ever show, whatever its size and wherever the truck is: a rectangle on the
// screen, so given across it (u = x - y) and down it (v = x + y). The drawing is exactly this big.
export const VIEW = { u0: -660, u1: 1340, v0: 170, v1: 2170 };
const inView = (x: number, y: number, pad = 0) => x - y > VIEW.u0 - pad && x - y < VIEW.u1 + pad && x + y > VIEW.v0 - pad && x + y < VIEW.v1 + pad;

// (`beam`: the light a headlamp throws on the road, seen only by night; `lamp`: a light that is lit.)
export type Mat =
  | 'ground' | 'white' | 'roof' | 'wine' | 'sun' | 'dark' | 'glass' | 'hill' | 'pallet' | 'pine' | 'panel' | 'beam' | 'lamp';
export type Flat = 'asphalt' | 'lane' | 'wheat' | 'soil' | 'pasture' | 'plaza' | 'rail' | 'shadow' | 'water' | 'foam' | 'sand' | 'glow';
export type Side = 't' | 'l' | 'r';

export interface Pt { x: number; y: number }
export interface Face { mat: Mat; side: Side; points: string }
export interface Patch { kind: Flat; points: string }
// (`on`: a box that stands on another, wider one is drawn with it, after it: see standing.)
export interface Box { x: number; y: number; z: number; w: number; d: number; h: number; mat: Mat; top?: Mat; on?: { base: Box; at: Pt; order: number }; nature?: boolean }

// World to screen, before the world's own offset.
export const iso = (x: number, y: number, z = 0): Pt => ({ x: (x - y) * COS * UNIT, y: ((x + y) / 2 - z) * UNIT });

const r1 = (n: number) => Math.round(n * 10) / 10;
const pts = (corners: [number, number, number][]) => corners.map(([x, y, z]) => {
  const p = iso(x, y, z);
  return `${r1(p.x)},${r1(p.y)}`;
}).join(' ');
// A round patch on the ground (a pool of light under a lamp).
const disc = (x: number, y: number, r: number, z = 0.05) => pts(Array.from({ length: 12 }, (_, i): [number, number, number] => [x + r * Math.cos((i * Math.PI) / 6), y + r * Math.sin((i * Math.PI) / 6), z]));
const rect = (x: number, y: number, w: number, d: number, z = 0) => pts([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]]);

function faces(b: Box): Face[] {
  const { x, y, z, w, d, h } = b;
  const x1 = x + w, y1 = y + d, z1 = z + h;
  const out: Face[] = [];
  if (h > 0) {
    out.push({ mat: b.mat, side: 'l', points: pts([[x, y1, z], [x1, y1, z], [x1, y1, z1], [x, y1, z1]]) });
    out.push({ mat: b.mat, side: 'r', points: pts([[x1, y, z], [x1, y1, z], [x1, y1, z1], [x1, y, z1]]) });
  }
  out.push({ mat: b.top ?? b.mat, side: 't', points: pts([[x, y, z1], [x1, y, z1], [x1, y1, z1], [x, y1, z1]]) });
  return out;
}

// Painter's order: further boxes (smaller x + y) first, higher ones later.
const depth = (b: Box) => (b.on ? b.on.at.x + b.on.at.y + b.on.order : b.x + b.w / 2 + b.y + b.d / 2 + b.z * 0.01);
// Things standing on a wide base (the tiers of a mountain, the trees on them) are nearer the viewer than the
// base's middle says, so the base would be painted over them: they are drawn with the base instead, tiers
// first from the bottom up, then what stands on them from the back to the front.
function standing(base: Box, tiers: Box[], things: Box[] = []): Box[] {
  const at = { x: base.x + base.w / 2, y: base.y + base.d / 2 };
  return [
    base,
    ...tiers.map((b) => ({ ...b, on: { base, at, order: 0.001 * b.z } })),
    ...things.map((b) => ({ ...b, on: { base, at, order: 1 + 0.0001 * (b.x + b.y) + 0.000001 * b.z } })),
  ];
}
const drawOrder = (boxes: Box[]) => [...boxes].sort((a, b) => depth(a) - depth(b)).flatMap(faces);

// What stands in the world is drawn in bands of depth, back to front. A
// thing that moves is put into the band it is in, so it passes in front of
// what is behind it and behind what is in front.
export const BAND = 10;
export const bandOf = (x: number, y: number) => Math.max(0, Math.floor((x + y) / BAND));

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

export type Heading = 'x' | '-y' | 'y' | '-x';
const headingOf = (a: Pt, b: Pt): Heading => (b.x > a.x ? 'x' : b.x < a.x ? '-x' : b.y > a.y ? 'y' : '-y');
const BACK: Record<Heading, Heading> = { x: '-x', '-x': 'x', y: '-y', '-y': 'y' };

// A path along a road: its corners and how far along each one is. A loop
// comes back to its first corner.
export interface Path { points: Pt[]; at: number[]; length: number; loop: boolean }
function path(points: Pt[], loop = false): Path {
  const all = loop ? [...points, points[0]] : points;
  const at = [0];
  for (let i = 1; i < all.length; i++) at.push(at[i - 1] + Math.abs(all[i].x - all[i - 1].x) + Math.abs(all[i].y - all[i - 1].y));
  return { points: all, at, length: at[at.length - 1], loop };
}

// Where on a path a distance falls, and which way it runs there (or the
// other way, for something driving it backwards). Round a loop, distances
// wrap; along a road that ends, they stop at the ends.
export function along(route: Path, distance: number, backwards = false): { at: Pt; heading: Heading } {
  const d = route.loop ? ((distance % route.length) + route.length) % route.length : Math.min(Math.max(distance, 0), route.length);
  let i = 1;
  while (i < route.at.length - 1 && route.at[i] < d) i++;
  const a = route.points[i - 1], b = route.points[i];
  const span = route.at[i] - route.at[i - 1] || 1;
  const t = (d - route.at[i - 1]) / span;
  const heading = headingOf(a, b);
  return { at: { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }, heading: backwards ? BACK[heading] : heading };
}

// How far along a path its nearest point to `p` is.
export function distanceTo(route: Path, p: Pt): number {
  let best = Infinity, at = 0;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i];
    const len = route.at[i] - route.at[i - 1];
    const t = len ? clamp01(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len)) : 0;
    const q = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    const dist = Math.hypot(q.x - p.x, q.y - p.y);
    if (dist < best) { best = dist; at = route.at[i - 1] + t * len; }
  }
  return at;
}

// Roads keep to the right: a lane is the centre line moved to the right of
// the way it runs, by `by`, meeting itself at the corners.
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
  [P(300, 244), P(530, 244)],
  [P(1050, 330), P(1050, 584), P(1100, 584)], // the coast road, to the beach and the pier
  [P(566, 1040), P(700, 1040)], // the lake, and the airfield
  [P(300, -40), P(790, -40)], // past the stadium and the fair to the drive-in
];
// Every road, by its centre line (for what runs along them all: the lights behind the page's opening).
export const ROADS: { points: Pt[]; loop: boolean }[] = [{ points: LOOP, loop: true }, ...SPURS.map((points) => ({ points, loop: false }))];
const HALF = 6; // half a road's width
const LANE_BY = 3;

// Your truck's lane, once round the loop from the yard.
export const OUR_LANE = path(lane(LOOP, LANE_BY, true), true);
// The oncoming lane round the loop, and both lanes of each road off it.
export const ONCOMING = path(lane(reversed(LOOP), LANE_BY, true), true);
export const SPUR_LANES: Path[] = SPURS.slice(0, 4).flatMap((s) => [path(lane(s, LANE_BY, false)), path(lane(reversed(s), LANE_BY, false))]);
export const ROUTE_LENGTH = OUR_LANE.length;
export const onRoute = (distance: number) => along({ ...OUR_LANE, loop: false }, distance);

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
  distanceTo(OUR_LANE, P(300, 634)),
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
const PICKUP = distanceTo(OUR_LANE, P(688, 740));
type Kind = 'rest' | 'back' | 'couple' | 'drive' | 'load' | 'unload';
interface Phase { kind: Kind; units: number; from: number; to: number; start: number }
const [HOME, , OUT, HILLS, DROP, TOWN, HOME_AGAIN] = TRUCK_AT;
const stand = (kind: Kind, units: number, at: number) => ({ kind, units, from: at, to: at });
const drive = (from: number, to: number) => ({ kind: 'drive' as Kind, units: Math.abs(to - from) + RAMP, from, to });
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
export function journeyAt(units: number): Moment {
  const u = Math.min(UNITS, Math.max(0, units));
  const ph = phaseAt(u);
  const x = u - ph.start, k = clamp01(x / ph.units);
  let tractor = ph.from;
  if (ph.kind === 'drive') {
    // Up to speed over RAMP units, a unit of road a unit from there, and down to a stop over RAMP: its speed
    // rises and falls in an S, so it neither jerks away nor stops dead.
    const len = Math.abs(ph.to - ph.from);
    const ramp = (r: number) => { const t = r / RAMP; return RAMP * (t * t * t - (t * t * t * t) / 2); };
    const gone = x < RAMP ? ramp(x) : x > ph.units - RAMP ? len - ramp(ph.units - x) : x - RAMP / 2;
    tractor = ph.from + Math.sign(ph.to - ph.from) * Math.min(len, Math.max(0, gone));
  } else if (ph.kind === 'back') tractor = lerp(ph.from, ph.to, k * k * (3 - 2 * k));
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
export function tagOf(m: Moment, aboard = aboardAt(m)): string {
  if (m.state === 'alone') return 'Your truck';
  if (m.state === 'coupling') return 'Coupling up';
  const counting = aboard !== aboardAt(m);
  if (m.state === 'unloading' || (counting && m.unloaded > 0)) return `Unloading · ${aboard} to go`;
  if (m.state === 'loading' || counting) return `Loading ${aboard} of ${PALLETS} pallets`;
  if (m.state === 'loaded') return `Loaded · ${m.miles} of ${MILES} mi`;
  if (m.state === 'empty') return 'Hooked up · empty';
  return m.state === 'home' ? 'Home · paid' : 'Delivered · heading home';
}
// The most of the journey the scene goes through in a second, in units: the truck's top speed on the road,
// however fast the page is scrolled.
export const CRUISE = 230;
// Sent to a stop by a button, each leg takes this long, in seconds.
export const LEG_SECONDS = [0.8, 2.8, 4.6, 4.2, 2, 3];
// Where the forklifts that load and unload your trailer run: from the dock to the trailer's side.
export const LOADERS: Record<'pickup' | 'drop', { from: Pt; to: Pt; trips: number }> = {
  pickup: { from: P(681, 708), to: P(681, 737), trips: 3 },
  drop: { from: P(604, 306), to: P(604, 322), trips: 3 },
};
// Your freight on the ground, a stack a trip: waiting by the cold store until the forklift takes it, and set
// down at the dock in Reno as it comes off. How many are standing at each place follows from the moment.
export const FREIGHT: Record<'pickup' | 'drop', Pt[]> = {
  pickup: [P(686, 705.5), P(690.5, 705.5), P(695, 705.5)],
  drop: [P(616.5, 305), P(621, 305), P(625.5, 305)],
};
export function freightAt(m: Moment): { pickup: number; drop: number } {
  const n = LOADERS.pickup.trips, d = LOADERS.drop.trips;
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
const headings: Heading[] = ['x', '-y', 'y', '-x'];
// A model's boxes in an exact order to paint them in. Two boxes that stand apart along an axis have a
// certain order: the one further back along the ground, or lower, is painted first (where they stand apart
// along two axes that disagree, neither is ever in front of the other on screen, so either order will do).
// Each box is painted once everything that must come before it has been; among those ready, the furthest
// back first. (Sorting by a box's middle, which the world's drawing does, gets a long box and a short one on
// top of it wrong from two of the four sides.)
export function exactOrder(boxes: Box[]): Box[] {
  const n = boxes.length, EPS = 1e-6;
  const after: number[][] = boxes.map(() => []);
  const waiting = boxes.map(() => 0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = boxes[i], b = boxes[j];
    // -1: a is behind b along that axis; 1: in front of it; 0: they overlap along it.
    const apart = (a0: number, a1: number, b0: number, b1: number) => (a1 <= b0 + EPS ? -1 : b1 <= a0 + EPS ? 1 : 0);
    const ways = [apart(a.x, a.x + a.w, b.x, b.x + b.w), apart(a.y, a.y + a.d, b.y, b.y + b.d), apart(a.z, a.z + a.h, b.z, b.z + b.h)].filter((w) => w !== 0);
    if (ways.length > 1 && ways.some((w) => w !== ways[0])) continue;
    const aFirst = ways.length ? ways[0] < 0 : depth(a) <= depth(b);
    after[aFirst ? i : j].push(aFirst ? j : i);
    waiting[aFirst ? j : i]++;
  }
  const out: Box[] = [], done = boxes.map(() => false);
  while (out.length < n) {
    let next = -1;
    for (let i = 0; i < n; i++) if (!done[i] && waiting[i] === 0 && (next < 0 || depth(boxes[i]) < depth(boxes[next]))) next = i;
    // (A ring of boxes each behind the next cannot be drawn rightly in any order: take the furthest back.)
    if (next < 0) for (let i = 0; i < n; i++) if (!done[i] && (next < 0 || depth(boxes[i]) < depth(boxes[next]))) next = i;
    done[next] = true;
    out.push(boxes[next]);
    after[next].forEach((j) => { waiting[j]--; });
  }
  return out;
}
const model = (boxes: Box[]) => Object.fromEntries(headings.map((h) => [h, exactOrder(turned(boxes, h)).flatMap(faces)])) as Record<Heading, Face[]>;
const placed = (boxes: Box[], x: number, y: number, heading: Heading): Box[] => turned(boxes, heading).map((b) => ({ ...b, x: b.x + x, y: b.y + y }));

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
export const TRACTOR = model(TRACTOR_BOXES);
export const TRAILER = model(TRAILER_BOXES);
// (How far ahead of the coupled rig's middle the tractor's turning point is.)
export const RIG_MID = HITCH / 2;
const moved = (boxes: Box[], dx: number) => boxes.map((b) => ({ ...b, x: b.x + dx }));
export const COUPLED = model([...moved(TRAILER_BOXES, RIG_MID - HITCH), ...moved(TRACTOR_BOXES, RIG_MID)]);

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
export const TRAFFIC_MODELS = [model(car('white')), model(van('sun')), model(car('wine')), model(boxTruck), model(car('sun')), model(van('white'))];

// A forklift, and the pallet on its forks.
export const FORKLIFT = model([
  { x: -1.6, y: -1, z: 0.3, w: 2.6, d: 2, h: 1.7, mat: 'sun' },
  { x: -1.3, y: -0.8, z: 2, w: 1.4, d: 1.6, h: 1.5, mat: 'dark' },
  { x: 1, y: -0.9, z: 0.3, w: 0.3, d: 1.8, h: 3.8, mat: 'dark' },
  { x: 1.3, y: -0.7, z: 0.3, w: 1.7, d: 1.4, h: 0.2, mat: 'dark' },
]);
// A stack of freight on a pallet, standing on the ground.
export const STACK = model([{ x: -1.7, y: -1.7, z: 0, w: 3.4, d: 3.4, h: 0.4, mat: 'dark' }, { x: -1.5, y: -1.5, z: 0.4, w: 3, d: 3, h: 2, mat: 'pallet' }, { x: -1.5, y: -1.5, z: 2.4, w: 3, d: 3, h: 1.6, mat: 'pallet' }]);
export const LOAD_ON_FORKS = model([{ x: 1.4, y: -1, z: 0.5, w: 2, d: 2, h: 1.8, mat: 'pallet' }]);

// A person in a hi-vis vest.
export const PERSON = model([
  { x: -0.35, y: -0.35, z: 0, w: 0.7, d: 0.7, h: 1.6, mat: 'dark' },
  { x: -0.4, y: -0.45, z: 1.6, w: 0.8, d: 0.9, h: 1.2, mat: 'sun' },
  { x: -0.3, y: -0.3, z: 2.8, w: 0.6, d: 0.6, h: 0.6, mat: 'roof' },
]);

// A goods train: a locomotive and six wagons, facing +x, its front at 0.
const WAGONS: Mat[] = ['sun', 'white', 'wine', 'white', 'sun', 'wine'];
export const TRAIN_LENGTH = 16 + WAGONS.length * 15;
export const TRAIN = drawOrder([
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
const TRAIN_SPEED = 26;
export function trainAt(seconds: number): { x: number; fade: number } {
  const run = RAIL_TO - RAIL_FROM + TRAIN_LENGTH + 100;
  const x = RAIL_FROM + ((seconds * TRAIN_SPEED) % run);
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
const sailboat = (x: number, y: number, sail: Mat): Box[] => [
  B(x - 4, y - 1.5, 0, 8, 3, 1.4, 'white'), B(x - 0.3, y - 0.3, 1.4, 0.6, 0.6, 9.5, 'dark'), B(x + 0.4, y - 0.2, 2.8, 3.8, 0.4, 7, sail),
];
export const FERRY = model([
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
export function coastAt(y: number): number {
  if (y <= COAST[0].y) return COAST[0].x;
  for (let i = 1; i < COAST.length; i++) {
    if (y <= COAST[i].y) return lerp(COAST[i - 1].x, COAST[i].x, (y - COAST[i - 1].y) / (COAST[i].y - COAST[i - 1].y));
  }
  return COAST[COAST.length - 1].x;
}
// A pond or a lake: a rounded shape about a centre, never quite a circle.
function pond(cx: number, cy: number, rx: number, ry: number, wobble: number[]): string {
  return pts(wobble.map((k, i): [number, number, number] => {
    const a = (i / wobble.length) * Math.PI * 2;
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, 0.02];
  }));
}

// — the world —

interface World {
  ground: Face[];
  flats: Patch[];
  bands: Face[][]; // what stands, in bands of depth, each back to front
  // What stands just in front of a road or a path something moves along,
  // drawn again over the moving things so they pass behind it.
  // What stands near enough in front of a road to hide what drives on it, band by band, to be drawn again over
  // the things that move: in runs, in the order they are painted, each all nature or all built.
  occluders: { wild: boolean; faces: Face[] }[][];
  // The same standing world without what grows and the hills: what is behind the page's opening.
  built: Face[][];
  // The shadows nature casts (the ground's other shadows are among `flats`).
  wildShadows: Patch[];
  // Where on the ground each band's occluders stand ([x0, y0, x1, y1]), to tell whether one is near a thing that moves.
  occluderLots: [number, number, number, number][][];
  turbines: Pt[];
  minX: number; minY: number; width: number; height: number;
}

// (What grows, and the hills, are marked as nature: behind the page's opening the world is shown without them.)
const grown = (boxes: Box[]): Box[] => boxes.map((b) => ({ ...b, nature: true }));
const tree = (x: number, y: number, s = 1): Box[] => grown([
  { x: x - 0.6, y: y - 0.6, z: 0, w: 1.2, d: 1.2, h: 2.5 * s, mat: 'pallet' },
  { x: x - 2.6 * s, y: y - 2.6 * s, z: 2.5 * s, w: 5.2 * s, d: 5.2 * s, h: 3.4 * s, mat: 'sun' },
  { x: x - 1.6 * s, y: y - 1.6 * s, z: 5.9 * s, w: 3.2 * s, d: 3.2 * s, h: 2.6 * s, mat: 'sun' },
]);
// A pine: a trunk and three tiers, each narrower than the one below.
const pine = (x: number, y: number, s = 1, z = 0): Box[] => grown([
  { x: x - 0.4 * s, y: y - 0.4 * s, z, w: 0.8 * s, d: 0.8 * s, h: 1.6 * s, mat: 'pallet' },
  { x: x - 2.6 * s, y: y - 2.6 * s, z: z + 1.6 * s, w: 5.2 * s, d: 5.2 * s, h: 2.6 * s, mat: 'pine' },
  { x: x - 1.8 * s, y: y - 1.8 * s, z: z + 4.2 * s, w: 3.6 * s, d: 3.6 * s, h: 2.6 * s, mat: 'pine' },
  { x: x - 1 * s, y: y - 1 * s, z: z + 6.8 * s, w: 2 * s, d: 2 * s, h: 2.4 * s, mat: 'pine' },
]);
const orchardTree = (x: number, y: number): Box[] => grown([
  { x: x - 0.5, y: y - 0.5, z: 0, w: 1, d: 1, h: 1.6, mat: 'pallet' },
  { x: x - 2.2, y: y - 2.2, z: 1.6, w: 4.4, d: 4.4, h: 3.4, mat: 'sun' },
]);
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
  return [...out, ...standing(base, [], roof).slice(1)];
}
const house = (x: number, y: number, roof: Mat): Box[] => [B(x, y, 0, 12, 10, 6, 'white'), B(x - 0.6, y - 0.6, 6, 13.2, 11.2, 2.6, roof)];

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

export function buildWorld(): World {
  const boxes: Box[] = [];
  const add = (...bs: Box[]) => boxes.push(...bs);
  const flats: Patch[] = [];
  const turbines: Pt[] = [];

  // Your office, by the corner of the loop.
  add(...building(205, 566, 40, 28, 18, 6));
  add(B(212, 576, 18, 22, 3, 5, 'wine'), B(212, 579, 18, 22, 0.4, 1, 'sun'), B(220, 594.4, 0, 10, 3, 5.5, 'sun'));
  add(...building(252, 578, 22, 18, 9, 9));
  add(B(210, 606, 0, 6, 3.4, 2.6, 'wine'), B(220, 606, 0, 6, 3.4, 2.6, 'sun'), B(230, 606, 0, 6, 3.4, 2.6, 'white'), B(250, 606, 0, 6, 3.4, 2.6, 'white'));
  flats.push({ kind: 'plaza', points: rect(200, 600, 80, 16) });
  add(...tree(192, 560), ...tree(196, 600, 0.8), ...tree(284, 566), ...tree(286, 600, 0.9));

  // The yard: the fleet, the fuel island and the shop. Home.
  flats.push({ kind: 'plaza', points: rect(310, 652, 200, 80) });
  add(B(310, 653, 0, 120, 0.8, 2, 'white'), B(450, 653, 0, 60, 0.8, 2, 'white'));
  [330, 346, 362, 378].forEach((x) => add(...placed(RIG, x, 690, '-y')));
  // (Painted bays for the fleet, and light under the fuel island's canopy and at the shop's door.)
  [322, 338, 354, 370, 386].forEach((x) => flats.push({ kind: 'lane', points: rect(x - 0.2, 672, 0.4, 34, 0.04) }));
  flats.push({ kind: 'glow', points: rect(403, 663, 30, 24, 0.05) }, { kind: 'glow', points: rect(409, 668, 18, 14, 0.05) }, { kind: 'glow', points: rect(460, 698.6, 20, 9, 0.05) });
  add(B(469, 698.4, 8.6, 2, 0.5, 0.5, 'lamp'));
  [[404, 664], [432, 664], [404, 686], [432, 686]].forEach(([x, y]) => add(B(x, y, 0, 1.2, 1.2, 9, 'white')));
  add(B(410, 670, 0, 2, 3, 4, 'white'), B(426, 670, 0, 2, 3, 4, 'white'), B(410, 680, 0, 2, 3, 4, 'white'), B(426, 680, 0, 2, 3, 4, 'white'));
  add(B(401, 661, 9, 34, 28, 2, 'wine', 'sun'));
  add(...building(452, 664, 46, 34, 12, 20), B(462, 698, 0, 16, 0.4, 8, 'dark'));
  add(...tree(322, 720, 0.8), ...tree(490, 724), ...tree(516, 668, 0.9));

  // The cold store in Fresno, a reefer at its door, and the farm around it.
  add(...building(636, 652, 48, 50, 14, 20));
  [642, 652, 662, 672].forEach((x) => {
    add(B(x, 702, 0, 6, 0.4, 7, 'dark'), B(x + 2.4, 702.4, 7.6, 1.2, 0.5, 0.5, 'lamp'));
    flats.push({ kind: 'glow', points: rect(x - 1, 702.6, 8, 8, 0.05) });
  });
  add(B(646, 662, 14, 8, 6, 3, 'roof'), B(664, 662, 14, 8, 6, 3, 'roof'));
  add(...placed(RIG, 655, 715, 'y'));
  add(B(540, 700, 0, 18, 14, 8, 'wine', 'roof'), B(562, 702, 0, 6, 6, 16, 'white', 'roof'));
  for (let x = 430; x <= 596; x += 12) for (let y = 766; y <= 852; y += 12) add(...orchardTree(x, y));
  flats.push(...field(10, 700, 280, 160, ['wheat', 'soil'], 'x', 10));
  flats.push(...field(640, 760, 350, 100, ['wheat', 'pasture', 'wheat', 'soil'], 'y', 12));
  flats.push(...field(10, 900, 600, 90, ['pasture', 'wheat'], 'y', 14));
  flats.push(...field(630, 900, 360, 90, ['soil', 'wheat'], 'x', 9));

  // The mountains: two massifs with snow on top, the switchbacks between.
  // Each tier is forested along its two seen edges; the top is snow.
  const massif = (tiers: [number, number, number, number][], z0 = 0) => {
    let z = z0;
    const slabs: Box[] = [], pines: Box[] = [];
    tiers.forEach(([x, y, w, d], i) => {
      const top = i === tiers.length - 1;
      const h = top ? 9 : 12;
      slabs.push(B(x, y, z, w, d, h, top ? 'white' : 'hill'));
      z += h;
      const next = tiers[i + 1];
      if (top || !next) return;
      for (let px = x + 5; px < x + w - 4; px += 9) pines.push(...pine(px, y + d - 4, 0.8, z));
      for (let py = y + 5; py < y + d - 8; py += 9) pines.push(...pine(x + w - 4, py, 0.8, z));
    });
    add(...standing(slabs[0], slabs.slice(1), pines));
  };
  massif([[598, 430, 92, 180], [606, 444, 68, 140], [616, 462, 44, 100], [626, 480, 24, 60], [631, 494, 13, 30]]);
  massif([[806, 430, 120, 300], [816, 452, 92, 246], [830, 484, 62, 180], [842, 516, 38, 110], [852, 544, 18, 54]]);
  massif([[704, 360, 76, 80], [714, 372, 52, 54], [726, 384, 26, 28]]);
  turbines.push(P(952, 452), P(968, 520), P(950, 590), P(972, 660));
  turbines.forEach((t) => add(B(t.x - 1, t.y - 1, 0, 2, 2, 26, 'white'), B(t.x - 1.6, t.y - 2, 26, 3.2, 4, 2.4, 'white')));

  // Reno: the distribution centre, two rigs at its docks, the solar farm.
  add(...building(550, 236, 90, 64, 15, 30));
  for (let x = 556; x < 636; x += 13) {
    add(B(x, 300, 0, 7, 0.4, 7.5, 'dark'), B(x + 3, 304.4, 8.6, 1, 0.3, 0.5, 'lamp'));
    flats.push({ kind: 'glow', points: rect(x - 1, 300.6, 9, 9, 0.05) });
  }
  add(B(552, 300.4, 8.5, 86, 4, 0.8, 'sun'));
  add(...placed(RIG, 572, 313, 'y'), ...placed(RIG, 598, 313, 'y'));
  add(B(604, 302, 0, 4, 4, 2.4, 'pallet'), B(604, 302, 2.4, 4, 4, 2.4, 'pallet'), B(610, 302, 0, 4, 4, 2.4, 'pallet'));
  for (let y = 206; y < 300; y += 12) add(B(662, y, 1, 104, 6, 1.2, 'panel'));

  // Downtown: the customer's tower with its burgundy crown, and its neighbours.
  add(...building(420, 262, 26, 26, 64, 6, 'wine'));
  add(...building(456, 268, 22, 22, 40, 7), ...building(358, 270, 24, 22, 30, 7), ...building(470, 196, 24, 24, 52, 7));
  add(...building(366, 194, 24, 26, 46, 7), ...building(420, 190, 20, 20, 28, 7), ...building(496, 254, 18, 18, 22, 7));
  flats.push({ kind: 'plaza', points: rect(408, 252, 52, 44) });
  add(...tree(452, 300, 0.8), ...tree(412, 302, 0.8), ...tree(350, 300, 0.7));

  // The suburb west of the highway.
  for (let x = 130; x <= 270; x += 28) for (let y = 360; y <= 520; y += 32) {
    add(...house(x, y, (x + y) % 3 === 0 ? 'wine' : 'roof'));
    add(...tree(x + 18, y + 4, 0.7));
  }

  const keep: Rect[] = []; // ground kept clear of trees
  keep.push([360, 392, 80, 56], [326, 444, 250, 8], [468, 352, 8, 196]);
  // The city park, between downtown and the yard: a pond, a bandstand, paths and trees.
  flats.push({ kind: 'pasture', points: rect(326, 352, 250, 196, 0.02) }, { kind: 'water', points: pond(400, 420, 38, 26, [1, 0.9, 1.08, 0.94, 1, 1.06, 0.9, 1.03]) });
  flats.push({ kind: 'plaza', points: rect(326, 446, 250, 4, 0.03) }, { kind: 'plaza', points: rect(470, 352, 4, 196, 0.03) });
  // (The bandstand goes with the park's trees: behind the page's opening it is not shown.)
  add(...grown([B(458, 432, 0, 12, 12, 1, 'white'), B(459, 433, 1, 1, 1, 5, 'white'), B(468, 433, 1, 1, 1, 5, 'white'), B(459, 442, 1, 1, 1, 5, 'white'), B(468, 442, 1, 1, 1, 5, 'white'), B(457, 431, 6, 14, 14, 1.6, 'wine'), B(461, 435, 7.6, 6, 6, 1.4, 'glass')]));
  add(B(396, 414, 0, 2.2, 2.2, 1.2, 'white'), B(397.6, 414.8, 1.2, 0.6, 0.6, 1.5, 'white'), B(350, 480, 0, 10, 3, 2.4, 'pallet'), B(352, 500, 0, 3, 3, 5, 'glass'), B(349.5, 497.5, 5, 8, 8, 0.8, 'wine'));

  // — beyond the square: what the camera sees as it follows the truck out to the edges —
  const rand2 = seeded(7741);
  const pick = <T,>(list: T[]) => list[Math.floor(rand2() * list.length)];
  const ground2 = (kind: Flat, x: number, y: number, w: number, d: number) => { flats.push({ kind, points: rect(x, y, w, d, 0.02) }); keep.push([x, y, w, d]); };

  // East: the sea, a few waves on it.
  flats.push({ kind: 'water', points: pts([...COAST.map((c): [number, number, number] => [c.x, c.y, 0.02]), [2300, 1400, 0.02], [2300, -700, 0.02]]) });
  for (let i = 0; i < 150; i++) {
    const y = -420 + rand2() * 1700, x = coastAt(y) + 14 + rand2() * 560;
    if (inView(x, y)) flats.push({ kind: 'foam', points: rect(x, y, 6 + rand2() * 10, 0.7, 0.03) });
  }

  // The container port, where the road east ends: stacks, three gantry cranes and a ship alongside.
  ground2('plaza', 1008, 236, 82, 188);
  const CRATES: Mat[] = ['wine', 'sun', 'pallet', 'panel', 'white', 'glass'];
  [246, 254, 262, 270, 278, 364, 372, 380, 388, 396, 404].forEach((y) => [1014, 1028, 1042].forEach((x) => {
    const high = Math.floor(rand2() * 4);
    for (let i = 0; i < high; i++) add(B(x, y, i * 4.2, 12, 5, 4.2, pick(CRATES)));
  }));
  [244, 288, 384].forEach((y) => add(
    B(1066, y, 0, 2, 2, 24, 'wine'), B(1084, y, 0, 2, 2, 24, 'wine'), B(1066, y + 10, 0, 2, 2, 24, 'wine'), B(1084, y + 10, 0, 2, 2, 24, 'wine'),
    B(1058, y + 2, 24, 58, 8, 2.4, 'wine', 'sun'), B(1098, y + 4, 19.6, 5, 4, 4.4, 'white'), B(1072, y + 3, 26.4, 6, 6, 4, 'white', 'roof'),
  ));
  add(...building(1014, 296, 28, 22, 10, 20), B(1056, 300, 0, 8, 6, 5, 'white', 'roof'));
  add(B(1096, 250, 0, 20, 112, 5, 'dark'), B(1096, 250, 5, 20, 112, 0.8, 'wine'), B(1098, 338, 5.8, 16, 18, 12, 'white'), B(1099, 339, 17.8, 14, 4, 3, 'glass'), B(1103, 348, 17.8, 6, 6, 6, 'wine'));
  for (let y = 256; y <= 320; y += 13) [1098, 1107].forEach((x) => {
    const high = 1 + Math.floor(rand2() * 3);
    for (let i = 0; i < high; i++) add(B(x, y, 5.8 + i * 4, 8, 12, 4, pick(CRATES)));
  });
  add(B(1124, 384, 0, 10, 5, 2, 'wine'), B(1126, 385, 2, 4, 3, 2.4, 'white')); // a tug
  // The lighthouse on the point.
  add(B(1089, 441, 0, 14, 14, 2, 'roof'), B(1093, 445, 2, 6, 6, 5, 'white'), B(1093, 445, 7, 6, 6, 5, 'wine'), B(1093, 445, 12, 6, 6, 5, 'white'),
    B(1092.5, 444.5, 17, 7, 7, 1, 'dark'), B(1094, 446, 18, 4, 4, 3, 'glass'), B(1093.5, 445.5, 21, 5, 5, 1.2, 'wine'));

  // The beach: sand, huts, umbrellas; the pier with the big wheel at its end.
  flats.push({ kind: 'sand', points: rect(1100, 470, 20, 230, 0.03) }, { kind: 'sand', points: pts([[1120, 700, 0.03], [1070, 760, 0.03], [1056, 760, 0.03], [1100, 700, 0.03]]) });
  keep.push([1084, 466, 40, 300]);
  const BRIGHT: Mat[] = ['wine', 'glass', 'sun', 'pallet'];
  for (let y = 474, i = 0; y < 566; y += 13, i++) add(B(1086, y, 0, 7, 8, 5, BRIGHT[i % 4]), B(1085.5, y - 0.5, 5, 8, 9, 1.4, 'white'));
  for (let y = 482; y < 694; y += 15) {
    if (y > 570 && y < 600) continue;
    const x = 1106 + rand2() * 9, yy = y + rand2() * 6;
    add(B(x, yy, 0, 0.5, 0.5, 3, 'white'), B(x - 2, yy - 2, 3, 4.5, 4.5, 0.8, pick(BRIGHT)));
  }
  add(B(1100, 580, 0.3, 80, 8, 0.8, 'pallet'), B(1128, 581, 1.1, 6, 5, 4, 'wine', 'white'), B(1146, 584, 1.1, 5, 4, 3.4, 'glass', 'white'));
  for (let x = 1108; x < 1180; x += 12) add(B(x, 588, 0, 1, 1, 0.9, 'dark'));
  add(B(1165.5, 581.6, 1.1, 1, 1, 16, 'white'), B(1165.5, 586.4, 1.1, 1, 1, 16, 'white'), B(1164.8, 582, 16, 2.4, 5, 2.4, 'wine'));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    add(B(1166 + Math.cos(a) * 11.5 - 1.3, 583, 17.2 + Math.sin(a) * 11.5 - 1.3, 2.6, 2.6, 2.6, BRIGHT[i % 4]));
  }
  // A seaside row south of the pier.
  [[1066, 612, 'wine'], [1066, 632, 'pallet'], [1066, 652, 'glass'], [1066, 672, 'sun']].forEach(([x, y, roof]) => add(...house(x as number, y as number, roof as Mat)));

  // Out at sea: an island with a cabin, boats under sail, a liner, turbines, and a very large duck.
  flats.push({ kind: 'sand', points: pond(1265, 560, 30, 27, [1, 0.9, 1.05, 0.95, 1, 1.1, 0.92, 1, 0.96, 1.06]) });
  add(...standing(B(1250, 546, 0, 30, 28, 3, 'hill'), [], [B(1258, 553, 3, 10, 8, 5, 'pallet', 'wine'), ...pine(1255, 551, 0.9, 3), ...pine(1274, 566, 1.1, 3), ...pine(1272, 551, 0.8, 3)]), B(1232, 558, 0.2, 8, 3, 0.6, 'pallet'));
  add(...sailboat(1180, 640, 'sun'), ...sailboat(1215, 716, 'glass'), ...sailboat(1300, 430, 'sun'), ...sailboat(1168, 150, 'glass'), ...sailboat(1190, 830, 'pallet'), ...sailboat(1150, -10, 'sun'));
  add(B(1290, 236, 0, 18, 92, 4, 'white'), B(1292, 248, 4, 14, 66, 3, 'white'), B(1293.5, 256, 7, 11, 48, 3, 'white'), B(1306, 250, 5, 0.3, 62, 1.2, 'glass'), B(1304.5, 258, 8, 0.3, 44, 1.2, 'glass'), B(1296, 288, 10, 6, 8, 5, 'wine'), B(1296, 272, 10, 6, 8, 5, 'wine'));
  add(B(1170, 500, 0, 11, 11, 6, 'glass'), B(1176, 502.5, 6, 6.5, 6.5, 5.5, 'glass'), B(1182.5, 504.4, 7.6, 2.6, 2.6, 1.4, 'pallet'), B(1168, 503, 3, 2, 5, 3, 'glass'));
  [P(1200, 120), P(1252, 60), P(1312, 150)].forEach((t) => { turbines.push(t); add(B(t.x - 1, t.y - 1, 0, 2, 2, 26, 'white'), B(t.x - 1.6, t.y - 2, 26, 3.2, 4, 2.4, 'white'), B(t.x - 3, t.y - 3, 0, 6, 6, 1.2, 'glass')); });
  [P(1150, 470), P(1210, 590), P(1140, 760), P(1160, 300)].forEach((b) => add(B(b.x, b.y, 0, 1.2, 1.2, 1.8, 'pallet')));
  // The railway leaves the land on a causeway.
  flats.push({ kind: 'plaza', points: rect(1090, 874, 250, 12, 0.03) });
  for (let x = 1104; x < 1340; x += 26) add(B(x, 872, 0, 3, 16, 0.7, 'white'));

  // South: a lake with a pier, an island, boats and a swan; a campsite on its north shore.
  flats.push({ kind: 'water', points: pond(480, 1130, 96, 62, [1, 0.94, 1.06, 0.9, 1, 1.08, 0.95, 1.02, 0.9, 1.05, 0.97, 1.03]) });
  keep.push([378, 1062, 204, 136], [396, 1014, 180, 50]);
  add(B(470, 1120, 0, 16, 14, 1.5, 'hill'), ...tree(478, 1127, 0.8), B(450, 1062, 0.2, 4, 26, 0.7, 'pallet'), B(458, 1092, 0, 5, 2.4, 1, 'pallet'), B(506, 1146, 0, 2.4, 5, 1, 'wine'));
  add(B(526, 1112, 0, 2.2, 2.2, 1.2, 'white'), B(527.6, 1112.8, 1.2, 0.6, 0.6, 1.5, 'white'), B(440, 1150, 0, 2.2, 2.2, 1.2, 'white'), B(441.6, 1150.8, 1.2, 0.6, 0.6, 1.5, 'white'));
  const tent = (x: number, y: number, c: Mat) => add(B(x, y, 0, 6, 6, 1.6, c), B(x + 1, y + 1, 1.6, 4, 4, 1.4, c), B(x + 2.2, y + 2.2, 3, 1.6, 1.6, 1.2, c));
  tent(408, 1030, 'glass'); tent(424, 1042, 'wine'); tent(442, 1026, 'sun'); tent(498, 1036, 'pallet');
  add(B(433, 1054, 0, 1.6, 1.6, 1, 'glass'), B(431, 1056.4, 0, 5, 1, 0.8, 'pallet'), B(435.6, 1051, 0, 1, 5, 0.8, 'pallet'), ...placed(van('white'), 520, 1048, 'x'));
  add(B(540, 1020, 0, 14, 12, 6, 'pallet'), B(539, 1019, 6, 16, 14, 2.4, 'dark'), B(550, 1022, 8.4, 2, 2, 3, 'roof'));

  // The airfield: a runway, a terminal and its tower, hangars, and aircraft out on the apron.
  flats.push({ kind: 'asphalt', points: rect(690, 1090, 330, 24, 0.04) }, { kind: 'asphalt', points: rect(770, 1058, 12, 34, 0.04) }, { kind: 'plaza', points: rect(700, 1012, 200, 46) });
  keep.push([684, 1006, 340, 114]);
  for (let x = 704; x < 1010; x += 16) flats.push({ kind: 'lane', points: rect(x, 1101.6, 8, 0.8, 0.08) });
  [1093, 1097, 1105, 1109].forEach((y) => flats.push({ kind: 'lane', points: rect(694, y, 6, 1.6, 0.08) }, { kind: 'lane', points: rect(1010, y, 6, 1.6, 0.08) }));
  add(...building(706, 1014, 64, 14, 9, 20), B(790, 1016, 0, 7, 7, 24, 'white'), B(788, 1014, 24, 11, 11, 4, 'glass'), B(787.5, 1013.5, 28, 12, 12, 1, 'roof'));
  add(B(820, 1014, 0, 34, 22, 12, 'roof', 'white'), B(824, 1036, 0, 26, 0.4, 9, 'dark'), B(862, 1014, 0, 30, 22, 11, 'panel', 'white'), B(866, 1036, 0, 22, 0.4, 8, 'dark'));
  add(...placed(plane('wine'), 730, 1046, 'x'), ...placed(plane('glass'), 838, 1048, '-y'), ...placed(plane('sun'), 906, 1102, 'x'), ...placed(plane('pallet'), 874, 1050, 'y'));
  add(B(690, 1082, 0, 0.5, 0.5, 7, 'white'), B(690.5, 1082, 6, 4, 1, 1, 'pallet'));
  flats.push(...field(640, 1132, 330, 96, ['wheat', 'pasture', 'soil'], 'y', 13));
  keep.push([640, 1132, 330, 96]);

  // North: the stadium, lit for a match, with its car park.
  ground2('plaza', 330, -148, 40, 58);
  for (let x = 336; x <= 362; x += 9) for (let y = -142; y <= -100; y += 8) if (rand2() < 0.8) add(...placed(car(pick(['white', 'wine', 'sun', 'glass', 'panel'] as Mat[])), x, y, 'y'));
  ground2('pasture', 402, -124, 56, 56);
  [[402, -124, 56, 0.7], [402, -68.7, 56, 0.7], [402, -124, 0.7, 56], [457.3, -124, 0.7, 56], [429.6, -124, 0.7, 56]].forEach(([x, y, w, d]) => flats.push({ kind: 'lane', points: rect(x, y, w, d, 0.06) }));
  add(B(396, -138, 0, 68, 12, 11, 'white', 'roof'), B(398, -130, 0, 64, 5, 5, 'roof'), B(384, -126, 0, 12, 60, 11, 'white', 'roof'), B(394, -124, 0, 5, 56, 5, 'roof'));
  add(B(398, -66, 0, 64, 7, 4, 'white', 'roof'), B(460, -124, 0, 7, 56, 4, 'white', 'roof'), B(420, -146, 11, 20, 1.4, 7, 'dark'), B(422, -144.4, 12, 16, 0.3, 5, 'glass'));
  [[386, -146], [468, -146], [386, -58], [468, -58]].forEach(([x, y]) => add(B(x, y, 0, 1, 1, 22, 'white'), B(x - 1.5, y - 1.5, 22, 4, 4, 2, 'glass')));

  // The fair: the big top, a carousel, stalls, food trucks, and a balloon going up.
  ground2('pasture', 552, -176, 160, 124);
  add(B(596, -150, 0, 44, 44, 7, 'wine'), B(602, -144, 7, 32, 32, 5, 'white'), B(608, -138, 12, 20, 20, 4, 'wine'), B(614, -132, 16, 8, 8, 3, 'white'), B(617.5, -128.5, 19, 1, 1, 5, 'dark'), B(618, -128.4, 22.4, 3.4, 0.4, 1.6, 'glass'));
  add(B(566, -96, 0, 16, 16, 1, 'white'), B(573.5, -88.5, 1, 1, 1, 5, 'dark'), B(565, -97, 6, 18, 18, 1.6, 'glass'), B(570, -92, 7.6, 8, 8, 1.4, 'wine'));
  [[568, -94, 'white'], [578, -94, 'pallet'], [568, -84, 'pallet'], [578, -84, 'white']].forEach(([x, y, c]) => add(B(x as number, y as number, 1, 1.6, 2.6, 1.6, c as Mat)));
  add(B(660, -150, 0, 14, 14, 4, 'glass'), B(662, -148, 4, 10, 10, 3, 'white'), B(665, -145, 7, 4, 4, 2, 'glass'), B(684, -124, 0, 12, 12, 4, 'sun'), B(686, -122, 4, 8, 8, 3, 'white'), B(688.5, -119.5, 7, 3, 3, 2, 'sun'));
  add(...placed(van('glass'), 652, -70, 'x'), ...placed(van('wine'), 672, -66, 'x'), B(630, -76, 0, 8, 5, 3, 'pallet', 'white'), B(612, -74, 0, 6, 5, 3, 'wine', 'white'));
  add(B(700.5, -160.5, 18, 3, 3, 2, 'pallet'), B(697, -164, 24, 10, 10, 6, 'wine'), B(695.5, -165.5, 30, 13, 13, 7, 'glass'), B(697, -164, 37, 10, 10, 4, 'wine'), B(699, -162, 41, 6, 6, 2, 'glass'));

  // The drive-in: tonight's film on the screen, a field of cars watching.
  ground2('plaza', 792, -156, 104, 106);
  add(B(800, -152, 0, 2, 2, 6, 'dark'), B(884, -152, 0, 2, 2, 6, 'dark'), B(796, -153, 6, 92, 2.4, 24, 'white'), B(802, -150.6, 9, 80, 0.3, 18, 'glass'), B(838, -62, 0, 9, 7, 5, 'wine', 'roof'));
  for (let y = -116; y <= -70; y += 15) for (let x = 802; x <= 886; x += 10) if (rand2() < 0.78) add(...placed(car(pick(['white', 'wine', 'sun', 'panel', 'roof'] as Mat[])), x, y, '-y'));

  // Further north: a reservoir, an observatory on its hill, a radio mast.
  flats.push({ kind: 'water', points: pond(770, -330, 120, 58, [1, 0.92, 1.05, 0.96, 1.08, 0.9, 1, 1.04, 0.94, 1.02]) });
  keep.push([644, -394, 252, 128]);
  add(B(884, -322, 0, 10, 14, 5, 'pallet', 'dark'), B(880, -306, 0.2, 4, 18, 0.7, 'pallet'), ...sailboat(760, -330, 'glass'));
  add(...standing(B(500, -330, 0, 72, 66, 10, 'hill'), [B(510, -320, 10, 50, 46, 10, 'hill'), B(523, -309, 20, 24, 24, 7, 'white'), B(527, -305, 27, 16, 16, 4, 'white'), B(531, -301, 31, 8, 8, 2.4, 'white')], [B(534, -285.2, 21, 2, 0.4, 9, 'dark')]));
  for (let z = 0, i = 0; z < 48; z += 6, i++) add(B(918, -244, z, 2, 2, 6, i % 2 ? 'white' : 'wine'));
  add(B(917, -245, 48, 4, 4, 1, 'glass'));

  // West: a farm, with its elevator, barn, water tower and cows; a quarry further up.
  ground2('pasture', -150, 410, 140, 110);
  for (let i = 0; i < 4; i++) add(B(-58 + i * 10, 556, 0, 8, 8, 24, 'white', 'roof'));
  add(B(-60, 544, 0, 42, 10, 30, 'white', 'roof'), B(-74, 560, 0, 12, 4, 3, 'dark'), B(-108, 470, 0, 22, 16, 9, 'pallet'), B(-109, 469, 9, 24, 18, 3, 'dark'), B(-98, 486, 0, 6, 0.4, 6, 'white'));
  add(...house(-70, 478, 'wine'), B(-24, 524, 0, 1, 1, 12, 'dark'), B(-15, 524, 0, 1, 1, 12, 'dark'), B(-24, 533, 0, 1, 1, 12, 'dark'), B(-15, 533, 0, 1, 1, 12, 'dark'), B(-26, 522, 12, 14, 14, 7, 'white', 'roof'));
  for (let i = 0; i < 11; i++) {
    const x = -140 + rand2() * 118, y = 416 + rand2() * 46, along = rand2() < 0.5, c = pick(['white', 'dark', 'pallet'] as Mat[]);
    add(B(x, y, 0.6, along ? 3 : 1.4, along ? 1.4 : 3, 1.3, c), B(x + (along ? 2.8 : 0.3), y + (along ? 0.3 : 2.8), 1, 0.9, 0.9, 1.1, c));
  }
  add(...standing(B(-110, 262, 0, 96, 124, 5, 'roof'), [B(-100, 274, 5, 66, 96, 5, 'roof'), B(-90, 288, 10, 40, 64, 5, 'roof'), B(-78, 304, 15, 18, 30, 4, 'white')]));
  add(B(-2, 300, 0, 10, 8, 10, 'panel', 'roof'), B(8, 303, 6, 24, 2, 1, 'dark'), B(-40, 392, 0, 6, 4, 3, 'glass'), B(-36, 393.4, 3, 9, 1.2, 1.2, 'glass'), ...placed(boxTruck, -16, 396, 'x'));

  // The roads.
  const roadPaths: [Pt[], boolean][] = [[LOOP, true], ...SPURS.map((s): [Pt[], boolean] => [s, false])];
  roadPaths.forEach(([points, loop]) => roadRects(points, loop, HALF).forEach(([x, y, w, d]) => flats.push({ kind: 'asphalt', points: rect(x, y, w, d, 0.04) })));
  roadPaths.forEach(([points, loop]) => {
    const all = loop ? [...points, points[0]] : points;
    all.slice(1).forEach((b, i) => {
      const a = all[i];
      const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
      for (let s = 8; s < len - 8; s += 9) {
        const px = a.x + sx * s, py = a.y + sy * s;
        flats.push({ kind: 'lane', points: sx ? rect(px, py - 0.35, 4.5 * sx, 0.7, 0.08) : rect(px - 0.35, py, 0.7, 4.5 * sy, 0.08) });
      }
    });
  });

  // A thin line along each edge of every road (left open at the junctions), and street lamps round the loop,
  // lit, wherever there is room for one.
  roadPaths.forEach(([points, loop]) => {
    const all = loop ? [...points, points[0]] : points;
    all.slice(1).forEach((b, i) => {
      const a = all[i];
      const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y) - 2 * (HALF + 2);
      if (len <= 0) return;
      const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
      const x0 = a.x + sx * (HALF + 2), y0 = a.y + sy * (HALF + 2);
      for (const side of [-1, 1]) {
        const off = side * (HALF - 0.9);
        flats.push({ kind: 'lane', points: sx ? rect(Math.min(x0, x0 + sx * len), y0 + off - 0.15, len, 0.3, 0.07) : rect(x0 + off - 0.15, Math.min(y0, y0 + sy * len), 0.3, len, 0.07) });
      }
    });
  });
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
      add(B(x - 0.3, y - 0.3, 0, 0.6, 0.6, 9, 'roof'), B(Math.min(x, x + ax) - 0.3, Math.min(y, y + ay) - 0.3, 9, Math.abs(ax) + 0.6, Math.abs(ay) + 0.6, 0.4, 'roof'), B(x + ax - 0.7, y + ay - 0.7, 8.5, 1.4, 1.4, 0.5, 'lamp'));
    }
  });

  // The railway along the south, sleepers and two rails, and on over the sea.
  for (let x = RAIL_FROM; x < RAIL_TO; x += 4) flats.push({ kind: 'rail', points: rect(x, RAIL_Y - 3.2, 1.4, 6.4, 0.05) });
  flats.push({ kind: 'rail', points: rect(RAIL_FROM, RAIL_Y - 2.2, RAIL_TO - RAIL_FROM, 0.6, 0.12) }, { kind: 'rail', points: rect(RAIL_FROM, RAIL_Y + 1.6, RAIL_TO - RAIL_FROM, 0.6, 0.12) });

  // Forests, grown where nothing else is.
  const clear: Rect[] = [
    ...roadPaths.flatMap(([points, loop]) => roadRects(points, loop, HALF + 6)),
    ...boxes.map((b): Rect => [b.x - 4, b.y - 4, b.w + 8, b.d + 8]),
    [10, 700, 280, 160], [640, 760, 350, 100], [0, 860, 1120, 140], [420, 756, 190, 110], [300, 648, 220, 90], [190, 552, 110, 70],
    ...keep.map(([x, y, w, d]): Rect => [x - 4, y - 4, w + 8, d + 8]),
  ];
  // Nothing grows on what is built or kept clear, in the sea, or where no screen will ever show it.
  const isClear = (x: number, y: number) => x < coastAt(y) - 8 && inView(x, y, 40) && !clear.some(([cx, cy, w, d]) => x > cx && x < cx + w && y > cy && y < cy + d);
  const rand = seeded(40218);
  const grow = (zone: Rect, count: number, kind: 'pine' | 'tree' | 'mix') => {
    for (let i = 0; i < count; i++) {
      const x = zone[0] + rand() * zone[2], y = zone[1] + rand() * zone[3];
      if (!isClear(x, y)) continue;
      const s = 0.75 + rand() * 0.5;
      add(...(kind === 'pine' || (kind === 'mix' && rand() < 0.6) ? pine(x, y, s) : tree(x, y, s)));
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
  flats.push(...field(180, -150, 100, 130, ['wheat', 'soil'], 'x', 10), ...field(940, -30, 90, 110, ['pasture', 'wheat'], 'y', 12));

  // Shadows, cast toward the right by everything standing on the ground.
  const shadowOf = (b: Box) => {
    const s = Math.min(b.h, 30) * 0.6;
    return pts([[b.x, b.y + b.d, 0.03], [b.x + b.w, b.y + b.d, 0.03], [b.x + b.w + s, b.y + b.d - s * 0.2, 0.03], [b.x + b.w + s, b.y - s * 0.2, 0.03], [b.x + b.w, b.y, 0.03]]);
  };
  // (What grows, the hills, and whatever stands on a hill are nature: the page's opening shows the world without them.)
  const wild = (b: Box): boolean => b.nature === true || b.mat === 'hill' || (b.on ? wild(b.on.base) : false);
  const wildShadows: Patch[] = [];
  boxes.filter((b) => b.z === 0 && b.h >= 2.4 && b.mat !== 'hill').forEach((b) => (wild(b) ? wildShadows : flats).push({ kind: 'shadow', points: shadowOf(b) }));

  // What stands, by band of depth.
  const sorted = [...boxes].sort((a, b) => depth(a) - depth(b));
  // (Only what a screen can show: the rest is never drawn.)
  const seen = sorted.filter((b) => inView(b.x + b.w / 2, b.y + b.d / 2, 70));
  const bands: Face[][] = Array.from({ length: bandOf(VIEW.v1 / 2, VIEW.v1 / 2) + 2 }, () => []);
  const bandFor = (b: Box) => Math.min(bands.length - 1, b.on ? bandOf(b.on.at.x, b.on.at.y) : bandOf(b.x + b.w / 2, b.y + b.d / 2));
  seen.forEach((b) => bands[bandFor(b)].push(...faces(b)));
  const built: Face[][] = bands.map(() => []);
  seen.filter((b) => !wild(b)).forEach((b) => built[bandFor(b)].push(...faces(b)));
  const occluders: World['occluders'] = bands.map(() => []);
  // (What stands on a base goes with it: drawn over the movers if the base is, or it would be painted out.)
  const occluderLots: World['occluderLots'] = bands.map(() => []);
  seen.filter((b) => inFrontOfAMover(b.on?.base ?? b)).forEach((b) => {
    const runs = occluders[bandFor(b)], last = runs[runs.length - 1];
    if (last && last.wild === wild(b)) last.faces.push(...faces(b));
    else runs.push({ wild: wild(b), faces: faces(b) });
    occluderLots[bandFor(b)].push([b.x, b.y, b.x + b.w, b.y + b.d]);
  });

  // The drawing is the rectangle of the world a screen can show, and the ground fills it: there is no edge to see.
  const minX = VIEW.u0 * COS * UNIT, maxX = VIEW.u1 * COS * UNIT, minY = (VIEW.v0 / 2) * UNIT, maxY = (VIEW.v1 / 2) * UNIT;
  const ground: Face[] = [{ mat: 'ground', side: 't', points: `${minX},${minY} ${maxX},${minY} ${maxX},${maxY} ${minX},${maxY}` }];
  return { ground, flats, bands, built, wildShadows, occluders, occluderLots, turbines, minX, minY, width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY) };
}

// Whether a box stands close in front of somewhere a thing moves, near
// enough to hide part of it: within reach of a lane or a path, and nearer
// the viewer (a larger x + y) than that stretch of it.
function inFrontOfAMover(b: Box): boolean {
  if (b.h < 1.5) return false;
  const cx = b.x + b.w / 2, cy = b.y + b.d / 2;
  const reach = Math.max(b.w, b.d) / 2 + Math.min(b.h, 30) + 10;
  const segments: [Pt, Pt][] = [
    ...[OUR_LANE, ONCOMING, ...SPUR_LANES].flatMap((l) => l.points.slice(1).map((q, i): [Pt, Pt] => [l.points[i], q])),
    ...[...FORKLIFTS, ...WALKERS].map((s): [Pt, Pt] => [s.from, s.to]),
  ];
  return segments.some(([a, q]) => {
    const len2 = (q.x - a.x) ** 2 + (q.y - a.y) ** 2;
    const t = len2 ? clamp01(((cx - a.x) * (q.x - a.x) + (cy - a.y) * (q.y - a.y)) / len2) : 0;
    const px = lerp(a.x, q.x, t), py = lerp(a.y, q.y, t);
    return Math.hypot(cx - px, cy - py) < reach && cx + cy > px + py;
  });
}

// — the life of the world —

// The traffic: which model, which lane, where along it it starts (a share
// of the lane) and how fast it goes (world units a second). Round the loop
// it comes round again; on a road to the edge it fades in and out at the ends.
export interface Vehicle { model: number; lane: Path; start: number; speed: number }
export const TRAFFIC: Vehicle[] = [
  ...[0, 1, 2, 3, 4, 5, 0, 2].map((model, i) => ({ model, lane: ONCOMING, start: i / 8, speed: 15 + (i % 3) * 2 })),
  ...SPUR_LANES.map((l, i) => ({ model: (i + 2) % TRAFFIC_MODELS.length, lane: l, start: (i * 0.37) % 1, speed: 13 + (i % 4) * 2 })),
];
export function trafficAt(v: Vehicle, seconds: number): { at: Pt; heading: Heading; fade: number } {
  const run = v.lane.loop
    ? (v.start * v.lane.length + v.speed * seconds) % v.lane.length
    : (v.start * (v.lane.length + 60) + v.speed * seconds) % (v.lane.length + 60);
  const { at, heading } = along(v.lane, run);
  const fade = v.lane.loop ? 1 : Math.max(0, Math.min(1, run / 18, (v.lane.length - run) / 18));
  return { at, heading, fade };
}

// Things that go to and fro between two points: forklifts fetching pallets
// to a trailer (carrying on the way out), people walking. `period` is the
// seconds for the round trip; each waits a moment at either end.
export interface Shuttle { from: Pt; to: Pt; period: number; offset: number }
export const FORKLIFTS: Shuttle[] = [
  { from: P(674, 709), to: P(661, 709), period: 7, offset: 0 }, // Fresno, into the reefer
  { from: P(592, 306), to: P(580, 306), period: 8, offset: 2.5 }, // Reno, out of a trailer
];
// Boats that go to and fro: the ferry between the pier and the island, and a fishing boat off the port.
export const FERRIES: Shuttle[] = [
  { from: P(1190, 598), to: P(1228, 566), period: 34, offset: 0 },
  { from: P(1150, 196), to: P(1150, 60), period: 52, offset: 11 },
];
export const WALKERS: Shuttle[] = [
  { from: P(212, 602), to: P(244, 602), period: 18, offset: 0 },
  { from: P(392, 664), to: P(392, 700), period: 14, offset: 5 },
  { from: P(560, 306), to: P(560, 322), period: 12, offset: 3 },
  { from: P(410, 300), to: P(458, 300), period: 16, offset: 8 },
  { from: P(612, 690), to: P(612, 660), period: 13, offset: 1 },
  { from: P(150, 352), to: P(260, 352), period: 30, offset: 4 },
  { from: P(1104, 576), to: P(1160, 576), period: 26, offset: 2 }, // along the pier
  { from: P(1050, 432), to: P(1050, 344), period: 34, offset: 9 }, // the quay
  { from: P(560, -60), to: P(650, -60), period: 28, offset: 6 }, // the fair
  { from: P(712, 1062), to: P(760, 1062), period: 22, offset: 3 }, // the apron
];
export function shuttleAt(s: Shuttle, seconds: number): { at: Pt; heading: Heading; out: boolean } {
  const t = ((((seconds + s.offset) % s.period) + s.period) % s.period) / s.period;
  const out = t < 0.5;
  const leg = out ? t * 2 : (t - 0.5) * 2;
  const k = easeInOut(clamp01((leg - 0.12) / 0.76));
  const a = out ? s.from : s.to, b = out ? s.to : s.from;
  return { at: { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) }, heading: headingOf(a, b), out };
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
