import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { HERO, INTRO_WORDS, TRIAL } from '../../data/site';
import { prefersReducedMotion } from '../../lib/scrollFx';
import { clamp01, clipAt, hintAt, truckAt, uiAt, wordsAt } from './introTimeline';
import { trialHref } from './links';
import type { RoadScene } from './truckScene';

// The opening of the landing page, played by scrolling. The section is a few
// screens tall and its stage stays pinned while it scrolls: the paper's three
// words part, a line opens in the middle, widens into a window onto the night
// and grows to fill the screen, while a truck's headlamps and grille come out
// of the dark, straight at the camera, and pass it. Then the headline appears
// in the dark it leaves, and the page carries on. Every step follows the
// scroll (introTimeline.ts); stop scrolling and everything stops.
//
// The truck is a three.js scene (truckScene.ts), loaded in the background so
// the paper shows at once. Without WebGL the window is simply dark. With
// "reduce motion" switched on, the opening is skipped: the section is one
// screen with the headline.

export function IntroReveal({ onRevealed }: { onRevealed: (shown: boolean) => void }) {
  const sectionRef = useRef<HTMLElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RoadScene | null>(null);
  const revealed = useRef(onRevealed);
  const [still] = useState(prefersReducedMotion);

  useEffect(() => {
    revealed.current = onRevealed;
  });

  useEffect(() => {
    const section = sectionRef.current;
    const paper = paperRef.current;
    const win = windowRef.current;
    const canvas = canvasRef.current;
    const hero = heroRef.current;
    if (!section || !paper || !win || !canvas || !hero) return;
    let frame = 0;
    let last = -1;
    let shown = false;
    let alive = true;

    const progress = () => {
      if (still) return 1;
      const r = section.getBoundingClientRect();
      const travel = r.height - window.innerHeight;
      return travel > 0 ? clamp01(-r.top / travel) : 1;
    };

    // Sets everything to where the scroll says it should be.
    const apply = () => {
      frame = 0;
      const p = Math.round(progress() * 10_000) / 10_000;
      if (p === last) return;
      last = p;
      win.style.clipPath = clipAt(p);
      const w = wordsAt(p);
      paper.style.setProperty('--apart', String(w.apart));
      paper.style.setProperty('--shown', String(w.shown));
      paper.style.setProperty('--hint', String(hintAt(p)));
      const u = uiAt(p);
      hero.style.setProperty('--ui', String(u));
      hero.style.visibility = u > 0.001 ? 'visible' : 'hidden';
      sceneRef.current?.setTruck(truckAt(p));
      if (u > 0.5 !== shown) {
        shown = u > 0.5;
        revealed.current(shown);
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const onResize = () => {
      sceneRef.current?.resize(canvas.clientWidth, canvas.clientHeight);
      last = -1;
      onScroll();
    };

    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    import('./truckScene')
      .then(({ createRoadScene }) => {
        if (!alive) return;
        const scene = createRoadScene(canvas);
        if (!scene) {
          win.classList.add('is-flat');
          return;
        }
        sceneRef.current = scene;
        win.classList.add('is-live');
        onResize();
      })
      .catch(() => win.classList.add('is-flat'));

    return () => {
      alive = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (frame) window.cancelAnimationFrame(frame);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [still]);

  return (
    <section className={`rd-intro${still ? ' is-still' : ''}`} ref={sectionRef} aria-label="RunTruck">
      <div className="rd-stage">
        <div className="rd-paper" ref={paperRef} aria-hidden="true">
          <span className="rd-paper-brand"><span className="rd-mark" />RunTruck</span>
          {INTRO_WORDS.map((w, i) => (
            <span key={w} className={`rd-word is-${i + 1}`} style={{ '--side': i === 1 ? 1 : -1 } as CSSProperties}>{w}</span>
          ))}
          <span className="rd-hint">Scroll</span>
        </div>
        <div className="rd-window" ref={windowRef}>
          <canvas ref={canvasRef} className="rd-canvas" />
        </div>
        <div className="rd-hero" ref={heroRef}>
          <div className="rd-hero-in">
            <p className="rd-eyebrow">{HERO.eyebrow}</p>
            <h1>{HERO.title}</h1>
            <p className="rd-lede">{HERO.lede}</p>
            <div className="rd-cta">
              <a className="rd-btn is-solid is-lg" href={trialHref}>Start your {TRIAL}</a>
              <a className="rd-btn is-light is-lg" href="#journey">See how it works</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
