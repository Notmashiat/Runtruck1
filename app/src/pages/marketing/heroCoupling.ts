// The hero's two chevrons as brackets around the name.
//
// Once the truck has drawn itself in and the trailer has backed in, the two
// close in around KYNGPYN, hold, and open again onto the headline. Then the
// page's scroll does the same: while the hero stays put, scrolling down
// closes the brackets around the name a little at a time, and scrolling back
// up opens them again. With reduced motion, or on a narrow screen where the
// chevrons are not shown, none of this happens.
import { useLayoutEffect, type RefObject } from 'react';
import { prefersReducedMotion } from '../../lib/scrollFx';

// The intro, in seconds from load: close, hold on the name, open.
const CLOSE_AT = 2.4;
const MOVE = 0.95;
const HOLD = 1.3;
// The share of the hero's pinned scroll that closes the brackets (the rest holds the name).
const CLOSED_BY = 0.8;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const between = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// How closed the brackets are at `t` seconds into the intro (0 open, 1 closed round the name).
export function introClosed(t: number): number {
  if (t <= CLOSE_AT) return 0;
  if (t <= CLOSE_AT + MOVE) return easeInOut((t - CLOSE_AT) / MOVE);
  if (t <= CLOSE_AT + MOVE + HOLD) return 1;
  return easeInOut(1 - clamp((t - CLOSE_AT - MOVE - HOLD) / MOVE));
}
export const INTRO_SECONDS = CLOSE_AT + 2 * MOVE + HOLD;

// How closed they are with the hero `scrolled` pixels into a pinned stretch `track` pixels long.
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

export function useCoupling({ hero, stage, truck, trailer, say, word }: CouplingRefs): void {
  useLayoutEffect(() => {
    const els = [hero.current, stage.current, truck.current, trailer.current, say.current, word.current];
    if (els.some((e) => !e) || prefersReducedMotion()) return;
    const [h, st, tk, tr, sy, wd] = els as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, SVGSVGElement];

    // Where each chevron goes, closed round the name: worked out from the layout, without the transforms.
    let geo: { s: number; tdx: number; tdy: number; rdx: number; rdy: number } | null = null;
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
      const gap = wh * 0.5;
      const s = Math.min(1, (wh * 2.3) / t.h);
      geo = {
        s,
        tdx: cx - ww / 2 - gap - (t.x + t.w / 2) - (s * t.w) / 2, tdy: cy - (t.y + t.h / 2),
        rdx: cx + ww / 2 + gap - (r.x + r.w / 2) + (s * r.w) / 2, rdy: cy - (r.y + r.h / 2),
      };
    };

    const render = (p: number) => {
      if (!geo) {
        for (const el of [tk, tr, sy, wd]) el.removeAttribute('style');
        return;
      }
      const k = 1 + (geo.s - 1) * p;
      tk.style.transform = `translate3d(${geo.tdx * p}px, ${geo.tdy * p}px, 0) scale(${k})`;
      tr.style.transform = `translate3d(${geo.rdx * p}px, ${geo.rdy * p}px, 0) scale(${k})`;
      const said = 1 - between(0.08, 0.5, p);
      sy.style.opacity = String(said);
      sy.style.pointerEvents = said < 0.5 ? 'none' : '';
      const named = between(0.45, 0.92, p);
      wd.style.opacity = String(named);
      wd.style.transform = `scale(${0.9 + 0.1 * named})`;
    };

    const start = performance.now();
    let introDone = false;
    let frame = 0;
    const scrollP = () => scrollClosed(-h.getBoundingClientRect().top, h.offsetHeight - st.offsetHeight);
    const tick = (now: number) => {
      frame = 0;
      const t = (now - start) / 1000;
      if (t >= INTRO_SECONDS) introDone = true;
      render(Math.max(introDone ? 0 : introClosed(t), scrollP()));
      if (!introDone) frame = requestAnimationFrame(tick);
    };
    const ask = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const resize = () => { render(0); measure(); ask(); };

    measure();
    render(0);
    frame = requestAnimationFrame(tick);
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', resize);
      for (const el of [tk, tr, sy, wd]) el.removeAttribute('style');
    };
  }, [hero, stage, truck, trailer, say, word]);
}
