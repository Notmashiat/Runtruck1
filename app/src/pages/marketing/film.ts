// The world as a film: the miniature world drawn ahead of time, a picture for each moment of the scroll, and
// played back as the page is scrolled, in place of drawing it in 3D on the reader's computer (which a busy
// laptop could not always keep up with). What is laid over the world stays live: the light on the roads, the
// place names, your truck's label, the words and the screens. Each picture comes with where the camera was when
// it was drawn, so all of that is put exactly where the picture has it.
//
// How it is made: the page is opened with ?capture in a browser that draws in software, the scene moved on a
// fixed step at a time and each picture taken (JourneyWorld.tsx: capture), the opening at even places through it
// and then the journey with the page asked for a steadily rising moment; the pictures are put together as a
// video, one for the day and one for the night, for a wide window and for a phone (public/film/; lab/film).
//
// Played as the page is scrolled: the picture to show is chosen from where the page is (through the opening, how
// far it is scrolled; along the journey, the moment it asks for), eased so that a scroll's steps do not jolt it.
// Scrolled on, the video plays forward to it, as fast as it must to get there in a moment: playing is what a
// video does smoothly, a picture every time the screen shows one. Scrolled back, or a long way at once, it is
// sought (each seek a moment's work for the browser, so one at a time, the last asked for meanwhile next).

export type FilmKind = 'desk' | 'phone';

// One picture's record: the moment the page asked for, where your truck was, where the camera was, where it held
// the truck on the screen, and what the truck's label said.
export interface FilmFrame { want: number; u: number; tx: number; ty: number; z: number; fx: number; fy: number; says: string }

export interface FilmData {
  fps: number;
  w: number; h: number;      // the window it was drawn for, in CSS pixels
  near: number;              // the camera's scale along the journey there
  lead: number;              // how many of its pictures are the opening's
  frames: FilmFrame[];
}

interface Raw { fps: number; w: number; h: number; near: number; lead: number; says: string[]; f: number[][] }

export const filmData = (raw: Raw): FilmData => ({
  fps: raw.fps, w: raw.w, h: raw.h, near: raw.near, lead: raw.lead,
  frames: raw.f.map(([want, u, tx, ty, z, fx, fy, s]) => ({ want, u, tx, ty, z, fx, fy, says: raw.says[s] ?? '' })),
});

// Which picture (a fraction between two, to be eased toward) the page is at: through the opening, by how far it
// is scrolled (0 to 1); along the journey, by the moment it asks for, between the two pictures drawn either side
// of it. At the journey's end, the last picture: the truck arrived.
export function filmAt(d: FilmData, gone: number, want: number): number {
  const L = d.lead, f = d.frames, n = f.length;
  if (L > 1 && gone < 1) return Math.max(0, gone) * (L - 1);
  if (n <= L) return n - 1;
  // (The pictures drawn after the page reached the end, as the truck caught it up, all ask for the same moment:
  // at the end, the film plays on through them to the last.)
  if (want >= f[n - 1].want - 1e-3) return n - 1;
  if (want <= f[L].want) return L;
  let lo = L, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (f[mid].want <= want) lo = mid; else hi = mid;
  }
  const a = f[lo].want, b = f[hi].want;
  return lo + (b > a ? (want - a) / (b - a) : 0);
}

// How the film is laid over a window: at the scale the page's camera would use there (but never so small that
// it leaves an edge of the window bare), and moved so that the truck is held where the page holds it (as near
// as the picture's edges allow).
export function filmFit(d: FilmData, w: number, h: number, near: number) {
  return Math.max(near / d.near, w / d.w, h / d.h);
}

interface Reel { el: HTMLVideoElement; dark: boolean; asked: number; shown: number; next: number; seeking: boolean; loaded: boolean; playing: boolean; noPlay: boolean }

export interface Film {
  readonly kind: FilmKind;
  readonly data: FilmData | null;
  // The picture now shown, and its record (null until one is).
  frame(): FilmFrame | null;
  // Nothing of the film come yet, not even what it is: it may not play here at all.
  waiting(): boolean;
  // Moves on a frame: where the page is, and the frame's time in seconds (0: jump straight there).
  step(gone: number, want: number, dt: number): void;
  // Laid over the window, the truck held at (fx, fy): where the camera is then, for what is laid over it.
  place(w: number, h: number, near: number, fx: number, fy: number): { z: number; tx: number; ty: number } | null;
  theme(dark: boolean): void;
  dispose(): void;
}

const EASE = 12;          // how quickly the picture follows the page (a spring's rate, a second)
const LEAP = 90;          // pictures: further than this, it goes straight there
const SYNC_AFTER = 400;   // ms with the page still before the other theme's film is brought to the same picture
const PLAY_MAX = 45;      // pictures ahead: as far as it plays to (further, it seeks)
const PLAY_IN = 0.15;     // seconds it plays to get there in, at up to 8 times its speed

export function makeFilm(host: HTMLElement, kind: FilmKind, dark: boolean, opts: { base?: string; onShown: () => void; onFail: () => void }): Film {
  const base = opts.base ?? '/film/';
  let data: FilmData | null = null, gone = false;
  let pos = -1, vel = 0, target = 0, still = 0;
  let active: Reel;
  const placed = { s: 0, dx: NaN, dy: NaN, w: 0, h: 0 };

  const reel = (isDark: boolean): Reel => {
    const el = document.createElement('video');
    el.muted = true;
    el.defaultMuted = true;
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.setAttribute('muted', '');
    el.disablePictureInPicture = true;
    el.setAttribute('disableremoteplayback', '');
    el.setAttribute('aria-hidden', 'true');
    el.tabIndex = -1;
    el.preload = 'none';
    el.style.visibility = 'hidden';
    host.append(el);
    const r: Reel = { el, dark: isDark, asked: -1, shown: -1, next: -1, seeking: false, loaded: false, playing: false, noPlay: false };
    el.addEventListener('pause', () => { r.playing = false; });
    // (As it plays, the picture shown is each one the screen shows, as the browser says; where it cannot say, where
    // the video is, read each frame: drive.)
    if ('requestVideoFrameCallback' in el) {
      const each = (_now: number, meta: VideoFrameCallbackMetadata) => {
        if (gone) return;
        if (r.playing && data) {
          r.shown = Math.max(0, Math.min(data.frames.length - 1, Math.floor(meta.mediaTime * data.fps + 0.01)));
          if (r === active) show();
          opts.onShown();
        }
        el.requestVideoFrameCallback(each);
      };
      el.requestVideoFrameCallback(each);
    }
    el.addEventListener('loadedmetadata', () => { r.loaded = true; if (r.next >= 0) seek(r, r.next); });
    el.addEventListener('seeked', () => {
      r.seeking = false;
      r.shown = r.asked;
      if (r === active) show();
      if (r.next >= 0 && r.next !== r.asked) seek(r, r.next);
      opts.onShown();
    });
    el.addEventListener('error', () => { if (r === active && r.shown < 0) opts.onFail(); });
    return r;
  };
  const light = reel(false), night = reel(true);
  active = dark ? night : light;
  const load = (r: Reel) => {
    if (r.el.src || !data) return;
    r.el.preload = 'auto';
    r.el.src = `${base}${kind}-${r.dark ? 'dark' : 'light'}.mp4`;
    r.el.load();
    // (A phone that waits to be asked before it fetches any of a video: asked, by playing it, silent, a moment.)
    window.setTimeout(() => {
      if (gone || r.el.readyState > 0) return;
      r.el.play().then(() => { r.el.pause(); if (r.next >= 0) { r.asked = -1; r.seeking = false; seek(r, r.next); } }, () => undefined);
    }, 1500);
  };
  // (Asked for a picture: the video seeks to the middle of it. One request at a time; the last asked for meanwhile
  // is asked for next.)
  function seek(r: Reel, i: number) {
    r.next = i;
    if (!r.loaded || r.seeking || i === r.asked || !data) return;
    if (r.playing) { r.el.pause(); r.playing = false; }
    r.asked = i;
    r.seeking = true;
    r.el.currentTime = (i + 0.5) / data.fps;
  }
  // (Asked for a picture as the page moves: played forward to, a little way on; otherwise sought.)
  const timed = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  function drive(r: Reel, i: number) {
    if (!data || !r.loaded || r.seeking || r.noPlay) { seek(r, i); return; }
    const last = data.frames.length - 1;
    const at = r.el.currentTime * data.fps - 0.5, ahead = i - at;
    if (ahead > 0.75 && ahead < PLAY_MAX) {
      r.next = i;
      const rate = Math.min(8, Math.max(0.25, ahead / (data.fps * PLAY_IN)));
      if (Math.abs(r.el.playbackRate - rate) > 0.05 * rate) r.el.playbackRate = rate;
      if (!r.playing) {
        r.playing = true;
        // (Where it may not play by itself, as on a phone saving power: sought, from then on.)
        r.el.play().catch(() => { r.playing = false; r.noPlay = true; r.asked = -1; seek(r, r.next); });
      }
      if (!timed) { r.shown = Math.max(0, Math.min(last, Math.floor(r.el.currentTime * data.fps))); if (r === active) show(); }
      return;
    }
    if (r.playing) {
      r.el.pause();
      r.playing = false;
      // (Where it stopped; a picture or two past where it was going is left as it is, not sought back to.)
      const here = Math.max(0, Math.min(last, Math.round(at)));
      r.shown = here;
      r.asked = i < here && here - i <= 2 ? i : here;
    }
    seek(r, i);
  }
  // (The active film is the one seen, once it has a picture; until then the other, if it has one.)
  function show() {
    const other = active === light ? night : light;
    const on = active.shown >= 0 ? active : other.shown >= 0 ? other : null;
    light.el.style.visibility = on === light ? 'visible' : 'hidden';
    night.el.style.visibility = on === night ? 'visible' : 'hidden';
  }
  const seen = () => (active.shown >= 0 ? active : (active === light ? night : light).shown >= 0 ? (active === light ? night : light) : null);

  // (A browser that cannot play the film at all: the world is drawn live instead.)
  if (!light.el.canPlayType('video/mp4; codecs="avc1.640028"')) queueMicrotask(() => { if (!gone) opts.onFail(); });
  else fetch(`${base}${kind}.json`).then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status))))).then((raw: Raw) => {
    if (gone) return;
    data = filmData(raw);
    host.style.width = `${data.w}px`;
    host.style.height = `${data.h}px`;
    load(active);
    seek(active, Math.round(target));
  }, () => { if (!gone) opts.onFail(); });

  return {
    kind,
    get data() { return data; },
    waiting() { return !data || (active.shown < 0 && active.el.readyState < 1); },
    frame() {
      const r = seen();
      return r && data ? data.frames[Math.min(data.frames.length - 1, r.shown)] : null;
    },
    step(gonePart, want, dt) {
      if (!data) return;
      target = filmAt(data, gonePart, want);
      if (pos < 0 || !dt || Math.abs(target - pos) > LEAP) { pos = target; vel = 0; }
      else if (pos !== target || vel !== 0) {
        vel += (EASE * EASE * (target - pos) - 2 * EASE * vel) * dt;
        pos += vel * dt;
        if (Math.abs(target - pos) < 0.02 && Math.abs(vel) < 0.05) { pos = target; vel = 0; }
      }
      const i = Math.max(0, Math.min(data.frames.length - 1, Math.round(pos)));
      const now = performance.now();
      if (i !== active.next) still = now;
      drive(active, i);
      // The other theme's film, once this one has all come: brought to the same picture while the page is still,
      // so that a change of theme shows the same moment at once.
      const other = active === light ? night : light;
      const all = active.el.buffered.length > 0 && active.el.duration > 0 && active.el.buffered.end(active.el.buffered.length - 1) >= active.el.duration - 0.05;
      if (all && now - still > SYNC_AFTER) {
        load(other);
        if (active.shown >= 0 && other.next !== active.shown) seek(other, active.shown);
      }
    },
    place(w, h, near, fx, fy) {
      const fr = this.frame();
      if (!fr || !data) return null;
      const s = filmFit(data, w, h, near);
      const dx = Math.min(0, Math.max(w - data.w * s, fx - fr.fx * s));
      const dy = Math.min(0, Math.max(h - data.h * s, fy - fr.fy * s));
      if (s !== placed.s || dx !== placed.dx || dy !== placed.dy) {
        placed.s = s; placed.dx = dx; placed.dy = dy;
        host.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${s})`;
      }
      return { z: fr.z * s, tx: fr.tx * s + dx, ty: fr.ty * s + dy };
    },
    theme(isDark) {
      const next = isDark ? night : light;
      if (next === active) return;
      if (active.playing) active.el.pause();
      active = next;
      load(active);
      if (pos >= 0 && data) seek(active, Math.max(0, Math.min(data.frames.length - 1, Math.round(pos))));
      show();
    },
    dispose() {
      gone = true;
      for (const r of [light, night]) { r.el.pause(); r.el.removeAttribute('src'); r.el.load(); r.el.remove(); }
    },
  };
}
