// The shade in corners and creases, baked into the world as it is built (ambient occlusion): how much of the
// sky each corner of the standing world cannot see for what stands round it. Worked out once, from a map of how
// high the world stands at each spot (its boxes, 0.8 of a unit to a cell), and kept in each corner of the meshes
// (geometry.ts: the first byte of `aothin`): drawing it costs nothing each frame, and it never moves or
// shimmers.
//
// For each corner, the sky it faces is looked at in six directions, near and a little further off: what stands
// higher than the corner there, in its own half of the sky (a wall looks out, not back into itself), takes
// from its light. So a wall darkens where another stands close in front of it, under a canopy or an eave, in an
// alley, at the foot of a plant room on a roof; and a roof darkens round a taller one beside it.
import type { BufferAttribute, BufferGeometry } from 'three';
import type { Box, World } from '../miniature';

const CELL = 0.8, INV = 1 / CELL;
const STEP = 4; // heights are kept in quarter units, up to 63.75
const DX = new Float64Array(6), DY = new Float64Array(6);
for (let i = 0; i < 6; i++) { const a = ((i + 0.25) / 6) * Math.PI * 2; DX[i] = Math.cos(a); DY[i] = Math.sin(a); }
const NEAR = 1.3, FAR = 3.6;

export interface Heights { h: Uint8Array; x0: number; y0: number; nx: number; ny: number }

export function heights(world: World): Heights {
  const xs = world.ground.map((p) => p[0]), ys = world.ground.map((p) => p[1]);
  const x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4;
  const nx = Math.ceil((Math.max(...xs) + 4 - x0) / CELL), ny = Math.ceil((Math.max(...ys) + 4 - y0) / CELL);
  const h = new Uint8Array(nx * ny);
  const put = (b: Box) => {
    // (Thin things, a pole or a rail, shade nothing worth the while; nor does light.)
    if (b.mat === 'beam' || b.w < 0.5 || b.d < 0.5) return;
    const top = Math.min(255, Math.round((b.z + b.h) * STEP));
    // Every cell whose middle is inside the box.
    const i0 = Math.max(0, Math.ceil((b.x - x0) / CELL - 0.5)), i1 = Math.min(nx - 1, Math.floor((b.x + b.w - x0) / CELL - 0.5));
    const j0 = Math.max(0, Math.ceil((b.y - y0) / CELL - 0.5)), j1 = Math.min(ny - 1, Math.floor((b.y + b.d - y0) / CELL - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (h[j * nx + i] < top) h[j * nx + i] = top;
  };
  world.boxes.forEach(put);
  return { h, x0, y0, nx, ny };
}

// Bakes the shade into a mesh of the standing world (in the 3D drawing's coordinates: y up). `rough`: looking
// only a little further off (for nature: trees and hills, whose shade is softer and less seen).
export function bakeCorners(g: BufferGeometry, hf: Heights, rough = false): void {
  const p = g.getAttribute('position') as BufferAttribute, n = g.getAttribute('normal') as BufferAttribute;
  const out = g.getAttribute('aothin') as BufferAttribute;
  const pa = p.array as Float32Array, na = n.array as Float32Array, oa = out.array as Uint8Array;
  const { h, x0, y0, nx: cw, ny: ch } = hf;
  const at = (x: number, y: number) => {
    const i = ((x - x0) * INV) | 0, j = ((y - y0) * INV) | 0;
    return i < 0 || j < 0 || i >= cw || j >= ch ? 0 : h[j * cw + i] * (1 / STEP);
  };
  for (let v = 0; v < p.count; v++) {
    const nz = na[v * 3 + 1];
    if (nz < -0.5) continue;                     // (what faces down is never seen)
    const x = pa[v * 3], z = pa[v * 3 + 1], y = pa[v * 3 + 2];
    const nx = na[v * 3], ny = na[v * 3 + 2];
    // A step out from the surface, so as not to look at itself.
    const hl = Math.sqrt(nx * nx + ny * ny);
    const side = hl > 0.2;
    const ux = side ? nx / hl : 0, uy = side ? ny / hl : 0;
    const sx = x + ux * 0.9, sy = y + uy * 0.9;
    let occ = 0, weight = 0;
    for (let d = 0; d < 6; d++) {
      const dx = DX[d], dy = DY[d];
      const w = (side ? dx * ux + dy * uy : 0) + 0.45;
      if (w <= 0) continue;
      weight += w;
      let o = 0, dh = 0;
      if (!rough) {
        dh = at(sx + dx * NEAR, sy + dy * NEAR) - z;
        if (dh > 0.05) o = dh / Math.sqrt(dh * dh + NEAR * NEAR);
      }
      dh = at(sx + dx * FAR, sy + dy * FAR) - z;
      if (dh > 0.05) o = Math.max(o, dh / Math.sqrt(dh * dh + FAR * FAR));
      occ += w * o;
    }
    // (What faces up sees most of the sky whatever stands round it: a roof or a canopy darkens only a little.)
    let a = weight > 0 ? (occ / weight) * (side ? 1 : 0.6) : 0;
    // At the foot of something standing on something else (a plant room on a roof, a box on a stack): the
    // crease where the two meet, as the ground's own shade has it at the foot of a wall. (Not on nature's
    // tall terraces: a corner's shade spreads over its whole face, and a cliff would darken all the way up.)
    if (hl > 0.5 && !rough) {
      const under = at(sx, sy);
      const above = z - under;
      if (under > 0.3 && above >= -0.05 && above < 1.6) a = Math.max(a, 0.45 * (1 - Math.max(0, above) / 1.6));
    }
    oa[v * 2] = Math.round(Math.min(1, a) * 255);
  }
  out.needsUpdate = true;
}
