// Applies the theme before the page paints, so there is no flash of the
// other one (the same rule as lib/theme.ts): the landing page is dark unless
// it has been switched to day there; everywhere else it is the app's saved
// theme, dark unless light has been chosen. The landing page also always
// opens at its top, so the browser is told not to scroll it back on a reload, and in its own paper colour
// from the first moment (data-landing: styles/landing.css), before the page itself is there. Kept as its own small file (not inline in index.html) so the site
// can forbid inline scripts in its Content-Security-Policy.
try {
  var landing = location.pathname === '/';
  if (landing && 'scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (landing) document.documentElement.dataset.landing = '';
  var dark = landing ? localStorage.getItem('runtruck-landing-theme') !== 'light' : localStorage.getItem('runtruck-theme') !== 'light';
  if (dark) document.documentElement.dataset.theme = 'dark';
  // Classic dark mode (Settings › Appearance › Dark mode style).
  if (localStorage.getItem('runtruck-dark-style') === 'classic') document.documentElement.dataset.dark = 'classic';
  // White day mode (Settings › Appearance › Light mode style); Sand is the default.
  if (localStorage.getItem('runtruck-light-style') === 'white') document.documentElement.dataset.light = 'white';
} catch {
  // Storage is blocked: dark, the default.
  document.documentElement.dataset.theme = 'dark';
}
