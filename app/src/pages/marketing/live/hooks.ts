// What the live demo's parts share (LiveScreens.tsx, LiveDashboard.tsx): its
// code fetched once, which of its pages are drawn, the glass for this
// browser, and what "Try it" does.
import { useEffect, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from 'react';
import { cardName } from '../../../lib/card';
import { after } from '../../../lib/marks';
import { useOutOfTabOrder } from './tabOrder';

type LiveModule = typeof import('./LiveApp');
let loading: Promise<LiveModule> | null = null;
const loadLive = () => (loading ??= import('./LiveApp'));

// The module once it is wanted (and loaded); null until then.
export function useLiveModule(want: boolean): LiveModule | null {
  const [mod, setMod] = useState<LiveModule | null>(null);
  useEffect(() => {
    if (mod) return undefined;
    let alive = true;
    const go = () => { loadLive().then((m) => { if (alive) setMod(m); }).catch(() => undefined); };
    if (want) { go(); return () => { alive = false; }; }
    // Not wanted yet: fetched when the page is quiet all the same, but not while the opening's logo draws itself,
    // the bar and the headline come in after it, or the light on the roads and then the world come in (each takes
    // its turn, so that none of them stutters): once the reader starts to scroll, or a few seconds after the world.
    let idle = 0, later = 0;
    const soon = () => {
      window.removeEventListener('scroll', soon);
      window.clearTimeout(later);
      if (!alive || idle) return;
      idle = typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(go, { timeout: 4000 })
        : window.setTimeout(go, 500);
    };
    void after('intro: logo whole').then(() => {
      if (!alive) return;
      window.addEventListener('scroll', soon, { passive: true });
      void after('world: shown', 20000).then(() => { if (alive) later = window.setTimeout(soon, 2500); });
    });
    return () => {
      alive = false;
      window.removeEventListener('scroll', soon);
      window.clearTimeout(later);
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [want, mod]);
  return mod;
}

// Whether the dashboard's demo is drawn (so the journey draws one page less).
let dashDrawn = false;
const dashSubs = new Set<() => void>();
export function setDashDrawn(on: boolean) {
  if (dashDrawn === on) return;
  dashDrawn = on;
  dashSubs.forEach((fn) => fn());
}
const subscribeDash = (fn: () => void) => { dashSubs.add(fn); return () => { dashSubs.delete(fn); }; };
export const useDashDrawn = () => useSyncExternalStore(subscribeDash, () => dashDrawn, () => false);

// Which panels have their page drawn: the one showing, and the next one the
// visitor's way (unless only one may be drawn). Going back from the first
// panel's way, the one after it is drawn ahead.
export function drawnFor(panel: number, from: number, len: number, one: boolean): number[] {
  const at = Math.max(0, panel);
  if (one) return [at];
  const ahead = panel < from && at > 0 ? at - 1 : Math.min(len - 1, at + 1);
  return ahead === at ? [at] : [at, ahead];
}

// Whether this browser draws with a software graphics card (as the world's
// quality governor tells its 'lean' tier, world3d/quality.ts startTier): then
// the glass is tinted instead of blurred, as on phones, since a blur over the
// moving world costs such a card dearly. Asked once, of a small context of
// its own (the world's canvas is never touched), when the page is quiet; or,
// once the world has asked its own drawing (lib/card.ts), that answer.
let leanCard: boolean | null = null;
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
export function softwareCard(): boolean {
  if (leanCard !== null) return leanCard;
  const known = cardName();
  if (known !== null) return (leanCard = SOFTWARE.test(known));
  leanCard = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const card = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? gl.getParameter(gl.RENDERER) ?? '');
      leanCard = SOFTWARE.test(card);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // No answer: the glass as usual.
  }
  return leanCard;
}
export function useLeanGlass(ready: boolean): boolean {
  const [lean, setLean] = useState(leanCard ?? false);
  useEffect(() => {
    if (!ready || leanCard !== null) return undefined;
    const ask = () => setLean(softwareCard());
    const idle = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(ask, { timeout: 4000 }) : window.setTimeout(ask, 1500);
    return () => { if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle); else window.clearTimeout(idle); };
  }, [ready]);
  return lean;
}

// What "Try it" does, here and on the dashboard: the keyboard goes to the
// demo's first control and the wheel scrolls the demo; Escape or "Done"
// gives the keyboard back. Until then the wheel scrolls the page.
export function useTryIt(shot: RefObject<HTMLDivElement | null>, trying: boolean, onDone: () => void) {
  useOutOfTabOrder(shot, !trying);
  useEffect(() => {
    if (!trying) return;
    const first = shot.current?.querySelector<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])');
    first?.focus({ preventScroll: true });
  }, [shot, trying]);
  useEffect(() => {
    const el = shot.current;
    if (!el || trying) return undefined;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      window.scrollBy({ top: e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, left: 0, behavior: 'instant' });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [shot, trying]);
  const done = () => { onDone(); shot.current?.closest('figure')?.querySelector<HTMLElement>('.lv-try')?.focus(); };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => { if (trying && e.key === 'Escape') { e.stopPropagation(); done(); } };
  return { done, onKeyDown };
}
