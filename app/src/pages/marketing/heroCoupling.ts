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
// scrolling back up opens them again.
//
// On a phone it is the same, smaller. With reduced motion none of this
// happens and the hero is simply there.
import { useLayoutEffect, type RefObject } from 'react';
import { prefersReducedMotion } from '../../lib/scrollFx';

// The logo's own geometry (components/Logo.tsx), in its units: the truck's
// chevron in a box 86 x 151 at the origin, the trailer's in a box 55 x 89 at
// (73, 31), the name 429 x 62 at (159, 44.5); 588 wide in all.
const LOGO_W = 588;
const LOGO_H = 151;

// The intro, in seconds from load.
const GATHER = [1.1, 2.05] as const;   // the truck's chevron moves into the logo
const ARRIVE = [1.2, 2.3] as const;    // the trailer's comes in from the right and couples
const WRITE = [2.4, 3.0] as const;     // the name is written out
const OPEN = [4.3, 5.3] as const;      // the two open out onto the headline
export const INTRO_SECONDS = OPEN[1];
// The share of the hero's pinned scroll that closes the brackets (the rest holds the name).
const CLOSED_BY = 0.8;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const span = ([a, b]: readonly [number, number], t: number) => clamp((t - a) / (b - a));
const between = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, w: number) => a + (b - a) * w;

export interface Intro {
  gathered: number;   // 0: the chevrons where the hero has them; 1: together as the logo
  arrived: number;    // the trailer's chevron, 0 off the right of the screen, 1 coupled
  written: number;    // how much of the name is written out, left to right
  named: number;      // the name's opacity (it fades as the chevrons open)
  said: number;       // the headline, 0 hidden, 1 shown
}

// Where the intro is at `t` seconds.
export function introAt(t: number): Intro {
  const opening = easeInOut(span(OPEN, t));
  return {
    gathered: t < OPEN[0] ? easeInOut(span(GATHER, t)) : 1 - opening,
    arrived: easeOut(span(ARRIVE, t)),
    written: easeInOut(span(WRITE, t)),
    named: t > WRITE[0] ? 1 - between(0, 0.45, opening) : 0,
    said: between(0.62, 1, opening),
  };
}

// How closed the brackets are with the hero `scrolled` pixels into a pinned stretch `track` pixels long.
export function scrollClosed(scrolled: number, track: number): number {
  return track > 0 ? easeInOut(clamp(scrolled / (track * CLOSED_BY))) : 0;
}

export interface CouplingRefs {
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

export function useCoupling({ hero, stage, truck, trailer, say, word }: CouplingRefs): void {
  useLayoutEffect(() => {
    const els = [hero.current, stage.current, truck.current, trailer.current, say.current, word.current];
    if (els.some((e) => !e) || prefersReducedMotion()) return;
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
      const u = Math.min((st.clientWidth * share) / LOGO_W, 980 / LOGO_W, (st.clientHeight * 0.42) / LOGO_H);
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

    const clear = () => { for (const el of [tk, tr, sy, wd]) el.removeAttribute('style'); };

    // `intro`: where the intro is (null once it is over); `closed`: how far the scroll has closed the brackets.
    const render = (intro: Intro | null, closed: number) => {
      if (!geo) { clear(); return; }
      const g = intro ? intro.gathered : 0;
      // How closed in all, and towards which: the logo (the intro) or the brackets (the scroll).
      const c = Math.max(g, closed);
      const w = g + closed > 0 ? closed / (g + closed) : 0;
      const place = (el: HTMLElement, logo: Move, brackets: Move, extraX = 0) => {
        const dx = mix(logo.dx, brackets.dx, w) * c + extraX;
        const dy = mix(logo.dy, brackets.dy, w) * c;
        const k = 1 + (mix(logo.s, brackets.s, w) - 1) * c;
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${k})`;
      };
      place(tk, geo.logo.truck, geo.brackets.truck);
      const arrived = intro ? intro.arrived : 1;
      place(tr, geo.logo.trailer, geo.brackets.trailer, (1 - arrived) * geo.logo.enter);
      tr.style.opacity = String(between(0, 0.12, arrived));

      // The headline: hidden through the intro until the chevrons open, and as the scroll closes them.
      const said = Math.min(intro ? intro.said : 1, 1 - between(0.08, 0.5, closed));
      sy.style.opacity = String(said);
      sy.style.pointerEvents = said < 0.5 ? 'none' : '';

      // The name: written out beside the logo in the intro; between the brackets on scroll.
      const named = between(0.45, 0.92, closed);
      const asLogo = { k: mix(1, geo.logo.word.s, c), dx: geo.logo.word.dx * c, dy: geo.logo.word.dy * c };
      const k = mix(asLogo.k, 0.9 + 0.1 * named, w);
      wd.style.transform = `translate3d(${asLogo.dx * (1 - w)}px, ${asLogo.dy * (1 - w)}px, 0) scale(${k})`;
      wd.style.opacity = String(mix(intro ? intro.named : 0, named, w));
      const unwritten = (1 - (intro ? intro.written : 1)) * (1 - w);
      wd.style.clipPath = unwritten > 0 ? `inset(-10% ${(unwritten * 101).toFixed(2)}% -10% -2%)` : '';
    };

    const start = performance.now();
    let introDone = false;
    let frame = 0;
    const scrollP = () => scrollClosed(-h.getBoundingClientRect().top, h.offsetHeight - st.offsetHeight);
    const tick = (now: number) => {
      frame = 0;
      const t = (now - start) / 1000;
      if (t >= INTRO_SECONDS) introDone = true;
      render(introDone ? null : introAt(t), scrollP());
      if (!introDone) frame = requestAnimationFrame(tick);
    };
    const ask = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const resize = () => { clear(); measure(); ask(); };

    measure();
    render(introAt(0), scrollP());
    frame = requestAnimationFrame(tick);
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', resize);
      clear();
    };
  }, [hero, stage, truck, trailer, say, word]);
}
