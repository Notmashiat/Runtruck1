// The ink that floods the page when the theme is switched.
import { describe, expect, it } from 'vitest';
import { INK_FRAMES, inkFrames } from './inkTransition';

const numbers = (frame: string) => (frame.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const commands = (frame: string) => frame.replace(/[^MQZ]/g, '');

describe('the ink blot', () => {
  const origin = { x: 200, y: 700 };
  const frames = inkFrames(origin, 1440, 900, 42);

  it('has a frame for every moment, all drawn with the same commands, so each morphs into the next', () => {
    expect(frames).toHaveLength(INK_FRAMES);
    frames.forEach((f) => {
      expect(f.startsWith('path(nonzero, "')).toBe(true);
      expect(commands(f)).toBe(commands(frames[0]));
      expect(numbers(f)).toHaveLength(numbers(frames[0]).length);
    });
  });

  it('starts as a drop at the switch, its droplets and islands not yet there', () => {
    const [edge, ...rest] = frames[0].replace(/^path\(nonzero, "|"\)$/g, '').split('Z').filter((p) => p.trim());
    const n = numbers(edge);
    for (let i = 0; i < n.length; i += 2) expect(Math.hypot(n[i] - origin.x, n[i + 1] - origin.y)).toBeLessThan(1);
    // Each droplet and island is a ring of no size: all its points in one place.
    rest.forEach((ring) => {
      const p = numbers(ring);
      for (let i = 2; i < p.length; i += 2) expect(Math.hypot(p[i] - p[0], p[i + 1] - p[1])).toBeLessThan(0.2);
    });
  });

  it('ends covering the whole page, the farthest corner too', () => {
    const last = frames[frames.length - 1];
    const edge = numbers(last.split('Z')[0]);
    const far = Math.hypot(1440 - origin.x, 0 - origin.y);
    for (let i = 0; i < edge.length; i += 2) {
      expect(Math.hypot(edge[i] - origin.x, edge[i + 1] - origin.y)).toBeGreaterThan(far * 1.4);
    }
  });

  it('grows as it goes', () => {
    const spread = (f: string) => {
      const n = numbers(f.split('Z')[0]);
      let sum = 0;
      for (let i = 0; i < n.length; i += 2) sum += Math.hypot(n[i] - origin.x, n[i + 1] - origin.y);
      return sum / (n.length / 2);
    };
    for (let k = 1; k < frames.length; k++) expect(spread(frames[k])).toBeGreaterThan(spread(frames[k - 1]));
  });

  it('draws the same blot for the same seed', () => {
    expect(inkFrames(origin, 1440, 900, 42)).toEqual(frames);
    expect(inkFrames(origin, 1440, 900, 43)).not.toEqual(frames);
  });
});
