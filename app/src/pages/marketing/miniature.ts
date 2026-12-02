// The miniature world on the landing page: one load's round trip, laid out
// as a small isometric country the camera flies across.
//
// Everything here is plain geometry, worked out once: boxes in world units
// (x runs right-down on screen, y left-down, z up), projected to the screen
// and drawn as SVG polygons by JourneyWorld.tsx. A box shows three faces
// (its top, its +y side on the left and its +x side on the right); the
// stylesheet colours each face by its material, so no colour is written here.
//
// The world is a square 1,000 units a side. A loop road leaves your yard,
// runs east past the orchards to the cold store in Fresno, climbs the
// switchbacks through the mountains, comes down to the warehouse district in
// Reno, passes through downtown, where the customer's tower stands, and
// returns home. Around it: farmland, forest, a suburb, a railway, wind
// turbines, a solar farm and roads running off to the edges.

export const UNIT = 5; // screen pixels per world unit, at a zoom of 1
export const SIZE = 1000; // the world's width and depth, in world units
const COS = Math.cos(Math.PI / 6);

export type Mat =
  | 'ground' | 'white' | 'roof' | 'wine' | 'sun' | 'dark' | 'glass' | 'hill' | 'pallet' | 'pine' | 'panel';
export type Flat = 'asphalt' | 'lane' | 'wheat' | 'soil' | 'pasture' | 'plaza' | 'rail' | 'shadow';
export type Side = 't' | 'l' | 'r';

export interface Pt { x: number; y: number }
export interface Face { mat: Mat; side: Side; points: string }
export interface Patch { kind: Flat; points: string }
interface Box { x: number; y: number; z: number; w: number; d: number; h: number; mat: Mat; top?: Mat }

// World to screen, before the world's own offset.
export const iso = (x: number, y: number, z = 0): Pt => ({ x: (x - y) * COS * UNIT, y: ((x + y) / 2 - z) * UNIT });

const r1 = (n: number) => Math.round(n * 10) / 10;
const pts = (corners: [number, number, number][]) => corners.map(([x, y, z]) => {
  const p = iso(x, y, z);
  return `${r1(p.x)},${r1(p.y)}`;
}).join(' ');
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
const depth = (b: Box) => b.x + b.w / 2 + b.y + b.d / 2 + b.z * 0.01;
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
// Roads that run off to the edges of the world.
const SPURS: Pt[][] = [
  [P(300, 330), P(300, 0)], // the highway north
  [P(790, 330), P(SIZE, 330)], // east
  [P(620, 740), P(620, SIZE)], // south, through the farmland
  [P(300, 640), P(0, 640)], // west
  [P(400, 330), P(400, 170)], // downtown
  [P(300, 244), P(530, 244)],
];
const HALF = 6; // half a road's width
const LANE_BY = 3;

// Your truck's lane, once round the loop from the yard.
export const OUR_LANE = path(lane(LOOP, LANE_BY, true), true);
// The oncoming lane round the loop, and both lanes of each road off it.
export const ONCOMING = path(lane(reversed(LOOP), LANE_BY, true), true);
export const SPUR_LANES: Path[] = SPURS.slice(0, 4).flatMap((s) => [path(lane(s, LANE_BY, false)), path(lane(reversed(s), LANE_BY, false))]);
export const ROUTE_LENGTH = OUR_LANE.length;
export const onRoute = (distance: number) => along({ ...OUR_LANE, loop: false }, distance);

// — the camera —

// What the camera looks at for the opening and each of the load's six
// steps. The zoom never changes: the camera only travels. `side` is 0 for
// the opening, where nothing sits beside the world, and 1 where a step's
// app screen takes the right of the screen, so the world is held left of centre.
export interface Shot { x: number; y: number; side: number }
export const SHOTS: Shot[] = [
  { x: 330, y: 610, side: 0 }, // the opening: the office and the yard
  { x: 245, y: 592, side: 1 }, // booked: the office
  { x: 392, y: 690, side: 1 }, // dispatched: the yard
  { x: 728, y: 612, side: 1 }, // en route: the switchbacks, the snow above
  { x: 595, y: 300, side: 1 }, // delivered: the Reno warehouse
  { x: 432, y: 262, side: 1 }, // invoiced: the customer's tower
  { x: 420, y: 676, side: 1 }, // paid: home, at the fuel island
];
export const STOPS = SHOTS.length; // the opening and six steps

// How far round its lane the truck is at each stop: waiting at the gate,
// pulling out when dispatched, up in the mountains, at the Reno docks,
// downtown, and back home.
export const TRUCK_AT: number[] = [
  distanceTo(OUR_LANE, P(325, 640)),
  distanceTo(OUR_LANE, P(325, 640)),
  distanceTo(OUR_LANE, P(470, 640)),
  distanceTo(OUR_LANE, P(748, 630)),
  distanceTo(OUR_LANE, P(598, 330)),
  distanceTo(OUR_LANE, P(436, 330)),
  distanceTo(OUR_LANE, P(300, 634)),
];

// Scrolling through the scene: each stop has an equal stretch of the page.
export const stopOf = (p: number) => Math.min(Math.floor(clamp01(p) * STOPS), STOPS - 1);
// The share of the scroll in the middle of a stop's stretch.
export const shareOf = (stop: number) => (stop + 0.5) / STOPS;

// Moving between stops is a flight: slow away, quick through the middle,
// slow to rest. It takes longer the further it goes.
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export function flightTime(from: Shot, to: Shot): number {
  const a = iso(from.x, from.y), b = iso(to.x, to.y);
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  return px < 1 ? 0 : Math.min(2.6, Math.max(1.1, 0.75 + px / 1500));
}
export function flightAt(from: Shot, to: Shot, t: number): Shot {
  const e = easeInOut(clamp01(t));
  return { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), side: lerp(from.side, to.side, e) };
}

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
const model = (boxes: Box[]) => Object.fromEntries(headings.map((h) => [h, drawOrder(turned(boxes, h))])) as Record<Heading, Face[]>;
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
export const TRUCK = model(RIG);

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
const TRAIN_SPEED = 26;
export function trainAt(seconds: number): { x: number; fade: number } {
  const run = SIZE + TRAIN_LENGTH + 200;
  const x = ((seconds * TRAIN_SPEED) % run) - 100;
  const fade = Math.min(1, Math.max(0, (x - 10) / 40), Math.max(0, (SIZE - (x - TRAIN_LENGTH) - 10) / 40));
  return { x, fade };
}

// — the world —

interface World {
  ground: Face[];
  flats: Patch[];
  bands: Face[][]; // what stands, in bands of depth, each back to front
  // What stands just in front of a road or a path something moves along,
  // drawn again over the moving things so they pass behind it.
  occluders: Face[][];
  turbines: Pt[];
  minX: number; minY: number; width: number; height: number;
}

const tree = (x: number, y: number, s = 1): Box[] => [
  { x: x - 0.6, y: y - 0.6, z: 0, w: 1.2, d: 1.2, h: 2.5 * s, mat: 'pallet' },
  { x: x - 2.6 * s, y: y - 2.6 * s, z: 2.5 * s, w: 5.2 * s, d: 5.2 * s, h: 3.4 * s, mat: 'sun' },
  { x: x - 1.6 * s, y: y - 1.6 * s, z: 5.9 * s, w: 3.2 * s, d: 3.2 * s, h: 2.6 * s, mat: 'sun' },
];
// A pine: a trunk and three tiers, each narrower than the one below.
const pine = (x: number, y: number, s = 1, z = 0): Box[] => [
  { x: x - 0.4 * s, y: y - 0.4 * s, z, w: 0.8 * s, d: 0.8 * s, h: 1.6 * s, mat: 'pallet' },
  { x: x - 2.6 * s, y: y - 2.6 * s, z: z + 1.6 * s, w: 5.2 * s, d: 5.2 * s, h: 2.6 * s, mat: 'pine' },
  { x: x - 1.8 * s, y: y - 1.8 * s, z: z + 4.2 * s, w: 3.6 * s, d: 3.6 * s, h: 2.6 * s, mat: 'pine' },
  { x: x - 1 * s, y: y - 1 * s, z: z + 6.8 * s, w: 2 * s, d: 2 * s, h: 2.4 * s, mat: 'pine' },
];
const orchardTree = (x: number, y: number): Box[] => [
  { x: x - 0.5, y: y - 0.5, z: 0, w: 1, d: 1, h: 1.6, mat: 'pallet' },
  { x: x - 2.2, y: y - 2.2, z: 1.6, w: 4.4, d: 4.4, h: 3.4, mat: 'sun' },
];
const B = (x: number, y: number, z: number, w: number, d: number, h: number, mat: Mat, top?: Mat): Box => ({ x, y, z, w, d, h, mat, top });
// A building with bands of windows on its two seen sides.
function building(x: number, y: number, w: number, d: number, h: number, every = 6, crown?: Mat): Box[] {
  const out = [B(x, y, 0, w, d, h, 'white', 'roof')];
  for (let z = 4; z < h - 3; z += every) out.push(B(x + 2, y + d, z, w - 4, 0.4, 2, 'glass'), B(x + w, y + 2, z, 0.4, d - 4, 2, 'glass'));
  if (crown) out.push(B(x, y, h, w, d, 3, crown));
  return out;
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
  [[404, 664], [432, 664], [404, 686], [432, 686]].forEach(([x, y]) => add(B(x, y, 0, 1.2, 1.2, 9, 'white')));
  add(B(410, 670, 0, 2, 3, 4, 'white'), B(426, 670, 0, 2, 3, 4, 'white'), B(410, 680, 0, 2, 3, 4, 'white'), B(426, 680, 0, 2, 3, 4, 'white'));
  add(B(401, 661, 9, 34, 28, 2, 'wine', 'sun'));
  add(...building(452, 664, 46, 34, 12, 20), B(462, 698, 0, 16, 0.4, 8, 'dark'));
  add(...tree(322, 720, 0.8), ...tree(490, 724), ...tree(516, 668, 0.9));

  // The cold store in Fresno, a reefer at its door, and the farm around it.
  add(...building(636, 652, 48, 50, 14, 20));
  [642, 652, 662, 672].forEach((x) => add(B(x, 702, 0, 6, 0.4, 7, 'dark')));
  add(B(646, 662, 14, 8, 6, 3, 'roof'), B(664, 662, 14, 8, 6, 3, 'roof'));
  add(...placed(RIG, 655, 715, 'y'));
  add(B(680, 706, 0, 4, 4, 2.4, 'pallet'), B(680, 706, 2.4, 4, 4, 2.4, 'pallet'));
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
    tiers.forEach(([x, y, w, d], i) => {
      const top = i === tiers.length - 1;
      const h = top ? 9 : 12;
      add(B(x, y, z, w, d, h, top ? 'white' : 'hill'));
      z += h;
      const next = tiers[i + 1];
      if (top || !next) return;
      for (let px = x + 5; px < x + w - 4; px += 9) add(...pine(px, y + d - 4, 0.8, z));
      for (let py = y + 5; py < y + d - 8; py += 9) add(...pine(x + w - 4, py, 0.8, z));
    });
  };
  massif([[598, 430, 92, 180], [606, 444, 68, 140], [616, 462, 44, 100], [626, 480, 24, 60], [631, 494, 13, 30]]);
  massif([[806, 430, 120, 300], [816, 452, 92, 246], [830, 484, 62, 180], [842, 516, 38, 110], [852, 544, 18, 54]]);
  massif([[704, 360, 76, 80], [714, 372, 52, 54], [726, 384, 26, 28]]);
  turbines.push(P(952, 452), P(968, 520), P(950, 590), P(972, 660));
  turbines.forEach((t) => add(B(t.x - 1, t.y - 1, 0, 2, 2, 26, 'white'), B(t.x - 1.6, t.y - 2, 26, 3.2, 4, 2.4, 'white')));

  // Reno: the distribution centre, two rigs at its docks, the solar farm.
  add(...building(550, 236, 90, 64, 15, 30));
  for (let x = 556; x < 636; x += 13) add(B(x, 300, 0, 7, 0.4, 7.5, 'dark'));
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

  // The railway along the south, sleepers and two rails.
  for (let x = 0; x < SIZE; x += 4) flats.push({ kind: 'rail', points: rect(x, RAIL_Y - 3.2, 1.4, 6.4, 0.05) });
  flats.push({ kind: 'rail', points: rect(0, RAIL_Y - 2.2, SIZE, 0.6, 0.12) }, { kind: 'rail', points: rect(0, RAIL_Y + 1.6, SIZE, 0.6, 0.12) });

  // Forests, grown where nothing else is.
  const clear: Rect[] = [
    ...roadPaths.flatMap(([points, loop]) => roadRects(points, loop, HALF + 6)),
    ...boxes.map((b): Rect => [b.x - 4, b.y - 4, b.w + 8, b.d + 8]),
    [10, 700, 280, 160], [640, 760, 350, 100], [0, 860, SIZE, 140], [420, 756, 190, 110], [300, 648, 220, 90], [190, 552, 110, 70],
  ];
  const isClear = (x: number, y: number) => !clear.some(([cx, cy, w, d]) => x > cx && x < cx + w && y > cy && y < cy + d);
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

  // Shadows, cast toward the right by everything standing on the ground.
  const shadowOf = (b: Box) => {
    const s = Math.min(b.h, 30) * 0.6;
    return pts([[b.x, b.y + b.d, 0.03], [b.x + b.w, b.y + b.d, 0.03], [b.x + b.w + s, b.y + b.d - s * 0.2, 0.03], [b.x + b.w + s, b.y - s * 0.2, 0.03], [b.x + b.w, b.y, 0.03]]);
  };
  boxes.filter((b) => b.z === 0 && b.h >= 2.4 && b.mat !== 'hill').forEach((b) => flats.push({ kind: 'shadow', points: shadowOf(b) }));

  // What stands, by band of depth.
  const sorted = [...boxes].sort((a, b) => depth(a) - depth(b));
  const bands: Face[][] = Array.from({ length: bandOf(SIZE, SIZE) + 2 }, () => []);
  const bandFor = (b: Box) => Math.min(bands.length - 1, bandOf(b.x + b.w / 2, b.y + b.d / 2));
  sorted.forEach((b) => bands[bandFor(b)].push(...faces(b)));
  const occluders: Face[][] = bands.map(() => []);
  sorted.filter(inFrontOfAMover).forEach((b) => occluders[bandFor(b)].push(...faces(b)));

  // The ground: one slab, its two seen sides and its top.
  const ground = faces(B(0, 0, -14, SIZE, SIZE, 14, 'ground'));

  const corners = [iso(0, 0), iso(SIZE, 0), iso(0, SIZE), iso(SIZE, SIZE, -14), iso(0, 0, 70)];
  const minX = Math.min(...corners.map((p) => p.x)) - 40, maxX = Math.max(...corners.map((p) => p.x)) + 40;
  const minY = Math.min(...corners.map((p) => p.y)) - 40, maxY = Math.max(...corners.map((p) => p.y)) + 40;
  return { ground, flats, bands, occluders, turbines, minX, minY, width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY) };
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
  { from: P(679, 709), to: P(661, 709), period: 7, offset: 0 }, // Fresno, into the reefer
  { from: P(592, 306), to: P(580, 306), period: 8, offset: 2.5 }, // Reno, out of a trailer
];
export const WALKERS: Shuttle[] = [
  { from: P(212, 602), to: P(244, 602), period: 18, offset: 0 },
  { from: P(392, 664), to: P(392, 700), period: 14, offset: 5 },
  { from: P(560, 306), to: P(560, 322), period: 12, offset: 3 },
  { from: P(410, 300), to: P(458, 300), period: 16, offset: 8 },
  { from: P(612, 690), to: P(612, 660), period: 13, offset: 1 },
  { from: P(150, 352), to: P(260, 352), period: 30, offset: 4 },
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
  const span = SIZE + 200;
  const x = ((((c.x + 100 + c.speed * seconds) % span) + span) % span) - 100;
  return { x, y: c.y };
}

// Labels over places in the world.
export const PLACES: { x: number; y: number; z: number; name: string; where?: string }[] = [
  { x: 225, y: 580, z: 26, name: 'Your office' },
  { x: 418, y: 676, z: 14, name: 'Home', where: 'Your yard' },
  { x: 660, y: 676, z: 20, name: 'Pickup', where: 'Fresno, CA' },
  { x: 750, y: 600, z: 10, name: 'The Sierra' },
  { x: 595, y: 268, z: 20, name: 'Delivery', where: 'Reno, NV' },
  { x: 433, y: 275, z: 72, name: 'The customer' },
];
