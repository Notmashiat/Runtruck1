// The way into the flythrough: black, the truck comes up out of the dark,
// its lamps come on, and then it all becomes the website.
import { describe, expect, it } from 'vitest';
import {
  DURATION, LAMPS, SKIP_TO, frameFor, introPending, leftAt, lightAt, markIntroPlayed, showAt, washAt, zoomAt,
} from './introTimeline';

describe('how long it takes', () => {
  it('is over in a few seconds', () => {
    expect(DURATION).toBeGreaterThan(4);
    expect(DURATION).toBeLessThan(8);
  });

  it('plays once for each time the page is loaded', () => {
    expect(introPending()).toBe(true);
    markIntroPlayed();
    expect(introPending()).toBe(false);
  });
});

describe('the truck', () => {
  it('is not there to begin with: the screen is black', () => {
    expect(showAt(0)).toBe(0);
    expect(showAt(0.07)).toBe(0);
  });

  it('comes up slowly: over more than two seconds', () => {
    expect(showAt(0.25)).toBeGreaterThan(0);
    expect(showAt(0.25)).toBeLessThan(1);
    expect(showAt(0.42)).toBe(1);
    expect((0.42 - 0.07) * DURATION).toBeGreaterThan(2);
  });

  it('is all there, lamps off, before the lamps come on', () => {
    expect(lightAt(0.42)).toBe(0);
    expect(lightAt(0.47)).toBe(0);
    expect(lightAt(0.55)).toBeGreaterThan(0);
    expect(lightAt(0.63)).toBe(1);
  });
});

describe('the light', () => {
  it('is fully on for a moment before the website starts to come up', () => {
    expect(washAt(0.68)).toBe(0);
    expect(washAt(0.8)).toBeGreaterThan(0);
    expect(washAt(0.92)).toBe(1);
  });

  it('gives the website most of a quarter of the time to come up: slowly', () => {
    expect((0.92 - 0.68) * DURATION).toBeGreaterThan(1.4);
  });

  it('ends with nothing of the opening left', () => {
    expect(leftAt(SKIP_TO)).toBe(1);
    expect(leftAt(1)).toBe(0);
  });

  it('has the website’s background nearly all the way up before the opening fades', () => {
    expect(washAt(SKIP_TO)).toBeGreaterThan(0.9);
  });
});

describe('the picture', () => {
  it('eases back to its own size as the lamps come on, then drifts closer', () => {
    expect(zoomAt(0)).toBeCloseTo(1.08);
    expect(zoomAt(0.63)).toBeCloseTo(1);
    expect(zoomAt(1)).toBeCloseTo(1.04);
  });

  it('is centred on every screen, and keeps its shape', () => {
    ([[1280, 800], [375, 812], [2560, 1080]] as const).forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.left + f.width / 2).toBeCloseTo(w / 2);
      expect(f.top + f.height / 2).toBeCloseTo(h / 2);
      expect(f.width / f.height).toBeCloseTo(2000 / 1058);
    });
  });

  it('covers a wide screen across, and all but a strip of it top to bottom', () => {
    ([[1280, 800], [1656, 900], [2560, 1080]] as const).forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.width).toBeGreaterThanOrEqual(w);
      expect(f.height).toBeGreaterThan(h * 0.9);
    });
  });

  it('keeps both headlamps in view, on a phone too', () => {
    ([[1280, 800], [1656, 900], [375, 812], [800, 800]] as const).forEach(([w, h]) => {
      const f = frameFor(w, h);
      LAMPS.forEach((l) => {
        const x = f.left + l.x * f.width;
        expect(x).toBeGreaterThan(w * 0.06);
        expect(x).toBeLessThan(w * 0.94);
      });
    });
  });
});
