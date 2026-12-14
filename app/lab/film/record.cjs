// node record.cjs <port> <out-dir> <theme> <w> <h> <dpr> [leadFrames] [wantTo] [speed]
// Records the scroll-driven film of the world: the opening (scrolled down through it, leadFrames pictures), then
// the journey, the page asked for `want` rising steadily at `speed` units a second, a picture each 1/30 s of the
// scene's time, until the truck has reached `wantTo`. Writes NNNNN.png and frames.json (each picture's camera).
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [port, out, theme = 'light', W = '1600', H = '900', DPR = '1', LEAD = '40', TO = '4210', SPEED = '230'] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR })).newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)));
  await p.addInitScript((t) => { try { localStorage.setItem('runtruck-landing-theme', t); localStorage.setItem('runtruck-day-default', '1'); localStorage.setItem('runtruck-ink', 'off'); } catch {} }, theme);
  await p.goto(`http://localhost:${port}/?capture&quality=ultra`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('.jw-cover')?.classList.contains('is-gone'), null, { timeout: 400000 });
  await p.waitForTimeout(1500);
  const g = await p.evaluate(() => { const el = document.querySelector('.jw'); const top = el.getBoundingClientRect().top + scrollY; const lead = document.querySelector('.jw-lead')?.offsetHeight ?? 0; return { top, lead }; });
  const frames = [];
  let n = 0;
  const grab = async (want, part, settle = false) => {
    const r = await p.evaluate(([w, st]) => window.__jwCapture(w, st), [want, settle]);
    fs.writeFileSync(`${out}/${String(n).padStart(5, '0')}.png`, Buffer.from(r.png.split(',')[1], 'base64'));
    delete r.png;
    frames.push({ n, part, ...r });
    n++;
  };
  const t0 = Date.now();
  // The opening, scrolled through to where the journey begins: a picture at each of LEAD places evenly through it,
  // the camera settled there (its zoom and framing where that scroll has them).
  const leadEnd = g.top + g.lead;
  for (let i = 0; i < +LEAD; i++) {
    await p.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), g.top + (i / (+LEAD - 1)) * g.lead - (i === +LEAD - 1 ? 1 : 0));
    await p.waitForTimeout(120);
    await grab(undefined, 'lead', true);
  }
  // The journey: the page asks for want, rising steadily; the scene follows as it does for a reader.
  let want = 0, last = null;
  for (let i = 0; i < 6000; i++) {
    want = Math.min(+TO, want + +SPEED / 30);
    await grab(want, 'journey');
    last = frames[frames.length - 1];
    if (want >= +TO && Math.abs(last.u - +TO) < 0.5) break;
    if (i % 50 === 0) console.log(`frame ${n}: want ${want.toFixed(0)} u ${last.u.toFixed(0)} (${((Date.now() - t0) / n / 1000).toFixed(2)} s a frame)`);
  }
  fs.writeFileSync(`${out}/frames.json`, JSON.stringify({ theme, w: +W, h: +H, dpr: +DPR, fps: 30, lead: { frames: +LEAD, end: leadEnd }, frames }));
  console.log(`done: ${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await b.close();
})();
