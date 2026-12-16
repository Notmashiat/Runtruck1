// The hero's two chevrons, and the name.
//
// On load: the truck's chevron draws itself in on the left, alone. It then
// draws back to the middle as the trailer's chevron comes in from the right
// edge of the screen and couples to it exactly as in the logo, and KYNGPYN
// is written out beside them: the logo, whole. Then the two open out to
// either side and the headline appears between them.
//
// On scroll (afterwards): while the hero stays put, scrolling down closes
// the chevrons in round the name like brackets, a little at a time, and
// scrolling back up opens them again. Scrolling before the intro is over
// drops the intro: whatever it had reached moves quickly and smoothly to
// where the scroll has things.
//
// On a phone it is the same, smaller. With reduced motion none of this
// happens and the hero is simply there.
//
// The page opens plain, in its own colour, and the logo is the first thing
// on it: everything else (the world behind, the light on its roads, the top
// bar) waits to be told, and is told once the logo is whole (`onShown`). If
// there is no intro to wait for (the page is scrolled, or motion is reduced)
// it is told as soon as the page has settled.
//
// The intro keeps its own time. It does not start until the page has
// settled (lib/calm.ts: the world behind it has only just been built, and
// the browser is busy with it), and its clock goes on a frame at a time,
// never by more than a frame's worth: a frame that comes late holds the
// intro up for a moment; it does not make the chevron leap.
import { useLayoutEffect, type RefObject } from 'react';
import { onCalm } from '../../lib/calm';
import { moment } from '../../lib/marks';
import { prefersReducedMotion } from '../../lib/scrollFx';

// The logo's own geometry (components/Logo.tsx), in its units: the truck's
// chevron in a box 86 x 151 at the origin, the trailer's in a box 55 x 89 at
// (73, 31), the name 429 x 62 at (159, 44.5); 588 wide in all.
const LOGO_W = 588;
const LOGO_H = 151;

// The intro, in seconds of its own time.
const DRAW = [0.05, 1.25] as const;    // the truck's chevron draws itself in
const GATHER = [1.1, 2.05] as const;   // the truck's chevron moves into the logo
const ARRIVE = [1.2, 2.3] as const;    // the trailer's comes in from the right and couples
const WRITE = [2.4, 3.0] as const;     // the name is written out
const JOLT = [2.2, 2.8] as const;      // the truck's chevron takes up the jolt as the trailer's couples
const OPEN = [4.3, 5.3] as const;      // the two open out onto the headline
const SHOW = 3.1;                      // the logo is whole: the rest of the page comes in behind it
const INTRO_SECONDS = OPEN[1];
// The most the intro's clock goes on in one frame (s).
const STEP = 0.034;
// The share of the hero's pinned scroll that closes the brackets (the rest holds the name).
const CLOSED_BY = 0.8;
// Scrolled this far (px) during the intro, the intro is dropped; what it had reached settles within SKIP seconds.
const SCROLLED = 4;
const SKIP = 0.5;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const span = ([a, b]: readonly [number, number], t: number) => clamp((t - a) / (b - a));
const between = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, w: number) => a + (b - a) * w;

interface Intro {
  drawn: number;      // how much of the truck's chevron is drawn, from its top end round to its bottom
  jolt: number;       // the truck's chevron nudged along as the trailer's couples (0 to 1 and back)
  gathered: number;   // 0: the chevrons where the hero has them; 1: together as the logo
  arrived: number;    // the trailer's chevron, 0 off the right of the screen, 1 coupled
  written: number;    // how much of the name is written out, left to right
  named: number;      // the name's opacity (it fades as the chevrons open)
  said: number;       // the headline, 0 hidden, 1 shown
}

// Where the intro is at `t` seconds.
function introAt(t: number): Intro {
  const opening = easeInOut(span(OPEN, t));
  return {
    drawn: easeOut(span(DRAW, t)),
    jolt: Math.sin(Math.PI * easeInOut(span(JOLT, t))),
    gathered: t < OPEN[0] ? easeInOut(span(GATHER, t)) : 1 - opening,
    arrived: easeOut(span(ARRIVE, t)),
    written: easeInOut(span(WRITE, t)),
    named: t > WRITE[0] ? 1 - between(0, 0.45, opening) : 0,
    said: between(0.62, 1, opening),
  };
}

// How closed the brackets are with the hero `scrolled` pixels into a pinned stretch `track` pixels long.
function scrollClosed(scrolled: number, track: number): number {
  return track > 0 ? easeInOut(clamp(scrolled / (track * CLOSED_BY))) : 0;
}

interface CouplingRefs {
  hero: RefObject<HTMLElement | null>;
  stage: RefObject<HTMLElement | null>;
  truck: RefObject<HTMLElement | null>;
  trailer: RefObject<HTMLElement | null>;
  say: RefObject<HTMLElement | null>;
  word: RefObject<SVGSVGElement | null>;
}

interface Move { dx: number; dy: number; s: number }
interface Geo {
  logo: { truck: Move; trailer: Move; word: Move; enter: number };   // enter: how far right the trailer starts
  brackets: { truck: Move; trailer: Move };
}

export function useCoupling({ hero, stage, truck, trailer, say, word }: CouplingRefs, onShown: () => void): void {
  useLayoutEffect(() => {
    const els = [hero.current, stage.current, truck.current, trailer.current, say.current, word.current];
    if (els.some((e) => !e) || prefersReducedMotion()) return onCalm(onShown);
    const [h, st, tk, tr, sy, wd] = els as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, SVGSVGElement];

    // Where everything goes, worked out from the layout without the transforms.
    let geo: Geo | null = null;
    const measure = () => {
      const shown = tk.firstElementChild && getComputedStyle(tk.firstElementChild).display !== 'none';
      if (!shown) { geo = null; return; }
      const box = (el: HTMLElement) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
      const t = box(tk), r = box(tr);
      const cell = box(wd.parentElement as HTMLElement);
      const was = wd.style.transform;
      wd.style.transform = 'none';
      const ww = wd.getBoundingClientRect().width;
      wd.style.transform = was;
      const wh = (ww * 62) / 429;
      const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2;
      const tc = { x: t.x + t.w / 2, y: t.y + t.h / 2 }, rc = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      const unit = t.h / LOGO_H;   // the hero's chevrons, px per logo unit

      // The logo, whole, centred where the headline is.
      // (Nearly the full width on a phone; less of it on a wider screen, where it would otherwise be huge.)
      const share = st.clientWidth < 720 ? 0.84 : 0.62;
      // (Its cap grows with the screen, as the rest of the page does: landing.css's design unit, --hm-u.)
      const grown = st.clientWidth < 960 ? 1 : Math.max(0.72, Math.min(3, Math.min(st.clientWidth / 2268, st.clientHeight / 1276)));
      const u = Math.min((st.clientWidth * share) / LOGO_W, (980 * grown) / LOGO_W, (st.clientHeight * 0.42) / LOGO_H);
      // Centred on the screen (the headline's column is off centre where the chevrons differ in width).
      const lx = st.clientWidth / 2 - (LOGO_W * u) / 2, ly = cy - (LOGO_H * u) / 2;
      const ls = u / unit;
      const trailerLeft = lx + 73 * u;
      // The brackets: the name at its own size, a chevron close on either side.
      const gap = wh * 0.5;
      const bs = Math.min(1, (wh * 2.3) / t.h);
      geo = {
        logo: {
          truck: { dx: lx + 43 * u - tc.x, dy: ly + 75.5 * u - tc.y, s: ls },
          trailer: { dx: lx + 100.5 * u - rc.x, dy: ly + 75.5 * u - rc.y, s: ls },
          word: { dx: lx + 373.5 * u - cx, dy: ly + 75.5 * u - cy, s: (429 * u) / ww },
          enter: window.innerWidth - (st.getBoundingClientRect().left + trailerLeft) + 60,
        },
        brackets: {
          truck: { dx: cx - ww / 2 - gap - tc.x - (bs * t.w) / 2, dy: cy - tc.y, s: bs },
          trailer: { dx: cx + ww / 2 + gap - rc.x + (bs * r.w) / 2, dy: cy - rc.y, s: bs },
        },
      };
    };

    // (The chevron that draws itself: its line is one unit long, so what is not yet drawn is a share of it.)
    const line = tk.querySelector<SVGPathElement>('path');
    const clear = () => { for (const el of [tk, tr, sy, wd, line]) el?.removeAttribute('style'); };

    // Everything that moves, as numbers: where the two chevrons and the name are, and how much of each shows.
    interface Pose { tk: Move; drawn: number; tr: Move; trShown: number; say: number; wd: Move; wdShown: number; unwritten: number }
    const part = (m: Move, p: number): Move => ({ dx: m.dx * p, dy: m.dy * p, s: 1 + (m.s - 1) * p });
    const blend = (a: Move, b: Move, p: number): Move => ({ dx: mix(a.dx, b.dx, p), dy: mix(a.dy, b.dy, p), s: mix(a.s, b.s, p) });
    // The intro: the chevrons gathered into the logo, the name beside them.
    const introPose = (g: Geo, i: Intro): Pose => {
      const tr0 = part(g.logo.trailer, i.gathered);
      const tk0 = part(g.logo.truck, i.gathered);
      return {
        tk: { ...tk0, dx: tk0.dx + i.jolt * 10 }, drawn: i.drawn,
        tr: { ...tr0, dx: tr0.dx + (1 - i.arrived) * g.logo.enter }, trShown: between(0, 0.12, i.arrived),
        say: i.said,
        wd: part(g.logo.word, i.gathered), wdShown: i.named, unwritten: 1 - i.written,
      };
    };
    // The scroll: the chevrons closed in round the name, like brackets.
    const scrollPose = (g: Geo, closed: number): Pose => {
      const named = between(0.45, 0.92, closed);
      return {
        tk: part(g.brackets.truck, closed), drawn: 1, tr: part(g.brackets.trailer, closed), trShown: 1,
        say: 1 - between(0.08, 0.5, closed),
        wd: { dx: 0, dy: 0, s: 0.9 + 0.1 * named }, wdShown: named, unwritten: 0,
      };
    };
    const blendPose = (a: Pose, b: Pose, p: number): Pose => ({
      tk: blend(a.tk, b.tk, p), drawn: mix(a.drawn, b.drawn, p), tr: blend(a.tr, b.tr, p), trShown: mix(a.trShown, b.trShown, p), say: mix(a.say, b.say, p),
      wd: blend(a.wd, b.wd, p), wdShown: mix(a.wdShown, b.wdShown, p), unwritten: mix(a.unwritten, b.unwritten, p),
    });
    const css = (m: Move) => `translate(${m.dx.toFixed(2)}px, ${m.dy.toFixed(2)}px) scale(${m.s.toFixed(4)})`;
    const show = (o: Pose) => {
      // (Plain 2D moves, with nothing asking the browser to keep a picture of the chevron: a picture taken while
      // it was small would be stretched when it grows again, and its edge would go soft.)
      tk.style.transform = css(o.tk);
      if (line) {
        line.style.strokeDasharray = o.drawn < 1 ? '1 1' : '';
        line.style.strokeDashoffset = o.drawn < 1 ? (1 - o.drawn).toFixed(4) : '';
        line.style.opacity = o.drawn < 0.02 ? (o.drawn / 0.02).toFixed(3) : '';
      }
      tr.style.transform = css(o.tr);
      tr.style.opacity = o.trShown.toFixed(3);
      sy.style.opacity = o.say.toFixed(3);
      sy.style.pointerEvents = o.say < 0.5 ? 'none' : '';
      wd.style.transform = css(o.wd);
      wd.style.opacity = o.wdShown.toFixed(3);
      wd.style.clipPath = o.unwritten > 0.001 ? `inset(-10% ${(o.unwritten * 101).toFixed(2)}% -10% -2%)` : '';
    };

    // The intro plays unless the page is scrolled: then it is dropped, and whatever it had reached moves
    // straight (and quickly) to where the scroll has things, which is how they stay from then on.
    // (The intro's clock, in seconds: still until the page has settled, then on by a frame at a time.)
    let clock = 0, going = false, last = 0, told = false;
    // The opening out onto the headline is handed to the browser as an animation of its own (moves and fades
    // only), which it plays on its compositor: so it stays smooth while the page's own thread is busy, as it is
    // just then, building the world behind it (JourneyWorld). Its keyframes are the intro's own poses, taken
    // close together; `t0`: the intro's time it set off at. (Where the browser cannot, or the window changes
    // size while it plays, it goes on frame by frame as before.)
    let opening: { anims: Animation[]; t0: number } | null = null, byFrame = false;
    const stopOpening = () => { if (!opening) return; for (const a of opening.anims) a.cancel(); opening = null; };
    const startOpening = (g: Geo, t0: number) => {
      const n = 40, poses: Pose[] = [];
      for (let i = 0; i <= n; i++) poses.push(introPose(g, introAt(t0 + ((INTRO_SECONDS - t0) * i) / n)));
      const opts: KeyframeAnimationOptions = { duration: (INTRO_SECONDS - t0) * 1000, fill: 'forwards', easing: 'linear' };
      show(poses[0]);
      sy.style.pointerEvents = 'none';
      opening = {
        t0,
        anims: [
          tk.animate(poses.map((o) => ({ transform: css(o.tk) })), opts),
          tr.animate(poses.map((o) => ({ transform: css(o.tr), opacity: o.trShown })), opts),
          sy.animate(poses.map((o) => ({ opacity: o.say })), opts),
          wd.animate(poses.map((o) => ({ transform: css(o.wd), opacity: o.wdShown })), opts),
        ],
      };
    };
    const tell = () => { if (!told) { told = true; moment('intro: logo whole'); onShown(); } };
    let mode: 'intro' | 'skip' | 'scroll' = window.scrollY > SCROLLED ? 'scroll' : 'intro';
    let from: Pose | null = null;
    let skipAt = 0;
    let frame = 0;
    // (Where the hero is, read once and again only when the page's size changes: the scroll alone moves it, and a
    // reading of the page's layout on every scroll, after the moves below have been written, made the browser lay
    // the whole page out again each time, a large part of a frame on a busy laptop.)
    const at = { top: 0, track: 0 };
    const place = () => { at.top = h.getBoundingClientRect().top + window.scrollY; at.track = h.offsetHeight - st.offsetHeight; };
    place();
    const closed = () => scrollClosed(window.scrollY - at.top, at.track);
    // (And once the brackets are closed, as they stay all down the page, nothing is written again.)
    let shownClosed = -1;
    const tick = (now: number) => {
      frame = 0;
      if (!geo) { clear(); if (going) tell(); return; }
      if (going && last) clock += Math.min(STEP, Math.max(0, (now - last) / 1000));
      last = now;
      // (While the browser plays the opening, the intro's time is the animation's.)
      if (opening) clock = Math.min(INTRO_SECONDS, opening.t0 + Number(opening.anims[0].currentTime ?? 0) / 1000);
      const t = clock;
      if (mode === 'intro' && window.scrollY > SCROLLED) {
        from = introPose(geo, introAt(t));
        skipAt = now;
        mode = 'skip';
      }
      if (mode === 'intro' && t >= INTRO_SECONDS) mode = 'scroll';
      if (mode === 'intro' && going && t >= OPEN[0] && !opening && !byFrame) {
        if (typeof tk.animate === 'function') startOpening(geo, t); else byFrame = true;
      }
      // (Not before the page has settled: what comes in would stutter.)
      if (going && (mode !== 'intro' || t >= SHOW)) tell();
      const shut = closed();
      if (mode === 'scroll' && shut === shownClosed) return;
      const there = scrollPose(geo, shut);
      shownClosed = mode === 'scroll' ? shut : -1;
      if (mode === 'intro') { if (!opening) show(introPose(geo, introAt(t))); }
      else if (mode === 'skip' && from) {
        const u = clamp((now - skipAt) / (SKIP * 1000));
        // The name does not ride along (a chevron would cross it): it goes out where it was, at once,
        // and comes in where it belongs once the chevrons are nearly there.
        const moved = blendPose(from, there, easeOut(u));
        const leaving = 1 - between(0, 0.25, u), coming = between(0.55, 1, u);
        show(leaving > 0
          ? { ...moved, wd: from.wd, wdShown: from.wdShown * leaving, unwritten: from.unwritten }
          : { ...moved, wd: there.wd, wdShown: there.wdShown * coming, unwritten: 0 });
        if (u >= 1) mode = 'scroll';
      } else show(there);
      // (The browser's animation let go once the page's own writing has taken over from it, in the same frame.)
      if (opening && mode !== 'intro') stopOpening();
      // (Waiting for the page to settle, nothing moves: the next frame is asked for when it has.)
      if (mode === 'skip' || (mode === 'intro' && going)) frame = requestAnimationFrame(tick);
    };
    const ask = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const resize = () => { if (opening) { stopOpening(); byFrame = true; } clear(); measure(); place(); shownClosed = -1; ask(); };
    // (The page's height changes as what it holds comes in: the hero's place is read again then too.)
    const sized = new ResizeObserver(() => { place(); shownClosed = -1; ask(); });
    sized.observe(document.body);

    measure();
    tick(performance.now());
    const forget = onCalm(() => { moment('intro: starts'); going = true; last = 0; ask(); });
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      stopOpening();
      forget();
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', resize);
      sized.disconnect();
      clear();
    };
  }, [hero, stage, truck, trailer, say, word, onShown]);
}
