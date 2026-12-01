import { useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ALSO, AUDIENCES, BOARD_KPIS, BOARD_LOADS, CONTACT_EMAIL, FACTS, FAQS, FEATURES, HERO, INCLUDED, JOURNEY, PRICING, TRIAL,
} from '../../data/site';
import { LOGIN_REQUIRED } from '../../lib/account';
import { applyTheme, getTheme, type Theme } from '../../lib/theme';
import { placeRow, rowStarts, rowVisible, sectionAt, type Bend } from './flythroughPath';
import { aheadFor, bandsOf, drawGround, type Band, type Camera, type LineLook } from './groundLines';
import { introLength } from './introTimeline';
import { TruckIntro } from './TruckIntro';
import { Roadside } from './Roadside';
import { OPEN_APP, salesHref, trialHref } from './links';
import '../../styles/flythrough.css';

// The marketing page as a 3D flythrough. The whole page lies on one long
// sheet on the ground, tilted away from the reader; ahead it bends up to
// face the camera. The page reads the way a page does: its top is furthest
// away, up the bend, and what comes next is nearer, below the bottom of the
// screen. Scrolling carries the sheet away from the reader, so new rows come
// in from the bottom of the screen and what has been read goes up the bend
// and off the top. Each section has its own colour band
// and a big extruded title standing on the sheet, cards float above it with
// their shadows on the sheet, labels in the margins point at what matters,
// and the ground either side is a city: towers and lots (Roadside.tsx)
// between streets that light runs along (groundLines.ts).
//
// The way in (TruckIntro.tsx) lies over the page for the first stretch of
// scrolling: a cover, a window that opens in it onto a truck's grille, the
// truck's lamps coming on, and their light spreading until it is the page's
// own background. The page itself stays still until that is over.
//
// The page is real HTML, so it can be read, clicked and found by a screen
// reader in order. The flat page (LandingPage.tsx) is one click away, and is
// what people with "reduce motion" switched on get.
//
// How it works: every row of the page is a block of ordinary HTML. Each
// frame, flythroughPath.ts works out where each row sits on the sheet for
// how far the page has been carried, and the row is moved there with a CSS
// 3D transform. (flythroughPath.ts measures along the sheet away from the
// camera, and the page runs towards it, so the page's distances are handed
// over negated.) Nothing on the page is re-rendered while scrolling. The
// sheet's own colour, its edges and the lines on the ground are drawn on a
// canvas behind the rows (groundLines.ts), so they curve smoothly where the
// rows, being flat panels, would show corners.

type Tone = 'blue' | 'violet';

interface Section {
  id: string;
  label: string;
  // The extruded title that stands at the start of the section.
  word: string;
  tone: Tone;
}

const SECTIONS: Section[] = [
  { id: 'top', label: 'Overview', word: 'RunTruck', tone: 'blue' },
  { id: 'journey', label: 'How it works', word: 'Booked → Paid', tone: 'blue' },
  { id: 'product', label: 'Product', word: 'The office', tone: 'violet' },
  { id: 'numbers', label: 'In numbers', word: 'One record', tone: 'violet' },
  { id: 'who', label: 'Who it is for', word: 'Your fleet', tone: 'blue' },
  { id: 'pricing', label: 'Pricing', word: `${PRICING[0].price} a truck`, tone: 'blue' },
  { id: 'faq', label: 'Questions', word: 'Straight answers', tone: 'violet' },
  { id: 'start', label: 'Get started', word: 'Roll out', tone: 'blue' },
];
const sectionIndex = (id: string) => SECTIONS.findIndex((s) => s.id === id);

// — the camera —

interface View {
  narrow: boolean;
  // How wide the coloured strip is, how wide the column of content on it,
  // and how much strip is left over each side of that column.
  stripW: number;
  content: number;
  gutter: number;
  margin: number;
  tilt: number;
  perspective: number;
  // Where the camera's spot on the ground sits on screen, from the top.
  base: number;
  // The eye height on screen (perspective origin), as a share of the height.
  eye: number;
  bend: Bend;
  behind: number;
  ahead: number;
  // How far ahead of the camera a section's start has to have gone for it
  // to be the one being read.
  focus: number;
  // Where the page's top is to begin with, this far ahead of the camera.
  // Once the rows are measured it is set so that the page's title stands in
  // the middle of the screen.
  lead: number;
  // How far ahead a section's start is put when flying to it.
  settle: number;
  // How far ahead the page's end stops when scrolled all the way.
  rest: number;
}

const DEG = Math.PI / 180;

function viewFor(w: number, h: number): View {
  const narrow = w < 760;
  const content = narrow ? Math.round(w * 0.92) : Math.round(Math.min(1180, Math.max(700, w * 0.66)));
  // The strip reaches one street (240px) beyond the content each side, or as
  // far as the screen is wide if that is less.
  const gutter = narrow ? 0 : Math.round(Math.min(240, Math.max(0, (w - content) / 2)));
  const stripW = content + gutter * 2;
  // The ground either side is wide enough to reach the screen's edges even
  // far down the road, where everything is drawn smaller.
  const margin = narrow ? 0 : 1400;
  const tilt = (narrow ? 58 : 64) * DEG;
  // How far ahead the sheet stays flat before it bends up.
  const flat = h * (narrow ? 1.3 : 1.45);
  return {
    narrow, stripW, content, gutter, margin, tilt,
    perspective: narrow ? 800 : 1000,
    base: h * 1.04,
    eye: narrow ? 0.24 : 0.2,
    bend: { flat, radius: h * 0.6, angle: tilt },
    behind: h * 1.2,
    ahead: h * 5,
    focus: flat * 0.85,
    lead: flat + h * 0.6 * tilt * 0.7,
    settle: flat,
    rest: h * 0.3,
  };
}

// — the pieces drawn on the sheet —

// A title standing up on the sheet, extruded: the letters are stacked in
// layers, each a step further back.
const DEPTH = 12;
function Standing({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`ft-stand ${className}`} aria-hidden="true">
      {Array.from({ length: DEPTH }, (_, i) => (
        <span key={i} className="ft-stand-layer" style={{ '--z': DEPTH - i } as CSSProperties}>{text}</span>
      ))}
      <span className="ft-stand-face">{text}</span>
    </div>
  );
}

// A label in the margin with a line to what it points at on the strip.
function Callout({ side, top, reach = 60, children }: { side: 'left' | 'right'; top: number | string; reach?: number; children: ReactNode }) {
  return (
    <div className={`ft-callout is-${side}`} style={{ top, '--reach': `${reach}px` } as CSSProperties} aria-hidden="true">
      <span className="ft-callout-label">{children}</span>
      <span className="ft-callout-line" />
    </div>
  );
}

// Something that floats above the sheet with its shadow on the sheet.
function Float({ lift = 26, className = '', children }: { lift?: number; className?: string; children: ReactNode }) {
  return (
    <div className={`ft-float ${className}`} style={{ '--lift': `${lift}px` } as CSSProperties}>
      <div className="ft-float-in">{children}</div>
    </div>
  );
}

interface Row {
  section: number;
  key: string;
  node: ReactNode;
}

// The section's opening row: its number and name on the sheet, and its
// title standing up behind them.
function opening(section: number): Row {
  const s = SECTIONS[section];
  return {
    section, key: `${s.id}-title`,
    node: (
      <div className="ft-opening">
        <Standing text={s.word} />
        <p className="ft-kicker"><span>{String(section + 1).padStart(2, '0')}</span>{s.label}</p>
      </div>
    ),
  };
}

function rowsOf(): Row[] {
  const s = sectionIndex;
  const pairs = [JOURNEY.slice(0, 2), JOURNEY.slice(2, 4), JOURNEY.slice(4, 6)];
  const featureRows = [FEATURES.slice(0, 3), FEATURES.slice(3, 6), FEATURES.slice(6, 9)];
  const featureCallouts: [string, string][] = [
    ['Appointment windows on every stop', 'Deadhead and empty time'],
    ['CDL and medical card dates', 'Batches for factoring'],
    ['Pay by mile, percentage or flat', 'Driver qualification files'],
  ];
  return [
    // — overview —
    { ...opening(s('top')), node: (
      <div className="ft-opening is-first">
        <Standing text={SECTIONS[0].word} className="is-big" />
        <p className="ft-kicker"><span>01</span>{HERO.eyebrow}</p>
      </div>
    ) },
    {
      section: s('top'), key: 'hero',
      node: (
        <div className="ft-pad ft-hero">
          <h1>{HERO.title.map((t) => (t.accent ? <em key={t.text}>{t.text}</em> : t.text))}</h1>
          <p className="ft-lede">{HERO.lede}</p>
          <div className="ft-cta">
            <a href={trialHref} className="ft-btn is-solid">Start your {TRIAL}</a>
            <a href="#journey" className="ft-btn">See how it works</a>
          </div>
          <ul className="ft-ticks">{HERO.facts.map((f) => <li key={f}>{f}</li>)}</ul>
          <Callout side="left" top="22%">One record per load</Callout>
          <Callout side="right" top="62%">{HERO.facts[2]}</Callout>
        </div>
      ),
    },
    {
      section: s('top'), key: 'board',
      node: (
        <div className="ft-pad">
          <Float lift={34}>
            <div className="ft-board">
              <div className="ft-board-bar"><span /><span /><span /><em>RunTruck · Loads</em></div>
              <div className="ft-board-kpis">
                {BOARD_KPIS.map((k) => <div key={k.label}><small>{k.label}</small><strong>{k.value}</strong></div>)}
              </div>
              <div className="ft-board-table" role="table" aria-label="Sample loads">
                <div className="ft-board-row is-head" role="row"><span role="columnheader">Load</span><span role="columnheader">Route</span><span role="columnheader">Driver</span><span role="columnheader">Rate</span><span role="columnheader">Status</span></div>
                {BOARD_LOADS.map((l) => (
                  <div key={l.id} className="ft-board-row" role="row">
                    <span role="cell"><strong>{l.id}</strong></span><span role="cell">{l.route}</span><span role="cell">{l.driver}</span><span role="cell">{l.rate}</span>
                    <span role="cell"><i className={`ui-chip ui-chip-${l.chip}`}>{l.status}</i></span>
                  </div>
                ))}
              </div>
            </div>
          </Float>
          <Callout side="left" top="38%" reach={90}>The live load board</Callout>
          <Callout side="right" top="20%" reach={90}>Revenue and rate per mile</Callout>
        </div>
      ),
    },

    // — how it works —
    opening(s('journey')),
    {
      section: s('journey'), key: 'route',
      node: (
        <div className="ft-pad ft-route">
          <h2>One load, from the rate con to the pay run.</h2>
          <div className="ft-route-map">
            <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
              <path d="M70 250 C 200 250, 210 120, 330 140 S 470 260, 560 200 S 700 60, 800 110 S 930 230, 940 120" />
            </svg>
            {JOURNEY.map((j, i) => (
              <div key={j.key} className="ft-pin" style={{ left: `${[7, 31, 52, 71, 83, 94][i]}%`, top: `${[83, 47, 64, 45, 40, 40][i]}%`, '--post': `${30 + (i % 3) * 18}px` } as CSSProperties}>
                <span className="ft-pin-post" />
                <span className={`ft-pin-sign is-${j.chip}`}>{j.status}</span>
              </div>
            ))}
          </div>
          <Callout side="left" top="70%">Booked</Callout>
          <Callout side="right" top="40%">Paid</Callout>
        </div>
      ),
    },
    ...pairs.map((pair, r): Row => ({
      section: s('journey'), key: `steps-${r}`,
      node: (
        <div className="ft-pad ft-grid-2">
          {pair.map((j) => (
            <Float key={j.key} lift={22}>
              <article className="ft-card">
                <span className={`ui-chip ui-chip-${j.chip}`}>{j.status}</span>
                <h3>{j.title}</h3>
                <p>{j.body}</p>
              </article>
            </Float>
          ))}
          <Callout side="left" top="45%" reach={40}>{`${String(r * 2 + 1).padStart(2, '0')} · ${pair[0].status}`}</Callout>
          <Callout side="right" top="45%" reach={40}>{`${String(r * 2 + 2).padStart(2, '0')} · ${pair[1].status}`}</Callout>
        </div>
      ),
    })),

    // — product —
    opening(s('product')),
    {
      section: s('product'), key: 'product-head',
      node: <div className="ft-pad ft-head"><h2>Everything the office runs on, in one place.</h2></div>,
    },
    ...featureRows.map((row, r): Row => ({
      section: s('product'), key: `features-${r}`,
      node: (
        <div className="ft-pad ft-grid-3">
          {row.map((f, i) => (
            <Float key={f.title} lift={18 + i * 6}>
              <article className="ft-card">
                <span className="ft-card-no">{String(r * 3 + i + 1).padStart(2, '0')}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            </Float>
          ))}
          <Callout side="left" top="40%" reach={70}>{featureCallouts[r][0]}</Callout>
          <Callout side="right" top="55%" reach={70}>{featureCallouts[r][1]}</Callout>
        </div>
      ),
    })),
    {
      section: s('product'), key: 'also',
      node: <div className="ft-pad"><ul className="ft-pills">{ALSO.map((a) => <li key={a}>{a}</li>)}</ul></div>,
    },

    // — in numbers —
    opening(s('numbers')),
    {
      section: s('numbers'), key: 'facts',
      node: (
        <div className="ft-pad ft-facts">
          {FACTS.map((f) => (
            <div key={f.label} className="ft-fact">
              <Standing text={f.value} className="is-number" />
              <p>{f.label}</p>
            </div>
          ))}
        </div>
      ),
    },

    // — who it is for —
    opening(s('who')),
    {
      section: s('who'), key: 'who',
      node: (
        <div className="ft-pad">
          <h2>Built for the people who move freight.</h2>
          <div className="ft-grid-2">
            {AUDIENCES.map((a, i) => (
              <Float key={a.name} lift={16 + (i % 2) * 10}>
                <article className="ft-card"><h3>{a.name}</h3><p>{a.body}</p></article>
              </Float>
            ))}
          </div>
          <Callout side="left" top="38%">{AUDIENCES[0].name}</Callout>
          <Callout side="right" top="72%">{AUDIENCES[3].name}</Callout>
        </div>
      ),
    },

    // — pricing —
    opening(s('pricing')),
    {
      section: s('pricing'), key: 'plans',
      node: (
        <div className="ft-pad">
          <h2>One price per truck. Nothing held back.</h2>
          <div className="ft-grid-3">
            {PRICING.map((p) => (
              <Float key={p.name} lift={p.featured ? 26 : 14}>
                <article className={`ft-card ft-plan${p.featured ? ' is-featured' : ''}`}>
                  <div className="ft-plan-head"><h3>{p.name}</h3><span>{p.fits}</span></div>
                  <div className="ft-price"><strong>{p.price}</strong><span>{p.unit}</span></div>
                  <p>{p.note}</p>
                  <a href={p.name === 'Enterprise' ? salesHref : trialHref} className={`ft-btn is-block${p.featured ? ' is-solid' : ' is-ink'}`}>{p.cta}</a>
                </article>
              </Float>
            ))}
          </div>
          <Callout side="left" top="58%" reach={70}>{INCLUDED[0]}</Callout>
          <Callout side="right" top="58%" reach={70}>No charge per user</Callout>
        </div>
      ),
    },
    {
      section: s('pricing'), key: 'included',
      node: <div className="ft-pad"><ul className="ft-pills">{INCLUDED.map((x) => <li key={x}>{x}</li>)}</ul></div>,
    },

    // — questions —
    opening(s('faq')),
    {
      section: s('faq'), key: 'faq',
      node: (
        <div className="ft-pad ft-faq">
          {FAQS.map((f) => (
            <details key={f.q} className="ft-card">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      ),
    },

    // — get started —
    opening(s('start')),
    {
      section: s('start'), key: 'start',
      node: (
        <div className="ft-pad ft-start">
          <h2>Run your next load on RunTruck.</h2>
          <p className="ft-lede">
            Tell us your company name and how many trucks you run. We set up your company, send your login, and your {TRIAL} begins.
          </p>
          <div className="ft-cta">
            {CONTACT_EMAIL && <a className="ft-btn is-solid" href={trialHref}>Start your {TRIAL}</a>}
            <Link className={`ft-btn${CONTACT_EMAIL ? '' : ' is-solid'}`} to="/login">
              {CONTACT_EMAIL ? OPEN_APP : LOGIN_REQUIRED ? 'Log in to your account' : 'Open RunTruck'}
            </Link>
          </div>
        </div>
      ),
    },
    {
      section: s('start'), key: 'footer',
      node: (
        <footer className="ft-pad ft-footer">
          <span className="ft-brand"><span className="ui-brand-mark" />RunTruck</span>
          <p>The transportation management system for trucking companies.</p>
          <small>© {new Date().getFullYear()} RunTruck</small>
        </footer>
      ),
    },
  ];
}

// Short rows, which get less beside them.
const SLIM = new Set(['product-head', 'also', 'included', 'footer']);

// — the page —

// How quickly the camera catches up with the scroll position, each frame.
const EASE = 0.12;

export function Flythrough({ onFlat }: { onFlat: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const linesRef = useRef<HTMLCanvasElement>(null);
  const rowEls = useRef<(HTMLDivElement | null)[]>([]);
  // What the scroll effect measured, kept for the click and focus handlers.
  const geo = useRef({ starts: [] as number[], sectionStarts: [] as number[], view: viewFor(1280, 800), target: 0, intro: 0 });
  const [rows] = useState(rowsOf);
  const [active, setActive] = useState(0);
  const [moved, setMoved] = useState(false);
  // Whether the truck is still over the page.
  const [entering, setEntering] = useState(true);
  const [theme, setTheme] = useState<Theme>(() => getTheme());

  useLayoutEffect(() => {
    const root = rootRef.current;
    const world = worldRef.current;
    if (!root || !world) return;
    const els = rowEls.current.slice(0, rows.length);
    const firstRow = SECTIONS.map((_, i) => rows.findIndex((r) => r.section === i));
    let heights: number[] = [];
    let starts: number[] = [];
    let sectionStarts: number[] = [];
    let view = viewFor(window.innerWidth, window.innerHeight);
    let at = Number.NaN;
    let target = 0;
    let frame = 0;
    let shown = -1;
    // How much scrolling the way in takes, before the page starts to move.
    let intro = 0;
    // The ground (the strip's colour and edges, the streets and their
    // light), drawn on a canvas behind the rows. The light keeps moving, so
    // it is drawn every frame; for someone who has asked for less motion
    // there is no light, and it is drawn only when the camera moves.
    const canvas = linesRef.current;
    const ctx = canvas?.getContext('2d') ?? null;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cam: Camera = { width: 0, height: 0, base: 0, eye: 0, tilt: 0, perspective: 1 };
    let look: LineLook = { colour: '#000', street: 0.17, across: 0.07, tick: 0.26, light: '31, 51, 255' };
    let tones = { blue: '#1f33ff', violet: '#6d28d9' };
    let bands: Band[] = [];
    // Where the rows meet, measured away from the camera: the page's end
    // first and its top (0) last.
    let away: number[] = [];
    let glowing = 0;
    const ground = (seconds: number | null) => {
      if (!ctx || Number.isNaN(at)) return;
      drawGround(ctx, {
        at: -at, half: view.stripW / 2, margin: view.margin, bend: view.bend, behind: view.behind, ahead: view.ahead, bands, starts: away, sides: !view.narrow,
      }, cam, look, seconds);
    };
    // With the canvas there, the rows leave the strip's colour to it.
    if (ctx) root.classList.add('has-ground');

    // Puts every row where it belongs for the camera's position.
    const draw = () => {
      els.forEach((el, i) => {
        if (!el) return;
        const start = starts[i];
        const end = starts[i + 1];
        // The row's end is its near edge and its start its far one.
        if (!rowVisible(-end, -start, -at, view.behind, view.ahead)) {
          if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
          return;
        }
        const h = heights[i] || 1;
        const p = placeRow(-end, -start, -at, view.bend);
        el.style.visibility = 'visible';
        el.style.transform = `translate3d(0, ${(-p.near.ahead - h).toFixed(2)}px, ${p.near.up.toFixed(2)}px) rotateX(${(-p.tilt).toFixed(4)}rad) scaleY(${(p.length / h).toFixed(4)})`;
        // What stands on the row turns to keep facing the camera.
        el.style.setProperty('--ft-up', `${(p.tilt - view.tilt).toFixed(4)}rad`);
      });
      if (still || document.hidden) ground(null);
      const now = sectionAt(sectionStarts, at, -view.focus);
      if (now !== shown) {
        shown = now;
        setActive(now);
      }
    };

    // Eases the camera towards where the scroll says it should be.
    const step = () => {
      const gap = target - at;
      at = Number.isNaN(at) || Math.abs(gap) < 0.4 ? target : at + gap * EASE;
      draw();
    };
    // Without the light there is nothing to draw between scrolls: frames are
    // asked for only while the camera is catching up.
    const tick = () => {
      frame = 0;
      step();
      if (at !== target) frame = window.requestAnimationFrame(tick);
    };
    // With the light, every frame moves the camera (if it has somewhere to
    // go) and then draws the ground, so the rows and the ground under them
    // never disagree about where the camera is.
    const glow = (now: number) => {
      if (at !== target) step();
      ground(now / 1000);
      glowing = window.requestAnimationFrame(glow);
    };

    const follow = () => {
      target = Math.max(0, window.scrollY - intro) + view.lead;
      geo.current.target = target;
      // A hidden tab gets no animation frames: jump straight there.
      if (document.hidden) {
        at = target;
        draw();
      } else if (still && !frame) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    // The lines take the page's text colour, and the strip the stylesheet's
    // two colours. The light is white by night and the strip's blue by day.
    const colour = () => {
      if (!canvas) return;
      const dark = document.documentElement.dataset.theme === 'dark';
      look = {
        colour: getComputedStyle(canvas).color,
        street: dark ? 0.2 : 0.17, across: dark ? 0.05 : 0.07, tick: dark ? 0.24 : 0.26,
        light: dark ? '255, 255, 255' : '31, 51, 255',
      };
      const set = getComputedStyle(root);
      tones = { blue: set.getPropertyValue('--ft-blue').trim() || tones.blue, violet: set.getPropertyValue('--ft-violet').trim() || tones.violet };
      away = starts.map((d) => -d).reverse();
      bands = bandsOf(away, rows.map((r) => tones[SECTIONS[r.section].tone]).reverse());
    };

    // Measures the screen and the rows, and makes the page as long as the
    // flight, so the browser's own scrolling drives it.
    const measure = () => {
      view = viewFor(window.innerWidth, window.innerHeight);
      intro = introLength(window.innerHeight);
      // The stage is the screen less any scrollbar: its middle is the road's.
      cam = { width: canvas?.clientWidth || window.innerWidth, height: canvas?.clientHeight || window.innerHeight, base: view.base, eye: view.eye, tilt: view.tilt, perspective: view.perspective };
      if (canvas && ctx) {
        const sharp = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(cam.width * sharp);
        canvas.height = Math.round(cam.height * sharp);
        ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      }
      root.style.setProperty('--ft-strip', `${view.stripW}px`);
      root.style.setProperty('--ft-content', `${view.content}px`);
      root.style.setProperty('--ft-gutter', `${view.gutter}px`);
      root.style.setProperty('--ft-margin', `${view.margin}px`);
      root.style.setProperty('--ft-perspective', `${view.perspective}px`);
      root.style.setProperty('--ft-eye', `${view.eye * 100}%`);
      world.style.top = `${view.base}px`;
      world.style.transform = `rotateX(${view.tilt}rad)`;
      heights = els.map((el) => el?.offsetHeight ?? 0);
      starts = rowStarts(heights);
      // The page opens with its title standing in the middle of the screen.
      const title = els[0]?.querySelector<HTMLElement>('.ft-stand');
      if (title) {
        const stands = aheadFor(cam.height / 2, title.offsetHeight / 2, cam);
        view.lead = Math.min(view.bend.flat, Math.max(cam.height * 0.2, stands)) + title.offsetTop + title.offsetHeight;
      }
      sectionStarts = firstRow.map((r) => starts[r] ?? 0);
      colour();
      // Far enough for the last row to reach the reading point.
      const span = Math.max(0, starts[starts.length - 1] + view.rest - view.lead);
      root.style.height = `${Math.round(intro + span + window.innerHeight)}px`;
      geo.current = { starts, sectionStarts, view, target, intro };
      follow();
    };

    const onScroll = () => {
      follow();
      if (window.scrollY > intro + 40) setMoved(true);
    };

    measure();
    if (!still) glowing = window.requestAnimationFrame(glow);
    // Day or night changes the lines' colour: draw them again.
    const themed = new MutationObserver(() => {
      colour();
      if (still || document.hidden) ground(null);
    });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    els.forEach((el) => el && resized?.observe(el));
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      resized?.disconnect();
      themed.disconnect();
      if (glowing) window.cancelAnimationFrame(glowing);
      root.classList.remove('has-ground');
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [rows]);

  // Scrolls so that the camera flies to a section.
  const flyTo = (id: string) => {
    const i = sectionIndex(id);
    if (i < 0) return;
    const { sectionStarts, view, intro } = geo.current;
    window.scrollTo({ top: intro + Math.max(0, (sectionStarts[i] ?? 0) + view.settle - view.lead), behavior: 'smooth' });
  };

  // Links to a place on this page fly there instead of jumping.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    const id = link.getAttribute('href')?.slice(1) ?? '';
    if (sectionIndex(id) < 0) return;
    e.preventDefault();
    flyTo(id);
  };

  // Tabbing to a link or button on the sheet flies to its row.
  const onFocus = (e: FocusEvent<HTMLElement>) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (!row) return;
    const { starts, view, target, intro } = geo.current;
    const want = (starts[Number(row.dataset.row)] ?? 0) + view.settle * 0.8;
    if (Math.abs(target - want) > view.settle * 0.35) window.scrollTo({ top: intro + Math.max(0, want - view.lead) });
  };

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  return (
    <div className={`ft${entering ? ' is-entering' : ''}`} ref={rootRef} onClick={onClick}>
      <TruckIntro onActive={setEntering} />
      <main className="ft-stage" onFocus={onFocus}>
        <canvas className="ft-lines" ref={linesRef} aria-hidden="true" />
        <div className="ft-world" ref={worldRef}>
          {rows.map((row, i) => (
            <div
              key={row.key}
              id={rows.findIndex((r) => r.section === row.section) === i ? SECTIONS[row.section].id : undefined}
              data-row={i}
              className={`ft-row is-${SECTIONS[row.section].tone}`}
              ref={(el) => { rowEls.current[i] = el; }}
            >
              <div className="ft-strip">{row.node}</div>
              <Roadside row={i} dense={!SLIM.has(row.key)} />
            </div>
          ))}
        </div>
      </main>

      <header className="ft-top">
        <a className="ft-brand" href="#top"><span className="ui-brand-mark" />RunTruck</a>
        <nav aria-label="Sections">
          <a href="#journey">How it works</a>
          <a href="#product">Product</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button type="button" className="ft-icon" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode'} title={theme === 'dark' ? 'Day mode' : 'Night mode'}>
          {theme === 'dark' ? '☀' : '☾'}
        </button>
        <Link className="ft-btn is-ghost" to="/login">{OPEN_APP}</Link>
        <a className="ft-btn is-solid" href={trialHref}>Start free trial</a>
      </header>

      <nav className="ft-index" aria-label="Page sections">
        <ol>
          {SECTIONS.map((s, i) => (
            <li key={s.id} className={i === active ? 'is-on' : i < active ? 'is-past' : undefined}>
              <a href={`#${s.id}`} aria-current={i === active ? 'true' : undefined}>
                <span>{String(i + 1).padStart(2, '0')}</span>{s.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="ft-corner">
        <button type="button" className="ft-icon is-labelled" onClick={onFlat}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h9" /></svg>
          Flat page
        </button>
      </div>
      <p className={`ft-hint${moved ? ' is-gone' : ''}`} aria-hidden="true">Scroll to drive through</p>
    </div>
  );
}
