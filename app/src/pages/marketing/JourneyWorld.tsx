import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import {
  faArrowLeft, faArrowPointer, faArrowRight, faClipboardList, faFileInvoiceDollar, faFileSignature, faMoneyBillWave,
  faRoute, faTruckFast, type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { JOURNEY } from '../../data/site';
import { prefersReducedMotion, progressOf } from '../../lib/scrollFx';
import {
  CLOUDS, CLOUD_HEIGHT, FERRIES, FERRY, FORKLIFT, FORKLIFTS, LOAD_ON_FORKS, PERSON, PLACES, RAIL_Y, ROUTE_LENGTH, SHOTS, STOPS, TRAFFIC, TRAFFIC_MODELS, TRAIN, TRUCK,
  TRUCK_AT, WALKERS, bandOf, buildWorld, cloudAt, easeInOut, flightAt, flightTime, iso, onRoute, shareOf, shuttleAt, stopOf,
  trafficAt, trainAt, type Face, type Heading, type Pt, type Shot,
} from './miniature';
import booked from '../../assets/screens/booked.webp';
import dispatched from '../../assets/screens/dispatched.webp';
import transit from '../../assets/screens/transit.webp';
import delivered from '../../assets/screens/delivered.webp';
import invoiced from '../../assets/screens/invoiced.webp';
import paid from '../../assets/screens/paid.webp';
import bookedDay from '../../assets/screens/booked-light.webp';
import dispatchedDay from '../../assets/screens/dispatched-light.webp';
import transitDay from '../../assets/screens/transit-light.webp';
import deliveredDay from '../../assets/screens/delivered-light.webp';
import invoicedDay from '../../assets/screens/invoiced-light.webp';
import paidDay from '../../assets/screens/paid-light.webp';

// How it works, on the landing page: one load's round trip, told as a
// living miniature world. It opens on your office and yard with a line on
// what follows. Each step of the load is a stop: scrolling a stretch further, or
// pressing the step's button ("Move to Dispatched", "Move to En route", the
// same words as the button in Kyngpyn), sends your truck driving to the
// next place with the camera following it; the card says what happens and
// the Kyngpyn screen for that step comes in beside it, a pointer showing
// the control that does it. The camera keeps the truck in the open part of
// the scene (clear of the screen and the card), so the screen never hides
// it or the road it is on. The world lives while the camera holds: traffic
// both ways, a goods train, forklifts loading, people walking, a ferry
// crossing to the island, wind turbines turning, clouds and their shadows.
//
// The camera never zooms: the drawing is made at the size it is shown, so
// every edge stays sharp, and the camera only travels. Everything is drawn
// once (miniature.ts). One animation loop moves it by writing transforms;
// what moves is slotted into the band of depth it is in, so it passes in
// front of and behind the buildings properly. Nothing is re-rendered except
// when the step changes. The controls work from the keyboard (arrow keys,
// Home and End), changes are read out to screen readers, and with "reduce
// motion" on the camera cuts between stops and the world keeps still.

// Each screen as the app shows it by night (`src`) and by day (`day`): the page shows the one for the theme it wears.
const SCREENS: { src: string; day: string; h: number; caption: string; alt: string; spot: [number, number, number, number]; point: [number, number] }[] = [
  { src: booked, day: bookedDay, h: 1032, caption: 'Loads, the Booked tab', spot: [0.506, 0.688, 0.211, 0.07], point: [0.6, 0.72], alt: 'Kyngpyn’s Loads page on the Booked tab: a load with its stops, customer, commodity, weight, equipment and rate, and the button that moves it to Dispatched.' },
  { src: dispatched, day: dispatchedDay, h: 1128, caption: 'The planner, every truck’s week', spot: [0.821, 0.879, 0.158, 0.077], point: [0.9, 0.915], alt: 'Kyngpyn’s planner: each truck and driver as a row across the week, with the loads booked on it and the empty days between, the Fresno to Reno load on truck T-114.' },
  { src: transit, day: transitDay, h: 786, caption: 'The load’s own page', spot: [0.029, 0.472, 0.434, 0.228], point: [0.432, 0.56], alt: 'The page of the Fresno to Reno load: miles, line haul, driver pay and margin, then the pickup at Northgate Cold Storage marked complete, the fuel stop and the delivery.' },
  { src: delivered, day: deliveredDay, h: 993, caption: 'Accounting, delivered and not yet invoiced', spot: [0.006, 0.232, 0.988, 0.114], point: [0.64, 0.29], alt: 'Kyngpyn’s Uninvoiced list: delivered loads with their customer, route, delivery day, whether the proof of delivery is attached, and the amount.' },
  { src: invoiced, day: invoicedDay, h: 736, caption: 'Accounting, open invoices', spot: [0.006, 0.341, 0.988, 0.112], point: [0.87, 0.4], alt: 'Kyngpyn’s open invoices: each with its customer, load, issue and due dates, amount and whether it is a draft or sent.' },
  { src: paid, day: paidDay, h: 909, caption: 'Payroll, pay runs and drivers', spot: [0.006, 0.254, 0.988, 0.122], point: [0.94, 0.315], alt: 'Kyngpyn’s payroll: pay runs with their period, pay date, gross and net marked paid, and each driver with how they are paid.' },
];

// On a phone each screen is shown larger than its frame, so its words can
// be read, placed so the control the pointer presses is in view (the
// stylesheet works that out from the frame as it really is, which is
// shorter on a short phone).
const PHONE_ZOOM = 1.9;
function phoneCrop(s: (typeof SCREENS)[number]): CSSProperties {
  return { '--ar': `1368 / ${s.h}`, '--zoom': PHONE_ZOOM, '--hw': (s.h / 1368).toFixed(4), '--cx': s.point[0], '--cy': s.point[1] } as CSSProperties;
}

const ICONS: IconDefinition[] = [faClipboardList, faTruckFast, faRoute, faFileSignature, faFileInvoiceDollar, faMoneyBillWave];

// What the forward button says at each stop: Kyngpyn's own words for the
// next step. From the last step it starts the load again.
const NEXT = ['Book the load', 'Move to Dispatched', 'Move to En route', 'Move to Delivered', 'Create invoice', 'Record payment', 'Run it again'];
const backLabel = (stop: number) => (stop <= 1 ? 'Back to the start' : `Back to ${JOURNEY[stop - 2].status}`);

const SVG = 'http://www.w3.org/2000/svg';
const HEADINGS: Heading[] = ['x', '-y', 'y', '-x'];
const faceList = (faces: Face[]) => faces.map((f, i) => <polygon key={i} className={`mt-${f.mat} mt-${f.side}`} points={f.points} />);
const turnPt = (x: number, y: number, h: Heading): Pt => (h === 'x' ? { x, y } : h === '-x' ? { x: -x, y: -y } : h === 'y' ? { x: -y, y: x } : { x: y, y: -x });

// A thing that moves, made outside React: one group per heading, the one
// showing picked by data-heading (and the forklift's pallet by data-carrying).
function makeMover(models: Record<Heading, Face[]>[], className: string): SVGGElement {
  const g = document.createElementNS(SVG, 'g');
  g.setAttribute('class', `jw-mover ${className}`);
  g.dataset.heading = 'x';
  HEADINGS.forEach((h) => {
    const side = document.createElementNS(SVG, 'g');
    side.dataset.face = h;
    models.forEach((m, mi) => {
      const part = mi === 0 ? side : side.appendChild(document.createElementNS(SVG, 'g'));
      if (mi > 0) part.setAttribute('class', 'jw-pallet');
      m[h].forEach((f) => {
        const poly = document.createElementNS(SVG, 'polygon');
        poly.setAttribute('class', `mt-${f.mat} mt-${f.side}`);
        poly.setAttribute('points', f.points);
        part.appendChild(poly);
      });
    });
    g.appendChild(side);
  });
  return g;
}

const PUFFS = 10;

// How big the world is drawn: fixed for a screen, never animated.
// Wide enough to see the world around each place, the way a model is seen.
const scaleFor = (w: number) => (w < 760 ? 0.46 : Math.min(0.82, Math.max(0.6, (w / 1440) * 0.7)));

// (`at`: milliseconds into the flight, counted frame by frame with long frames cut short. A flight on the wall
// clock would leap ahead after any stall, such as the moment the page changes theme, and the truck with it.)
interface Flight { from: Shot; to: Shot; at: number; ms: number; truckFrom: number; truckTo: number; back: boolean }

// The camera looks at the middle of the stretch of road the truck is on (this far either side of it, in the
// world's units), so it rounds the road's corners instead of snapping round them, and never falls behind.
const STRETCH = 36;
function roadAt(distance: number): Pt {
  let x = 0, y = 0;
  for (let i = -3; i <= 3; i++) {
    const p = onRoute(Math.min(ROUTE_LENGTH, Math.max(0, distance + (i * STRETCH) / 3))).at;
    x += p.x / 7;
    y += p.y / 7;
  }
  return { x, y };
}
// The truck sits a little below the middle of the open space: its label is above it.
const LOW = 14;
// The top of the scene that the page's bar covers (px).
const BAR = 72;

// How dark the world is behind the page's opening, when it is laid over the scene (0: as it is; 1: gone).
const BEHIND = 0.84;

// `lead`: the page's opening (its hero), laid over the start of the scene instead of standing above it: the
// world is then already there behind it, faint, and comes forward as the opening scrolls away. Without it the
// scene begins below whatever is above, rising out of the page as it arrives.
export function JourneyWorld({ children, lead }: { children: ReactNode; lead?: ReactNode }) {
  const world = useMemo(() => buildWorld(), []);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  // What comes in as the scene arrives: see the animation loop.
  const up = useRef<SVGSVGElement>(null);
  const life = useRef<SVGSVGElement>(null);
  const places = useRef<HTMLDivElement>(null);
  const ui = useRef<HTMLDivElement>(null);
  const leadBox = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const veilTop = useRef<HTMLDivElement>(null);
  const veilBottom = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const screens = useRef<HTMLDivElement>(null);
  const slots = useRef<(SVGGElement | null)[]>([]);
  const train = useRef<SVGGElement>(null);
  const blades = useRef<(SVGGElement | null)[]>([]);
  const clouds = useRef<(SVGGElement | null)[]>([]);
  const shades = useRef<(SVGGElement | null)[]>([]);
  const puffs = useRef<(SVGCircleElement | null)[]>([]);

  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [scale, setScale] = useState(() => (typeof window === 'undefined' ? 1 : scaleFor(window.innerWidth)));
  const [stop, setStop] = useState(0);
  const lively = !reduced; // the world's own motion
  const [said, setSaid] = useState('');

  // The animation's own state, kept out of React.
  const engine = useRef({
    target: 0,
    cam: { ...SHOTS[0] } as Shot,
    fly: null as Flight | null,
    truck: TRUCK_AT[0],
    clock: 0,
    last: 0,
    lively: !reduced,
    scale,
    visible: true,
    ignoreScroll: 0,
    arrived: -1,
    leaving: -1,
    smoke: Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, age: 9 })),
    nextPuff: 0,
  });
  useEffect(() => { engine.current.scale = scale; }, [scale]);
  // Every screen, in both themes, is fetched once the page is quiet, so stepping on (or switching day and
  // night) never waits for a picture.
  useEffect(() => {
    const fetchAll = () => SCREENS.forEach((sc) => { new Image().src = sc.src; new Image().src = sc.day; });
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(fetchAll, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(fetchAll, 2500);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const onResize = () => setScale(scaleFor(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Fly to a stop.
  const fly = useCallback((to: number) => {
    const e = engine.current;
    if (to === e.target) return;
    const back = to < e.target;
    // Long enough for the drive there to be watched.
    const drive = back ? 0 : Math.min(3.4, 0.9 + Math.abs(TRUCK_AT[to] - e.truck) / 280);
    e.fly = {
      from: { ...e.cam }, to: SHOTS[to], at: 0, ms: reduced ? 0 : Math.max(flightTime(e.cam, SHOTS[to]), drive) * 1000,
      truckFrom: e.truck, truckTo: TRUCK_AT[to], back,
    };
    e.target = to;
    setStop(to);
  }, [reduced]);

  // Go to a stop from a control: fly there, and put the page's scroll in
  // that stop's stretch so scrolling carries on from it.
  const goTo = useCallback((to: number) => {
    const next = Math.max(0, Math.min(STOPS - 1, to));
    fly(next);
    setSaid(next === 0 ? 'Back at the start.' : `The load is ${JOURNEY[next - 1].status}. ${JOURNEY[next - 1].title}`);
    const el = section.current;
    if (!el) return;
    // (The scene's own scroll starts after the opening laid over it, if there is one.)
    const before = leadBox.current?.offsetHeight ?? 0;
    const top = el.getBoundingClientRect().top + window.scrollY + before;
    const travel = el.offsetHeight - before - window.innerHeight;
    engine.current.ignoreScroll = performance.now() + 150;
    window.scrollTo({ top: top + shareOf(next) * travel, behavior: 'instant' });
  }, [fly]);

  // Scrolling: which stop's stretch the page is in. Within a stretch the
  // camera holds still; crossing into the next one flies it there.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const onScroll = () => {
      const e = engine.current;
      if (performance.now() < e.ignoreScroll) return;
      const rect = el.getBoundingClientRect();
      const before = leadBox.current?.offsetHeight ?? 0;
      const s = stopOf(progressOf(rect.top + before, rect.height - before, window.innerHeight, 'through'));
      if (s !== e.target) fly(s);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [fly]);

  // The animation loop, running while the scene is on screen.
  useEffect(() => {
    const st = stage.current, bd = board.current;
    if (!st || !bd) return;
    const e = engine.current;

    // What moves, made here and slotted into the bands as it goes.
    const truck = makeMover([TRUCK], 'jw-truck');
    const cars = TRAFFIC.map((v) => makeMover([TRAFFIC_MODELS[v.model]], 'jw-car'));
    const lifts = FORKLIFTS.map(() => makeMover([FORKLIFT, LOAD_ON_FORKS], 'jw-lift'));
    const people = WALKERS.map(() => makeMover([PERSON], 'jw-person'));
    const boats = FERRIES.map(() => makeMover([FERRY], 'jw-boat'));
    const all = [truck, ...cars, ...lifts, ...people, ...boats];
    const ox = -world.minX, oy = -world.minY;
    const place = (el: SVGGElement, p: Pt, heading: Heading, lift = 0, ahead = 0) => {
      const s = iso(p.x, p.y, lift);
      el.setAttribute('transform', `translate(${(s.x + ox).toFixed(1)} ${(s.y + oy).toFixed(1)})`);
      if (el.dataset.heading !== heading) el.dataset.heading = heading;
      const slot = slots.current[bandOf(p.x + ahead, p.y + ahead)];
      if (slot && el.parentNode !== slot) slot.appendChild(el);
    };

    let frame = 0;
    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, e.last ? (now - e.last) / 1000 : 0);
      e.last = now;
      if (e.lively) e.clock += dt;

      // Arriving. The scene does not start at a line across the page. Standing below the page's opening, it
      // rises out of the page's own dark as it comes up the screen, and the town comes up out of the ground
      // with it (everything that stands, a little way, fading in). Laid under the opening, it is there from
      // the start, faint, and comes forward as the opening scrolls away. Either way the words come last.
      // Leaving at the bottom, it sinks back into the page.
      const sect = section.current?.getBoundingClientRect();
      if (sect) {
        const tall = window.innerHeight || 1;
        const before = leadBox.current?.offsetHeight ?? 0;
        const layered = before > 0;
        const arrived = Math.round(Math.min(1, Math.max(0, 1 - (sect.top + before) / tall)) * 500) / 500;
        if (arrived !== e.arrived) {
          e.arrived = arrived;
          const ease = (a: number, b: number) => { const t = Math.min(1, Math.max(0, (arrived - a) / (b - a))); return t * t * (3 - 2 * t); };
          if (layered) {
            if (dim.current) dim.current.style.opacity = (BEHIND * (1 - ease(0.05, 0.9))).toFixed(3);
          } else {
            const risen = ease(0.2, 0.92);
            const lift = e.lively ? `translate3d(0, ${((1 - risen) * 34).toFixed(1)}px, 0)` : '';
            for (const el of [up.current, life.current]) {
              if (!el) continue;
              el.style.opacity = risen.toFixed(3);
              el.style.transform = lift;
            }
            // The veil keeps the scene's top edge the page's own colour all the way up, and draws in as it gets there.
            if (veilTop.current) veilTop.current.style.transform = `scaleY(${(1 - ease(0.45, 1)).toFixed(4)})`;
          }
          if (places.current) places.current.style.opacity = ease(0.55, 1).toFixed(3);
          if (ui.current) {
            ui.current.style.opacity = ease(0.6, 1).toFixed(3);
            ui.current.inert = arrived < 0.5;
          }
        }
        const leaving = Math.round(Math.min(1, Math.max(0, 1 - sect.bottom / tall)) * 500) / 500;
        if (leaving !== e.leaving) {
          e.leaving = leaving;
          if (veilBottom.current) veilBottom.current.style.opacity = Math.min(1, leaving * 3).toFixed(3);
        }
      }

      // The truck, and what the camera looks at: the road where the truck is.
      let moving = false;
      let aim: Pt | null = null;
      let shown = 1;
      if (e.fly) {
        const f = e.fly;
        f.at += dt * 1000;
        const t = f.ms ? f.at / f.ms : 1;
        e.cam = flightAt(f.from, f.to, t);
        // Forward, the truck drives and the camera goes with it. Back, the truck is simply where it was then:
        // it slips out of sight as the camera leaves, the camera crosses straight over, and it is there on arrival.
        const k = easeInOut(Math.min(Math.max(t, 0), 1));
        e.truck = f.back ? (t < 0.5 ? f.truckFrom : f.truckTo) : f.truckFrom + (f.truckTo - f.truckFrom) * k;
        moving = !f.back && f.truckTo !== f.truckFrom && t < 1;
        if (f.back && t < 1) {
          const a = roadAt(f.truckFrom), b = roadAt(f.truckTo);
          aim = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
          shown = Math.min(1, Math.max(0, Math.abs(t - 0.5) * 4 - 1));
        }
        if (t >= 1) { e.fly = null; e.cam = { ...f.to }; e.truck = f.truckTo; }
      }
      const { at, heading } = onRoute(e.truck);
      aim ??= roadAt(e.truck);

      // Where on the screen that point is held: the middle of the open space, beside the step's screen and
      // above the card (on a phone: between the screen and the card). The same on the opening, so the truck
      // is already clear of the screen when it comes in.
      const w = st.clientWidth, h = st.clientHeight, z = e.scale;
      let fx = w * 0.5, fy = h * 0.45;
      const cd = cards.current, sc = screens.current;
      if (cd && sc) {
        const s0 = st.getBoundingClientRect(), c = cd.getBoundingClientRect(), g = sc.getBoundingClientRect();
        if (g.left > c.left + 80) {
          fx = (g.left - s0.left - 24) / 2;
          fy = (BAR + (c.top - s0.top) - 12) / 2 + LOW;
        } else {
          fx = w / 2;
          fy = (g.bottom - s0.top + (c.top - s0.top)) / 2 + LOW;
        }
      }
      const focus = iso(aim.x, aim.y, 0);
      let tx = fx - (focus.x + ox) * z, ty = fy - (focus.y + oy) * z;
      // At rest, on whole pixels, so nothing is resampled.
      if (!e.fly) { tx = Math.round(tx); ty = Math.round(ty); }
      bd.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;

      truck.setAttribute('opacity', shown.toFixed(2));
      if (tag.current) tag.current.style.opacity = shown.toFixed(2);
      place(truck, at, heading, moving ? Math.abs(Math.sin(now / 60)) * 0.12 : 0, 4);
      if (tag.current) {
        const s = iso(at.x, at.y, 12);
        tag.current.style.transform = `translate(${((s.x + ox) * z).toFixed(1)}px, ${((s.y + oy) * z).toFixed(1)}px)`;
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
        el.setAttribute('transform', `translate(${(s.x + ox).toFixed(1)} ${(s.y + oy).toFixed(1)}) scale(${((0.9 + p.age * 2.4) * 5).toFixed(2)})`);
        el.setAttribute('opacity', (0.55 * (1 - p.age / life)).toFixed(2));
      });

      // The world's own life.
      const c = e.clock;
      TRAFFIC.forEach((v, i) => {
        const m = trafficAt(v, c);
        place(cars[i], m.at, m.heading, 0, 2);
        cars[i].setAttribute('opacity', m.fade.toFixed(2));
      });
      FORKLIFTS.forEach((s, i) => {
        const f = shuttleAt(s, c);
        // Facing the trailer on the way out, reversing back for the next.
        place(lifts[i], f.at, f.out ? f.heading : ({ x: '-x', '-x': 'x', y: '-y', '-y': 'y' } as const)[f.heading]);
        lifts[i].dataset.carrying = f.out ? 'yes' : 'no';
      });
      WALKERS.forEach((s, i) => {
        const f = shuttleAt(s, c);
        place(people[i], f.at, f.heading, e.lively ? Math.abs(Math.sin(c * 7 + i)) * 0.25 : 0);
      });
      FERRIES.forEach((s, i) => {
        const f = shuttleAt(s, c);
        place(boats[i], f.at, f.heading, e.lively ? Math.sin(c * 1.7 + i) * 0.12 : 0);
      });
      const tr = trainAt(c);
      if (train.current) {
        const s = iso(tr.x, RAIL_Y, 0);
        train.current.setAttribute('transform', `translate(${(s.x + ox).toFixed(1)} ${(s.y + oy).toFixed(1)})`);
        train.current.setAttribute('opacity', tr.fade.toFixed(2));
      }
      blades.current.forEach((b, i) => {
        if (!b) return;
        const t = world.turbines[i];
        const s = iso(t.x, t.y, 27.2);
        b.setAttribute('transform', `translate(${(s.x + ox).toFixed(1)} ${(s.y + oy).toFixed(1)}) rotate(${((c * 70 + i * 40) % 360).toFixed(1)})`);
      });
      CLOUDS.forEach((_, i) => {
        const p = cloudAt(i, c);
        const up = iso(p.x, p.y, CLOUD_HEIGHT), down = iso(p.x, p.y, 0);
        clouds.current[i]?.setAttribute('transform', `translate(${(up.x + ox).toFixed(1)} ${(up.y + oy).toFixed(1)})`);
        shades.current[i]?.setAttribute('transform', `translate(${(down.x + ox).toFixed(1)} ${(down.y + oy).toFixed(1)})`);
      });

      if (e.visible) frame = window.requestAnimationFrame(tick);
    };

    const start = () => { if (!frame) { e.last = 0; frame = window.requestAnimationFrame(tick); } };
    const stopLoop = () => { if (frame) window.cancelAnimationFrame(frame); frame = 0; };
    const seen = new IntersectionObserver(([entry]) => {
      e.visible = entry.isIntersecting;
      if (e.visible) start();
      else stopLoop();
    });
    seen.observe(st);
    start();
    return () => { seen.disconnect(); stopLoop(); all.forEach((el) => el.remove()); };
  }, [world]);

  const onKeys = (ev: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: STOPS - 1 };
    if (!(ev.key in keys)) return;
    ev.preventDefault();
    goTo(stop === STOPS - 1 && ev.key === 'ArrowRight' ? 1 : keys[ev.key]);
  };

  // The drawing, made once, in three layers. The world itself never changes,
  // so it is painted once and only slides: the ground and what lies flat on
  // it; then what stands (its own layer, so the town can rise out of the
  // ground as the scene arrives). Over them, a light layer for everything that moves:
  // cloud shadows, then band by band what stands just in front of a road
  // (drawn again here) with a slot after each band for whatever is moving
  // through it; the train, the turbines' blades, exhaust and clouds on top.
  const floor = useMemo(() => (
    <g transform={`translate(${-world.minX} ${-world.minY})`}>
      <g>{faceList(world.ground)}</g>
      <g>{world.flats.map((f, i) => <polygon key={i} className={`mt-${f.kind}`} points={f.points} />)}</g>
    </g>
  ), [world]);
  const standing = useMemo(() => (
    <g transform={`translate(${-world.minX} ${-world.minY})`}>
      {world.bands.map((band, i) => <g key={i}>{faceList(band)}</g>)}
    </g>
  ), [world]);
  const moving = useMemo(() => {
    const offset = `translate(${-world.minX} ${-world.minY})`;
    return (
      <>
        <g className="jw-shades">
          {CLOUDS.map((cl, i) => (
            <g key={i} ref={(el) => { shades.current[i] = el; }}><ellipse rx={80 * cl.size} ry={38 * cl.size} className="mt-cloudshade" /></g>
          ))}
        </g>
        {world.occluders.map((band, i) => (
          <g key={i}>
            {band.length > 0 && <g transform={offset}>{faceList(band)}</g>}
            <g ref={(el) => { slots.current[i] = el; }} />
          </g>
        ))}
        <g ref={train} className="jw-train">{faceList(TRAIN)}</g>
        <g className="jw-blades">
          {world.turbines.map((_, i) => (
            <g key={i} ref={(el) => { blades.current[i] = el; }}>
              {[0, 120, 240].map((a) => <rect key={a} x={-1.5} y={-62} width={3} height={62} rx={1.5} transform={`rotate(${a})`} />)}
              <circle r={4} />
            </g>
          ))}
        </g>
        <g className="jw-smoke">
          {Array.from({ length: PUFFS }, (_, i) => <circle key={i} r={1} opacity={0} ref={(el) => { puffs.current[i] = el; }} />)}
        </g>
        <g className="jw-clouds">
          {CLOUDS.map((cl, i) => (
            <g key={i} ref={(el) => { clouds.current[i] = el; }}>
              <ellipse cx={-34 * cl.size} cy={6 * cl.size} rx={50 * cl.size} ry={22 * cl.size} />
              <ellipse cx={26 * cl.size} cy={4 * cl.size} rx={56 * cl.size} ry={24 * cl.size} />
              <ellipse cx={-4 * cl.size} cy={-12 * cl.size} rx={42 * cl.size} ry={24 * cl.size} />
            </g>
          ))}
        </g>
      </>
    );
  }, [world]);

  const step = stop - 1; // -1 on the opening
  const at = (x: number, y: number, z: number) => {
    const p = iso(x, y, z);
    return `translate(${((p.x - world.minX) * scale).toFixed(0)}px, ${((p.y - world.minY) * scale).toFixed(0)}px)`;
  };
  return (
    <section className={`jw${lead ? ' is-layered' : ''}`} ref={section} aria-label="One load, from booked to paid">
      {lead && <div className="jw-lead" ref={leadBox}>{lead}</div>}
      {/* "How it works" lands at the start of the section. */}
      <span id="journey" className="jw-mark" aria-hidden="true" />
      <div className={`jw-stage${lively ? '' : ' is-still'}`} ref={stage} data-stop={stop} data-ink-pin="">
        <div className="jw-board" ref={board} style={{ width: Math.round(world.width * scale), height: Math.round(world.height * scale) }}>
          <svg
            className="jw-map" width={Math.round(world.width * scale)} height={Math.round(world.height * scale)} viewBox={`0 0 ${world.width} ${world.height}`}
            role="img" aria-label="A miniature of the load’s round trip: your office and yard, the orchards and the cold store in Fresno where it is picked up, the switchbacks over the snowy Sierra, the warehouse district in Reno where it is delivered, downtown with the customer’s tower, and home again; with traffic, a goods train, forklifts, wind turbines and people at work."
          >
            {floor}
          </svg>
          <svg className="jw-map jw-over" ref={up} width={Math.round(world.width * scale)} height={Math.round(world.height * scale)} viewBox={`0 0 ${world.width} ${world.height}`} aria-hidden="true">
            {standing}
          </svg>
          <svg ref={life} className="jw-map jw-over" width={Math.round(world.width * scale)} height={Math.round(world.height * scale)} viewBox={`0 0 ${world.width} ${world.height}`} aria-hidden="true">
            {moving}
          </svg>
          <div className="jw-places" ref={places} aria-hidden="true">
            <span className="jw-place jw-ours" ref={tag}><span className="jw-pin"><b>Your load</b></span></span>
            {PLACES.map((pl) => (
              <span key={pl.name} className="jw-place" style={{ transform: at(pl.x, pl.y, pl.z) }}>
                <span className="jw-pin"><b>{pl.name}</b>{pl.where && <span>{pl.where}</span>}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="jw-tilt jw-tilt-top" aria-hidden="true" />
        <div className="jw-tilt jw-tilt-bottom" aria-hidden="true" />
        <div className="jw-dim" ref={dim} aria-hidden="true" />
        <div className="jw-veil jw-veil-top" ref={veilTop} aria-hidden="true" />
        <div className="jw-veil jw-veil-bottom" ref={veilBottom} aria-hidden="true" />
        <div className="jw-ui" ref={ui}>
          <div className="jw-cards" ref={cards}>
            <div className={`jw-card jw-hero${stop === 0 ? ' is-on' : ''}`} aria-hidden={stop === 0 ? undefined : true} inert={stop !== 0}>
              {children}
            </div>
            {JOURNEY.map((s, i) => (
              <article key={s.key} className={`jw-card${i === step ? ' is-on' : ''}`} aria-hidden={i === step ? undefined : true} inert={i !== step}>
                <h2>{s.title}</h2>
                <p>{s.body}</p>
              </article>
            ))}
          </div>

          <div className="jw-screens" ref={screens}>
            {SCREENS.map((s, i) => (
              <figure key={s.src} className={`jw-screen${i === step ? ' is-on' : ''}`} aria-hidden={i === step ? undefined : true}>
                <div className="jw-shot" data-slot={`step-${i + 1}`} data-kind="product" data-alt={s.caption} style={phoneCrop(s)}>
                  <div className="jw-shot-in" data-keep>
                    <img className="is-night" src={s.src} alt={s.alt} width={1368} height={s.h} loading="lazy" decoding="async" />
                    <img className="is-day" src={s.day} alt={s.alt} width={1368} height={s.h} loading="lazy" decoding="async" />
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

          <div className="jw-dock" role="group" aria-label="Move the load through Kyngpyn" onKeyDown={onKeys}>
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
                <span>{NEXT[stop]}</span>{stop > 0 && stop < STOPS - 1 && <Fa icon={faArrowRight} />}
              </button>
            </div>
          </div>
          <p className="hm-sr" aria-live="polite">{said}</p>
        </div>
      </div>
    </section>
  );
}
