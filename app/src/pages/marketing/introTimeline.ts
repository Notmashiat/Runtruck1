// The way into the flythrough (TruckIntro.tsx), as a function of how far the
// page has been scrolled (`p`, 0 at the top of the page, 1 when the opening
// is over). Nothing here runs on a timer: scroll, and it moves; stop, and it
// stops.
//
//   0.00–0.10  a thin line opens down the middle of the cover
//   0.10–0.28  the line widens into a tall window onto a truck's grille,
//              and the cover's three words draw apart and fade
//   0.28–0.50  the window grows to fill the screen
//   0.30–0.58  as it grows, the truck's lamps come on
//   0.60–0.84  their light spreads, in the website's own background colour,
//              until it has covered the grille
//   0.82–0.98  that fades, and the website is there

export const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const span = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// How much scrolling the opening takes, for a screen `h` tall.
export const introLength = (h: number): number => Math.round(h * 2.4);

// The opening's progress for a scroll position.
export const progressAt = (scrollY: number, h: number): number => clamp01(scrollY / Math.max(1, introLength(h)));

// How much of the grille shows, as a CSS clip-path for the window onto it.
export function clipAt(p: number): string {
  const line = smooth(span(p, 0.02, 0.1));
  const open = smooth(span(p, 0.1, 0.28));
  const full = smooth(span(p, 0.28, 0.5));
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
  return { apart: smooth(span(p, 0.08, 0.4)), shown: 1 - span(p, 0.2, 0.38) };
}

// The "scroll" hint fades as soon as scrolling starts.
export const hintAt = (p: number): number => 1 - span(p, 0, 0.04);

// How far on the lamps are (0 to 1): they come on as the window grows.
export const lightAt = (p: number): number => smooth(span(p, 0.3, 0.58));

// How far the lamps' light has spread over the grille (0 to 1).
export const washAt = (p: number): number => smooth(span(p, 0.6, 0.84));

// How much of the whole opening is left (1 to 0): once the light has
// covered the grille, it fades to the website behind it.
export const leftAt = (p: number): number => 1 - smooth(span(p, 0.82, 0.98));

// How close the picture of the grille is: a little closer at first, easing
// back to its own size as the window opens on it.
export const zoomAt = (p: number): number => lerp(1.14, 1, smooth(span(p, 0.06, 0.52)));

// — the picture of the grille —

// The picture is a square, 1600 units a side, with the grille in its middle
// (760 units across and as tall) and a headlamp near each side edge.
// Where it sits on a screen w by h: centred, large enough for a wide screen
// to be filled top to bottom with the whole grille in view, and small
// enough on a narrow one for the grille to fit across. Its edges are dark,
// so where it does not reach the edge of the screen it fades into the dark
// behind it.
export const ART = 1600;
export const GRILLE = 760;
export interface Frame {
  left: number;
  top: number;
  side: number;
}
export function frameFor(w: number, h: number): Frame {
  const side = Math.min(w * (ART / (GRILLE + 60)), Math.max(h * 1.3, Math.min(w, h * 1.9)));
  return { left: (w - side) / 2, top: (h - side) / 2, side };
}
