// The end of the landing page: a picture of your truck on the road, with the last word over it, and under it the
// footer, in the truck's own coral. As the page reaches its end the picture moves up more slowly than the page
// (by --hm-finale-lift in all, the footer's own room at its top), so the footer comes out from under the truck;
// the words of its line come in one after another as it does (--p, 0 to 1: how much of the footer is in sight).
// The picture moves a little inside its frame too, against the scroll. Moves only (transforms), read and written
// once a frame, and only while the end of the page is near; none at all with reduced motion.
import { useEffect, type RefObject } from 'react';
import { prefersReducedMotion } from '../../lib/scrollFx';

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function useFinale(section: RefObject<HTMLElement | null>, footer: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const s = section.current, f = footer.current;
    if (!s || !f) return undefined;
    const pic = s.querySelector<HTMLElement>('.hm-finale-pic');
    if (prefersReducedMotion()) { f.style.setProperty('--p', '1'); return undefined; }
    // (The lift, from the stylesheet: read when the window's size changes, not each frame.)
    let lift = 0, near = false, frame = 0;
    const measure = () => { lift = parseFloat(getComputedStyle(f).getPropertyValue('--hm-finale-lift')) || 0; };
    const draw = () => {
      frame = 0;
      const vh = window.innerHeight, fr = f.getBoundingClientRect(), h = s.offsetHeight;
      const shown = Math.min(fr.height, Math.max(0, vh - fr.top));
      const p = fr.height > 0 ? shown / fr.height : 0;
      s.style.transform = p > 0 ? `translate3d(0, ${(lift * p).toFixed(1)}px, 0)` : '';
      f.style.setProperty('--p', p.toFixed(3));
      if (pic) {
        // (Where the picture's frame is in its way across the screen: 0 coming in at the bottom, 1 gone at the top.
        // Its place without the lift: the footer's top less its own height.)
        const q = clamp((vh - (fr.top - h)) / (vh + h));
        pic.style.transform = `translate3d(0, ${((0.5 - q) * 7).toFixed(2)}%, 0)`;
      }
    };
    const ask = () => { if (near && !frame) frame = window.requestAnimationFrame(draw); };
    // (Either of the two in sight, or within a screen of it, keeps it going.)
    const within = new Set<Element>();
    const seen = new IntersectionObserver((es) => {
      for (const x of es) { if (x.isIntersecting) within.add(x.target); else within.delete(x.target); }
      near = within.size > 0;
      if (near) ask();
    }, { rootMargin: '100% 0px 100% 0px' });
    seen.observe(s);
    seen.observe(f);
    const resized = () => { measure(); ask(); };
    measure();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', resized);
    return () => {
      seen.disconnect();
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', resized);
      window.cancelAnimationFrame(frame);
      s.style.transform = '';
      f.style.removeProperty('--p');
    };
  }, [section, footer]);
}
