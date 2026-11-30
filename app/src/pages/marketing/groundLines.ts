// The ground of the flythrough (Flythrough.tsx), drawn on a canvas behind
// the page: the coloured strip itself with the ticks along its edges, the
// lines across at the start of each row, and the streets that run alongside
// the road, with a streak of light travelling down each one, towards the
// reader, now and then. The strip and the streets carry on beyond the far
// end of the page, up the bend and off the top of the screen.
//
// Everything is drawn point by point along the sheet's true curve
// (flythroughPath.ts), so the strip's edges and the streets are smooth lines
// where the sheet bends up. The rows of the page are flat panels: anything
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

// How far ahead of the camera, on the flat ground, something has to stand
// for a point `lift` pixels up it (it faces the camera) to show `y` pixels
// from the top of the screen.
export function aheadFor(y: number, lift: number, cam: Camera): number {
  const eyeY = cam.eye * cam.height;
  return (cam.base - y - lift) / (Math.cos(cam.tilt) + ((y - eyeY) * Math.sin(cam.tilt)) / cam.perspective);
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

// A stretch of the strip in one colour, from `from` to `to` along the sheet.
export interface Band {
  from: number;
  to: number;
  colour: string;
}

// Joins neighbouring rows of the same colour into bands. `starts` is where
// the rows meet, with one more entry than there are rows.
export function bandsOf(starts: number[], colours: string[]): Band[] {
  const bands: Band[] = [];
  colours.forEach((colour, i) => {
    const last = bands[bands.length - 1];
    if (last && last.colour === colour) last.to = starts[i + 1];
    else bands.push({ from: starts[i], to: starts[i + 1], colour });
  });
  return bands;
}

export interface LineLook {
  // The colour of the lines, and how strongly each kind is drawn (0 to 1).
  colour: string;
  street: number;
  across: number;
  tick: number;
  // The light's colour, as "r, g, b".
  light: string;
}

export interface Ground {
  // How far the camera has travelled.
  at: number;
  // Half the strip's width, and how far the ground reaches beyond it.
  half: number;
  margin: number;
  bend: Bend;
  behind: number;
  ahead: number;
  bands: Band[];
  // Where the rows meet along the sheet, nearest first: its near end, each
  // join, and last its far end.
  starts: number[];
  // Whether there is ground beside the strip (not on a narrow screen).
  sides: boolean;
}

// How long a step along the sheet is, in pixels of ground.
const STEP = 14;
// The ticks along the strip's edges: how far apart, and from where to where
// out from the edge.
const TICK = { every: 24, near: 12, far: 26 };

// Draws the ground, and the streets' streaks of light as they are at
// `seconds` (null leaves the light out).
export function drawGround(ctx: CanvasRenderingContext2D, ground: Ground, cam: Camera, look: LineLook, seconds: number | null) {
  ctx.clearRect(0, 0, cam.width, cam.height);
  const { at, half, bend, starts } = ground;
  const near = starts[0] ?? 0;
  const far = starts[starts.length - 1] ?? 0;
  // What can be seen, and how much of it has the strip on it: the strip
  // starts at the page's near end and carries on past its far end.
  const low = at - ground.behind;
  const to = at + ground.ahead;
  const from = Math.max(near, low);
  if (to <= low) return;
  const middle = cam.width / 2;
  // Where the sheet's centre line shows at `d` along it, and how much
  // everything at that distance is scaled (null when behind the eye).
  const centre = (d: number) => {
    const on = pointAt(d - at, bend);
    const p = project(1, on.ahead, on.up, cam);
    return p && { y: p.y, scale: p.x - middle };
  };

  // The strip: each band filled between its two edges.
  ground.bands.forEach((band) => {
    // A pixel over at each end, so bands meet without a seam.
    const a = Math.max(from, band.from - 1);
    const b = band.to >= far ? to : Math.min(to, band.to + 1);
    if (b <= a) return;
    const count = Math.max(1, Math.ceil((b - a) / STEP));
    const edge: { y: number; scale: number }[] = [];
    for (let i = 0; i <= count; i += 1) {
      const c = centre(a + ((b - a) * i) / count);
      if (c) edge.push(c);
    }
    if (edge.length < 2) return;
    ctx.beginPath();
    edge.forEach((c, i) => (i ? ctx.lineTo(middle - half * c.scale, c.y) : ctx.moveTo(middle - half * c.scale, c.y)));
    for (let i = edge.length - 1; i >= 0; i -= 1) ctx.lineTo(middle + half * edge[i].scale, edge[i].y);
    ctx.closePath();
    ctx.fillStyle = band.colour;
    ctx.fill();
  });
  if (!ground.sides) return;

  ctx.strokeStyle = look.colour;
  ctx.lineWidth = 1;
  ctx.lineCap = 'butt';
  // Lines out from the strip at `d`, from `near` to `far` beyond its edge.
  const rungs = (ds: number[], near: number, far: number) => {
    ctx.beginPath();
    ds.forEach((d) => {
      const c = centre(d);
      if (!c) return;
      [-1, 1].forEach((side) => {
        ctx.moveTo(middle + side * (half + near) * c.scale, c.y);
        ctx.lineTo(middle + side * (half + far) * c.scale, c.y);
      });
    });
    ctx.stroke();
  };
  // A line across the ground at the far end of each row.
  ctx.globalAlpha = look.across;
  rungs(starts.filter((d) => d > near && d >= from && d <= to), 0, ground.margin);
  // Ticks along both edges of the strip.
  const ticks: number[] = [];
  for (let d = Math.ceil(from / TICK.every) * TICK.every; d <= to; d += TICK.every) ticks.push(d);
  ctx.globalAlpha = look.tick;
  rungs(ticks, TICK.near, TICK.far);

  // The streets, which run the whole way, with or without strip beside
  // them. The sheet's shape is the same under every one: work it out once.
  const count = Math.ceil((to - low) / STEP);
  const shape: ({ y: number; scale: number } | null)[] = [];
  for (let i = 0; i <= count; i += 1) shape.push(centre(low + ((to - low) * i) / count));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  [-1, 1].forEach((side, s) => STREETS.forEach((out, j) => {
    const x = side * (half + out);
    ctx.beginPath();
    let open = false;
    shape.forEach((c) => {
      if (!c) open = false;
      else if (open) ctx.lineTo(middle + x * c.scale, c.y);
      else {
        ctx.moveTo(middle + x * c.scale, c.y);
        open = true;
      }
    });
    ctx.strokeStyle = look.colour;
    ctx.globalAlpha = look.street;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (seconds === null) return;

    // The light comes towards the reader: bright at its head, the near end,
    // and fading out behind it. (streakHeads counts the other way, so it is
    // asked about the same stretch seen from the far side.)
    streakHeads(s * STREETS.length + j, seconds, -to, -low).forEach((mirrored) => {
      const head = -mirrored;
      const a = Math.max(low, head);
      const b = Math.min(to, head + STREAK);
      if (b - a < 4) return;
      const points: ScreenPoint[] = [];
      const steps = Math.ceil((b - a) / STEP);
      for (let i = 0; i <= steps; i += 1) {
        const c = centre(a + ((b - a) * i) / steps);
        if (c) points.push({ x: middle + x * c.scale, y: c.y });
      }
      if (points.length < 2) return;
      const tip = points[0];
      const tail = points[points.length - 1];
      const fade = ctx.createLinearGradient(tip.x, tip.y, tail.x, tail.y);
      // A streak cut short by the edge of what is drawn keeps its brightness
      // there.
      fade.addColorStop(0, `rgba(${look.light}, ${(1 - (a - head) / STREAK).toFixed(3)})`);
      fade.addColorStop(1, `rgba(${look.light}, ${(1 - (b - head) / STREAK).toFixed(3)})`);
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = fade;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
  }));
  ctx.globalAlpha = 1;
}
