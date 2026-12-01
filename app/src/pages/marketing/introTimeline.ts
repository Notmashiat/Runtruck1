// The way into the flythrough (TruckIntro.tsx). It plays by itself when the
// page opens, once, and takes DURATION seconds. `p` is how far through it is,
// 0 at the start and 1 when it is over.
//
//   0.00–0.07  black
//   0.07–0.42  slowly, the front of a truck comes up out of the dark, a
//              little dimmed, its lamps off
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

// How much of the truck has come up out of the dark (0 to 1).
export const showAt = (p: number): number => smooth(span(p, 0.07, 0.42));

// How far on the lamps are (0 to 1). Until they are, the picture is dimmed.
export const lightAt = (p: number): number => smooth(span(p, 0.47, 0.63));

// How far the website's background has come up over the picture (0 to 1).
export const washAt = (p: number): number => smooth(span(p, 0.68, 0.92));

// How much of the whole opening is left (1 to 0).
export const leftAt = (p: number): number => 1 - smooth(span(p, SKIP_TO, 1));

// How close the picture is: a little closer as it comes up, easing back to
// its own size by the time the lamps are on, then drifting closer again very
// slowly.
export const zoomAt = (p: number): number => lerp(1.08, 1, smooth(span(p, 0.07, 0.63))) + 0.04 * span(p, 0.63, 1);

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
