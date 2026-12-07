// The product section's Dashboard: Kyngpyn's own, live on demo data
// (LiveApp.tsx), where a picture of it used to be. Its code is fetched when
// the section comes near (or the page is idle); it is drawn once it is near.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { LIVE_PANELS } from './panels';
import { useLiveModule } from './LiveScreens';
import { useOutOfTabOrder } from './tabOrder';
import './live.css';

const spec = LIVE_PANELS.dashboard;

export function LiveDashboard({ reduced }: { reduced: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // In view (most of it): the pointer plays then, and stops when it is scrolled away.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((list) => { const e = list[list.length - 1]; if (e) setSeen(e.intersectionRatio >= 0.6); }, { threshold: [0, 0.6] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const mod = useLiveModule(near);
  const [trying, setTrying] = useState(false);
  const [replay, setReplay] = useState(0);
  const [playing, setPlaying] = useState(false);
  useOutOfTabOrder(frame, !trying);
  return (
    <figure className="hm-dash">
      <div className="hm-dash-shot lv-glass" ref={frame} role="region" aria-label={spec.label} style={{ '--ar': `1368 / ${spec.h}` } as CSSProperties}>
        {mod && near && (
          <mod.LiveHost>
            <mod.LiveSlot spec={spec} on={seen} reduced={reduced} replay={replay} onPlaying={setPlaying} />
          </mod.LiveHost>
        )}
      </div>
      <figcaption className="lv-caption">
        <span>The dashboard · live demo</span>
        <span className="lv-acts">
          <button type="button" className="lv-btn" onClick={() => setReplay((n) => n + 1)} disabled={playing} aria-label="Show again what is pressed: the dashboard">Replay</button>
          <button type="button" className="lv-btn lv-try" aria-pressed={trying} onClick={() => setTrying((t) => !t)}>{trying ? 'Done' : 'Try it'}</button>
        </span>
      </figcaption>
    </figure>
  );
}
