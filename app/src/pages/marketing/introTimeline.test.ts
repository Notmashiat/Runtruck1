// The way into the flythrough: the window onto the grille opens and grows,
// the lamps come on as it does, and their light ends in the website.
import { describe, expect, it } from 'vitest';
import {
  ART, GRILLE, clipAt, frameFor, hintAt, introLength, leftAt, lightAt, progressAt, washAt, wordsAt, zoomAt,
} from './introTimeline';

describe('the scroll', () => {
  it('takes a couple of screens, and no more once it is over', () => {
    expect(introLength(800)).toBe(1920);
    expect(progressAt(0, 800)).toBe(0);
    expect(progressAt(960, 800)).toBeCloseTo(0.5);
    expect(progressAt(9000, 800)).toBe(1);
  });
});

describe('the window onto the grille', () => {
  it('is shut to begin with', () => {
    expect(clipAt(0)).toBe('inset(50.000% calc(50.000% - 1.000px) round 2.00px)');
  });

  it('is a tall hairline before it widens', () => {
    expect(clipAt(0.1)).toBe('inset(18.000% calc(50.000% - 1.000px) round 2.00px)');
  });

  it('is a tall window a fifth of the screen wide, with rounded corners', () => {
    expect(clipAt(0.28)).toBe('inset(13.000% calc(39.000% - 0.000px) round 22.00px)');
  });

  it('ends up as the whole screen', () => {
    expect(clipAt(0.5)).toBe('inset(0.000% calc(0.000% - 0.000px) round 0.00px)');
    expect(clipAt(1)).toBe(clipAt(0.5));
  });
});

describe('the cover', () => {
  it('has its words in place until the window starts to widen, and gone before it fills the screen', () => {
    expect(wordsAt(0)).toEqual({ apart: 0, shown: 1 });
    expect(wordsAt(0.38).shown).toBe(0);
    expect(wordsAt(0.4).apart).toBe(1);
  });

  it('loses its hint as soon as scrolling starts', () => {
    expect(hintAt(0)).toBe(1);
    expect(hintAt(0.04)).toBe(0);
  });
});

describe('the light', () => {
  it('comes on as the window grows, not before', () => {
    expect(lightAt(0.28)).toBe(0);
    expect(lightAt(0.44)).toBeGreaterThan(0);
    expect(lightAt(0.58)).toBe(1);
  });

  it('spreads only once the lamps are fully on, and covers the grille before anything fades', () => {
    expect(washAt(0.58)).toBe(0);
    expect(washAt(0.84)).toBe(1);
    expect(leftAt(0.82)).toBe(1);
    expect(washAt(0.82)).toBeGreaterThan(0.97);
  });

  it('ends with nothing of the opening left', () => {
    expect(leftAt(0.98)).toBe(0);
    expect(leftAt(1)).toBe(0);
  });
});

describe('the picture', () => {
  it('eases back to its own size as the window opens', () => {
    expect(zoomAt(0)).toBeCloseTo(1.14);
    expect(zoomAt(0.52)).toBe(1);
  });

  it('is centred on every screen', () => {
    ([[1280, 800], [375, 812], [2560, 1080]] as const).forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.left + f.side / 2).toBeCloseTo(w / 2);
      expect(f.top + f.side / 2).toBeCloseTo(h / 2);
    });
  });

  it('fills a wide screen top to bottom with the whole grille in view', () => {
    ([[1280, 800], [1656, 900], [2560, 1080]] as const).forEach(([w, h]) => {
      const f = frameFor(w, h);
      expect(f.side).toBeGreaterThanOrEqual(h);
      expect((GRILLE / ART) * f.side).toBeLessThan(h);
    });
  });

  it('fits the grille across a narrow screen', () => {
    const f = frameFor(375, 812);
    expect((GRILLE / ART) * f.side).toBeLessThan(375);
    expect((GRILLE / ART) * f.side).toBeGreaterThan(375 * 0.85);
  });
});
