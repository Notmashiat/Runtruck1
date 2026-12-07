// The live demo's next load for your truck: a booked load with no truck yet,
// picking up near where the demo load empties (Reno) the morning after it is
// delivered, so the planner's Connect load has one to list and connect
// (panels.ts: next). It exists only in the demo's sandbox (LiveApp.tsx adds
// it there); the app's own demo records are not changed.
import { normalizeLoad } from '../../../data/loads';
import type { Load } from '../../../data/mock';
import { loadWindows } from '../../../data/routePlan';
import { DEMO_LOAD } from './link';

export const RELOAD = 'L-40231';

const DAY = 24 * 3_600_000;
const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// The load, as it is before it is connected: dated from the demo load's
// delivery (`demo`), picking up the next morning.
export function reloadFor(demo: Load | undefined): Load | null {
  const w = demo ? loadWindows(demo) : null;
  if (!w) return null;
  const day = isoDay(w.delivery[0] + DAY);
  return normalizeLoad({
    id: RELOAD, customer: 'Bayline Distribution', route: 'Sparks, NV → Sacramento, CA', pickup: '', delivery: '',
    driver: 'Unassigned', unit: '—', rate: '$1,180', status: 'Booked', tagClass: 'tag-neutral',
    miles: '134', rpm: '$8.81', pay: '—', margin: '—', commodity: 'Palletized dry goods', weight: '31,600 lb', equip: 'Dry van, 53 ft', temp: 'Ambient', ref: 'PO 55-90231',
    from: 'Bayline Sparks Crossdock', fromAddr: '1200 Glendale Ave, Sparks, NV 89431', to: 'Bayline DC 2', toAddr: '4600 Northgate Blvd, Sacramento, CA 95834',
    carrier: 'Not yet covered', carrierMc: '—', carrierDot: '—',
    stops: [
      { kind: 'Pickup', name: 'Bayline Sparks Crossdock', address: '1200 Glendale Ave, Sparks, NV 89431', when: ' · 07:00–11:00', date: day },
      { kind: 'Delivery', name: 'Bayline DC 2', address: '4600 Northgate Blvd, Sacramento, CA 95834', when: ' · 14:00–20:00', date: day },
    ],
  } as Load);
}

// What to do to the demo's loads so the reload is there as it first was:
// add it, put it back as it was (connected to a truck by the demo), or
// nothing (it is as it was).
export function restoreReload(loads: Load[]): { kind: 'add' | 'update'; load: Load } | null {
  const fresh = reloadFor(loads.find((l) => l.id === DEMO_LOAD));
  if (!fresh) return null;
  const had = loads.find((l) => l.id === RELOAD);
  if (!had) return { kind: 'add', load: fresh };
  return had.unit !== fresh.unit || had.status !== fresh.status || had.driver !== fresh.driver ? { kind: 'update', load: fresh } : null;
}
