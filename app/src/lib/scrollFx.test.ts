// The landing page's top bar: gone while scrolling down, back when scrolling up.
import { describe, expect, it } from 'vitest';
import { NEAR_TOP, NUDGE, WORTH_IT, barAway, topButton } from './scrollFx';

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

describe('the back-to-the-top button', () => {
  it('comes when the page is scrolled up, and goes when it is scrolled down again', () => {
    expect(topButton(false, 2000, -40)).toBe(true);
    expect(topButton(true, 2000, 40)).toBe(false);
  });
  it('is never there near the top, and ignores a pixel or two', () => {
    expect(topButton(true, WORTH_IT - 1, -40)).toBe(false);
    expect(topButton(false, 2000, -NUDGE)).toBe(false);
    expect(topButton(true, 2000, NUDGE)).toBe(true);
  });
});
