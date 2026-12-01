import { useEffect, useRef, type CSSProperties } from 'react';
import grille from '../../assets/intro/grille.svg';
import { clipAt, frameFor, hintAt, introLength, leftAt, lightAt, progressAt, washAt, wordsAt, zoomAt } from './introTimeline';

// The way into the flythrough (Flythrough.tsx), played by scrolling. It lies
// over the website to begin with: a plain cover with three words on it. A
// line opens down its middle and widens into a window onto the front of a
// truck, close in on its grille; the words draw apart and fade; the window
// grows to fill the screen, and as it does the truck's lamps come on. Their
// light then spreads, in the website's own background colour, until it has
// covered the grille, and fades to leave the website. Every step follows the
// scroll (introTimeline.ts); stop scrolling and everything stops. Scrolling
// back up plays it backwards.
//
// The grille is a drawing (assets/intro/grille.svg) with its lamps off; the
// light is drawn over it here (the blades down each side of the grille, the
// headlamps, and what they throw on the bars).

const WORDS = ['Dispatch', 'Deliver', 'Get paid'];

export function TruckIntro({ onActive }: { onActive: (active: boolean) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const active = useRef(onActive);

  useEffect(() => {
    active.current = onActive;
  });

  useEffect(() => {
    const root = rootRef.current;
    const win = windowRef.current;
    const art = artRef.current;
    if (!root || !win || !art) return;
    let frame = 0;
    let last = -1;
    let on: boolean | null = null;

    // Puts the picture of the grille where it belongs on this screen.
    const place = () => {
      const f = frameFor(root.clientWidth, root.clientHeight);
      art.style.left = `${f.left.toFixed(1)}px`;
      art.style.top = `${f.top.toFixed(1)}px`;
      art.style.width = `${f.side.toFixed(1)}px`;
      art.style.height = `${f.side.toFixed(1)}px`;
      art.style.setProperty('--art', `${f.side.toFixed(1)}px`);
    };

    // Sets everything to where the scroll says it should be.
    const apply = () => {
      frame = 0;
      const p = progressAt(window.scrollY, window.innerHeight);
      const left = leftAt(p);
      const showing = left > 0;
      if (showing !== on) {
        on = showing;
        root.style.visibility = showing ? 'visible' : 'hidden';
        active.current(showing);
      }
      if (!showing || p === last) return;
      last = p;
      const words = wordsAt(p);
      root.style.opacity = left.toFixed(4);
      root.style.setProperty('--apart', words.apart.toFixed(4));
      root.style.setProperty('--shown', words.shown.toFixed(4));
      root.style.setProperty('--hint', hintAt(p).toFixed(4));
      root.style.setProperty('--light', lightAt(p).toFixed(4));
      root.style.setProperty('--wash', washAt(p).toFixed(4));
      win.style.clipPath = clipAt(p);
      art.style.transform = `scale(${zoomAt(p).toFixed(4)})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const onResize = () => {
      place();
      last = -1;
      onScroll();
    };

    place();
    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const skip = () => window.scrollTo({ top: introLength(window.innerHeight), behavior: 'smooth' });

  return (
    <div className="ti" ref={rootRef}>
      <div className="ti-cover" aria-hidden="true">
        <p className="ti-note">RunTruck · Transportation management for trucking companies</p>
        {WORDS.map((w, i) => (
          <span key={w} className={`ti-word is-${i + 1}`} style={{ '--side': i === 1 ? 1 : -1 } as CSSProperties}>{w}</span>
        ))}
        <p className="ti-hint">Scroll</p>
      </div>
      <div className="ti-window" ref={windowRef} aria-hidden="true">
        <div className="ti-art" ref={artRef}>
          <img className="ti-grille" src={grille} alt="" decoding="async" />
          <span className="ti-spill" />
          <span className="ti-lamp is-left"><i /><i /></span>
          <span className="ti-lamp is-right"><i /><i /></span>
          <span className="ti-blade is-left" />
          <span className="ti-blade is-right" />
        </div>
        <div className="ti-wash" />
      </div>
      <button type="button" className="ti-skip" onClick={skip}>Skip intro</button>
    </div>
  );
}
