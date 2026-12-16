import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  faArrowLeft, faArrowRight, faClipboardList, faFileInvoiceDollar, faFileSignature, faMoneyBillWave,
  faRoute, faTruckFast, type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { TRAILER as SMALL_ARROW, TRUCK as BIG_ARROW } from '../../components/Logo';
import { ASIDES, JOURNEY } from '../../data/site';
import { inkIsUp, inkPrelude } from '../../lib/inkTransition';
import { prefersReducedMotion, progressOf } from '../../lib/scrollFx';
import {
  ASIDE_AT, CLOUDS, COUPLE_AT, CRUISE, FERRIES, FORKLIFTS, FREIGHT, HITCH, JOB_LEAVES, JOB_STANDS, LEG_SECONDS, LOAD_JOBS, OUR_LANE, PALLETS, PLACES,
  RAIL_Y, ROUTE_LENGTH, STOPS, STOP_AT, TAKES_OVER, WALKERS, alongInto, cloudAt,
  aboardAt, cameraAt, farShare, forkLoadAt, iso, journeyAt, leastScale, legAt, loaderInto, momentOf, rigPaceAt, shareOf, shuttleInto, standsAt, stopAt, tagOf, tripsAt, trainAt, worldFrame, worldSteps,
  type JobAt, type LoaderPose, type Moment, type Place, type Pt, type Shuttling, type World,
} from './miniature';
import { makeRoadLights, type RoadLights } from './roadLights';
import { measured, moment, phase } from '../../lib/marks';
import { slices } from '../../lib/slices';
import { LiveScreens } from './live/LiveScreens';
import type { Movers } from './world3d/movers';
import { createDocks } from './world3d/docks';
import { Exhaust, poseRig, rigPose } from './world3d/rig';
import { canvasPixels, type View3D, type World3D } from './world3d/scene';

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
// The camera zooms once: the page opens on the world seen from far off, a
// dim backdrop behind the opening with the light on its roads, and as the
// opening scrolls away the camera comes down to the truck (ZOOM, below),
// tied to the scroll and eased; along the journey it only travels. The
// drawing is made at the size it is shown (the 3D picture is drawn anew at
// each scale, never stretched), so every edge stays sharp, and at rest the
// camera sits on whole pixels. The same design is shown on every monitor,
// larger or smaller with it (scalesFor). Everything is drawn
// once (miniature.ts). One animation loop moves it by writing transforms;
// what moves is slotted into the band of depth it is in, so it passes in
// front of and behind the buildings properly. Nothing is re-rendered except
// when the step changes. The controls work from the keyboard (arrow keys,
// Home and End), changes are read out to screen readers, and with "reduce
// motion" on the camera cuts between stops and the world keeps still.

// What is on screen beside the world, in the order the journey reaches it: the load's six steps, each taking
// over where miniature.ts says (TAKES_OVER), and between them those asides (ASIDE_AT). `stop` is the step of
// the load it belongs to (1 Booked … 6 Paid), which stays lit below while it shows.
interface Panel { key: string; stop: number; from: number; where?: string; title: string; body: string; soon?: string }
const PANELS: Panel[] = [
  ...JOURNEY.map((s, i): Panel => ({ key: s.key, stop: i + 1, from: TAKES_OVER[i + 1], title: s.title, body: s.body })),
  ...ASIDES.map((a): Panel => ({ key: a.key, stop: a.step + 1, from: ASIDE_AT[a.key], where: a.where, title: a.title, body: a.body, soon: a.soon })),
].sort((a, b) => a.from - b.from);
// The one showing at a moment of the journey (-1: the opening).
const panelAt = (u: number) => { let k = -1; while (k < PANELS.length - 1 && u >= PANELS[k + 1].from) k++; return k; };

const ICONS: IconDefinition[] = [faClipboardList, faTruckFast, faRoute, faFileSignature, faFileInvoiceDollar, faMoneyBillWave];

// What the forward button says at each stop: Kyngpyn's own words for the
// next step. From the last step it starts the load again.
const NEXT = ['Book the load', 'Move to Dispatched', 'Move to En route', 'Move to Delivered', 'Create invoice', 'Record payment', 'Run it again'];
const backLabel = (stop: number) => (stop <= 1 ? 'Back to the start' : `Back to ${JOURNEY[stop - 2].status}`);

// A phone or a tablet (a small window, or a screen worked by touch alone): the 3D world is drawn with fewer pixels,
// smaller shadows and no glow, and stays so. A computer is never held to that, however few its processor's cores:
// what it can draw is measured as it draws (world3d/quality.ts).
const leanDevice = () => window.innerWidth < 760 || (typeof window.matchMedia === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
// (How long the goods train is, from its front: miniature.ts TRAIN.)
const TRAIN_LONG = 110;

// One design for every monitor. The page is drawn for a window 1440 by 810 (16:9) and everything in it, the
// world's scale and the page's own panels and words (styles/landing.css: --hm-u, the same rule), is that design
// made larger or smaller with the window: a 1280 by 720 laptop, 1920 by 1080 and 2560 by 1440 all show the same
// picture, never a closer crop of it. A window of another shape is fitted like a picture in a frame: one less
// wide than 16:9 (16:10, 4:3) goes by its width and sees more above and below; a wider one (21:9, 32:9) goes by
// its height, the panels kept to the middle 16:9 and more of the world at the sides; one taller than 4:3 (a
// monitor on its side) goes by its height again, so it never sees further up and down than 4:3 does. A phone
// (under 760 px wide) has its own layout and its own two scales.
// How big the world is drawn, in screen pixels to one of the drawing's: `far` as the page opens, `near` along the
// journey. And the page's own unit, CSS px to one of the design's (1 below the two-column layout).
const DESIGN_W = 1440, DESIGN_H = 810, TALL_H = 1080;
// (The page's own unit is 1px on the owner's 2560 x 1276 window, as landing.css has it: --hm-u.)
const UI_AT_DESIGN = 810 / 1276;
// (On the owner's 2560 x 1276 window these come to 1.2 along the journey and 0.82 as the page opens: the two
// views they chose.)
// (A phone's are smaller still: on its narrow screen the desktop's would show the truck a quarter of the screen
// wide, with no room between the step's screen and its card for the truck and its label.)
const SCALE_NEAR = 0.762, SCALE_FAR = 0.52, PHONE_NEAR = 0.5, PHONE_FAR = 0.34;
function scalesFor(w: number, h: number): { near: number; far: number; ui: number } {
  if (w < 760) return { near: PHONE_NEAR, far: PHONE_FAR, ui: 1 };
  // (A window taller than it is wide, a tablet upright or a phone showing the desktop site, goes by its width: by
  // its height it saw the world twice as close as anywhere else, a few roads across the opening's words. How far
  // out it can go is held by what of the world is kept: see leastScale.)
  const fit = Math.min(w / DESIGN_W, h / DESIGN_H), k = h > w ? fit : Math.max(fit, h / TALL_H);
  // (The page's unit is never under 0.72, for words that read on a small laptop: there the world is drawn as much
  // larger as the page's words are, so the two keep the same proportions on every desktop window, the opening's
  // view and the journey's alike.)
  const asked = fit * UI_AT_DESIGN, ui = w > 960 ? Math.min(3, Math.max(0.72, asked)) : 1, lift = w > 960 ? ui / asked : 1;
  return { near: Math.max(PHONE_NEAR, SCALE_NEAR * k * lift), far: Math.max(PHONE_FAR, SCALE_FAR * k * lift), ui };
}
// The zoom, as the opening scrolls away: where in that scroll (0 at the top of the page, 1 with the opening gone)
// it begins and ends, eased both ways (it starts a little into the opening's own stretch, and has landed as the
// world comes clear). And how tightly the camera follows it (a spring, as the scene follows the scroll: scroll
// comes in steps, the zoom does not). With "reduce motion" on it cuts, early, while the world is still dim.
const ZOOM = [0.25, 0.98] as const, ZOOM_FOLLOW = 9, ZOOM_CUT = 0.3;

// The scene follows the moment the scroll asks for like a weight on a spring: no start, no stop, only easing
// (this is how tight the spring is), and never faster than the truck's top speed (miniature.ts: CRUISE; a
// little more when the page has got well ahead of it, as far as HURRY times that). Sent to a stop by a button,
// the page jumps there at once and the truck is driven after it in that leg's own time (LEG_SECONDS). Time is
// counted frame by frame with long frames cut short, so a stall, such as the page changing theme, pauses the
// journey instead of making it leap.
const FOLLOW = 5;
const HURRY = 1.4;
// Left further behind than this (in the journey's units: a hard fling, a drag of the scroll bar), or scrolled
// faster than RACE, the scene does not race the truck after the page: it keeps up with the page itself, the truck
// where the page is at each moment (its jobs at the docks done as it passes), so the reader always sees where
// they are. A leap in one go (the End key, a link, a button to a step that is not the next one) dips to the
// page's colour for a moment, is there, and comes straight back (CUT seconds, each way).
const FAR = 700;
const CUT = 0.22;
// (Faster than this, in units a second, the page is raced through.)
const RACE = CRUISE * 6;
// The most the truck's speed changes in a second (units a second, a second): it pulls away, it does not leap.
const PULL = 900;
// Before the page changes between day and night, the scene comes to rest over this long (ms) (not the light on
// the roads, which never stops): the ink sets off from a still picture of the page, and what was moving would be caught mid-step in it.
// Afterwards it picks up again, over this long.
const TO_REST = 160;
const FROM_REST = 800;
// The camera counts as travelling, for the drawing to change its quality unseen (World3D.ratio), gliding faster
// than this (CSS px a second) with the scene at more than this (units a second), not slowing, for this long (s).
const MOVING_PX = 360, MOVING_V = 60, MOVING_FOR = 0.15;
// The truck's label counts pallets on and off one at a time, at least this many a second.
const COUNT = 9;

// At the dock: the least time the scene takes over the loading or the unloading however fast the page is scrolled
// (s), and the most quickly the forklift works to be done in time (times its own pace; more when the scene is
// behind the page).
const STAND_MIN = 1.4, RUSH = 8;
// (And the least time it takes to back under its trailer and couple up, s.)
const COUPLE_MIN = 1.3;
// (Should it somehow still be at work after this long, s, your rig goes and the freight is put where it belongs.
// And how long the label shows the last pallet counted before it goes, s.)
const HOLD_MAX = 3.5, BEAT = 0.3;
const JOB_AT = ['pickup', 'drop'] as const;

// The camera looks at the middle of the stretch of road the truck is on (this far either side of it, in the
// world's units), so it rounds the road's corners instead of snapping round them, and never falls behind.
const STRETCH = 36;
const roadPlace: Place = { x: 0, y: 0, yaw: 0 };
function roadAt(distance: number, out: Pt): Pt {
  // (Many points along it, so that rounding a corner the camera's course bends and does not step.)
  let x = 0, y = 0;
  for (let i = -12; i <= 12; i++) {
    const p = alongInto(OUR_LANE, Math.min(ROUTE_LENGTH, Math.max(0, distance + (i * STRETCH) / 12)), roadPlace);
    x += p.x / 25;
    y += p.y / 25;
  }
  out.x = x;
  out.y = y;
  return out;
}
// Your rig's tractor and trailer as boxes (along it from its place, half its width, its height: models/vehicles.ts),
// for the places' pins to keep clear of.
const CAB_SPAN = [-3.4, 9.4, 3.1, 8.6] as const, BOX_SPAN = [-9.7, 8.2, 2.9, 8.7] as const;
// The truck sits a little below the middle of the open space: its label is above it.
const LOW = 14;
// The top of the scene that the page's bar covers (px).
const BAR = 72;

// How dark the world is behind the page's opening, when it is laid over the scene (0: as it is; 1: gone).
const BEHIND = 0.91;
// ms after the opening's logo is whole (and the light on the roads comes on) before the still of the world fades in.
const STILL_AFTER = 700;
// (And only once the opening is this far scrolled away: see poster.)
const STILL_FROM = 0.12;
// The scene's own time (s) the stills in public/world were taken at; the world takes up its time from there as it
// replaces them, so that what moves goes on from where the still has it (made with ?still, which holds it there).
// Chosen with the depot's first yard tractor drawing up to the crane at a good pace (world3d/life.ts: at 1000 + this,
// 45.5 s into its 52 s round), so that the world is plainly moving from the moment it appears.
const STILL_CLOCK = 33.5;
// The windows the stills are taken in (CSS px), where the truck is held in each, and the camera's scale in them as
// the page opens (far) and along the journey (near). A still is shown at the scale the world is drawn at in this
// window, the truck where it is held here: so the world replaces it in place, on any window.
const STILLS = {
  desk: { w: 1600, h: 1000, fx: 365.43, fy: 375.28, far: 0.5898, near: 0.833 },
  phone: { w: 430, h: 932, fx: 215, fy: 494.43, far: 0.34, near: 0.486 },
  tall: { w: 900, h: 1600, fx: 450, fy: 864.05, far: 0.5611, near: 0.7723 },
};

// `lead`: the page's opening (its hero), laid over the start of the scene instead of standing above it: the
// world is then already there behind it, faint, and comes forward as the opening scrolls away. Without it the
// scene begins below whatever is above, rising out of the page as it arrives.
// `shown`: under an opening, the world is kept out of sight (the page plain) until this is true, and comes in
// then, the light on its roads with it: the page builds and paints the world unseen, and the opening's logo is
// the first thing on it.
export function JourneyWorld({ children, lead, shown = true }: { children: ReactNode; lead?: ReactNode; shown?: boolean }) {
  // The rectangle of the world a screen can show (the world itself is laid out later, a little at a time: see
  // the animation loop).
  const plan = useMemo(() => worldFrame(), []);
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
  const cover = useRef<HTMLDivElement>(null);
  const coverDim = useRef<HTMLElement>(null);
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
  // (The scale the journey is seen at on this window as the page opens: where the place names are first put. The
  // animation loop keeps them, and everything else, at the camera's scale from then on.)
  const scale = useMemo(() => (typeof window === 'undefined' ? SCALE_NEAR : scalesFor(window.innerWidth, window.innerHeight).near), []);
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
    fvx: 0, fvy: 0,          // (and how fast that is moving)
    slidY: NaN,              // how far the 3D drawing was last lowered, rising out of the page (px)
    slidX: NaN, slidK: NaN,  // (and how it was last scaled: see the camera)
    camX: NaN, camY: NaN,    // where the camera was last frame, before it was put on whole pixels
    tagX: NaN, tagY: NaN,    // and the truck's label
    lift: 0,                 // how far below its place the world is, rising out of the page (px)
    gated: 0,                // how long the scene has waited at the dock for the forklift (s)
    held: false,             // (waiting there this frame)
    counted: 0,              // how long the label has shown the last of the freight counted, waiting there (s)
    lag: 0,                  // how far behind the page the scene is (0 to 1: see the follow)
    travel: 0,               // how long the camera has been travelling, at a good pace and not slowing (s)
    vWas: 0, paceWas: 0,     // (the scene's speed and the camera's, last frame)
    forced: null as JobAt | null, // (the dock your rig has just left without waiting any longer)
    dip: 0,
    beat: 1000 / 60,         // the screen's frame time, evened out (ms)
    was: journeyAt(0).tractor, // where the tractor was last frame
    tag: '',
    clock: 0,
    last: 0,
    lively: !reduced,
    z: scale,                // the camera's scale now (screen px to one of the drawing's)
    zl: NaN, zlv: 0,         // how far out it is from the journey's scale, as a logarithm (0: in), and how fast that is changing
    zPlaced: NaN,            // the scale the place names were last put at
    zRound: false,           // (and whether on whole pixels)
    skipped: 0,              // frames gone by since the 3D picture was last drawn
    visible: true,
    arrived: -1,
    leaving: -1,
  });
  // The light on the roads is switched on when the world is shown (the animation loop says how).
  const lightsOn = useRef<(() => void) | null>(null);
  const shownNow = useRef(false);
  // (Kept once the opening's logo is whole, `shown`: the world's longest steps on the graphics card wait for it.)
  const [opened] = useState(() => {
    let open = () => {};
    const then = new Promise<void>((go) => { open = go; });
    return { open, then };
  });
  useEffect(() => { if (shown) opened.open(); }, [shown, opened]);
  useEffect(() => { shownNow.current = shown && ready; if (ready) moment('world: ready'); if (shown && ready) moment('world: shown'); }, [shown, ready]);
  // The light on the roads comes first, as soon as the opening's logo is whole: it needs only the roads, and is
  // drawn over the page's plain paper (above .jw-cover) while the world is still being made. Then a still of the
  // world fades in under it, and the world itself fades in over that when it is ready (see poster).
  const lightsDue = useRef(false);
  useEffect(() => { if (!shown) return; lightsDue.current = true; moment('world: lights on'); lightsOn.current?.(); }, [shown]);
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
    // (Where the journey is on the page, read when the page's size changes, not on every scroll: a reading of the
    // layout there, after the frame's writes, made the browser lay the whole page out again each time.)
    const at = { top: 0, height: 0, before: 0, view: 0 };
    const place = () => {
      const rect = el.getBoundingClientRect();
      at.top = rect.top + window.scrollY; at.height = rect.height;
      at.before = leadBox.current?.offsetHeight ?? 0;
      at.view = window.innerHeight;
    };
    const onScroll = () => {
      const e = engine.current;
      e.want = momentOf(progressOf(at.top - window.scrollY + at.before, at.height - at.before, at.view, 'through'));
      // Scrolled away from where a button sent it: the scroll leads again.
      if (e.paced && Math.abs(e.want - e.goal) > 6) e.paced = false;
    };
    const sized = new ResizeObserver(() => { place(); onScroll(); });
    sized.observe(document.body);
    sized.observe(el);
    place();
    onScroll();
    const resized = () => { place(); onScroll(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resized);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', resized); sized.disconnect(); };
  }, []);

  // The animation loop, running while the scene is on screen.
  useEffect(() => {
    const st = stage.current, bd = board.current;
    if (!st || !bd) return;
    const e = engine.current;
    e.zPlaced = NaN;

    // The world in 3D (world3d/), fetched and built once the page has opened: it is a large part of what the page
    // downloads, and none of the world is shown before the opening's logo is whole. Then drawn here, each frame.
    // (Where the browser cannot draw in 3D, the page goes on without the world: the steps and screens are all there.)
    let w3: World3D | null = null, mv: Movers | null = null, gone = false, exhaust: Exhaust | null = null;
    const { then: intro } = opened;
    let world: World | null = null;
    // (A reader already past the opening, the world not yet shown, is waiting for it: it is finished in longer
    // moments, there being nothing on the screen to keep moving.)
    const waiting = () => !shownNow.current && window.scrollY > (leadBox.current?.offsetHeight ?? 0) * 0.6;
    const ox = -plan.minX, oy = -plan.minY;
    // Where the drawing sits on the screen this frame (the page's own layers: the board, the light on the roads).
    const view = { tx: 0, ty: 0, w: 0, h: 0, z: 1 };
    // And the 3D drawing's view: on whole pixels of its own (see below), one pixel larger all round.
    const glView: View3D = { tx: 0, ty: 0, w: 0, h: 0, z: 1, ox, oy, dpr: 1, seconds: 0 };
    // (What was last drawn, so that a still scene is not drawn again.)
    const drawn = { tx: NaN, ty: NaN, w: 0, h: 0, z: 0, dpr: 0 };
    // (Nothing is drawn until every program the world needs is made: see build.)
    let stale = true, drawnClock = -1, firstDraw = true, drawable = false, lightAt = 0, draws = 0;
    const isDark = () => document.documentElement.dataset.theme === 'dark';
    // (?still: the scene's time held where the stills are taken, to take them again.)
    const holdStill = new URLSearchParams(window.location.search).has('still');
    const draw = () => {
      if (!w3 || !glView.w || !drawable) return;
      glView.seconds = 1000 + e.clock;
      drawnClock = e.clock;
      if (firstDraw) { firstDraw = false; phase('world: first frame', () => w3?.render(glView)); } else w3.render(glView);
      draws++;
      drawn.tx = glView.tx; drawn.ty = glView.ty; drawn.w = glView.w; drawn.h = glView.h; drawn.z = glView.z; drawn.dpr = glView.dpr;
      stale = false;
    };
    const glCanvas = gl.current;
    // Built a little at a time (lib/slices.ts), between the frames of the logo's intro, which goes on smoothly
    // meanwhile. Then its programs are made, off the page's thread where the graphics card can (KHR_parallel_
    // shader_compile), and only then is it first drawn: a first frame drawn sooner would make them all at once,
    // holding up the page.
    let builds = 0;
    const build = () => {
      if (!glCanvas) { setReady(true); return; }
      if (!world) return;
      const laid = world;
      const asked = performance.now(), mine = ++builds, still = () => !gone && builds === mine;
      drawable = false;
      import('./world3d').then(async ({ createWorld3D, makeMovers }) => {
        measured('world: 3D code fetched', asked);
        if (!still()) return;
        const building = performance.now(), work = slices(waiting);
        // (What is on the screen now, and a margin round it, is made first and the world shown with it: the rest
        // is made once it is moving (World3D.more). Asked of a point on the ground; the margin takes in a tile of
        // the world either side (world3d/scene.ts: TILE) and what stands tall just below the screen's foot.)
        let first: ((x: number, y: number) => boolean) | undefined;
        if (view.w > 0 && view.z > 0) {
          const x0 = -view.tx / view.z - ox, x1 = (view.w - view.tx) / view.z - ox;
          const y0 = -view.ty / view.z - oy, y1 = (view.h - view.ty) / view.z - oy;
          first = (x, y) => { const p = iso(x, y, 0); return p.x >= x0 - 600 && p.x <= x1 + 600 && p.y >= y0 - 360 && p.y <= y1 + 720; };
        }
        const made = await createWorld3D(glCanvas, laid, { dark: isDark(), lean: leanDevice(), slices: work, after: intro, first });
        measured('world: 3D built', building);
        // (What moves is made in a moment of its own.)
        if (made && still()) await work.next();
        if (!still()) { made?.dispose(); return; }
        w3 = made;
        if (made) {
          mv = phase('world: movers', () => makeMovers(made, laid));
          if (work.due()) await work.next();
          if (!still()) return;
          phase('world: docks', () => docks.build(made));
          performance.mark('world: built', { detail: { moments: work.count, busy: Math.round(work.busy) } });
          // (In the theme the page is in now: it may have changed while the world was being built.)
          made.theme(isDark());
          mv.night(isDark());
          exhaust = new Exhaust(made.smoke);
          made.nature(e.wild < 0 ? 1 : e.wild);
          mv.rig.show(true);
          trainShown = -1;
          // (The world is shown once every program its first frames need is made, so none is made while it moves
          // (what it needs later, the other theme's sky and nature both ways, follows: world3d/scene.ts); or after
          // a while anyway.)
          // Its first frames are drawn under the cover, and only then does the cover fade: on some computers
          // (Chrome on Windows, where the graphics card's programs are finished only as each is first drawn
          // with, and the picture's layers made at their size) the first frames stop everything for a moment,
          // and drawn in sight that was a moment the world stood still just as it appeared.
          const show = () => {
            window.clearTimeout(waited);
            if (!still() || w3 !== made || drawable) return;
            // (On from the still's moment: see STILL_CLOCK.)
            e.clock = STILL_CLOCK;
            drawable = true;
            stale = true;
            poke();
            if (frame) draw(); else start();
            const from = draws, began = performance.now();
            const uncover = () => {
              if (!still()) return;
              // (Two frames drawn and one more refresh, so the last of them is on the screen; or after a while
              // anyway.)
              if (draws - from >= 2 || performance.now() - began > 2500) {
                window.requestAnimationFrame(() => {
                  if (!still()) return;
                  setReady(true);
                  // (Then the rest of the world, beyond the screen, as it moves.)
                  void made.more().catch(() => undefined);
                });
                return;
              }
              poke();
              window.requestAnimationFrame(uncover);
            };
            window.requestAnimationFrame(uncover);
          };
          // (Nothing is drawn before the opening's logo is whole: a frame drawn behind the cover while it draws
          // would make the programs then, all at once, and hold it up.)
          let waited = 0;
          void intro.then(() => { if (still()) waited = window.setTimeout(show, 3000); });
          const compiling = performance.now();
          void Promise.all([made.firstReady, intro]).then(() => { measured('world: programs compiled', compiling); show(); });
        } else { setReady(true); poke(); if (!frame) start(); }
      }, () => { if (!gone) setReady(true); });
    };
    // If the graphics card lets the drawing go (short of memory, or its driver restarting), the world is built
    // again when it is given back.
    const onLost = (ev: Event) => { ev.preventDefault(); w3 = null; mv = null; exhaust = null; };
    glCanvas?.addEventListener('webglcontextlost', onLost);
    glCanvas?.addEventListener('webglcontextrestored', build);
    // Day and night: the world is drawn in the new colours at once, in the same moment the page changes (so the
    // ink's picture of the page as it was, and the page under it, are each in their own theme throughout).
    // While the world is being made, a still picture of it (drawn ahead of time, public/world/) stands in its place
    // under the cover: the start of the journey as it is first seen, from afar behind the opening or close up for
    // a reader already scrolled into the journey, in the page's theme, for a wide window or a phone's. Laid as the
    // world is (the truck where the page holds it). It fades in a moment after the light on the roads has come on,
    // and the world fades in over it when it is ready. (Fetched from the start, so it is there by then; a change of
    // picture, as the reader scrolls on or the theme changes, fades from one to the other: two layers.)
    let posterOn = false, posterAt = '', stillOn = -1;
    const stills = [...(cover.current?.querySelectorAll<HTMLElement>('.jw-cover-still') ?? [])];
    // (Which of the stills: a phone's for the phone's layout, the upright one for a window taller than wide (a
    // tablet, a phone showing the desktop site), the wide one for the rest.)
    const stillKind = (): keyof typeof STILLS => window.innerWidth < 760 ? 'phone' : window.innerWidth < window.innerHeight ? 'tall' : 'desk';
    const posterOf = (through: number) => {
      const kind = stillKind();
      return { url: `/world/${kind}-${isDark() ? 'dark' : 'light'}-${through > 0.5 ? 'near' : 'far'}.webp`, at: kind === 'desk' ? '23% 37.5%' : '50% 53%' };
    };
    const stillFit = (url: string, through: number) => {
      if (!(lay.w > 0) || !(lay.far > 0)) return null;
      const st = STILLS[url.includes('/phone-') ? 'phone' : url.includes('/tall-') ? 'tall' : 'desk'], near = through > 0.5;
      // (At the world's scale here; or, where that would not cover the screen, only as much larger as covers it,
      // still about where the truck is held.)
      const k = Math.max((near ? lay.near : lay.far) / (near ? st.near : st.far),
        lay.fx / st.fx, (lay.w - lay.fx) / (st.w - st.fx), lay.fy / st.fy, (lay.h - lay.fy) / (st.h - st.fy));
      if (!Number.isFinite(k) || k <= 0) return null;
      const w = st.w * k, h = st.h * k, x = lay.fx - st.fx * k, y = lay.fy - st.fy * k;
      return { size: `${w.toFixed(1)}px ${h.toFixed(1)}px`, at: `${x.toFixed(1)}px ${y.toFixed(1)}px` };
    };
    const poster = () => {
      if (!posterOn || shownNow.current || stills.length < 2) return;
      const through = lay.before > 0 ? -lay.top / lay.before : 1;
      // (Behind the opening, the light on the roads moves over the page's paper until the world comes in over it,
      // already moving: a still there was the world standing still, then setting off. It is for a reader who
      // scrolls on before the world is ready, who would otherwise see plain paper where the journey is.)
      if (stillOn < 0 && through < STILL_FROM) return;
      const { url, at } = posterOf(through);
      if (url === posterAt) return;
      posterAt = url;
      const img = new Image();
      img.src = url;
      void img.decode().catch(() => undefined).then(() => {
        if (gone || posterAt !== url || shownNow.current) return;
        const next = stillOn === 0 ? 1 : 0;
        stills[next].style.backgroundImage = `url(${url})`;
        // (At the scale the world is drawn at here, the truck where it is held: see STILLS.)
        const fit = stillFit(url, through);
        stills[next].style.backgroundSize = fit ? fit.size : '';
        stills[next].style.backgroundPosition = fit ? fit.at : at;
        stills[next].classList.add('is-on');
        stills[1 - next].classList.remove('is-on');
        stillOn = next;
      });
    };
    {
      const before = leadBox.current?.offsetHeight ?? 0, top = section.current?.getBoundingClientRect().top ?? 0;
      new Image().src = posterOf(before > 0 ? -top / before : 1).url;
    }
    void intro.then(() => { window.setTimeout(() => { if (gone) return; posterOn = true; poster(); }, STILL_AFTER); });
    const themeWatch = new MutationObserver(() => { poke(); poster(); if (w3) { w3.theme(isDark()); mv?.night(isDark()); draw(); } });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // How far apart the tractor and its trailer start, to say how nearly coupled they are.
    const apart = journeyAt(0).tractor - journeyAt(0).trailer - HITCH;
    const mark = tag.current?.querySelector<SVGPathElement>('.jw-rig-cab') ?? null;
    let gapWas = -1;
    // (The label's words are changed in place: putting a new text node in makes the browser look again at rules
    // that ask what the whole page contains.)
    const label = tag.current?.querySelector('.jw-say > span')?.firstChild ?? null;
    // (Room kept in the label for the widest of what it is counting through, a phase at a time: as a count gains a
    // digit, the label neither widens nor moves. Its words stand on the left of that room.)
    const room = tag.current?.querySelector<HTMLElement>('.jw-say-room') ?? null;
    let roomFor = '';
    // (The label is centred over the truck on whole pixels of the screen, measured as its size changes: never
    // half a pixel off, which would draw its words soft.)
    const pin = tag.current?.firstElementChild as HTMLElement | null;
    const centred = new ResizeObserver(() => {
      if (!pin) return;
      const k = window.devicePixelRatio || 1;
      pin.style.left = `${-Math.round((pin.offsetWidth * k) / 2) / k}px`;
    });
    if (pin) centred.observe(pin);
    // The light on the roads needs nothing of the world but its roads, which are known from the start: it is
    // made at once, on its own thread, and its first (costly) drawing is done long before it is shown.
    const lights: RoadLights | null = lightsEl.current ? makeRoadLights(lightsEl.current) : null;
    lightsOn.current = lights ? () => { poke(); lights.switchOn(!e.lively); } : null;
    // (Should the world be up already, as when this is set up a second time: switched on as soon as all below is.)
    if (lightsDue.current) queueMicrotask(() => lightsOn.current?.());
    // When a change between day and night is over, everything picks up again.
    let wasChanging = false;
    const aside = new MutationObserver(() => {
      const cl = document.documentElement.classList, changing = cl.contains('ink-prep') || cl.contains('ink-run');
      if (changing === wasChanging) return;
      wasChanging = changing;
      poke();
      if (!changing) wake();
    });
    aside.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // The world, laid out a little at a time (miniature.ts: worldSteps), then built in 3D: from the moment the
    // opening's logo is whole. (While it draws itself it is the one thing the page does: laid out and built
    // between its frames, in pieces that a slow laptop could not keep small, the world made it stutter.)
    // The layout is worked out on a thread of its own from the start (world.worker.ts), so it is ready when the
    // logo is whole; the 3D world is built from then, without the old wait for the bar and the headline (the bar
    // fades in on the compositor, and the logo opens out there too: heroCoupling.ts). Where there is no such
    // thread, laid out here a little at a time after the logo, as before.
    const laying = performance.now();
    const laid = new Promise<World | null>((done) => {
      if (typeof Worker === 'undefined') { done(null); return; }
      try {
        const worker = new Worker(new URL('./world.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (m) => { worker.terminate(); done(m.data as World); };
        worker.onerror = () => { worker.terminate(); done(null); };
      } catch { done(null); }
    });
    void (async () => {
      const found = await laid;
      if (found) measured('world: layout (own thread)', laying);
      await intro;
      if (gone) return;
      if (found) world = found;
      else {
        const from = performance.now(), work = slices(waiting), steps = worldSteps();
        for (let r = steps.next(); ; r = steps.next()) {
          if (r.done) { world = r.value; break; }
          if (work.due()) await work.next();
          if (gone) return;
        }
        measured('world: layout', from);
      }
      build();
    })();
    // Asked for a change of theme, the scene comes to rest first and says how long that takes; the ink waits
    // that long. (If no change then comes, it picks up again by itself.) The light on the roads never stops: it
    // keeps its own time on its own thread, through the ink and after it.
    let restGuard = 0;
    const wake = () => {
      window.clearTimeout(restGuard);
      if (!e.resting) return;
      e.resting = false;
    };
    inkPrelude(() => {
      if (!e.visible || !e.lively) return 0;
      e.resting = true;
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

    // (With ?fps: the camera's numbers, for a test to read.)
    const cam = meterEl ? { w: 0, h: 0, fx: 0, fy: 0, near: 0, far: 0, asked: [0, 0], ui: 1, z: 0, out: 0, zooming: false } : null;
    if (cam) (window as unknown as { __jwCam: unknown }).__jwCam = cam;

    // The light on the roads is told where the scene is and how lit it is; it runs by itself (roadLights.ts).
    // (Its colours are the theme's, but through a change of theme they stay the old theme's until the ink's
    // picture of the old page is up: the light is drawn on a thread of its own and shown at once, while the
    // page is still being coloured again, and would be seen in the new colours on the old page for a moment.)
    let lightsDark = document.documentElement.dataset.theme === 'dark';
    const lightState = { view: { tx: 0, ty: 0, z: 1, w: 0, h: 0, ox, oy, dpr: 1 }, strength: 0, dark: lightsDark, cx: 0, cy: 0 };
    const tellLights = (changing = false) => {
      if (!lights || !view.w) return;
      if (!changing || inkIsUp()) lightsDark = document.documentElement.dataset.theme === 'dark';
      const lv = lightState.view;
      lv.tx = view.tx; lv.ty = view.ty; lv.z = view.z; lv.w = view.w; lv.h = view.h; lv.dpr = Math.min(2, window.devicePixelRatio || 1);
      lightState.strength = e.lit; lightState.dark = lightsDark; lightState.cx = e.fx; lightState.cy = e.fy;
      lights.set(lightState);
    };

    // The page's layout, read only when it can have changed (its size, the scroll, a new step's words coming
    // in), and always before anything is written in a frame, so that the browser never has to lay the page out
    // again in the middle of one.
    const lay = { phone: false, w: 0, h: 0, glW: 0, glH: 0, fx: 0, fy: 0, near: e.z, far: e.z, ui: 1, glide: 5, top: 0, bottom: 0, before: 0, tall: 1, fresh: true, until: 0 };
    // The places' pins: each one's box on the board (read with the layout), and what covers the scene where a pin
    // would be cut (the card and the screen showing, the stage's edges): a pin that would be cut fades away
    // until it is clear again by PIN_SLACK (so it never flickers at an edge).
    // (`ax`, `ay`: where the place is in the drawing, px at a scale of 1; `px`, `py`: where its pin was last put on
    // the board, at the camera's scale; its box is kept from there, so it holds at any scale.)
    const pins: { el: HTMLElement; ax: number; ay: number; px: number; py: number; x0: number; y0: number; x1: number; y1: number; hid: boolean }[] = [];
    const covers: [number, number, number, number][] = [];
    const PIN_SLACK = 3;
    // (Your rig on the screen, each frame: the tractor's box, the trailer's and its label's; and the label's box
    // about where it is put, read with the layout.)
    const rigBoxes = [new Float64Array(4), new Float64Array(4), new Float64Array(4)];
    const ourBox = new Float64Array(4);
    const isoX = iso(1, 0, 0).x, isoY = iso(1, 0, 0).y * 2;
    const onScreen = (p: Place, span: readonly number[], sx: number, sy: number, z: number, out: Float64Array) => {
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < 4; i++) {
        const a = i < 2 ? span[0] : span[1], b = i % 2 ? span[2] : -span[2];
        const wx = p.x + c * a - s * b, wy = p.y + s * a + c * b;
        const X = (wx - wy) * isoX, Y = ((wx + wy) / 2) * isoY;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y - span[3] * isoY); y1 = Math.max(y1, Y);
      }
      out[0] = (x0 + ox) * z + sx; out[1] = (y0 + oy) * z + sy; out[2] = (x1 + ox) * z + sx; out[3] = (y1 + oy) * z + sy;
    };
    let scrolled = true, journeyFills = false;
    const onScroll = () => { scrolled = true; poke(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    const sized = new ResizeObserver(() => { lay.fresh = true; poke(); });
    for (const el of [st, cards.current, screens.current, glCanvas, leadBox.current]) if (el) sized.observe(el);
    const measure = () => {
      const sect = section.current?.getBoundingClientRect();
      lay.top = sect?.top ?? 0; lay.bottom = sect?.bottom ?? 0;
      lay.before = leadBox.current?.offsetHeight ?? 0;
      lay.tall = window.innerHeight || 1;
      // (While the journey fills the screen, the page says so: on a phone the page's button back to the top is
      // put away then, as it would stand over the step's card; the journey has its own way back.)
      const filling = lay.top + lay.before <= 1 && lay.bottom >= lay.tall - 1;
      if (filling !== journeyFills) { journeyFills = filling; document.documentElement.toggleAttribute('data-journey', filling); }
      if (!lay.fresh && !(performance.now() < lay.until)) return;
      lay.fresh = false;
      // Where on the screen the truck is held: the middle of the open space, beside the step's screen and above
      // the card (on a phone: between the screen and the card). The same on the opening, so the truck is
      // already clear of the screen when it comes in.
      const w = st.clientWidth, h = st.clientHeight;
      lay.w = w; lay.h = h;
      lay.glH = Math.max(h, (glCanvas?.clientHeight ?? h + 2) - 2);
      // (The canvas's width as laid out, to a part of a pixel: the stage's and a pixel either side.)
      lay.glW = st.getBoundingClientRect().width + 2;
      lay.fx = w * 0.5; lay.fy = h * 0.45; lay.glide = 5; lay.phone = false;
      // (The window's scales, and the page's own unit: what the stylesheet sizes the panels by.)
      const fit = scalesFor(window.innerWidth, window.innerHeight), ui = fit.ui;
      lay.ui = ui;
      const cd = cards.current, sc = screens.current;
      // (The pins, where they are on the board, and what is shown over the scene.)
      covers.length = 0;
      const s0 = st.getBoundingClientRect(), b0 = bd.getBoundingClientRect();
      if (places.current) {
        if (!pins.length) places.current.querySelectorAll<HTMLElement>('.jw-place:not(.jw-ours)').forEach((el, i) => {
          const at = iso(PLACES[i].x, PLACES[i].y, PLACES[i].z), ax = at.x + ox, ay = at.y + oy;
          // (Where the page put it to begin with.)
          pins.push({ el, ax, ay, px: Number((ax * scale).toFixed(0)), py: Number((ay * scale).toFixed(0)), x0: 0, y0: 0, x1: 0, y1: 0, hid: false });
        });
        for (const pn of pins) {
          const r = (pn.el.firstElementChild ?? pn.el).getBoundingClientRect();
          pn.x0 = r.left - b0.left - pn.px; pn.y0 = r.top - b0.top - pn.py; pn.x1 = r.right - b0.left - pn.px; pn.y1 = r.bottom - b0.top - pn.py;
        }
      }
      // (And the row of steps and buttons under the card, which on a phone stands over the world too.)
      for (const on of [cd?.querySelector('.jw-card.is-on'), sc?.querySelector('.jw-screen.is-on'), st.querySelector('.jw-dock')]) {
        if (!on) continue;
        const r = on.getBoundingClientRect();
        if (r.width && r.height) covers.push([r.left - s0.left, r.top - s0.top, r.right - s0.left, r.bottom - s0.top]);
      }
      // (Your truck's label, about where it is put: its words change, so it is taken a little wider than it is.)
      const ours = tag.current?.firstElementChild?.getBoundingClientRect();
      if (ours && ours.width && !Number.isNaN(e.tagX)) {
        const wide = ours.width * 0.15;
        ourBox[0] = ours.left - b0.left - e.tagX - wide; ourBox[1] = ours.top - b0.top - e.tagY;
        ourBox[2] = ours.right - b0.left - e.tagX + wide; ourBox[3] = ours.bottom - b0.top - e.tagY;
      }
      if (cd && sc) {
        const c = cd.getBoundingClientRect(), g = sc.getBoundingClientRect();
        if (!g.width && c.right - s0.left < w * 0.7) {
          // (A phone on its side: no screen shown, the card at the left; the truck in the middle of the world
          // beside it, between the bar and the steps.)
          const dk = st.querySelector('.jw-dock')?.getBoundingClientRect();
          lay.fx = (c.right - s0.left + w) / 2;
          lay.fy = (BAR * ui + ((dk?.top ?? h) - s0.top)) / 2 + LOW * 0.5;
        } else if (g.left > c.left + 80) {
          lay.fx = (g.left - s0.left - 24 * ui) / 2;
          lay.fy = (BAR * ui + (c.top - s0.top) - 12 * ui) / 2 + LOW * ui;
        } else {
          // (On a phone the cards differ in height, and there is no room to spare: above the one showing.)
          const shown = cd.querySelector('.jw-card.is-on'), on = shown?.getBoundingClientRect() ?? c;
          // (And smartly, when a taller card comes in: it is over the truck until the camera has moved.)
          lay.glide = 14;
          lay.phone = true;
          lay.fx = w / 2;
          // (On the opening no screen is shown above: the truck sits a little higher, so that the yard's pin
          // below it stands clear of the card.)
          if (shown?.classList.contains('jw-hero')) lay.fy = (g.bottom - s0.top + (on.top - s0.top)) / 2;
          else {
            // (Your truck with its label over it, as one, in the room between the screen and the card: the label
            // stands well above the truck (the cab's roof and the pin's own height), and is kept clear of the
            // screen and its caption row below it.)
            const rise = Math.max(0, -ourBox[1]) + (iso(0, 0, 0).y - iso(0, 0, 11).y) * lay.near;
            // (And the rig's own footprint below the point held, as it lies along the road, kept above the card.)
            const foot = (iso(7, 7, 0).y - iso(0, 0, 0).y) * lay.near;
            const top = g.bottom - s0.top, bottom = on.top - s0.top;
            lay.fy = Math.min(bottom - 6 - foot, Math.max((top + rise + bottom - foot) / 2, top + rise + 6));
          }
        }
      }
      // The camera's two scales for this window. Neither is ever so small that the window would show past the
      // world that is kept (miniature.ts: leastScale): a window of an odd shape sees the world a little larger.
      lay.near = Math.max(fit.near, leastScale('near', w, h, lay.fx, lay.fy));
      lay.far = Math.min(lay.near, Math.max(fit.far, leastScale('far', w, h, lay.fx, lay.fy)));
      // (And the journey always as much closer than the opening as the design has it, the opening's zoom into the
      // world kept: on a window whose opening view the kept world holds in, the journey's goes in with it.)
      lay.near = Math.max(lay.near, lay.far * (SCALE_NEAR / SCALE_FAR));
      if (cam) { cam.w = w; cam.h = h; cam.fx = lay.fx; cam.fy = lay.fy; cam.near = lay.near; cam.far = lay.far; cam.asked = [fit.near, fit.far]; cam.ui = ui; }
    };

    // Things that come and go (the train) only ever do so off the screen: one that should go while it is in sight
    // stays until it is out of it. (There is no traffic on the roads now, to lighten the page: only your truck.)
    let trainShown = -1;
    const PAD = 90;
    const offScreen = (x: number, y: number) => {
      const s = iso(x, y, 0), px = (s.x + ox) * view.z + view.tx, py = (s.y + oy) * view.z + view.ty;
      return px < -PAD || px > view.w + PAD || py < -PAD - 60 || py > view.h + PAD;
    };
    // (Kept between frames, so that nothing is made anew each one.)
    // (Your rig where it is.)
    const pose = rigPose();
    // (Each load job's forklift: how far through its script it is, in seconds; and whether to put it where the
    // scroll has it at once.)
    const jobs = { pickup: { t: 0, snap: true }, drop: { t: 0, snap: true } };
    // (The docks' scenes: your trailer's doors open while it is loaded and unloaded, world3d/docks.ts.)
    const docks = createDocks(), jobT = { pickup: 0, drop: 0 };
    const onScreenAt = (x: number, y: number) => !offScreen(x, y);
    // (How much of a job's freight has been moved: each stack counted as it goes, 0 to 1.)
    const moved = (at: JobAt) => {
      const job = LOAD_JOBS[at], t = jobs[at].t;
      let k = 0;
      for (const [a, b] of job.carry) k += Math.min(1, Math.max(0, (t - a) / Math.max(1e-3, b - a)));
      return k / job.carry.length;
    };
    const aboardOf = (mo: Moment) => Math.round(PALLETS * (mo.unloaded > 0 || mo.lift?.at === 'drop' || jobs.drop.t > 0 ? 1 - moved('drop') : moved('pickup')));
    const lifter: LoaderPose = { x: 0, y: 0, yaw: 0 }, stackAt = new Float64Array(15);
    const walk: Shuttling = { x: 0, y: 0, yaw: 0, face: 0, out: true, speed: 0, walked: 0 };
    const roadPt = { x: 0, y: 0 };
    let tick60 = 0;

    let frame = 0, awake = 0;
    const tick = (now: number) => {
      frame = 0;
      // While the page changes between day and night (lib/inkTransition.ts) the scene stands still: the browser
      // has the whole page to colour again and the ink to run, and is left to it. Time stands still with it,
      // so nothing leaps when it goes on.
      const changing = document.documentElement.classList;
      if (changing.contains('ink-prep') || changing.contains('ink-run')) {
        // (The light on the roads keeps its own time and runs on: it is only told its colours.)
        e.last = now;
        e.pace = 0;
        tellLights(true);
        if (e.visible) frame = window.requestAnimationFrame(tick);
        return;
      }
      // Everything read from the page first.
      if (scrolled || lay.fresh || now < lay.until) { scrolled = false; measure(); }
      const dpr = window.devicePixelRatio || 1;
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
          meterEl.textContent = `${Math.round((run.frames * 1000) / (now - run.since))} fps on a screen of about ${Math.round(1000 / run.beat)} Hz · slowest frame in the last 5 s: ${Math.round(run.slowest)} ms · refreshes missed while driving: ${run.missed} of ${run.driving}${share}\nthe scene's own work: ${(run.work / Math.max(1, run.frames)).toFixed(2)} ms a frame${run.switched} · tier: ${w3?.quality ?? 'none'} · zoom ${e.z.toFixed(3)} · ${run.card}`;
          run.since = now;
          run.frames = 0;
          run.work = 0;
        }
      }
      // The scene's time: the frame's, cut short if it was a long one, and slowed as the scene comes to rest
      // for a change of theme or picks up after one (so nothing stops dead, or starts with a jolt).
      const real = Math.min(0.05, e.last ? (now - e.last) / 1000 : 0);
      e.last = now;
      // (How often the screen shows a frame, evened out: above 60 a second, a still camera is drawn every other.)
      if (real > 0) e.beat += (real * 1000 - e.beat) * 0.05;
      e.pace = e.resting ? Math.max(0, e.pace - (real * 1000) / TO_REST) : Math.min(1, e.pace + (real * 1000) / FROM_REST);
      const dt = real * e.pace * e.pace * (3 - 2 * e.pace);
      if (e.lively && !holdStill) e.clock += dt;

      // Arriving. The scene does not start at a line across the page. Standing below the page's opening, it
      // rises out of the page's own dark as it comes up the screen, and the town comes up out of the ground
      // with it (everything that stands, a little way, fading in). Laid under the opening, it is there from
      // the start, faint, and comes forward as the opening scrolls away. Either way the words come last.
      // Leaving at the bottom, it sinks back into the page.
      const layered = lay.before > 0;
      let behind = 0;
      {
        const tall = lay.tall;
        const arrived = Math.round(Math.min(1, Math.max(0, 1 - (lay.top + lay.before) / tall)) * 500) / 500;
        const ease = (a: number, b: number) => { const t = Math.min(1, Math.max(0, (arrived - a) / (b - a))); return t * t * (3 - 2 * t); };
        if (layered) behind = BEHIND * (1 - ease(0.05, 0.9));
        if (arrived !== e.arrived) {
          e.arrived = arrived;
          poster();
          if (layered) {
            if (dim.current) dim.current.style.opacity = behind.toFixed(3);
            if (coverDim.current) coverDim.current.style.opacity = behind.toFixed(3);
            // (The light on the roads goes as the world comes forward, a little sooner.)
            e.lit = 1 - ease(0.04, 0.72);
            // Behind the opening the world is there without its nature: the town, its trucks and its traffic,
            // dimmed, and no trees, orchards or hills. Those are a drawing of their own (the whole standing
            // world, in fact, over the town alone), which fades in as the opening scrolls away; and nature's
            // part of what is drawn over the things that move fades in with it.
            const risen = Math.round(ease(0.1, 0.8) * 200) / 200;
            if (risen !== e.wild) { e.wild = risen; w3?.nature(risen); stale = true; }
          } else {
            const risen = ease(0.2, 0.92);
            e.lift = e.lively ? (1 - risen) * 34 : 0;
            if (gl.current) gl.current.style.opacity = risen.toFixed(3);
            // The veil keeps the scene's top edge the page's own colour all the way up, and draws in as it gets there.
            if (veilTop.current) veilTop.current.style.transform = `scaleY(${(1 - ease(0.45, 1)).toFixed(4)})`;
          }
          if (places.current) places.current.style.opacity = ease(0.55, 1).toFixed(3);
          if (ui.current) {
            ui.current.style.opacity = ease(0.6, 1).toFixed(3);
            ui.current.inert = arrived < 0.5;
          }
        }
        const leaving = Math.round(Math.min(1, Math.max(0, 1 - lay.bottom / tall)) * 500) / 500;
        if (leaving !== e.leaving) {
          e.leaving = leaving;
          if (veilBottom.current) veilBottom.current.style.opacity = Math.min(1, leaving * 3).toFixed(3);
        }
      }

      // The moment of the journey: the scene follows the one the scroll asks for.
      let dip = 0, scrub = false;
      // (How fast the page is being scrolled, evened out over a quarter of a second since scroll comes in
      // bursts; a single leap of the page counts for little.)
      const flow = dt > 0 ? Math.min(RACE * 6, Math.max(-RACE * 6, (e.want - e.wantWas) / dt)) : 0;
      e.rush += (flow - e.rush) * Math.min(1, dt / 0.25);
      // (A leap of the page in one go: the End key, a click on the scroll bar, a link down the page.)
      const leapt = Math.abs(e.want - e.wantWas) > FAR / 2;
      e.wantWas = e.want;
      e.held = false;
      if (!e.lively) {
        e.u = STOP_AT[stopAt(e.want)];
        e.v = 0;
      } else {
        const c = e.cut;
        if (c?.phase === 'hold') {
          // Dark: it is wherever the page is, standing, and sets off from there after the page if it goes on
          // (from rest: given the page's speed, it would run past where the page stops and come back).
          e.u = e.want;
          e.v = 0;
        } else if (!e.paced && !c && (Math.abs(e.rush) > RACE || (Math.abs(e.want - e.u) > FAR && !leapt))) {
          // Raced through, or left far behind: kept up with the page (see FAR).
          e.u = e.want;
          e.v = 0;
          scrub = true;
        } else {
          const gap = e.want - e.u;
          // (How far the scene has fallen behind the page, 0 to 1: the further, the shorter it stands at the docks.)
          e.lag = Math.min(1, Math.max(0, (Math.abs(gap) - 200) / 300));
          // The page leapt, or is raced through: the scene is not driven after it but cut to it. Read at a steady
          // pace, however brisk, the truck chases it instead (a cut only if it is left very far behind).
          if (!c && !e.paced && Math.abs(gap) > FAR && leapt) e.cut = { k: 0, phase: 'in' };
          const was = e.v;
          e.v += Math.min(PULL, Math.max(-PULL, FOLLOW * FOLLOW * gap - 2 * FOLLOW * e.v)) * dt;
          const leg = legAt(gap >= 0 ? e.u + 1e-6 : e.u - 1e-6);
          // (It hurries only on the straight: round a bend it is never quicker than CRUISE, which the bend's pace is
          // set for, so the cab never whips round. The hurry lets go before the bend, as the rig brakes for it.)
          const straight = Math.min(1, Math.max(0, (rigPaceAt(e.was) - 0.9) / 0.1));
          let top = e.paced
            ? (STOP_AT[leg + 1] - STOP_AT[leg]) / LEG_SECONDS[leg]
            : CRUISE * (1 + (HURRY - 1) * Math.min(1, Math.max(0, (Math.abs(gap) - 150) / 300)) * straight * straight * (3 - 2 * straight));
          // (Backing under the trailer and coupling: as long as a careful driver takes, however fast it is scrolled.)
          if (e.u >= COUPLE_AT[0] - 0.5 && e.u <= COUPLE_AT[1] + 0.5) top = Math.min(top, (COUPLE_AT[1] - COUPLE_AT[0]) / COUPLE_MIN);
          // At the dock, loading or unloading, the scene takes at least STAND_MIN to pass, however fast the page is
          // scrolled (it catches the page up after; less when it is well behind); and your rig does not leave (or,
          // scrolled back, back away) before the forklift has moved all of its freight and the label has counted it,
          // so no stack is left on the apron as it goes (the forklift works as fast as it must meanwhile).
          let next = NaN, held = false, nextAt: JobAt | null = null;
          for (const at of JOB_AT) {
            const [s0, s1] = JOB_STANDS[at];
            if (e.u >= s0 - 0.5 && e.u <= s1 + 0.5) top = Math.min(top, (s1 - s0) / (STAND_MIN * (1 - 0.6 * e.lag)));
            const [l0, l1] = JOB_LEAVES[at], js = jobs[at], carry = LOAD_JOBS[at].carry;
            const full = at === 'pickup' ? PALLETS : 0, empty = PALLETS - full;
            if (e.v > 0 && e.u <= l1 && e.u + e.v * dt > l1 && (js.t < carry[carry.length - 1][1] - 1e-3 || e.aboard !== full || e.counted < BEAT)) { next = l1; nextAt = at; }
            else if (e.v < 0 && e.u >= l0 && e.u + e.v * dt < l0 && (js.t > carry[0][0] + 1e-3 || e.aboard !== empty || e.counted < BEAT)) { next = l0; nextAt = at; }
          }
          // (Down to a lower top speed at the most quickly it may change, not from one frame to the next.)
          const fast = Math.abs(e.v);
          if (fast > top) e.v = Math.sign(e.v) * (Math.abs(was) <= top ? top : Math.max(top, Math.min(fast, Math.abs(was) - PULL * dt)));
          if (!Number.isNaN(next) && e.gated < HOLD_MAX) { e.u = next; e.v = 0; e.gated += dt; held = true; }
          else { if (nextAt) e.forced = nextAt; e.u += e.v * dt; }
          if (!held && Math.abs(e.v) > 0) e.gated = 0;
          e.held = held;
          // (Settled once what is left is far less than a pixel: nothing jumps as it comes to rest.)
          if (Math.abs(gap) < 0.002 && Math.abs(e.v) < 0.02) { e.u = e.want; e.v = 0; e.paced = false; }
        }
        if (c) {
          if (c.phase === 'in') { c.k = Math.min(1, c.k + dt / CUT); if (c.k >= 1) c.phase = 'hold'; }
          else if (c.phase === 'hold') c.phase = 'out';
          else { c.k = Math.max(0, c.k - dt / CUT); if (c.k <= 0) e.cut = null; }
          dip = c.k;
        }
      }
      if (cutEl.current && dip !== e.dip) { e.dip = dip; cutEl.current.style.opacity = dip.toFixed(3); }
      // What is shown is what the page is at: the words never wait for the truck.
      const panelNow = panelAt(e.want);
      if (panelNow !== e.panel) {
        e.panel = panelNow;
        // (As a transition: the step's card and its screen's live page are drawn in pieces between the frames,
        // so a phone keeps scrolling smoothly while they are; drawn at once, it stopped for a moment at each step.)
        startTransition(() => setPanel(panelNow));
        // (Its words come in over a moment: where the truck is held is read again meanwhile.)
        lay.until = now + 900;
      }

      // Where everything is at that moment, and what the camera looks at: the road where the truck is.
      const m = journeyAt(e.u);
      const moving = Math.abs(m.tractor - e.was) > 0.004;
      e.was = m.tractor;
      // (The middle of the tractor and its trailer, so both are in the open, coupled or not; evened out over the
      // moments either side, so the camera does not brake and surge with the rig round every bend: cameraAt.)
      roadAt(cameraAt(e.u), roadPt);

      // Where on the screen that point is held, gliding there (a spring that neither jolts as it sets off nor
      // stops dead) when the words beside it change size as a step takes over.
      const w = lay.w, h = lay.h;
      // The camera's scale. Along the journey it is the near one. Behind the page's opening it is the far one, and
      // as the opening scrolls away the camera comes in from one to the other: where the scroll has it (eased at
      // both ends, so it neither starts nor lands with a jolt), followed like a weight on a spring (scroll comes in
      // steps; the zoom never does), by equal ratios, so it moves evenly all the way. It is out only with the truck
      // at home: scrolled back up from down the road, it goes out as the truck gets there (miniature.ts: farShare).
      // With the world kept still it cuts.
      let out = 0;
      if (layered) {
        const gone = Math.min(1, Math.max(0, -lay.top / lay.before));
        if (e.lively) { const t = Math.min(1, Math.max(0, (gone - ZOOM[0]) / (ZOOM[1] - ZOOM[0]))); out = 1 - t * t * t * (t * (6 * t - 15) + 10); }
        else out = gone < ZOOM_CUT ? 1 : 0;
        out *= farShare(e.u);
      }
      const zt = Math.log(lay.near) + Math.log(lay.far / lay.near) * out;
      if (!e.lively || e.zl !== e.zl || w !== view.w || h !== view.h || !real) { e.zl = zt; e.zlv = 0; }
      else if (e.zl !== zt || e.zlv !== 0) {
        e.zlv += (ZOOM_FOLLOW * ZOOM_FOLLOW * (zt - e.zl) - 2 * ZOOM_FOLLOW * e.zlv) * real;
        e.zl += e.zlv * real;
        // (Landed once what is left is far less than a pixel anywhere on the screen.)
        if (Math.abs(zt - e.zl) < 2e-5 && Math.abs(e.zlv) < 2e-4) { e.zl = zt; e.zlv = 0; }
      }
      const zooming = e.zlv !== 0;
      const z = zooming ? Math.exp(e.zl) : out === 0 ? lay.near : out === 1 ? lay.far : Math.exp(e.zl);
      e.z = z;
      if (cam) { cam.z = z; cam.out = out; cam.zooming = zooming; }
      if (e.fx < 0 || !e.lively || w !== view.w) { e.fx = lay.fx; e.fy = lay.fy; e.fvx = 0; e.fvy = 0; }
      else {
        const k = lay.glide;
        e.fvx += (k * k * (lay.fx - e.fx) - 2 * k * e.fvx) * dt;
        e.fvy += (k * k * (lay.fy - e.fy) - 2 * k * e.fvy) * dt;
        e.fx += e.fvx * dt;
        e.fy += e.fvy * dt;
        if (Math.abs(lay.fx - e.fx) + Math.abs(lay.fy - e.fy) < 0.002 && Math.abs(e.fvx) + Math.abs(e.fvy) < 0.02) { e.fx = lay.fx; e.fy = lay.fy; e.fvx = 0; e.fvy = 0; }
      }
      const rest = !moving && !zooming && !e.cut && e.v === 0 && e.fvx === 0 && e.fvy === 0 && e.fx === lay.fx && e.fy === lay.fy;
      const focus = iso(roadPt.x, roadPt.y, 0);
      const tx = e.fx - (focus.x + ox) * z, ty = e.fy - (focus.y + oy) * z;
      // At rest and travelling, the whole camera (the 3D drawing, the board of labels and the light on the roads) moves by whole pixels
      // of the 3D drawing's own, which are whole pixels of the screen's too (World3D.ratio: the screen's ratio
      // divided by a whole number), and the drawing is never slid by part of one: the screen shows each of its
      // pixels as drawn, as sharp gliding as at rest, and fine lines never crawl. (A step of one of them is too
      // small to see, even as the camera settles.) While it zooms there is no such grid to keep (every pixel of the
      // picture is on the move, each at its own pace): the camera is placed exactly, for the smoothest move, and
      // goes back onto whole pixels as the zoom lands (by less than half of one). Asked first: travelling, or all but hidden, is a moment for the
      // drawing to change its quality unseen.
      // (Travelling: a real drive, the camera gliding at a good pace, for a moment and not slowing toward a stop.
      // Never the creep of the camera coming to rest, a nudge of the scroll, or the words beside the truck changing:
      // a picture all but still would show the change.)
      const pace = real > 0 && e.camX === e.camX ? Math.hypot(tx - e.camX, ty - e.camY) / real : 0;
      const driving = pace > MOVING_PX && pace >= e.paceWas * 0.98 && Math.abs(e.v) > MOVING_V && Math.abs(e.v) >= e.vWas - 1e-6;
      e.vWas = Math.abs(e.v);
      e.paceWas = pace;
      e.travel = driving ? e.travel + real : 0;
      const travelling = e.travel > MOVING_FOR;
      e.camX = tx; e.camY = ty;
      glView.w = lay.glW || w + 2; glView.h = lay.glH + 2; glView.z = z; glView.dpr = dpr;
      glView.covered = dip > 0.9 || (layered && behind > 0.6) || !shownNow.current;
      glView.moving = travelling;
      const grid = w3 ? w3.ratio(glView) : dpr;
      const sx = zooming ? tx : Math.round(tx * grid) / grid, sy = zooming ? ty : Math.round(ty * grid) / grid;
      // The place names, at the camera's scale: each over its place, on whole pixels at rest.
      if (pins.length && (z !== e.zPlaced || zooming === e.zRound)) {
        e.zPlaced = z; e.zRound = !zooming;
        for (const pn of pins) {
          pn.px = zooming ? Math.round(pn.ax * z * 100) / 100 : Math.round(pn.ax * z);
          pn.py = zooming ? Math.round(pn.ay * z * 100) / 100 : Math.round(pn.ay * z);
          pn.el.style.transform = `translate(${pn.px}px, ${pn.py}px)`;
        }
      }
      if (sx !== view.tx || sy !== view.ty) bd.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
      view.tx = sx; view.ty = sy; view.w = w; view.h = h; view.z = z;
      glView.tx = sx + 1; glView.ty = sy + 1;
      // (Shown exactly as many of the screen's pixels large as it has pixels, times the screen's pixels to one of
      // its own: its size as laid out, corrected by what rounding its pixels left over.)
      const fracY = Math.round(e.lift * grid) / grid;
      const kx = canvasPixels(glView.w, grid) / grid / glView.w, ky = canvasPixels(glView.h, grid) / grid / glView.h;
      if (glCanvas && (fracY !== e.slidY || kx !== e.slidX || ky !== e.slidK)) {
        e.slidY = fracY; e.slidX = kx; e.slidK = ky;
        const scaled = Math.abs(kx - 1) > 1e-9 || Math.abs(ky - 1) > 1e-9 ? ` scale(${kx}, ${ky})` : '';
        glCanvas.style.transform = fracY || scaled ? `translate3d(0, ${fracY}px, 0)${scaled}` : '';
      }

      // Light on the roads, while the page's opening is over the scene: switched on from the yard a moment
      // after the page opens, spreading out along the roads, and fading as the opening scrolls away.
      // (They run by themselves, on a thread of their own where the browser can: the scene only says where it is.)
      tellLights();

      // Your truck: the tractor and its trailer, coupled or apart, each turning as a real rig turns (rig.ts).
      poseRig(OUR_LANE, m.tractor, m.trailer, m.coupled, pose);
      const cab = pose.tractor, box = pose.trailer;
      if (mv) {
        // (As it drives: its wheels rolling and steering, its body on its springs, its lamps: movers.ts.)
        jobT.pickup = jobs.pickup.t; jobT.drop = jobs.drop.t;
        const dock = docks.step(m, jobT, box.x, box.y, e.lively ? dt : 0, !e.lively || dip > 0.9 || scrub, onScreenAt);
        mv.rig.doors(dock.open, dock.cargo);
        mv.rig.drive(OUR_LANE, m.tractor, m.trailer, m.coupled, pose, e.lively ? dt : 0);
      }
      // The logo in the label: its small arrow is your truck and its large one the trailer, as far apart as those are.
      const gap = Math.round(Math.min(1, Math.max(0, (m.tractor - m.trailer - HITCH) / apart)) * 100) / 100;
      if (mark && gap !== gapWas) { gapWas = gap; mark.style.transform = `translateX(${(gap * 56).toFixed(1)}px)`; mark.style.opacity = (1 - gap * 0.45).toFixed(2); }
      // (Over the tractor while it is alone, a little higher, clear of the trailer waiting behind; over the
      // middle of the two as drawn once they are one.)
      const overX = cab.x + ((box.x - cab.x) / 2) * (1 - gap), overY = cab.y + ((box.y - cab.y) / 2) * (1 - gap);
      // (On a phone, nearer its roof: there is little room between the screen and the card.)
      const over = iso(overX, overY, lay.phone ? 8 + 3 * gap : 16 + 4 * gap);
      // (On whole pixels of the screen's own, as the board is: the label's words, drawn once, are shown as drawn,
      // never resampled at a part of a pixel, which would make them pulse between crisp and soft as it moves.)
      const tagX = zooming ? (over.x + ox) * z : Math.round((over.x + ox) * z * dpr) / dpr, tagY = zooming ? (over.y + oy) * z : Math.round((over.y + oy) * z * dpr) / dpr;
      if (tag.current && (tagX !== e.tagX || tagY !== e.tagY)) {
        e.tagX = tagX; e.tagY = tagY;
        tag.current.style.transform = `translate(${tagX}px, ${tagY}px)`;
      }
      // The places' pins: each one cut by what is shown over the scene, by its edges, or by your truck and its
      // label passing under it, fades; and comes back once clear. (Your rig as a box on the screen for the
      // tractor and one for the trailer, from their corners at the road and at the roof, and its label's box.)
      onScreen(cab, CAB_SPAN, sx, sy, z, rigBoxes[0]);
      onScreen(box, BOX_SPAN, sx, sy, z, rigBoxes[1]);
      const lb = rigBoxes[2];
      lb[0] = tagX + ourBox[0] + sx; lb[1] = tagY + ourBox[1] + sy; lb[2] = tagX + ourBox[2] + sx; lb[3] = tagY + ourBox[3] + sy;
      for (const pn of pins) {
        const sl = pn.hid ? PIN_SLACK : 0;
        const x0 = pn.x0 + pn.px + sx, y0 = pn.y0 + pn.py + sy, x1 = pn.x1 + pn.px + sx, y1 = pn.y1 + pn.py + sy;
        let cut = x0 < sl || y0 < sl || x1 > w - sl || y1 > h - sl;
        for (let k = 0; k < covers.length && !cut; k++) {
          const c = covers[k];
          cut = x1 > c[0] - sl && x0 < c[2] + sl && y1 > c[1] - sl && y0 < c[3] + sl;
        }
        for (let k = 0; k < rigBoxes.length && !cut; k++) {
          const c = rigBoxes[k];
          cut = c[2] > c[0] && x1 > c[0] - sl && x0 < c[2] + sl && y1 > c[1] - sl && y0 < c[3] + sl;
        }
        if (cut !== pn.hid) { pn.hid = cut; pn.el.classList.toggle('is-hid', cut); }
      }
      // The depth of field is sharpest where the truck is.
      if (w3) { const ts = iso(cab.x, cab.y, 4); w3.focus(((ts.y + oy) * z + sy) / Math.max(1, lay.glH)); }
      // Your freight, and the forklift that loads and unloads it (miniature.ts: LOAD_JOBS): it works on the scene's
      // own clock while your truck stands there, as many trips as the scroll has it on (and back, scrolled back),
      // at a forklift's pace, or quicker (up to RUSH times, more when the scene is behind the page) when the scroll
      // would have your truck gone before it is done; your truck waits for it (see the follow above), and while it
      // waits the forklift works as fast as it may. With its freight moved, it drives back to its place at an easy
      // pace, your truck gone or not. Out of sight (or the scene still, or cut to), it is simply where the scroll
      // has it.
      const rush = RUSH * (1 + 1.5 * e.lag);
      for (const at of JOB_AT) {
        const job = LOAD_JOBS[at], js = jobs[at];
        const goal = job.trips[tripsAt(m, at)];
        const area = FREIGHT[at][1];
        const first = job.carry[0][0], last = job.carry[job.carry.length - 1][1];
        if (!e.lively || dip > 0.9 || scrub || js.snap || offScreen(area.x, area.y)) { js.t = goal; js.snap = false; }
        else if (goal !== js.t) {
          // (Freight still to move: forward, up to the last stack's; back, down to the first's.)
          const work = goal > js.t ? Math.max(0, last - js.t) : Math.max(0, js.t - first);
          let rate = work > 0 ? rush : 1.5;
          if (work > 0 && standsAt(m, at) && !e.held) {
            // (As quick as it must be to be done by the time the scene reaches where your rig leaves, at its pace
            // now; at its own pace while the page is still.)
            const [l0, l1] = JOB_LEAVES[at], left = e.v > 0 ? l1 - e.u : e.v < 0 ? e.u - l0 : Infinity;
            rate = Math.min(rush, Math.max(1, work / Math.max(0.15, left / Math.max(1, Math.abs(e.v)))));
          }
          js.t = goal > js.t ? Math.min(goal, js.t + dt * rate) : Math.max(goal, js.t - dt * rate);
        }
        // (Your rig left without waiting any longer, HOLD_MAX: the freight is where it belongs, at once.)
        if (e.forced === at) {
          js.t = e.v >= 0 ? Math.min(goal, Math.max(js.t, last)) : Math.max(goal, Math.min(js.t, first));
          e.forced = null;
        }
        loaderInto(at, js.t, lifter, stackAt);
        if (!mv) continue;
        mv.loaders[at].place(lifter.x, lifter.y, lifter.yaw);
        mv.loaders[at].part('load', false);
        mv.freight[at].forEach((k, i) => {
          const b = i * 5;
          k.place(stackAt[b], stackAt[b + 1], stackAt[b + 2], stackAt[b + 3]);
          k.show(stackAt[b + 4] > 0);
        });
      }
      // What the label says: the pallets the forklift has put aboard (or taken off) so far, counted on and off one at
      // a time.
      // (Your rig does not leave until the count is done and has been read for a moment, BEAT: until then it says
      // what it is counting, the last pallet too.)
      const pallets = aboardOf(m);
      if (!e.lively || dip > 0.9 || scrub || !dt) e.aboard = pallets;
      else if (e.aboard !== pallets) {
        const step = Math.max(e.held ? COUNT * 2 : COUNT, Math.abs(pallets - e.aboard) * 3) * dt;
        e.aboard = Math.abs(pallets - e.aboard) <= step ? pallets : e.aboard + Math.sign(pallets - e.aboard) * step;
      }
      e.counted = e.aboard === pallets ? e.counted + dt : 0;
      const shown = pallets > e.aboard ? Math.floor(e.aboard) : Math.ceil(e.aboard);
      const says = tagOf(m, shown, e.held || shown !== aboardAt(m));
      if (label && says !== e.tag) {
        e.tag = says;
        label.nodeValue = says;
        // (Every number in it as wide as the largest it reaches in this phase: tabular figures are all one width.)
        const most = Math.max(String(PALLETS).length, ...(says.match(/\d+/g) ?? ['']).map((d) => d.length));
        const widest = /\d/.test(says) ? says.replace(/\d+/g, () => '0'.repeat(most)) : '';
        if (room && widest !== roomFor) { roomFor = widest; room.textContent = widest; }
      }

      // Exhaust from the stacks (rig.ts), on the scene's own time.
      let smoking = false;
      if (exhaust) {
        if (e.lively && dip < 0.9) smoking = exhaust.step(cab, dt, lightsDark, true, m.coupled ? box : undefined);
        else exhaust.clear();
      }

      // The world's own life (only what is in sight is touched).
      const c = e.clock;
      if (mv) {
        const m3 = mv;
        // (Where the journey is, for what happens at its steps: world3d/story.ts.)
        if (w3) w3.life.story(e.u, pose.tractor.x, pose.tractor.y, pose.tractor.yaw);
        FORKLIFTS.forEach((sh, i) => {
          shuttleInto(sh, c, walk);
          // Facing the trailer on the way out, reversing back for the next.
          m3.lifts[i].place(walk.x, walk.y, walk.face);
          m3.lifts[i].part('load', false);
          // (Its load taken up and set down over a moment as it stands at either end: forkLoadAt.)
          const load = e.lively ? forkLoadAt(sh, c) : walk.out ? 1 : 0;
          m3.liftLoads[i].place(walk.x, walk.y, walk.face);
          m3.liftLoads[i].fade(load);
          m3.liftLoads[i].show(load > 0.001);
        });
        WALKERS.forEach((sh, i) => {
          shuttleInto(sh, c, walk);
          // (A step's lift, as much as it is walking: none while it stands.)
          const stride = e.lively ? 0.07 * Math.min(1, walk.speed / 1.4) * (0.5 - 0.5 * Math.cos((walk.walked / 0.75) * Math.PI * 2)) : 0;
          m3.people[i].place(walk.x, walk.y, walk.yaw, stride);
        });
        FERRIES.forEach((sh, i) => {
          shuttleInto(sh, c, walk);
          // (Rolling and pitching a little on the swell, a hair lower in the water so that its hull never lifts
          // clear of it as it rolls.)
          const swell = e.lively ? 1 : 0;
          m3.boats[i].place(walk.x, walk.y, walk.yaw, swell * -0.1, swell * 0.016 * Math.sin(c * 0.9 + i * 2.1), swell * 0.035 * Math.sin(c * 1.3 + i));
        });
        const tr = trainAt(c);
        m3.train.place(tr.x, RAIL_Y, 0);
        const trainOn = tr.fade > 0 ? 1 : 0;
        if (trainOn !== trainShown && (trainShown < 0 || (offScreen(tr.x, RAIL_Y) && offScreen(tr.x - TRAIN_LONG, RAIL_Y)))) {
          trainShown = trainOn;
          m3.train.fade(1);
          m3.train.show(trainOn > 0);
        }
        // (The rotors face the viewer's way, across the line of sight.)
        m3.rotors.forEach((r, i) => {
          const t = world?.turbines[i];
          if (!t) return;
          r.place(t.x, t.y, Math.PI / 4);
          r.spin(((c * 70 + i * 40) * Math.PI) / 180);
        });
        CLOUDS.forEach((_, i) => {
          const p = cloudAt(i, c);
          m3.clouds[i].place(p.x, p.y, 0);
          m3.clouds[i].fade(0.82);
        });
        // Drawn: every frame while anything moves. Behind the page's opening, where the world is all but
        // covered, every other frame; and on a screen quicker than 60 a second, with the camera still and only
        // the world's own life moving, every other frame too. With nothing moving (reduced motion), only when
        // something has changed.
        tick60++;
        const changed = stale || smoking || glView.tx !== drawn.tx || glView.ty !== drawn.ty || glView.w !== drawn.w || glView.h !== drawn.h || glView.z !== drawn.z || glView.dpr !== drawn.dpr;
        const halve = (layered && behind > 0.6) || (rest && e.beat < 11);
        // (On the lightest tier, for a computer that cannot keep up, at most 30 drawings a second, moving or not:
        // steady rather than uneven. quality.ts: light.)
        const due = w3?.quality !== 'light' || now - lightAt >= 1000 / 30 - 4;
        // (At rest for a change of theme, its time stopped: nothing to draw again.)
        const still = dt === 0 && e.clock === drawnClock;
        // (The quality governor is told how many of the screen's refreshes this frame stands for.)
        e.skipped++;
        if (e.lively && !still ? due && (!halve || tick60 % 2 === 0 || (changed && !rest)) : changed) { glView.every = e.skipped; e.skipped = 0; lightAt = now; draw(); }
      }

      if (meterEl) run.work += performance.now() - began;
      // (With the world kept still, the loop runs only a moment after something has changed: the page scrolled
      // or resized, the theme, the words of a step settling. Nothing else can move.)
      if (e.visible && (e.lively || now < awake || now < lay.until)) frame = window.requestAnimationFrame(tick);
    };
    // (Something changed: the loop runs a moment, if it was resting.)
    function poke() {
      awake = performance.now() + 1000;
      if (e.visible && !frame) frame = window.requestAnimationFrame(tick);
    }

    // (Coming back on screen, the scene is where the page is: nothing is driven or cut to out of sight.)
    const start = () => { if (!frame) { e.last = 0; e.u = e.want; e.v = 0; e.cut = null; scrolled = true; lay.fresh = true; jobs.pickup.snap = jobs.drop.snap = true; frame = window.requestAnimationFrame(tick); } };
    const stopLoop = () => { if (frame) window.cancelAnimationFrame(frame); frame = 0; };
    const seen = new IntersectionObserver(([entry]) => {
      e.visible = entry.isIntersecting;
      if (e.visible) start();
      else stopLoop();
    });
    seen.observe(st);
    // Far off the screen (the page read on past the world by more than a screen: the questions), the world
    // lets go of its picture's layers and shadow map, most of what it holds on the graphics card (world3d/scene.ts:
    // away); coming within a screen again, it makes them again before it is next drawn.
    const near = new IntersectionObserver(([entry]) => { w3?.away(!entry.isIntersecting); }, { rootMargin: '100% 0px' });
    near.observe(st);
    start();
    return () => { document.documentElement.removeAttribute('data-journey'); seen.disconnect(); near.disconnect(); stopLoop(); lightsOn.current = null; inkPrelude(null); window.clearTimeout(restGuard); lights?.dispose(); aside.disconnect(); inkWatch?.disconnect(); window.removeEventListener('click', onPress, true); window.removeEventListener('scroll', onScroll); sized.disconnect(); centred.disconnect(); gone = true; themeWatch.disconnect(); glCanvas?.removeEventListener('webglcontextlost', onLost); glCanvas?.removeEventListener('webglcontextrestored', build); w3?.dispose(); };
  }, [plan, scale, opened]);

  const onKeys = (ev: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: STOPS - 1 };
    if (!(ev.key in keys)) return;
    ev.preventDefault();
    goTo(stop === STOPS - 1 && ev.key === 'ArrowRight' ? 1 : keys[ev.key]);
  };

  const step = stop - 1; // -1 on the opening
  const at = (x: number, y: number, z: number) => {
    const p = iso(x, y, z);
    return `translate(${((p.x - plan.minX) * scale).toFixed(0)}px, ${((p.y - plan.minY) * scale).toFixed(0)}px)`;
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
        <div className="jw-board" ref={board} style={{ width: Math.round(plan.width * scale), height: Math.round(plan.height * scale) }}>
          <div className="jw-places" ref={places} aria-hidden="true">
            <span className="jw-place jw-ours" ref={tag}>
              <span className="jw-pin">
                <svg className="jw-rig" viewBox="0 0 184 151" aria-hidden="true"><path d={BIG_ARROW} /><path className="jw-rig-cab" d={SMALL_ARROW} /></svg>
                <b className="jw-say"><span>Your truck</span><span className="jw-say-room" aria-hidden="true" /></b>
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
        <div className={`jw-cover${shown && ready ? ' is-gone' : ''}`} ref={cover} aria-hidden="true">
          <i className="jw-cover-still" /><i className="jw-cover-still" /><i className="jw-cover-dim" ref={coverDim} />
        </div>
        {lead && <canvas className="jw-lights" ref={lightsEl} aria-hidden="true" />}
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

          {/* Kyngpyn itself, live on demo data, on glass (live/). */}
          <div className="jw-screens" ref={screens}>
            <LiveScreens panels={PANELS} panel={panel} stop={stop} goTo={goTo} reduced={reduced} />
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
