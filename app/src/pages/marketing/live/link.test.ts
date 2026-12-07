import { describe, expect, it } from 'vitest';
import type { LoadStage } from '../../../data/loads';
import { FRESH, reconcile, stageForStop, stopForStage, type LinkMemo } from './link';

// Plays the link against a tiny model of the page: the journey's stop and the load's stage.
function run(steps: { stop?: number; stage?: LoadStage }[], start: { stop: number; stage: LoadStage }) {
  let { stop, stage } = start;
  let memo: LinkMemo = FRESH;
  const log: string[] = [];
  const settle = () => {
    for (let i = 0; i < 10; i++) {
      const r = reconcile(stop, stage, memo);
      memo = r.memo;
      if (r.action.kind === 'none') return;
      log.push(r.action.kind === 'apply' ? `apply ${r.action.stage}` : `follow ${r.action.stop}`);
      if (r.action.kind === 'apply') stage = r.action.stage;
      else stop = r.action.stop;
    }
    throw new Error('the link did not settle');
  };
  settle();
  for (const s of steps) {
    if (s.stop !== undefined) stop = s.stop;
    if (s.stage !== undefined) stage = s.stage;
    settle();
  }
  return { stop, stage, log };
}

describe('the journey and the demo load', () => {
  it('maps stops and stages both ways', () => {
    expect(stageForStop(0)).toBe('Booked');
    expect(stageForStop(3)).toBe('En route');
    expect(stageForStop(6)).toBe('Complete');
    expect(stopForStage('Booked')).toBe(1);
    expect(stopForStage('Invoiced')).toBe(5);
  });

  it('puts the load at the stage of the step the journey moves to, and back', () => {
    const r = run([{ stop: 2 }, { stop: 4 }, { stop: 1 }], { stop: 0, stage: 'En route' });
    expect(r.log).toEqual(['apply Booked', 'apply Dispatched', 'apply Delivered', 'apply Booked']);
    expect(r.stage).toBe('Booked');
  });

  it('sends the journey on when the load is moved in the demo, without applying it back', () => {
    const r = run([{ stage: 'Dispatched' }], { stop: 1, stage: 'Booked' });
    expect(r.log).toEqual(['follow 2']);
    expect(r).toMatchObject({ stop: 2, stage: 'Dispatched' });
  });

  it('waits for the journey to leave the step it was sent on from', () => {
    let memo: LinkMemo = { applied: 'Booked', settling: false, leaving: null };
    let r = reconcile(1, 'Dispatched', memo);
    expect(r.action).toEqual({ kind: 'follow', stop: 2 });
    memo = r.memo;
    // A render before the scroll lands: still at step 1, nothing is undone.
    r = reconcile(1, 'Dispatched', memo);
    expect(r.action.kind).toBe('none');
    r = reconcile(2, 'Dispatched', r.memo);
    expect(r.action.kind).toBe('none');
  });

  it('waits for an applied stage to arrive before reading the load again', () => {
    let r = reconcile(3, 'Booked', FRESH);
    expect(r.action).toEqual({ kind: 'apply', stage: 'En route' });
    // The load has not been updated yet: not taken for a move in the demo.
    r = reconcile(3, 'Booked', r.memo);
    expect(r.action.kind).toBe('none');
    r = reconcile(3, 'En route', r.memo);
    expect(r.action.kind).toBe('none');
  });

  it('follows a move back made in the demo', () => {
    const r = run([{ stop: 3 }, { stage: 'Dispatched' }], { stop: 1, stage: 'Booked' });
    expect(r.log.slice(-1)).toEqual(['follow 2']);
    expect(r.stop).toBe(2);
  });
});
