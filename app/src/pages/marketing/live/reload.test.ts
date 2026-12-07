// The live demo's reload: listed by the planner's Connect load for the demo truck, and put back after it is connected.
import { describe, expect, it } from 'vitest';
import { LOADS } from '../../../data/mock';
import { normalizeLoad } from '../../../data/loads';
import { reloadsNear, loadWindows } from '../../../data/routePlan';
import { RELOAD, reloadFor, restoreReload } from './reload';
import { DEMO_LOAD } from './link';

const loads = LOADS.map(normalizeLoad);
const demo = loads.find((l) => l.id === DEMO_LOAD)!;

describe('the live demo reload', () => {
  it('is booked, has no truck, and picks up near Reno the morning after the demo load delivers', () => {
    const r = reloadFor(demo)!;
    expect(r.id).toBe(RELOAD);
    expect(r.unit).toBe('—');
    const empty = loadWindows(demo)!.delivery[1];
    const found = reloadsNear('Reno, NV', [...loads, r], 150, empty);
    expect(found.map((x) => x.load.id)).toContain(RELOAD);
    expect(found.find((x) => x.load.id === RELOAD)!.deadhead).toBeLessThan(20);
  });

  it('is added when missing, put back once connected, and left alone otherwise', () => {
    expect(restoreReload(loads)?.kind).toBe('add');
    const fresh = reloadFor(demo)!;
    expect(restoreReload([...loads, fresh])).toBeNull();
    const connected = { ...fresh, unit: 'T-114 / DV-88', driver: 'Marcus Hale' };
    const back = restoreReload([...loads, connected]);
    expect(back?.kind).toBe('update');
    expect(back?.load.unit).toBe('—');
  });
});
