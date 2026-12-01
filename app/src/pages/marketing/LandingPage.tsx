import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  CONTACT_EMAIL, FEATURES, HERO, PRICING, TRIAL,
} from '../../data/site';
import { prefersReducedMotion, useBarAway, useReveal } from '../../lib/scrollFx';
import { readText, writeText } from '../../lib/storage';
import { wearLandingTheme } from '../../lib/theme';
import '../../styles/site.css';
import { LOGIN_REQUIRED } from '../../lib/account';
import { OPEN_APP, salesHref, trialHref } from './links';
import { Flythrough } from './Flythrough';
import { JourneyScene } from './JourneyScene';

// The public marketing page ('/'). It opens as a 3D flythrough
// (Flythrough.tsx): the page laid out on a sheet the camera flies along as
// you scroll. The flat page below is one click away from it, and is what
// people get who have "reduce motion" switched on; the choice is remembered
// in this browser.
//
// The flat page wears the app's own look (Inter, the card surfaces and the
// colours of styles/shell.css, light or dark) so the page and the product
// feel like one thing. What both say lives in data/site.ts; the flat page's
// scroll scene is JourneyScene.tsx and its styles are styles/site.css.

type View = '3d' | 'flat';
const VIEW_KEY = 'runtruck-landing-view';

function firstView(): View {
  const saved = readText(VIEW_KEY);
  if (saved === '3d' || saved === 'flat') return saved;
  return prefersReducedMotion() ? 'flat' : '3d';
}

export function LandingPage() {
  const [view, setView] = useState<View>(firstView);
  // The landing page wears its own theme (dark unless switched to day here),
  // and hands the app's back when it is left. It is put on before the first
  // render too, so what is drawn first reads the right one.
  useState(wearLandingTheme);
  useLayoutEffect(() => wearLandingTheme(), []);
  const choose = (next: View) => {
    writeText(VIEW_KEY, next);
    setView(next);
    window.scrollTo(0, 0);
  };
  return view === '3d' ? <Flythrough onFlat={() => choose('flat')} /> : <FlatLanding on3d={() => choose('3d')} />;
}


// Reveal order within a group: each item fades up a moment after the one before.
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

function FlatLanding({ on3d }: { on3d: () => void }) {
  const root = useReveal<HTMLDivElement>();
  const barAway = useBarAway();
  return (
    <div className="mk" ref={root}>
      <header className={`mk-nav${barAway ? ' is-away' : ''}`}>
        <div className="mk-wrap mk-nav-in">
          <a className="mk-brand" href="#top"><span className="ui-brand-mark" />RunTruck</a>
          <nav aria-label="Sections">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <button type="button" className="ui-btn mk-nav-3d" onClick={on3d}>3D view</button>
          <Link className="ui-btn mk-nav-login" to="/login">{OPEN_APP}</Link>
          <a className="ui-btn ui-btn-primary mk-nav-cta" href={trialHref}>Start free trial</a>
        </div>
      </header>

      <main id="top">
        <section className="mk-hero mk-wrap">
          <p className="mk-eyebrow" data-reveal>{HERO.eyebrow}</p>
          <h1 data-reveal style={nth(1)}>{HERO.title.map((t) => (t.accent ? <span key={t.text}>{t.text}</span> : t.text))}</h1>
          <p className="mk-lede" data-reveal style={nth(2)}>{HERO.lede}</p>
          <div className="mk-cta" data-reveal style={nth(3)}>
            <a className="ui-btn ui-btn-primary mk-btn-lg" href={trialHref}>Start your {TRIAL}</a>
            <a className="ui-btn mk-btn-lg" href="#journey">See how it works</a>
          </div>
        </section>

        <JourneyScene />

        <section id="product" className="mk-section mk-wrap">
          <p className="mk-eyebrow" data-reveal>The product</p>
          <h2 className="mk-h2" data-reveal style={nth(1)}>Everything the office runs on, in one place.</h2>
          <ul className="mk-also" data-reveal style={nth(2)}>
            {FEATURES.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </section>

        <section id="pricing" className="mk-section mk-wrap">
          <p className="mk-eyebrow" data-reveal>Pricing</p>
          <h2 className="mk-h2" data-reveal style={nth(1)}>One price per truck. Nothing held back.</h2>
          <div className="mk-grid-3 mk-plans">
            {PRICING.map((p, i) => (
              <article key={p.name} className={`mk-card mk-plan${p.featured ? ' is-featured' : ''}`} data-reveal style={nth(i)}>
                <div className="mk-plan-head">
                  <h3>{p.name}</h3>
                  <span>{p.fits}</span>
                </div>
                <div className="mk-price"><strong>{p.price}</strong><span>{p.unit}</span></div>
                <p>{p.note}</p>
                <a className={`ui-btn${p.featured ? ' ui-btn-primary' : ''} mk-btn-block`} href={p.name === 'Enterprise' ? salesHref : trialHref}>{p.cta}</a>
              </article>
            ))}
          </div>
        </section>

        <section id="start" className="mk-section mk-wrap">
          <div className="mk-start" data-reveal>
            <h2 className="mk-h2">Run your next load on RunTruck.</h2>
            <p>
              Tell us your company name and how many trucks you run. We set up your company, send your login,
              and your {TRIAL} begins.
            </p>
            <div className="mk-cta">
              {CONTACT_EMAIL && <a className="ui-btn ui-btn-primary mk-btn-lg" href={trialHref}>Start your {TRIAL}</a>}
              <Link className={`ui-btn mk-btn-lg${CONTACT_EMAIL ? '' : ' ui-btn-primary'}`} to="/login">{CONTACT_EMAIL ? OPEN_APP : LOGIN_REQUIRED ? 'Log in to your account' : 'Open RunTruck'}</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mk-footer">
        <div className="mk-wrap mk-footer-in">
          <div>
            <span className="mk-brand"><span className="ui-brand-mark" />RunTruck</span>
            <p>The transportation management system for trucking companies.</p>
          </div>
          <nav aria-label="Footer">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
            <Link to="/login">{OPEN_APP}</Link>
          </nav>
          <small>© {new Date().getFullYear()} RunTruck</small>
        </div>
      </footer>
    </div>
  );
}
