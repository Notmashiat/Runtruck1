import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { faMoon, faSun } from '@fortawesome/free-regular-svg-icons';
import { useSettings } from '../lib/settingsStore';
import { inkSwitch } from '../lib/inkTransition';
import { Fa } from './Fa';

// Light or dark, beside Settings in the sidebar: one switch, the same choice
// as Settings › Appearance › Theme, saved for this account. Each switch
// floods the page with the other theme like ink (lib/inkTransition.ts),
// spreading from the switch itself.
export function ThemeSwitch() {
  const [s, update] = useSettings();
  const button = useRef<HTMLButtonElement>(null);
  const theme = s.appearance.theme;
  const dark = theme === 'Dark' || (theme === 'System' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));

  const toggle = () => {
    const next = dark ? 'Light' : 'Dark';
    const box = button.current?.getBoundingClientRect();
    const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: window.innerHeight };
    // The page must have changed by the time the transition looks at it.
    inkSwitch(origin, () => flushSync(() => update((prev) => ({ ...prev, appearance: { ...prev.appearance, theme: next } }))));
  };

  return (
    <button
      ref={button} type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`ui-theme${dark ? ' is-dark' : ''}`} onClick={toggle}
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
