// The lines on the ground either side of the flythrough's strip
// (Flythrough.tsx): rings spreading out from points along the road, like
// distance rings around a stop. On screen they show as long, sweeping curves
// that pass by as the camera flies forward.
//
// They are drawn on a canvas behind the page, point by point along the
// sheet's true curve (flythroughPath.ts), so they stay smooth where the
// sheet bends up; the rows of the page are flat panels and would put a
// corner in a line at every join. Rings of one group share a centre, and
// groups are kept far enough apart that no two lines ever cross.

import { pointAt, type Bend } from './flythroughPath';

// What the stylesheet and Flythrough.tsx set up: the screen, where the
// camera's spot on the ground sits on it, and the perspective.
export interface Camera {
  width: number;
  height: number;
  // The camera's spot on the ground, in pixels from the top of the screen.
  base: number;
  // The eye height (perspective origin) as a share of the screen's height.
  eye: number;
  // How far the ground is tilted away from the reader, in radians.
  tilt: number;
  perspective: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

// Where a point of the sheet shows on screen: `x` pixels across from the
// road's centre line, `ahead` of the camera along the ground and `up` above
// it. Null when the point is beside or behind the eye.
export function project(x: number, ahead: number, up: number, cam: Camera): ScreenPoint | null {
  const sin = Math.sin(cam.tilt);
  const cos = Math.cos(cam.tilt);
  const down = -ahead * cos - up * sin;
  const toward = -ahead * sin + up * cos;
  if (toward > cam.perspective * 0.9) return null;
  const scale = cam.perspective / (cam.perspective - toward);
  const eyeY = cam.eye * cam.height;
  return { x: cam.width / 2 + x * scale, y: eyeY + (cam.base + down - eyeY) * scale };
}

// One ring on the ground: its centre (across from the centre line, and along
// the sheet from its start) and its radius. One ring in each group is drawn
// stronger than the rest.
export interface Ring {
  x: number;
  d: number;
  radius: number;
  strong: boolean;
}

const PER_GROUP = 6;
const FIRST = 190;
const STEP = 215;
// How far the centres sit to one side of the centre line, alternately.
const OFFSET = 220;

// The rings for a sheet `length` long whose strip is `half` wide each side of
// the centre line. The smallest ring of a group clears the strip's edge.
export function ringsFor(half: number, length: number): Ring[] {
  const reach = half + OFFSET + FIRST + (PER_GROUP - 1) * STEP;
  // Further apart than two of the largest rings, so groups never touch.
  const spacing = reach * 2 + 180;
  const rings: Ring[] = [];
  for (let k = 0, d = 420; d - reach < length + 600; k += 1, d += spacing) {
    const x = k % 2 ? OFFSET : -OFFSET;
    for (let j = 0; j < PER_GROUP; j += 1) {
      rings.push({ x, d, radius: half + OFFSET + FIRST + j * STEP, strong: j === (k * 2 + 1) % PER_GROUP });
    }
  }
  return rings;
}

export interface LineLook {
  colour: string;
  fine: number;
  strong: number;
}

// Draws the rings for a camera that has travelled `at` along the sheet.
// Only what is within `behind` and `ahead` of the camera is drawn, and
// nothing under the strip (which covers it anyway).
export function drawRings(
  ctx: CanvasRenderingContext2D, rings: Ring[], at: number, half: number, bend: Bend, behind: number, ahead: number, cam: Camera, look: LineLook,
) {
  ctx.clearRect(0, 0, cam.width, cam.height);
  ctx.strokeStyle = look.colour;
  ctx.lineJoin = 'round';
  for (const ring of rings) {
    if (ring.d + ring.radius < at - behind || ring.d - ring.radius > at + ahead) continue;
    // Short steps: about 14px of ground each.
    const steps = Math.ceil((ring.radius * 2 * Math.PI) / 14);
    ctx.beginPath();
    let open = false;
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * 2 * Math.PI;
      const x = ring.x + ring.radius * Math.cos(a);
      const r = ring.d + ring.radius * Math.sin(a) - at;
      let p: ScreenPoint | null = null;
      if (Math.abs(x) > half && r > -behind && r < ahead) {
        const on = pointAt(r, bend);
        p = project(x, on.ahead, on.up, cam);
      }
      if (!p) open = false;
      else if (open) ctx.lineTo(p.x, p.y);
      else {
        ctx.moveTo(p.x, p.y);
        open = true;
      }
    }
    ctx.globalAlpha = ring.strong ? look.strong : look.fine;
    ctx.lineWidth = ring.strong ? 1.5 : 1;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
