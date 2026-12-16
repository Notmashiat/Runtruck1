// The end of the landing page: the Kyngpyn logo, held still behind the last word (sticky,
// landing.css: .hm-finale), and the footer sliding up over it as frosted glass, the logo blurred through it.
// Here only how far the footer has come over it is read, once a frame while the end of the page is near: --p on
// .hm-end, 0 with the footer out of sight, 1 with all of it in. The words over the picture rise a little and
// its button grows smaller as the glass comes up, and the picture draws a touch nearer. Nothing with reduced motion.
// And while any of the end is on the screen, html[data-end] is set: the round button back to the top stands aside
// there (it stood on the logo; the footer has its own way back).
import { useEffect, type RefObject } from 'react';
import { prefersReducedMotion } from '../../lib/scrollFx';

export function useFinale(end: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = end.current;
    if (!el) return undefined;
    const root = document.documentElement;
    const inSight = new IntersectionObserver(([x]) => { if (x.isIntersecting) root.dataset.end = ''; else delete root.dataset.end; });
    inSight.observe(el);
    return () => { inSight.disconnect(); delete root.dataset.end; };
  }, [end]);
  useEffect(() => {
    const el = end.current;
    const f = el?.querySelector<HTMLElement>('.hm-footer');
    if (!el || !f || prefersReducedMotion()) return undefined;
    let near = false, frame = 0, was = -1;
    const draw = () => {
      frame = 0;
      const vh = window.innerHeight, r = f.getBoundingClientRect();
      // (How much of the footer is in sight, against the most of it there can be: the screen, or all of it.)
      const most = Math.min(r.height, vh);
      const p = most > 0 ? Math.min(1, Math.max(0, (vh - r.top) / most)) : 0;
      const q = Math.round(p * 1000) / 1000;
      if (q !== was) { was = q; el.style.setProperty('--p', String(q)); }
    };
    const ask = () => { if (near && !frame) frame = window.requestAnimationFrame(draw); };
    const seen = new IntersectionObserver(([x]) => { near = x.isIntersecting; if (near) ask(); }, { rootMargin: '100% 0px 100% 0px' });
    seen.observe(el);
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      seen.disconnect();
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      window.cancelAnimationFrame(frame);
      el.style.removeProperty('--p');
    };
  }, [end]);
}
