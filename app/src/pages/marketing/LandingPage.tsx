import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ALSO, AUDIENCES, CONTACT_EMAIL, FACTS, FAQS, FEATURES, HERO, INCLUDED, INTRO_WORDS, JOURNEY, PRICING, TRIAL,
} from '../../data/site';
import { LOGIN_REQUIRED } from '../../lib/account';
import { prefersReducedMotion, useReveal } from '../../lib/scrollFx';
import { applyTheme, getTheme, type Theme } from '../../lib/theme';
import { OPEN_APP, salesHref, trialHref } from './links';
import { RoadScene } from './RoadScene';
import { landingTextures } from './textures';
import '../../styles/landing.css';

// The public marketing page ('/').
//
// It opens with a clip-path reveal: the page starts as plain paper with three
// words on it; a thin line opens in the middle, widens into a tall window
// onto a rig driving down a desert road, and the window grows until the road
// fills the screen and the page appears over it. Any click, key or scroll
// skips straight to the end, it plays once per visit, people with "reduce
// motion" switched on never see it, and the footer can play it again.
//
// Below the road, each section's panels open the same way (a line that
// widens) as they scroll into view. What the page says lives in
// data/site.ts; the truck and the road are RustTruck.tsx and RoadScene.tsx;
// the styles are styles/landing.css.

// The intro's steps: paper, a line, a window, the full screen, done.
type Phase = 0 | 1 | 2 | 3 | 4;
const STEPS: [number, Phase][] = [[450, 1], [1200, 2], [2150, 3], [3150, 4]];
const SEEN_KEY = 'runtruck-intro-seen';

function seenThisVisit(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage blocked: it plays again next time, which is harmless.
  }
}

const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

// The reader's own time, like a dispatcher's clock, kept to the minute.
function useClock(): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 20_000);
    return () => window.clearInterval(t);
  }, []);
  return timeFormat.format(now);
}

// Each item comes in a moment after the one before.
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

export function LandingPage() {
  const root = useReveal<HTMLDivElement>();
  const [phase, setPhase] = useState<Phase>(() => (prefersReducedMotion() || seenThisVisit() ? 4 : 0));
  const playing = phase < 4;
  const [theme, setTheme] = useState<Theme>(() => getTheme());
  const [solid, setSolid] = useState(false);
  const clock = useClock();
  const [textures] = useState(landingTextures);
  const [canReplay] = useState(() => !prefersReducedMotion());

  // Plays the intro: holds the page still, steps through the reveal, and
  // gives up the moment the reader does anything.
  useEffect(() => {
    if (!playing) return;
    markSeen();
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    const timers = STEPS.map(([ms, p]) => window.setTimeout(() => setPhase(p), ms));
    const skip = () => setPhase(4);
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) skip();
    };
    window.addEventListener('wheel', skip, { passive: true });
    window.addEventListener('touchstart', skip, { passive: true });
    window.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', onKey);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('wheel', skip);
      window.removeEventListener('touchstart', skip);
      window.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', onKey);
      html.style.overflow = overflow;
    };
  }, [playing]);

  // The top bar gets a solid background once the road is scrolled past.
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > window.innerHeight * 0.75);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  const replay = () => {
    window.scrollTo(0, 0);
    setPhase(0);
  };

  return (
    <div className={`rd${playing ? ' is-intro' : ''}`} ref={root} style={textures as CSSProperties}>
      <header className={`rd-top${solid ? ' is-solid' : ''}`}>
        <a className="rd-brand" href="#top"><span className="rd-mark" aria-hidden="true" />RunTruck</a>
        <nav aria-label="Sections">
          <a href="#journey">How it works</a>
          <a href="#product">Product</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <span className="rd-clock">{clock}</span>
        <button type="button" className="rd-icon" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode'}>
          {theme === 'dark' ? '☀' : '☾'}
        </button>
        <Link className="rd-btn is-ghost" to="/login">{OPEN_APP}</Link>
        <a className="rd-btn is-rust" href={trialHref}>Start free trial</a>
      </header>

      <main id="top">
        {/* — the road, revealed — */}
        <section className={`rd-hero is-p${phase}`} aria-label="RunTruck">
          <div className="rd-paper" aria-hidden="true">
            <span className="rd-word is-1">{INTRO_WORDS[0]}</span>
            <span className="rd-word is-2">{INTRO_WORDS[1]}</span>
            <span className="rd-word is-3">{INTRO_WORDS[2]}</span>
            <span className="rd-tag is-1">Est. 2026</span>
            <span className="rd-tag is-2">L-40218 · Fresno, CA → Reno, NV</span>
            <span className="rd-tag is-3">RunTruck TMS</span>
            <span className="rd-tag is-4">{clock}</span>
            <span className="rd-tag is-5 rd-odo">ODO </span>
          </div>

          <RoadScene className="rd-reveal" />

          <div className="rd-hero-ui">
            <div className="rd-hero-head">
              <p className="rd-eyebrow rd-in" style={nth(0)}>{HERO.eyebrow}</p>
              <h1 className="rd-worn rd-in" style={nth(1)}>{HERO.title}</h1>
              <ul className="rd-pills rd-in" style={nth(3)} aria-label="What is in RunTruck">
                {FEATURES.map((f) => <li key={f.title}>{f.title}</li>)}
              </ul>
            </div>
            <div className="rd-hero-side rd-in" style={nth(2)}>
              <p>{HERO.lede}</p>
              <div className="rd-cta">
                <a className="rd-btn is-rust is-lg" href={trialHref}>Start your {TRIAL}</a>
                <a className="rd-btn is-glass is-lg" href="#journey">See how it works</a>
              </div>
              <ul className="rd-checks">
                {HERO.facts.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </div>
          </div>

          {playing && (
            <button type="button" className="rd-skip" onClick={() => setPhase(4)}>Skip intro</button>
          )}
        </section>

        {/* On small screens the road keeps the hero to the headline and the
            buttons; the summary follows here instead. */}
        <p className="rd-lede-small rd-wrap">{HERO.lede}</p>

        {/* — how it works — */}
        <section id="journey" className="rd-section">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>01 — How it works</p>
            <h2 className="rd-h2 rd-worn" data-reveal style={nth(1)}>One load. Six stops. Nothing typed twice.</h2>
            <div className="rd-route-wrap" data-reveal="wipe" aria-hidden="true"><div className="rd-route"><span /></div></div>
            <ol className="rd-log">
              {JOURNEY.map((j, i) => (
                <li key={j.key} data-reveal="clip" style={nth(i)}>
                  <div className="rd-plate">
                    <span className="rd-plate-no">Stop {String(i + 1).padStart(2, '0')}</span>
                    <span className={`rd-status is-${j.chip}`}>{j.status}</span>
                    <h3>{j.title}</h3>
                    <p>{j.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* — the product — */}
        <section id="product" className="rd-section">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>02 — The product</p>
            <h2 className="rd-h2 rd-worn" data-reveal style={nth(1)}>Everything the office runs on, in one place.</h2>
            <div className="rd-grid-3">
              {FEATURES.map((f, i) => (
                <div key={f.title} data-reveal="clip" style={nth(i % 3)}>
                  <article className="rd-plate">
                    <span className="rd-plate-no">{String(i + 1).padStart(2, '0')}</span>
                    <h3>{f.title}</h3>
                    <p>{f.body}</p>
                  </article>
                </div>
              ))}
            </div>
            <ul className="rd-stamps" data-reveal>
              {ALSO.map((a) => <li key={a}>{a}</li>)}
            </ul>
          </div>
        </section>

        {/* — in numbers — */}
        <section className="rd-band" aria-label="RunTruck in numbers">
          <div className="rd-wrap rd-numbers">
            {FACTS.map((f, i) => (
              <div key={f.label} data-reveal="clip" style={nth(i)}>
                <div>
                  <strong className="rd-worn">{f.value}</strong>
                  <span>{f.label}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* — who it is for — */}
        <section className="rd-section">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>03 — Who it is for</p>
            <h2 className="rd-h2 rd-worn" data-reveal style={nth(1)}>Built for the people who move freight.</h2>
            <div className="rd-grid-4">
              {AUDIENCES.map((a, i) => (
                <div key={a.name} data-reveal="clip" style={nth(i)}>
                  <article className="rd-plate">
                    <h3>{a.name}</h3>
                    <p>{a.body}</p>
                  </article>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* — pricing — */}
        <section id="pricing" className="rd-section">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>04 — Pricing</p>
            <h2 className="rd-h2 rd-worn" data-reveal style={nth(1)}>One price per truck. Nothing held back.</h2>
            <div className="rd-grid-3">
              {PRICING.map((p, i) => (
                <div key={p.name} data-reveal="clip" style={nth(i)}>
                  <article className={`rd-plate rd-plan${p.featured ? ' is-featured' : ''}`}>
                    <div className="rd-plan-head"><h3>{p.name}</h3><span>{p.fits}</span></div>
                    <div className="rd-price"><strong className="rd-worn">{p.price}</strong><span>{p.unit}</span></div>
                    <p>{p.note}</p>
                    <a className={`rd-btn is-block${p.featured ? ' is-rust' : ' is-ink'}`} href={p.name === 'Enterprise' ? salesHref : trialHref}>{p.cta}</a>
                  </article>
                </div>
              ))}
            </div>
            <ul className="rd-stamps" data-reveal>
              {INCLUDED.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
        </section>

        {/* — questions — */}
        <section id="faq" className="rd-section">
          <div className="rd-wrap rd-faq">
            <div>
              <p className="rd-kicker" data-reveal>05 — Questions</p>
              <h2 className="rd-h2 rd-worn" data-reveal style={nth(1)}>Straight answers.</h2>
            </div>
            <div className="rd-faq-list">
              {FAQS.map((f, i) => (
                <details key={f.q} data-reveal style={nth(i % 4)}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* — get started: the road again, through a window — */}
        <section id="start" className="rd-section rd-end">
          <div className="rd-wrap">
            <div className="rd-window-wrap" data-reveal="clip">
              <div className="rd-window">
                <RoadScene className="is-framed" />
                <div className="rd-window-ui">
                  <h2 className="rd-h2 rd-worn">Run your next load on RunTruck.</h2>
                  <p>Tell us your company name and how many trucks you run. We set up your company, send your login, and your {TRIAL} begins.</p>
                  <div className="rd-cta">
                    {CONTACT_EMAIL && <a className="rd-btn is-rust is-lg" href={trialHref}>Start your {TRIAL}</a>}
                    <Link className={`rd-btn is-lg ${CONTACT_EMAIL ? 'is-glass' : 'is-rust'}`} to="/login">
                      {CONTACT_EMAIL ? OPEN_APP : LOGIN_REQUIRED ? 'Log in to your account' : 'Open RunTruck'}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="rd-footer">
        <div className="rd-wrap rd-footer-in">
          <div>
            <span className="rd-brand"><span className="rd-mark" aria-hidden="true" />RunTruck</span>
            <p>The transportation management system for trucking companies.</p>
          </div>
          <nav aria-label="Footer">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">{OPEN_APP}</Link>
            {canReplay && <button type="button" onClick={replay}>Replay the intro</button>}
          </nav>
          <small>© {new Date().getFullYear()} RunTruck</small>
        </div>
      </footer>
    </div>
  );
}
