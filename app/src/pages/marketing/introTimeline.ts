// The way into the flythrough (TruckIntro.tsx), as a function of how far the
// page has been scrolled. It is night, and the face of a truck comes straight
// at the camera with its lights on. As it closes in, its grille opens like a
// window: first a slit down its middle, then the whole opening, with the
// website showing through it. Then the grille reaches the screen and passes
// its edges, and the website is all there is.
//
// Nothing here runs on a timer: scroll, and it moves; stop, and it stops.
// `p` is the opening's progress, 0 at the top of the page and 1 when it is
// over. Lengths on the truck are in metres and on the screen in pixels.

export const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const span = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);

// How much scrolling the opening takes, for a screen `h` tall.
export const introLength = (h: number): number => Math.round(h * 2.2);

// The opening's progress for a scroll position.
export const progressAt = (scrollY: number, h: number): number => clamp01(scrollY / Math.max(1, introLength(h)));

// — the camera and the grille —

// The opening in the truck's grille: its size, how high its middle is off
// the road (the camera rides at that height, so the opening stays in the
// middle of the screen) and how rounded its corners are.
export const OPENING = { w: 1.16, h: 1.12, y: 1.36, r: 0.12 };
// How far off the truck is to begin with.
export const START = 34;

const DEG = Math.PI / 180;
// The camera sees about 58° across, so the lamps leave by the sides of any
// screen; on a tall, narrow screen it is held to 75° up and down.
export function verticalFov(aspect: number): number {
  return Math.min(75, (2 * Math.atan(Math.tan(29 * DEG) / aspect)) / DEG);
}
// How many pixels a metre covers on screen, one metre from the camera.
const focal = (w: number, h: number): number => h / 2 / Math.tan((verticalFov(w / Math.max(1, h)) / 2) * DEG);

// How close the grille has to come for its opening to cover the screen.
export function endDistance(w: number, h: number): number {
  const f = focal(w, h);
  return 0.96 * Math.min((OPENING.w * f) / w, (OPENING.h * f) / h);
}

// How far off the grille is when the approach is `t` done (0 to 1). Each
// bit of scroll brings it closer by the same proportion, so it grows at a
// steady pace on screen all the way in.
export function distanceAt(t: number, w: number, h: number): number {
  return START * (endDistance(w, h) / START) ** clamp01(t);
}

// The grille's opening as it shows on screen: its middle, size and corners.
export interface Hole {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}
export function holeAt(t: number, w: number, h: number): Hole {
  const scale = focal(w, h) / distanceAt(t, w, h);
  return { x: w / 2, y: h / 2, w: OPENING.w * scale, h: OPENING.h * scale, r: OPENING.r * scale };
}

// — what happens when —

// How much of the approach is done: all of it a little before the end, so
// the last of the scroll is on the website alone.
export const approachAt = (p: number): number => span(p, 0, 0.96);

// How far the window in the grille has opened across (0 a closed slit, 1 the
// whole opening). It starts once the grille is about a third of the screen
// tall.
export const slitAt = (p: number): number => smooth(span(p, 0.52, 0.8));

// The "scroll" hint fades as soon as scrolling starts.
export const hintAt = (p: number): number => 1 - span(p, 0, 0.06);

// The shape to clip the night scene to, for a screen w by h: everything
// except the window in the grille (an SVG path, drawn with the even-odd
// rule). Null while the window is shut; 'gone' once it covers the screen.
export function holePath(w: number, h: number, hole: Hole, slit: number): string | null {
  if (slit <= 0) return null;
  const width = Math.max(2, hole.w * slit);
  const left = hole.x - width / 2;
  const top = hole.y - hole.h / 2;
  if (left <= 0 && top <= 0 && left + width >= w && top + hole.h >= h) return 'gone';
  const r = Math.min(hole.r, width / 2, hole.h / 2);
  const n = (v: number) => v.toFixed(1);
  const right = left + width;
  const bottom = top + hole.h;
  return [
    `M0 0H${n(w)}V${n(h)}H0Z`,
    `M${n(left + r)} ${n(top)}H${n(right - r)}A${n(r)} ${n(r)} 0 0 1 ${n(right)} ${n(top + r)}`,
    `V${n(bottom - r)}A${n(r)} ${n(r)} 0 0 1 ${n(right - r)} ${n(bottom)}`,
    `H${n(left + r)}A${n(r)} ${n(r)} 0 0 1 ${n(left)} ${n(bottom - r)}`,
    `V${n(top + r)}A${n(r)} ${n(r)} 0 0 1 ${n(left + r)} ${n(top)}Z`,
  ].join('');
}
