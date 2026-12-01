import { useLayoutEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CONTACT_EMAIL, FEATURES, HERO, PRICING, TRIAL,
} from '../../data/site';
import { useBarAway } from '../../lib/scrollFx';
import { wearLandingTheme } from '../../lib/theme';
import { LOGIN_REQUIRED } from '../../lib/account';
import { OPEN_APP, salesHref, trialHref } from './links';
import { JourneyWorld } from './JourneyWorld';
import dashboard from '../../assets/screens/dashboard.webp';
import truckFront from '../../assets/intro/truck-front.webp';
import '../../styles/landing.css';

// The public marketing page ('/'), in the brand's three colours: pale pine
// paper, deep burgundy and butter yellow (styles/landing.css).
//
// It opens on a miniature town that one load crosses as the page is
// scrolled (JourneyWorld.tsx): each step of the load, from booked to paid,
// with the RunTruck screen that does it. Then what is in the product, the
// prices and how to start. What the page says lives in data/site.ts.
//
// The 3D flythrough (Flythrough.tsx) and the flat page that came before
// this one are no longer shown; their files are kept.

export function LandingPage() {
  // The landing page wears its own theme and hands the app's back when it is
  // left. It is put on before the first render too, so what is drawn first
  // reads the right one.
  useState(wearLandingTheme);
  useLayoutEffect(() => wearLandingTheme(), []);
  // Marks the document as scripted, so what waits for a scroll (the step
  // cards and screens) is only hidden once there is something to show it.
  useLayoutEffect(() => {
    document.documentElement.classList.add('js');
    return () => document.documentElement.classList.remove('js');
  }, []);
  const barAway = useBarAway();
  const headline = HERO.title.map((t) => t.text).join('');

  return (
    <div className="hm">
      <a className="hm-skip" href="#top">Skip to content</a>
      <header className={`hm-nav${barAway ? ' is-away' : ''}`}>
        <div className="hm-nav-in">
          <a className="hm-brand" href="#top" aria-label="RunTruck, back to the top"><span className="hm-mark" aria-hidden="true" />RunTruck</a>
          <nav className="hm-links" aria-label="Sections">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <div className="hm-nav-act">
            <Link className="hm-btn hm-btn-quiet" to="/login">{OPEN_APP}</Link>
            <a className="hm-btn" href={trialHref}>Start free trial</a>
          </div>
        </div>
      </header>

      <main id="top">
        <JourneyWorld>
          <h1>{headline}</h1>
          <p className="lead">{HERO.lede}</p>
          <div className="hm-actions">
            <a className="hm-btn" href={trialHref}>Start your {TRIAL}</a>
            <a className="hm-btn hm-btn-quiet" href="#journey">See how it works</a>
          </div>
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
              <div className="hm-dash-shot" data-slot="dashboard" data-kind="product" data-alt="The RunTruck dashboard">
                <img src={dashboard} width={1368} height={826} loading="lazy" decoding="async" alt="The RunTruck dashboard: revenue, loads delivered and active trucks for the week, total profit by day, on-time delivery, top lanes by profit and on-time delivery by customer." />
              </div>
              <figcaption>The dashboard, the week at a glance</figcaption>
            </figure>
          </div>
        </section>

        <section id="pricing" className="hm-pricing">
          <div className="container">
            <h2>One price per truck. Nothing held back.</h2>
            <div className="hm-plans">
              {PRICING.map((p) => (
                <article key={p.name} className={`hm-plan${p.featured ? ' is-featured' : ''}`}>
                  <h3>{p.name}</h3>
                  <p className="hm-fits">{p.fits}</p>
                  <p className="hm-price"><strong>{p.price}</strong><span>{p.unit}</span></p>
                  <p className="hm-note">{p.note}</p>
                  <a className={`hm-btn${p.featured ? '' : ' hm-btn-quiet'}`} href={p.name === 'Enterprise' ? salesHref : trialHref}>{p.cta}</a>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="start" className="hm-start">
          <div className="container hm-start-in">
            <div className="hm-start-text">
              <h2>Run your next load on RunTruck.</h2>
              <p>
                Tell us your company name and how many trucks you run. We set up your company, send your login,
                and your {TRIAL} begins.
              </p>
              <div className="hm-actions">
                {CONTACT_EMAIL && <a className="hm-btn" href={trialHref}>Start your {TRIAL}</a>}
                <Link className={`hm-btn${CONTACT_EMAIL ? ' hm-btn-quiet' : ''}`} to="/login">{CONTACT_EMAIL ? OPEN_APP : LOGIN_REQUIRED ? 'Log in to your account' : 'Open RunTruck'}</Link>
              </div>
            </div>
            <div className="hm-start-photo" data-slot="truck" data-alt="A truck at night, its lamps on">
              <img src={truckFront} width={2000} height={1058} loading="lazy" decoding="async" alt="" />
            </div>
          </div>
        </section>
      </main>

      <footer className="hm-footer">
        <div className="container">
          <p className="hm-mast" aria-hidden="true">RunTruck</p>
          <div className="hm-footer-row">
            <p>The transportation management system for trucking companies.</p>
            <nav aria-label="Footer">
              <a href="#journey">How it works</a>
              <a href="#product">Product</a>
              <a href="#pricing">Pricing</a>
              <Link to="/login">{OPEN_APP}</Link>
            </nav>
            <small>© {new Date().getFullYear()} RunTruck</small>
          </div>
        </div>
      </footer>
    </div>
  );
}
