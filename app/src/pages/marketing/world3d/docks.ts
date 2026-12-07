// The docks' scenes, as your truck stands at them (JourneyWorld.tsx asks each frame): its trailer's rear doors
// swing open once it stands at the pickup or the drop and fold back against its sides, the load at its tail seen
// through them; and swing shut again when the forklift is done, before it pulls away. Worked out from the
// journey's moment and the forklift's own clock, eased on the scene's time, so nothing snaps; jumped to (the page
// cut to another place, or out of sight), the doors are simply as they should be there.
import { LOAD_JOBS, standsAt, type JobAt, type Moment } from '../miniature';

// (How long the doors take to swing open or shut, seconds; quicker if the rig is already moving.)
const SWING = 2.6;
const JOBS: JobAt[] = ['pickup', 'drop'];

export interface DockState { open: number; cargo: boolean }

export function createDocks() {
  const out: DockState = { open: 0, cargo: false };
  let lastX = NaN, lastY = NaN;
  return {
    // `jobT`: each job's forklift clock (its script's seconds); `jump`: as it should be, at once.
    step(m: Moment, jobT: Record<JobAt, number>, x: number, y: number, dt: number, jump: boolean): DockState {
      let want = 0, cargo = false;
      for (const at of JOBS) {
        if (!standsAt(m, at)) continue;
        const job = LOAD_JOBS[at], t = jobT[at], n = job.carry.length;
        // Open while the forklift has freight to move; the load at the tail: at the pickup the first stack in
        // (the rear lane), at the drop the last one out.
        const done = t >= job.carry[n - 1][1] - 0.1;
        want = done ? 0 : 1;
        cargo = at === 'pickup' ? t >= job.carry[0][1] : t < job.carry[n - 1][0] + 0.3;
        if (done) cargo = at === 'pickup';
      }
      const moving = Number.isFinite(lastX) && Math.hypot(x - lastX, y - lastY) > 0.01;
      lastX = x; lastY = y;
      if (moving) want = 0;
      if (jump) out.open = want;
      else {
        const step = (dt / SWING) * (moving ? 3 : 1);
        out.open = want > out.open ? Math.min(want, out.open + step) : Math.max(want, out.open - step);
      }
      out.cargo = cargo;
      return out;
    },
  };
}
