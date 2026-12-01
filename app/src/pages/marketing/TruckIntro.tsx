import { useEffect, useRef } from 'react';
import photo from '../../assets/intro/truck-front.webp';
import {
  DURATION, LAMPS, SKIP_TO, frameFor, leftAt, lightAt, markIntroPlayed, showAt, washAt, zoomAt,
} from './introTimeline';

// The way into the flythrough (Flythrough.tsx). It plays by itself when the
// page opens, over the website: the screen is black; slowly the front of a
// truck comes up out of the dark, a little dimmed, its lamps off; the lamps
// come on; then, slowly, the website's own background colour comes up over
// the picture as the lamps' glow spreads, and the whole thing fades to leave
// the website. introTimeline.ts says what happens when.
//
// It plays once per page load. Scrolling, a key or the Skip button cuts to
// its last fade. While the tab is hidden it waits.
//
// The picture is a photograph supplied for the purpose, taken with the lamps
// on. Lamps off is made here: the picture is dimmed and each headlamp is
// covered by a soft patch of dark, which lifts as the lamps come on.

const SKIP_KEYS = new Set(['Escape', 'ArrowDown', 'PageDown', ' ', 'End']);

export function TruckIntro({ onActive }: { onActive: (active: boolean) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const shotRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const active = useRef(onActive);
  const skipRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    active.current = onActive;
  });

  useEffect(() => {
    const root = rootRef.current;
    const shot = shotRef.current;
    const img = photoRef.current;
    if (!root || !shot || !img) return;
    let frame = 0;
    let p = 0;
    let before = 0;
    let started = false;
    let done = false;

    // Puts the photograph where it belongs on this screen.
    const place = () => {
      const f = frameFor(root.clientWidth, root.clientHeight);
      shot.style.left = `${f.left.toFixed(1)}px`;
      shot.style.top = `${f.top.toFixed(1)}px`;
      shot.style.width = `${f.width.toFixed(1)}px`;
      shot.style.height = `${f.height.toFixed(1)}px`;
      shot.style.setProperty('--shot', `${f.width.toFixed(1)}px`);
    };

    const draw = () => {
      root.style.opacity = leftAt(p).toFixed(4);
      root.style.setProperty('--show', showAt(p).toFixed(4));
      root.style.setProperty('--light', lightAt(p).toFixed(4));
      root.style.setProperty('--wash', washAt(p).toFixed(4));
      shot.style.transform = `scale(${zoomAt(p).toFixed(4)})`;
    };

    const finish = () => {
      if (done) return;
      done = true;
      markIntroPlayed();
      root.style.visibility = 'hidden';
      active.current(false);
    };

    // Moves the opening on by the time since the last frame. A long gap (the
    // tab was hidden) counts as one frame, so it carries on from where it was.
    const tick = (now: number) => {
      frame = 0;
      const gap = before ? Math.min(0.05, (now - before) / 1000) : 0;
      before = now;
      p = Math.min(1, p + gap / DURATION);
      draw();
      if (p >= 1) finish();
      else frame = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (started || done) return;
      started = true;
      frame = window.requestAnimationFrame(tick);
    };

    const skip = () => {
      if (done) return;
      p = Math.max(p, SKIP_TO);
      start();
    };
    skipRef.current = skip;
    const onKey = (e: KeyboardEvent) => {
      if (SKIP_KEYS.has(e.key)) skip();
    };

    place();
    draw();
    // It starts once the photograph is in, or after a moment if that is slow.
    const wait = window.setTimeout(start, 1200);
    if (img.complete) start();
    else img.addEventListener('load', start, { once: true });

    window.addEventListener('resize', place);
    window.addEventListener('wheel', skip, { passive: true });
    window.addEventListener('touchmove', skip, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(wait);
      img.removeEventListener('load', start);
      window.removeEventListener('resize', place);
      window.removeEventListener('wheel', skip);
      window.removeEventListener('touchmove', skip);
      window.removeEventListener('keydown', onKey);
      if (frame) window.cancelAnimationFrame(frame);
      // Leaving the page part-way counts as having seen it.
      if (started) markIntroPlayed();
    };
  }, []);

  return (
    <div className="ti" ref={rootRef}>
      <div className="ti-shot" ref={shotRef} aria-hidden="true">
        <img className="ti-photo" ref={photoRef} src={photo} alt="" decoding="async" />
        {LAMPS.map((l) => (
          <span key={l.x} className="ti-lamp" style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%` }}>
            <i className="ti-dark" />
            <i className="ti-glow" />
          </span>
        ))}
      </div>
      <div className="ti-wash" aria-hidden="true" />
      <button type="button" className="ti-skip" onClick={() => skipRef.current()}>Skip intro</button>
    </div>
  );
}
