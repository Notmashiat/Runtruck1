// The railway along the south ('railway'), in lengths of up to 60 units: a bed of pale ballast with sloping
// shoulders, concrete sleepers across it, and two steel rails standing proud on them, their heads polished
// bright. Where the road south crosses the line, a level crossing: a concrete deck as high as the rails, eased
// down to the road either side, the rails going on across it at their own height, and a crossbuck at each side.
// At the line's western end, a buffer stop. Out over the sea, the causeway: a bank of rock armour, its sides
// sloping down into the water, the ballast laid along its crest.
//
// The train runs on the rails' heads: RAIL_TOP (vehicles.ts) is how high they are, and the train is lifted by it.
import { BufferGeometry, ExtrudeGeometry, Matrix4, Shape } from 'three';
import { CROSSING_XS, DECK, RAIL_Y } from '../../miniature';
import { smooth } from '../path';
import type { Paint, Shapes } from '../geometry';
import type { Drawer } from './common';
import { shell } from './port';
import { RAIL_TOP } from './vehicles';

const GAUGE = 1.9;          // from the line's middle to each rail's
const BED = 0.2, SLEEPER = 0.12, PITCH = 2.0;
const HALF = 6.0;           // half a level crossing's width along the line: the road's

const cache = new Map<string, BufferGeometry>();
// A side view (u across the line, z up) made solid one unit long, along x.
function section(key: string, pts: number[]): BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    const s = new Shape();
    s.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]);
    g = new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    cache.set(key, g);
  }
  return g;
}
const BALLAST = () => section('ballast', [-4.5, 0, 4.5, 0, 3.3, BED, -3.3, BED]);
// (The causeway's bank: its foot well under the water, its crest just above it, the ballast's foot set in it.)
const BANK = () => section('bank', [-7, -0.6, 7, -0.6, 5, 0.06, -5, 0.06]);
const z0 = BED + SLEEPER;
const RAIL = () => section('rail', [
  -0.22, z0, 0.22, z0, 0.22, z0 + 0.05, 0.07, z0 + 0.07, 0.07, z0 + 0.12, 0.13, z0 + 0.13, 0.13, RAIL_TOP,
  -0.13, RAIL_TOP, -0.13, z0 + 0.13, -0.07, z0 + 0.12, -0.07, z0 + 0.07, -0.22, z0 + 0.05,
]);
const m = new Matrix4();
// A section laid along x from x0, `len` long, about the line y.
function lay(out: Shapes, g: BufferGeometry, x0: number, len: number, y: number, paint: Paint) {
  m.set(0, 0, len, x0, 0, 1, 0, 0, -1, 0, 0, y, 0, 0, 0, 1);
  out.add(g, m, paint);
}

// Where roads cross the line: the stretches of x the crossing takes (the road; its kerbs stop at the line).
const CROSSINGS: [number, number][] = CROSSING_XS.map((x) => [x - HALF, x + HALF]);

export const railway: Drawer = (tag, _boxes, out) => {
  const y = RAIL_Y;
  if (tag.s === 2) {
    // The causeway's bank, along the line.
    lay(out, BANK(), tag.x, tag.w ?? 60, y, { top: 'rock', side: 'rock' });
    return;
  }
  const x0 = tag.x, x1 = tag.x + (tag.w ?? 60);
  // The stretches of plain line, between crossings.
  let runs: [number, number][] = [[x0, x1]];
  for (const [c0, c1] of CROSSINGS) {
    runs = runs.flatMap(([s, e]): [number, number][] => (c1 <= s || c0 >= e ? [[s, e]] : [...(c0 > s ? [[s, c0] as [number, number]] : []), ...(c1 < e ? [[c1, e] as [number, number]] : [])]));
    if (c1 > x0 && c0 < x1) crossing(out, (c0 + c1) / 2);
  }
  for (const [s, e] of runs) {
    lay(out, BALLAST(), s, e - s, y, { top: 'rock', side: 'rock' });
    for (const g of [-GAUGE, GAUGE]) lay(out, RAIL(), s, e - s, y + g, { top: 'metal', side: 'steel' });
    // Sleepers, on a pitch counted from the line's start, so that lengths join without a seam.
    const first = Math.ceil((s - 120 + 0.4) / PITCH) * PITCH + 120;
    for (let sx = first; sx + 0.4 < e; sx += PITCH) shell(out, sx - 0.32, y - 3.3, BED, 0.64, 6.6, SLEEPER, 'concrete', 'yz');
  }
  if (tag.s === 1) {
    // The buffer stop at the line's end.
    out.box(x0 + 0.4, y - 2.6, BED, 1.2, 5.2, 1.6, { top: 'dark', side: 'steel' }, 0.08);
    out.box(x0 + 1.55, y - 2.2, 1.0, 0.25, 4.4, 0.8, 'white');
    for (const s of [-1, 1]) out.box(x0 + 1.6, y + s * 1.2 - 0.3, 1.1, 0.3, 0.6, 0.6, 'taillamp');
  }
};

// The crossing's deck, across the line (miniature.ts: DECK, deckAt): level with the rails' heads, all but their
// last few hundredths, and eased down to the road either side (under the road's surface at its feet).
const DECK_SHAPE = () => {
  const z = (u: number) => DECK.top * smooth((DECK.foot - u) / (DECK.foot - DECK.flat));
  const pts = [-DECK.foot, -0.02, DECK.foot, -0.02];
  for (let i = 8; i >= 0; i--) { const u = DECK.flat + ((DECK.foot - DECK.flat) * i) / 8; pts.push(u, z(u)); }
  for (let i = 0; i <= 8; i++) { const u = DECK.flat + ((DECK.foot - DECK.flat) * i) / 8; pts.push(-u, z(u)); }
  return section('deck', pts);
};
// A level crossing about x: a concrete deck as high as the rails, eased down to the road (vehicles ride over
// it: miniature.ts, deckPose), the rails going on across it at the line's own height (the train runs on their
// heads all the way: RAIL_TOP), and a crossbuck on a post at each side.
function crossing(out: Shapes, x: number) {
  const y = RAIL_Y, half = HALF;
  // (A hair inside the road's width: its sides never lie in the kerbs' faces.)
  lay(out, DECK_SHAPE(), x - half + 0.03, 2 * half - 0.06, y, { top: 'concrete', side: 'concrete' });
  for (const g of [-GAUGE, GAUGE]) lay(out, RAIL(), x - half, 2 * half, y + g, { top: 'metal', side: 'steel' });
  for (const [px, py] of [[x - half - 2.2, y + 5.2], [x + half + 2.2, y - 5.2]]) {
    out.cylinder(px, py, 0, 0.12, 4.6, 'white', 0.1, 6);
    for (const s of [-1, 1]) out.rod([px - 1.05, py + 0.16, 4.1 - s * 0.75], [px + 1.05, py + 0.16, 4.1 + s * 0.75], 0.14, 'white', 4);
  }
}
