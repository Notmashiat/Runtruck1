// The world's people: nobody walking passes through someone standing.
import { describe, expect, it } from 'vitest';
import { STANDS, WALKS } from './life';

const segDist = (p: readonly number[], a: readonly number[], b: readonly number[]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

describe('life', () => {
  it('keeps every standing person clear of every walker\'s path (a person is about 1.4 across, hand to hand)', () => {
    const hits: string[] = [];
    for (const s of STANDS) {
      for (const [i, w] of WALKS.entries()) {
        for (let k = 0; k + 1 < w.way.length; k++) {
          const d = segDist(s.at, w.way[k], w.way[k + 1]);
          if (d < 1.5) hits.push(`stand ${s.at.join(',')} on walk ${i} (${d.toFixed(2)})`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
