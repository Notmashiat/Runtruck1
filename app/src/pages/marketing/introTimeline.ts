// The way into the flythrough (TruckIntro.tsx). It plays by itself when the
// page opens, once, and takes DURATION seconds. `p` is how far through it is,
// 0 at the start and 1 when it is over.
//
//   0.00–0.06  the cover, still
//   0.06–0.14  a thin line opens down the middle of the cover
//   0.14–0.30  the line widens into a tall window onto the front of a truck
//              in the dark, lamps off, and the cover's three words draw
//              apart and fade
//   0.30–0.44  the window grows to fill the screen
//   0.47–0.63  the truck's lamps come on
//   0.68–0.92  slowly, the website's own background colour comes up over
//              the picture while the lamps' glow spreads
//   0.88–1.00  that fades, and the website is there

export const DURATION = 6.4;

export const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const span = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Where skipping jumps to: the start of the last fade, so even a skipped
// opening ends softly.
export const SKIP_TO = 0.88;

// It plays once for each time the page is loaded: coming back to the landing
// page from elsewhere in the app does not play it again.
let played = false;
export const introPending = (): boolean => !played;
export const markIntroPlayed = (): void => {
  played = true;
};

// How much of the truck shows, as a CSS clip-path for the window onto it.
export function clipAt(p: number): string {
  const line = smooth(span(p, 0.06, 0.14));
  const open = smooth(span(p, 0.14, 0.3));
  const full = smooth(span(p, 0.3, 0.44));
  // Top and bottom: nothing, then a tall line, a little taller as a window,
  // then the edges of the screen.
  const top = lerp(lerp(50, 18, line), 13, open) * (1 - full);
  // The sides: a 2px line, then a window a fifth of the screen wide, then
  // the edges.
  const side = lerp(50, 39, open) * (1 - full);
  const hair = (1 - open) * (1 - full);
  const round = lerp(2, 22, open) * (1 - full);
  return `inset(${top.toFixed(3)}% calc(${side.toFixed(3)}% - ${hair.toFixed(3)}px) round ${round.toFixed(2)}px)`;
}

// The words on the cover: how far they have drawn apart (0 to 1) and how
// much of them is left (1 to 0).
export function wordsAt(p: number): { apart: number; shown: number } {
  return { apart: smooth(span(p, 0.12, 0.42)), shown: 1 - span(p, 0.2, 0.36) };
}

// How far on the lamps are (0 to 1). Until they are, the picture is dimmed.
export const lightAt = (p: number): number => smooth(span(p, 0.47, 0.63));

// How far the website's background has come up over the picture (0 to 1).
export const washAt = (p: number): number => smooth(span(p, 0.68, 0.92));

// How much of the whole opening is left (1 to 0).
export const leftAt = (p: number): number => 1 - smooth(span(p, SKIP_TO, 1));

// How close the picture is: a little closer at first, easing back to its own
// size as the window opens on it, then drifting closer again very slowly.
export const zoomAt = (p: number): number => lerp(1.1, 1, smooth(span(p, 0.08, 0.46))) + 0.04 * span(p, 0.46, 1);

// — the picture —

// The photograph is 2000 by 1058, black all round, with the truck's grille
// in its middle and a headlamp at about a seventh of the way in from each
// side. Where it sits on a screen w by h: centred, and as large as it can
// be with both headlamps still in view. On a wide screen that covers the
// screen, or all but a strip at the top and bottom; on a tall, narrow one it
// is a band across the middle. The black round it carries on from its own.
export const PHOTO = { w: 2000, h: 1058 };
// Where each headlamp is, as a share of the photo's width and height.
export const LAMPS = [{ x: 0.148, y: 0.553 }, { x: 0.852, y: 0.553 }];
export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}
export function frameFor(w: number, h: number): Frame {
  const shape = PHOTO.w / PHOTO.h;
  const narrow = w < h;
  const width = Math.max(w, Math.min(h * shape, w / (narrow ? 0.82 : 0.9)));
  const height = width / shape;
  return { left: (w - width) / 2, top: (h - height) / 2, width, height };
}
