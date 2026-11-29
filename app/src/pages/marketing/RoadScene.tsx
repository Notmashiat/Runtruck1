import { useEffect, useRef, type CSSProperties } from 'react';
import { RustTruck } from './RustTruck';
import { DUST_FROM, STACK_TOPS } from './truckGeometry';

// The truck on the road: a desert highway seen side on. The sky and sun stay
// put; mesas, dunes, the road's lane marks and the scrub in front slide past
// at different speeds, so the truck seems to drive while it stays in frame.
// Dust boils up behind the wheels, smoke pours from the stacks, wind streaks
// cross the screen, and a film grain sits over everything. Day in day mode,
// dusk with the lights on in night mode (all in styles/landing.css).
//
// Every movement is a CSS animation of transform or opacity, so the browser
// can run it without redrawing; it stops while the scene is off screen.

// A row of mesas, drawn to tile: it starts and ends at the same height.
const MESAS = 'M0 220 L0 150 L60 150 L80 120 L200 118 L215 150 L330 152 L360 170 L470 168 L480 110 L520 96 L640 94 L660 112 L700 150 L860 148 L880 130 L960 128 L990 160 L1120 162 L1140 104 L1180 90 L1300 88 L1320 120 L1360 150 L1500 152 L1530 140 L1600 150 L1600 220 Z';
const DUNES = 'M0 160 L0 92 C 120 62, 220 62, 320 86 S 520 122, 640 96 S 860 52, 980 80 S 1140 104, 1200 92 L1200 160 Z';
// Scrub and stones in the near ground.
const SCRUB = 'M40 60 l6 -14 l4 10 l5 -16 l4 14 l6 -8 l2 14 Z M210 64 a9 5 0 1 0 18 0 Z M330 62 l5 -12 l3 8 l6 -14 l3 12 l4 -6 l1 12 Z M520 66 a14 7 0 1 0 28 0 Z M640 60 l7 -18 l4 12 l6 -10 l3 16 Z M780 66 a7 4 0 1 0 14 0 Z';

function Tile({ className, d, viewBox }: { className: string; d: string; viewBox: string }) {
  return (
    <div className={`rd-layer ${className}`} aria-hidden="true">
      <div className="rd-strip">
        {[0, 1].map((i) => (
          <svg key={i} viewBox={viewBox} preserveAspectRatio="none"><path d={d} /></svg>
        ))}
      </div>
    </div>
  );
}

const dust = Array.from({ length: 18 }, (_, i) => ({
  from: DUST_FROM[i % DUST_FROM.length],
  delay: -(i * 0.19),
  size: 70 + (i % 5) * 16,
}));
const smoke = Array.from({ length: 10 }, (_, i) => ({
  from: STACK_TOPS[i % 2],
  delay: -(i * 0.23),
}));
const streaks = [12, 21, 33, 47, 58, 66, 72, 81].map((top, i) => ({ top, delay: -(i * 0.37), len: 80 + (i % 3) * 70 }));

export function RoadScene({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  // Stops every animation while the scene is off screen.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') return;
    const seen = new IntersectionObserver(([e]) => el.classList.toggle('is-paused', !e.isIntersecting));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <div className={`rd-scene ${className}`} ref={ref} aria-hidden="true">
      <div className="rd-sky" />
      <div className="rd-sun" />
      <Tile className="rd-mesas" d={MESAS} viewBox="0 0 1600 220" />
      <Tile className="rd-dunes" d={DUNES} viewBox="0 0 1200 160" />
      <div className="rd-road">
        <div className="rd-road-cracks" />
        <div className="rd-lane"><div className="rd-lane-strip" /></div>
      </div>
      <div className="rd-rig">
        <div className="rd-beam" />
        <div className="rd-shadow" />
        {dust.map((p, i) => (
          <span key={`d${i}`} className="rd-puff" style={{ left: `${p.from.x * 100}%`, top: `${p.from.y * 100}%`, width: p.size, height: p.size, animationDelay: `${p.delay}s` } as CSSProperties} />
        ))}
        <RustTruck />
        {smoke.map((p, i) => (
          <span key={`s${i}`} className="rd-smoke" style={{ left: `${p.from.x * 100}%`, top: `${p.from.y * 100}%`, animationDelay: `${p.delay}s` } as CSSProperties} />
        ))}
      </div>
      <Tile className="rd-scrub" d={SCRUB} viewBox="0 0 900 80" />
      {streaks.map((s, i) => (
        <span key={`w${i}`} className="rd-streak" style={{ top: `${s.top}%`, width: s.len, animationDelay: `${s.delay}s` } as CSSProperties} />
      ))}
      <div className="rd-haze" />
      <div className="rd-grain" />
    </div>
  );
}
