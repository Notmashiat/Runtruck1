// The way into the flythrough: the truck comes closer at a steady pace, its
// grille opens into a window, and the window ends up covering the screen.
import { describe, expect, it } from 'vitest';
import {
  OPENING, START, approachAt, distanceAt, endDistance, hintAt, holeAt, holePath, introLength, progressAt, slitAt, verticalFov,
} from './introTimeline';

const screens: [number, number][] = [[1280, 800], [1656, 900], [375, 812], [2560, 1080]];

describe('the scroll', () => {
  it('takes a couple of screens, and no more once it is over', () => {
    expect(introLength(800)).toBe(1760);
    expect(progressAt(0, 800)).toBe(0);
    expect(progressAt(880, 800)).toBeCloseTo(0.5);
    expect(progressAt(5000, 800)).toBe(1);
  });
});

describe('the camera', () => {
  it('sees 58° across on a wide screen and is held to 75° up and down on a tall one', () => {
    const wide = verticalFov(1.6);
    expect(Math.atan(Math.tan((wide / 2) * (Math.PI / 180)) * 1.6) * 2 * (180 / Math.PI)).toBeCloseTo(58);
    expect(verticalFov(375 / 812)).toBe(75);
  });
});

describe('the truck', () => {
  it('starts far off and closes in by the same proportion for each bit of scroll', () => {
    expect(distanceAt(0, 1280, 800)).toBe(START);
    const a = distanceAt(0.2, 1280, 800) / distanceAt(0.1, 1280, 800);
    const b = distanceAt(0.9, 1280, 800) / distanceAt(0.8, 1280, 800);
    expect(a).toBeCloseTo(b);
    expect(a).toBeLessThan(1);
  });

  it('ends close enough for the grille’s opening to cover any screen, without reaching the camera', () => {
    screens.forEach(([w, h]) => {
      expect(endDistance(w, h)).toBeGreaterThan(0.3);
      const hole = holeAt(1, w, h);
      expect(hole.w).toBeGreaterThan(w);
      expect(hole.h).toBeGreaterThan(h);
    });
  });

  it('keeps the opening in the middle of the screen, in the grille’s proportions', () => {
    const hole = holeAt(0.5, 1280, 800);
    expect(hole.x).toBe(640);
    expect(hole.y).toBe(400);
    expect(hole.w / hole.h).toBeCloseTo(OPENING.w / OPENING.h);
  });
});

describe('what happens when', () => {
  it('finishes the approach a little before the end', () => {
    expect(approachAt(0)).toBe(0);
    expect(approachAt(0.96)).toBe(1);
    expect(approachAt(1)).toBe(1);
  });

  it('opens the window only once the grille is large, and fully before it arrives', () => {
    expect(slitAt(0.5)).toBe(0);
    expect(slitAt(0.8)).toBe(1);
    expect(slitAt(0.66)).toBeGreaterThan(0);
    expect(slitAt(0.66)).toBeLessThan(1);
  });

  it('fades the hint as soon as scrolling starts', () => {
    expect(hintAt(0)).toBe(1);
    expect(hintAt(0.06)).toBe(0);
  });
});

describe('the window', () => {
  const hole = { x: 640, y: 400, w: 400, h: 380, r: 40 };

  it('is shut until the slit opens', () => {
    expect(holePath(1280, 800, hole, 0)).toBeNull();
  });

  it('is the screen with the window cut out of it', () => {
    const path = holePath(1280, 800, hole, 1)!;
    expect(path.startsWith('M0 0H1280.0V800.0H0Z')).toBe(true);
    // The window's top edge runs between its rounded corners.
    expect(path).toContain('M480.0 210.0H800.0');
  });

  it('is a narrow slit as tall as the opening to begin with', () => {
    const path = holePath(1280, 800, hole, 0.001)!;
    expect(path).toContain('V589.0');
    expect(path).toContain('M640.0 210.0H640.0');
  });

  it('is gone once it covers the screen', () => {
    screens.forEach(([w, h]) => expect(holePath(w, h, holeAt(1, w, h), 1)).toBe('gone'));
    expect(holePath(1280, 800, { x: 640, y: 400, w: 1400, h: 700, r: 40 }, 1)).not.toBe('gone');
  });
});
