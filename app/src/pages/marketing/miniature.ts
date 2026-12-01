// The miniature world on the landing page: one load's route, laid out as a
// small isometric town the camera glides across as the page is scrolled.
//
// Everything here is plain geometry, worked out once: boxes in world units
// (x runs right-down on screen, y left-down, z up), projected to the screen
// and drawn as SVG polygons by MiniatureWorld.tsx. A box shows three faces
// (its top, its +y side on the left and its +x side on the right); the
// stylesheet colours each face by its material, so no colour is written here.
//
// The town is seven square tiles set out as a staircase from left to right,
// one road running through all their centres. The road alternates between
// running along +x and along -y, so on screen it zigzags gently across.

export const UNIT = 5; // screen pixels per world unit, at zoom 1
export const TILE = 100; // world units per tile
const COS = Math.cos(Math.PI / 6);

export type Mat = 'ground' | 'road' | 'white' | 'roof' | 'wine' | 'sun' | 'dark' | 'glass' | 'hill' | 'pallet';
export type Side = 't' | 'l' | 'r';

export interface Pt { x: number; y: number }
export interface Face { mat: Mat; side: Side; points: string }
interface Box { x: number; y: number; z: number; w: number; d: number; h: number; mat: Mat; top?: Mat }

// World to screen, before the world's own offset.
export const iso = (x: number, y: number, z = 0): Pt => ({ x: (x - y) * COS * UNIT, y: ((x + y) / 2 - z) * UNIT });

const r1 = (n: number) => Math.round(n * 10) / 10;
const pts = (corners: [number, number, number][]) => corners.map(([x, y, z]) => {
  const p = iso(x, y, z);
  return `${r1(p.x)},${r1(p.y)}`;
}).join(' ');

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

// Painter's order: further boxes (smaller x + y) first.
const depth = (b: Box) => b.x + b.w / 2 + b.y + b.d / 2 + b.z * 0.01;
const drawOrder = (boxes: Box[]) => [...boxes].sort((a, b) => depth(a) - depth(b)).flatMap(faces);

// — the route —

// Where each tile sits, in tiles: a staircase, one step right-down (+x) then
// one right-up (-y), so the road crosses the screen from left to right.
const GRID: [number, number][] = [[0, 0], [1, 0], [1, -1], [2, -1], [2, -2], [3, -2], [3, -3]];
export const CENTRES: Pt[] = GRID.map(([gx, gy]) => ({ x: gx * TILE + TILE / 2, y: gy * TILE + TILE / 2 }));

export type Heading = 'x' | '-y' | 'y' | '-x';

const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// A path along the road: its corners and how far along each one is.
export interface Path { points: Pt[]; at: number[]; length: number }
function path(points: Pt[]): Path {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y));
  return { points, at, length: at[at.length - 1] };
}

const headingOf = (a: Pt, b: Pt): Heading => (b.x > a.x ? 'x' : b.x < a.x ? '-x' : b.y > a.y ? 'y' : '-y');
const BACK: Record<Heading, Heading> = { x: '-x', '-x': 'x', y: '-y', '-y': 'y' };

// Where on a path a distance falls, and which way it runs there (or the
// other way, for something driving it backwards).
export function along(route: Path, distance: number, backwards = false): { at: Pt; heading: Heading } {
  const d = Math.min(Math.max(distance, 0), route.length);
  let i = 1;
  while (i < route.at.length - 1 && route.at[i] < d) i++;
  const a = route.points[i - 1], b = route.points[i];
  const span = route.at[i] - route.at[i - 1] || 1;
  const t = (d - route.at[i - 1]) / span;
  const heading = headingOf(a, b);
  return { at: { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }, heading: backwards ? BACK[heading] : heading };
}

// The road keeps to the right. Every bend turns the same way, so the lanes
// are the centre line moved the same way at every inside corner.
const LANE = 3;
const first = CENTRES[0], last = CENTRES[CENTRES.length - 1];
// Your truck's lane, from the office out to home.
export const OUR_LANE = path([
  { x: first.x, y: first.y + LANE },
  ...CENTRES.slice(1, -1).map((c) => ({ x: c.x + LANE, y: c.y + LANE })),
  { x: last.x + LANE, y: last.y },
]);
// The oncoming lane, from one edge of the town to the other.
export const ONCOMING = path([
  { x: first.x - TILE / 2, y: first.y - LANE },
  ...CENTRES.slice(1, -1).map((c) => ({ x: c.x - LANE, y: c.y - LANE })),
  { x: last.x - LANE, y: last.y - TILE / 2 },
]);
export const ROUTE_LENGTH = OUR_LANE.length;
export const onRoute = (distance: number) => along(OUR_LANE, distance);

// — the camera —

// What the camera looks at for the opening and for each of the load's six
// steps: a point in the world and how close it is. `side` is 0 for the
// opening, where nothing sits beside the world, and 1 where a step's app
// screen takes the right of the screen, so the world is held left of centre.
export interface Shot { x: number; y: number; zoom: number; side: number }
export const SHOTS: Shot[] = [
  { x: 105, y: 40, zoom: 0.92, side: 0 }, // the opening: the office and the yard
  { x: 40, y: 40, zoom: 1.2, side: 1 }, // booked: the office
  { x: 140, y: 40, zoom: 1.15, side: 1 }, // dispatched: the yard
  { x: 255, y: -55, zoom: 1.05, side: 1 }, // en route: over the hills
  { x: 245, y: -160, zoom: 1.15, side: 1 }, // delivered: the Reno warehouse
  { x: 335, y: -165, zoom: 1.1, side: 1 }, // invoiced: the customer's tower
  { x: 340, y: -265, zoom: 1.15, side: 1 }, // paid: home
];
export const STOPS = SHOTS.length; // the opening and six steps

// How far along its lane the truck is at each stop. It waits by the office,
// pulls out to the yard's corner when it is dispatched, then drives on to
// each place the camera goes.
export const TRUCK_AT = [0.62 * OUR_LANE.at[1], 0.62 * OUR_LANE.at[1], OUR_LANE.at[1], OUR_LANE.at[3], OUR_LANE.at[4], OUR_LANE.at[5], OUR_LANE.at[6]];

// Scrolling through the scene: each stop has an equal stretch of the page.
export const stopOf = (p: number) => Math.min(Math.floor(clamp01(p) * STOPS), STOPS - 1);
// How far through its own stretch the scroll is, 0 to 1.
export const withinStop = (p: number) => clamp01(clamp01(p) * STOPS - stopOf(p));
// The share of the scroll in the middle of a stop's stretch.
export const shareOf = (stop: number) => (stop + 0.5) / STOPS;

// Moving between stops is a flight, the way a camera crane would do it:
// slow away, quick through the middle, slow to rest, rising (zooming out) on
// the way and coming down on arrival. Further hops rise higher and take longer.
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const flightTime = (hops: number) => (hops <= 0 ? 0 : Math.min(2.4, 1.15 + 0.3 * (hops - 1)));
export function flightAt(from: Shot, to: Shot, t: number, hops: number): Shot {
  const k = clamp01(t);
  const e = easeInOut(k);
  const rise = Math.min(0.34, 0.16 + 0.06 * (hops - 1));
  return {
    x: lerp(from.x, to.x, e),
    y: lerp(from.y, to.y, e),
    zoom: lerp(from.zoom, to.zoom, e) * (1 - rise * Math.sin(Math.PI * k)),
    side: lerp(from.side, to.side, e),
  };
}

// — what stands on each tile —

// A box in a tile's own coordinates (0 to 100 each way, the centre at 50).
const at = (tile: number) => (x: number, y: number, z: number, w: number, d: number, h: number, mat: Mat, top?: Mat): Box => ({
  x: GRID[tile][0] * TILE + x, y: GRID[tile][1] * TILE + y, z, w, d, h, mat, top,
});

// A tree: a trunk and two tiers of leaves, in the page's yellow.
const tree = (b: ReturnType<typeof at>, x: number, y: number, s = 1): Box[] => [
  b(x - 0.6, y - 0.6, 0, 1.2, 1.2, 2.5 * s, 'pallet'),
  b(x - 2.6 * s, y - 2.6 * s, 2.5 * s, 5.2 * s, 5.2 * s, 3.4 * s, 'sun'),
  b(x - 1.6 * s, y - 1.6 * s, 5.9 * s, 3.2 * s, 3.2 * s, 2.6 * s, 'sun'),
];

// A tractor-trailer facing +x, centred on the origin.
const RIG: Box[] = [
  { x: -13, y: -2, z: 0.6, w: 22.5, d: 4, h: 0.7, mat: 'dark' },
  { x: -13, y: -2.6, z: 1.3, w: 16, d: 5.2, h: 0.9, mat: 'sun' },
  { x: -13, y: -2.6, z: 2.2, w: 16, d: 5.2, h: 6.3, mat: 'wine' },
  { x: 4, y: -2.6, z: 1.3, w: 5.5, d: 5.2, h: 5.8, mat: 'wine' },
  { x: 9.5, y: -2.1, z: 4.4, w: 0.3, d: 4.2, h: 2.2, mat: 'dark' },
  { x: 4.6, y: 2.6, z: 4.4, w: 3, d: 0.3, h: 1.9, mat: 'dark' },
  ...[-11, -8, 1.5, 6.6].map((wx) => ({ x: wx, y: 2.3, z: 0, w: 2, d: 0.6, h: 1.8, mat: 'dark' as Mat })),
];

// The rig turned to face another way (quarter turns, so boxes stay square on).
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

// The moving truck, drawn about its own centre, for each heading it takes.
export const TRUCK: Record<Heading, Face[]> = {
  x: drawOrder(turned(RIG, 'x')),
  '-y': drawOrder(turned(RIG, '-y')),
  y: drawOrder(turned(RIG, 'y')),
  '-x': drawOrder(turned(RIG, '-x')),
};

// A parked rig, placed in the world.
const parked = (tile: number, x: number, y: number, heading: Heading): Box[] =>
  turned(RIG, heading).map((b) => ({ ...b, x: b.x + GRID[tile][0] * TILE + x, y: b.y + GRID[tile][1] * TILE + y }));

function buildings(): Box[] {
  const out: Box[] = [];
  const add = (...bs: Box[]) => out.push(...bs);

  // 0 · your office, beside the road out of town.
  const o = at(0);
  add(o(12, 10, 0, 34, 24, 16, 'white', 'roof'));
  add(o(14, 34, 4, 30, 0.4, 1.8, 'glass'), o(14, 34, 10, 30, 0.4, 1.8, 'glass'));
  add(o(46, 12, 4, 0.4, 20, 1.8, 'glass'), o(46, 12, 10, 0.4, 20, 1.8, 'glass'));
  add(o(18, 18, 16, 20, 3, 5, 'wine'), o(18, 21, 16, 20, 0.4, 1, 'sun'));
  add(o(24, 34.4, 0, 9, 3, 5.5, 'sun'));
  add(o(56, 16, 0, 18, 16, 8, 'white', 'roof'));
  add(...tree(o, 82, 14), ...tree(o, 90, 28, 0.8), ...tree(o, 6, 40, 0.8));
  add(o(16, 64, 0, 6, 3.4, 2.6, 'wine'), o(27, 64, 0, 6, 3.4, 2.6, 'sun'), o(38, 64, 0, 6, 3.4, 2.6, 'white'));
  add(...tree(o, 70, 76, 0.9), ...tree(o, 86, 84), ...tree(o, 14, 86, 0.8));

  // 1 · the yard: the fleet parked up.
  const y = at(1);
  add(...parked(1, 14, 24, '-y'));
  add(...parked(1, 28, 24, '-y'));
  add(y(70, 10, 0, 10, 8, 7, 'white', 'roof'), y(80, 10, 2, 0.4, 8, 3, 'dark'));
  add(...tree(y, 88, 30), ...tree(y, 64, 34, 0.8));
  add(...parked(1, 78, 72, 'x'));
  add(...tree(y, 12, 70, 0.9), ...tree(y, 24, 86), ...tree(y, 38, 74, 0.8));

  // 2 · the pickup: a cold store in Fresno, a trailer at its door.
  const f = at(2);
  add(f(6, 8, 0, 36, 30, 13, 'white', 'roof'));
  [12, 19, 26, 33].forEach((dy) => add(f(42, dy, 0, 0.4, 5, 6.5, 'dark')));
  add(f(14, 14, 13, 6, 5, 3, 'roof'), f(26, 14, 13, 6, 5, 3, 'roof'));
  add(...parked(2, 58, 20, 'x'));
  add(f(51, 38, 0, 4, 4, 2.4, 'pallet'), f(51, 38, 2.4, 4, 4, 2.4, 'pallet'), f(55.5, 38, 0, 4, 4, 2.4, 'pallet'));
  add(...tree(f, 70, 74), ...tree(f, 84, 64, 0.8), ...tree(f, 20, 70), ...tree(f, 32, 86, 0.9));

  // 3 · the open road: hills and trees.
  const h = at(3);
  add(h(4, 4, 0, 38, 38, 5, 'hill'), h(10, 10, 5, 26, 26, 5, 'hill'), h(16, 16, 10, 14, 14, 5, 'hill'));
  add(...tree(h, 23, 23, 1.1).map((b) => ({ ...b, z: b.z + 15 })));
  add(h(60, 6, 0, 30, 24, 4, 'hill'), h(66, 10, 4, 18, 14, 4, 'hill'));
  add(...tree(h, 75, 17).map((b) => ({ ...b, z: b.z + 8 })));
  add(...tree(h, 8, 64), ...tree(h, 18, 78, 0.8), ...tree(h, 34, 66, 1.1), ...tree(h, 66, 66), ...tree(h, 80, 80, 0.9), ...tree(h, 90, 62, 0.8));

  // 4 · the delivery: a distribution centre in Reno.
  const r = at(4);
  add(r(4, 6, 0, 38, 32, 14, 'white', 'roof'));
  [8, 16, 24, 32].forEach((dx) => add(r(dx, 38, 0, 5, 0.4, 7, 'dark')));
  add(r(6, 38.4, 8, 34, 4, 0.8, 'sun'));
  add(...parked(4, 17.5, 54, 'y'));
  add(r(62, 8, 0, 4, 4, 3, 'pallet'), r(67, 8, 0, 4, 4, 3, 'pallet'), r(62, 13, 0, 4, 4, 3, 'pallet'), r(62, 8, 3, 4, 4, 3, 'pallet'));
  add(r(38, 47, 0, 4, 4, 2.4, 'pallet'), r(38, 47, 2.4, 4, 4, 2.4, 'pallet'), r(38, 51.5, 0, 4, 4, 2.4, 'pallet'));
  add(...tree(r, 86, 18), ...tree(r, 70, 72), ...tree(r, 86, 86, 0.9));

  // 5 · the customer: a tower, where the invoice goes.
  const c = at(5);
  add(c(12, 12, 0, 22, 22, 44, 'white', 'roof'));
  for (let z = 5; z < 42; z += 6) add(c(14, 34, z, 18, 0.4, 2, 'glass'), c(34, 14, z, 0.4, 18, 2, 'glass'));
  add(c(12, 12, 44, 22, 22, 3, 'wine'));
  add(c(62, 12, 0, 20, 18, 10, 'white', 'roof'));
  add(...tree(c, 8, 64), ...tree(c, 22, 72), ...tree(c, 36, 64, 0.9), ...tree(c, 72, 70), ...tree(c, 86, 84, 0.8));

  // 6 · home: the fuel island and the truck wash.
  const m = at(6);
  [[10, 14], [34, 14], [10, 32], [34, 32]].forEach(([px, py]) => add(m(px, py, 0, 1.2, 1.2, 9, 'white')));
  add(m(16, 18, 0, 2, 3, 4, 'white'), m(28, 18, 0, 2, 3, 4, 'white'), m(16, 26, 0, 2, 3, 4, 'white'), m(28, 26, 0, 2, 3, 4, 'white'));
  add(m(7, 11, 9, 30, 24, 2, 'wine', 'sun'));
  add(m(60, 8, 0, 30, 18, 10, 'white', 'roof'), m(66, 26, 0, 12, 0.4, 7, 'dark'));
  add(...parked(6, 20, 72, 'x'));
  add(...tree(m, 72, 66), ...tree(m, 86, 80, 0.9), ...tree(m, 10, 90, 0.8));

  return out;
}

// The ground: one slab per tile, the sides drawn before any top so that
// where two tiles meet only the outer edge of the town shows.
function ground(): Face[] {
  const slabs = GRID.map(([gx, gy]) => ({ x: gx * TILE, y: gy * TILE, z: -8, w: TILE, d: TILE, h: 8, mat: 'ground' as Mat }));
  const all = slabs.sort((a, b) => depth(a) - depth(b)).map(faces);
  return [...all.flatMap((f) => f.filter((s) => s.side !== 't')), ...all.flatMap((f) => f.filter((s) => s.side === 't'))];
}

// The road: flat strips along every stretch, from the first tile's far edge
// to the last tile's.
const HALF = 6;
function road(): { surface: string[]; lines: string[] } {
  const surface: string[] = [];
  const lines: string[] = [];
  const strip = (x0: number, y0: number, x1: number, y1: number) => {
    const ax = Math.min(x0, x1) - (x0 === x1 ? HALF : 0), bx = Math.max(x0, x1) + (x0 === x1 ? HALF : 0);
    const ay = Math.min(y0, y1) - (y0 === y1 ? HALF : 0), by = Math.max(y0, y1) + (y0 === y1 ? HALF : 0);
    surface.push(pts([[ax, ay, 0.05], [bx, ay, 0.05], [bx, by, 0.05], [ax, by, 0.05]]));
    // Dashes down the middle.
    const len = Math.abs(x1 - x0) + Math.abs(y1 - y0);
    for (let s = 4; s < len - 4; s += 8) {
      const e = Math.min(s + 4, len);
      const along = x0 === x1
        ? [[x0 - 0.35, y0 + Math.sign(y1 - y0) * s], [x0 + 0.35, y0 + Math.sign(y1 - y0) * e]]
        : [[x0 + Math.sign(x1 - x0) * s, y0 - 0.35], [x0 + Math.sign(x1 - x0) * e, y0 + 0.35]];
      const [[px, py], [qx, qy]] = along;
      lines.push(pts([[px, py, 0.1], [qx, py, 0.1], [qx, qy, 0.1], [px, qy, 0.1]]));
    }
  };
  const first = CENTRES[0], last = CENTRES[CENTRES.length - 1];
  strip(first.x - TILE / 2, first.y, first.x, first.y);
  CENTRES.slice(1).forEach((c, i) => strip(CENTRES[i].x, CENTRES[i].y, c.x, c.y));
  strip(last.x, last.y, last.x, last.y - TILE / 2);
  return { surface, lines };
}

// Shadows: each standing box casts a soft parallelogram toward the right.
function shadows(boxes: Box[]): string[] {
  return boxes.filter((b) => b.z === 0 && b.h >= 2).map((b) => {
    const s = b.h * 0.6;
    return pts([[b.x, b.y + b.d, 0.02], [b.x + b.w, b.y + b.d, 0.02], [b.x + b.w + s, b.y + b.d - s * 0.2, 0.02], [b.x + b.w + s, b.y - s * 0.2, 0.02], [b.x + b.w, b.y, 0.02]]);
  });
}

export interface World {
  ground: Face[];
  road: { surface: string[]; lines: string[] };
  shadows: string[];
  objects: Face[];
  // The screen box everything is drawn in, before the offset.
  minX: number; minY: number; width: number; height: number;
}

export function buildWorld(): World {
  const objectBoxes = buildings();
  const g = ground();
  // Bounds from the ground's corners and the tallest building's top.
  const corners = GRID.flatMap(([gx, gy]) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => iso((gx + a) * TILE, (gy + b) * TILE, 0)));
  const lows = GRID.flatMap(([gx, gy]) => [iso(gx * TILE + TILE, gy * TILE + TILE, -8)]);
  const tops = objectBoxes.map((b) => iso(b.x, b.y, b.z + b.h));
  const all = [...corners, ...lows, ...tops];
  const pad = 40;
  const minX = Math.min(...all.map((p) => p.x)) - pad, maxX = Math.max(...all.map((p) => p.x)) + pad;
  const minY = Math.min(...all.map((p) => p.y)) - pad, maxY = Math.max(...all.map((p) => p.y)) + pad;
  return {
    ground: g,
    road: road(),
    shadows: shadows(objectBoxes),
    objects: drawOrder(objectBoxes),
    minX, minY, width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY),
  };
}

// Where to put a label above a point in the world, on the drawing.
export const labelAt = (tile: number, x: number, y: number, z: number): Pt =>
  iso(GRID[tile][0] * TILE + x, GRID[tile][1] * TILE + y, z);

// — the life of the town —
//
// Small things that move on their own while the camera holds: oncoming
// traffic, a forklift at each warehouse, people walking, clouds. Each is a
// model drawn once per heading (like the truck) and moved by a transform.

const headings: Heading[] = ['x', '-y', 'y', '-x'];
const model = (boxes: Box[]) => Object.fromEntries(headings.map((h) => [h, drawOrder(turned(boxes, h))])) as Record<Heading, Face[]>;

// A car and a van, facing +x about their own centre.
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
export const TRAFFIC_MODELS = [model(car('white')), model(van('sun')), model(car('wine')), model(van('white')), model(car('sun'))];

// The oncoming traffic: which model, where along the lane it starts and
// how fast it goes (world units a second). It runs the lane end to end, the
// town's far edge to its near one, and comes round again.
export const TRAFFIC = [
  { model: 0, start: 0, speed: 16 },
  { model: 1, start: 0.21, speed: 12 },
  { model: 2, start: 0.43, speed: 17 },
  { model: 3, start: 0.64, speed: 13 },
  { model: 4, start: 0.85, speed: 15 },
];
export function trafficAt(i: number, seconds: number): { at: Pt; heading: Heading; fade: number } {
  const v = TRAFFIC[i];
  const run = (v.start * ONCOMING.length + v.speed * seconds) % ONCOMING.length;
  const d = ONCOMING.length - run; // oncoming: from the far end back to the start
  const { at, heading } = along(ONCOMING, d, true);
  // In and out of sight at the town's edges.
  const fade = Math.min(1, run / 18, d / 18);
  return { at, heading, fade };
}

// A forklift, facing +x, and the pallet on its forks.
export const FORKLIFT = model([
  { x: -1.6, y: -1, z: 0.3, w: 2.6, d: 2, h: 1.7, mat: 'sun' },
  { x: -1.3, y: -0.8, z: 2, w: 1.4, d: 1.6, h: 1.5, mat: 'dark' },
  { x: 1, y: -0.9, z: 0.3, w: 0.3, d: 1.8, h: 3.8, mat: 'dark' },
  { x: 1.3, y: -0.7, z: 0.3, w: 1.7, d: 1.4, h: 0.2, mat: 'dark' },
]);
export const LOAD_ON_FORKS = model([{ x: 1.4, y: -1, z: 0.5, w: 2, d: 2, h: 1.8, mat: 'pallet' }]);

// A person in a hi-vis vest, facing +x.
export const PERSON = model([
  { x: -0.35, y: -0.35, z: 0, w: 0.7, d: 0.7, h: 1.6, mat: 'dark' },
  { x: -0.4, y: -0.45, z: 1.6, w: 0.8, d: 0.9, h: 1.2, mat: 'sun' },
  { x: -0.3, y: -0.3, z: 2.8, w: 0.6, d: 0.6, h: 0.6, mat: 'roof' },
]);

// Things that go to and fro between two points on a tile: forklifts
// fetching pallets to a trailer (carrying on the way out), people walking.
// `period` is the seconds for the round trip; each waits a moment at either end.
export interface Shuttle { tile: number; from: Pt; to: Pt; period: number; offset: number }
const spot = (tile: number, x: number, y: number): Pt => ({ x: GRID[tile][0] * TILE + x, y: GRID[tile][1] * TILE + y });
export const FORKLIFTS: Shuttle[] = [
  { tile: 2, from: spot(2, 48, 36), to: spot(2, 48, 26), period: 7, offset: 0 }, // Fresno, into the reefer
  { tile: 4, from: spot(4, 36, 45), to: spot(4, 23, 45), period: 8, offset: 2.5 }, // Reno, out of the trailer
];
export const WALKERS: Shuttle[] = [
  { tile: 0, from: spot(0, 20, 40), to: spot(0, 44, 40), period: 18, offset: 0 },
  { tile: 1, from: spot(1, 62, 22), to: spot(1, 62, 40), period: 14, offset: 5 },
  { tile: 4, from: spot(4, 46, 30), to: spot(4, 46, 12), period: 16, offset: 3 },
  { tile: 6, from: spot(6, 14, 36), to: spot(6, 36, 36), period: 15, offset: 8 },
  { tile: 2, from: spot(2, 60, 34), to: spot(2, 76, 34), period: 13, offset: 1 },
];
// Where a shuttle is: there and back, easing at each end and resting a
// little before turning. `out` is true on the way from `from` to `to`.
export function shuttleAt(s: Shuttle, seconds: number): { at: Pt; heading: Heading; out: boolean } {
  const t = (((seconds + s.offset) % s.period) + s.period) % s.period / s.period;
  const out = t < 0.5;
  const leg = out ? t * 2 : (t - 0.5) * 2;
  const k = easeInOut(clamp01((leg - 0.12) / 0.76));
  const a = out ? s.from : s.to, b = out ? s.to : s.from;
  return { at: { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) }, heading: headingOf(a, b), out };
}

// Clouds drifting over the town at a height, their shadows on the ground.
export const CLOUDS = [
  { x: -60, y: 20, size: 1.2, speed: 2.2 },
  { x: 160, y: -120, size: 0.9, speed: 1.6 },
  { x: 300, y: -40, size: 1.4, speed: 1.9 },
];
export const CLOUD_HEIGHT = 70;
const WORLD_SPAN = 480;
export function cloudAt(i: number, seconds: number): Pt {
  const c = CLOUDS[i];
  const x = ((c.x + 80 + c.speed * seconds) % WORLD_SPAN + WORLD_SPAN) % WORLD_SPAN - 80;
  return { x, y: c.y - x * 0.6 };
}
