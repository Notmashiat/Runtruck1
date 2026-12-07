// Beside the journey's world: for each panel, a pane of glass with Kyngpyn
// itself in it, live on demo data (LiveApp.tsx), where pictures of the app
// used to be. This part is small and drawn with the page; the app's code is
// fetched once the page is idle, or as the journey comes near.
//
// - At most two pages are drawn at a time: the one showing and the one next
//   in the direction the visitor is going (drawn ahead, so arriving at it
//   never waits or stutters). The one left behind keeps its page while it
//   fades out, then gives way.
// - The demo answers the pointer (mouse, touch, pen) at any time. It is kept
//   out of the keyboard's way until its "Try it" button is pressed: then its
//   controls join the tab order, from the first one; Escape or "Done" gives
//   the keyboard back to the page. The wheel scrolls the page, not the demo,
//   so the journey keeps its scroll (while it is tried, it scrolls the demo).
// - The product section's dashboard (LiveDashboard.tsx) counts in the two:
//   while it is drawn, the journey draws only the panel showing.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { LiveBoundary } from './LiveBoundary';
import { LIVE_PANELS } from './panels';
import { useOutOfTabOrder } from './tabOrder';
import './live.css';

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
    // Not wanted yet: fetched when the page is quiet all the same.
    const idle = typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(go, { timeout: 6000 })
      : window.setTimeout(go, 3500);
    return () => {
      alive = false;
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
const useDashDrawn = () => useSyncExternalStore(subscribeDash, () => dashDrawn, () => false);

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
// its own (the world's canvas is never touched), when the page is quiet.
let leanCard: boolean | null = null;
export function softwareCard(): boolean {
  if (leanCard !== null) return leanCard;
  leanCard = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const card = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? gl.getParameter(gl.RENDERER) ?? '');
      leanCard = /swiftshader|llvmpipe|software|basic render/i.test(card);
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

// How long a panel takes to fade out (landing.css: --hm-dur-long, with room).
const FADE_MS = 700;

export interface LivePanelRef { key: string; stop: number }

export function LiveScreens({ panels, panel, stop, goTo, reduced }: {
  panels: LivePanelRef[];
  // The panel showing (-1: none, the opening).
  panel: number;
  stop: number;
  goTo: (stop: number) => void;
  reduced: boolean;
}) {
  // Wanted once the journey is under way.
  const mod = useLiveModule(panel >= 0);
  // Which panels have their page drawn: the one showing and the next one
  // the visitor's way; the one just left stays until it has faded.
  const [drawn, setDrawn] = useState<number[]>([0]);
  const dash = useDashDrawn();
  const was = useRef(panel);
  useEffect(() => {
    const from = was.current;
    was.current = panel;
    const at = Math.max(0, panel);
    const settled = drawnFor(panel, from, panels.length, dash);
    if (from >= 0 && from !== panel) {
      setDrawn([at, from]);
      const t = window.setTimeout(() => setDrawn(settled), FADE_MS);
      return () => window.clearTimeout(t);
    }
    setDrawn(settled);
    return undefined;
  }, [panel, panels.length, dash]);
  // The next page's code is fetched ahead too.
  useEffect(() => {
    if (!mod) return;
    drawn.forEach((i) => { const p = panels[i]; if (p) mod.preloadPage(LIVE_PANELS[p.key]?.path ?? ''); });
  }, [mod, drawn, panels]);

  const lean = useLeanGlass(mod !== null);
  const [replay, setReplay] = useState(0);
  const [playing, setPlaying] = useState(false);
  // The panel being tried (leaving it ends trying it).
  const [tried, setTried] = useState(-1);
  const trying = tried === panel;

  const figures = (live: boolean) => panels.map((pn, i) => {
    const spec = LIVE_PANELS[pn.key];
    if (!spec) return null;
    const on = i === panel;
    return (
      <LiveFigure
        key={pn.key} on={on} spec={spec} trying={on && trying} lean={lean}
        onTry={() => setTried(i)} onDone={() => setTried(-1)}
        onReplay={() => setReplay((n) => n + 1)} playing={on && playing}
      >
        {live && mod && drawn.includes(i) && (
          <mod.LiveSlot spec={spec} on={on} reduced={reduced} replay={on ? replay : 0} onPlaying={on ? setPlaying : undefined} />
        )}
      </LiveFigure>
    );
  });
  return mod
    ? <LiveBoundary fallback={figures(false)}><mod.LiveHost stop={stop} onFollow={goTo}>{figures(true)}</mod.LiveHost></LiveBoundary>
    : <>{figures(false)}</>;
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
  const done = useCallback(() => { onDone(); shot.current?.closest('figure')?.querySelector<HTMLElement>('.lv-try')?.focus(); }, [shot, onDone]);
  const onKeyDown = (e: React.KeyboardEvent) => { if (trying && e.key === 'Escape') { e.stopPropagation(); done(); } };
  return { done, onKeyDown };
}

function LiveFigure({ on, spec, trying, lean, playing, onTry, onDone, onReplay, children }: {
  on: boolean;
  lean: boolean;
  spec: (typeof LIVE_PANELS)[string];
  trying: boolean;
  playing: boolean;
  onTry: () => void;
  onDone: () => void;
  onReplay: () => void;
  children: React.ReactNode;
}) {
  const shot = useRef<HTMLDivElement>(null);
  const { done, onKeyDown } = useTryIt(shot, trying, onDone);

  return (
    <figure className={`jw-screen lv-figure${on ? ' is-on' : ''}`} aria-hidden={on ? undefined : true} inert={!on}>
      <div
        className={`jw-shot lv-glass${trying ? ' is-trying' : ''}${lean ? ' is-lean' : ''}`} ref={shot} role="region" aria-label={spec.label}
        style={{ '--ar': `1368 / ${spec.h}` } as CSSProperties}
        data-live-trying={trying ? '' : undefined} onKeyDown={onKeyDown}
      >
        {children}
      </div>
      <figcaption className="lv-caption">
        <span>{spec.caption}</span>
        <span className="lv-acts">
          {spec.script.length > 0 && (
            <button type="button" className="lv-btn" onClick={onReplay} disabled={playing} aria-label={`Show again what is pressed: ${spec.caption}`}>Replay</button>
          )}
          <button type="button" className="lv-btn lv-try" onClick={trying ? done : onTry} aria-pressed={trying}>{trying ? 'Done' : 'Try it'}</button>
        </span>
      </figcaption>
    </figure>
  );
}
