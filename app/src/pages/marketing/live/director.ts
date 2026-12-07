// The live demo's pointer: shows what is being pressed. For each move of a
// panel's script (panels.ts) it finds the control in the live page (never by
// fixed coordinates), brings it into view, glides there, presses it (a
// pressed look and a coral ring going out) and then really clicks it, so the
// app answers as it would to a person; or it only points, with a ring.
// With "reduce motion" there is no gliding: the control is ringed and the
// click happens. Every step can be cancelled at once (the visitor scrolled
// on, or took over): nothing is left pressed or ringed.
import { findTarget, type Move } from './panels';

// How long the pointer takes to glide a distance (design px): unhurried but brisk.
export function glideMs(dx: number, dy: number): number {
  return Math.round(Math.min(1100, Math.max(450, 380 + Math.hypot(dx, dy) * 0.55)));
}

// Where to point on a control: its middle, or near its start when it is wide
// (a table row), so the pointer lands on words.
export function aimAt(r: { left: number; top: number; width: number; height: number }): { x: number; y: number } {
  return { x: r.left + Math.min(r.width / 2, 48), y: r.top + r.height / 2 };
}

// The view's new scroll position that brings [top, top + height) into it with
// a margin, or null when it is in view already. It scrolls only as far as it
// must (what is below comes up to the bottom edge, what is above down to the
// top), so as much of the panel's part of the page stays in view as can.
// `limit` is the furthest it scrolls.
export function scrollFor(viewTop: number, viewH: number, top: number, height: number, limit: number, margin = 48): number | null {
  if (top >= viewTop + margin && top + height <= viewTop + viewH - margin) return null;
  const want = top < viewTop + margin || height > viewH - 2 * margin ? top - margin : top + height - viewH + margin;
  let next = Math.round(Math.max(0, Math.min(limit, want)));
  // (Close to either end, it goes all the way, when what is wanted still shows there: never a view stopped a
  // few px into the page, its first row (a header, a switch) half cut by the panel's rounded edge.)
  if (next > 0 && next < 2 * margin && top + height <= viewH) next = 0;
  else if (next < limit && limit - next < 2 * margin && top >= limit) next = limit;
  return next === viewTop ? null : next;
}

// The top (less a small gap) of the first of the page's rows, down to three levels in, that starts at or
// after `from` in the view's scrolled px; or null.
export function rowAfter(page: HTMLElement, view: HTMLElement, k: number, from: number): number | null {
  const vt = view.getBoundingClientRect().top;
  let best: number | null = null;
  const walk = (el: Element, depth: number) => {
    for (const c of Array.from(el.children)) {
      const r = c.getBoundingClientRect();
      if (r.height <= 0) continue;
      const top = Math.round((r.top - vt) / k + view.scrollTop) - 8;
      if (top >= from && (best === null || top < best)) best = top;
      if (depth < 3) walk(c, depth + 1);
    }
  };
  walk(page, 0);
  return best;
}

// Resolves after `ms`, or rejects when the signal aborts.
export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('cancelled', 'AbortError')); return; }
    const t = window.setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
    const stop = () => { window.clearTimeout(t); reject(new DOMException('cancelled', 'AbortError')); };
    signal.addEventListener('abort', stop, { once: true });
  });
}

// The element once it is there (the page may still be loading), or null after `ms`.
export async function waitFor<T>(find: () => T | null, ms: number, signal: AbortSignal, every = 100): Promise<T | null> {
  for (let left = ms; ; left -= every) {
    const found = find();
    if (found) return found;
    if (left <= 0) return null;
    await wait(every, signal);
  }
}

export interface Stage {
  // The page's box drawn at design size and scaled (the pointer lives in it, in design px).
  scaled: HTMLElement;
  // What scrolls the page within the panel.
  view: HTMLElement;
  // Where the page is (what the targets are looked for in).
  page: HTMLElement;
  pointer: HTMLElement;
  scale: () => number;
  reduced: boolean;
  // Told what is being done, for screen readers ('' when done).
  say?: (words: string) => void;
}

const PRESS_MS = 170;
const DWELL_MS = 700;

// Plays a script. Resolves when done; rejects with an AbortError when cancelled.
export async function play(script: Move[], s: Stage, signal: AbortSignal): Promise<void> {
  const marked = new Set<HTMLElement>();
  const unmark = () => {
    marked.forEach((el) => el.classList.remove('lv-press', 'lv-ring'));
    marked.clear();
  };
  const cleanUp = () => {
    unmark();
    s.pointer.classList.remove('is-on', 'is-down');
    s.say?.('');
  };
  signal.addEventListener('abort', cleanUp, { once: true });
  let at = { x: NaN, y: NaN };
  // The pointer's clicks never take the visitor's keyboard: what the app focuses
  // as it answers (a message box, a dialog's field) gives the focus back.
  let handBack: Element | null = null;
  const keepFocus = () => {
    const now = document.activeElement;
    if (handBack === null || !(now instanceof HTMLElement) || !s.scaled.contains(now) || s.scaled.contains(handBack)) return;
    now.blur();
    if (handBack instanceof HTMLElement && handBack !== document.body) handBack.focus({ preventScroll: true });
  };
  try {
    for (const move of script) {
      if (move.unless && findTarget(s.page, move.unless)) continue;
      const el = await waitFor(() => findTarget(s.page, move.to), 3000, signal);
      if (!el) continue;
      unmark();
      // In view first.
      const k = s.scale() || 1;
      // (In a popup that scrolls (a sheet or dialog on a short panel), the popup is what scrolls: it stands
      // over the page, which scrolling would not move it in.)
      const pop = el.closest<HTMLElement>('.rp-sheet, dialog');
      const box = pop && s.scaled.contains(pop) && pop.scrollHeight > pop.clientHeight + 1 ? pop : s.view;
      const vr = box.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      // (What must be in view: where it is pressed, or the head of what is pointed at.)
      const top = (er.top - vr.top) / k + box.scrollTop;
      const h = er.height / k;
      const [bandTop, band] = move.act === 'press' ? [top + h / 2 - 16, 32] : [top, Math.min(h, 120)];
      let to = scrollFor(box.scrollTop, box.clientHeight, bandTop, band, box.scrollHeight - box.clientHeight, 24);
      // (Stopped a little way into the page, short of its end: on to the next row's top instead, so the first
      // row (the page's bar, its switches) is not left half cut by the panel's rounded edge.)
      if (to !== null && to > 0 && to < 96 && box === s.view) {
        const edge = rowAfter(s.page, box, k, to);
        if (edge !== null && edge - to < 72 && bandTop >= edge + 8 && bandTop + band <= edge + box.clientHeight - 8) to = edge;
      }
      // (Across too: on a phone the panel shows a part of the page's width.)
      const left = (er.left - vr.left) / k + box.scrollLeft;
      const across = box !== s.view ? null : scrollFor(box.scrollLeft, box.clientWidth, left, Math.min(er.width / k, box.clientWidth / 2), box.scrollWidth - box.clientWidth, 16);
      if (to !== null || across !== null) {
        box.scrollTo({ top: to ?? box.scrollTop, left: across ?? box.scrollLeft, behavior: s.reduced ? 'instant' : 'smooth' });
        await wait(s.reduced ? 0 : 450, signal);
      }
      // Where it is now, in the scaled box's design px.
      const br = s.scaled.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const aim = aimAt({ left: (r.left - br.left) / k, top: (r.top - br.top) / k, width: r.width / k, height: r.height / k });
      if (move.say) s.say?.(move.say);
      if (!s.reduced) {
        const from = Number.isNaN(at.x) ? { x: aim.x + 140, y: aim.y + 110 } : at;
        s.pointer.classList.add('is-on');
        const glide = s.pointer.animate(
          [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: `translate(${aim.x}px, ${aim.y}px)` }],
          { duration: glideMs(aim.x - from.x, aim.y - from.y), easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' },
        );
        const stop = () => glide.cancel();
        signal.addEventListener('abort', stop, { once: true });
        await glide.finished.catch(() => undefined);
        signal.removeEventListener('abort', stop);
        if (signal.aborted) throw new DOMException('cancelled', 'AbortError');
        at = aim;
      }
      marked.add(el);
      if (move.act === 'press') {
        el.classList.add('lv-press');
        s.pointer.classList.add('is-down');
        // The ring going out from where it is pressed.
        const ring = document.createElement('span');
        ring.className = 'lv-ripple';
        ring.style.transform = `translate(${aim.x}px, ${aim.y}px)`;
        s.scaled.appendChild(ring);
        window.setTimeout(() => ring.remove(), 900);
        await wait(PRESS_MS, signal);
        el.classList.remove('lv-press');
        s.pointer.classList.remove('is-down');
        const had = document.activeElement;
        el.click();
        handBack = had;
      } else {
        el.classList.add('lv-ring');
      }
      await wait(DWELL_MS, signal);
      keepFocus();
    }
  } finally {
    keepFocus();
    signal.removeEventListener('abort', cleanUp);
    if (signal.aborted) cleanUp();
    else {
      s.say?.('');
      // Done: the pointer goes (what it pointed at keeps its ring).
      s.pointer.classList.remove('is-on', 'is-down');
    }
  }
}
