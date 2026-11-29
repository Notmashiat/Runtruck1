// Scroll effects for the marketing page: things are marked as they come into
// view, so the stylesheet can open or fade them in. No library.
import { useEffect, useRef, type RefObject } from 'react';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Adds the class `is-in` to every `[data-reveal]` element inside the
// returned element the first time it comes into view (the stylesheet fades
// it up). Shown at once where that cannot be watched, or with reduced motion.
export function useReveal<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>('[data-reveal]')];
    if (prefersReducedMotion() || typeof IntersectionObserver !== 'function') {
      items.forEach((el) => el.classList.add('is-in'));
      return;
    }
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-in');
        seen.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    items.forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  return ref;
}
