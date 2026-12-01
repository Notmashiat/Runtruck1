import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import {
  faArrowLeft, faArrowPointer, faArrowRight, faClipboardList, faFileInvoiceDollar, faFileSignature, faMoneyBillWave,
  faPause, faPlay, faRoute, faTruckFast, type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { JOURNEY } from '../../data/site';
import { prefersReducedMotion, progressOf } from '../../lib/scrollFx';
import {
  CLOUDS, CLOUD_HEIGHT, FORKLIFT, FORKLIFTS, LOAD_ON_FORKS, PERSON, SHOTS, STOPS, TRAFFIC, TRAFFIC_MODELS, TRUCK, TRUCK_AT, WALKERS,
  buildWorld, cloudAt, easeInOut, flightAt, flightTime, iso, labelAt, onRoute, shareOf, shuttleAt, stopOf, trafficAt, withinStop,
  type Face, type Heading, type Pt, type Shot,
} from './miniature';
import booked from '../../assets/screens/booked.webp';
import dispatched from '../../assets/screens/dispatched.webp';
import transit from '../../assets/screens/transit.webp';
import delivered from '../../assets/screens/delivered.webp';
import invoiced from '../../assets/screens/invoiced.webp';
import paid from '../../assets/screens/paid.webp';

// The top of the landing page: one load, Fresno to Reno, told as a living
// miniature town. It opens on the office and the yard with the page's
// headline. Each step of the load is a stop: scrolling a stretch further, or
// pressing the step's button ("Move to Dispatched", "Move to En route", the
// same words as the button in RunTruck), flies the camera to the next place
// while your truck drives there; the card says what happens and the RunTruck
// screen for that step comes in beside it, a pointer showing the control
// that does it. The town lives while the camera holds: oncoming traffic,
// forklifts loading, people walking, clouds and their shadows.
//
// Everything is drawn once (miniature.ts). One animation loop moves it by
// writing transforms, so nothing is re-rendered except when the step
// changes. The controls work from the keyboard (arrow keys, Home and End),
// changes are read out to screen readers, the motion can be paused, and
// with "reduce motion" on the camera cuts between stops and the town keeps
// still unless asked to move.

const SCREENS: { src: string; h: number; caption: string; alt: string; spot: [number, number, number, number]; point: [number, number] }[] = [
  { src: booked, h: 1032, caption: 'Loads, the Booked tab', spot: [0.506, 0.688, 0.211, 0.07], point: [0.6, 0.72], alt: 'RunTruck’s Loads page on the Booked tab: a load with its stops, customer, commodity, weight, equipment and rate, and the button that moves it to Dispatched.' },
  { src: dispatched, h: 1128, caption: 'The planner, every truck’s week', spot: [0.398, 0.882, 0.17, 0.078], point: [0.47, 0.915], alt: 'RunTruck’s planner: each truck and driver as a row across the week, with the loads booked on it and the empty days between, the Fresno to Reno load on truck T-114.' },
  { src: transit, h: 786, caption: 'The load’s own page', spot: [0.028, 0.462, 0.452, 0.17], point: [0.3, 0.53], alt: 'The page of the Fresno to Reno load: miles, line haul, driver pay and margin, then the pickup at Northgate Cold Storage marked complete, the fuel stop and the delivery.' },
  { src: delivered, h: 993, caption: 'Accounting, delivered and not yet invoiced', spot: [0.006, 0.232, 0.988, 0.114], point: [0.64, 0.29], alt: 'RunTruck’s Uninvoiced list: delivered loads with their customer, route, delivery day, whether the proof of delivery is attached, and the amount.' },
  { src: invoiced, h: 736, caption: 'Accounting, open invoices', spot: [0.006, 0.341, 0.988, 0.112], point: [0.87, 0.4], alt: 'RunTruck’s open invoices: each with its customer, load, issue and due dates, amount and whether it is a draft or sent.' },
  { src: paid, h: 909, caption: 'Payroll, pay runs and drivers', spot: [0.006, 0.254, 0.988, 0.122], point: [0.94, 0.315], alt: 'RunTruck’s payroll: pay runs with their period, pay date, gross and net marked paid, and each driver with how they are paid.' },
];

// On a phone each screen is shown larger than its frame, so its words can
// be read; this places it so the control the pointer presses is in view.
const PHONE_ZOOM = 1.9;
const PHONE_FRAME = 10 / 16; // the frame's height over its width
function phoneCrop(s: (typeof SCREENS)[number]): CSSProperties {
  const tall = (PHONE_ZOOM * s.h) / 1368 / PHONE_FRAME; // the screen's height, in frame heights
  const clamp = (n: number, lo: number) => Math.min(0, Math.max(lo, n));
  const [cx, cy] = s.point; // where the pointer presses
  return {
    '--ar': `1368 / ${s.h}`,
    '--zoom': `${PHONE_ZOOM * 100}%`,
    '--ox': `${(clamp(0.5 - cx * PHONE_ZOOM, 1 - PHONE_ZOOM) * 100).toFixed(1)}%`,
    '--oy': `${(clamp(0.5 - cy * tall, 1 - tall) * 100).toFixed(1)}%`,
  } as CSSProperties;
}

const ICONS: IconDefinition[] = [faClipboardList, faTruckFast, faRoute, faFileSignature, faFileInvoiceDollar, faMoneyBillWave];

// What the forward button says at each stop: RunTruck's own words for the
// next step. From the last step it starts the load again.
const NEXT = ['Book the load', 'Move to Dispatched', 'Move to En route', 'Move to Delivered', 'Create invoice', 'Record payment', 'Run it again'];
const backLabel = (stop: number) => (stop <= 1 ? 'Back to the start' : `Back to ${JOURNEY[stop - 2].status}`);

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
const turnPt = (x: number, y: number, h: Heading): Pt => (h === 'x' ? { x, y } : h === '-x' ? { x: -x, y: -y } : h === 'y' ? { x: -y, y: x } : { x: y, y: -x });

// A model drawn for every heading; the one showing is picked by data-heading.
function Turning({ faces, className, refFn }: { faces: Record<Heading, Face[]>; className: string; refFn: (el: SVGGElement | null) => void }) {
  return (
    <g ref={refFn} className={`jw-mover ${className}`} data-heading="x">
      {HEADINGS.map((h) => <g key={h} data-face={h}>{faceList(faces[h])}</g>)}
    </g>
  );
}

// Each stop's drift direction: scrolling within a stop eases the camera a
// little toward the next place (the last one back toward where it came from).
const DRIFT = SHOTS.map((s, i) => {
  const o = SHOTS[i + 1] ?? SHOTS[i - 1];
  const sign = SHOTS[i + 1] ? 1 : -1;
  const dx = (o.x - s.x) * sign, dy = (o.y - s.y) * sign;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
});
const DRIFT_SPAN = 26; // world units, end to end of a stop's stretch

const PUFFS = 10;

interface Flight { from: Shot; to: Shot; start: number; ms: number; hops: number; truckFrom: number; truckTo: number; back: boolean }

export function JourneyWorld({ children }: { children: ReactNode }) {
  const world = useMemo(() => buildWorld(), []);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const truck = useRef<SVGGElement | null>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const cars = useRef<(SVGGElement | null)[]>([]);
  const lifts = useRef<(SVGGElement | null)[]>([]);
  const people = useRef<(SVGGElement | null)[]>([]);
  const clouds = useRef<(SVGGElement | null)[]>([]);
  const shades = useRef<(SVGGElement | null)[]>([]);
  const puffs = useRef<(SVGCircleElement | null)[]>([]);

  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [stop, setStop] = useState(0);
  const [lively, setLively] = useState(!reduced); // the town's own motion
  const [playing, setPlaying] = useState(false); // stepping through the load by itself
  const [said, setSaid] = useState('');

  // The animation's own state, kept out of React.
  const engine = useRef({
    target: 0,
    cam: { ...SHOTS[0] } as Shot,
    fly: null as Flight | null,
    truck: TRUCK_AT[0],
    drift: 0,
    driftTo: 0,
    clock: 0,
    last: 0,
    lively: !reduced,
    visible: true,
    ignoreScroll: 0,
    smoke: Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, age: 9 })),
    nextPuff: 0,
  });
  useEffect(() => { engine.current.lively = lively; }, [lively]);

  // Fly to a stop.
  const fly = useCallback((to: number) => {
    const e = engine.current;
    if (to === e.target) return;
    const hops = Math.abs(to - e.target);
    e.fly = {
      from: { ...e.cam }, to: SHOTS[to], start: performance.now(), ms: reduced ? 0 : flightTime(hops) * 1000, hops,
      truckFrom: e.truck, truckTo: TRUCK_AT[to], back: to < e.target,
    };
    e.target = to;
    setStop(to);
  }, [reduced]);

  // Go to a stop from a control: fly there, and put the page's scroll in
  // that stop's stretch so scrolling carries on from it.
  const goTo = useCallback((to: number, why: 'user' | 'play' = 'user') => {
    const next = Math.max(0, Math.min(STOPS - 1, to));
    if (why === 'user') setPlaying(false);
    fly(next);
    setSaid(next === 0 ? 'Back at the start.' : `The load is ${JOURNEY[next - 1].status}. ${JOURNEY[next - 1].title}`);
    const el = section.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    engine.current.ignoreScroll = performance.now() + 150;
    window.scrollTo({ top: top + shareOf(next) * travel, behavior: 'instant' });
  }, [fly]);

  // Scrolling: which stop's stretch the page is in, and how far through it.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const onScroll = () => {
      const e = engine.current;
      const rect = el.getBoundingClientRect();
      const p = progressOf(rect.top, rect.height, window.innerHeight, 'through');
      e.driftTo = reduced ? 0 : (withinStop(p) - 0.5) * DRIFT_SPAN;
      if (performance.now() < e.ignoreScroll) return;
      const s = stopOf(p);
      if (s !== e.target) {
        setPlaying(false);
        fly(s);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [fly, reduced]);

  // Playing the load: the next step a moment after the camera has settled.
  // It stops of itself on the last step.
  const running = playing && stop < STOPS - 1;
  useEffect(() => {
    if (!running) return;
    const wait = (reduced ? 0 : flightTime(1) * 1000) + 2800;
    const timer = window.setTimeout(() => goTo(stop + 1, 'play'), wait);
    return () => window.clearTimeout(timer);
  }, [running, stop, goTo, reduced]);

  // The animation loop, running while the scene is on screen.
  useEffect(() => {
    const st = stage.current, bd = board.current;
    if (!st || !bd) return;
    const e = engine.current;
    let frame = 0;
    const put = (el: Element | null, p: Pt, z = 0, heading?: Heading, extra = '') => {
      if (!el) return;
      const s = iso(p.x, p.y, z);
      el.setAttribute('transform', `translate(${(s.x - world.minX).toFixed(1)} ${(s.y - world.minY).toFixed(1)})${extra}`);
      if (heading) (el as SVGGElement).dataset.heading = heading;
    };

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, e.last ? (now - e.last) / 1000 : 0);
      e.last = now;
      if (e.lively) e.clock += dt;

      // The camera and the truck.
      let moving = false;
      if (e.fly) {
        const f = e.fly;
        const t = f.ms ? (now - f.start) / f.ms : 1;
        e.cam = flightAt(f.from, f.to, t, f.hops);
        // Forward, the truck drives; back, it is simply where it was then.
        const k = easeInOut(Math.min(Math.max(t, 0), 1));
        e.truck = f.back ? (t < 0.5 ? f.truckFrom : f.truckTo) : f.truckFrom + (f.truckTo - f.truckFrom) * k;
        moving = !f.back && f.truckTo !== f.truckFrom && t < 1;
        if (t >= 1) { e.fly = null; e.cam = { ...f.to }; e.truck = f.truckTo; }
      }
      e.drift += (e.driftTo - e.drift) * (1 - Math.exp(-dt * 4));

      const w = st.clientWidth, h = st.clientHeight;
      const narrow = w < 760;
      const dir = DRIFT[e.target];
      const cx = e.cam.x + dir.x * e.drift, cy = e.cam.y + dir.y * e.drift;
      const fx = narrow ? 0.5 : 0.6 - 0.27 * e.cam.side;
      const fy = narrow ? 0.42 : 0.5 - 0.06 * e.cam.side;
      const zoom = e.cam.zoom * (narrow ? 0.62 : Math.min(1.1, Math.max(0.75, w / 1440)));
      const focus = iso(cx, cy, 0);
      bd.style.transform = `translate3d(${(w * fx - (focus.x - world.minX) * zoom).toFixed(1)}px, ${(h * fy - (focus.y - world.minY) * zoom).toFixed(1)}px, 0) scale(${zoom.toFixed(4)})`;

      const { at, heading } = onRoute(e.truck);
      const bob = moving ? Math.sin(now / 45) * 0.25 : 0;
      put(truck.current, at, 0, heading, ` translate(0 ${bob.toFixed(2)})`);
      if (tag.current) {
        const s = iso(at.x, at.y, 12);
        tag.current.style.transform = `translate(${(s.x - world.minX).toFixed(1)}px, ${(s.y - world.minY).toFixed(1)}px)`;
      }

      // Exhaust while the truck drives.
      if (moving && now > e.nextPuff) {
        const slot = e.smoke.reduce((oldest, p, i) => (p.age > e.smoke[oldest].age ? i : oldest), 0);
        const off = turnPt(4.4, -1.8, heading);
        e.smoke[slot] = { x: at.x + off.x, y: at.y + off.y, z: 8.2, age: 0 };
        e.nextPuff = now + 90;
      }
      e.smoke.forEach((p, i) => {
        p.age += dt;
        p.z += dt * 6;
        const el = puffs.current[i];
        if (!el) return;
        const life = 1.1;
        if (p.age > life) { el.setAttribute('opacity', '0'); return; }
        const s = iso(p.x, p.y, p.z);
        const r = 0.9 + p.age * 2.4;
        el.setAttribute('transform', `translate(${(s.x - world.minX).toFixed(1)} ${(s.y - world.minY).toFixed(1)}) scale(${(r * 5).toFixed(2)})`);
        el.setAttribute('opacity', (0.55 * (1 - p.age / life)).toFixed(2));
      });

      // The town's own life.
      const c = e.clock;
      TRAFFIC.forEach((_, i) => {
        const v = trafficAt(i, c);
        const el = cars.current[i];
        put(el, v.at, 0, v.heading);
        el?.setAttribute('opacity', v.fade.toFixed(2));
      });
      FORKLIFTS.forEach((s, i) => {
        const f = shuttleAt(s, c);
        const el = lifts.current[i];
        // Facing the trailer on the way out, reversing back for the next.
        put(el, f.at, 0, f.out ? f.heading : ({ x: '-x', '-x': 'x', y: '-y', '-y': 'y' } as const)[f.heading]);
        if (el) el.dataset.carrying = f.out ? 'yes' : 'no';
      });
      WALKERS.forEach((s, i) => {
        const f = shuttleAt(s, c);
        const step = e.lively ? Math.abs(Math.sin(c * 7 + i)) * 0.25 : 0;
        put(people.current[i], f.at, step, f.heading);
      });
      CLOUDS.forEach((_, i) => {
        const p = cloudAt(i, c);
        put(clouds.current[i], p, CLOUD_HEIGHT);
        put(shades.current[i], p, 0);
      });

      if (e.visible) frame = window.requestAnimationFrame(tick);
    };

    const start = () => { if (!frame) { e.last = 0; frame = window.requestAnimationFrame(tick); } };
    const stopLoop = () => { if (frame) window.cancelAnimationFrame(frame); frame = 0; };
    const seen = new IntersectionObserver(([entry]) => {
      e.visible = entry.isIntersecting;
      if (e.visible) start();
      else { stopLoop(); setPlaying(false); }
    });
    seen.observe(st);
    start();
    return () => { seen.disconnect(); stopLoop(); };
  }, [world]);

  const onKeys = (ev: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: STOPS - 1 };
    if (!(ev.key in keys)) return;
    ev.preventDefault();
    goTo(stop === STOPS - 1 && ev.key === 'ArrowRight' ? 1 : keys[ev.key]);
  };

  const step = stop - 1; // -1 on the opening
  const offset = `translate(${-world.minX} ${-world.minY})`;
  return (
    <section className="jw" ref={section} aria-label="One load, from booked to paid">
      {/* "How it works" lands on the first step. */}
      <span id="journey" className="jw-mark" aria-hidden="true" />
      <div className={`jw-stage${lively ? '' : ' is-still'}`} ref={stage} data-stop={stop}>
        <div className="jw-board" ref={board} style={{ width: world.width, height: world.height }}>
          <svg
            className="jw-map" width={world.width} height={world.height} viewBox={`0 0 ${world.width} ${world.height}`}
            role="img" aria-label="A miniature of the load’s route: your office and yard, the cold store in Fresno where it is picked up, the road over the hills, the warehouse in Reno where it is delivered, the customer’s tower and your home terminal, with traffic, forklifts and people at work."
          >
            <g transform={offset}>
              <g>{faceList(world.ground)}</g>
              <g>{world.road.surface.map((d, i) => <polygon key={i} className="mt-asphalt" points={d} />)}</g>
              <g>{world.road.lines.map((d, i) => <polygon key={i} className="mt-lane" points={d} />)}</g>
              <g>{world.shadows.map((d, i) => <polygon key={i} className="mt-shadow" points={d} />)}</g>
            </g>
            <g className="jw-shades">
              {CLOUDS.map((cl, i) => (
                <g key={i} ref={(el) => { shades.current[i] = el; }}>
                  <ellipse cx={0} cy={0} rx={70 * cl.size} ry={34 * cl.size} className="mt-cloudshade" />
                </g>
              ))}
            </g>
            <g transform={offset}>{faceList(world.objects)}</g>
            {TRAFFIC.map((v, i) => <Turning key={i} faces={TRAFFIC_MODELS[v.model]} className="jw-car" refFn={(el) => { cars.current[i] = el; }} />)}
            {FORKLIFTS.map((_, i) => (
              <g key={i} ref={(el) => { lifts.current[i] = el; }} className="jw-mover jw-lift" data-heading="x" data-carrying="no">
                {HEADINGS.map((h) => <g key={h} data-face={h}>{faceList(FORKLIFT[h])}<g className="jw-pallet">{faceList(LOAD_ON_FORKS[h])}</g></g>)}
              </g>
            ))}
            {WALKERS.map((_, i) => <Turning key={i} faces={PERSON} className="jw-person" refFn={(el) => { people.current[i] = el; }} />)}
            <Turning faces={TRUCK} className="jw-truck" refFn={(el) => { truck.current = el; }} />
            <g className="jw-smoke">
              {Array.from({ length: PUFFS }, (_, i) => <circle key={i} r={1} opacity={0} ref={(el) => { puffs.current[i] = el; }} />)}
            </g>
            <g className="jw-clouds">
              {CLOUDS.map((cl, i) => (
                <g key={i} ref={(el) => { clouds.current[i] = el; }}>
                  <ellipse cx={-30 * cl.size} cy={6 * cl.size} rx={44 * cl.size} ry={20 * cl.size} />
                  <ellipse cx={22 * cl.size} cy={4 * cl.size} rx={50 * cl.size} ry={22 * cl.size} />
                  <ellipse cx={-4 * cl.size} cy={-10 * cl.size} rx={38 * cl.size} ry={22 * cl.size} />
                </g>
              ))}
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
        <div className="jw-tilt jw-tilt-top" aria-hidden="true" />
        <div className="jw-tilt jw-tilt-bottom" aria-hidden="true" />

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
                <div className="jw-shot" data-slot={`step-${i + 1}`} data-kind="product" data-alt={s.caption} style={phoneCrop(s)}>
                  <div className="jw-shot-in" data-keep>
                    <img src={s.src} alt={s.alt} width={1368} height={s.h} decoding="async" />
                    <span
                      className="jw-spot" aria-hidden="true"
                      style={{ left: `${s.spot[0] * 100}%`, top: `${s.spot[1] * 100}%`, width: `${s.spot[2] * 100}%`, height: `${s.spot[3] * 100}%` }}
                    />
                    <span className="jw-pointer" aria-hidden="true" style={{ left: `${s.point[0] * 100}%`, top: `${s.point[1] * 100}%` }}>
                      <Fa icon={faArrowPointer} />
                    </span>
                  </div>
                </div>
                <figcaption>{s.caption}</figcaption>
              </figure>
            ))}
          </div>

          <div className="jw-dock" role="group" aria-label="Move the load through RunTruck" onKeyDown={onKeys}>
            <ol className="jw-steps">
              {JOURNEY.map((s, i) => (
                <li key={s.key} className={i === step ? 'is-on' : i < step ? 'is-done' : undefined}>
                  <button type="button" onClick={() => goTo(i + 1)} aria-current={i === step ? 'step' : undefined}>
                    <Fa icon={ICONS[i]} />
                    <span>{s.status}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="jw-acts">
              {stop > 0 && (
                <button type="button" className="hm-btn hm-btn-quiet jw-back" onClick={() => goTo(stop - 1)} aria-keyshortcuts="ArrowLeft">
                  <Fa icon={faArrowLeft} /><span>{backLabel(stop)}</span>
                </button>
              )}
              <button type="button" className="hm-btn jw-next" onClick={() => goTo(stop === STOPS - 1 ? 1 : stop + 1)} aria-keyshortcuts="ArrowRight">
                <span>{NEXT[stop]}</span><Fa icon={faArrowRight} />
              </button>
              <button type="button" className="hm-btn hm-btn-quiet jw-toggle" aria-pressed={running} onClick={() => { if (!running && stop >= STOPS - 1) goTo(0, 'play'); setLively(true); setPlaying(!running); }}>
                <Fa icon={running ? faPause : faPlay} /><span>{running ? 'Stop playing' : 'Play the load'}</span>
              </button>
              <button type="button" className="hm-btn hm-btn-quiet jw-toggle" aria-pressed={!lively} onClick={() => { setLively(!lively); if (lively) setPlaying(false); }}>
                <Fa icon={lively ? faPause : faPlay} /><span>{lively ? 'Pause the town' : 'Let the town move'}</span>
              </button>
            </div>
          </div>
          <p className="hm-sr" aria-live="polite">{said}</p>
        </div>
      </div>
    </section>
  );
}
