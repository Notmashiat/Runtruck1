// The landing page's miniature town: stops, camera flights, the truck's lane
// and the town's own life.
import { describe, expect, it } from 'vitest';
import {
  CENTRES, FORKLIFTS, ONCOMING, OUR_LANE, ROUTE_LENGTH, SHOTS, STOPS, TRAFFIC, TRUCK_AT,
  buildWorld, flightAt, flightTime, onRoute, shareOf, shuttleAt, stopOf, trafficAt, withinStop,
} from './miniature';

describe('scrolling through the stops', () => {
  it('gives every stop an equal stretch of the page', () => {
    expect(stopOf(0)).toBe(0);
    expect(stopOf(1)).toBe(STOPS - 1);
    for (let s = 0; s < STOPS; s++) expect(stopOf(shareOf(s))).toBe(s);
  });

  it('knows how far through a stop’s stretch the page is', () => {
    expect(withinStop(shareOf(2))).toBeCloseTo(0.5);
    expect(withinStop(2 / STOPS + 0.001)).toBeLessThan(0.05);
  });
});

describe('a camera flight', () => {
  it('leaves from one shot and lands exactly on the next', () => {
    expect(flightAt(SHOTS[1], SHOTS[2], 0, 1)).toEqual(SHOTS[1]);
    expect(flightAt(SHOTS[1], SHOTS[2], 1, 1)).toEqual(SHOTS[2]);
  });

  it('rises on the way, higher for a longer hop', () => {
    const one = flightAt(SHOTS[1], SHOTS[2], 0.5, 1).zoom;
    const three = flightAt(SHOTS[1], SHOTS[4], 0.5, 3).zoom;
    expect(one).toBeLessThan(Math.min(SHOTS[1].zoom, SHOTS[2].zoom));
    expect(three / ((SHOTS[1].zoom + SHOTS[4].zoom) / 2)).toBeLessThan(one / ((SHOTS[1].zoom + SHOTS[2].zoom) / 2));
  });

  it('takes longer the further it goes, within limits', () => {
    expect(flightTime(0)).toBe(0);
    expect(flightTime(2)).toBeGreaterThan(flightTime(1));
    expect(flightTime(6)).toBeLessThanOrEqual(2.4);
  });
});

describe('the truck', () => {
  it('drives its own lane, beside the road’s centre line', () => {
    CENTRES.slice(1, -1).forEach((c, i) => {
      const at = onRoute(OUR_LANE.at[i + 1]).at;
      expect(Math.abs(at.x - c.x) + Math.abs(at.y - c.y)).toBe(6);
    });
  });

  it('stays on the road past either end', () => {
    expect(onRoute(-50).at).toEqual(OUR_LANE.points[0]);
    expect(onRoute(ROUTE_LENGTH + 50).at).toEqual(OUR_LANE.points[OUR_LANE.points.length - 1]);
  });

  it('faces the way the road runs', () => {
    expect(onRoute(TRUCK_AT[0]).heading).toBe('x');
    expect(onRoute(OUR_LANE.at[1] + 10).heading).toBe('-y');
  });

  it('only ever moves on toward home, and gets there', () => {
    TRUCK_AT.slice(1).forEach((d, i) => expect(d).toBeGreaterThanOrEqual(TRUCK_AT[i]));
    expect(TRUCK_AT[TRUCK_AT.length - 1]).toBe(ROUTE_LENGTH);
  });
});

describe('the town’s life', () => {
  it('keeps oncoming traffic on the road, coming round again', () => {
    TRAFFIC.forEach((_, i) => {
      const v = trafficAt(i, 37);
      expect(v.fade).toBeGreaterThanOrEqual(0);
      expect(v.fade).toBeLessThanOrEqual(1);
      const loop = trafficAt(i, 37 + ONCOMING.length / TRAFFIC[i].speed);
      expect(loop.at.x).toBeCloseTo(v.at.x, 5);
      expect(loop.at.y).toBeCloseTo(v.at.y, 5);
    });
  });

  it('sends a forklift out laden and back empty, between its two ends', () => {
    const f = FORKLIFTS[0];
    const start = shuttleAt(f, -f.offset);
    expect(start.out).toBe(true);
    expect(start.at).toEqual(f.from);
    expect(shuttleAt(f, -f.offset + f.period * 0.75).out).toBe(false);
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
