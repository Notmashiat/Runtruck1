import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, FEATURES, HERO, MOTTO, SOON } from '../../data/site';
import { faArrowUp } from '@fortawesome/free-solid-svg-icons';
import { Fa } from '../../components/Fa';
import { prefersReducedMotion, useBarAway, useTopButton } from '../../lib/scrollFx';
import { landingTheme, setLandingTheme, wearLandingTheme } from '../../lib/theme';
import { ThemeToggle } from '../../components/ThemeSwitch';
import { KyngpynLogo, KyngpynWord, TRAILER, TRUCK } from '../../components/Logo';
import { useCoupling } from './heroCoupling';
import { OPEN_APP, startHref } from './links';
import { JourneyWorld } from './JourneyWorld';
import { LiveDashboard } from './live/LiveDashboard';
import { useFinale } from './finale';

import '../../styles/landing.css';

// The public marketing page ('/'), in the brand's colours (styles/landing.css).
//
// It opens on the logo's own idea at the size of the screen: the truck's
// chevron on the left and the trailer's on the right, the headline coupled
// between them; on load the truck draws itself in and the trailer backs in.
// Then How it works, the miniature world one load crosses (JourneyWorld.tsx),
// the product, what is coming soon, and how to
// start. What the page says lives in data/site.ts.

export function LandingPage() {
  // The landing page wears its own theme and hands the app's back when it is
  // left. It is put on before the first render too, so what is drawn first
  // reads the right one.
  useState(wearLandingTheme);
  useLayoutEffect(() => wearLandingTheme(), []);
  // (The tab says the motto while the landing page is open; the app's own title comes back when it is left.)
  useLayoutEffect(() => {
    const was = document.title;
    document.title = `Kyngpyn · ${MOTTO.replace(/\.$/, '')}`;
    return () => { document.title = was; };
  }, []);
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
  const end = useRef<HTMLDivElement>(null);
  useFinale(end);
  const hero = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const truck = useRef<HTMLSpanElement>(null);
  const trailer = useRef<HTMLSpanElement>(null);
  const say = useRef<HTMLDivElement>(null);
  const word = useRef<SVGSVGElement>(null);
  // The page opens plain, and the logo is the first thing on it: the top bar, the world behind the opening and
  // the light on its roads come in once the logo is whole (heroCoupling.ts says when).
  const [opened, setOpened] = useState(false);
  const open = useCallback(() => setOpened(true), []);
  useCoupling({ hero, stage, truck, trailer, say, word }, open);
  // The headline, its action words marked (they take the action colour, when there is one).
  const headline = HERO.title.map((t) => (t.accent ? <em key={t.text} className="hm-act-word">{t.text}</em> : t.text));
  // The page's opening is laid over the start of How it works: the world is already there behind it, faint,
  // and comes forward as the opening scrolls away. (?hero=plain in the address shows the other way, to compare:
  // the opening standing above How it works, which rises out of the page below it. JourneyWorld.tsx does both.)
  const [layered] = useState(() => new URLSearchParams(window.location.search).get('hero') !== 'plain');
  const opening = (
    <section className="hm-hero" ref={hero} aria-labelledby="hero-head">
      <div className="hm-hero-in" ref={stage} data-ink-pin="">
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
    <div className="hm">
      <a className="hm-skip" href="#top">Skip to content</a>
      <header className={`hm-nav${opened ? ' is-in' : ' is-waiting'}${barAway ? ' is-away' : ''}`}>
        <div className="hm-nav-in">
          <a className="hm-brand" href="#top" aria-label="Kyngpyn, back to the top"><KyngpynLogo className="hm-logo" title="Kyngpyn" /></a>
          <nav className="hm-links" aria-label="Sections">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
          </nav>
          <div className="hm-nav-act">
            <ThemeToggle dark={night} flip={flipTheme} className="hm-theme" />
            <Link className="hm-btn hm-btn-quiet" to="/login" reloadDocument>{OPEN_APP}</Link>
          </div>
        </div>
      </header>

      <main id="top">
        {layered ? null : opening}

        <JourneyWorld lead={layered ? opening : undefined} shown={opened}>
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
            {/* Kyngpyn's Dashboard itself, live on demo data (live/). */}
            <LiveDashboard reduced={prefersReducedMotion()} />
          </div>
        </section>

        <section id="soon" className="hm-soon" aria-labelledby="soon-title">
          <div className="container hm-soon-in">
            <div className="hm-soon-head">
              <p className="hm-soon-tag">Coming soon</p>
              <h2 id="soon-title">What we are building next.</h2>
            </div>
            <ul className="hm-soon-list">
              {SOON.map((item) => (
                <li key={item.title}>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                  {item.today && <p className="hm-soon-today">{item.today}</p>}
                </li>
              ))}
            </ul>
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

      {/* The end: the Kyngpyn logo, large, held still behind the last word, and the footer sliding up over it as
          frosted glass (finale.ts). */}
      <div className="hm-end" ref={end}>
        <section id="start" className="hm-finale" aria-labelledby="start-title">
          <div className="hm-finale-mark">
            <KyngpynLogo className="hm-finale-logo" title="Kyngpyn" />
            <p className="hm-finale-motto">{MOTTO}</p>
          </div>
          <div className="container hm-finale-in">
            <h2 id="start-title">Ready to run your next load on Kyngpyn?</h2>
            <p>
              Tell us your company name and how many trucks you run. We set up your company and send your login,
              and you are ready for your first load.
            </p>
            <div className="hm-actions">
              {CONTACT_EMAIL && <a className="hm-btn" href={startHref}>Get started</a>}
              <Link className={`hm-btn${CONTACT_EMAIL ? ' hm-btn-quiet' : ''}`} to="/login" reloadDocument>{OPEN_APP}</Link>
            </div>
          </div>
        </section>

        <footer className="hm-footer">
          <div className="container">
            <div className="hm-footer-cols">
              <div className="hm-footer-brand">
                <KyngpynLogo className="hm-footer-logo" title="Kyngpyn" />
                <p className="hm-footer-motto">{MOTTO}</p>
                <p>The transportation management system for trucking companies. Every load, from dispatch to paid.</p>
              </div>
              <nav aria-label="Footer">
                <h2 className="hm-footer-head">The page</h2>
                <a href="#journey">How it works</a>
                <a href="#product">Product</a>
                <a href="#soon">Coming soon</a>
              </nav>
              <nav aria-label="What is in Kyngpyn">
                <h2 className="hm-footer-head">What&rsquo;s in Kyngpyn</h2>
                <ul className="hm-footer-list">
                  {FEATURES.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </nav>
              <nav aria-label="Your account">
                <h2 className="hm-footer-head">Your account</h2>
                <Link to="/login" reloadDocument>{OPEN_APP}</Link>
                {CONTACT_EMAIL && <a href={startHref}>Get started</a>}
              </nav>
            </div>
            <div className="hm-footer-base">
              <small className="hm-legal">© {new Date().getFullYear()} Kyngpyn</small>
              <a className="hm-footer-up" href="#top">Back to the top <Fa icon={faArrowUp} /></a>
            </div>
          </div>
        </footer>
      </div>


    </div>
  );
}
