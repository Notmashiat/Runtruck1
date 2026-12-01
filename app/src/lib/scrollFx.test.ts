// The landing page's top bar: gone while scrolling down, back when scrolling up.
import { describe, expect, it } from 'vitest';
import { NEAR_TOP, NUDGE, barAway } from './scrollFx';

describe('a top bar that gets out of the way', () => {
  it('goes when the page is scrolled down', () => {
    expect(barAway(false, 600, 40)).toBe(true);
  });

  it('comes back as soon as the page is scrolled up', () => {
    expect(barAway(true, 600, -40)).toBe(false);
  });

  it('is always there near the top of the page', () => {
    expect(barAway(true, NEAR_TOP - 1, 40)).toBe(false);
    expect(barAway(false, 0, 0)).toBe(false);
  });

  it('stays as it was for a pixel or two either way', () => {
    expect(barAway(true, 600, -NUDGE)).toBe(true);
    expect(barAway(false, 600, NUDGE)).toBe(false);
    expect(barAway(true, 600, 0)).toBe(true);
  });
});
