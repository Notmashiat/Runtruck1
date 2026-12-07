import { useEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { wantsDark } from '../lib/applySettings';
import { useSettings } from '../lib/settingsStore';
import { inkSwitch, warmInk } from '../lib/inkTransition';

// The switch's two signs, drawn for it: a round sun with eight even rays and a plain crescent moon, solid, on
// a 24-unit square so that both sit dead centre and stay clean when they are ten pixels across. (They are
// sized and coloured like text: 1em, the current colour.)
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const Sign = ({ children }: { children: ReactNode }) => (
  <svg className="ui-theme-sign" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const Sun = () => (
  <Sign>
    <circle cx="12" cy="12" r="4.4" stroke="none" />
    {RAYS.map((deg) => <line key={deg} x1="12" y1="2.3" x2="12" y2="4.5" strokeWidth="2.2" transform={`rotate(${deg} 12 12)`} />)}
  </Sign>
);
const Moon = () => <Sign><path d="M20.1 14.8A9 9 0 1 1 9.2 3.9a8.2 8.2 0 0 0 10.9 10.9z" strokeWidth="1.4" /></Sign>;

// The light / dark switch itself: a sun and a moon, a knob that slides to
// the one in use. Each switch floods the page with the other theme like ink
// (lib/inkTransition.ts), spreading from the switch. `flip` makes the change
// (it must change the page there and then).
export function ThemeToggle({ dark, flip, className = '' }: { dark: boolean; flip: () => void; className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  // The ink is made ready ahead of the first switch.
  useEffect(warmInk, []);
  return (
    <button
      ref={button} type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`ui-theme${dark ? ' is-dark' : ''}${className ? ` ${className}` : ''}`} data-ink=""
      onClick={() => {
        // The knob sets off at once, ahead of the page: a big page takes the browser a moment to colour again
        // before the ink can move, and the press is answered meanwhile. (The change, when it is made, gives
        // the switch this same class, so nothing is undone.)
        button.current?.classList.toggle('is-dark');
        inkSwitch(button.current ?? { x: 0, y: window.innerHeight }, () => flushSync(flip));
      }}
    >
      <span className="ui-theme-icon is-sun" aria-hidden="true"><Sun /></span>
      <span className="ui-theme-icon is-moon" aria-hidden="true"><Moon /></span>
      <span className="ui-theme-knob" aria-hidden="true">
        <span className="ui-theme-knob-face is-sun"><Sun /></span>
        <span className="ui-theme-knob-face is-moon"><Moon /></span>
      </span>
    </button>
  );
}

// In the app, beside Settings in the sidebar: the same choice as Settings ›
// Appearance › Theme, saved for this account.
export function ThemeSwitch() {
  const [s, update] = useSettings();
  // The other theme from whichever is on at that moment: switched twice in a
  // hurry, the second switch takes back the first.
  return (
    <ThemeToggle
      dark={wantsDark(s.appearance)}
      flip={() => update((prev) => ({ ...prev, appearance: { ...prev.appearance, theme: wantsDark(prev.appearance) ? 'Light' : 'Dark' } }))}
    />
  );
}
