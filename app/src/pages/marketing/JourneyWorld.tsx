import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  faClipboardList, faFileInvoiceDollar, faFileSignature, faMoneyBillWave, faRoute, faTruckFast,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { JOURNEY } from '../../data/site';
import { prefersReducedMotion, progressOf } from '../../lib/scrollFx';
import { TRUCK, buildWorld, iso, labelAt, onRoute, sceneAt, shareOf, type Face, type Heading } from './miniature';
import booked from '../../assets/screens/booked.webp';
import dispatched from '../../assets/screens/dispatched.webp';
import transit from '../../assets/screens/transit.webp';
import delivered from '../../assets/screens/delivered.webp';
import invoiced from '../../assets/screens/invoiced.webp';
import paid from '../../assets/screens/paid.webp';

// The top of the landing page: one load, L-40218 from Fresno to Reno, told
// as a miniature town the camera glides across while the page is scrolled.
// It opens on the office and the yard with the page's headline; each stretch
// of scrolling then moves the camera on to the next step of the load, the
// truck drives the road to it, the card says what happens there, and the
// RunTruck screen for that step comes in beside it. The tabs along the
// bottom jump to a step.
//
// The town is drawn once (miniature.ts); scrolling only moves it, by
// writing a transform on the drawing and on the truck, so nothing is
// re-rendered while scrolling except when the step changes. With "reduce
// motion" on, the camera does not glide: it cuts from step to step.

const SCREENS: { src: string; h: number; caption: string; alt: string }[] = [
  { src: booked, h: 1032, caption: 'Loads, the Booked tab', alt: 'RunTruck’s Loads page on the Booked tab: a load with its stops, customer, commodity, weight, equipment and rate, and a button to move it to Dispatched.' },
  { src: dispatched, h: 1128, caption: 'The planner, every truck’s week', alt: 'RunTruck’s planner: each truck and driver as a row across the week, with the loads booked on it and the empty days between.' },
  { src: transit, h: 786, caption: 'The load’s own page', alt: 'The page of load L-40218, Fresno to Reno: miles, line haul, driver pay and margin, then the pickup, fuel stop and delivery with their appointments.' },
  { src: delivered, h: 993, caption: 'Accounting, delivered and not yet invoiced', alt: 'RunTruck’s Uninvoiced list: delivered loads with their customer, route, delivery day, whether the proof of delivery is attached, and the amount.' },
  { src: invoiced, h: 736, caption: 'Accounting, open invoices', alt: 'RunTruck’s open invoices: each with its customer, load, issue and due dates, amount and whether it is a draft or sent.' },
  { src: paid, h: 909, caption: 'Payroll, pay runs and drivers', alt: 'RunTruck’s payroll: pay runs with their period, pay date, gross and net, and each driver with how they are paid, per mile or a share of line haul.' },
];

const ICONS: IconDefinition[] = [faClipboardList, faTruckFast, faRoute, faFileSignature, faFileInvoiceDollar, faMoneyBillWave];

// Labels standing over places in the town: tile, a point on it, and what it is.
const PLACES: { tile: number; x: number; y: number; z: number; name: string; where?: string }[] = [
  { tile: 0, x: 29, y: 22, z: 24, name: 'Your office' },
  { tile: 1, x: 21, y: 24, z: 12, name: 'Your yard' },
  { tile: 2, x: 24, y: 23, z: 18, name: 'Pickup', where: 'Fresno, CA' },
  { tile: 4, x: 23, y: 22, z: 18, name: 'Delivery', where: 'Reno, NV' },
  { tile: 5, x: 23, y: 23, z: 50, name: 'The customer' },
  { tile: 6, x: 22, y: 23, z: 14, name: 'Home terminal' },
];

const faceList = (faces: Face[]) => faces.map((f, i) => <polygon key={i} className={`mt-${f.mat} mt-${f.side}`} points={f.points} />);
const HEADINGS: Heading[] = ['x', '-y', 'y', '-x'];

export function JourneyWorld({ children }: { children: ReactNode }) {
  const world = useMemo(() => buildWorld(), []);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const truck = useRef<SVGGElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const [stop, setStop] = useState(0);

  useEffect(() => {
    const el = section.current, st = stage.current, bd = board.current, tr = truck.current, tg = tag.current;
    if (!el || !st || !bd || !tr || !tg) return;
    const cut = prefersReducedMotion();
    let frame = 0;
    const place = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const w = st.clientWidth, h = st.clientHeight;
      let p = progressOf(rect.top, rect.height, window.innerHeight, 'through');
      // Reduced motion: hold each step's shot, cutting to the next one.
      if (cut) p = shareOf(sceneAt(p).stop);
      const { shot, truck: along, stop: now } = sceneAt(p);
      // Where on screen the camera's point is held: centred on a phone; on a
      // wide screen right of centre for the opening, left of it beside a step.
      const narrow = w < 760;
      const fx = narrow ? 0.5 : 0.6 - 0.27 * shot.side;
      const fy = narrow ? 0.4 : 0.5 - 0.06 * shot.side;
      const zoom = shot.zoom * (narrow ? 0.62 : Math.min(1.1, Math.max(0.75, w / 1440)));
      const focus = iso(shot.x, shot.y, 0);
      const tx = w * fx - (focus.x - world.minX) * zoom;
      const ty = h * fy - (focus.y - world.minY) * zoom;
      bd.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${zoom.toFixed(4)})`;
      const { at, heading } = onRoute(along);
      const pos = iso(at.x, at.y, 0);
      tr.style.transform = `translate(${(pos.x - world.minX).toFixed(1)}px, ${(pos.y - world.minY).toFixed(1)}px)`;
      tr.dataset.heading = heading;
      const top = iso(at.x, at.y, 12);
      tg.style.transform = `translate(${(top.x - world.minX).toFixed(1)}px, ${(top.y - world.minY).toFixed(1)}px)`;
      setStop(now);
    };
    const onScroll = () => {
      if (document.hidden) place();
      else if (!frame) frame = window.requestAnimationFrame(place);
    };
    place();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [world]);

  // Jump to a stop: scroll to where the camera has settled on it.
  const goTo = (to: number) => {
    const el = section.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + shareOf(to) * travel, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const step = stop - 1; // -1 on the opening
  const offset = `translate(${-world.minX} ${-world.minY})`;
  return (
    <section className="jw" ref={section} aria-label="One load, from booked to paid">
      {/* "How it works" lands on the first step. */}
      <span id="journey" className="jw-mark" aria-hidden="true" />
      <div className="jw-stage" ref={stage} data-stop={stop}>
        <div className="jw-board" ref={board} style={{ width: world.width, height: world.height }}>
          <svg
            className="jw-map" width={world.width} height={world.height} viewBox={`0 0 ${world.width} ${world.height}`}
            role="img" aria-label="A miniature of the load’s route: your office and yard, the cold store in Fresno where it is picked up, the road over the hills, the warehouse in Reno where it is delivered, the customer’s tower and your home terminal."
          >
            <g transform={offset}>
              <g>{faceList(world.ground)}</g>
              <g>{world.road.surface.map((d, i) => <polygon key={i} className="mt-asphalt" points={d} />)}</g>
              <g>{world.road.lines.map((d, i) => <polygon key={i} className="mt-lane" points={d} />)}</g>
              <g>{world.shadows.map((d, i) => <polygon key={i} className="mt-shadow" points={d} />)}</g>
              <g>{faceList(world.objects)}</g>
            </g>
            <g ref={truck} className="jw-truck" data-heading="x">
              {HEADINGS.map((h) => <g key={h} data-face={h}>{faceList(TRUCK[h])}</g>)}
            </g>
          </svg>
          <span className="jw-place jw-ours" ref={tag} aria-hidden="true"><span className="jw-pin"><b>Your load</b></span></span>
          {PLACES.map((pl) => {
            const p = labelAt(pl.tile, pl.x, pl.y, pl.z);
            return (
              <span key={pl.name} className="jw-place" style={{ transform: `translate(${(p.x - world.minX).toFixed(0)}px, ${(p.y - world.minY).toFixed(0)}px)` }} aria-hidden="true">
                <span className="jw-pin"><b>{pl.name}</b>{pl.where && <span>{pl.where}</span>}</span>
              </span>
            );
          })}
        </div>

        <div className="jw-ui">
          <div className="jw-cards">
            <div className={`jw-card jw-hero${stop === 0 ? ' is-on' : ''}`} aria-hidden={stop === 0 ? undefined : true} inert={stop !== 0}>
              {children}
            </div>
            {JOURNEY.map((s, i) => (
              <article key={s.key} className={`jw-card${i === step ? ' is-on' : ''}`} aria-hidden={i === step ? undefined : true} inert={i !== step}>
                <p className="jw-load"><span className={`jw-chip is-${s.key}`}>{s.status}</span></p>
                <h2>{s.title}</h2>
                <p>{s.body}</p>
              </article>
            ))}
          </div>

          <div className="jw-screens">
            {SCREENS.map((s, i) => (
              <figure key={s.src} className={`jw-screen${i === step ? ' is-on' : ''}`} aria-hidden={i === step ? undefined : true}>
                <div className="jw-shot" data-slot={`step-${i + 1}`} data-kind="product" data-alt={s.caption} style={{ '--ar': `1368 / ${s.h}` } as CSSProperties}>
                  <img src={s.src} alt={s.alt} width={1368} height={s.h} decoding="async" />
                </div>
                <figcaption>{s.caption}</figcaption>
              </figure>
            ))}
          </div>

          <nav className="jw-steps" aria-label="The load’s steps">
            <ol>
              {JOURNEY.map((s, i) => (
                <li key={s.key} className={i === step ? 'is-on' : i < step ? 'is-done' : undefined}>
                  <button type="button" onClick={() => goTo(i + 1)} aria-current={i === step ? 'step' : undefined}>
                    <Fa icon={ICONS[i]} />
                    <span>{s.status}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </div>
    </section>
  );
}
