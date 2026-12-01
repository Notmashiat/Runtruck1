// The landing page's miniature town: where the camera and the truck are for
// a share of the scroll.
import { describe, expect, it } from 'vitest';
import { CENTRES, ROUTE_LENGTH, SHOTS, STOPS, TILE, buildWorld, onRoute, sceneAt, shareOf } from './miniature';

describe('the camera', () => {
  it('opens on the first shot and ends on the last', () => {
    expect(sceneAt(0).shot).toEqual(SHOTS[0]);
    expect(sceneAt(1).shot).toEqual(SHOTS[STOPS - 1]);
    expect(sceneAt(0).stop).toBe(0);
    expect(sceneAt(1).stop).toBe(STOPS - 1);
  });

  it('has settled on each stop where a step tab sends the page', () => {
    for (let stop = 0; stop < STOPS; stop++) {
      const at = sceneAt(shareOf(stop));
      expect(at.stop).toBe(stop);
      expect(at.shot).toEqual(SHOTS[stop]);
    }
  });

  it('glides between two stops instead of jumping', () => {
    const half = sceneAt((1 + 0.5) / STOPS).shot;
    expect(half.x).toBeGreaterThan(Math.min(SHOTS[1].x, SHOTS[2].x));
    expect(half.x).toBeLessThan(Math.max(SHOTS[1].x, SHOTS[2].x));
  });
});

describe('the truck', () => {
  it('follows the road through every tile centre', () => {
    CENTRES.forEach((c, i) => expect(onRoute(i * TILE).at).toEqual(c));
  });

  it('stays on the road past either end', () => {
    expect(onRoute(-50).at).toEqual(CENTRES[0]);
    expect(onRoute(ROUTE_LENGTH + 50).at).toEqual(CENTRES[CENTRES.length - 1]);
  });

  it('faces the way the road runs', () => {
    expect(onRoute(TILE * 0.5).heading).toBe('x');
    expect(onRoute(TILE * 1.5).heading).toBe('-y');
  });

  it('is home at the end of the page', () => {
    expect(onRoute(sceneAt(1).truck).at).toEqual(CENTRES[CENTRES.length - 1]);
  });
});

describe('the town', () => {
  it('is drawn once, with a size to hold it', () => {
    const world = buildWorld();
    expect(world.objects.length).toBeGreaterThan(100);
    expect(world.width).toBeGreaterThan(1000);
    expect(world.height).toBeGreaterThan(500);
  });
});
