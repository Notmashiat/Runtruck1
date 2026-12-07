// The journey and the live demo tell one story: the demo load is at the
// stage of the journey's step, and moving it in the demo moves the journey.
// Pure logic here (tested in link.test.ts); LiveApp.tsx applies it.
import type { LoadStage } from '../../../data/loads';

// The one load the journey follows: Northgate Foods, Fresno to Reno, on
// Marcus Hale's truck T-114 (data/mock.ts).
export const DEMO_LOAD = 'L-40218';

// The journey's stops: 0 the opening, then 1 Booked … 6 Paid.
const STAGE_AT: LoadStage[] = ['Booked', 'Booked', 'Dispatched', 'En route', 'Delivered', 'Invoiced', 'Complete'];
export const LAST_STOP = STAGE_AT.length - 1;

export function stageForStop(stop: number): LoadStage {
  return STAGE_AT[Math.max(0, Math.min(LAST_STOP, Math.round(stop)))];
}

// The journey's step for a stage (Booked is step 1: the opening shows no load).
export function stopForStage(stage: LoadStage): number {
  return Math.max(1, STAGE_AT.indexOf(stage));
}

// What the link remembers: the stage it last put the load at (or followed
// it to), whether it is waiting for the load to get there, and the step the
// journey was at when it was sent on (it is waiting for the journey to leave it).
export interface LinkMemo { applied: LoadStage | null; settling: boolean; leaving: number | null }
export const FRESH: LinkMemo = { applied: null, settling: false, leaving: null };

export type LinkAction = { kind: 'none' } | { kind: 'apply'; stage: LoadStage } | { kind: 'follow'; stop: number };

// What to do now that the journey is at `stop` and the demo load at `stage`.
// - The journey moved (its stage is not the one applied): put the load at it
//   ('apply'), then wait until the load is there before reading it again.
// - The load moved in the demo (by the visitor or the demo's pointer):
//   send the journey to that stage's step ('follow') and count the stage as
//   applied, so the journey's arrival is not applied back over it.
// Each change is answered once and the answer leads to no further change:
// the two never chase each other.
export function reconcile(stop: number, stage: LoadStage | null, memo: LinkMemo): { action: LinkAction; memo: LinkMemo } {
  if (memo.leaving !== null) {
    // The journey was sent on and has not left yet.
    if (stop === memo.leaving) return { action: { kind: 'none' }, memo };
    memo = { ...memo, leaving: null };
  }
  const wanted = stageForStop(stop);
  if (memo.settling) {
    // Waiting for the load to reach what was applied (unless the journey moved on meanwhile).
    if (stage !== memo.applied && memo.applied === wanted) return { action: { kind: 'none' }, memo };
    memo = { ...memo, settling: false };
  }
  if (memo.applied !== wanted) {
    if (stage === wanted) return { action: { kind: 'none' }, memo: { applied: wanted, settling: false, leaving: null } };
    return { action: { kind: 'apply', stage: wanted }, memo: { applied: wanted, settling: true, leaving: null } };
  }
  if (stage && stage !== memo.applied) {
    const to = stopForStage(stage);
    return { action: { kind: 'follow', stop: to }, memo: { applied: stage, settling: false, leaving: stop } };
  }
  return { action: { kind: 'none' }, memo };
}
