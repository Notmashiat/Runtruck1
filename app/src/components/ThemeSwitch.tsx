import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { faMoon, faSun } from '@fortawesome/free-regular-svg-icons';
import { wantsDark } from '../lib/applySettings';
import { useSettings } from '../lib/settingsStore';
import { inkSwitch, warmInk } from '../lib/inkTransition';
import { Fa } from './Fa';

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
      <span className="ui-theme-icon is-sun" aria-hidden="true"><Fa icon={faSun} /></span>
      <span className="ui-theme-icon is-moon" aria-hidden="true"><Fa icon={faMoon} /></span>
      <span className="ui-theme-knob" aria-hidden="true">
        <span className="ui-theme-knob-face is-sun"><Fa icon={faSun} /></span>
        <span className="ui-theme-knob-face is-moon"><Fa icon={faMoon} /></span>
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
