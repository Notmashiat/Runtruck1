import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { faMoon, faSun } from '@fortawesome/free-regular-svg-icons';
import { wantsDark } from '../lib/applySettings';
import { useSettings } from '../lib/settingsStore';
import { inkSwitch, warmInk } from '../lib/inkTransition';
import { Fa } from './Fa';

// Light or dark, beside Settings in the sidebar: one switch, the same choice
// as Settings › Appearance › Theme, saved for this account. Each switch
// floods the page with the other theme like ink (lib/inkTransition.ts),
// spreading from the switch itself.
export function ThemeSwitch() {
  const [s, update] = useSettings();
  const button = useRef<HTMLButtonElement>(null);
  const dark = wantsDark(s.appearance);
  // The ink is made ready ahead of the first switch.
  useEffect(warmInk, []);

  const toggle = () => {
    // The page must have changed by the time the transition looks at it. The
    // other theme from whichever is on at that moment: switched twice in a
    // hurry, the second switch takes back the first.
    inkSwitch(button.current ?? { x: 0, y: window.innerHeight }, () =>
      flushSync(() => update((prev) => ({ ...prev, appearance: { ...prev.appearance, theme: wantsDark(prev.appearance) ? 'Light' : 'Dark' } }))));
  };

  return (
    <button
      ref={button} type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`ui-theme${dark ? ' is-dark' : ''}`} onClick={toggle} data-ink=""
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
