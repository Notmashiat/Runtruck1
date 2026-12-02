// The landing page's miniature world: stops, camera flights, the truck's
// round trip and the world's own life.
import { describe, expect, it } from 'vitest';
import {
  FORKLIFTS, LOOP, ONCOMING, OUR_LANE, ROUTE_LENGTH, SHOTS, STOPS, TRAFFIC, TRUCK_AT,
  along, bandOf, buildWorld, distanceTo, flightAt, flightTime, onRoute, shareOf, shuttleAt, stopOf, trafficAt, trainAt,
} from './miniature';

describe('scrolling through the stops', () => {
  it('gives every stop an equal stretch of the page', () => {
    expect(stopOf(0)).toBe(0);
    expect(stopOf(1)).toBe(STOPS - 1);
    for (let s = 0; s < STOPS; s++) expect(stopOf(shareOf(s))).toBe(s);
  });
});

describe('a camera flight', () => {
  it('leaves from one shot and lands exactly on the next', () => {
    expect(flightAt(SHOTS[2], SHOTS[3], 0)).toEqual(SHOTS[2]);
    expect(flightAt(SHOTS[2], SHOTS[3], 1)).toEqual(SHOTS[3]);
  });

  it('only travels: there is no zoom to change', () => {
    expect(Object.keys(flightAt(SHOTS[0], SHOTS[1], 0.5)).sort()).toEqual(['side', 'x', 'y']);
  });

  it('takes longer the further it goes, within limits', () => {
    expect(flightTime(SHOTS[1], SHOTS[1])).toBe(0);
    expect(flightTime(SHOTS[2], SHOTS[3])).toBeGreaterThan(flightTime(SHOTS[1], SHOTS[2]));
    SHOTS.forEach((a) => SHOTS.forEach((b) => expect(flightTime(a, b)).toBeLessThanOrEqual(2.6)));
  });
});

describe('the truck', () => {
  it('drives on the right, beside the road’s centre line', () => {
    const lane = OUR_LANE.points.slice(0, LOOP.length);
    lane.forEach((p, i) => expect(Math.max(Math.abs(p.x - LOOP[i].x), Math.abs(p.y - LOOP[i].y))).toBe(3));
  });

  it('only ever moves on round the loop, and ends at home', () => {
    TRUCK_AT.slice(1).forEach((d, i) => expect(d).toBeGreaterThanOrEqual(TRUCK_AT[i]));
    const home = onRoute(TRUCK_AT[TRUCK_AT.length - 1]).at;
    expect(Math.abs(home.x - 300)).toBeLessThan(5);
    expect(TRUCK_AT[TRUCK_AT.length - 1]).toBeLessThan(ROUTE_LENGTH);
  });

  it('finds the nearest point of its lane', () => {
    const p = along(OUR_LANE, 500).at;
    expect(distanceTo(OUR_LANE, p)).toBeCloseTo(500, 5);
  });

  it('faces the way the road runs', () => {
    expect(onRoute(TRUCK_AT[0]).heading).toBe('x');
    expect(onRoute(TRUCK_AT[4]).heading).toBe('-x');
  });
});

describe('the world’s life', () => {
  it('sends traffic round the loop and back to where it began', () => {
    const v = TRAFFIC.find((t) => t.lane === ONCOMING)!;
    const now = trafficAt(v, 37), later = trafficAt(v, 37 + ONCOMING.length / v.speed);
    expect(later.at.x).toBeCloseTo(now.at.x, 5);
    expect(later.at.y).toBeCloseTo(now.at.y, 5);
    TRAFFIC.forEach((t) => {
      const m = trafficAt(t, 12.5);
      expect(m.fade).toBeGreaterThanOrEqual(0);
      expect(m.fade).toBeLessThanOrEqual(1);
    });
  });

  it('runs the train off one edge and on at the other', () => {
    expect(trainAt(0).fade).toBe(0);
    const mid = trainAt(20);
    expect(mid.fade).toBe(1);
  });

  it('sends a forklift out laden and back empty, between its two ends', () => {
    const f = FORKLIFTS[0];
    const start = shuttleAt(f, -f.offset);
    expect(start.out).toBe(true);
    expect(start.at).toEqual(f.from);
    expect(shuttleAt(f, -f.offset + f.period * 0.75).out).toBe(false);
  });
});

describe('the world', () => {
  const world = buildWorld();
  it('is drawn once, a whole country of it', () => {
    const standing = world.bands.reduce((n, b) => n + b.length, 0);
    expect(standing).toBeGreaterThan(2000);
    expect(world.flats.length).toBeGreaterThan(500);
  });

  it('has a band of depth for everything that moves in it', () => {
    expect(world.bands.length).toBeGreaterThan(bandOf(1000, 1000));
  });
});
