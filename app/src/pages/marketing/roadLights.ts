// Light on the roads, behind the page's opening. The world lies dimmed behind the headline; over it, along
// every road, run trails of light the way a long exposure shows a road at night: a bundle of fine strands on
// each side of the road, one side in the brand's mint and the other in the action coral, each strand faintly
// lit all along and carrying brighter pulses that stream down it, a bright head with a long tail. Strands
// overlap and add up, so a bundle has a hot core and a soft bloom. (JourneyWorld.tsx draws it while the opening
// is over the scene, and fades it as the page scrolls into How it works.)
//
// It is one canvas the size of the scene, drawn each frame in the scene's own place: every strand is a line
// along a road in the world's units, put on screen by the camera. A straight stretch of a strand is one
// stroke whose gradient holds every pulse on it, so a frame is a few hundred strokes.
import { ROADS, iso, type Pt } from './miniature';

// The strands on one side of a road: how far from its centre line (the lanes are 3 either side of it), how
// fast their pulses run (the world's units a second), how long a pulse's tail is, how far apart pulses come,
// and how bright the strand is.
const STRANDS = [
  { off: 1.3, speed: 44, tail: 80, apart: 250, lit: 0.6 },
  { off: 2.0, speed: 66, tail: 130, apart: 330, lit: 0.95 },
  { off: 2.7, speed: 53, tail: 64, apart: 205, lit: 0.7 },
  { off: 3.4, speed: 80, tail: 150, apart: 410, lit: 1 },
  { off: 4.1, speed: 59, tail: 96, apart: 290, lit: 0.65 },
  { off: 4.8, speed: 72, tail: 116, apart: 365, lit: 0.5 },
];
// A strand's own faint light, all along it, as a share of a pulse's head.
const GLOW = 0.14;
// How a strand is stroked ([width in the world's units, strength]): the fine line itself with a little glow
// close round it; and, for two strands of each bundle only (the haze is too soft to tell six apart, and a
// third of the strokes), the bloom, wide and faint, then nearer.
const FINE: [number, number][] = [[1.1, 0.16], [0.36, 0.95]];
const BLOOM: [number, number][] = [[9, 0.066], [5, 0.12], [2.4, 0.225]];
// By day the lines are ink, not light: there is no adding up, so they are laid on a little stronger.
const BY_DAY = 1.25;
// The two colours, by night (light, added up) and by day (ink on the page's paper); and how far a pulse's
// head goes toward white by night.
const NIGHT: [number, number, number][] = [[128, 240, 200], [255, 122, 92]];
const DAY: [number, number, number][] = [[0, 98, 90], [228, 80, 46]];
const HOT = 0.75;
// A road's corners are rounded for the light, this far back from each (the world's units): it bends, as a
// stream does, where the road turns square.
const BEND = 5;

interface Strand { pts: Pt[]; at: number[]; loop: boolean; passes: [number, number][]; lean: boolean; way: 1 | -1; hue: 0 | 1; speed: number; tail: number; apart: number; lit: number; phase: number }

// A road's centre line moved sideways by `d` (roads run along the axes, so a corner moves both ways).
export function beside(points: Pt[], loop: boolean, d: number): Pt[] {
  const all = loop ? [...points, points[0]] : points;
  const normals = all.slice(1).map((b, i) => { const a = all[i]; const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y) || 1; return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }; });
  const n = normals.length;
  const out = all.map((p, i) => {
    const before = i > 0 ? normals[i - 1] : loop ? normals[n - 1] : normals[0];
    const after = i < n ? normals[i] : loop ? normals[0] : normals[n - 1];
    const same = before.x === after.x && before.y === after.y;
    return { x: p.x + d * (same ? before.x : before.x + after.x), y: p.y + d * (same ? before.y : before.y + after.y) };
  });
  return out;
}

function strands(): Strand[] {
  const out: Strand[] = [];
  ROADS.forEach((road, r) => {
    for (const side of [1, -1] as const) {
      STRANDS.forEach((s, k) => {
        const pts = beside(road.points, road.loop, side * s.off);
        const at = [0];
        for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
        const length = at[at.length - 1];
        // (Round a loop a whole number of pulses fit, so none appears from nowhere where it closes.)
        const apart = road.loop ? length / Math.max(1, Math.round(length / s.apart)) : s.apart;
        out.push({ pts, at, loop: road.loop, passes: k === 1 || k === 4 ? [...BLOOM, ...FINE] : FINE, lean: k === 1 || k === 3 || k === 4, way: side, hue: side > 0 ? 0 : 1, speed: s.speed, tail: s.tail, apart, lit: s.lit, phase: ((r * 97 + k * 61 + (side > 0 ? 0 : 131)) % 360) / 360 * apart });
      });
    }
  });
  return out;
}

// Where the scene is on screen: the board's place (px), its scale, the stage's size, the drawing's origin, and
// how many of the screen's pixels there are to one of the page's (two at most).
export interface LightView { tx: number; ty: number; z: number; w: number; h: number; ox: number; oy: number; dpr: number }
// What the lights are given to go by: where the scene is, how strong they are (0 to 1, all of them), the
// theme, and the place they are switched on from.
export interface LightState { view: LightView; strength: number; dark: boolean; cx: number; cy: number }

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// One frame of them. `seconds`: the time the pulses run by. `spread`: 0 to 1, how far the light has spread
// from where it is switched on (1: everywhere). `lean`: for a device that is struggling, half the strands
// and no bloom.
function paint(canvas: Canvas, ctx: Ctx, lines: Strand[], state: LightState, seconds: number, strength: number, spread: number, lean: boolean) {
  const { view, dark, cx, cy } = state;
  const dpr = view.dpr;
  const W = Math.round(view.w * dpr), H = Math.round(view.h * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, view.w, view.h);
  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
  ctx.lineCap = 'butt';
  const hues = dark ? NIGHT : DAY;
  const pad = 40;
  const onScreen = (p: Pt) => { const s = iso(p.x, p.y, 0.2); return { x: (s.x + view.ox) * view.z + view.tx, y: (s.y + view.oy) * view.z + view.ty }; };
  for (const line of lines) {
    if (lean && !line.lean) continue;
    const passes = lean ? FINE : line.passes;
    // Where, along the strand, a pulse's head is (the others are whole gaps from it), and how lit a place
    // along it is: full at a head, falling away down its tail behind, and coming up softly just ahead.
    const head = (((line.phase + line.way * line.speed * seconds) % line.apart) + line.apart) % line.apart;
    const [cr, cg, cb] = hues[line.hue];
    const inkAt = (d: number) => {
      const ahead = ((((head - d) * line.way) % line.apart) + line.apart) % line.apart;   // how far on the next head is
      const pulse = ahead < line.tail ? (1 - ahead / line.tail) ** 2 : line.apart - ahead < 4 ? 1 - (line.apart - ahead) / 4 : 0;
      const hot = dark ? HOT * pulse ** 4 : 0;
      return `rgba(${Math.round(cr + (255 - cr) * hot)}, ${Math.round(cg + (255 - cg) * hot)}, ${Math.round(cb + (255 - cb) * hot)}, ${((GLOW + (1 - GLOW) * pulse) * line.lit).toFixed(3)})`;
    };
    const last = line.pts.length - 1;
    for (let i = 1; i <= last; i++) {
      const p0 = line.pts[i - 1], p1 = line.pts[i];
      const d0 = line.at[i - 1], d1 = line.at[i], span = d1 - d0;
      if (span <= 0) continue;
      // The stretch stops short of a corner at either end, where the bend takes over.
      const cornerBefore = i > 1 || line.loop, cornerAfter = i < last || line.loop;
      const r = Math.min(BEND, span / 2);
      const ux = (p1.x - p0.x) / span, uy = (p1.y - p0.y) / span;
      const from = cornerBefore ? r : 0, to = span - (cornerAfter ? r : 0);
      const a = onScreen({ x: p0.x + ux * from, y: p0.y + uy * from }), b = onScreen({ x: p0.x + ux * to, y: p0.y + uy * to });
      const seen = !(Math.max(a.x, b.x) < -pad || Math.min(a.x, b.x) > view.w + pad || Math.max(a.y, b.y) < -pad || Math.min(a.y, b.y) > view.h + pad);
      if (seen && to > from) {
        // The places along this stretch where the light turns: each head, the foot of its tail and points down it.
        const s0 = d0 + from, s1 = d0 + to;
        const turns = [s0, s1];
        const first = Math.floor((s0 - head) / line.apart) - 1, end = Math.ceil((s1 - head) / line.apart) + 1;
        for (let k = first; k <= end; k++) {
          const h = head + k * line.apart;
          for (const back of [-4, -0.01, 0, 0.06, 0.14, 0.3, 0.55, 1]) {
            const d = back < 0 ? h + line.way * -back : h - line.way * back * line.tail;
            if (d > s0 && d < s1) turns.push(d);
          }
        }
        turns.sort((x, y) => x - y);
        const paint = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        for (const d of turns) paint.addColorStop(Math.min(1, Math.max(0, (d - s0) / (s1 - s0))), inkAt(d));
        ctx.strokeStyle = paint;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        for (const [wide, strong] of passes) {
          ctx.lineWidth = Math.max(0.75, wide * 5 * view.z);
          ctx.globalAlpha = Math.min(1, strength * strong * (dark ? 1 : BY_DAY));
          ctx.stroke();
        }
      }
      // The bend into the next stretch.
      if (cornerAfter) {
        const q = line.pts[i === last ? 1 : i + 1];
        const next = Math.abs(q.x - p1.x) + Math.abs(q.y - p1.y);
        if (next <= 0) continue;
        const r2 = Math.min(BEND, next / 2);
        const c = onScreen(p1), e2 = onScreen({ x: p1.x + ((q.x - p1.x) / next) * r2, y: p1.y + ((q.y - p1.y) / next) * r2 });
        if (Math.max(b.x, e2.x) < -pad || Math.min(b.x, e2.x) > view.w + pad || Math.max(b.y, e2.y) < -pad || Math.min(b.y, e2.y) > view.h + pad) continue;
        const paint = ctx.createLinearGradient(b.x, b.y, e2.x, e2.y);
        paint.addColorStop(0, inkAt(d1 - r));
        paint.addColorStop(0.5, inkAt(d1));
        paint.addColorStop(1, inkAt(d1 + r2));
        ctx.strokeStyle = paint;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo(c.x, c.y, e2.x, e2.y);
        for (const [wide, strong] of passes) {
          ctx.lineWidth = Math.max(0.75, wide * 5 * view.z);
          ctx.globalAlpha = Math.min(1, strength * strong * (dark ? 1 : BY_DAY));
          ctx.stroke();
        }
      }
    }
  }
  // Switched on from one place: all that is lit yet is within a round that grows from it, soft at its edge.
  if (spread < 1) {
    const far = Math.hypot(Math.max(cx, view.w - cx), Math.max(cy, view.h - cy)) + 260, r = spread * far;
    const mask = ctx.createRadialGradient(cx, cy, Math.max(0, r - 260), cx, cy, Math.max(1, r));
    mask.addColorStop(0, 'rgba(0, 0, 0, 1)');
    mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.globalAlpha = 1;
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, view.w, view.h);
  }
  ctx.globalAlpha = 1;
}

// How long after they are switched on the light sets out, and how long it takes to spread (ms).
const AFTER = 500;
const SPREAD = 2600;
// Frames slower than SLOW seconds, for PATIENCE seconds on end, and they are drawn lean from then on.
const SLOW = 0.03;
const PATIENCE = 1.5;

// The lights, running by themselves: given a canvas and a way to be called each frame, they keep their own
// time and draw themselves for as long as there is anything to see. Whoever owns them only says where the
// scene is and how strong they are (`set`), and when to switch them on (`switchOn`; `still`: all at once
// and without moving, for reduced motion).
export function lightsEngine(canvas: Canvas, eachFrame: (run: (now: number) => void) => number, cancelFrame: (id: number) => void) {
  const ctx = canvas.getContext('2d') as Ctx | null;
  const lines = strands();
  let state: LightState | null = null;
  let onAt = -1, still = false, lean = false, slow = 0, clock = 0, last = 0, frame = 0, drawn = false, warmed = false;
  const clear = () => {
    if (!ctx || !drawn) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawn = false;
  };
  const tick = (now: number) => {
    frame = 0;
    if (!ctx || !state) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    if (onAt < 0) {
      // (Before they are switched on they are drawn once, all but unseen: the first drawing is the costly one,
      // and it is done with before anything is moving.)
      if (!warmed && state.view.w > 0) { warmed = true; paint(canvas, ctx, lines, state, 0, 0.004, 1, false); drawn = true; }
      return;
    }
    if (onAt === 0) onAt = now;
    const on = Math.min(1, Math.max(0, (now - onAt - AFTER) / SPREAD));
    if (state.strength <= 0.004) { clear(); last = 0; return; }   // nothing to see: at rest until told otherwise
    if (!still) clock += dt;
    slow = dt > SLOW ? slow + dt : 0;
    if (slow > PATIENCE) lean = true;
    if (on > 0) { paint(canvas, ctx, lines, state, clock, state.strength, still ? 1 : on * on * (3 - 2 * on), lean); drawn = true; }
    // (Still, they need drawing again only when something about them changes.)
    if (!still || on < 1) frame = eachFrame(tick);
  };
  const wake = () => { if (!frame) frame = eachFrame(tick); };
  return {
    set(next: LightState) { state = next; wake(); },
    switchOn(asStill: boolean) { if (onAt < 0) { onAt = 0; still = asStill; clear(); } wake(); },
    stop() { if (frame) cancelFrame(frame); frame = 0; clear(); state = null; },
  };
}

// What the page sees of them.
export interface RoadLights { set(state: LightState): void; switchOn(still: boolean): void; dispose(): void }

const same = (a: LightState | null, b: LightState) => a !== null && a.strength === b.strength && a.dark === b.dark && a.cx === b.cx && a.cy === b.cy
  && a.view.tx === b.view.tx && a.view.ty === b.view.ty && a.view.z === b.view.z && a.view.w === b.view.w && a.view.h === b.view.h && a.view.dpr === b.view.dpr;

// The lights for a canvas on the page. Where the browser can, they run on a thread of their own, drawing
// straight to the screen: then nothing the page is busy with (laying itself out, changing its colours) can
// hold them up. Elsewhere they run on the page's own thread. A canvas can be handed over only once, so
// asking again for the same canvas (as React does in development) gives the same lights back.
const made = new WeakMap<HTMLCanvasElement, { lights: RoadLights; ending: number }>();
export function makeRoadLights(el: HTMLCanvasElement): RoadLights {
  const had = made.get(el);
  if (had) { window.clearTimeout(had.ending); return had.lights; }
  let sent: LightState | null = null;
  let post: (m: unknown) => void, end: () => void;
  if (typeof Worker !== 'undefined' && typeof el.transferControlToOffscreen === 'function') {
    const worker = new Worker(new URL('./roadLights.worker.ts', import.meta.url), { type: 'module' });
    const canvas = el.transferControlToOffscreen();
    worker.postMessage({ type: 'canvas', canvas }, [canvas]);
    post = (m) => worker.postMessage(m);
    end = () => worker.terminate();
  } else {
    const engine = lightsEngine(el, (run) => window.requestAnimationFrame(run), (id) => window.cancelAnimationFrame(id));
    post = (m) => { const msg = m as { type: string; state: LightState; still: boolean }; if (msg.type === 'set') engine.set(msg.state); else if (msg.type === 'on') engine.switchOn(msg.still); };
    end = () => engine.stop();
  }
  const lights: RoadLights = {
    set(state) { if (same(sent, state)) return; sent = { ...state, view: { ...state.view } }; post({ type: 'set', state: sent }); },
    switchOn(still) { post({ type: 'on', still }); },
    // (Let go a moment later, in case the same canvas is asked for again at once.)
    dispose() { const entry = made.get(el); if (entry) entry.ending = window.setTimeout(() => { made.delete(el); end(); }, 200); },
  };
  made.set(el, { lights, ending: 0 });
  return lights;
}
