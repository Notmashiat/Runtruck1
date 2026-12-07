// Day to night and back, as ink: when the theme is switched, the new one
// floods out from the switch like ink dropped in water, and covers the page.
//
// How. The page itself changes theme at once and stays the live page: it
// can be clicked, hovered and scrolled throughout. Over it, the browser's
// View Transitions API holds a picture of the page as it was (the old
// theme). Two canvases the size of the window are drawn every frame with the
// same "matte" (lib/inkMatte.ts): how far the ink has got, white where it
// has reached. One lies in the page and multiplies it (the new theme, only
// where there is ink); the other lies over the old picture and multiplies
// that by the opposite (the old theme, only where there is none); and the
// second result is added to the first. Every pixel is therefore
// old × (1 − a) + new × a, with a soft edge where the matte is grey: at the
// start exactly the old page, at the end exactly the new one. The rules
// that stack the layers this way are at the end of styles/shell.css.
//
// Switched again while the ink is still spreading, the flood under way
// rushes to cover the page and the next one sets off from the switch behind
// it; the page keeps wearing one theme until then (lib/theme.ts: holdTheme).
// Scroll, or click or type anywhere else meanwhile, and the ink hurries out
// of the way; a dialog opening ends it there and then.
//
// Browsers do not agree on how such layers are put together, so the same
// result is reached in one of three ways (INK_MODES below), each checked on
// that browser's own engine: Chromium (Chrome, Edge and the like), Firefox,
// and WebKit (Safari, and every browser on an iPhone or iPad). Anywhere
// else, or when the device asks for reduced motion, the theme simply changes.

import { createInkMatte, INK_SECONDS, type InkMatte } from './inkMatte';
import { prefersReducedMotion } from './scrollFx';
import { readText, writeText } from './storage';
import { getTheme, holdTheme, wantedTheme, type Theme } from './theme';

export interface Point { x: number; y: number }

// How fast the ink runs: the matte's own flood (lib/inkMatte.ts) takes 2.2 seconds, and is played at
// one and a half times that speed, so the page is covered in a little under a second and a half.
const SPEED = 1.5;
// The first frame already shows the splash, not an empty page.
const FIRST_STEP = SPEED / 60;
// A stalled frame slows the ink down rather than making it jump (seconds).
const MAX_STEP = 1 / 24;
// Once the person has moved on to something else, the ink is gone within this (seconds).
const HURRY = 0.16;
// A flood that another is waiting behind covers the page within this (seconds).
const GIVE_WAY = 0.3;
// No frame for this long (ms): nobody is watching, or something is wrong, and the ink ends where it is.
const STALLED = 1500;

// How fast a flood that is `t` seconds in must run to be over within
// `within` seconds (never slower than it already runs).
export function hurried(t: number, rate: number, within: number, seconds = INK_SECONDS): number {
  return Math.max(rate, (seconds - t) / within);
}

// How many canvas pixels to a CSS pixel: the screen's own density, but no
// more pixels in all than `budget` (the ink's edge is soft enough not to
// need them).
export function veilScale(width: number, height: number, density: number, budget: number): number {
  const area = Math.max(1, width * height);
  return Math.max(0.25, Math.min(density, Math.sqrt(budget / area)));
}

// How well the device kept up, from the milliseconds between its frames
// (the first few, while things start up, are left out). Smooth is 60 frames
// a second or better; slow is under about 45.
export function pace(gaps: number[]): 'smooth' | 'slow' | 'very slow' | 'unknown' {
  const steady = gaps.slice(3);
  if (steady.length < 24) return 'unknown';
  const mid = middle(steady);
  return mid > VERY_SLOW ? 'very slow' : mid > SLOW ? 'slow' : 'smooth';
}
const SLOW = 22;       // ms between frames: under about 45 frames a second
const VERY_SLOW = 44;  // under about 23
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

// How the two themes are laid together, which depends on the browser's engine:
//   under  Chromium. The page stays out of the transition, and the transition's layer (the old
//          picture, cut by its canvas) is added onto the live page (cut by the other canvas).
//   over   Firefox, whose transition layer will not blend with the page under it: the page is
//          pictured live inside the transition and added there instead. Clicks pass through.
//   mask   WebKit, which does not blend layers of this kind at all: no blending, one canvas.
//          The page stays out of the transition and the old picture over it is cut away by
//          the canvas as a CSS mask, transparent where the ink has reached.
export type InkMode = 'under' | 'over' | 'mask';

interface Nav { userAgent: string; userAgentData?: { brands?: Array<{ brand: string; version: string }> } }
// What the engine can do tells the three apart: only WebKit has CSS canvases, only Firefox element() images.
interface Can { cssCanvas: boolean; mozElement: boolean }

// Which way this browser lays the ink, or null where it does not get the ink: an engine or a
// version this was not checked against (`anyVersion` lets those through: see SWITCH_KEY).
export function inkMode(nav: Nav, can: Can, anyVersion = false): InkMode | null {
  const ua = nav.userAgent;
  const at = (found: RegExpExecArray | null) => (found ? Number(found[1]) : 0);
  if (can.cssCanvas) {
    // Safari, or any browser on an iPhone or iPad (all of which are Safari underneath, numbered like the system).
    const version = at(/Version\/(\d+)/.exec(ua)) || at(/\bOS (\d+)_/.exec(ua));
    return anyVersion || version >= WEBKIT_MIN ? 'mask' : null;
  }
  if (can.mozElement) return anyVersion || at(/Firefox\/(\d+)/.exec(ua)) >= FIREFOX_MIN ? 'over' : null;
  const brand = nav.userAgentData?.brands?.find((b) => b.brand === 'Chromium');
  const chromium = brand ? Number(brand.version) : at(/(?:Chrome|Chromium)\/(\d+)/.exec(ua));
  return chromium >= CHROMIUM_MIN || (anyVersion && chromium > 0) ? 'under' : null;
}
const CHROMIUM_MIN = 125;
const FIREFOX_MIN = 155;
const WEBKIT_MIN = 26;

// — how many pixels the canvases get, learned from how the device keeps up —

const BUDGETS = [0.5e6, 1.0e6, 2.1e6];
const LEVEL_KEY = 'runtruck-ink-level';
// In this key, 'off' turns the ink off on this browser, and 'force' lets it
// run anywhere: on a graphics card emulated in software (which is how it is
// tested) and in versions of a browser it has not been checked in. Opening any page with
// ?ink=force, ?ink=off or ?ink=auto in its address sets it.
const SWITCH_KEY = 'runtruck-ink';
let level = -1;
let slowRuns = 0;

function budget(): number {
  if (level < 0) {
    const saved = readText(LEVEL_KEY);
    level = saved !== null && /^[0-2]$/.test(saved) ? Number(saved) : BUDGETS.length - 1;
  }
  return BUDGETS[level];
}

function learn(gaps: number[]) {
  const kept = pace(gaps);
  if (kept === 'unknown') return;
  if (kept === 'smooth') { slowRuns = 0; return; }
  if (level > 0) {
    level = Math.max(0, level - (kept === 'very slow' ? 2 : 1));
    writeText(LEVEL_KEY, String(level));
  } else slowRuns += 1;
}

// — the two canvases —

interface Veil {
  shows: 'new' | 'old';   // which theme's share this canvas holds
  mask: boolean;          // drawn as transparency, for a CSS mask (the canvas is then a CSS canvas, not in the page)
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  matte: InkMatte | null; // null while the graphics card has taken the context back
}

// WebKit's CSS canvases: a canvas with a name, which a stylesheet can use as an image with -webkit-canvas(name).
type CssCanvases = Document & { getCSSCanvasContext?: (kind: string, name: string, width: number, height: number) => unknown };
const MASK_CANVAS = 'ink-matte';   // the name is also in styles/shell.css
const cssCanvas = (width: number, height: number) =>
  (document as CssCanvases).getCSSCanvasContext?.('webgl', MASK_CANVAS, width, height) as WebGLRenderingContext | null | undefined;

let mode: InkMode | null | undefined;
function inkModeHere(): InkMode | null {
  if (mode !== undefined) return mode;
  if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function'
    || typeof CSS === 'undefined' || typeof CSS.supports !== 'function' || !CSS.supports('selector(:active-view-transition)')) return (mode = null);
  const can: Can = {
    cssCanvas: typeof (document as CssCanvases).getCSSCanvasContext === 'function',
    mozElement: CSS.supports('mask-image', '-moz-element(#ink)'),
  };
  mode = inkMode(navigator, can, readText(SWITCH_KEY) === 'force');
  if (mode !== 'mask' && !CSS.supports('mix-blend-mode', 'plus-lighter')) mode = null;
  return mode;
}

let veils: Veil[] | null = null;
let unusable = false;

function build(): boolean {
  if (veils) return veils.every((v) => v.matte);
  if (unusable || typeof document === 'undefined') return false;
  document.querySelectorAll('.ink-veil').forEach((el) => el.remove());
  const masked = inkModeHere() === 'mask';
  const made: Veil[] = [];
  try {
    for (const shows of masked ? ['old'] as const : ['old', 'new'] as const) {
      let canvas: HTMLCanvasElement;
      let gl: WebGLRenderingContext | null | undefined;
      if (masked) {
        gl = cssCanvas(1, 1);
        canvas = gl?.canvas as HTMLCanvasElement;
      } else {
        canvas = document.createElement('canvas');
        canvas.className = `ink-veil ink-veil-${shows}`;
        canvas.setAttribute('aria-hidden', 'true');
        canvas.width = 1;
        canvas.height = 1;
        gl = canvas.getContext('webgl', {
          alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false,
          // Not on a graphics card emulated in software: there the ink would stutter.
          failIfMajorPerformanceCaveat: readText(SWITCH_KEY) !== 'force',
        });
      }
      if (!gl || !canvas) throw new Error('ink: no WebGL');
      const veil: Veil = { shows, mask: masked, canvas, gl, matte: null };
      made.push(veil);
      gl.disable(gl.DITHER);
      veil.matte = createInkMatte(gl);
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        veil.matte = null;
        if (run) finish(run);
      });
      canvas.addEventListener('webglcontextrestored', () => {
        try {
          gl.disable(gl.DITHER);
          veil.matte = createInkMatte(gl);
        } catch {
          unusable = true;
        }
      });
    }
  } catch {
    unusable = true;
    made.forEach((v) => v.canvas?.remove());
    return false;
  }
  made.forEach((v) => { if (!v.mask) document.body.append(v.canvas); });
  veils = made;
  return true;
}

// Gets the canvases and their shaders ready ahead of the first switch, when
// the browser has a quiet moment, so that switch does not wait for them.
export function warmInk(): void {
  if (veils || unusable || typeof window === 'undefined' || !supported()) return;
  const go = () => {
    if (run || !build()) return;
    // One small frame, so the graphics card has really built the shaders.
    draw({ origin: { x: 0, y: 0 }, seed: 1, t: INK_SECONDS / 2 }, [1, 1]);
    veils?.forEach((v) => v.matte?.release());
  };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(go, { timeout: 4000 });
  else window.setTimeout(go, 1200);
}

const supported = () => inkModeHere() !== null;

// Gives a canvas its size. (A CSS canvas is sized by asking for it again.)
function resize(v: Veil, w: number, h: number) {
  if (v.canvas.width === w && v.canvas.height === h) return;
  if (v.mask) cssCanvas(w, h);
  else {
    v.canvas.width = w;
    v.canvas.height = h;
  }
}

// A popup open over the page (as a modal: the website's live demo opens the
// app's popups in place, inside it, where the ink reaches them like the rest).
function modalOpen(): boolean {
  try {
    return Boolean(document.querySelector('dialog:modal'));
  } catch {
    return Boolean(document.querySelector('dialog[open]'));
  }
}

// Whether a flood can run right now.
function able(): boolean {
  return supported() && !prefersReducedMotion() && document.visibilityState === 'visible'
    && readText(SWITCH_KEY) !== 'off' && slowRuns < 2 && !modalOpen() && build();
}

// Sizes both canvases to the window. Returns canvas pixels per CSS pixel, each way.
function fit(): [number, number] {
  const width = document.documentElement.clientWidth || window.innerWidth;
  const height = document.documentElement.clientHeight || window.innerHeight;
  const scale = veilScale(width, height, window.devicePixelRatio || 1, budget());
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  for (const v of veils ?? []) resize(v, w, h);
  return [w / width, h / height];
}

interface Flood {
  origin: Point;   // where it starts, in the window (CSS pixels)
  seed: number;    // no two floods spread alike
  t: number;       // seconds it has been spreading
}

// Draws the flood into both canvases: the share of the page the ink has
// reached into one, and the rest into the other (the same picture, turned
// inside out), so the two always add up to the whole page.
function draw(flood: Flood, [kx, ky]: [number, number]): boolean {
  for (const v of veils ?? []) {
    const { gl, matte, canvas } = v;
    if (!matte || gl.isContextLost()) return false;
    gl.viewport(0, 0, canvas.width, canvas.height);
    matte.draw({
      t: flood.t, origin: [flood.origin.x * kx, flood.origin.y * ky], size: [canvas.width, canvas.height], seed: flood.seed,
      invert: v.shows === 'old', mask: v.mask,
    });
  }
  return true;
}

// — holding a scrolled page still —

// Chrome stops blending the layers this rests on once the window itself is
// scrolled more than a few thousand pixels down (measured: from about 4,800
// px, the two themes are simply added together, a washed-out page). Pages
// that scroll inside a panel, as the app's do, never get there; a long page
// that scrolls the whole window, such as the landing page, does. So for the
// switch the page is held still where it is, looking exactly the same, with
// the window at its top: the page is moved up by the amount it was scrolled,
// and, in the engines where the page is pictured inside the transition,
// whatever sticks while the page scrolls (marked data-ink-pin) is set
// where it is stuck. Afterwards everything is put back,
// the scroll included, in the same moment, so no frame shows the difference.
// Pages that want to ignore the scroll this causes can look for ink-lock on
// <html>.
function holdStill(): () => void {
  const y = window.scrollY;
  if (y <= 0) return () => undefined;
  const root = document.documentElement, body = document.body;
  // Whatever sticks: where it is stuck now, as an offset from where it would sit.
  // (Not where the page stays under the ink as it is, Chromium's way: there what sticks goes on sticking to the
  // window's top through all this, and taking it out of its place makes the browser lay out everything in it,
  // which on a page as big as the landing page is most of the wait before the ink moves.)
  const pins = inkModeHere() === 'under' ? [] : [...document.querySelectorAll<HTMLElement>('[data-ink-pin]')].map((el) => {
    const stuck = el.getBoundingClientRect();
    const was = { position: el.style.position, top: el.style.top };
    el.style.position = 'relative';
    el.style.top = '0px';
    const flat = el.getBoundingClientRect();
    return { el, was, top: stuck.top - flat.top };
  });
  pins.forEach((p) => { p.el.style.top = `${p.top}px`; });
  // The page moved up by its own margin (a margin, not a position or a transform: those would set it apart from
  // the layers the ink blends with), and the window put at its top.
  const was = { marginTop: body.style.marginTop, behavior: root.style.scrollBehavior };
  const margin = parseFloat(getComputedStyle(body).marginTop) || 0;
  root.classList.add('ink-lock');
  root.style.scrollBehavior = 'auto';
  body.style.marginTop = `${margin - y}px`;
  window.scrollTo(window.scrollX, 0);
  return () => {
    // (Anything scrolled meanwhile is kept.)
    const more = window.scrollY;
    body.style.marginTop = was.marginTop;
    pins.forEach((p) => Object.assign(p.el.style, p.was));
    window.scrollTo(window.scrollX, y + more);
    root.style.scrollBehavior = was.behavior;
    root.classList.remove('ink-lock');
  };
}

// — one flood, from the click until the ink has settled —

interface Run {
  vt: ViewTransition | null;
  phase: 'picture' | 'ink' | 'over';   // the browser is taking its picture; the ink is spreading; done
  flood: Flood;
  rate: number;                 // seconds of the matte's flood to a second of the clock: SPEED, or more once told to hurry
  more: Array<() => void>;      // changes asked for while the picture was being taken
  release: (() => void) | null; // lets go of the held theme
  next: { origin: Point; from: Element | null } | null;   // where the flood waiting behind this one sets off from
  hold: Animation | null;       // keeps the transition open while the ink spreads
  still: (() => void) | null;   // lets a scrolled page go again (see holdStill)
  scale: [number, number];
  last: number;
  frame: number;
  watch: number;                // the timer that ends a flood whose frames have stopped coming
  gaps: number[];
  rushed: boolean;
  held: Element | null;         // the switch, kept looking hovered while the browser has lost track of the pointer
  onAct: (e: Event) => void;
  onMove: () => void;
  onHide: () => void;
}

let run: Run | null = null;

const newSeed = () => Math.floor(Math.random() * 4096) / 8;

// Changes the page's colours in one go: nothing fades from the old ones to
// the new (the ink is what takes the page from one to the other). The new
// colours are worked out once, there and then, and every fade that set off
// is put straight at its end; the switch's knob is left to slide and turn
// (its colour goes with everything else). Doing it this way, not by a rule
// that forbids fades while the colours change, costs a big page one
// working-out of its styles, not three.
function flip(change: () => void) {
  try {
    change();
  } finally {
    void document.documentElement.offsetWidth;
    for (const fade of document.getAnimations?.() ?? []) {
      if (typeof CSSTransition === 'undefined' || !(fade instanceof CSSTransition)) continue;
      const on = fade.effect instanceof KeyframeEffect ? fade.effect.target : null;
      const moves = fade.transitionProperty === 'transform' || fade.transitionProperty === 'opacity';
      if (moves && on?.matches('.ui-theme-knob, .ui-theme-knob-face')) continue;
      try {
        fade.finish();
      } catch {
        // One that cannot be finished is left to run.
      }
    }
  }
}

const ACTS = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;

function start(origin: Point, held: Element | null, change: () => void) {
  const root = document.documentElement;
  const before: Theme = getTheme();
  const state: Run = {
    vt: null, phase: 'picture', flood: { origin, seed: newSeed(), t: 0 }, rate: SPEED, more: [], release: null, next: null, hold: null, still: null,
    scale: fit(), last: 0, frame: 0, watch: 0, gaps: [], rushed: false, held,
    // Anything done elsewhere: the ink hurries out of the way. (The switch itself starts another flood instead.)
    onAct: (e) => {
      if (e.target instanceof Element && e.target.closest('[data-ink]')) return;
      state.rate = hurried(state.flood.t, state.rate, HURRY);
      state.rushed = true;
    },
    // The pointer has moved: the browser knows again what it is over.
    onMove: () => {
      state.held?.classList.remove('ink-held');
      state.held = null;
    },
    onHide: () => { if (document.visibilityState !== 'visible') finish(state); },
  };
  run = state;
  // While it takes its picture, the browser stops tracking what the pointer is over, and the switch
  // would lose its hovered look for a frame or two: it is held on until the pointer next moves.
  held?.classList.add('ink-held');
  // A scrolled page is held still at the window's top, as it looks (see holdStill).
  state.still = holdStill();
  // The page as it is now becomes the transition's picture of the old theme, kept apart from the page itself.
  root.classList.add('ink-prep');
  try {
    state.vt = document.startViewTransition(() => {
      root.classList.remove('ink-prep');
      root.classList.add('ink-run', `ink-${inkModeHere() ?? 'under'}`);
      flip(() => {
        change();
        state.more.splice(0).forEach((more) => more());
      });
      state.phase = 'ink';
      draw(state.flood, state.scale);  // all old, until the first frame
    });
  } catch {
    root.classList.remove('ink-prep');
    held?.classList.remove('ink-held');
    state.still?.();
    run = null;
    change();
    return;
  }
  // The flood's figure is worked out while the browser takes its picture.
  for (const v of veils ?? []) {
    v.matte?.prepare({ origin: [origin.x * state.scale[0], origin.y * state.scale[1]], size: [v.canvas.width, v.canvas.height], seed: state.flood.seed });
  }
  state.vt.ready.then(() => begin(state, before), () => undefined);
  state.vt.finished.then(() => finish(state), () => finish(state));
}

function begin(state: Run, before: Theme) {
  if (run !== state || state.phase !== 'ink') return;
  // The theme is as it was (switched there and back before the picture was taken): there is nothing to flood.
  if (getTheme() === before) { finish(state); return; }
  try {
    state.hold = document.documentElement.animate({ opacity: [1, 1] }, { duration: 3_600_000, pseudoElement: '::view-transition-group(ink-old)' });
  } catch {
    finish(state);
    return;
  }
  state.flood.t = FIRST_STEP;
  if (!draw(state.flood, state.scale)) { finish(state); return; }
  ACTS.forEach((type) => window.addEventListener(type, state.onAct, { capture: true, passive: true }));
  window.addEventListener('pointermove', state.onMove, { capture: true, passive: true });
  document.addEventListener('visibilitychange', state.onHide);
  state.last = performance.now();
  state.frame = requestAnimationFrame((now) => tick(state, now));
  // Frames stop coming when the page is not being shown (and that is not always announced): the ink is not left hanging.
  state.watch = window.setInterval(() => { if (performance.now() - state.last > STALLED) finish(state); }, STALLED / 3);
}

function tick(state: Run, now: number) {
  if (run !== state || state.phase !== 'ink') return;
  const gap = Math.max(0, now - state.last);
  state.last = now;
  state.gaps.push(gap);
  // A dialog has opened: it lies over the page and the canvas in it, where the ink cannot reach. The ink ends here.
  if (modalOpen()) { finish(state); return; }
  // A device that cannot keep up gets a short flood rather than a long stutter.
  if (!state.rushed && state.gaps.length === 12 && middle(state.gaps.slice(3)) > VERY_SLOW) state.rate = hurried(state.flood.t, state.rate, GIVE_WAY);
  state.flood.t += Math.min(gap / 1000, MAX_STEP) * state.rate;
  if (state.flood.t >= INK_SECONDS || !draw(state.flood, state.scale)) { finish(state); return; }
  state.frame = requestAnimationFrame((next) => tick(state, next));
}

// The ink has covered the page (or has to stop): the page is left as it
// now is, all in one go, so that no frame shows anything in between.
function finish(state: Run) {
  if (state.phase === 'over') return;
  const settled = state.phase === 'ink' && state.flood.t >= INK_SECONDS;
  state.phase = 'over';
  cancelAnimationFrame(state.frame);
  window.clearInterval(state.watch);
  ACTS.forEach((type) => window.removeEventListener(type, state.onAct, { capture: true }));
  window.removeEventListener('pointermove', state.onMove, { capture: true });
  document.removeEventListener('visibilitychange', state.onHide);
  const { next, release } = state;
  const hovered = next?.from && (next.from === state.held || next.from.matches(':hover')) ? next.from : null;
  state.onMove();
  state.release = null;
  document.documentElement.classList.remove('ink-run', 'ink-prep', 'ink-under', 'ink-over', 'ink-mask');
  state.hold?.cancel();
  try {
    state.vt?.skipTransition();
  } catch {
    // It is already over.
  }
  state.still?.();
  state.still = null;
  if (run === state) run = null;
  for (const v of veils ?? []) {
    v.matte?.release();
    resize(v, 1, 1);
  }
  if (settled && !state.rushed && !next) learn(state.gaps);
  if (!release) return;
  // A theme asked for while the ink was spreading: its own flood sets off now, or it simply goes on.
  if (next && wantedTheme() !== getTheme() && able()) start(next.origin, hovered, release);
  else flip(release);
}

// Switched again while the ink is spreading: this flood rushes to cover the
// page, and the next sets off behind it.
function again(state: Run, origin: Point, from: Element | null, change: () => void) {
  if (state.phase === 'picture') { state.more.push(change); return; }
  state.release ??= holdTheme();
  change();
  state.next = { origin, from };
  state.rate = hurried(state.flood.t, state.rate, GIVE_WAY);
}

// Whether the ink's picture of the page as it was is on the screen by now. Until it is, the screen still
// shows the page itself, in the old theme: anything that draws apart from the page (a canvas drawn on
// another thread is shown the moment it is drawn, while the page waits for its colours to be worked out)
// must keep to the old theme until then, or it is seen in the new colours for a moment and then not again
// until the ink reaches it. (Two of the ink's own frames: the first is the one the picture comes up in.)
export function inkIsUp(): boolean {
  return !!run && run.phase === 'ink' && run.gaps.length >= UP_AFTER;
}
const UP_AFTER = 2;

// Makes `change` (which must change the page there and then: wrap a React
// state update in flushSync) and floods the result over the page as ink,
// starting from the middle of `from`: the control that was used (give it
// the attribute data-ink, so that using it again starts another flood), or
// a point in the window (CSS pixels).
//
// A page with things in motion can ask for a moment first (inkPrelude): the browser takes a still picture of
// the page as the ink sets off, and whatever was moving is caught mid-step in it. Given the moment, the page
// brings its motion to rest, and the picture is of a page at rest.
let prelude: (() => number) | null = null;
let settling: { timer: number; more: Array<() => void> } | null = null;
// `settle` is called as a switch is asked for: it starts bringing the page to rest and says how long that
// takes (ms; 0 for no wait). Pass null to take it away.
export function inkPrelude(settle: (() => number) | null): void {
  prelude = settle;
}

export function inkSwitch(from: Element | Point, change: () => void): void {
  const el = typeof Element !== 'undefined' && from instanceof Element ? from : null;
  let origin: Point;
  if (el) {
    const box = el.getBoundingClientRect();
    origin = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  } else origin = from as Point;
  if (run && run.phase !== 'over') { again(run, origin, el, change); return; }
  if (typeof document === 'undefined' || !able()) { change(); return; }
  // (Asked again while the page is coming to rest: both changes are made together when the ink sets off.)
  if (settling) { settling.more.push(change); return; }
  const held = el?.matches(':hover') ? el : null;
  const wait = prelude?.() ?? 0;
  if (wait <= 0) { start(origin, held, change); return; }
  const mine = settling = { more: [] as Array<() => void>, timer: window.setTimeout(() => {
    settling = null;
    start(origin, held, () => { change(); mine.more.forEach((more) => more()); });
  }, wait) };
}

// ?ink=force, ?ink=off or ?ink=auto in the address: see SWITCH_KEY.
if (typeof window !== 'undefined') {
  const asked = new URLSearchParams(window.location.search).get('ink');
  if (asked === 'force' || asked === 'off') writeText(SWITCH_KEY, asked);
  else if (asked === 'auto') writeText(SWITCH_KEY, '');
}
