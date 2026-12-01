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
const SEGMENTS: Heading[] = CENTRES.slice(1).map((c, i) => (c.x > CENTRES[i].x ? 'x' : '-y'));
export const ROUTE_LENGTH = SEGMENTS.length * TILE;

// Where the truck is, and which way it faces, this far along the road from
// the first tile's centre.
export function onRoute(distance: number): { at: Pt; heading: Heading } {
  const d = Math.min(Math.max(distance, 0), ROUTE_LENGTH);
  const seg = Math.min(Math.floor(d / TILE), SEGMENTS.length - 1);
  const along = d - seg * TILE;
  const from = CENTRES[seg];
  const heading = SEGMENTS[seg];
  return { at: heading === 'x' ? { x: from.x + along, y: from.y } : { x: from.x, y: from.y - along }, heading };
}

// — the camera —

// What the camera looks at for the opening and for each of the load's six
// steps: a point in the world, how close it is, and where on the screen that
// point is held (as a share of the width and height). With the step's app
// screen on the right, the world is looked at left of centre.
// `side` is 0 for the opening, where nothing sits beside the world, and 1
// where a step's app screen takes the right of the screen.
export interface Shot { x: number; y: number; zoom: number; side: number }
export const SHOTS: Shot[] = [
  { x: 105, y: 40, zoom: 0.92, side: 0 }, // the opening: the office and the yard
  { x: 40, y: 40, zoom: 1.2, side: 1 }, // booked: the office
  { x: 140, y: 40, zoom: 1.15, side: 1 }, // dispatched: the yard
  { x: 255, y: -55, zoom: 1.05, side: 1 }, // in transit: over the hills
  { x: 245, y: -160, zoom: 1.15, side: 1 }, // delivered: the Reno warehouse
  { x: 335, y: -165, zoom: 1.1, side: 1 }, // invoiced: the customer's tower
  { x: 340, y: -265, zoom: 1.15, side: 1 }, // paid: home
];

// How far along the road the truck is at each shot. It waits by the office,
// pulls out when it is dispatched, then keeps up with the camera.
const TRUCK_AT = [0.62 * TILE, 0.62 * TILE, TILE, 3 * TILE, 4 * TILE, 5 * TILE, 6 * TILE];

export const STOPS = SHOTS.length; // the opening and six steps

// The camera glides between two shots and then holds: of each stretch of
// scrolling, the first and last fifth stay put.
const ease = (t: number) => {
  const k = Math.min(Math.max((t - 0.2) / 0.6, 0), 1);
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// The scene for a share of the scroll, 0 (the opening) to 1 (the last step held).
export function sceneAt(p: number): { shot: Shot; truck: number; stop: number } {
  const span = 1 / STOPS;
  const clamped = Math.min(Math.max(p, 0), 1);
  const from = Math.min(Math.floor(clamped / span), STOPS - 1);
  const to = Math.min(from + 1, STOPS - 1);
  const t = ease((clamped - from * span) / span);
  const a = SHOTS[from], b = SHOTS[to];
  return {
    shot: { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), zoom: lerp(a.zoom, b.zoom, t), side: lerp(a.side, b.side, t) },
    truck: lerp(TRUCK_AT[from], TRUCK_AT[to], t),
    stop: Math.min(Math.round(clamped / span), STOPS - 1),
  };
}

// The share of the scroll at which the camera has settled on a stop.
export const shareOf = (stop: number) => (stop + 0.05) / STOPS;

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
