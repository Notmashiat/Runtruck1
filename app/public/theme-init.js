// Applies the theme before the page paints, so there is no flash of the
// other one (the same rule as lib/theme.ts): day is the default everywhere.
// The landing page is day unless it has been switched to night there;
// everywhere else it is the app's saved theme, day unless night has been
// chosen. (Night was the default until release 1.70 and was saved as if it had
// been chosen, so once, in each browser, what is saved is put to day; a choice
// made after that is kept.) The landing page also always
// opens at its top, so the browser is told not to scroll it back on a reload, and in its own paper colour
// from the first moment (data-landing: styles/landing.css), before the page itself is there. Kept as its own small file (not inline in index.html) so the site
// can forbid inline scripts in its Content-Security-Policy.
try {
  var landing = location.pathname === '/';
  if (landing && 'scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (landing) document.documentElement.dataset.landing = '';
  if (localStorage.getItem('runtruck-day-default') !== '1') {
    localStorage.removeItem('runtruck-landing-theme');
    localStorage.setItem('runtruck-theme', 'light');
    localStorage.setItem('runtruck-day-default', '1');
  }
  var dark = landing ? localStorage.getItem('runtruck-landing-theme') === 'dark' : localStorage.getItem('runtruck-theme') === 'dark';
  if (dark) document.documentElement.dataset.theme = 'dark';
  // Classic dark mode (Settings › Appearance › Dark mode style).
  if (localStorage.getItem('runtruck-dark-style') === 'classic') document.documentElement.dataset.dark = 'classic';
  // White day mode (Settings › Appearance › Light mode style); Sand is the default.
  if (localStorage.getItem('runtruck-light-style') === 'white') document.documentElement.dataset.light = 'white';
} catch {
  // Storage is blocked: day, the default.
}
