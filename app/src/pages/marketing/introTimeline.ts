// The landing page's opening, as a function of how far it has been
// scrolled (`p`, 0 at the top of the page, 1 when the opening is done).
// Nothing here runs on a timer: scroll, and it moves; stop, and it stops.
//
//   0.00–0.12  a thin line opens in the middle of the paper
//   0.12–0.32  the line widens into a tall window onto the road
//   0.32–0.55  the window grows to fill the screen
//   0.04–0.86  the truck's headlamps and grille come out of the dark, fill
//              the screen and pass the camera
//   0.86–0.97  the headline and buttons appear in the dark it leaves

export const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const span = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// How much of the road shows, as a CSS clip-path for the window onto it.
export function clipAt(p: number): string {
  const line = smooth(span(p, 0.02, 0.12));
  const open = smooth(span(p, 0.12, 0.32));
  const full = smooth(span(p, 0.32, 0.55));
  // Top and bottom: nothing, then a tall line, a little taller as a window, then the edges.
  const top = lerp(lerp(50, 16, line), 11, open) * (1 - full);
  // The sides: a 2px line, then a window a fifth of the screen wide, then the edges.
  const side = lerp(50, 39, open) * (1 - full);
  const hair = (1 - open) * (1 - full);
  const round = lerp(2, 20, open) * (1 - full);
  return `inset(${top.toFixed(3)}% calc(${side.toFixed(3)}% - ${hair.toFixed(3)}px) round ${round.toFixed(2)}px)`;
}

// The words on the paper: how far they have moved apart (0 to 1) and how
// much of them is left (1 to 0).
export function wordsAt(p: number): { apart: number; shown: number } {
  return { apart: smooth(span(p, 0.12, 0.42)), shown: 1 - span(p, 0.26, 0.44) };
}

// How far the truck's grille is from the camera, in metres: negative is
// ahead of it, positive is past it. Each bit of scroll brings it closer by
// the same proportion, so it grows at a steady pace on screen all the way
// in; the last stretch takes it through the camera.
export const TRUCK_START = -140;
export const TRUCK_CLOSE = -1.2;
export const TRUCK_END = 3;
export function truckAt(p: number): number {
  const t = span(p, 0.04, 0.86);
  if (t < 0.9) return TRUCK_START * (TRUCK_CLOSE / TRUCK_START) ** (t / 0.9);
  return lerp(TRUCK_CLOSE, TRUCK_END, (t - 0.9) / 0.1);
}

// The headline, summary and buttons, 0 to 1.
export const uiAt = (p: number): number => smooth(span(p, 0.86, 0.97));

// The "scroll" hint on the paper fades as soon as scrolling starts.
export const hintAt = (p: number): number => 1 - span(p, 0, 0.04);
