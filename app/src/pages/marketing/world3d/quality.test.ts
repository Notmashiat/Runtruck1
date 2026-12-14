import { describe, expect, it } from 'vitest';
import { BUDGET, Governor, startTier, type TierName } from './quality';

// The governor, driven with made-up timings (no graphics card here). `gap`: the time between frames, ms; `cost`:
// what the card's clock says each frame cost, where there is one.

// A stand-in for the drawing with the card's clock (EXT_disjoint_timer_query_webgl2): each query answers with
// the cost set for the frame it was opened in.
function fakeCard(card = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)') {
  const state = { cost: 1, card };
  let open: { ns: number } | null = null;
  const gl = {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
    getExtension: (name: string) => (name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 12 } : null),
    getParameter: (what: number) => (what === 12 ? state.card : false),
    createQuery: () => ({ ns: 0 }),
    deleteQuery: () => {},
    beginQuery: (_: number, q: { ns: number }) => { open = q; },
    endQuery: () => { if (open) open.ns = state.cost * 1e6; open = null; },
    getQueryParameter: (q: { ns: number }, what: number) => (what === 1 ? true : q.ns),
  };
  return { gl: gl as unknown as WebGL2RenderingContext, state };
}

// Runs it for `seconds` at one frame every `gap` ms; the picture shows a waiting change at once (as when it is
// covered), unless `still` (a picture at rest, which keeps it waiting). Returns the tiers it went through.
function run(g: Governor, clock: { now: number }, seconds: number, gap: number, opts: { every?: number; still?: boolean } = {}): TierName[] {
  const went: TierName[] = [];
  for (const end = clock.now + seconds * 1000; clock.now < end; clock.now += gap) {
    if (g.frame(clock.now, opts.every ?? 1)) went.push(g.tier.name);
    if (!opts.still) g.pending = null;
    g.begin();
    g.end();
  }
  return went;
}

describe('where the quality starts', () => {
  it('at the top on a graphics card of its own, medium on a Mac, lean on one built in or none', () => {
    expect(startTier('ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 Ti (0x00001E07) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('ultra');
    expect(startTier('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('ultra');
    expect(startTier('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe('medium');
    expect(startTier('Apple GPU')).toBe('medium');
    expect(startTier('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('lean');
    expect(startTier('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('lean');
    expect(startTier('')).toBe('lean');
    expect(startTier('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe('lean');
  });
  it('a phone starts lean and stays lean, however easy its frames', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: true });
    state.cost = 0.5;
    expect(g.tier.name).toBe('lean');
    expect(run(g, { now: 1000 }, 30, 1000 / 60)).toEqual([]);
  });
  it('a tier asked for is held', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: false, want: 'medium' });
    state.cost = 40;
    expect(run(g, { now: 1000 }, 20, 40)).toEqual([]);
    expect(g.tier.name).toBe('medium');
  });
});

describe('the governor with the card’s clock', () => {
  it('the owner’s machine: a quick card on a 167 Hz screen is ultra and stays there', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: false });
    expect(g.tier.name).toBe('ultra');
    // (0.6 ms of scene work a frame, a frame every 6 ms; the old governor judged against the screen's 6 ms.)
    state.cost = 3;
    expect(run(g, { now: 1000 }, 60, 1000 / 167)).toEqual([]);
    // (Even a card that takes 9 ms a frame, more than that screen's beat, is well inside a smooth 60.)
    state.cost = 9;
    expect(run(g, { now: 100000 }, 60, 1000 / 167)).toEqual([]);
    expect(g.tier.name).toBe('ultra');
  });
  it('a built-in card with room steps up from lean within seconds', () => {
    const { gl, state } = fakeCard('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)');
    const g = new Governor(gl, { lean: false });
    expect(g.tier.name).toBe('lean');
    state.cost = 4;
    const clock = { now: 1000 };
    const went = run(g, clock, 8, 1000 / 60);
    expect(went[0]).toBe('medium');
    expect(run(g, clock, 15, 1000 / 60).concat(went)).toContain('ultra');
  });
  it('a busy laptop that cannot keep up steps down at once, shows it at once, and settles where it can', () => {
    const { gl, state } = fakeCard('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)');
    const g = new Governor(gl, { lean: false });
    const clock = { now: 1000 };
    // (Every frame keeps the card busy for 40 ms at medium: far past a frame. Down two tiers, after one second.)
    const went: TierName[] = [];
    for (const end = clock.now + 6000; clock.now < end; clock.now += 1000 / 60) {
      state.cost = g.tier.name === 'medium' ? 40 : g.tier.name === 'lean' ? 22 : 9;
      if (g.frame(clock.now)) { went.push(g.tier.name); expect(g.urgent).toBe(true); g.pending = null; g.urgent = false; }
      g.begin();
      g.end();
    }
    expect(went).toEqual(['light']);
  });
  it('on built-in graphics it steps up only while the world is covered, and steps down anywhere', () => {
    const { gl, state } = fakeCard('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)');
    const g = new Governor(gl, { lean: false });
    const clock = { now: 1000 };
    state.cost = 3;
    // (In the journey: easy frames, but no step up.)
    const drive = () => { const went: TierName[] = []; for (const end = clock.now + 8000; clock.now < end; clock.now += 1000 / 60) { g.climb = false; if (g.frame(clock.now)) went.push(g.tier.name); g.pending = null; g.begin(); g.end(); } return went; };
    expect(drive()).toEqual([]);
    // (Behind the opening: up it goes.)
    g.climb = true;
    expect(run(g, clock, 4, 1000 / 60)[0]).toBe('medium');
    // (And in the journey, real slowness still steps it down.)
    state.cost = 40;
    expect(drive().length).toBeGreaterThan(0);
  });
  it('a graphics card of its own steps up wherever the page is', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: false, want: null });
    g.tier = { ...g.tier, name: 'high' } as typeof g.tier;
    state.cost = 3;
    g.climb = false;
    expect(run(g, { now: 1000 }, 8, 1000 / 60)).toContain('ultra');
  });
  it('the lightest tier is drawn at most 30 times a second', async () => {
    const { TIERS } = await import('./quality');
    expect(TIERS.light.half).toBe(true);
    expect(TIERS.lean.half).toBeFalsy();
  });
  it('steps down only on slowness that lasts', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: false });
    const clock = { now: 1000 };
    state.cost = 3;
    run(g, clock, 5, 1000 / 60);
    // (Half a second of heavy frames: a hitch, not a slow machine.)
    state.cost = 30;
    expect(run(g, clock, 0.5, 1000 / 60)).toEqual([]);
    state.cost = 3;
    expect(run(g, clock, 5, 1000 / 60)).toEqual([]);
    // (Seconds of them: down a tier at a time, to where it fits.)
    state.cost = 14;
    const went = run(g, clock, 3, 1000 / 60);
    expect(went[0]).toBe('high');
    state.cost = 8;
    expect(run(g, clock, 20, 1000 / 60)).toEqual([]);
    expect(g.tier.name).toBe(went[went.length - 1]);
  });
  it('a step up that was too much is taken back and not tried again for a good while', () => {
    const { gl, state } = fakeCard('ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Direct3D11 vs_5_0 ps_5_0, D3D11)');
    const g = new Governor(gl, { lean: false });
    g.tier = { ...g.tier, name: 'high' } as typeof g.tier;
    const clock = { now: 1000 };
    const went: TierName[] = [];
    // (Easy at high, too slow at ultra.)
    for (const end = clock.now + 25000; clock.now < end; clock.now += 1000 / 60) {
      state.cost = g.tier.name === 'ultra' ? 15 : 6;
      if (g.frame(clock.now)) went.push(g.tier.name);
      g.pending = null;
      g.begin();
      g.end();
    }
    expect(went).toEqual(['ultra', 'high']);
  });
  it('the first seconds, a stall and a hidden tab never count', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: false });
    const clock = { now: 1000 };
    // (Programs compiling as the page opens: two seconds of very long frames.)
    state.cost = 60;
    expect(run(g, clock, 2, 70)).toEqual([]);
    state.cost = 3;
    expect(run(g, clock, 5, 1000 / 60)).toEqual([]);
    // (The tab hidden for a quarter of a minute, then a few heavy frames as it comes back.)
    clock.now += 16568;
    state.cost = 50;
    expect(run(g, clock, 0.4, 50)).toEqual([]);
    state.cost = 3;
    expect(run(g, clock, 10, 1000 / 60)).toEqual([]);
    expect(g.tier.name).toBe('ultra');
  });
  it('a change waits to be shown, and nothing more is decided until it is', () => {
    const { gl, state } = fakeCard();
    const g = new Governor(gl, { lean: false });
    const clock = { now: 1000 };
    state.cost = 15;
    // (A still picture: the step down waits, and is not followed by another.)
    expect(run(g, clock, 20, 1000 / 60, { still: true })).toEqual(['high']);
    expect(g.pending?.name).toBe('high');
  });
});

describe('the governor without the card’s clock', () => {
  const plain = () => new Governor(null, { lean: false, card: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)' });
  it('a 167 Hz screen whose frames come on time is ultra, drawn every refresh or every other', () => {
    const g = plain();
    const clock = { now: 1000 };
    expect(run(g, clock, 30, 1000 / 167)).toEqual([]);
    // (At rest the page draws every other refresh: 12 ms apart, twice the screen's beat, and no slower for it.)
    expect(run(g, clock, 30, 2000 / 167, { every: 2 })).toEqual([]);
    // (Behind the opening on a 60 Hz screen: every other refresh is 33 ms apart.)
    expect(run(g, clock, 30, 2000 / 60, { every: 2 })).toEqual([]);
    expect(g.tier.name).toBe('ultra');
  });
  it('frames well inside a smooth 60 are not slow, whatever the screen', () => {
    const g = plain();
    // (A 144 Hz screen missing every other refresh: 72 a second.)
    expect(run(g, { now: 1000 }, 30, 2000 / 144)).toEqual([]);
    expect(BUDGET).toBeCloseTo(16.67, 1);
  });
  it('steps down when frames really are slow for seconds, and tries a step up again later', () => {
    const g = new Governor(null, { lean: false, card: 'Apple M2' });
    const clock = { now: 1000 };
    expect(g.tier.name).toBe('medium');
    // (30 a second for five seconds.)
    const down = run(g, clock, 5, 1000 / 30);
    expect(down[0]).toBe('lean');
    // (Then on time: up again, a tier at a time.)
    const up = run(g, clock, 40, 1000 / 60);
    expect(up[0]).toBe(down.length > 1 ? 'lean' : 'medium');
    expect(up[up.length - 1]).toBe('ultra');
  });
  it('frames under about 27 a second step it down at once, two tiers when under 20', () => {
    const g = new Governor(null, { lean: false, card: 'Apple M2' });
    const clock = { now: 1000 };
    expect(g.tier.name).toBe('medium');
    run(g, clock, 1.5, 1000 / 60);
    const once = run(g, clock, 2.5, 1000 / 24);
    expect(once).toEqual(['lean']);
    const g2 = new Governor(null, { lean: false, card: 'Apple M2' });
    const c2 = { now: 1000 };
    run(g2, c2, 1.5, 1000 / 60);
    expect(run(g2, c2, 2.5, 1000 / 15)).toEqual(['light']);
  });
  it('a trial step up that drops frames is taken back', () => {
    const g = new Governor(null, { lean: false, card: 'Apple M2' });
    const clock = { now: 1000 };
    const went: TierName[] = [];
    for (const end = clock.now + 25000; clock.now < end;) {
      if (g.frame(clock.now)) went.push(g.tier.name);
      g.pending = null;
      clock.now += g.tier.name === 'ultra' ? 1000 / 30 : 1000 / 60;
    }
    expect(went.slice(-2)).toEqual(['ultra', 'high']);
  });
});
