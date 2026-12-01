import { useEffect, useRef } from 'react';
import { approachAt, hintAt, holeAt, holePath, introLength, progressAt, slitAt } from './introTimeline';
import type { TruckScene } from './truckScene';

// The way into the flythrough (Flythrough.tsx), played by scrolling. It lies
// over the website to begin with: night, and the face of a truck coming
// straight at the camera with its lights on. As the truck closes in, its
// grille opens into a window with the website showing through it, the
// window grows with the grille until it covers the screen, and this layer is
// gone. Every step follows the scroll (introTimeline.ts); stop scrolling and
// everything stops. Scrolling back up plays it backwards.
//
// The truck is a three.js scene (truckScene.ts), loaded in the background so
// the page shows at once. Until it has loaded, or where there is no WebGL,
// the layer is plain night and the window opens in it all the same.

export function TruckIntro({ onActive }: { onActive: (active: boolean) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const active = useRef(onActive);

  useEffect(() => {
    active.current = onActive;
  });

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    let scene: TruckScene | null = null;
    let frame = 0;
    let last = -1;
    let on: boolean | null = null;
    let alive = true;

    // Sets everything to where the scroll says it should be.
    const apply = () => {
      frame = 0;
      const w = root.clientWidth;
      const h = root.clientHeight;
      const p = progressAt(window.scrollY, window.innerHeight);
      const t = approachAt(p);
      const path = holePath(w, h, holeAt(t, w, h), slitAt(p));
      const showing = path !== 'gone';
      if (showing !== on) {
        on = showing;
        root.style.visibility = showing ? 'visible' : 'hidden';
        active.current(showing);
      }
      if (!showing || p === last) return;
      last = p;
      root.style.clipPath = path ? `path(evenodd, "${path}")` : 'none';
      root.style.setProperty('--hint', String(hintAt(p)));
      scene?.set(t);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const onResize = () => {
      scene?.resize(canvas.clientWidth, canvas.clientHeight);
      last = -1;
      onScroll();
    };

    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    import('./truckScene')
      .then(({ createTruckScene }) => {
        if (!alive) return;
        scene = createTruckScene(canvas);
        if (!scene) return;
        root.classList.add('is-live');
        scene.resize(canvas.clientWidth, canvas.clientHeight);
        last = -1;
        apply();
      })
      .catch(() => undefined);

    return () => {
      alive = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (frame) window.cancelAnimationFrame(frame);
      scene?.dispose();
      scene = null;
    };
  }, []);

  const skip = () => window.scrollTo({ top: introLength(window.innerHeight), behavior: 'smooth' });

  return (
    <div className="ti" ref={rootRef}>
      <canvas ref={canvasRef} className="ti-canvas" aria-hidden="true" />
      <p className="ti-hint" aria-hidden="true">Scroll</p>
      <button type="button" className="ti-skip" onClick={skip}>Skip intro</button>
    </div>
  );
}
