// How the ground is changed by what stands on it, kind by kind: baked, with the soft shade at the foot of things
// (scene.ts: bakeGround), into the ground's texture, as two more channels the ground's shader reads:
//
//   WORN  ground worn bare: gravel and dust round a yard, a building's foot, a silo's footing, a fairground's
//         trampled grass; and, at its strongest, trodden earth (a barn's cart tracks).
//   LUSH  ground grown over: weeds and grass tufts along a wall's foot, a house's beds and bushes, the grass that
//         creeps out from a lawn's or a field's edge.
//
// Each is stamped as a soft shape (its value inside, fading out `soft` units beyond its edge); the shader breaks
// its edge up with noise, so nothing shows the stamp's straight line. (World coordinates: x, y on the ground.)
import type { Box, Patch, Tag, TagKind } from '../miniature';

export const WORN = 2, LUSH = 3;
// A rectangle from (ax, ay) to (bx, by), or a disc within it (`round`: 2 a circle, more a rounded square), its
// value `v` inside, fading to nothing `soft` beyond its edge, smoothly, into `channel`.
export type Stamp = (channel: number, ax: number, ay: number, bx: number, by: number, v: number, soft: number, round?: number) => void;

// What moves or floats, grows, or is the land itself: none of it changes the ground at its foot here.
const NONE = new Set<TagKind>(['car', 'van', 'rig', 'boxtruck', 'plane', 'sailboat', 'ship', 'tug', 'liner', 'duck', 'swan', 'buoy',
  'rowboat', 'balloon', 'cow', 'container', 'tree', 'pine', 'orchard', 'massif', 'islet', 'pier', 'jetty', 'railway', 'wheel',
  'crane', 'pavement', 'delineator', 'guardrail', 'roofsign', 'bigtop', 'carousel']);
// Built things that stand on bare ground: a gravel strip worn round their foot, weeds along the wall.
const BUILT = new Set<TagKind>(['building', 'shed', 'kiosk', 'hut', 'cabin', 'hangar', 'crusher', 'elevator', 'observatory', 'lighthouse',
  'tower', 'shelter', 'mast', 'plant', 'porch', 'crates', 'dock', 'tent', 'marquee', 'stall', 'stand', 'screen', 'floodlight', 'campfire',
  'parasol', 'quarry']);
// Fairground and festival things: the grass round them trampled wide.
const TRAMPLED = new Set<TagKind>(['tent', 'marquee', 'stall', 'stand', 'screen', 'floodlight', 'campfire', 'parasol']);
// Posts and street furniture: a tuft of weeds at the foot.
const POSTS = new Set<TagKind>(['lamp', 'roadsign', 'signal', 'bollard', 'bin', 'seat', 'bench', 'pump']);

// The footprint of what stands on the ground (not up on something), and its height.
function footprint(boxes: Box[]): { x0: number; y0: number; x1: number; y1: number; h: number } | undefined {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, h = 0;
  for (const b of boxes) {
    if (b.z > 0.3 || b.mat === 'beam') continue;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.d); h = Math.max(h, b.h);
  }
  return x0 < x1 ? { x0, y0, x1, y1, h } : undefined;
}

export function dress(tag: Tag, boxes: Box[], stamp: Stamp) {
  const k = tag.kind;
  if (NONE.has(k) || (tag.z ?? 0) > 0.3) return;
  if (k === 'barn') {
    // A barn: grass tufts all round its stone base, and before its doors (its +y face, the doors in the middle)
    // a wide apron of trodden earth and gravel with two cart tracks running out of it.
    const b = boxes[0], x = tag.x, y = tag.y, w = tag.w ?? b.w, d = tag.d ?? b.d, cx = x + w / 2;
    const dw = Math.min(w * 0.46, 9);
    stamp(LUSH, x, y, x + w, y + d, 0.62, 1.6);
    stamp(WORN, x - 0.5, y, x + w + 0.5, y + d, 0.42, 2.2);
    stamp(WORN, cx - dw / 2 - 2.2, y + d - 1, cx + dw / 2 + 2.2, y + d + 7, 0.66, 4.5);
    for (const s of [-1, 1]) stamp(WORN, cx + s * 1.7 - 0.35, y + d, cx + s * 1.7 + 0.35, y + d + 15, 1, 1.1);
    return;
  }
  if (k === 'silo') {
    // A silo: a ring of gravel round its concrete footing, a few weeds where the gravel ends.
    const b = boxes[0], cx = b.x + b.w / 2, cy = b.y + b.d / 2, r = b.w / 2 + 1.4;
    stamp(WORN, cx - r, cy - r, cx + r, cy + r, 0.72, 2.2, 2);
    stamp(LUSH, cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, 0.45, 1.6, 2);
    return;
  }
  if (k === 'watertower') {
    // A water tower: gravel under it, out to its legs' feet.
    stamp(WORN, tag.x - 7, tag.y - 7, tag.x + 7, tag.y + 7, 0.62, 2.6, 2);
    return;
  }
  if (k === 'turbine') {
    // A wind turbine: a rounded square pad of gravel round its foot, for the cranes that put it up.
    stamp(WORN, tag.x - 3.4, tag.y - 3.4, tag.x + 3.4, tag.y + 3.4, 0.8, 1.8, 4);
    stamp(LUSH, tag.x - 4.4, tag.y - 4.4, tag.x + 4.4, tag.y + 4.4, 0.35, 1.8, 4);
    return;
  }
  if (k === 'solar') {
    // A row of solar panels, up on its frame: gravel under it.
    const w = tag.w ?? 0, d = tag.d ?? 0;
    stamp(WORN, tag.x - 0.4, tag.y - 0.4, tag.x + w + 0.4, tag.y + d + 0.4, 0.5, 1.6);
    return;
  }
  if (k === 'canopy') {
    // The fuel station's canopy, up on its posts: the forecourt under it worn and stained.
    const w = tag.w ?? 0, d = tag.d ?? 0;
    stamp(WORN, tag.x, tag.y, tag.x + w, tag.y + d, 0.55, 3);
    return;
  }
  const f = footprint(boxes);
  if (!f) return;
  if (k === 'house') {
    // A house: beds and bushes along its walls.
    stamp(LUSH, f.x0, f.y0, f.x1, f.y1, 0.8, 2.0);
    return;
  }
  if (POSTS.has(k)) {
    const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    stamp(LUSH, cx - 0.3, cy - 0.3, cx + 0.3, cy + 0.3, 0.65, 1.0, 2);
    if (k === 'bench' || k === 'seat' || k === 'pump') stamp(WORN, f.x0, f.y0, f.x1, f.y1, 0.55, 1.4);
    return;
  }
  if (BUILT.has(k)) {
    if (TRAMPLED.has(k)) { stamp(WORN, f.x0, f.y0, f.x1, f.y1, 0.6, 4); return; }
    stamp(WORN, f.x0, f.y0, f.x1, f.y1, 0.46, Math.min(4, 2 + f.h * 0.06));
    stamp(LUSH, f.x0, f.y0, f.x1, f.y1, 0.55, 1.0);
  }
}

// What lies flat on the ground: a yard's gravel verge round it, a lawn's or a field's grass creeping out past its
// edge (each read where the yard or the lawn feathers into the ground, scene.ts, so the two meet with no seam).
export function dressFlat(p: Patch, stamp: Stamp) {
  if (p.kind !== 'plaza' && p.kind !== 'pasture' && p.kind !== 'wheat' && p.kind !== 'soil') return;
  const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  if (p.kind === 'plaza') stamp(WORN, x0, y0, x1, y1, 0.6, 3.2);
  else if (p.kind === 'pasture') stamp(LUSH, x0, y0, x1, y1, 0.62, 3.2);
  else stamp(LUSH, x0, y0, x1, y1, 0.42, 1.8);
}

// Which edges of a rectangular yard or lawn lie against the open ground (and so feather into it), as bits: 1 its
// -x edge, 2 its +x edge, 4 its -y edge, 8 its +y edge. An edge against anything else (a road, another yard, a
// lawn, a building's wall) stays as it is. `covered` says whether a point is under something else.
export function openEdges(x0: number, y0: number, x1: number, y1: number, covered: (x: number, y: number) => boolean): number {
  let bits = 0;
  const n = 9, o = 0.6;
  const edges: [number, (t: number) => [number, number]][] = [
    [1, (t) => [x0 - o, y0 + (y1 - y0) * t]],
    [2, (t) => [x1 + o, y0 + (y1 - y0) * t]],
    [4, (t) => [x0 + (x1 - x0) * t, y0 - o]],
    [8, (t) => [x0 + (x1 - x0) * t, y1 + o]],
  ];
  for (const [bit, at] of edges) {
    let open = 0;
    for (let i = 0; i < n; i++) { const [x, y] = at((i + 0.5) / n); if (!covered(x, y)) open++; }
    if (open * 3 >= n * 2) bits |= bit;
  }
  return bits;
}
