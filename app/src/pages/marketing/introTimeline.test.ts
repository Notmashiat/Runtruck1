// The landing page's opening follows the scroll, step by step.
import { describe, expect, it } from 'vitest';
import { TRUCK_END, TRUCK_START, clipAt, hintAt, truckAt, uiAt, wordsAt } from './introTimeline';

describe('the window onto the road', () => {
  it('shows nothing before scrolling starts', () => {
    expect(clipAt(0)).toBe('inset(50.000% calc(50.000% - 1.000px) round 2.00px)');
  });

  it('opens as a thin line, then a window, then the whole screen', () => {
    expect(clipAt(0.12)).toBe('inset(16.000% calc(50.000% - 1.000px) round 2.00px)');
    expect(clipAt(0.32)).toBe('inset(11.000% calc(39.000% - 0.000px) round 20.00px)');
    expect(clipAt(0.55)).toBe('inset(0.000% calc(0.000% - 0.000px) round 0.00px)');
    expect(clipAt(1)).toBe(clipAt(0.55));
  });
});

describe('the truck', () => {
  it('starts far down the road and ends past the camera', () => {
    expect(truckAt(0)).toBe(TRUCK_START);
    expect(truckAt(1)).toBeCloseTo(TRUCK_END);
    expect(TRUCK_END).toBeGreaterThan(0);
  });

  it('is past the camera before the headline starts to appear', () => {
    expect(truckAt(0.86)).toBeGreaterThan(0);
    expect(uiAt(0.86)).toBe(0);
  });

  it('only ever comes closer as the page scrolls down', () => {
    let last = -Infinity;
    for (let p = 0; p <= 1; p += 0.01) {
      const z = truckAt(p);
      expect(z).toBeGreaterThanOrEqual(last);
      last = z;
    }
  });
});

describe('the page over the road', () => {
  it('waits for the truck to pass', () => {
    expect(uiAt(0.8)).toBe(0);
    expect(uiAt(1)).toBe(1);
  });

  it('moves the words apart and fades them as the window opens', () => {
    expect(wordsAt(0)).toEqual({ apart: 0, shown: 1 });
    expect(wordsAt(0.5)).toEqual({ apart: 1, shown: 0 });
  });

  it('drops the scroll hint at once', () => {
    expect(hintAt(0)).toBe(1);
    expect(hintAt(0.05)).toBe(0);
  });
});
