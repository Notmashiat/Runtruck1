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
  const mod = useLiveModule(near);
  const [trying, setTrying] = useState(false);
  useOutOfTabOrder(frame, !trying);
  return (
    <figure className="hm-dash">
      <div className="hm-dash-shot jw-shot lv-glass" ref={frame} role="region" aria-label={spec.label} style={{ '--ar': `1368 / ${spec.h}` } as CSSProperties}>
        {mod && near && (
          <mod.LiveHost>
            <mod.LiveSlot spec={spec} on={near} reduced={reduced} replay={0} />
          </mod.LiveHost>
        )}
      </div>
      <figcaption className="lv-caption">
        <span>The dashboard · live demo</span>
        <span className="lv-acts">
          <button type="button" className="lv-btn lv-try" aria-pressed={trying} onClick={() => setTrying((t) => !t)}>{trying ? 'Done' : 'Try it'}</button>
        </span>
      </figcaption>
    </figure>
  );
}
