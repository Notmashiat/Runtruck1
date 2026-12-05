// The landing page's miniature world: stops, camera flights, the truck's
// round trip and the world's own life.
import { describe, expect, it } from 'vitest';
import {
  FORKLIFTS, HITCH, LOOP, ONCOMING, OUR_LANE, PALLETS, REST, ROUTE_LENGTH, SHOTS, STOPS, TRAFFIC, TRUCK_AT,
  along, bandOf, buildWorld, distanceTo, flightAt, flightTime, freightAt, journeyAt, momentOf, onRoute, shareOf, shuttleAt, stopOf, trafficAt, trainAt,
} from './miniature';

describe('scrolling through the stops', () => {
  it('gives every stop an equal stretch of the page', () => {
    expect(stopOf(0)).toBe(0);
    expect(stopOf(1)).toBe(STOPS - 1);
    for (let s = 0; s < STOPS; s++) expect(stopOf(shareOf(s))).toBe(s);
  });
});

describe('the journey, as the scroll carries it', () => {
  it('is at a stop exactly in the middle of that stop’s stretch of the page', () => {
    for (let k = 0; k < STOPS; k++) expect(momentOf(shareOf(k))).toBeCloseTo(k, 9);
    expect(momentOf(0)).toBe(0);
    expect(momentOf(1)).toBe(STOPS - 1);
  });

  it('rests the truck at each stop, where that stop has it', () => {
    for (let k = 0; k < STOPS; k++) {
      expect(journeyAt(k).tractor).toBeCloseTo(TRUCK_AT[k], 6);
      expect(journeyAt(k + REST * 0.9).tractor).toBeCloseTo(TRUCK_AT[k], 6);
      if (k) expect(journeyAt(k - REST * 0.9).tractor).toBeCloseTo(TRUCK_AT[k], 6);
    }
  });

  it('starts as a tractor alone, which backs under its trailer and couples when dispatched', () => {
    const waiting = journeyAt(0.5), backing = journeyAt(1 + REST + 0.1), coupled = journeyAt(1.5), out = journeyAt(2);
    expect(waiting.coupled).toBe(false);
    expect(waiting.tractor - waiting.trailer).toBeGreaterThan(HITCH + 5);
    expect(backing.coupled).toBe(false);
    expect(backing.tractor).toBeLessThan(waiting.tractor);
    expect(backing.trailer).toBe(waiting.trailer);
    expect(coupled.coupled).toBe(true);
    expect(out.tractor - out.trailer).toBeCloseTo(HITCH, 9);
    // The moment they meet, nothing jumps: the trailer is where it was parked.
    let was = journeyAt(1).trailer;
    for (let t = 1; t <= 2; t += 0.002) {
      const now = journeyAt(t).trailer;
      expect(Math.abs(now - was)).toBeLessThan(4);
      was = now;
    }
  });

  it('never jumps: a little further through the journey is a little further along the road', () => {
    let was = journeyAt(0).tractor;
    for (let t = 0; t <= STOPS - 1; t += 0.001) {
      const now = journeyAt(t).tractor;
      expect(Math.abs(now - was)).toBeLessThan(4);
      was = now;
    }
  });

  it('is loaded at the pickup and unloaded at the drop', () => {
    expect(journeyAt(2).aboard).toBe(0);
    expect(journeyAt(2.5).lift?.at).toBe('pickup');
    expect(journeyAt(3).aboard).toBe(PALLETS);
    expect(journeyAt(4 - REST / 2).lift?.at).toBe('drop');
    expect(journeyAt(4).aboard).toBe(0);
    expect(journeyAt(4).tag).toMatch(/Delivered/);
    expect(journeyAt(6).tag).toMatch(/Home/);
  });

  it('takes the freight off the ground at the pickup and sets it down at the drop, a stack a trip', () => {
    expect(freightAt(journeyAt(0))).toEqual({ pickup: 3, drop: 0 });
    expect(freightAt(journeyAt(2))).toEqual({ pickup: 3, drop: 0 });
    expect(freightAt(journeyAt(3))).toEqual({ pickup: 0, drop: 0 });
    expect(freightAt(journeyAt(4))).toEqual({ pickup: 0, drop: 3 });
    expect(freightAt(journeyAt(6))).toEqual({ pickup: 0, drop: 3 });
    // One way only: scrolling on never puts a stack back at the pickup or takes one from the drop.
    let was = freightAt(journeyAt(0));
    for (let t = 0; t <= STOPS - 1; t += 0.002) {
      const now = freightAt(journeyAt(t));
      expect(now.pickup).toBeLessThanOrEqual(was.pickup);
      expect(now.drop).toBeGreaterThanOrEqual(was.drop);
      was = now;
    }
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
