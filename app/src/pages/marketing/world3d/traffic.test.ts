// Traffic against your rig, driven as JourneyWorld drives it: the rig and where it is about to be while it moves,
// only the rig itself once it stands (parked). A queue that builds up while the page rests must clear.
import { describe, expect, it } from 'vitest';
import { Traffic } from './traffic';
import { poseRig, rigPose } from './rig';
import { OUR_LANE, UNITS, journeyAt } from '../miniature';

const DT = 1 / 20;

function drive() {
  const t = new Traffic(), pose = rigPose(), rigs = [pose, rigPose(), rigPose(), rigPose(), rigPose()];
  let clock = 100;
  const lag = () => (t as unknown as { lag: Float64Array }).lag;
  const at = (u: number, v: number) => {
    const m = journeyAt(u);
    poseRig(OUR_LANE, m.tractor, m.trailer, m.coupled, pose);
    if (v === 0) return;
    const on = 9 + Math.max(0, v) * 0.5, back = 9 + Math.max(0, -v) * 0.5;
    for (let k = 1; k < rigs.length; k++) {
      const f = k <= 2 ? (on * k) / 2 : (-back * (k - 2)) / 2;
      poseRig(OUR_LANE, m.tractor + f, m.coupled ? m.trailer + f : m.trailer, m.coupled, rigs[k]);
    }
  };
  return {
    // Scroll from a to b at `speed` units a second; the worst a vehicle falls behind its timetable on the way.
    go(a: number, b: number, speed: number) {
      let worst = 0;
      const v = Math.sign(b - a) * speed;
      for (let u = a; (b - u) * Math.sign(b - a) > 0; u += v * DT) {
        at(u, v); clock += DT; t.step(clock, DT, rigs, false);
        worst = Math.max(worst, ...lag());
      }
      return worst;
    },
    // Rest at u for `seconds`; how much each vehicle fell further behind over the last `last` of them.
    rest(u: number, seconds: number, last: number) {
      at(u, 0);
      let from: number[] = [];
      for (let f = 0; f * DT < seconds; f++) {
        if (f * DT >= seconds - last && !from.length) from = Array.from(lag());
        clock += DT; t.step(clock, DT, rigs, true);
      }
      return Array.from(lag()).map((l, i) => l - from[i]);
    },
  };
}
const stuck = (grew: number[]) => grew.map((g, i) => (g > 5 ? i : -1)).filter((i) => i >= 0);

describe('traffic against your rig', () => {
  it('drives past the rig as it turns at (613,645) and into the junction at (790,330), and does not fall behind', () => {
    for (const [a, b] of [[690, 770], [2690, 2810], [770, 690]] as const) {
      for (const speed of [15, 60, 300]) {
        const d = drive();
        d.go(a - Math.sign(b - a) * 40, a, 60);
        expect(d.go(a, b, speed), `${a} to ${b} at ${speed}`).toBeLessThan(10);
      }
    }
  });

  // Where the rig stands, the vehicles that pass it at rest keep going. (Some places across a junction or round
  // a corner are known to hold a queue for as long as the page rests: the rig stands across the lane itself.)
  const HELD = [[725, 750], [880, 965], [1245, 1330], [1420, 1445], [1565, 1650], [1690, 1775], [2095, 2120], [2260, 2285], [2405, 2485], [2730, 2815], [3745, 3820]];
  it('at rest anywhere else on the journey, no queue builds up beside the rig', () => {
    const bad: string[] = [];
    for (let u = 0; u <= UNITS; u += 10) {
      if (HELD.some(([a, b]) => u >= a && u <= b)) continue;
      const d = drive();
      d.go(Math.max(0, u - 40), u, 60);
      const s = stuck(d.rest(u, 30, 15));
      if (s.length) bad.push(`${u}: ${s.join(',')}`);
    }
    expect(bad).toEqual([]);
  }, 120000);

  it('the vehicles at (623,660) and (790,330) pass the rig standing at 700, 720 and 2725', () => {
    for (const u of [700, 720, 2725]) {
      const d = drive();
      d.go(u - 40, u, 60);
      expect(stuck(d.rest(u, 60, 20)), `rest at ${u}`).toEqual([]);
    }
  });
});
