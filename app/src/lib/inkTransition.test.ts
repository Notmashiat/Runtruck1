// The ink that floods the page when the theme is switched: the parts that
// can be checked without a graphics card.
import { describe, expect, it, vi } from 'vitest';
import { hurried, inkMode, inkSwitch, pace, veilScale } from './inkTransition';

describe('a flood told to hurry', () => {
  it('is over in time, and is never slowed down', () => {
    const rate = hurried(1.2, 1, 0.2, 2.2);
    expect(1.2 + rate * 0.2).toBeCloseTo(2.2);
    expect(hurried(0.2, 50, 0.2, 2.2)).toBe(50);
    expect(hurried(2.1, 1, 0.3, 2.2)).toBe(1);
  });
});

describe('which browsers get the ink, and how', () => {
  const ua = (userAgent: string, brands?: Array<{ brand: string; version: string }>) => ({ userAgent, userAgentData: brands && { brands } });
  const chromium = { cssCanvas: false, mozElement: false };
  const firefox = { cssCanvas: false, mozElement: true };
  const webkit = { cssCanvas: true, mozElement: false };
  it('is under the transition in browsers built on Chromium, recent enough', () => {
    expect(inkMode(ua('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'), chromium)).toBe('under');
    expect(inkMode(ua('whatever', [{ brand: 'Not A;Brand', version: '99' }, { brand: 'Chromium', version: '131' }]), chromium)).toBe('under');
    expect(inkMode(ua('whatever', [{ brand: 'Chromium', version: '110' }]), chromium)).toBe(null);
    expect(inkMode(ua('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'), chromium)).toBe(null);
  });
  it('is inside the transition in Firefox', () => {
    expect(inkMode(ua('Mozilla/5.0 (X11; Linux x86_64; rv:161.0) Gecko/20100101 Firefox/161.0'), firefox)).toBe('over');
    expect(inkMode(ua('Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0'), firefox)).toBe(null);
  });
  it('is a mask in Safari, and in every browser on an iPhone', () => {
    expect(inkMode(ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'), webkit)).toBe('mask');
    expect(inkMode(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1'), webkit)).toBe('mask');
    expect(inkMode(ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'), webkit)).toBe(null);
  });
  it('lets an unchecked version through when asked to', () => {
    expect(inkMode(ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'), webkit, true)).toBe('mask');
    expect(inkMode(ua('Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0'), firefox, true)).toBe('over');
    expect(inkMode(ua('something else entirely'), chromium, true)).toBe(null);
  });
});

describe('the canvases the ink is drawn on', () => {
  it('use the screen’s own pixels while there are few enough of them', () => {
    expect(veilScale(1280, 720, 1, 1.6e6)).toBe(1);
    expect(veilScale(390, 844, 3, 1.6e6)).toBeCloseTo(Math.sqrt(1.6e6 / (390 * 844)));
    expect(veilScale(390, 844, 3, 2.1e6)).toBeCloseTo(Math.sqrt(2.1e6 / (390 * 844)));
  });

  it('never use more pixels than the budget, whatever the screen', () => {
    for (const [w, h, d] of [[1440, 900, 2], [3840, 2160, 1], [2560, 1440, 2], [390, 844, 3]]) {
      const k = veilScale(w, h, d, 1.6e6);
      expect(w * k * h * k).toBeLessThanOrEqual(1.6e6 * 1.001);
      expect(k).toBeLessThanOrEqual(d);
    }
  });
});

describe('how well the device kept up', () => {
  const frames = (ms: number, n = 60) => Array.from({ length: n }, () => ms);
  it('is smooth at 60 and 120 frames a second, start-up hiccups aside', () => {
    expect(pace([90, 70, 40, ...frames(16.7)])).toBe('smooth');
    expect(pace(frames(8.3))).toBe('smooth');
  });
  it('is slow at 30 frames a second and very slow at 15', () => {
    expect(pace(frames(33.3))).toBe('slow');
    expect(pace(frames(66))).toBe('very slow');
  });
  it('is not judged on a handful of frames', () => {
    expect(pace(frames(66, 10))).toBe('unknown');
  });
});

describe('switching where the ink cannot run', () => {
  it('simply makes the change', () => {
    // jsdom has no view transitions (nor a graphics card).
    const change = vi.fn();
    inkSwitch({ x: 10, y: 10 }, change);
    expect(change).toHaveBeenCalledTimes(1);
  });
});
