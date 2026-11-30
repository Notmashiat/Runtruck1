import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AUDIENCES, BOARD_KPIS, BOARD_LOADS, CONTACT_EMAIL, FACTS, FAQS, FEATURES, HERO, INCLUDED, JOURNEY, PRICING, TRIAL,
} from '../../data/site';
import { LOGIN_REQUIRED } from '../../lib/account';
import { useReveal } from '../../lib/scrollFx';
import { applyTheme, savedTheme, type Theme } from '../../lib/theme';
import { OPEN_APP, salesHref, trialHref } from './links';
import '../../styles/landing.css';

// The public marketing page ('/'). A clean, technical page: a dark sheet
// ruled with fine guide lines, square corners, monospaced labels and one
// hi-vis accent, the colour of a safety vest. Under the headline a load runs
// its route, from Booked to Paid, with a truck on the road; then the numbers,
// how it works, the product, who it is for, pricing and questions.
//
// Nothing moves on its own: sections fade up once as they scroll into view
// (lib/scrollFx.ts). What the page says lives in data/site.ts; the styles are
// styles/landing.css.

// Each item comes in a moment after the one before.
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

// The stop the truck has reached in the picture under the headline.
const AT = 2;

// A truck in outline, side on, driving right.
function Truck() {
  return (
    <svg className="lp-truck" viewBox="0 0 96 40" aria-hidden="true">
      <path d="M2 6h56v22H2zM58 14h18l12 8v6H58z" />
      <path d="M64 14v8h18" />
      <circle cx="16" cy="31" r="5.5" /><circle cx="30" cy="31" r="5.5" /><circle cx="74" cy="31" r="5.5" />
      <path d="M2 28h4M41 28h17M84 28h4" />
    </svg>
  );
}

// One line drawing for each part of the product, in the order of FEATURES.
const ICONS: ReactNode[] = [
  <path key="i" d="M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z" />,
  <path key="i" d="M4 5h16v15H4zM4 10h16M9 5v15M14 5v15M8 3v3M16 3v3" />,
  <path key="i" d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 14a2 2 0 100-4 2 2 0 000 4zM3.5 10.5l6.6 1M20.5 10.5l-6.6 1M12 14v7" />,
  <path key="i" d="M4 21V8l8-5 8 5v13M9 21v-6h6v6M9 10h6" />,
  <path key="i" d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" />,
  <path key="i" d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  <path key="i" d="M3 7h18v12H3zM3 11h18M7 15h4" />,
  <path key="i" d="M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.3 2.7-6 6-6s6 2.700 6 6M17 11a2.500 2.500 0 100-5M17 14c2.500.300 4 2.500 4 6" />,
  <path key="i" d="M12 3l8 3v6c0 4.500-3.400 8-8 9-4.600-1-8-4.500-8-9V6zM8.500 12l2.500 2.500 4.500-5" />,
];

function Kicker({ children }: { children: ReactNode }) {
  return <p className="lp-kicker" data-reveal><span aria-hidden="true">//</span>{children}</p>;
}

export function LandingPage() {
  const root = useReveal<HTMLDivElement>();
  // The page is drawn dark unless someone has chosen day mode. Arriving here
  // does not change the app's own theme; using the switch does.
  const [theme, setTheme] = useState<Theme>(() => savedTheme() ?? 'dark');
  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  return (
    <div className="lp" data-look={theme} ref={root}>
      <p className="lp-strip">Every feature on every plan <span aria-hidden="true">·</span> priced per truck <span aria-hidden="true">·</span> {TRIAL}</p>

      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="lp-brand" href="#top"><span className="lp-mark" aria-hidden="true" />RunTruck</a>
          <nav aria-label="Sections">
            <a href="#route">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <button type="button" className="lp-btn is-icon" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode'}>
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          <Link className="lp-btn" to="/login">{OPEN_APP}</Link>
          <a className="lp-btn is-go" href={trialHref}>Get started</a>
        </div>
      </header>

      <main id="top" className="lp-wrap lp-main">
        {/* — hero — */}
        <section className="lp-hero">
          <p className="lp-tag" data-reveal>{HERO.eyebrow}</p>
          <h1 data-reveal style={nth(1)}>Every load, from <em>dispatch</em> to <em>paid</em>.</h1>
          <p className="lp-lede" data-reveal style={nth(2)}>{HERO.lede}</p>
          <div className="lp-cta" data-reveal style={nth(3)}>
            <a className="lp-btn is-go is-lg" href={trialHref}>Start your {TRIAL} <span aria-hidden="true">↗</span></a>
            <a className="lp-btn is-lg" href="#route">See how it works</a>
          </div>
          <ul className="lp-chips" data-reveal style={nth(4)}>
            {HERO.facts.map((f) => <li key={f}>{f}</li>)}
          </ul>

          {/* One load on its route, the truck at "In transit". */}
          <div className="lp-road" data-reveal style={nth(5)} aria-hidden="true">
            <div className="lp-road-lane" style={{ '--at': AT / (JOURNEY.length - 1) } as CSSProperties}><Truck /></div>
            <ol>
              {JOURNEY.map((j, i) => (
                <li key={j.key} className={i < AT ? 'is-done' : i === AT ? 'is-here' : undefined}>
                  <span>{String(i + 1).padStart(2, '0')}</span>{j.status}
                </li>
              ))}
            </ol>
          </div>

          <div className="lp-frame lp-board" data-reveal style={nth(6)} aria-hidden="true">
            <div className="lp-board-bar"><span>RunTruck / Loads</span><span>L-40218 · Fresno, CA → Reno, NV</span></div>
            <div className="lp-board-kpis">
              {BOARD_KPIS.map((k) => <div key={k.label}><small>{k.label}</small><strong>{k.value}</strong></div>)}
            </div>
            <div className="lp-board-table">
              <div className="lp-board-row is-head"><span>Load</span><span>Route</span><span>Driver</span><span>Rate</span><span>Status</span></div>
              {BOARD_LOADS.map((l) => (
                <div key={l.id} className="lp-board-row">
                  <span><strong>{l.id}</strong></span><span>{l.route}</span><span>{l.driver}</span><span>{l.rate}</span>
                  <span><i className={`lp-status is-${l.chip}`}>{l.status}</i></span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* — the numbers — */}
        <section className="lp-section">
          <Kicker>In numbers</Kicker>
          <h2 data-reveal style={nth(1)}>One record. Nothing typed twice.</h2>
          <div className="lp-stats">
            {FACTS.map((f, i) => (
              <div key={f.label} className="lp-frame lp-stat" data-reveal style={nth(i)}>
                <strong>{f.value}</strong>
                <span>{f.label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* — how it works — */}
        <section id="route" className="lp-section">
          <Kicker>The route</Kicker>
          <h2 data-reveal style={nth(1)}>One load, from the rate con to the pay run.</h2>
          <ol className="lp-stops">
            {JOURNEY.map((j, i) => (
              <li key={j.key} data-reveal style={nth(i % 3)}>
                <p className="lp-stop-no">Stop {String(i + 1).padStart(2, '0')}<span>[ {j.status} ]</span></p>
                <h3>{j.title}</h3>
                <p>{j.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* — the product — */}
        <section id="product" className="lp-section">
          <Kicker>The product</Kicker>
          <h2 data-reveal style={nth(1)}>Everything the office runs on, in one place.</h2>
          <div className="lp-grid">
            {FEATURES.map((f, i) => (
              <article key={f.title} data-reveal style={nth(i % 3)}>
                <div className="lp-cell-top">
                  <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[i]}</svg>
                  <span>MOD.{String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* — who it is for — */}
        <section className="lp-section">
          <Kicker>Who drives it</Kicker>
          <h2 data-reveal style={nth(1)}>Built for the people who move freight.</h2>
          <div className="lp-grid is-4">
            {AUDIENCES.map((a, i) => (
              <article key={a.name} data-reveal style={nth(i)}>
                <h3>{a.name}</h3>
                <p>{a.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* — pricing — */}
        <section id="pricing" className="lp-section">
          <Kicker>Rates</Kicker>
          <h2 data-reveal style={nth(1)}>One price per truck. Nothing held back.</h2>
          <div className="lp-plans">
            {PRICING.map((p, i) => (
              <article key={p.name} className={`lp-frame lp-plan${p.featured ? ' is-featured' : ''}`} data-reveal style={nth(i)}>
                <p className="lp-plan-name">{p.name}<span>{p.fits}</span></p>
                <p className="lp-price"><strong>{p.price}</strong><span>{p.unit}</span></p>
                <p className="lp-plan-note">{p.note}</p>
                <a className={`lp-btn is-block${p.featured ? ' is-go' : ''}`} href={p.name === 'Enterprise' ? salesHref : trialHref}>{p.cta}</a>
              </article>
            ))}
          </div>
          <ul className="lp-chips is-left" data-reveal>
            {INCLUDED.map((x) => <li key={x}>{x}</li>)}
          </ul>
        </section>

        {/* — questions — */}
        <section id="faq" className="lp-section lp-faq">
          <div>
            <Kicker>Questions</Kicker>
            <h2 data-reveal style={nth(1)}>Straight answers.</h2>
          </div>
          <div className="lp-faq-list" data-reveal style={nth(2)}>
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* — get started — */}
        <section id="start" className="lp-section">
          <div className="lp-frame lp-start" data-reveal>
            <p className="lp-tag">Ready to roll</p>
            <h2>Run your next load on RunTruck.</h2>
            <p>Tell us your company name and how many trucks you run. We set up your company, send your login, and your {TRIAL} begins.</p>
            <div className="lp-cta">
              {CONTACT_EMAIL && <a className="lp-btn is-go is-lg" href={trialHref}>Start your {TRIAL}</a>}
              <Link className={`lp-btn is-lg${CONTACT_EMAIL ? '' : ' is-go'}`} to="/login">
                {CONTACT_EMAIL ? OPEN_APP : LOGIN_REQUIRED ? 'Log in to your account' : 'Open RunTruck'}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-in">
          <span className="lp-brand"><span className="lp-mark" aria-hidden="true" />RunTruck</span>
          <nav aria-label="Footer">
            <a href="#route">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">{OPEN_APP}</Link>
          </nav>
          <small>© {new Date().getFullYear()} RunTruck · The transportation management system for trucking companies.</small>
        </div>
      </footer>
    </div>
  );
}
