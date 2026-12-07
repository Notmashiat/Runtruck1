// The landing page's miniature world: the journey the page's scroll carries
// the truck through, its round trip, and the world's own life.
import { describe, expect, it } from 'vitest';
import { ASIDES, JOURNEY } from '../../data/site';
import {
  ASIDE_AT, CRUISE, FORKLIFTS, HITCH, LEG_SECONDS, LOOP, MILES, ONCOMING, OUR_LANE, PALLETS, ROADS, ROUTE_LENGTH, STOPS, STOP_AT, TAKES_OVER, TRAFFIC, TRUCK_AT, UNITS,
  aboardAt, along, buildWorld, distanceTo, freightAt, journeyAt, legAt, momentOf, onRoute, shareOf, shuttleAt, stopAt, tagOf, trafficAt, trainAt,
} from './miniature';
import { beside, kerbs } from './roadLights';

describe('scrolling through the journey', () => {
  it('has the truck at each stop at that stop’s share of the page, in order', () => {
    for (let k = 0; k < STOPS; k++) {
      expect(momentOf(shareOf(k))).toBeCloseTo(STOP_AT[k], 6);
      if (k) expect(shareOf(k)).toBeGreaterThan(shareOf(k - 1));
    }
    expect(momentOf(0)).toBe(0);
    expect(momentOf(1)).toBe(UNITS);
  });

  it('shows a stop’s step when the truck is at it, and never goes back a step as the page goes on', () => {
    for (let k = 0; k < STOPS; k++) expect(stopAt(STOP_AT[k])).toBe(k);
    let was = 0;
    for (let u = 0; u <= UNITS; u += 1) {
      const now = stopAt(u);
      expect(now === was || now === was + 1).toBe(true);
      was = now;
    }
    expect(was).toBe(STOPS - 1);
  });

  it('shows each aside on the drive it is about, under the step it belongs to, and never at a stop', () => {
    const at = ASIDES.map((a) => ASIDE_AT[a.key]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    ASIDES.forEach((a) => {
      expect(JOURNEY[a.step]).toBeDefined();
      // (The step's chip, counted from the opening, is the stop.)
      expect(stopAt(ASIDE_AT[a.key])).toBe(a.step + 1);
    });
    // At a stop itself, where a button lands, the step's own words show: the last thing to take over by then is a step.
    for (let k = 1; k < STOPS; k++) {
      const before = [...TAKES_OVER.slice(1).map((u) => ({ u, aside: false })), ...at.map((u) => ({ u, aside: true }))].filter((x) => x.u <= STOP_AT[k]).sort((x, y) => y.u - x.u)[0];
      expect(before.aside).toBe(false);
    }
  });

  it('knows the leg a moment is in', () => {
    for (let k = 0; k < STOPS - 1; k++) expect(legAt((STOP_AT[k] + STOP_AT[k + 1]) / 2)).toBe(k);
    expect(legAt(UNITS)).toBe(STOPS - 2);
    expect(LEG_SECONDS).toHaveLength(STOPS - 1);
  });
});

describe('the journey, as the scroll carries it', () => {
  it('rests the truck at each stop, where that stop has it', () => {
    for (let k = 0; k < STOPS; k++) {
      expect(journeyAt(STOP_AT[k]).tractor).toBeCloseTo(TRUCK_AT[k], 6);
      expect(journeyAt(STOP_AT[k] + 20).tractor).toBeCloseTo(TRUCK_AT[k], 6);
      if (k) expect(journeyAt(STOP_AT[k] - 20).tractor).toBeCloseTo(TRUCK_AT[k], 6);
    }
  });

  it('starts as a tractor alone, which backs under its trailer and couples when dispatched', () => {
    const waiting = journeyAt(STOP_AT[1]), out = journeyAt(STOP_AT[2]);
    expect(waiting.coupled).toBe(false);
    expect(tagOf(waiting)).toBe('Your truck');
    expect(waiting.tractor - waiting.trailer).toBeGreaterThan(HITCH + 5);
    expect(out.coupled).toBe(true);
    expect(out.tractor - out.trailer).toBeCloseTo(HITCH, 9);
    // It backs before it couples, and the moment they meet nothing jumps: the trailer is where it was parked.
    let was = waiting, backed = false;
    for (let u = STOP_AT[1]; u <= STOP_AT[2]; u += 0.25) {
      const now = journeyAt(u);
      if (!now.coupled && now.tractor < was.tractor) backed = true;
      if (now.coupled && !was.coupled) expect(backed).toBe(true);
      expect(Math.abs(now.trailer - was.trailer)).toBeLessThan(0.3);
      was = now;
    }
  });

  it('covers the same road for the same scroll everywhere: never more than a unit of road a unit', () => {
    let was = journeyAt(0).tractor, fastest = 0;
    for (let u = 0; u <= UNITS; u += 0.5) {
      const now = journeyAt(u).tractor;
      fastest = Math.max(fastest, Math.abs(now - was) / 0.5);
      was = now;
    }
    expect(fastest).toBeLessThanOrEqual(1.0001);
    expect(fastest).toBeGreaterThan(0.99);
    expect(CRUISE).toBeGreaterThan(100);
  });

  it('gets up to speed and stops gently: its speed never changes sharply', () => {
    let a = journeyAt(0).tractor, b = journeyAt(0.5).tractor;
    for (let u = 1; u <= UNITS; u += 0.5) {
      const c = journeyAt(u).tractor;
      expect(Math.abs((c - b) - (b - a))).toBeLessThan(0.02);
      a = b; b = c;
    }
  });

  it('is loaded at the pickup and unloaded at the drop, and says so', () => {
    expect(aboardAt(journeyAt(STOP_AT[2]))).toBe(0);
    expect(tagOf(journeyAt(STOP_AT[2]))).toBe('Hooked up · empty');
    expect(aboardAt(journeyAt(STOP_AT[3]))).toBe(PALLETS);
    expect(tagOf(journeyAt(STOP_AT[3]))).toMatch(new RegExp(`^Loaded · \\d+ of ${MILES} mi$`));
    expect(aboardAt(journeyAt(STOP_AT[4]))).toBe(0);
    expect(tagOf(journeyAt(STOP_AT[4]))).toMatch(/Delivered/);
    expect(tagOf(journeyAt(UNITS))).toMatch(/Home/);
    // A forklift is at work exactly while the count is changing.
    let lifted = { pickup: false, drop: false };
    for (let u = 0; u <= UNITS; u += 1) {
      const m = journeyAt(u);
      if (m.lift) lifted = { ...lifted, [m.lift.at]: true };
      expect(m.state === 'loading' || m.state === 'unloading').toBe(m.lift !== null && m.lift.k < 1);
    }
    expect(lifted).toEqual({ pickup: true, drop: true });
  });

  it('counts the load’s miles from the pickup to the drop', () => {
    expect(journeyAt(STOP_AT[2]).miles).toBe(0);
    expect(journeyAt(STOP_AT[4]).miles).toBe(MILES);
    let was = 0;
    for (let u = STOP_AT[2]; u <= STOP_AT[4]; u += 1) {
      const now = journeyAt(u).miles;
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThanOrEqual(1);
      was = now;
    }
  });

  it('says how many pallets it is showing while it counts them on and off', () => {
    const loading = journeyAt((STOP_AT[2] + STOP_AT[3]) / 2 - 20), full = journeyAt(STOP_AT[3]), empty = journeyAt(STOP_AT[4] + 100);
    expect(tagOf(full, 7)).toBe(`Loading 7 of ${PALLETS} pallets`);
    expect(tagOf(empty, 5)).toBe('Unloading · 5 to go');
    expect(tagOf(loading, aboardAt(loading))).toMatch(/^Loading \d+ of/);
  });

  it('takes the freight off the ground at the pickup and sets it down at the drop, a stack a trip', () => {
    expect(freightAt(journeyAt(0))).toEqual({ pickup: 3, drop: 0 });
    expect(freightAt(journeyAt(STOP_AT[2]))).toEqual({ pickup: 3, drop: 0 });
    expect(freightAt(journeyAt(STOP_AT[3]))).toEqual({ pickup: 0, drop: 0 });
    expect(freightAt(journeyAt(STOP_AT[4]))).toEqual({ pickup: 0, drop: 3 });
    expect(freightAt(journeyAt(UNITS))).toEqual({ pickup: 0, drop: 3 });
    // One way only: scrolling on never puts a stack back at the pickup or takes one from the drop.
    let was = freightAt(journeyAt(0));
    for (let u = 0; u <= UNITS; u += 1) {
      const now = freightAt(journeyAt(u));
      expect(now.pickup).toBeLessThanOrEqual(was.pickup);
      expect(now.drop).toBeGreaterThanOrEqual(was.drop);
      was = now;
    }
  });
});

describe('the light on the roads', () => {
  const P = (x: number, y: number) => ({ x, y });
  // (A line's corners, as text; twice over when it goes round, so that any run of them can be looked for.)
  const corners = (k: { points: { x: number; y: number }[]; loop: boolean }) => { const one = (k.loop ? k.points.slice(0, -1) : k.points).map((p) => `${p.x},${p.y}`).join(' '); return k.loop ? `${one} ${one}` : one; };

  it('follows the kerbs of a T: round each corner of it, straight along its far side, and back at each end', () => {
    // A road east to west, and a side road south from its middle.
    const lines = kerbs([{ points: [P(0, 0), P(100, 0)], loop: false }, { points: [P(50, 0), P(50, 60)], loop: false }]);
    // One line of light, going round for ever: nowhere does it end.
    expect(lines).toHaveLength(1);
    expect(lines[0].loop).toBe(true);
    const drawn = corners(lines[0]);
    for (const run of ['0,0 50,0 50,60', '50,60 50,0 100,0', '100,0 0,0']) expect(drawn).toContain(run);
    // At a road's end it turns back: across the end (a stretch of no length), and down the other side.
    for (const end of ['50,60', '100,0', '0,0']) expect(drawn).toContain(`${end} ${end}`);
  });

  it('turns right at a crossing, each way, and goes round a block', () => {
    const cross = kerbs([{ points: [P(0, 50), P(100, 50)], loop: false }, { points: [P(50, 0), P(50, 100)], loop: false }]);
    expect(cross).toHaveLength(1);
    expect(cross[0].loop).toBe(true);
    const drawn = corners(cross[0]);
    for (const run of ['0,50 50,50 50,100', '50,100 50,50 100,50', '100,50 50,50 50,0', '50,0 50,50 0,50']) expect(drawn).toContain(run);
    const block = kerbs([{ points: [P(0, 0), P(10, 0), P(10, 10), P(0, 10)], loop: true }]);
    expect(block).toHaveLength(2);
    block.forEach((k) => { expect(k.loop).toBe(true); expect(k.headings).toHaveLength(4); expect(k.points[4]).toEqual(k.points[0]); });
  });

  it('runs beside its kerb at a set distance, to the right of the way it goes, round corners too', () => {
    const [k] = kerbs([{ points: [P(0, 0), P(100, 0), P(100, 60)], loop: false }]);
    const line = beside(k, 3).map((p) => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join(' ');
    // Heading east, the right is south; then heading south, the right is west: the corner is inside the turn.
    // Back north the right is east, and the corner is outside it.
    expect(`${line} ${line}`).toContain('97,3 97,57.6 103,57.6 103,-3');
    // Where it turns back, it does so short of the road's end, within the road: 2.4 short, 3 either side.
    expect(line).toContain('103,-3 2.4,-3 2.4,3');
    const block = kerbs([{ points: [P(0, 0), P(10, 0), P(10, 10), P(0, 10)], loop: true }]).map((x) => beside(x, 1));
    // One of a block's two kerbs is inside it all the way round, the other outside.
    const inside = (pts: { x: number; y: number }[]) => pts.every((p) => p.x > 0 && p.x < 10 && p.y > 0 && p.y < 10);
    const outside = (pts: { x: number; y: number }[]) => pts.every((p) => p.x < 0 || p.x > 10 || p.y < 0 || p.y > 10);
    expect([inside(block[0]) && outside(block[1]), inside(block[1]) && outside(block[0])]).toContain(true);
  });

  it('never ends: every line of light in the world goes round, so there is no gap or fade along any road', () => {
    const lines = kerbs(ROADS);
    expect(lines.length).toBeGreaterThan(0);
    lines.forEach((k) => { expect(k.loop).toBe(true); expect(k.points[k.points.length - 1]).toEqual(k.points[0]); });
  });

  it('takes in every road of the world, each side of each once, and no two lines of it cross', () => {
    const lines = kerbs(ROADS);
    expect(ROADS[0]).toEqual({ points: LOOP, loop: true });
    // Every stretch of a kerb is on a road; taken together they cover each road twice (once each way).
    const length = (pts: { x: number; y: number }[]) => pts.slice(1).reduce((s, p, i) => s + Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), 0);
    const roads = ROADS.reduce((s, r) => s + length(r.loop ? [...r.points, r.points[0]] : r.points), 0);
    expect(lines.reduce((s, k) => s + length(k.points), 0)).toBeCloseTo(2 * roads, 6);
    // Moved to the right of their way, no stretch of one crosses a stretch of another at right angles.
    const segs = lines.flatMap((k) => { const pts = beside(k, 3); return pts.slice(1).map((q, i) => [pts[i], q] as const); });
    let crossings = 0;
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const [a, b] = segs[i], [c, d] = segs[j];
      if ((a.y === b.y) === (c.y === d.y)) continue;
      const [h0, h1, v0, v1] = a.y === b.y ? [a, b, c, d] : [c, d, a, b];
      if (v0.x > Math.min(h0.x, h1.x) + 0.01 && v0.x < Math.max(h0.x, h1.x) - 0.01 && h0.y > Math.min(v0.y, v1.y) + 0.01 && h0.y < Math.max(v0.y, v1.y) - 0.01) crossings++;
    }
    expect(crossings).toBe(0);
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
  it('is built once, a whole country of it', () => {
    expect(world.boxes.length).toBeGreaterThan(2000);
    expect(world.flats.length).toBeGreaterThan(500);
  });

  it('says what each thing is, every box of one thing sharing its tag', () => {
    const tags = new Set(world.boxes.map((b) => b.tag).filter(Boolean));
    expect(tags.size).toBeGreaterThan(1000);
    const kinds = new Set([...tags].map((t) => t!.kind));
    for (const kind of ['tree', 'pine', 'building', 'rig', 'crane', 'container', 'lamp', 'turbine'] as const) expect(kinds.has(kind)).toBe(true);
  });

  it('marks nature, and whatever stands on a hill as nature with it', () => {
    const wild = world.boxes.filter((b) => b.nature);
    expect(wild.length).toBeGreaterThan(1000);
    expect(world.boxes.filter((b) => b.mat === 'hill').every((b) => b.nature)).toBe(true);
    expect(world.boxes.filter((b) => b.tag?.kind === 'building').some((b) => b.nature)).toBe(false);
  });
});
