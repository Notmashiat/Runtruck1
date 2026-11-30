// The lines beside the flythrough: where the ground shows on screen, and
// that the rings never cross.
import { describe, expect, it } from 'vitest';
import { project, ringsFor, type Camera } from './groundLines';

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
});

describe('the rings', () => {
  const half = 420;
  const rings = ringsFor(half, 9000);

  it('cover the whole sheet', () => {
    expect(Math.max(...rings.map((r) => r.d + r.radius))).toBeGreaterThan(9000);
  });

  it('clear the strip’s edge', () => {
    rings.forEach((r) => expect(r.radius - Math.abs(r.x)).toBeGreaterThan(half));
  });

  it('never cross: rings share a centre or stand apart', () => {
    rings.forEach((a) => rings.forEach((b) => {
      if (a.d === b.d) expect(a.x).toBe(b.x);
      else expect(Math.hypot(a.x - b.x, a.d - b.d)).toBeGreaterThan(a.radius + b.radius);
    }));
  });

  it('have one strong ring in each group', () => {
    const groups = new Map<number, number>();
    rings.forEach((r) => groups.set(r.d, (groups.get(r.d) ?? 0) + (r.strong ? 1 : 0)));
    groups.forEach((n) => expect(n).toBe(1));
  });
});
