// Light or dark for the whole site. The choice is kept in localStorage and
// applied as data-theme on <html>, which shell.css (the app) and app.css (the
// marketing site) key their colour tokens off.
import { readText, removeKey, writeText } from './storage';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'runtruck-theme';
const DARK_STYLE_KEY = 'runtruck-dark-style';
const LIGHT_STYLE_KEY = 'runtruck-light-style';

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

// The landing page ('/') has a theme of its own, kept apart from the app's
// (which follows each person's Appearance setting): day, unless it has been
// switched to night with the switch in its top bar. While the landing page is
// showing, it is the one the page wears.
const LANDING_KEY = 'runtruck-landing-theme';
let onLanding = false;

export function landingTheme(): Theme {
  return readText(LANDING_KEY) === 'dark' ? 'dark' : 'light';
}

export function setLandingTheme(theme: Theme) {
  writeText(LANDING_KEY, theme);
  if (!onLanding) return;
  if (held) waiting = theme;
  else document.documentElement.dataset.theme = theme;
}

// Day unless night has been chosen.
const appTheme = (): Theme => (readText(STORAGE_KEY) === 'dark' ? 'dark' : 'light');

// Day is the default everywhere. Night was until release 1.70, and it was saved
// as if it had been chosen: so once, in each browser, what is saved is put to
// day (public/theme-init.js does the same before the page paints); a choice
// made after that is kept. (Each account's own Appearance setting is put to
// day once in the same way: lib/settingsStore.ts.)
const DAY_DEFAULT_KEY = 'runtruck-day-default';
function dayByDefault() {
  if (readText(DAY_DEFAULT_KEY) === '1') return;
  removeKey(LANDING_KEY);
  writeText(STORAGE_KEY, 'light');
  writeText(DAY_DEFAULT_KEY, '1');
}

// Puts the landing page's theme on. Returns what puts the app's back, for
// when the landing page is left.
export function wearLandingTheme(): () => void {
  onLanding = true;
  document.documentElement.dataset.theme = landingTheme();
  // (The document is the landing page's paper while it is: public/theme-init.js says so before the page is there.)
  document.documentElement.dataset.landing = '';
  return () => {
    onLanding = false;
    delete document.documentElement.dataset.landing;
    document.documentElement.dataset.theme = appTheme();
  };
}

// While ink is still spreading over the page (lib/inkTransition.ts), the
// page keeps wearing the theme it has: one asked for meanwhile is saved as
// usual, and put on when the ink lets go.
let held = false;
let waiting: Theme | null = null;

export function applyTheme(theme: Theme) {
  if (onLanding) {
    // The landing page wears its own.
  } else if (held) waiting = theme;
  else document.documentElement.dataset.theme = theme;
  // Only when it changed: this runs on every settings change.
  if (readText(STORAGE_KEY) !== theme) writeText(STORAGE_KEY, theme);
}

// Keeps the page in the theme it is wearing. Returns what lets go again,
// putting on whichever theme was asked for last in the meantime.
export function holdTheme(): () => void {
  held = true;
  return () => {
    if (!held) return;
    held = false;
    if (waiting) document.documentElement.dataset.theme = waiting;
    waiting = null;
  };
}

// The theme the app has asked for: what the page wears, unless it is being held.
export function wantedTheme(): Theme {
  return waiting ?? getTheme();
}

// Which dark mode is used (data-dark="classic" for Classic; none for
// Midnight), also kept so public/theme-init.js can apply it before paint.
export function applyDarkStyle(style: 'midnight' | 'classic') {
  if (style === 'classic') document.documentElement.dataset.dark = 'classic';
  else delete document.documentElement.dataset.dark;
  if (readText(DARK_STYLE_KEY) !== style) writeText(DARK_STYLE_KEY, style);
}

// Which day mode is used (data-light="white" for White; none for Sand,
// the default), also kept so public/theme-init.js can apply it before paint.
export function applyLightStyle(style: 'sand' | 'white') {
  if (style === 'white') document.documentElement.dataset.light = 'white';
  else delete document.documentElement.dataset.light;
  if (readText(LIGHT_STYLE_KEY) !== style) writeText(LIGHT_STYLE_KEY, style);
}

// Runs before the first React render. public/theme-init.js applies the same
// choice even earlier, before the stylesheet paints.
export function initTheme() {
  dayByDefault();
  onLanding = window.location.pathname === '/';
  document.documentElement.dataset.theme = onLanding ? landingTheme() : appTheme();
  if (readText(DARK_STYLE_KEY) === 'classic') document.documentElement.dataset.dark = 'classic';
  if (readText(LIGHT_STYLE_KEY) === 'white') document.documentElement.dataset.light = 'white';
}
