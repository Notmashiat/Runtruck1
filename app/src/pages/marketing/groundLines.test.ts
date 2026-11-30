// The streets beside the flythrough: where the ground shows on screen, and
// where the streaks of light are.
import { describe, expect, it } from 'vitest';
import { STREAK, aheadFor, bandsOf, project, streakHeads, streakOf, type Camera } from './groundLines';

const cam: Camera = { width: 1200, height: 800, base: 832, eye: 0.2, tilt: (64 * Math.PI) / 180, perspective: 1000 };

describe('the ground on screen', () => {
  it('puts the camera’s own spot at the base, in the middle', () => {
    const p = project(0, 0, 0, cam)!;
    expect(p.x).toBeCloseTo(600);
    expect(p.y).toBeCloseTo(832);
  });

  it('draws what is further ahead higher up and closer to the middle', () => {
    const near = project(400, 200, 0, cam)!;
    const far = project(400, 900, 0, cam)!;
    expect(far.y).toBeLessThan(near.y);
    expect(far.x - 600).toBeLessThan(near.x - 600);
    expect(far.x).toBeGreaterThan(600);
  });

  it('leaves out what is behind the eye', () => {
    expect(project(0, -2000, 0, cam)).toBeNull();
  });

  it('finds how far ahead something stands to show at a height on screen', () => {
    // The foot of something on the ground, at the middle of the screen.
    const ahead = aheadFor(400, 0, cam);
    expect(project(0, ahead, 0, cam)!.y).toBeCloseTo(400);
    // The middle of something 120px tall that faces the camera: its foot
    // shows lower by half its height, scaled as everything there is.
    const stands = aheadFor(400, 60, cam);
    const foot = project(0, stands, 0, cam)!;
    const scale = project(1, stands, 0, cam)!.x - 600;
    expect(foot.y - 60 * scale).toBeCloseTo(400);
  });
});

describe('the strip’s colours', () => {
  it('joins neighbouring rows of one colour into a band', () => {
    expect(bandsOf([0, 100, 250, 400, 900], ['blue', 'blue', 'violet', 'blue'])).toEqual([
      { from: 0, to: 250, colour: 'blue' },
      { from: 250, to: 400, colour: 'violet' },
      { from: 400, to: 900, colour: 'blue' },
    ]);
  });
});

describe('the streaks of light', () => {
  it('follow one another a fixed distance apart, and cover the stretch asked for', () => {
    const { gap } = streakOf(3);
    const heads = streakHeads(3, 12.5, 4000, 12000);
    expect(heads.length).toBeGreaterThan(1);
    heads.slice(1).forEach((h, i) => expect(h - heads[i]).toBeCloseTo(gap));
    // Every streak with any part between 4000 and 12000, and no other.
    expect(heads[0]).toBeGreaterThanOrEqual(4000);
    expect(heads[0] - gap).toBeLessThan(4000);
    expect(heads[heads.length - 1] - STREAK).toBeLessThan(12000);
    expect(heads[heads.length - 1] + gap - STREAK).toBeGreaterThanOrEqual(12000);
  });

  it('travel forward along the street as time passes', () => {
    const { speed } = streakOf(0);
    const before = streakHeads(0, 1, 0, 2000)[0];
    const after = streakHeads(0, 1.5, 0, 2000)[0];
    expect(after - before).toBeCloseTo(speed * 0.5);
  });

  it('are not in step from one street to the next', () => {
    const a = streakOf(0);
    const b = streakOf(1);
    expect(a.speed === b.speed && a.gap === b.gap && a.start === b.start).toBe(false);
  });
});
