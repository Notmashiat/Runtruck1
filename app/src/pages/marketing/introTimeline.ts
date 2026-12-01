// The way into the flythrough (TruckIntro.tsx), as a function of how far the
// page has been scrolled. It opens on a photograph: the front of a truck in
// a dark garage, lamps off. Scrolling switches its lamps on; then its grille
// opens like a window (a slit down the middle, then the whole grille) with
// the website showing through it, and the window grows, while the picture
// draws slowly closer, until it covers the screen and the website is all
// there is.
//
// Nothing here runs on a timer: scroll, and it moves; stop, and it stops.
// `p` is the opening's progress, 0 at the top of the page and 1 when it is
// over. Places on the photograph are shares of its width and height.

export const clamp01 = (n: number) => (n > 1 ? 1 : n > 0 ? n : 0);
const span = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// How much scrolling the opening takes, for a screen `h` tall.
export const introLength = (h: number): number => Math.round(h * 1.7);

// The opening's progress for a scroll position.
export const progressAt = (scrollY: number, h: number): number => clamp01(scrollY / Math.max(1, introLength(h)));

// — the photograph —

// Its size in pixels, and where things are on it: the mesh of the grille
// (inside its chrome surround, with the rounding of its corners as a share
// of the photo's width), the two headlamps, the light bar in the bumper and
// the two fog lamps under it.
export const PHOTO = { w: 2400, h: 1600 };
export const GRILLE = { left: 0.243, top: 0.302, right: 0.642, bottom: 0.64, r: 0.026 };
export const LAMPS = [{ x: 0.15, y: 0.585 }, { x: 0.743, y: 0.585 }];
export const BAR = { left: 0.26, right: 0.628, y: 0.786 };
export const FOGS = [{ x: 0.182, y: 0.822 }, { x: 0.708, y: 0.822 }];

// The middle of the grille: what the picture is centred on and closes in on.
export const FOCUS = { x: (GRILLE.left + GRILLE.right) / 2, y: (GRILLE.top + GRILLE.bottom) / 2 };

// Where the photograph sits on a screen w by h, before it draws closer: wide
// enough to put the grille in the middle of the screen with both headlamps
// in view. On a wide screen it covers the screen; on a tall, narrow one it
// is a band across the middle with the dark above and below it.
export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}
export function frameFor(w: number, h: number): Frame {
  const shape = PHOTO.w / PHOTO.h;
  const width = Math.max(w * 1.13, Math.min(h * shape, w * 1.4));
  const height = width / shape;
  const centred = h / 2 - FOCUS.y * height;
  // Where it covers the screen, it is not moved so far that an edge shows.
  const top = height >= h ? Math.min(0, Math.max(h - height, centred)) : centred;
  return { left: w / 2 - FOCUS.x * width, top, width, height };
}

// — what happens when —

// How bright the lamps are (0 off, 1 on): they come on with the first of
// the scrolling.
export const lightAt = (p: number): number => smooth(span(p, 0.04, 0.3));

// How far their glow has spread, once they are on (0 to 1).
export const bloomAt = (p: number): number => span(p, 0.3, 1);

// How much closer the picture has drawn: 1 at first, half as large again by
// the end.
export const zoomAt = (p: number): number => 1 + 0.5 * smooth(span(p, 0.15, 1));

// How far the window in the grille has opened across (0 a closed slit, 1 the
// whole grille). It starts once the lamps are on.
export const slitAt = (p: number): number => smooth(span(p, 0.34, 0.6));

// How far the window has grown from the grille towards the edges of the
// screen (0 to 1).
export const growAt = (p: number): number => smooth(span(p, 0.56, 0.96));

// The "scroll" hint fades as soon as scrolling starts.
export const hintAt = (p: number): number => 1 - span(p, 0, 0.06);

// — the window —

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  r: number;
}

// Where the grille's mesh shows on screen, with the picture `zoom` closer
// (it closes in on the middle of the grille).
export function grilleOnScreen(frame: Frame, zoom: number): Rect {
  const fx = frame.left + FOCUS.x * frame.width;
  const fy = frame.top + FOCUS.y * frame.height;
  const x = (u: number) => fx + (frame.left + u * frame.width - fx) * zoom;
  const y = (v: number) => fy + (frame.top + v * frame.height - fy) * zoom;
  return { left: x(GRILLE.left), top: y(GRILLE.top), right: x(GRILLE.right), bottom: y(GRILLE.bottom), r: GRILLE.r * frame.width * zoom };
}

// The window onto the website at `p`, on a screen w by h: null while it is
// shut. It opens across the grille, then grows until it is a little larger
// than the screen.
export function windowAt(p: number, w: number, h: number): Rect | null {
  const slit = slitAt(p);
  if (slit <= 0) return null;
  const g = grilleOnScreen(frameFor(w, h), zoomAt(p));
  const mid = (g.left + g.right) / 2;
  const half = Math.max(1, ((g.right - g.left) / 2) * slit);
  const grow = growAt(p);
  const over = 24;
  return {
    left: lerp(mid - half, -over, grow),
    top: lerp(g.top, -over, grow),
    right: lerp(mid + half, w + over, grow),
    bottom: lerp(g.bottom, h + over, grow),
    r: g.r,
  };
}

// The shape to clip the photograph's layer to, for a screen w by h:
// everything except the window (an SVG path, drawn with the even-odd rule).
// Null while the window is shut; 'gone' once it covers the screen.
export function windowPath(w: number, h: number, win: Rect | null): string | null {
  if (!win) return null;
  const { left, top, right, bottom } = win;
  if (left <= 0 && top <= 0 && right >= w && bottom >= h) return 'gone';
  const r = Math.min(win.r, (right - left) / 2, (bottom - top) / 2);
  const n = (v: number) => v.toFixed(1);
  return [
    `M0 0H${n(w)}V${n(h)}H0Z`,
    `M${n(left + r)} ${n(top)}H${n(right - r)}A${n(r)} ${n(r)} 0 0 1 ${n(right)} ${n(top + r)}`,
    `V${n(bottom - r)}A${n(r)} ${n(r)} 0 0 1 ${n(right - r)} ${n(bottom)}`,
    `H${n(left + r)}A${n(r)} ${n(r)} 0 0 1 ${n(left)} ${n(bottom - r)}`,
    `V${n(top + r)}A${n(r)} ${n(r)} 0 0 1 ${n(left + r)} ${n(top)}Z`,
  ].join('');
}
