import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import {
  faArrowLeft, faArrowPointer, faArrowRight, faClipboardList, faFileInvoiceDollar, faFileSignature, faMoneyBillWave,
  faRoute, faTruckFast, type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { TRAILER as SMALL_ARROW, TRUCK as BIG_ARROW } from '../../components/Logo';
import { ASIDES, JOURNEY } from '../../data/site';
import { inkIsUp, inkPrelude } from '../../lib/inkTransition';
import { prefersReducedMotion, progressOf } from '../../lib/scrollFx';
import {
  ASIDE_AT, CLOUDS, CRUISE, FERRIES, FORKLIFTS, FREIGHT, HITCH, LEG_SECONDS, LOADERS, PLACES, RAIL_Y, RIG_MID,
  ROUTE_LENGTH, STOPS, STOP_AT, TAKES_OVER, TRAFFIC, TRUCK_AT, WALKERS, aboardAt, buildWorld, cloudAt, easeInOut,
  freightAt, iso, journeyAt, legAt, momentOf, onRoute, shareOf, shuttleAt, stopAt, tagOf, trafficAt, trainAt, type Heading, type Pt,
} from './miniature';
import { makeRoadLights } from './roadLights';
import type { Movers } from './world3d/movers';
import type { World3D } from './world3d/scene';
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
import truckChat from '../../assets/screens/truckchat.webp';
import truckChatDay from '../../assets/screens/truckchat-light.webp';

// How it works, on the landing page: one load's round trip, told as a
// living miniature world. It opens on your office and yard with a line on
// what follows. Each step of the load is a stop, and the page's scroll is
// the journey's own time: scrolling carries your truck along the road, the
// camera with it, the same distance for the same scroll wherever it is and
// never faster than a truck drives, and rests it at each stop (pressing the
// step's button, "Move to Dispatched", "Move to En route", the same words
// as the button in Kyngpyn, scrolls there for you). A long drive takes more
// of the page, and between Dispatched and Delivered, where it is longest,
// more of what Kyngpyn does comes up beside it on the way (PANELS). On the way the tractor backs under
// its trailer at home and couples, the way the two chevrons of the logo
// do (the small one is the truck, the large one the trailer: the logo is
// in the truck's label, its arrows as far apart as the two are); it is loaded at the cold store and unloaded at the dock, a forklift
// working as you scroll. The card says what happens and the Kyngpyn screen
// for that step comes in beside it, a pointer showing the control that
// does it. The camera keeps the truck in the open part of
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
interface Screen { src: string; day: string; h: number; caption: string; alt: string; spot: [number, number, number, number]; point: [number, number] }
const SCREENS: Screen[] = [
  { src: booked, day: bookedDay, h: 1032, caption: 'Loads, the Booked tab', spot: [0.506, 0.688, 0.211, 0.07], point: [0.6, 0.72], alt: 'Kyngpyn’s Loads page on the Booked tab: a load with its stops, customer, commodity, weight, equipment and rate, and the button that moves it to Dispatched.' },
  { src: dispatched, day: dispatchedDay, h: 1128, caption: 'The planner, every truck’s week', spot: [0.821, 0.879, 0.158, 0.077], point: [0.9, 0.915], alt: 'Kyngpyn’s planner: each truck and driver as a row across the week, with the loads booked on it and the empty days between, the Fresno to Reno load on truck T-114.' },
  { src: transit, day: transitDay, h: 786, caption: 'The load’s own page', spot: [0.029, 0.472, 0.434, 0.228], point: [0.432, 0.56], alt: 'The page of the Fresno to Reno load: miles, line haul, driver pay and margin, then the pickup at Northgate Cold Storage marked complete, the fuel stop and the delivery.' },
  { src: delivered, day: deliveredDay, h: 993, caption: 'Accounting, delivered and not yet invoiced', spot: [0.006, 0.232, 0.988, 0.114], point: [0.64, 0.29], alt: 'Kyngpyn’s Uninvoiced list: delivered loads with their customer, route, delivery day, whether the proof of delivery is attached, and the amount.' },
  { src: invoiced, day: invoicedDay, h: 736, caption: 'Accounting, open invoices', spot: [0.006, 0.341, 0.988, 0.112], point: [0.87, 0.4], alt: 'Kyngpyn’s open invoices: each with its customer, load, issue and due dates, amount and whether it is a draft or sent.' },
  { src: paid, day: paidDay, h: 909, caption: 'Payroll, pay runs and drivers', spot: [0.006, 0.254, 0.988, 0.122], point: [0.94, 0.315], alt: 'Kyngpyn’s payroll: pay runs with their period, pay date, gross and net marked paid, and each driver with how they are paid.' },
];

// Between Dispatched and Delivered, on the long drives, the page shows more of what Kyngpyn does (data/site.ts:
// ASIDES). Each is a Kyngpyn screen too: the load's page and the planner again, with another part of them
// pointed out, and the truck's chat.
const ASIDE_SCREENS: Record<(typeof ASIDES)[number]['key'], Screen> = {
  dock: { ...SCREENS[2], caption: 'The load’s page, each stop with its facility’s notes', spot: [0.035, 0.612, 0.436, 0.1], point: [0.33, 0.672] },
  chat: { src: truckChat, day: truckChatDay, h: 960, caption: 'Messages, the chat of truck T-114', spot: [0.045, 0.43, 0.47, 0.485], point: [0.487, 0.676], alt: 'The chat of truck T-114 in Kyngpyn’s messages: the dispatched load posted to it with its route, dates and miles, the driver’s reply, and a photo of the bill of lading he sent, with a button to save it to a load.' },
  earns: { ...SCREENS[2], caption: 'The load’s page, what it earns', spot: [0.002, 0.016, 0.996, 0.27], point: [0.9, 0.2] },
  next: { ...SCREENS[1], caption: 'The planner, a truck with nothing booked', spot: [0.868, 0.5, 0.128, 0.07], point: [0.95, 0.545] },
};

// What is on screen beside the world, in the order the journey reaches it: the load's six steps, each taking
// over where miniature.ts says (TAKES_OVER), and between them those asides (ASIDE_AT). `stop` is the step of
// the load it belongs to (1 Booked … 6 Paid), which stays lit below while it shows.
interface Panel { key: string; stop: number; from: number; where?: string; title: string; body: string; soon?: string; screen: Screen }
const PANELS: Panel[] = [
  ...JOURNEY.map((s, i): Panel => ({ key: s.key, stop: i + 1, from: TAKES_OVER[i + 1], title: s.title, body: s.body, screen: SCREENS[i] })),
  ...ASIDES.map((a): Panel => ({ key: a.key, stop: a.step + 1, from: ASIDE_AT[a.key], where: a.where, title: a.title, body: a.body, soon: a.soon, screen: ASIDE_SCREENS[a.key] })),
].sort((a, b) => a.from - b.from);
// The one showing at a moment of the journey (-1: the opening).
const panelAt = (u: number) => { let k = -1; while (k < PANELS.length - 1 && u >= PANELS[k + 1].from) k++; return k; };

// On a phone each screen is shown larger than its frame, so its words can
// be read, placed so the control the pointer presses is in view (the
// stylesheet works that out from the frame as it really is, which is
// shorter on a short phone).
const PHONE_ZOOM = 1.9;
function phoneCrop(s: Screen): CSSProperties {
  return { '--ar': `1368 / ${s.h}`, '--zoom': PHONE_ZOOM, '--hw': (s.h / 1368).toFixed(4), '--cx': s.point[0], '--cy': s.point[1] } as CSSProperties;
}

const ICONS: IconDefinition[] = [faClipboardList, faTruckFast, faRoute, faFileSignature, faFileInvoiceDollar, faMoneyBillWave];

// What the forward button says at each stop: Kyngpyn's own words for the
// next step. From the last step it starts the load again.
const NEXT = ['Book the load', 'Move to Dispatched', 'Move to En route', 'Move to Delivered', 'Create invoice', 'Record payment', 'Run it again'];
const backLabel = (stop: number) => (stop <= 1 ? 'Back to the start' : `Back to ${JOURNEY[stop - 2].status}`);

// Which way a thing faces when it backs up.
const BACKWARDS = { x: '-x', '-x': 'x', y: '-y', '-y': 'y' } as const;
// A phone, or a device with little to spare: the 3D world is drawn with fewer pixels, smaller shadows and no glow.
const leanDevice = () => window.innerWidth < 760 || (navigator.hardwareConcurrency ?? 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
const turnPt = (x: number, y: number, h: Heading): Pt => (h === 'x' ? { x, y } : h === '-x' ? { x: -x, y: -y } : h === 'y' ? { x: -y, y: x } : { x: y, y: -x });


// How big the world is drawn: fixed for a screen, never animated.
// Wide enough to see the world around each place, the way a model is seen.
const scaleFor = (w: number) => (w < 760 ? 0.46 : Math.min(0.82, Math.max(0.6, (w / 1440) * 0.7)));

// The scene follows the moment the scroll asks for like a weight on a spring: no start, no stop, only easing
// (this is how tight the spring is), and never faster than the truck's top speed (miniature.ts: CRUISE; a
// little more when the page has got well ahead of it, as far as HURRY times that). Sent to a stop by a button,
// the page jumps there at once and the truck is driven after it in that leg's own time (LEG_SECONDS). Time is
// counted frame by frame with long frames cut short, so a stall, such as the page changing theme, pauses the
// journey instead of making it leap.
const FOLLOW = 5;
const HURRY = 1.3;
// Left further behind than this (in the journey's units: a hard fling, the End key, a drag of the scroll bar),
// or sent by a button to a step that is not the next one, the truck is not raced there: the scene dips to the
// page's colour, is there, and comes back (seconds, each way).
const FAR = 700;
const CUT = 0.22;
// (It stays dark only while the page is raced through faster than this, in units a second.)
const RACE = CRUISE * 6;
// The most the truck's speed changes in a second (units a second, a second): it pulls away, it does not leap.
const PULL = 900;
// Before the page changes between day and night, everything in the scene comes to rest, over this long (ms):
// the ink sets off from a still picture of the page, and what was moving would be caught mid-step in it.
// Afterwards it picks up again, over this long.
const TO_REST = 160;
const FROM_REST = 800;
// The truck's label counts pallets on and off one at a time, at least this many a second.
const COUNT = 9;

// The camera looks at the middle of the stretch of road the truck is on (this far either side of it, in the
// world's units), so it rounds the road's corners instead of snapping round them, and never falls behind.
const STRETCH = 36;
function roadAt(distance: number): Pt {
  // (Many points along it, so that rounding a corner the camera's course bends and does not step.)
  let x = 0, y = 0;
  for (let i = -12; i <= 12; i++) {
    const p = onRoute(Math.min(ROUTE_LENGTH, Math.max(0, distance + (i * STRETCH) / 12))).at;
    x += p.x / 25;
    y += p.y / 25;
  }
  return { x, y };
}
// The truck sits a little below the middle of the open space: its label is above it.
const LOW = 14;
// The top of the scene that the page's bar covers (px).
const BAR = 72;

// How dark the world is behind the page's opening, when it is laid over the scene (0: as it is; 1: gone).
const BEHIND = 0.91;

// `lead`: the page's opening (its hero), laid over the start of the scene instead of standing above it: the
// world is then already there behind it, faint, and comes forward as the opening scrolls away. Without it the
// scene begins below whatever is above, rising out of the page as it arrives.
// `shown`: under an opening, the world is kept out of sight (the page plain) until this is true, and comes in
// then, the light on its roads with it: the page builds and paints the world unseen, and the opening's logo is
// the first thing on it.
export function JourneyWorld({ children, lead, shown = true }: { children: ReactNode; lead?: ReactNode; shown?: boolean }) {
  const world = useMemo(() => buildWorld(), []);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  // The world, drawn in 3D (world3d/).
  const gl = useRef<HTMLCanvasElement>(null);
  const places = useRef<HTMLDivElement>(null);
  const ui = useRef<HTMLDivElement>(null);
  const leadBox = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const veilTop = useRef<HTMLDivElement>(null);
  const veilBottom = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const screens = useRef<HTMLDivElement>(null);
  const cutEl = useRef<HTMLDivElement>(null);
  // Light on the roads, over the dimmed world behind the page's opening (roadLights.ts).
  const lightsEl = useRef<HTMLCanvasElement>(null);
  // With ?fps in the address, a small readout of how smoothly this screen is drawing the scene (for testing on a real machine).
  const meter = useRef<HTMLDivElement>(null);
  const metered = useMemo(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fps'), []);

  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [scale, setScale] = useState(() => (typeof window === 'undefined' ? 1 : scaleFor(window.innerWidth)));
  // What is showing beside the world (an index into PANELS; -1: the opening), and the step of the load it belongs to.
  const [panel, setPanel] = useState(-1);
  const stop = panel < 0 ? 0 : PANELS[panel].stop;
  const lively = !reduced; // the world's own motion
  const [said, setSaid] = useState('');
  // The 3D world is built (or cannot be, on this device): the page may show it.
  const [ready, setReady] = useState(false);

  // The animation's own state, kept out of React.
  const engine = useRef({
    want: 0,                 // the moment of the journey the page's scroll asks for, in its units (miniature.ts: journeyAt)
    u: 0,                    // the moment the scene is at, following it
    v: 0,                    // and how fast it is getting there (units a second)
    rush: 0,                 // how fast the page has lately been scrolled, and which way (units a second)
    wantWas: 0,
    panel: -1,
    paced: false,            // sent to a stop by a button: driven there in the leg's own time
    goal: 0,                 // (where it was sent)
    cut: null as { k: number; phase: 'in' | 'hold' | 'out' } | null,
    aboard: 0,               // the pallets the label is showing
    pace: 1,                 // how fast the scene's time runs (1: as usual; 0: at rest, for a change of theme)
    resting: false,          // it is coming to rest, or at rest, for one
    lit: 0,                  // how lit the roads are behind the opening (1 at the top of the page, 0 once it has scrolled away)
    wild: -1,                // how far nature has come in behind the opening (0 to 1)
    fx: -1, fy: -1,          // where on the screen the truck is held (eased, as the words beside it change)
    fxWas: -1, fyWas: -1,
    was: TRUCK_AT[0],        // where the tractor was last frame
    tag: '',
    clock: 0,
    last: 0,
    lively: !reduced,
    scale,
    visible: true,
    arrived: -1,
    leaving: -1,
    smoke: Array.from({ length: 10 }, () => ({ x: 0, y: 0, z: 0, age: 9, out: true })),
    nextPuff: 0,
  });
  useEffect(() => { engine.current.scale = scale; }, [scale]);
  // The light on the roads is switched on when the world is shown (the animation loop says how).
  const lightsOn = useRef<(() => void) | null>(null);
  const shownNow = useRef(false);
  useEffect(() => { shownNow.current = shown && ready; if (shown && ready) lightsOn.current?.(); }, [shown, ready]);
  // Every screen, in both themes, is fetched once the page is quiet, so stepping on (or switching day and
  // night) never waits for a picture.
  useEffect(() => {
    const fetchAll = () => PANELS.forEach(({ screen: sc }) => { new Image().src = sc.src; new Image().src = sc.day; });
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

  // Go to a stop from a control: the page's scroll is put in the middle of that stop's stretch, and the scene
  // follows it there as it follows any scroll. A stop far away is cut to, not driven to.
  const goTo = useCallback((to: number) => {
    const next = Math.max(0, Math.min(STOPS - 1, to));
    const e = engine.current;
    // (Only the next step, either way, is driven to.)
    if (e.lively && Math.abs(next - stopAt(e.u)) > 1) e.cut = { k: 0, phase: 'in' };
    e.paced = true;
    e.goal = STOP_AT[next];
    e.want = STOP_AT[next];
    setSaid(next === 0 ? 'Back at the start.' : `The load is ${JOURNEY[next - 1].status}. ${JOURNEY[next - 1].title}`);
    const el = section.current;
    if (!el) return;
    // (The scene's own scroll starts after the opening laid over it, if there is one.)
    const before = leadBox.current?.offsetHeight ?? 0;
    const top = el.getBoundingClientRect().top + window.scrollY + before;
    const travel = el.offsetHeight - before - window.innerHeight;
    window.scrollTo({ top: top + shareOf(next) * travel, behavior: 'instant' });
  }, []);

  // Scrolling: the moment of the journey the page is at.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const onScroll = () => {
      const rect = el.getBoundingClientRect();
      const before = leadBox.current?.offsetHeight ?? 0;
      const e = engine.current;
      e.want = momentOf(progressOf(rect.top + before, rect.height - before, window.innerHeight, 'through'));
      // Scrolled away from where a button sent it: the scroll leads again.
      if (e.paced && Math.abs(e.want - e.goal) > 6) e.paced = false;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The animation loop, running while the scene is on screen.
  useEffect(() => {
    const st = stage.current, bd = board.current;
    if (!st || !bd) return;
    const e = engine.current;

    // The world in 3D (world3d/), fetched and built once the page has opened: it is a large part of what the page
    // downloads, and none of the world is shown before the opening's logo is whole. Then drawn here, each frame.
    // (Where the browser cannot draw in 3D, the page goes on without the world: the steps and screens are all there.)
    let w3: World3D | null = null, mv: Movers | null = null, gone = false;
    const ox = -world.minX, oy = -world.minY;
    // Where the drawing sits on the screen this frame.
    const view = { tx: 0, ty: 0, w: 0, h: 0, z: 1 };
    const isDark = () => document.documentElement.dataset.theme === 'dark';
    const draw = () => { if (w3 && view.w) w3.render({ ...view, ox, oy, dpr: window.devicePixelRatio || 1 }); };
    const glCanvas = gl.current;
    const build = () => {
      if (!glCanvas) { setReady(true); return; }
      import('./world3d').then(({ createWorld3D, makeMovers }) => {
        if (gone) return;
        w3 = createWorld3D(glCanvas, world, { dark: isDark(), lean: leanDevice() });
        if (w3) { mv = makeMovers(w3, world); w3.nature(e.wild < 0 ? 1 : e.wild); showing = ''; }
        setReady(true);
        if (frame) draw(); else start();
      }, () => { if (!gone) setReady(true); });
    };
    build();
    // If the graphics card lets the drawing go (short of memory, or its driver restarting), the world is built
    // again when it is given back.
    const onLost = (ev: Event) => { ev.preventDefault(); w3 = null; mv = null; };
    glCanvas?.addEventListener('webglcontextlost', onLost);
    glCanvas?.addEventListener('webglcontextrestored', build);
    // Day and night: the world is drawn in the new colours at once, in the same moment the page changes (so the
    // ink's picture of the page as it was, and the page under it, are each in their own theme throughout).
    const themeWatch = new MutationObserver(() => { if (w3) { w3.theme(isDark()); draw(); } });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // Which way your truck's showing: coupled, one drawing; apart, two.
    let showing = '';
    // How far apart the tractor and its trailer start, to say how nearly coupled they are.
    const apart = journeyAt(0).tractor - journeyAt(0).trailer - HITCH;
    const mark = tag.current?.querySelector<SVGPathElement>('.jw-rig-cab') ?? null;
    let gapWas = -1;
    // (The label's words are changed in place: putting a new text node in makes the browser look again at rules
    // that ask what the whole page contains.)
    const label = tag.current?.querySelector('b')?.firstChild ?? null;
    const lights = lightsEl.current ? makeRoadLights(lightsEl.current) : null;
    // When a change between day and night is over, everything picks up again.
    let wasChanging = false;
    const aside = new MutationObserver(() => {
      const cl = document.documentElement.classList, changing = cl.contains('ink-prep') || cl.contains('ink-run');
      if (changing === wasChanging) return;
      wasChanging = changing;
      if (!changing) wake();
    });
    aside.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    lightsOn.current = lights ? () => lights.switchOn(!e.lively) : null;
    if (shownNow.current) lightsOn.current?.();
    // Asked for a change of theme, the scene comes to rest first, the light on the roads with it, and says
    // how long that takes; the ink waits that long. (If no change then comes, it picks up again by itself.)
    let restGuard = 0;
    const wake = () => {
      window.clearTimeout(restGuard);
      if (!e.resting) return;
      e.resting = false;
      lights?.pace(1, FROM_REST);
    };
    inkPrelude(() => {
      if (!e.visible || !e.lively) return 0;
      e.resting = true;
      lights?.pace(0, TO_REST);
      window.clearTimeout(restGuard);
      restGuard = window.setTimeout(() => { if (!wasChanging) wake(); }, TO_REST + 1200);
      return TO_REST;
    });

    // The readout (?fps): frames a second against what the screen can show (its refresh rate, taken from the
    // quickest frames lately), the slowest frame lately, and how many of the screen's refreshes were missed
    // while the truck drove.
    const meterEl = meter.current;
    const run = { since: 0, frames: 0, slowest: 0, slowAt: 0, driving: 0, missed: 0, card: '', took: [] as number[], beat: 1000 / 60, work: 0, switched: '' };
    if (meterEl) {
      const gl = document.createElement('canvas').getContext('webgl');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      run.card = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'graphics card: not reported';
    }
    // (And how long the last switch between day and night took to set off: from the press to the ink's first frame.)
    let pressedAt = 0;
    const onPress = (ev: Event) => { if (ev.target instanceof Element && ev.target.closest('[data-ink]')) pressedAt = performance.now(); };
    const inkWatch = meterEl ? new MutationObserver(() => {
      if (!pressedAt || !document.documentElement.classList.contains('ink-run')) return;
      const from = pressedAt;
      pressedAt = 0;
      window.requestAnimationFrame(() => { run.switched = ` · last day/night switch: ${Math.round(performance.now() - from)} ms from the press to the ink moving`; });
    }) : null;
    if (meterEl) window.addEventListener('click', onPress, true);
    inkWatch?.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    // The light on the roads is told where the scene is and how lit it is; it runs by itself (roadLights.ts).
    // (Its colours are the theme's, but through a change of theme they stay the old theme's until the ink's
    // picture of the old page is up: the light is drawn on a thread of its own and shown at once, while the
    // page is still being coloured again, and would be seen in the new colours on the old page for a moment.)
    let lightsDark = document.documentElement.dataset.theme === 'dark';
    const tellLights = (changing = false) => {
      if (!lights || !view.w) return;
      if (!changing || inkIsUp()) lightsDark = document.documentElement.dataset.theme === 'dark';
      lights.set({
        view: { tx: view.tx, ty: view.ty, z: view.z, w: view.w, h: view.h, ox, oy, dpr: Math.min(2, window.devicePixelRatio || 1) },
        strength: e.lit, dark: lightsDark, cx: e.fx, cy: e.fy,
      });
    };
    let frame = 0;
    const tick = (now: number) => {
      frame = 0;
      // While the page changes between day and night (lib/inkTransition.ts) the scene stands still: the browser
      // has the whole page to colour again and the ink to run, and is left to it. Time stands still with it,
      // so nothing leaps when it goes on.
      const changing = document.documentElement.classList;
      if (changing.contains('ink-prep') || changing.contains('ink-run')) {
        // (The light on the roads keeps its own time, and has been brought to rest: it is only told its colours.)
        e.last = now;
        e.pace = 0;
        tellLights(true);
        if (e.visible) frame = window.requestAnimationFrame(tick);
        return;
      }
      const began = meterEl ? performance.now() : 0;
      if (meterEl && e.last) {
        const took = now - e.last;
        run.frames++;
        run.took.push(took);
        if (run.took.length > 240) run.took.shift();
        if (took > run.slowest || now - run.slowAt > 5000) { run.slowest = took; run.slowAt = now; }
        // (A frame that took more than a refresh and a half missed at least one.)
        if (Math.abs(e.v) > 1) { run.driving++; if (took > run.beat * 1.5) run.missed++; }
        if (now - run.since > 500) {
          // The screen's own beat: the quickest tenth of the frames lately come at it.
          if (run.took.length >= 60) run.beat = [...run.took].sort((a, b) => a - b)[Math.floor(run.took.length / 10)];
          const share = run.driving ? ` (${((run.missed * 100) / run.driving).toFixed(1)}%)` : '';
          meterEl.textContent = `${Math.round((run.frames * 1000) / (now - run.since))} fps on a screen of about ${Math.round(1000 / run.beat)} Hz · slowest frame in the last 5 s: ${Math.round(run.slowest)} ms · refreshes missed while driving: ${run.missed} of ${run.driving}${share}\nthe scene's own work: ${(run.work / Math.max(1, run.frames)).toFixed(2)} ms a frame${run.switched} · ${run.card}`;
          run.since = now;
          run.frames = 0;
          run.work = 0;
        }
      }
      // The scene's time: the frame's, cut short if it was a long one, and slowed as the scene comes to rest
      // for a change of theme or picks up after one (so nothing stops dead, or starts with a jolt).
      const real = Math.min(0.05, e.last ? (now - e.last) / 1000 : 0);
      e.last = now;
      e.pace = e.resting ? Math.max(0, e.pace - (real * 1000) / TO_REST) : Math.min(1, e.pace + (real * 1000) / FROM_REST);
      const dt = real * e.pace * e.pace * (3 - 2 * e.pace);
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
            // (The light on the roads goes as the world comes forward, a little sooner.)
            e.lit = 1 - ease(0.04, 0.72);
            // Behind the opening the world is there without its nature: the town, its trucks and its traffic,
            // dimmed, and no trees, orchards or hills. Those are a drawing of their own (the whole standing
            // world, in fact, over the town alone), which fades in as the opening scrolls away; and nature's
            // part of what is drawn over the things that move fades in with it.
            const risen = Math.round(ease(0.1, 0.8) * 40) / 40;
            if (risen !== e.wild) { e.wild = risen; w3?.nature(risen); }
          } else {
            const risen = ease(0.2, 0.92);
            const lift = e.lively ? `translate3d(0, ${((1 - risen) * 34).toFixed(1)}px, 0)` : '';
            if (gl.current) {
              gl.current.style.opacity = risen.toFixed(3);
              gl.current.style.transform = lift;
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

      // The moment of the journey: the scene follows the one the scroll asks for.
      let dip = 0;
      // (How fast the page is being scrolled, evened out over a quarter of a second since scroll comes in
      // bursts; a single leap of the page counts for little.)
      const flow = dt > 0 ? Math.min(RACE * 6, Math.max(-RACE * 6, (e.want - e.wantWas) / dt)) : 0;
      e.rush += (flow - e.rush) * Math.min(1, dt / 0.25);
      e.wantWas = e.want;
      if (!e.lively) {
        e.u = STOP_AT[stopAt(e.want)];
        e.v = 0;
      } else {
        const c = e.cut;
        if (c?.phase === 'hold') {
          // Dark: it is wherever the page is, and sets off again at the page's own pace.
          e.u = e.want;
          e.v = Math.min(CRUISE, Math.max(-CRUISE, e.rush));
        } else {
          const gap = e.want - e.u;
          if (!c && !e.paced && Math.abs(gap) > FAR) e.cut = { k: 0, phase: 'in' };
          e.v += Math.min(PULL, Math.max(-PULL, FOLLOW * FOLLOW * gap - 2 * FOLLOW * e.v)) * dt;
          const leg = legAt(gap >= 0 ? e.u + 1e-6 : e.u - 1e-6);
          const top = e.paced
            ? (STOP_AT[leg + 1] - STOP_AT[leg]) / LEG_SECONDS[leg]
            : CRUISE * (1 + (HURRY - 1) * Math.min(1, Math.max(0, (Math.abs(gap) - 150) / 300)));
          e.v = Math.min(top, Math.max(-top, e.v));
          e.u += e.v * dt;
          if (Math.abs(gap) < 0.3 && Math.abs(e.v) < 1.5) { e.u = e.want; e.v = 0; e.paced = false; }
        }
        if (c) {
          if (c.phase === 'in') { c.k = Math.min(1, c.k + dt / CUT); if (c.k >= 1) c.phase = 'hold'; }
          else if (c.phase === 'hold') { if (Math.abs(e.rush) < RACE) c.phase = 'out'; }
          else { c.k = Math.max(0, c.k - dt / CUT); if (Math.abs(e.rush) > RACE) c.phase = 'in'; else if (c.k <= 0) e.cut = null; }
          dip = c.k;
        }
      }
      if (cutEl.current) cutEl.current.style.opacity = dip.toFixed(3);
      // What is shown is what the page is at: the words never wait for the truck.
      const panelNow = panelAt(e.want);
      if (panelNow !== e.panel) { e.panel = panelNow; setPanel(panelNow); }

      // Where everything is at that moment, and what the camera looks at: the road where the truck is.
      const m = journeyAt(e.u);
      const moving = Math.abs(m.tractor - e.was) > 0.004;
      e.was = m.tractor;
      // (The middle of the tractor and its trailer, so both are in the open, coupled or not. Coupled, it is
      // the rig's own middle, which it is drawn about and turns about.)
      const mid = onRoute((m.tractor + m.trailer) / 2);
      const aim = roadAt((m.tractor + m.trailer) / 2);
      const rest = !moving && !e.cut && e.v === 0 && e.fx === e.fxWas && e.fy === e.fyWas;
      e.fxWas = e.fx;
      e.fyWas = e.fy;

      // Where on the screen that point is held: the middle of the open space, beside the step's screen and
      // above the card (on a phone: between the screen and the card). The same on the opening, so the truck
      // is already clear of the screen when it comes in.
      const w = st.clientWidth, h = st.clientHeight, z = e.scale;
      let fx = w * 0.5, fy = h * 0.45, glide = 5;
      const cd = cards.current, sc = screens.current;
      if (cd && sc) {
        const s0 = st.getBoundingClientRect(), c = cd.getBoundingClientRect(), g = sc.getBoundingClientRect();
        if (g.left > c.left + 80) {
          fx = (g.left - s0.left - 24) / 2;
          fy = (BAR + (c.top - s0.top) - 12) / 2 + LOW;
        } else {
          // (On a phone the cards differ in height, and there is no room to spare: above the one showing.)
          const on = cd.querySelector('.jw-card.is-on')?.getBoundingClientRect() ?? c;
          // (And smartly, when a taller card comes in: it is over the truck until the camera has moved.)
          glide = 14;
          fx = w / 2;
          fy = (g.bottom - s0.top + (on.top - s0.top)) / 2 + LOW;
        }
      }
      // (That place moves when the words beside it change size, as a step takes over: the camera glides to it.)
      if (e.fx < 0 || !e.lively || w !== view.w || h !== view.h) { e.fx = fx; e.fy = fy; }
      else { e.fx += (fx - e.fx) * Math.min(1, dt * glide); e.fy += (fy - e.fy) * Math.min(1, dt * glide); }
      if (Math.abs(fx - e.fx) + Math.abs(fy - e.fy) < 0.3) { e.fx = fx; e.fy = fy; }
      const focus = iso(aim.x, aim.y, 0);
      let tx = e.fx - (focus.x + ox) * z, ty = e.fy - (focus.y + oy) * z;
      // At rest, on whole pixels, so nothing is resampled.
      if (rest) { tx = Math.round(tx); ty = Math.round(ty); }
      bd.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
      Object.assign(view, { tx, ty, w, h, z });

      // Light on the roads, while the page's opening is over the scene: switched on from the yard a moment
      // after the page opens, spreading out along the roads, and fading as the opening scrolls away.
      // (They run by themselves, on a thread of their own where the browser can: the scene only says where it is.)
      tellLights();

      // Your truck, a little bounce in it on the move: coupled, one drawing; apart, the tractor and its trailer.
      const bob = moving ? Math.abs(Math.sin(now / 60)) * 0.12 : 0;
      let cab = mid;
      if (m.coupled) { const ahead = turnPt(RIG_MID, 0, mid.heading); cab = { at: { x: mid.at.x + ahead.x, y: mid.at.y + ahead.y }, heading: mid.heading }; }
      else cab = onRoute(m.tractor);
      if (mv) {
        if (showing !== (m.coupled ? 'one' : 'two')) {
          showing = m.coupled ? 'one' : 'two';
          mv.rig.show(m.coupled);
          mv.tractor.show(!m.coupled);
          mv.trailer.show(!m.coupled);
        }
        if (m.coupled) mv.rig.place(mid.at.x, mid.at.y, mid.heading, bob);
        else {
          const behind = onRoute(m.trailer);
          mv.trailer.place(behind.at.x, behind.at.y, behind.heading);
          mv.tractor.place(cab.at.x, cab.at.y, cab.heading, bob);
        }
      }
      // The logo in the label: its small arrow is your truck and its large one the trailer, as far apart as those are.
      const gap = Math.round(Math.min(1, Math.max(0, (m.tractor - m.trailer - HITCH) / apart)) * 100) / 100;
      if (mark && gap !== gapWas) { gapWas = gap; mark.style.transform = `translateX(${(gap * 56).toFixed(1)}px)`; mark.style.opacity = (1 - gap * 0.45).toFixed(2); }
      if (tag.current) {
        // (Over the tractor while it is alone, a little higher, clear of the trailer waiting behind; over the
        // middle of the two once they are one.)
        const over = onRoute(m.tractor - RIG_MID * (1 - gap)).at;
        const s = iso(over.x, over.y, 16 + 4 * gap);
        tag.current.style.transform = `translate(${((s.x + ox) * z).toFixed(1)}px, ${((s.y + oy) * z).toFixed(1)}px)`;
      }
      // What the label says. Pallets are counted on and off one at a time, however the page is scrolled.
      const pallets = aboardAt(m);
      if (!e.lively || dip > 0.9 || !dt) e.aboard = pallets;
      else if (e.aboard !== pallets) {
        const step = Math.max(COUNT, Math.abs(pallets - e.aboard) * 3) * dt;
        e.aboard = Math.abs(pallets - e.aboard) <= step ? pallets : e.aboard + Math.sign(pallets - e.aboard) * step;
      }
      const says = tagOf(m, pallets > e.aboard ? Math.floor(e.aboard) : Math.ceil(e.aboard));
      if (label && says !== e.tag) { e.tag = says; label.nodeValue = says; }
      // Your freight: waiting at the pickup until the forklift takes it, standing at the drop once it is off.
      const standingNow = freightAt(m);
      if (mv) for (const at of ['pickup', 'drop'] as const) {
        mv.freight[at].forEach((k, i) => {
          k.place(FREIGHT[at][i].x, FREIGHT[at][i].y, 'x');
          k.show(i < standingNow[at]);
        });
      }
      // The forklift that loads and unloads it: there while the job lasts, and as far through its trips as the scroll is.
      if (m.lift && m.lift.k < 1) {
        const job = LOADERS[m.lift.at];
        const trip = (m.lift.k * job.trips) % 1, out = trip < 0.5;
        const k = easeInOut(Math.min(1, Math.max(0, ((out ? trip : trip - 0.5) * 2 - 0.1) / 0.8)));
        const a = out ? job.from : job.to, b = out ? job.to : job.from;
        const facing: Heading = Math.abs(job.to.x - job.from.x) > Math.abs(job.to.y - job.from.y)
          ? (job.to.x > job.from.x ? 'x' : '-x') : (job.to.y > job.from.y ? 'y' : '-y');
        const where = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        if (mv) {
          mv.loader.place(where.x, where.y, facing);
          mv.loader.part('load', (m.lift.at === 'pickup') === out);
          mv.loader.show(true);
        }
      } else mv?.loader.show(false);

      // Exhaust while the truck drives.
      if (moving && now > e.nextPuff) {
        const slot = e.smoke.reduce((oldest, p, i) => (p.age > e.smoke[oldest].age ? i : oldest), 0);
        const off = turnPt(0.85, -2.25, cab.heading);
        e.smoke[slot] = { x: cab.at.x + off.x, y: cab.at.y + off.y, z: 9, age: 0, out: false };
        e.nextPuff = now + 90;
      }
      e.smoke.forEach((p, i) => {
        if (p.out) return;
        p.age += dt;
        p.z += dt * 6;
        const puff = mv?.puffs[i];
        if (!puff) return;
        const life = 1.1;
        if (p.age > life) { puff.show(false); p.out = true; return; }
        puff.place(p.x, p.y, 'x', p.z);
        puff.scale(0.9 + p.age * 2.4);
        puff.fade(0.55 * (1 - p.age / life));
        puff.show(true);
      });

      // The world's own life (only what is in sight is touched).
      const c = e.clock;
      if (mv) {
        const m3 = mv;
        TRAFFIC.forEach((v, i) => {
          const t = trafficAt(v, c);
          m3.cars[i].place(t.at.x, t.at.y, t.heading);
          m3.cars[i].fade(t.fade);
        });
        FORKLIFTS.forEach((sh, i) => {
          const f = shuttleAt(sh, c);
          // Facing the trailer on the way out, reversing back for the next.
          m3.lifts[i].place(f.at.x, f.at.y, f.out ? f.heading : BACKWARDS[f.heading]);
          m3.lifts[i].part('load', f.out);
        });
        WALKERS.forEach((sh, i) => {
          const f = shuttleAt(sh, c);
          m3.people[i].place(f.at.x, f.at.y, f.heading, e.lively ? Math.abs(Math.sin(c * 7 + i)) * 0.25 : 0);
        });
        FERRIES.forEach((sh, i) => {
          const f = shuttleAt(sh, c);
          m3.boats[i].place(f.at.x, f.at.y, f.heading, e.lively ? Math.sin(c * 1.7 + i) * 0.12 : 0);
        });
        const tr = trainAt(c);
        m3.train.place(tr.x, RAIL_Y, 'x');
        m3.train.fade(tr.fade);
        // (The rotors face the viewer's way, across the line of sight.)
        m3.rotors.forEach((r, i) => {
          const t = world.turbines[i];
          r.place(t.x, t.y, Math.PI / 4);
          r.spin(((c * 70 + i * 40) * Math.PI) / 180);
        });
        CLOUDS.forEach((_, i) => {
          const p = cloudAt(i, c);
          m3.clouds[i].place(p.x, p.y, 'x');
          m3.clouds[i].fade(0.82);
        });
        draw();
      }

      if (meterEl) run.work += performance.now() - began;
      if (e.visible) frame = window.requestAnimationFrame(tick);
    };

    // (Coming back on screen, the scene is where the page is: nothing is driven or cut to out of sight.)
    const start = () => { if (!frame) { e.last = 0; e.u = e.want; e.v = 0; e.cut = null; frame = window.requestAnimationFrame(tick); } };
    const stopLoop = () => { if (frame) window.cancelAnimationFrame(frame); frame = 0; };
    const seen = new IntersectionObserver(([entry]) => {
      e.visible = entry.isIntersecting;
      if (e.visible) start();
      else stopLoop();
    });
    seen.observe(st);
    start();
    return () => { seen.disconnect(); stopLoop(); lightsOn.current = null; inkPrelude(null); window.clearTimeout(restGuard); lights?.dispose(); aside.disconnect(); inkWatch?.disconnect(); window.removeEventListener('click', onPress, true); gone = true; themeWatch.disconnect(); glCanvas?.removeEventListener('webglcontextlost', onLost); glCanvas?.removeEventListener('webglcontextrestored', build); w3?.dispose(); };
  }, [world]);

  const onKeys = (ev: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: STOPS - 1 };
    if (!(ev.key in keys)) return;
    ev.preventDefault();
    goTo(stop === STOPS - 1 && ev.key === 'ArrowRight' ? 1 : keys[ev.key]);
  };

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
        <canvas
          className="jw-gl" ref={gl} role="img"
          aria-label="A miniature of the load’s round trip: your office and yard, the orchards and the cold store in Fresno where it is picked up, the switchbacks over the snowy Sierra, the warehouse district in Reno where it is delivered, downtown with the customer’s tower, and home again; with traffic, a goods train, forklifts, wind turbines and people at work."
        />
        <div className="jw-board" ref={board} style={{ width: Math.round(world.width * scale), height: Math.round(world.height * scale) }}>
          <div className="jw-places" ref={places} aria-hidden="true">
            <span className="jw-place jw-ours" ref={tag}>
              <span className="jw-pin">
                <svg className="jw-rig" viewBox="0 0 184 151" aria-hidden="true"><path d={BIG_ARROW} /><path className="jw-rig-cab" d={SMALL_ARROW} /></svg>
                <b>Your truck</b>
              </span>
            </span>
            {PLACES.map((pl) => (
              <span key={pl.name} className="jw-place" style={{ transform: at(pl.x, pl.y, pl.z) }}>
                <span className="jw-pin"><b>{pl.name}</b>{pl.where && <span>{pl.where}</span>}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="jw-tilt jw-tilt-top" aria-hidden="true" />
        <div className="jw-tilt jw-tilt-bottom" aria-hidden="true" />
        <div className="jw-cut" ref={cutEl} aria-hidden="true" />
        {metered && <div className="jw-meter" ref={meter} aria-hidden="true" />}
        <div className="jw-dim" ref={dim} aria-hidden="true" />
        {lead && <canvas className="jw-lights" ref={lightsEl} aria-hidden="true" />}
        {lead && <div className={`jw-cover${shown && ready ? ' is-gone' : ''}`} aria-hidden="true" />}
        <div className="jw-veil jw-veil-top" ref={veilTop} aria-hidden="true" />
        <div className="jw-veil jw-veil-bottom" ref={veilBottom} aria-hidden="true" />
        <div className="jw-ui" ref={ui}>
          <div className="jw-cards" ref={cards}>
            <div className={`jw-card jw-hero${stop === 0 ? ' is-on' : ''}`} aria-hidden={stop === 0 ? undefined : true} inert={stop !== 0}>
              {children}
            </div>
            {PANELS.map((pn, i) => (
              <article key={pn.key} className={`jw-card${pn.where ? ' is-aside' : ''}${pn.soon ? ' has-soon' : ''}${i === panel ? ' is-on' : ''}`} aria-hidden={i === panel ? undefined : true} inert={i !== panel}>
                {pn.where && <p className="jw-where">{pn.where}</p>}
                <h2>{pn.title}</h2>
                <p className="jw-body">{pn.body}</p>
                {pn.soon && <p className="jw-soon"><b>Coming soon</b> {pn.soon}</p>}
              </article>
            ))}
          </div>

          <div className="jw-screens" ref={screens}>
            {PANELS.map(({ key, screen: s }, i) => (
              <figure key={key} className={`jw-screen${i === panel ? ' is-on' : ''}`} aria-hidden={i === panel ? undefined : true}>
                <div className="jw-shot" data-slot={`screen-${key}`} style={phoneCrop(s)}>
                  <div className="jw-shot-in">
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
