// The streets on the ground either side of the flythrough's strip
// (Flythrough.tsx): lines that run alongside the road, with a streak of light
// travelling up each one now and then.
//
// They are drawn on a canvas behind the page, point by point along the
// sheet's true curve (flythroughPath.ts), so each street is one smooth line
// where the sheet bends up. The rows of the page are flat panels: a line
// drawn on them gets a corner at every join.
//
// The streets run halfway between the lines of lots that Roadside.tsx lays
// out, so neither a street nor its light ever crosses a tower.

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

// Where the streets run, in pixels out from the strip's edge: halfway
// between Roadside.tsx's lines of lots, and one beyond the last.
export const STREETS = [240, 480, 720, 960, 1200, 1440];

// A streak of light on a street: how long it is, and for the street numbered
// `n`, how fast it travels (pixels of ground a second), how far apart the
// streaks follow one another, and where the first one starts. The streets
// differ, so the streaks never move in step.
export const STREAK = 340;
export function streakOf(n: number) {
  return {
    speed: 380 + ((n * 7) % 5) * 55,
    gap: 2600 + ((n * 5) % 4) * 420,
    start: ((n * 0.377) % 1) * 2600,
  };
}

// Where the heads of a street's streaks are at `seconds`, for the stretch of
// the sheet from `from` to `to`: every streak any part of which is on it.
export function streakHeads(n: number, seconds: number, from: number, to: number): number[] {
  const { speed, gap, start } = streakOf(n);
  const first = (((start + speed * seconds) % gap) + gap) % gap;
  const heads: number[] = [];
  for (let head = first + Math.ceil((from - first) / gap) * gap; head - STREAK < to; head += gap) heads.push(head);
  return heads;
}

export interface LineLook {
  // The streets' colour, and how strongly they are drawn (0 to 1).
  colour: string;
  strength: number;
  // The light's colour, as "r, g, b".
  light: string;
}

export interface Ground {
  // How far the camera has travelled, and how long the sheet is.
  at: number;
  length: number;
  // Half the strip's width: the streets start beyond it.
  half: number;
  bend: Bend;
  behind: number;
  ahead: number;
}

// How long a step along a street is, in pixels of ground.
const STEP = 14;

// Draws the streets, and their streaks of light as they are at `seconds`
// (null draws the streets alone).
export function drawStreets(ctx: CanvasRenderingContext2D, ground: Ground, cam: Camera, look: LineLook, seconds: number | null) {
  ctx.clearRect(0, 0, cam.width, cam.height);
  const { at, half, bend } = ground;
  const from = Math.max(0, at - ground.behind);
  const to = Math.min(ground.length, at + ground.ahead);
  if (to <= from) return;

  // The sheet's shape is the same under every street: work it out once, as
  // seen down the centre line.
  const count = Math.ceil((to - from) / STEP);
  const shape: (ScreenPoint | null)[] = [];
  for (let i = 0; i <= count; i += 1) {
    const on = pointAt(from + ((to - from) * i) / count - at, bend);
    shape.push(project(1, on.ahead, on.up, cam));
  }
  const middle = cam.width / 2;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  [-1, 1].forEach((side, s) => STREETS.forEach((out, j) => {
    const x = side * (half + out);
    ctx.beginPath();
    let open = false;
    shape.forEach((p) => {
      if (!p) open = false;
      // A point 1px off the centre line shows how much everything at that
      // distance is scaled.
      else if (open) ctx.lineTo(middle + x * (p.x - middle), p.y);
      else {
        ctx.moveTo(middle + x * (p.x - middle), p.y);
        open = true;
      }
    });
    ctx.strokeStyle = look.colour;
    ctx.globalAlpha = look.strength;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (seconds === null) return;

    // The light: bright at its head, fading out behind it.
    streakHeads(s * STREETS.length + j, seconds, from, to).forEach((head) => {
      const a = Math.max(from, head - STREAK);
      const b = Math.min(to, head);
      if (b - a < 4) return;
      const points: ScreenPoint[] = [];
      const steps = Math.ceil((b - a) / STEP);
      for (let i = 0; i <= steps; i += 1) {
        const on = pointAt(a + ((b - a) * i) / steps - at, bend);
        const p = project(x, on.ahead, on.up, cam);
        if (p) points.push(p);
      }
      if (points.length < 2) return;
      const tail = points[0];
      const tip = points[points.length - 1];
      const fade = ctx.createLinearGradient(tail.x, tail.y, tip.x, tip.y);
      // A streak cut short by the end of the sheet keeps its brightness there.
      fade.addColorStop(0, `rgba(${look.light}, ${((a - (head - STREAK)) / STREAK).toFixed(3)})`);
      fade.addColorStop(1, `rgba(${look.light}, ${(1 - (head - b) / STREAK).toFixed(3)})`);
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = fade;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
  }));
}
