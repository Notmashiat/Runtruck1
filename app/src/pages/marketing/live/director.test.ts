// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aimAt, glideMs, play, scrollFor, wait, waitFor, type Stage } from './director';
import { findTarget } from './panels';

describe('the pointer’s arithmetic', () => {
  it('glides longer for longer ways, within bounds', () => {
    expect(glideMs(0, 0)).toBe(450);
    expect(glideMs(300, 400)).toBeGreaterThan(glideMs(30, 40));
    expect(glideMs(5000, 5000)).toBe(1100);
  });

  it('aims at the middle of a control, near the start of a wide one', () => {
    expect(aimAt({ left: 10, top: 20, width: 40, height: 20 })).toEqual({ x: 30, y: 30 });
    expect(aimAt({ left: 10, top: 20, width: 1000, height: 20 })).toEqual({ x: 58, y: 30 });
  });

  it('scrolls only when the control is out of view, and not past the end', () => {
    expect(scrollFor(0, 800, 300, 40, 2000)).toBeNull();
    expect(scrollFor(0, 800, 1200, 40, 2000)).toBe(488);
    // Taller than the view: its top comes to the top.
    expect(scrollFor(0, 800, 1200, 900, 3000)).toBe(1152);
    expect(scrollFor(0, 800, 1950, 40, 1000)).toBe(1000);
    expect(scrollFor(500, 800, 10, 40, 2000)).toBe(0);
    // Across, on a phone: a control past the right edge is brought in (a narrower margin).
    // (6 px short of the end: it goes to the end.)
    expect(scrollFor(0, 477, 800, 90, 435, 16)).toBe(435);
    expect(scrollFor(0, 477, 100, 90, 435, 16)).toBeNull();
    // A few px in from the top it stays at the top (no first row half cut), when the control still shows there.
    expect(scrollFor(0, 500, 450, 32, 2000, 24)).toBeNull();
    expect(scrollFor(0, 500, 460, 32, 2000, 24)).toBeNull();
    expect(scrollFor(200, 500, 30, 32, 2000, 24)).toBe(0);
    // But not when that would leave it below the view.
    expect(scrollFor(0, 500, 490, 32, 2000, 24)).toBe(46);
  });
});

describe('finding controls in the live page', () => {
  it('matches by selector and words', () => {
    document.body.innerHTML = '<table><tr class="a"><td>L-1</td></tr><tr class="a"><td>L-2</td></tr></table>';
    expect(findTarget(document, { sel: 'tr.a', text: 'L-2' })?.textContent).toBe('L-2');
    expect(findTarget(document, { sel: 'tr.a', text: 'L-3' })).toBeNull();
  });
});

describe('playing a script', () => {
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

  const stage = (): Stage => {
    document.body.innerHTML = '<div id="s"><div id="v"><div id="p"><button class="go">Move to Dispatched</button><button class="ok">Save status</button></div></div><span id="ptr"></span></div>';
    const v = document.getElementById('v') as HTMLElement;
    v.scrollTo = () => undefined;
    return {
      scaled: document.getElementById('s') as HTMLElement, view: v, page: document.getElementById('p') as HTMLElement,
      pointer: document.getElementById('ptr') as HTMLElement, scale: () => 0.5, reduced: true,
    };
  };

  it('presses (a real click), then points, and leaves nothing pressed', async () => {
    vi.useFakeTimers();
    const s = stage();
    const clicked = vi.fn();
    s.page.querySelector('.go')?.addEventListener('click', clicked);
    const done = play([{ to: { sel: 'button', text: 'Move' }, act: 'press' }, { to: { sel: 'button.ok' }, act: 'point' }], s, new AbortController().signal);
    await vi.runAllTimersAsync();
    await done;
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(s.page.querySelector('.lv-press')).toBeNull();
    expect(s.page.querySelector('.ok')?.classList.contains('lv-ring')).toBe(true);
  });

  it('gives the keyboard back when the app focuses something as it answers', async () => {
    vi.useFakeTimers();
    const s = stage();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const box = document.createElement('input');
    s.page.appendChild(box);
    s.page.querySelector('.go')?.addEventListener('click', () => box.focus());
    const done = play([{ to: { sel: '.go' }, act: 'press' }], s, new AbortController().signal);
    await vi.runAllTimersAsync();
    await done;
    expect(document.activeElement).toBe(outside);
  });

  it('skips a move whose result is there already', async () => {
    vi.useFakeTimers();
    const s = stage();
    const clicked = vi.fn();
    s.page.querySelector('.go')?.addEventListener('click', clicked);
    const done = play([{ to: { sel: '.go' }, act: 'press', unless: { sel: '.ok' } }], s, new AbortController().signal);
    await vi.runAllTimersAsync();
    await done;
    expect(clicked).not.toHaveBeenCalled();
  });

  it('stops at once when cancelled: no click, no ring', async () => {
    vi.useFakeTimers();
    const s = stage();
    const clicked = vi.fn();
    s.page.querySelector('.go')?.addEventListener('click', clicked);
    const ctl = new AbortController();
    const done = play([{ to: { sel: '.ok' }, act: 'point' }, { to: { sel: '.go' }, act: 'press' }], s, ctl.signal);
    const caught = done.catch((e: unknown) => (e as Error).name);
    await vi.advanceTimersByTimeAsync(100);
    ctl.abort();
    await vi.runAllTimersAsync();
    expect(await caught).toBe('AbortError');
    expect(clicked).not.toHaveBeenCalled();
    expect(s.page.querySelector('.lv-ring, .lv-press')).toBeNull();
  });

  it('waits for a control that is still being drawn, and gives up in time', async () => {
    vi.useFakeTimers();
    let found: string | null = null;
    const signal = new AbortController().signal;
    const r = waitFor(() => found, 1000, signal);
    await vi.advanceTimersByTimeAsync(300);
    found = 'here';
    await vi.advanceTimersByTimeAsync(100);
    expect(await r).toBe('here');
    const none = waitFor(() => null, 300, signal);
    await vi.advanceTimersByTimeAsync(500);
    expect(await none).toBeNull();
    await expect(wait(10, AbortSignal.abort())).rejects.toThrow();
  });
});
