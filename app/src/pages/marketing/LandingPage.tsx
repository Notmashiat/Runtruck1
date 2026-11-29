import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, FAQS, FEATURES, INCLUDED, JOURNEY, PRICING, TRIAL } from '../../data/site';
import { LOGIN_REQUIRED } from '../../lib/account';
import { useReveal } from '../../lib/scrollFx';
import { applyTheme, getTheme, type Theme } from '../../lib/theme';
import { IntroReveal } from './IntroReveal';
import { OPEN_APP, salesHref, trialHref } from './links';
import '../../styles/landing.css';

// The public marketing page ('/'). It opens with a scroll-driven reveal onto
// the night, where a truck's headlamps and grille come at the camera and past
// it (IntroReveal.tsx); then a short, plain page: how it works, the product,
// pricing, questions and how to start. What it says lives in data/site.ts;
// the styles are styles/landing.css.

// Each item comes in a moment after the one before.
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

export function LandingPage() {
  const root = useReveal<HTMLDivElement>();
  const [theme, setTheme] = useState<Theme>(() => getTheme());
  // The top bar appears once the road has opened, and turns solid past it.
  const [revealed, setRevealed] = useState(false);
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const intro = document.querySelector<HTMLElement>('.rd-intro');
      setSolid(!!intro && window.scrollY > intro.offsetHeight - 72);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  return (
    <div className="rd" ref={root}>
      <header className={`rd-top${revealed || solid ? ' is-on' : ''}${solid ? ' is-solid' : ''}`}>
        <a className="rd-brand" href="#top"><span className="rd-mark" aria-hidden="true" />RunTruck</a>
        <nav aria-label="Sections">
          <a href="#journey">How it works</a>
          <a href="#product">Product</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button type="button" className="rd-icon" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode'}>
          {theme === 'dark' ? '☀' : '☾'}
        </button>
        <Link className="rd-btn is-quiet" to="/login">{OPEN_APP}</Link>
        <a className="rd-btn is-solid" href={trialHref}>Start free trial</a>
      </header>

      <main id="top">
        <IntroReveal onRevealed={setRevealed} />

        <section id="journey" className="rd-section">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>How it works</p>
            <h2 className="rd-h2" data-reveal style={nth(1)}>One load, from the rate con to the pay run.</h2>
            <ol className="rd-steps">
              {JOURNEY.map((j, i) => (
                <li key={j.key} data-reveal style={nth(i % 3)}>
                  <span className="rd-step-no">{String(i + 1).padStart(2, '0')} · {j.status}</span>
                  <h3>{j.title}</h3>
                  <p>{j.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="product" className="rd-section is-alt">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>The product</p>
            <h2 className="rd-h2" data-reveal style={nth(1)}>Everything the office runs on, in one place.</h2>
            <div className="rd-features">
              {FEATURES.map((f, i) => (
                <article key={f.title} data-reveal style={nth(i % 3)}>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="rd-section">
          <div className="rd-wrap">
            <p className="rd-kicker" data-reveal>Pricing</p>
            <h2 className="rd-h2" data-reveal style={nth(1)}>One price per truck. Nothing held back.</h2>
            <div className="rd-plans">
              {PRICING.map((p, i) => (
                <article key={p.name} className={`rd-plan${p.featured ? ' is-featured' : ''}`} data-reveal style={nth(i)}>
                  <div className="rd-plan-head"><h3>{p.name}</h3><span>{p.fits}</span></div>
                  <div className="rd-price"><strong>{p.price}</strong><span>{p.unit}</span></div>
                  <p>{p.note}</p>
                  <a className={`rd-btn is-block ${p.featured ? 'is-solid' : 'is-outline'}`} href={p.name === 'Enterprise' ? salesHref : trialHref}>{p.cta}</a>
                </article>
              ))}
            </div>
            <p className="rd-note" data-reveal>{INCLUDED.join(' · ')}</p>
          </div>
        </section>

        <section id="faq" className="rd-section is-alt">
          <div className="rd-wrap rd-faq">
            <div>
              <p className="rd-kicker" data-reveal>Questions</p>
              <h2 className="rd-h2" data-reveal style={nth(1)}>Straight answers.</h2>
            </div>
            <div className="rd-faq-list" data-reveal style={nth(2)}>
              {FAQS.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="start" className="rd-section rd-start">
          <div className="rd-wrap" data-reveal>
            <h2 className="rd-h2">Run your next load on RunTruck.</h2>
            <p>Tell us your company name and how many trucks you run. We set up your company, send your login, and your {TRIAL} begins.</p>
            <div className="rd-cta">
              {CONTACT_EMAIL && <a className="rd-btn is-solid is-lg" href={trialHref}>Start your {TRIAL}</a>}
              <Link className={`rd-btn is-lg ${CONTACT_EMAIL ? 'is-outline' : 'is-solid'}`} to="/login">
                {CONTACT_EMAIL ? OPEN_APP : LOGIN_REQUIRED ? 'Log in to your account' : 'Open RunTruck'}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="rd-footer">
        <div className="rd-wrap rd-footer-in">
          <span className="rd-brand"><span className="rd-mark" aria-hidden="true" />RunTruck</span>
          <nav aria-label="Footer">
            <a href="#journey">How it works</a>
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">{OPEN_APP}</Link>
          </nav>
          <small>© {new Date().getFullYear()} RunTruck</small>
        </div>
      </footer>
    </div>
  );
}
