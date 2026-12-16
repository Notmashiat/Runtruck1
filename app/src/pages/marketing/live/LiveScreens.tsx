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
import { startTransition, useEffect, useRef, useState, type CSSProperties } from 'react';
import { LiveBoundary } from './LiveBoundary';
import { drawnFor, useDashDrawn, useLeanGlass, useLiveModule, useTryIt } from './hooks';
import { LIVE_PANELS } from './panels';
import './live.css';

// (A phone's layout: landing.css, max-width 60rem.)
const onPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 60rem)').matches;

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
    // (Pages drawn ahead are drawn as a transition, in pieces between the frames: a page of the app is a
    // great deal to draw, and drawn at once it stopped a phone's scroll for a moment.)
    if (from >= 0 && from !== panel) {
      startTransition(() => setDrawn([at, from]));
      const t = window.setTimeout(() => startTransition(() => setDrawn(settled)), FADE_MS);
      return () => window.clearTimeout(t);
    }
    startTransition(() => setDrawn(settled));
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
  // On a phone the demo, small over the world, lets a thumb on it scroll the page (live.css), and a tap on it opens
  // it to be tried: then it fills most of the screen, over a shade that closes it when tapped, Done below it.
  // (A real tap only: the demo's own pointer clicks inside it too, and those bubble up here.)
  const tapToTry = (e: React.MouseEvent) => { if (e.isTrusted && !trying && onPhone()) onTry(); };

  return (
    <figure className={`jw-screen lv-figure${on ? ' is-on' : ''}${trying ? ' is-trying' : ''}`} aria-hidden={on ? undefined : true} inert={!on}>
      {trying && <div className="lv-shade" aria-hidden="true" onClick={done} />}
      <div
        className={`jw-shot lv-glass${trying ? ' is-trying' : ''}${lean ? ' is-lean' : ''}`} ref={shot} role="region" aria-label={spec.label}
        style={{ '--ar': `1368 / ${spec.h}` } as CSSProperties}
        data-live-trying={trying ? '' : undefined} onKeyDown={onKeyDown} onClick={tapToTry}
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
