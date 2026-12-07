// The docks' scenes, as your truck stands at them (JourneyWorld.tsx asks each frame).
//
// Your trailer's rear doors swing open once it stands at the pickup or the drop and fold back against its sides,
// the load at its tail seen through them; and swing shut again when the forklift is done, before it pulls away.
// At the same time the bay behind the forklift's work comes alive: its roller door rolls up (slat by slat, into
// the wall over it) to show the lit hall behind, and the dock's signal lamp by it turns from red to mint (go);
// done, the lamp goes red and the door comes down again.
//
// Worked out from the journey's moment and the forklift's own clock, eased on the scene's time, so nothing snaps;
// jumped to (the page cut to another place, or out of sight), all of it is simply as it should be there.
// Four movers (two doors, two lamps), drawn only where they are on screen.
import { LOAD_JOBS, standsAt, type JobAt, type Moment } from '../miniature';
import type { Shapes } from './geometry';
import type { Mover, World3D } from './scene';

// (How long the trailer's doors take to swing open or shut, and a roller door to roll up or down, seconds.)
const SWING = 2.6, ROLL = 3.2;
const JOBS: JobAt[] = ['pickup', 'drop'];
// The bay at each place whose door rolls up (models/buildings.ts: the warehouses' docks; its static door is
// rolled part way up, its foot at `top`, and the hall shows behind): its left edge, width, sill, the dock wall's
// face (`face`) and the door's plane (`plane`), and how high the lamp is.
interface Bay { a: number; w: number; sill: number; top: number; plane: number; face: number; lamp: number }
const BAYS: Record<JobAt, Bay> = {
  // (The cold store's second bay: 7 tall; Reno's fifth: 7.5 tall. Each door 0.62 of the way up.)
  pickup: { a: 652, w: 6, sill: 1.2, top: 1.2 + 5.8 * 0.62, plane: 700.45, face: 701.65, lamp: 4.2 },
  drop: { a: 608, w: 7, sill: 1.2, top: 1.2 + 6.3 * 0.62, plane: 298.45, face: 299.65, lamp: 4.4 },
};

// A roller door's lower part, `w` wide and `h` tall, its face toward +y: dark slats each with a bright lip, a row
// of little windows two thirds up, and a hi-vis rail at its foot. (Drawn just behind the static door's plane, so
// rolled up it slides behind that door and into the wall over it, and is never seen to leave.)
function rollerDoor(out: Shapes, w: number, h: number) {
  out.box(0, -0.08, 0, w, 0.1, h, 'shutter');
  for (let z = 0.42; z < h - 0.1; z += 0.42) out.box(0, 0.02, z - 0.05, w, 0.04, 0.07, 'steel');
  const wz = Math.min(h - 0.6, 2.4);
  for (let k = 0; k < 3; k++) out.box(0.5 + (k * (w - 1)) / 3 + 0.15, 0.02, wz, (w - 1) / 3 - 0.3, 0.05, 0.3, 'glassoff');
  out.box(0.05, 0.02, 0, w - 0.1, 0.12, 0.3, 'hivis');
}
// The dock's signal lamp: a dark box on the wall, its red lamp over its green one, each lit by turns (parts).
function signalBox(out: Shapes) {
  out.box(-0.35, 0, 0, 0.7, 0.22, 1.5, 'dark', 0.06);
  for (const z of [0.18, 0.82]) out.box(-0.24, 0.2, z, 0.48, 0.05, 0.48, 'sighead');
}
const lens = (paint: 'stoplamp' | 'golamp', z: number) => (out: Shapes) => out.box(-0.22, 0.24, z, 0.44, 0.04, 0.44, paint);

export interface DockState { open: number; cargo: boolean }

export function createDocks() {
  const out: DockState = { open: 0, cargo: false };
  let lastX = NaN, lastY = NaN;
  const roll: Record<JobAt, number> = { pickup: 0, drop: 0 };
  let gear: { door: Mover; lamp: Mover; shown: boolean }[] | null = null;
  return {
    // The bays' doors and lamps, made once the world is (movers.ts).
    build(w3: World3D) {
      gear = JOBS.map((at) => {
        const b = BAYS[at];
        const door = w3.mover({ draw: (o) => rollerDoor(o, b.w, b.top - b.sill + 0.12), shadow: false });
        const lamp = w3.mover({ draw: signalBox, shadow: false, parts: { stop: lens('stoplamp', 0.82), go: lens('golamp', 0.18) } });
        lamp.place(b.a + b.w + 1.75, b.face, 0, b.lamp);
        return { door, lamp, shown: true };
      });
    },
    // `jobT`: each job's forklift clock (its script's seconds); `jump`: as it should be, at once; `seen`: whether
    // a place is on screen (out of sight its gear is not drawn).
    step(m: Moment, jobT: Record<JobAt, number>, x: number, y: number, dt: number, jump: boolean, seen: (x: number, y: number) => boolean): DockState {
      let want = 0, cargo = false;
      const moving = Number.isFinite(lastX) && Math.hypot(x - lastX, y - lastY) > 0.01;
      lastX = x; lastY = y;
      for (let j = 0; j < JOBS.length; j++) {
        const at = JOBS[j], job = LOAD_JOBS[at], t = jobT[at], n = job.carry.length;
        const here = standsAt(m, at);
        // Open while the forklift has freight to move; the load at the tail: at the pickup the first stack in
        // (the rear lane), at the drop the last one out.
        const done = t >= job.carry[n - 1][1] - 0.1;
        const busy = here && !done && !moving;
        if (here) {
          want = busy ? 1 : 0;
          cargo = done ? at === 'pickup' : at === 'pickup' ? t >= job.carry[0][1] : t < job.carry[n - 1][0] + 0.3;
        }
        // The bay: its door up while the forklift works, its lamp mint once it is all the way up.
        const r = busy ? 1 : 0;
        roll[at] = jump ? r : r > roll[at] ? Math.min(r, roll[at] + dt / ROLL) : Math.max(r, roll[at] - dt / ROLL);
        if (!gear) continue;
        const g = gear[j], b = BAYS[at], on = seen(b.a, b.face);
        if (on !== g.shown) { g.shown = on; g.door.show(on); g.lamp.show(on); }
        if (!on) continue;
        const k = roll[at], e = k * k * (3 - 2 * k);
        g.door.place(b.a, b.plane - 0.22, 0, b.sill + e * (b.top - b.sill + 0.2));
        const go = busy && k > 0.97;
        g.lamp.part('go', go);
        g.lamp.part('stop', !go);
      }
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
