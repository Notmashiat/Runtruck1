// Light or dark for the whole site. The choice is kept in localStorage and
// applied as data-theme on <html>, which shell.css (the app) and app.css (the
// marketing site) key their colour tokens off.
import { readText, writeText } from './storage';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'runtruck-theme';
const DARK_STYLE_KEY = 'runtruck-dark-style';
const LIGHT_STYLE_KEY = 'runtruck-light-style';

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

// The landing page ('/') has a theme of its own: dark, unless someone has
// switched it to day there. It is kept apart from the app's theme, which
// follows each person's Appearance setting, so neither changes the other.
// While the landing page is showing, it is the one the page wears.
const LANDING_KEY = 'runtruck-landing-theme';
let onLanding = false;

export function landingTheme(): Theme {
  return readText(LANDING_KEY) === 'light' ? 'light' : 'dark';
}

export function setLandingTheme(theme: Theme) {
  writeText(LANDING_KEY, theme);
  if (onLanding) document.documentElement.dataset.theme = theme;
}

const appTheme = (): Theme => (readText(STORAGE_KEY) === 'dark' ? 'dark' : 'light');

// Puts the landing page's theme on. Returns what puts the app's back, for
// when the landing page is left.
export function wearLandingTheme(): () => void {
  onLanding = true;
  document.documentElement.dataset.theme = landingTheme();
  return () => {
    onLanding = false;
    document.documentElement.dataset.theme = appTheme();
  };
}

export function applyTheme(theme: Theme) {
  if (!onLanding) document.documentElement.dataset.theme = theme;
  // Only when it changed: this runs on every settings change.
  if (readText(STORAGE_KEY) !== theme) writeText(STORAGE_KEY, theme);
}

// Which dark mode is used (data-dark="classic" for Classic; none for
// Midnight), also kept so public/theme-init.js can apply it before paint.
export function applyDarkStyle(style: 'midnight' | 'classic') {
  if (style === 'classic') document.documentElement.dataset.dark = 'classic';
  else delete document.documentElement.dataset.dark;
  if (readText(DARK_STYLE_KEY) !== style) writeText(DARK_STYLE_KEY, style);
}

// Which day mode is used (data-light="white" for White; none for Beige,
// the default), also kept so public/theme-init.js can apply it before paint.
export function applyLightStyle(style: 'beige' | 'white') {
  if (style === 'white') document.documentElement.dataset.light = 'white';
  else delete document.documentElement.dataset.light;
  if (readText(LIGHT_STYLE_KEY) !== style) writeText(LIGHT_STYLE_KEY, style);
}

// Runs before the first React render. public/theme-init.js applies the same
// choice even earlier, before the stylesheet paints.
export function initTheme() {
  onLanding = window.location.pathname === '/';
  document.documentElement.dataset.theme = onLanding ? landingTheme() : appTheme();
  if (readText(DARK_STYLE_KEY) === 'classic') document.documentElement.dataset.dark = 'classic';
  if (readText(LIGHT_STYLE_KEY) === 'white') document.documentElement.dataset.light = 'white';
}
