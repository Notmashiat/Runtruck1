import { useEffect, useRef, type CSSProperties } from 'react';
import photoSmall from '../../assets/intro/truck-front-1200.jpg';
import photoLarge from '../../assets/intro/truck-front-2400.jpg';
import {
  BAR, FOCUS, FOGS, LAMPS, bloomAt, frameFor, hintAt, introLength, lightAt, progressAt, windowAt, windowPath, zoomAt,
} from './introTimeline';

// The way into the flythrough (Flythrough.tsx), played by scrolling. It lies
// over the website to begin with: a photograph of the front of a truck in a
// dark garage, its lamps off. Scrolling switches the lamps on (the lit lamps
// are drawn over the photograph, and the photograph brightens with them);
// then the grille opens into a window with the website showing through it,
// and the window grows until it covers the screen and this layer is gone.
// Every step follows the scroll (introTimeline.ts); stop scrolling and
// everything stops. Scrolling back up plays it backwards.
//
// The photograph is by cottonbro studio, from Pexels (pexels.com/photo/
// 7006131), free to use under the Pexels licence.

const at = (x: number, y: number): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%` });

export function TruckIntro({ onActive }: { onActive: (active: boolean) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const shotRef = useRef<HTMLDivElement>(null);
  const active = useRef(onActive);

  useEffect(() => {
    active.current = onActive;
  });

  useEffect(() => {
    const root = rootRef.current;
    const shot = shotRef.current;
    if (!root || !shot) return;
    let frame = 0;
    let last = -1;
    let on: boolean | null = null;

    // Puts the photograph where it belongs on this screen.
    const place = () => {
      const f = frameFor(root.clientWidth, root.clientHeight);
      shot.style.left = `${f.left.toFixed(1)}px`;
      shot.style.top = `${f.top.toFixed(1)}px`;
      shot.style.width = `${f.width.toFixed(1)}px`;
      shot.style.height = `${f.height.toFixed(1)}px`;
      shot.style.setProperty('--shot', `${f.width.toFixed(1)}px`);
    };

    // Sets everything to where the scroll says it should be.
    const apply = () => {
      frame = 0;
      const w = root.clientWidth;
      const h = root.clientHeight;
      const p = progressAt(window.scrollY, window.innerHeight);
      const path = windowPath(w, h, windowAt(p, w, h));
      const showing = path !== 'gone';
      if (showing !== on) {
        on = showing;
        root.style.visibility = showing ? 'visible' : 'hidden';
        active.current(showing);
      }
      if (!showing || p === last) return;
      last = p;
      root.style.clipPath = path ? `path(evenodd, "${path}")` : 'none';
      root.style.setProperty('--light', lightAt(p).toFixed(4));
      root.style.setProperty('--bloom', bloomAt(p).toFixed(4));
      root.style.setProperty('--hint', hintAt(p).toFixed(4));
      shot.style.transform = `scale(${zoomAt(p).toFixed(4)})`;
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
      <div className="ti-shot" ref={shotRef} style={{ transformOrigin: `${FOCUS.x * 100}% ${FOCUS.y * 100}%` }} aria-hidden="true">
        <img className="ti-photo" src={photoLarge} srcSet={`${photoSmall} 1200w, ${photoLarge} 2400w`} sizes="140vw" alt="" decoding="async" />
        <span className="ti-spill" />
        <span className="ti-bar" style={{ left: `${BAR.left * 100}%`, width: `${(BAR.right - BAR.left) * 100}%`, top: `${BAR.y * 100}%` }} />
        {FOGS.map((f) => <span key={f.x} className="ti-fog" style={at(f.x, f.y)} />)}
        {LAMPS.map((l) => (
          <span key={l.x} className="ti-lamp" style={at(l.x, l.y)}>
            <i className="ti-halo" />
            <i className="ti-streak" />
            <i className="ti-core" />
          </span>
        ))}
      </div>
      <div className="ti-shade" aria-hidden="true" />
      <p className="ti-hint" aria-hidden="true">Scroll</p>
      <button type="button" className="ti-skip" onClick={skip}>Skip intro</button>
    </div>
  );
}
