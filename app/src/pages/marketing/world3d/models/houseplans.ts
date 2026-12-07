// How each kind of house is laid out on its plot: its blocks (the house, a wing, a garage), its roofs, where its
// door and drive are, and what is in its garden. Plain arithmetic, nothing of the 3D drawing's: the world's
// model (miniature.ts) asks it for the ground a house stands on, its lawn, drive and path; the house's drawer
// (houses.ts) asks the same question and draws the house on them. So the two always agree.
//
// A plot's own coordinates: u along the street (the world's x), v toward the street (the world's y), from the
// house's back left corner. The plot runs from u = -8 to 20 and from v = -7 to 17; the lane it faces starts at
// v = 18.5. A plot can be turned over, left to right, about the middle of the house (u = 6).

// One block of a house: its walls (u, v, w, d, h) and its roof. 'gx': a ridge along u; 'gy': a ridge along v
// (a gable toward the street); 'hip': hipped all round; 'lean': one slope, falling the way `fall` says; 'flat'.
export interface Block {
  u: number; v: number; w: number; d: number; h: number;
  roof: 'gx' | 'gy' | 'hip' | 'lean' | 'flat'; rise: number;
  fall?: 1 | -1;          // a lean-to's low side: toward +u (1) or -u
  garage?: boolean;       // its street face is a garage door
  open?: boolean;         // no walls: a roof on posts (a car port)
  door?: number;          // the front door, its middle along u
  bay?: number;           // a bay window on the street face, its middle along u
  dormers?: number;       // how many, on the slope the camera sees
  gable?: boolean;        // a window up in the gable toward the street
  porch?: { u0: number; u1: number; d: number; roof: 'lean' | 'gable' | 'flat' };
  floors: 1 | 2;
}
export type Yard = 'pool' | 'trampoline' | 'patio' | 'beds' | 'shed';
export type Edge = 'fence' | 'hedge' | 'open';
export interface Plan {
  kind: number; flip: boolean; bare: boolean;
  blocks: Block[];
  chimney: [number, number];                 // where it stands (u, v), on the first block's roof
  drive: { u: number; w: number; v: number } | null;   // from v out to the lane
  path: { u: number; v: number };            // from the door's step out to the lane
  car: [number, number] | null;              // a car on the drive (its middle)
  yard: Yard; edge: Edge;
  shed: [number, number, number, number] | null;       // u, v, w, d
  tree: [number, number, number][];          // garden trees: u, v, size
  bush: [number, number, number][];
}

export const PLOT = { u0: -8, u1: 20, v0: -7, v1: 17, lane: 18.5, laneWide: 4 };
export const KINDS = 6;

type Spec = Pick<Plan, 'blocks' | 'chimney' | 'drive' | 'path'> & { pad?: number };
const SPECS: Spec[] = [
  // 0: a cottage, its ridge along the street, two dormers, a porch, a garage at its side.
  {
    blocks: [
      { u: 0, v: 0, w: 12, d: 9, h: 5.2, roof: 'gx', rise: 3.7, door: 5.6, dormers: 2, floors: 1, porch: { u0: 3.6, u1: 7.6, d: 2.3, roof: 'lean' } },
      { u: 12, v: 1.2, w: 6, d: 7.2, h: 4.5, roof: 'gy', rise: 2.3, garage: true, floors: 1 },
    ],
    chimney: [2.6, 2.6], drive: { u: 12.4, w: 5.2, v: 8.4 }, path: { u: 5.6, v: 11.3 },
  },
  // 1: two floors, a gable to the street, a bay window, a lean-to garage.
  {
    blocks: [
      { u: 1.5, v: -1, w: 9, d: 11, h: 9.2, roof: 'gy', rise: 3.9, door: 3.5, bay: 7.4, gable: true, dormers: 0, floors: 2 },
      { u: 10.5, v: 2, w: 6, d: 7.6, h: 4.3, roof: 'lean', rise: 1.7, fall: 1, garage: true, floors: 1 },
    ],
    chimney: [3.2, 2.2], drive: { u: 10.9, w: 5.2, v: 9.6 }, path: { u: 3.5, v: 10.9 },
  },
  // 2: a long low house with a wing toward the street, a porch in the corner between them, a car port.
  {
    blocks: [
      { u: 0, v: 0, w: 13, d: 8, h: 5, roof: 'gx', rise: 3.3, door: 8.4, floors: 1, porch: { u0: 6.2, u1: 12.6, d: 2.6, roof: 'flat' } },
      { u: 0, v: 8, w: 6, d: 5.2, h: 5, roof: 'gy', rise: 2.6, gable: true, floors: 1 },
      { u: 13.8, v: 0.6, w: 5.4, d: 7.4, h: 4.1, roof: 'flat', rise: 0, open: true, floors: 1 },
    ],
    chimney: [10.2, 1.6], drive: { u: 14, w: 5, v: 0.4 }, path: { u: 8.4, v: 10.9 }, pad: 4.3,
  },
  // 3: a bungalow under a hipped roof, a gabled porch at its door, a garage of its own behind.
  {
    blocks: [
      { u: 0, v: 0, w: 12, d: 10, h: 5.3, roof: 'hip', rise: 3.3, door: 6, floors: 1, porch: { u0: 4.2, u1: 7.8, d: 2.4, roof: 'gable' } },
      { u: 13.6, v: -5.6, w: 5.8, d: 7, h: 4.2, roof: 'hip', rise: 2, garage: true, floors: 1 },
    ],
    chimney: [8.2, 3.4], drive: { u: 13.9, w: 5.2, v: 1.4 }, path: { u: 6, v: 12.5 },
  },
  // 4: two floors, its ridge along the street, a gabled bay standing forward, a portico, a garage at its side.
  {
    blocks: [
      { u: 0, v: 0, w: 12, d: 8.6, h: 9.2, roof: 'gx', rise: 3.3, door: 3.4, floors: 2, porch: { u0: 1.9, u1: 4.9, d: 2, roof: 'gable' } },
      { u: 7, v: 8.6, w: 5, d: 2.2, h: 9.2, roof: 'gy', rise: 2.5, gable: true, floors: 2 },
      { u: 12, v: 0.8, w: 6, d: 7.2, h: 4.5, roof: 'gx', rise: 2.2, garage: true, floors: 1 },
    ],
    chimney: [1.8, 2.4], drive: { u: 12.4, w: 5.2, v: 8 }, path: { u: 3.4, v: 10.7 },
  },
  // 5: a chalet: a steep roof down to low walls, a big dormer, a porch right across its front, a place to park.
  {
    blocks: [
      { u: 0.5, v: 0, w: 11, d: 10.5, h: 4.3, roof: 'gy', rise: 5.8, door: 3.6, gable: true, dormers: 1, floors: 1, porch: { u0: 0.5, u1: 11.5, d: 2.5, roof: 'lean' } },
    ],
    chimney: [3.2, 3], drive: { u: 13.4, w: 5.2, v: 1.5 }, path: { u: 3.6, v: 13.1 }, pad: 6.1,
  },
];

// A steady random number from a seed (the same every time the world is built).
export function pick(seed: number, k: number) {
  let h = Math.imul((seed | 0) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

// The plan of a house: its kind (0..KINDS - 1), whether it is turned over, whether it is `bare` (the house
// alone, no garage, drive or garden: where there is no room for a plot), and a seed for what is in its garden.
export function planOf(kind: number, flip: boolean, bare: boolean, seed: number): Plan {
  const spec = SPECS[((kind % KINDS) + KINDS) % KINDS];
  const fu = (u: number, w = 0) => (flip ? 12 - u - w : u);
  const blocks = spec.blocks.filter((b) => !bare || (!b.garage && !b.open)).map((b): Block => ({
    ...b, u: fu(b.u, b.w),
    fall: b.fall && flip ? (-b.fall as 1 | -1) : b.fall,
    door: b.door === undefined ? undefined : fu(b.door),
    bay: b.bay === undefined ? undefined : fu(b.bay),
    porch: b.porch && (flip ? { ...b.porch, u0: fu(b.porch.u1), u1: fu(b.porch.u0) } : b.porch),
  }));
  const drive = bare || !spec.drive ? null : { ...spec.drive, u: fu(spec.drive.u, spec.drive.w) };
  const yards: Yard[] = ['pool', 'trampoline', 'patio', 'beds', 'shed', 'patio', 'pool', 'beds'];
  const yard = yards[Math.floor(pick(seed, 1) * yards.length)];
  const edges: Edge[] = ['fence', 'hedge', 'open', 'fence', 'hedge'];
  const edge = edges[Math.floor(pick(seed, 2) * edges.length)];
  // (The side garden, where the pool or the patio is: the side the garage is not on.)
  const shedAt: [number, number, number, number] | null = !bare && (yard === 'shed' || yard === 'trampoline' || yard === 'beds') ? [fu(-6.6, 4), -5.6, 4, 3.2] : null;
  const car: [number, number] | null = drive && (spec.pad || pick(seed, 3) < 0.55) ? [drive.u + drive.w / 2, spec.pad ?? Math.max(drive.v + 4.6, 12.2)] : null;
  const tree: [number, number, number][] = bare ? [] : [[fu(-4.6), 12.6, 0.62 + pick(seed, 4) * 0.2]];
  if (!bare && kind !== 3 && pick(seed, 5) < 0.6) tree.push([fu(16.6), -3.4, 0.55 + pick(seed, 6) * 0.25]);
  const bush: [number, number, number][] = [];
  if (!bare) {
    if (pick(seed, 7) < 0.7) bush.push([fu(-6.4), 15, 0.7]);
    if (pick(seed, 8) < 0.5) bush.push([fu(2.2), -4.2, 0.9]);
    if (kind !== 3 && pick(seed, 9) < 0.6) bush.push([fu(11.4), -4.6, 0.8]);
  }
  return {
    kind, flip, bare, blocks, chimney: [fu(spec.chimney[0]), spec.chimney[1]], drive,
    path: { u: fu(spec.path.u), v: spec.path.v }, car, yard, edge, shed: shedAt, tree, bush,
  };
}

// The runs of fence or hedge along the street: the plot's width less the gate at the path and the drive's mouth
// (the plot's own coordinates along u). `last`: the plot has a hedge on its far side too.
export function frontRuns(plan: Plan, last: boolean): [number, number][] {
  const gaps: [number, number][] = [[plan.path.u - 1.05, plan.path.u + 1.05]];
  if (plan.drive) gaps.push([plan.drive.u - 0.35, plan.drive.u + plan.drive.w + 0.35]);
  let runs: [number, number][] = [[PLOT.u0 + 0.95, last ? PLOT.u1 - 0.95 : PLOT.u1]];
  for (const [g0, g1] of gaps) runs = runs.flatMap(([s0, s1]): [number, number][] => (g1 <= s0 || g0 >= s1 ? [[s0, s1]] : [[s0, g0], [g1, s1]])).filter(([s0, s1]) => s1 - s0 > 0.8);
  return runs;
}

// A house's tag carries its plan as numbers: `w` its kind, `s` its flags (1: turned over; 2: bare; 4: the last
// plot of its row, with a hedge on its far side too), `h` its colours, `every` its garden's seed.
export const FLIP = 1, BARE = 2, LAST = 4;
