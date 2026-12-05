import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, FEATURES, HERO, PRICING, QUESTIONS } from '../../data/site';
import { faArrowUp } from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { prefersReducedMotion, useBarAway, useTopButton } from '../../lib/scrollFx';
import { landingTheme, setLandingTheme, wearLandingTheme } from '../../lib/theme';
import { ThemeToggle } from '../../components/ThemeSwitch';
import { KyngpynLogo, KyngpynMark, KyngpynWord, TRAILER, TRUCK } from '../../components/Logo';
import { useCoupling } from './heroCoupling';
import { OPEN_APP, salesHref, startHref } from './links';
import { JourneyWorld } from './JourneyWorld';
import dashboard from '../../assets/screens/dashboard.webp';
import dashboardDay from '../../assets/screens/dashboard-light.webp';
import '../../styles/landing.css';

// The public marketing page ('/'), in the brand's three colours: pale pine
// paper, deep burgundy and butter yellow (styles/landing.css).
//
// It opens on the logo's own idea at the size of the screen: the truck's
// chevron on the left and the trailer's on the right, the headline coupled
// between them; on load the truck draws itself in and the trailer backs in.
// Then How it works, the miniature world one load crosses (JourneyWorld.tsx),
// the product, the prices as a table, the questions owners ask, and how to
// start. What the page says lives in data/site.ts.
//
// The 3D flythrough (Flythrough.tsx) and the flat page that came before
// this one are no longer shown; their files are kept.

const ACCENTS = ['amber', 'marigold', 'coral', 'burgundy', 'teal'];

export function LandingPage() {
  // The landing page wears its own theme and hands the app's back when it is
  // left. It is put on before the first render too, so what is drawn first
  // reads the right one.
  useState(wearLandingTheme);
  useLayoutEffect(() => wearLandingTheme(), []);
  // Day or night, from the switch in the top bar (kept for next time).
  const [night, setNight] = useState(() => landingTheme() === 'dark');
  const flipTheme = () => {
    const next = landingTheme() === 'dark' ? 'light' : 'dark';
    setLandingTheme(next);
    setNight(next === 'dark');
  };
  // The page always opens at its top: a reload does not put it back where it was scrolled to (or at a
  // section it was last sent to). A link to a section, opened afresh, still goes there.
  useLayoutEffect(() => {
    const was = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const how = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (how?.type === 'reload') {
      if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      window.scrollTo(0, 0);
    } else if (window.location.hash.length > 1) {
      // (Again once the page has settled: the sections above are still finding their heights at first.)
      const go = () => document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
      go();
      const later = window.setTimeout(go, 400);
      window.addEventListener('load', go, { once: true });
      return () => { window.clearTimeout(later); window.removeEventListener('load', go); window.history.scrollRestoration = was; };
    }
    return () => { window.history.scrollRestoration = was; };
  }, []);
  // Marks the document as scripted, so what waits for a scroll (the step
  // cards and screens) is only hidden once there is something to show it.
  useLayoutEffect(() => {
    document.documentElement.classList.add('js');
    return () => document.documentElement.classList.remove('js');
  }, []);
  const barAway = useBarAway();
  const toTop = useTopButton();
  const hero = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const truck = useRef<HTMLSpanElement>(null);
  const trailer = useRef<HTMLSpanElement>(null);
  const say = useRef<HTMLDivElement>(null);
  const word = useRef<SVGSVGElement>(null);
  useCoupling({ hero, stage, truck, trailer, say, word });
  // The headline, its action words marked (they take the action colour, when there is one).
  const headline = HERO.title.map((t) => (t.accent ? <em key={t.text} className="hm-act-word">{t.text}</em> : t.text));
  // An action colour to try out, by the address (?accent=amber, marigold, coral or burgundy; teal is the page as it is):
  // the main buttons, the headline's action words, and the moving truck in How it works take it.
  const [accent] = useState(() => {
    const asked = new URLSearchParams(window.location.search).get('accent');
    return asked && ACCENTS.includes(asked) ? asked : undefined;
  });

  // Two ways into How it works, to compare (?hero=layered in the address for the second):
  // the opening standing above the scene, which rises out of the page below it; or the opening laid over
  // the scene, the world already there behind it, faint, coming forward as the opening scrolls away.
  const [layered] = useState(() => new URLSearchParams(window.location.search).get('hero') === 'layered');
  const opening = (
    <section className="hm-hero" ref={hero} aria-labelledby="hero-head">
      <div className="hm-hero-in" ref={stage}>
        <span className="hm-slot" ref={truck}>
          <svg className="hm-couple hm-truck" viewBox="0 0 86 151" aria-hidden="true">
            <path d={TRUCK} pathLength={1} />
          </svg>
        </span>
        <div className="hm-hero-text">
          <div className="hm-hero-say" ref={say}>
            <h1 id="hero-head">{headline}</h1>
            <div className="hm-actions">
              <a className="hm-btn" href="#journey">See how it works</a>
            </div>
          </div>
          <KyngpynWord className="hm-hero-word" ref={word} />
        </div>
        <span className="hm-slot" ref={trailer}>
          <svg className="hm-couple hm-trailer" viewBox="73 31 55 89" aria-hidden="true">
            <path d={TRAILER} />
          </svg>
        </span>
      </div>
    </section>
  );

  return (
    <div className="hm" data-accent={accent}>
      <a className="hm-skip" href="#top">Skip to content</a>
      <header className={`hm-nav${barAway ? ' is-away' : ''}`}>
        <div className="hm-nav-in">
          <a className="hm-brand" href="#top" aria-label="Kyngpyn, back to the top"><KyngpynLogo className="hm-logo" title="Kyngpyn" /></a>
          <nav className="hm-links" aria-label="Sections">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <div className="hm-nav-act">
            <ThemeToggle dark={night} flip={flipTheme} className="hm-theme" />
            <Link className="hm-btn hm-btn-quiet" to="/login">{OPEN_APP}</Link>
          </div>
        </div>
      </header>

      <main id="top">
        {layered ? null : opening}

        <JourneyWorld lead={layered ? opening : undefined}>
          <h2>Follow one load, booked to paid.</h2>
          <p>Scroll, or press the button below. The load crosses the country, and each step shows the Kyngpyn screen that does it.</p>
        </JourneyWorld>

        <section id="product" className="hm-product">
          <div className="container hm-product-in">
            <div className="hm-product-text">
              <h2>Everything the office runs on, in one place.</h2>
              <ul className="hm-features">
                {FEATURES.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </div>
            <figure className="hm-dash">
              <div className="hm-dash-shot" data-slot="dashboard" data-kind="product" data-alt="The Kyngpyn dashboard">
                <img className="is-day" src={dashboardDay} width={1368} height={780} loading="lazy" decoding="async" alt="The Kyngpyn dashboard over the last twelve months: revenue, loads delivered, active trucks, and total profit by week against the twelve months before." />
                <img className="is-night" src={dashboard} width={1368} height={780} loading="lazy" decoding="async" alt="The Kyngpyn dashboard over the last twelve months: revenue, loads delivered, active trucks, and total profit by week against the twelve months before." />
              </div>
              <figcaption>The dashboard, the last twelve months</figcaption>
            </figure>
          </div>
        </section>

        <section id="pricing" className="hm-pricing">
          <div className="container">
            <h2>One price per truck. Nothing held back.</h2>
            <table className="hm-table">
              <thead>
                <tr><th scope="col">Plan</th><th scope="col">Fleet</th><th scope="col">Price</th><th scope="col">What it comes to</th><th scope="col"><span className="hm-sr">Start</span></th></tr>
              </thead>
              <tbody>
                {PRICING.map((p) => (
                  <tr key={p.name} className={p.featured ? 'is-featured' : undefined}>
                    <th scope="row">{p.name}</th>
                    <td data-label="Fleet">{p.fits}</td>
                    <td data-label="Price" className="hm-price"><strong>{p.price}</strong> <span>{p.unit}</span></td>
                    <td data-label="What it comes to">{p.note}</td>
                    <td><a className={`hm-btn${p.featured ? '' : ' hm-btn-quiet'}`} href={p.name === 'Enterprise' ? salesHref : startHref}>{p.cta}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="questions" className="hm-faq">
          <div className="container hm-faq-in">
            <h2>Before your first load.</h2>
            <div className="hm-faq-list">
              {QUESTIONS.map((item) => (
                <details key={item.q}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="start" className="hm-start">
          <div className="container hm-start-in">
            <KyngpynMark className="hm-start-mark" />
            <div className="hm-start-text">
              <h2>Run your next load on Kyngpyn.</h2>
              <p>
                Tell us your company name and how many trucks you run. We set up your company and send your login,
                and you are ready for your first load.
              </p>
              <div className="hm-actions">
                {CONTACT_EMAIL && <a className="hm-btn" href={startHref}>Get started</a>}
                <Link className={`hm-btn${CONTACT_EMAIL ? ' hm-btn-quiet' : ''}`} to="/login">{OPEN_APP}</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Back to the top: there only while the page is being scrolled up. */}
      <button
        type="button" className={`hm-top${toTop ? ' is-on' : ''}`} aria-label="Back to the top" title="Back to the top" tabIndex={toTop ? 0 : -1}
        onClick={() => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })}
      >
        <Fa icon={faArrowUp} />
      </button>

      <footer className="hm-footer">
        <div className="container">
          <div className="hm-footer-cols">
            <div className="hm-footer-brand">
              <KyngpynLogo className="hm-footer-logo" title="Kyngpyn" />
              <p>The transportation management system for trucking companies.</p>
            </div>
            <nav aria-label="Footer">
              <h2 className="hm-footer-head">The product</h2>
              <a href="#journey">How it works</a>
              <a href="#product">Product</a>
              <a href="#pricing">Pricing</a>
              <a href="#questions">Questions</a>
            </nav>
            <nav aria-label="Your account">
              <h2 className="hm-footer-head">Your account</h2>
              <Link to="/login">{OPEN_APP}</Link>
            </nav>
          </div>
          <small className="hm-legal">© {new Date().getFullYear()} Kyngpyn</small>
        </div>
      </footer>
    </div>
  );
}
