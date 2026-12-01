// The way into the flythrough: where the photograph sits, when its lamps
// come on, and how the window in its grille opens and grows.
import { describe, expect, it } from 'vitest';
import {
  FOCUS, GRILLE, LAMPS, bloomAt, frameFor, grilleOnScreen, growAt, hintAt, introLength, lightAt, progressAt, slitAt, windowAt, windowPath, zoomAt,
} from './introTimeline';

const screens: [number, number][] = [[1280, 800], [1656, 900], [375, 812], [2560, 1080], [800, 800]];

describe('the scroll', () => {
  it('takes under two screens, and no more once it is over', () => {
    expect(introLength(800)).toBe(1360);
    expect(progressAt(0, 800)).toBe(0);
    expect(progressAt(680, 800)).toBeCloseTo(0.5);
    expect(progressAt(5000, 800)).toBe(1);
  });
});

describe('the photograph', () => {
  it('puts the middle of the grille in the middle of the screen, across', () => {
    screens.forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.left + FOCUS.x * f.width).toBeCloseTo(w / 2);
    });
  });

  it('reaches both sides of the screen and keeps both headlamps in view', () => {
    screens.forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.left).toBeLessThanOrEqual(0.5);
      expect(f.left + f.width).toBeGreaterThanOrEqual(w - 0.5);
      LAMPS.forEach((l) => {
        const x = f.left + l.x * f.width;
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(w);
      });
    });
  });

  it('covers a wide screen top to bottom, and is a band across a tall one', () => {
    const wide = frameFor(1280, 800);
    expect(wide.top).toBeLessThanOrEqual(0);
    expect(wide.top + wide.height).toBeGreaterThanOrEqual(800);
    const tall = frameFor(375, 812);
    expect(tall.height).toBeLessThan(812);
    expect(tall.top + FOCUS.y * tall.height).toBeCloseTo(406);
  });

  it('keeps its own shape', () => {
    screens.forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.width / f.height).toBeCloseTo(1.5);
    });
  });
});

describe('what happens when', () => {
  it('starts dark, and has the lamps on before the window opens', () => {
    expect(lightAt(0)).toBe(0);
    expect(lightAt(0.3)).toBe(1);
    expect(slitAt(0.3)).toBe(0);
    expect(bloomAt(0.3)).toBe(0);
    expect(bloomAt(1)).toBe(1);
  });

  it('opens the window across the grille before it grows much', () => {
    expect(slitAt(0.6)).toBe(1);
    expect(growAt(0.56)).toBe(0);
    expect(growAt(0.96)).toBe(1);
  });

  it('draws the picture closer, by half as much again', () => {
    expect(zoomAt(0)).toBe(1);
    expect(zoomAt(1)).toBeCloseTo(1.5);
  });

  it('fades the hint as soon as scrolling starts', () => {
    expect(hintAt(0)).toBe(1);
    expect(hintAt(0.06)).toBe(0);
  });
});

describe('the window', () => {
  it('is the grille, wherever the photograph puts it', () => {
    const f = frameFor(1280, 800);
    const g = grilleOnScreen(f, 1);
    expect(g.left).toBeCloseTo(f.left + GRILLE.left * f.width);
    expect(g.bottom).toBeCloseTo(f.top + GRILLE.bottom * f.height);
    // Closer in, it is larger about its own middle.
    const near = grilleOnScreen(f, 1.5);
    expect((near.left + near.right) / 2).toBeCloseTo((g.left + g.right) / 2);
    expect(near.right - near.left).toBeCloseTo((g.right - g.left) * 1.5);
  });

  it('is shut until the lamps are on', () => {
    expect(windowAt(0.2, 1280, 800)).toBeNull();
    expect(windowPath(1280, 800, null)).toBeNull();
  });

  it('opens as a slit down the middle of the grille, as tall as the grille', () => {
    const p = 0.345;
    const win = windowAt(p, 1280, 800)!;
    const g = grilleOnScreen(frameFor(1280, 800), zoomAt(p));
    expect((win.left + win.right) / 2).toBeCloseTo(640);
    expect(win.right - win.left).toBeLessThan((g.right - g.left) * 0.05);
    expect(win.top).toBeCloseTo(g.top);
    expect(win.bottom).toBeCloseTo(g.bottom);
  });

  it('is exactly the grille once it has opened across', () => {
    const win = windowAt(0.56, 1280, 800)!;
    const g = grilleOnScreen(frameFor(1280, 800), zoomAt(0.56));
    expect(slitAt(0.56)).toBeGreaterThan(0.9);
    expect(win.right - win.left).toBeGreaterThan((g.right - g.left) * 0.9);
  });

  it('ends up covering every screen, and is then gone', () => {
    screens.forEach(([w, h]) => {
      expect(windowPath(w, h, windowAt(0.7, w, h))).toMatch(/^M0 0H/);
      expect(windowPath(w, h, windowAt(0.96, w, h))).toBe('gone');
      expect(windowPath(w, h, windowAt(1, w, h))).toBe('gone');
    });
  });

  it('is the screen with the window cut out of it', () => {
    const path = windowPath(1280, 800, { left: 440, top: 210, right: 840, bottom: 590, r: 40 })!;
    expect(path.startsWith('M0 0H1280.0V800.0H0Z')).toBe(true);
    expect(path).toContain('M480.0 210.0H800.0');
  });
});
