// Light on the roads, behind the page's opening. The world lies dimmed behind the headline; over it, along
// every road, run trails of light the way a long exposure shows a road at night: a bundle of fine strands on
// each side of the road, in the brand's mint where it comes toward the viewer and the action coral where it
// goes away, each strand faintly lit all along and carrying brighter pulses that stream down it, a bright
// head with a long tail. At a junction the bundles run straight on or bend into the road that joins. Strands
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
  { off: 1.3, speed: 44, tail: 80, apart: 250, lit: 0.7 },
  { off: 2.0, speed: 66, tail: 130, apart: 330, lit: 1 },
  { off: 2.7, speed: 53, tail: 64, apart: 205, lit: 0.8 },
  { off: 3.4, speed: 80, tail: 150, apart: 410, lit: 1 },
  { off: 4.1, speed: 59, tail: 96, apart: 290, lit: 0.75 },
  { off: 4.8, speed: 72, tail: 116, apart: 365, lit: 0.6 },
];
// A strand's own faint light, all along it, as a share of a pulse's head.
const GLOW = 0.2;
// How a strand is stroked ([width in the world's units, strength]): the fine line itself with a little glow
// close round it; and, for two strands of each bundle only (the haze is too soft to tell six apart, and a
// third of the strokes), the bloom, wide and faint, then nearer.
const FINE: [number, number][] = [[1.1, 0.21], [0.36, 1]];
const BLOOM: [number, number][] = [[9, 0.082], [5, 0.15], [2.4, 0.28]];
// By day the lines are ink, not light: there is no adding up, so they are laid on a little stronger.
const BY_DAY = 1.25;
// The two colours, by night (light, added up) and by day (ink on the page's paper); and how far a pulse's
// head goes toward white by night.
const NIGHT: [number, number, number][] = [[128, 240, 200], [255, 122, 92]];
const DAY: [number, number, number][] = [[0, 98, 90], [228, 80, 46]];
const HOT = 0.75;
// A road's corners are rounded for the light, this far back from each (the world's units): it bends, as a
// stream does, where the road turns square.
const BEND = 6;
// Where along a pulse its light turns: just ahead of its head (negative: ahead, in units), and down its tail
// (fractions of the tail).
const TURNS = [-4, -0.01, 0, 0.06, 0.14, 0.3, 0.55, 1];
// A road that ends: its light fades over this far (the world's units).
const FADE = 18;

interface Strand { pts: Pt[]; at: number[]; hues: (0 | 1)[]; loop: boolean; passes: [number, number][]; lean: boolean; speed: number; tail: number; apart: number; lit: number; phase: number }

// — where the light runs —
//
// The roads are a network: they meet at corners, at T-junctions and at crossings. Light keeps to the right of
// its road, as traffic does, and at a junction it does what a driver hugging the kerb does: turns right if
// there is a road to the right, else goes straight on, else turns left. Followed that way, every side of
// every road belongs to one line of light that never crosses another: at a junction a bundle either runs
// straight through or bends round the corner into the road that joins. (A bundle drawn along each road by
// itself, as these once were, crosses the bundles of the road it meets.) Where a road ends, the light does
// what that driver would: it turns round and comes back down the other side. So no line of light ever ends:
// each goes round and round, and there is nowhere along a road that it stops short or fades to nothing.
//
// Headings: 0 east (+x), 1 south (+y), 2 west, 3 north. A right turn is the next heading on.
const STEP: Pt[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
export interface Kerb { points: Pt[]; headings: number[]; loop: boolean }

export function kerbs(roads: { points: Pt[]; loop: boolean }[]): Kerb[] {
  // Every straight stretch of road, cut wherever another road meets or crosses it.
  const stretches: [Pt, Pt][] = roads.flatMap((r) => { const all = r.loop ? [...r.points, r.points[0]] : r.points; return all.slice(1).map((b, i): [Pt, Pt] => [all[i], b]); });
  const on = (p: Pt, [a, b]: [Pt, Pt]) => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
  const key = (p: Pt) => `${p.x},${p.y}`;
  const nodes = new Map<string, { at: Pt; out: (string | undefined)[] }>();
  const node = (p: Pt) => { let n = nodes.get(key(p)); if (!n) { n = { at: p, out: [undefined, undefined, undefined, undefined] }; nodes.set(key(p), n); } return n; };
  stretches.forEach((st, i) => {
    const [a, b] = st, flat = a.y === b.y;
    const cuts: Pt[] = [a, b];
    stretches.forEach((other, j) => {
      if (j === i) return;
      const [c, d] = other;
      // (Its ends, where they lie on this one; and where it crosses this one at right angles.)
      for (const end of [c, d]) if (on(end, st)) cuts.push(end);
      if ((c.y === d.y) !== flat) { const x = flat ? { x: c.x, y: a.y } : { x: a.x, y: c.y }; if (on(x, st) && on(x, other)) cuts.push(x); }
    });
    cuts.sort((p, q) => (flat ? p.x - q.x : p.y - q.y));
    for (let k = 1; k < cuts.length; k++) {
      const p = cuts[k - 1], q = cuts[k];
      if (p.x === q.x && p.y === q.y) continue;
      node(p).out[flat ? 0 : 1] = key(q);
      node(q).out[flat ? 2 : 3] = key(p);
    }
  });
  // Each stretch, each way, is one step of a kerb; the step after it is the turn a driver hugging the kerb makes.
  const next = new Map<string, string>(), fed = new Set<string>();
  const step = (from: string, h: number) => `${from}|${h}`;
  nodes.forEach((n, from) => n.out.forEach((to, h) => {
    if (!to) return;
    const there = nodes.get(to)!;
    // (Right, else straight on, else left, else back the way it came: the road's end.)
    const turn = [(h + 1) % 4, h, (h + 3) % 4, (h + 2) % 4].find((t) => there.out[t]);
    if (turn === undefined) return;
    next.set(step(from, h), step(to, turn));
    fed.add(step(to, turn));
  }));
  const done = new Set<string>(), out: Kerb[] = [];
  const follow = (first: string) => {
    const points: Pt[] = [], headings: number[] = [];
    let at: string | undefined = first, loop = false;
    while (at && !done.has(at)) {
      done.add(at);
      const [from, h] = at.split('|');
      // (Stretches on the same heading run on as one. Turning back at a road's end is two left turns with
      // nothing between them: across the road's end, then back down it.)
      const before = headings[headings.length - 1];
      if (before === (Number(h) + 2) % 4) { points.push(nodes.get(from)!.at); headings.push((Number(h) + 1) % 4); }
      if (before !== Number(h)) { points.push(nodes.get(from)!.at); headings.push(Number(h)); }
      const to = nodes.get(from)!.out[Number(h)]!;
      at = next.get(at);
      if (!at) points.push(nodes.get(to)!.at);
      else if (at === first) loop = true;
    }
    if (loop) {
      // (Round a loop, a first stretch that carries on from the last is part of it.)
      if (headings.length > 1 && headings[0] === headings[headings.length - 1]) { points.shift(); headings.shift(); }
      // (And one that began at a road's end turns back there to close.)
      if (headings[headings.length - 1] === (headings[0] + 2) % 4) { points.push(points[0]); headings.push((headings[0] + 1) % 4); }
      points.push(points[0]);
    }
    out.push({ points, headings, loop });
  };
  // Those that begin at a road's end first, then what is left, which goes round.
  nodes.forEach((n, from) => n.out.forEach((to, h) => { if (to && !fed.has(step(from, h))) follow(step(from, h)); }));
  nodes.forEach((n, from) => n.out.forEach((to, h) => { if (to && !done.has(step(from, h))) follow(step(from, h)); }));
  return out;
}

// A kerb's line moved `d` to the right of the way it runs (a corner moves both ways). Where it turns back at a
// road's end, the turn is made TURN_BACK short of the end: within the road, not out over what lies past it.
const TURN_BACK = 5.4;
export function beside(kerb: Kerb, d: number): Pt[] {
  const right = (h: number) => STEP[(h + 1) % 4];
  const n = kerb.headings.length;
  const nothing = (i: number) => { const a = kerb.points[i], b = kerb.points[i + 1]; return !!a && !!b && a.x === b.x && a.y === b.y; };
  return kerb.points.map((p, i) => {
    const hb = i > 0 ? i - 1 : kerb.loop ? n - 1 : 0, ha = i < n ? i : kerb.loop ? 0 : n - 1;
    const before = right(kerb.headings[hb]), after = right(kerb.headings[ha]);
    const same = before.x === after.x && before.y === after.y;
    // (The two corners of a turn back: the stretch across the road's end, of no length, after or before.)
    const on = nothing(ha) && !same ? STEP[kerb.headings[hb]] : nothing(hb) && !same ? STEP[(kerb.headings[ha] + 2) % 4] : null;
    const back = on ? TURN_BACK : 0;
    return { x: p.x + d * (same ? before.x : before.x + after.x) - (on ? on.x * back : 0), y: p.y + d * (same ? before.y : before.y + after.y) - (on ? on.y * back : 0) };
  });
}

function strands(): Strand[] {
  const out: Strand[] = [];
  kerbs(ROADS).forEach((kerb, r) => {
    // Light coming toward the viewer (east or south, down the screen) is mint; going away, coral: as a road
    // at night shows headlamps one way and tail lamps the other.
    const hues = kerb.headings.map((h): 0 | 1 => (h < 2 ? 0 : 1));
    STRANDS.forEach((s, k) => {
      const pts = beside(kerb, s.off);
      const at = [0];
      for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
      const length = at[at.length - 1];
      // (Round a loop a whole number of pulses fit, so none appears from nowhere where it closes.)
      const apart = kerb.loop ? length / Math.max(1, Math.round(length / s.apart)) : s.apart;
      out.push({ pts, at, hues, loop: kerb.loop, passes: k === 1 || k === 4 ? [...BLOOM, ...FINE] : FINE, lean: k === 1 || k === 3 || k === 4, speed: s.speed, tail: s.tail, apart, lit: s.lit, phase: ((r * 97 + k * 61) % 360) / 360 * apart });
    });
  });
  return out;
}

// Nothing hides the light: it is laid over the whole scene, buildings, posts and trees too, the way a long
// exposure's trails are the brightest thing in the picture. (For a while what stood between a road and the
// viewer cut the light where it stood: every post and roof left a gap in a trail.)

// Where the scene is on screen: the board's place (px), its scale, the stage's size, the drawing's origin, and
// how many of the screen's pixels there are to one of the page's (two at most).
export interface LightView { tx: number; ty: number; z: number; w: number; h: number; ox: number; oy: number; dpr: number }
// What the lights are given to go by: where the scene is, how strong they are (0 to 1, all of them), the
// theme, and the place they are switched on from.
export interface LightState { view: LightView; strength: number; dark: boolean; cx: number; cy: number }

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// One frame of them. `seconds`: the time the pulses run by. `spread`: 0 to 1, how far the light has spread
// from where it is switched on (1: everywhere). `lean`: 0 to 1, how far toward the drawing for a device that
// is struggling, half the strands and no bloom (the other half and the bloom fade out on the way to it).
function paint(canvas: Canvas, ctx: Ctx, lines: Strand[], state: LightState, seconds: number, strength: number, spread: number, lean: number) {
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
  const thin = lean * lean * (3 - 2 * lean);
  const onScreen = (p: Pt) => { const s = iso(p.x, p.y, 0.2); return { x: (s.x + view.ox) * view.z + view.tx, y: (s.y + view.oy) * view.z + view.ty }; };
  for (const line of lines) {
    if (thin >= 1 && !line.lean) continue;
    const fade = line.lean ? 1 : 1 - thin;
    const stroke = () => {
      for (const pass of line.passes) {
        const bloom = BLOOM.includes(pass);
        if (bloom && thin >= 1) continue;
        ctx.lineWidth = Math.max(0.75, pass[0] * 5 * view.z);
        ctx.globalAlpha = Math.min(1, strength * pass[1] * (dark ? 1 : BY_DAY)) * fade * (bloom ? 1 - thin : 1);
        ctx.stroke();
      }
    };
    // Where, along the strand, a pulse's head is (the others are whole gaps from it), and how lit a place
    // along it is: full at a head, falling away down its tail behind, and coming up softly just ahead.
    const head = (((line.phase + line.speed * seconds) % line.apart) + line.apart) % line.apart;
    const whole = line.at[line.at.length - 1];
    // (`blend`: how far the colour is toward the next stretch's, round a bend between two that differ.)
    const inkAt = (d: number, stretch: number, blend = 0) => {
      const ahead = (((head - d) % line.apart) + line.apart) % line.apart;   // how far on the next head is
      const pulse = ahead < line.tail ? (1 - ahead / line.tail) ** 2 : line.apart - ahead < 4 ? 1 - (line.apart - ahead) / 4 : 0;
      const hot = dark ? HOT * pulse ** 4 : 0;
      const a = hues[line.hues[stretch]], b = hues[line.hues[(stretch + 1) % line.hues.length]];
      const cr = a[0] + (b[0] - a[0]) * blend, cg = a[1] + (b[1] - a[1]) * blend, cb = a[2] + (b[2] - a[2]) * blend;
      // (A road's end, where the light comes from nowhere or goes nowhere: it fades in, and out.)
      const ends = line.loop ? 1 : Math.min(1, Math.max(0, Math.min(d, whole - d) / FADE));
      return `rgba(${Math.round(cr + (255 - cr) * hot)}, ${Math.round(cg + (255 - cg) * hot)}, ${Math.round(cb + (255 - cb) * hot)}, ${((GLOW + (1 - GLOW) * pulse) * line.lit * ends).toFixed(3)})`;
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
          for (const back of TURNS) {
            const d = back < 0 ? h - back : h - back * line.tail;
            if (d > s0 && d < s1) turns.push(d);
          }
        }
        if (!line.loop) for (const d of [FADE, whole - FADE]) if (d > s0 && d < s1) turns.push(d);
        turns.sort((x, y) => x - y);
        const shade = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        for (const d of turns) shade.addColorStop(Math.min(1, Math.max(0, (d - s0) / (s1 - s0))), inkAt(d, i - 1));
        ctx.strokeStyle = shade;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        stroke();
      }
      // The bend into the next stretch.
      if (cornerAfter) {
        const q = line.pts[i === last ? 1 : i + 1];
        const next = Math.abs(q.x - p1.x) + Math.abs(q.y - p1.y);
        if (next <= 0) continue;
        const r2 = Math.min(BEND, next / 2);
        const c = onScreen(p1), e = onScreen({ x: p1.x + ((q.x - p1.x) / next) * r2, y: p1.y + ((q.y - p1.y) / next) * r2 });
        if (Math.max(b.x, e.x) < -pad || Math.min(b.x, e.x) > view.w + pad || Math.max(b.y, e.y) < -pad || Math.min(b.y, e.y) > view.h + pad) continue;
        // (Its light turns where a straight's would, at each head and down its tail, so a pulse keeps its
        // brightness through the bend. A place along the bend is its point on the curve, `u` 0 to 1, the
        // corner at a half; the gradient runs straight from end to end, so each goes where that point falls.)
        const turns = [d1 - r, d1, d1 + r2];
        const first = Math.floor((d1 - r - head) / line.apart) - 1, end = Math.ceil((d1 + r2 - head) / line.apart) + 1;
        for (let k = first; k <= end; k++) {
          const h = head + k * line.apart;
          for (const back of TURNS) {
            const d = back < 0 ? h - back : h - back * line.tail;
            if (d > d1 - r && d < d1 + r2) turns.push(d);
          }
        }
        turns.sort((x, y) => x - y);
        const ex = e.x - b.x, ey = e.y - b.y, ee = ex * ex + ey * ey || 1;
        const shade = ctx.createLinearGradient(b.x, b.y, e.x, e.y);
        for (const d of turns) {
          const u = d < d1 ? 0.5 * (d - (d1 - r)) / r : 0.5 + 0.5 * (d - d1) / r2;
          const px = 2 * u * (1 - u) * (c.x - b.x) + u * u * ex, py = 2 * u * (1 - u) * (c.y - b.y) + u * u * ey;
          shade.addColorStop(Math.min(1, Math.max(0, (px * ex + py * ey) / ee)), inkAt(d, i - 1, u));
        }
        ctx.strokeStyle = shade;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo(c.x, c.y, e.x, e.y);
        stroke();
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
// Frames slower than SLOW seconds (under about 22 a second: a screen held to 30 is not struggling), for
// PATIENCE seconds on end, and they are drawn lean: half the strands, no bloom. That can be a moment's trouble
// (the page still loading), so after RELIEF seconds of quick frames they are drawn in full again, a wait that
// doubles with every slow spell. Either way they ease there over EASE seconds, never all at once.
const SLOW = 0.045;
// At most 60 drawings a second, whatever the screen's own refresh (ms between two, less a little for a frame that
// comes early): on a quicker screen, a laptop's at 120, the pulses look the same and cost half as much.
const GAP = 1000 / 60 - 2.5;
const PATIENCE = 1.5;
const RELIEF = 4;
const EASE = 0.8;

// The lights, running by themselves: given a canvas and a way to be called each frame, they keep their own
// time and draw themselves for as long as there is anything to see. Whoever owns them only says where the
// scene is and how strong they are (`set`), and when to switch them on (`switchOn`; `still`: all at once
// and without moving, for reduced motion).
export function lightsEngine(canvas: Canvas, eachFrame: (run: (now: number) => void) => number, cancelFrame: (id: number) => void) {
  const ctx = canvas.getContext('2d') as Ctx | null;
  const lines = strands();
  let state: LightState | null = null;
  let onAt = -1, still = false, lean = false, thin = 0, slow = 0, quick = 0, leaned = 0, clock = 0, last = 0, frame = 0, drawn = false, warmed = false;
  // How fast their time runs (1: as usual; 0: at rest), eased from one pace to another; and whether anything
  // has changed since they were last drawn (at rest and unchanged, they need no drawing).
  let rate = 1, rateFrom = 1, rateTo = 1, rateAt = 0, rateOver = 0, fresh = true;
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
    // (Too soon after the last drawing: this refresh is let go by. Not when the view has moved: then they are drawn
    // at once, with the world under them.)
    if (onAt > 0 && last && now - last < GAP && state.strength > 0.004 && !fresh) { frame = eachFrame(tick); return; }
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    if (onAt < 0) {
      // (Before they are switched on they are drawn once, all but unseen: the first drawing is the costly one,
      // and it is done with before anything is moving.)
      if (!warmed && state.view.w > 0) { warmed = true; paint(canvas, ctx, lines, state, 0, 0.004, 1, 0); drawn = true; }
      return;
    }
    if (onAt === 0) onAt = now;
    const on = Math.min(1, Math.max(0, (now - onAt - AFTER) / SPREAD));
    if (state.strength <= 0.004) {
      // Nothing to see: at rest until told otherwise, and the canvas's pixels let go (a whole screen's worth at the
      // screen's own density, kept twice over), drawn at full size again when the lights come back.
      clear(); last = 0;
      if (canvas.width > 1) { canvas.width = 1; canvas.height = 1; }
      return;
    }
    if (rateOver > 0) {
      // (Eased between the two paces: slowing to rest, and picking up again.)
      const u = Math.min(1, (now - rateAt) / rateOver);
      rate = rateFrom + (rateTo - rateFrom) * u * u * (3 - 2 * u);
      if (u >= 1) rateOver = 0;
    }
    if (!still) clock += dt * rate;
    slow = dt > SLOW ? slow + dt : 0;
    quick = dt > SLOW ? 0 : quick + dt;
    if (slow > PATIENCE && !lean) { lean = true; leaned++; }
    else if (lean && quick > RELIEF * 2 ** (leaned - 1)) lean = false;
    const easing = thin !== (lean ? 1 : 0);
    if (easing) thin = Math.min(1, Math.max(0, thin + (lean ? dt : -dt) / EASE));
    if (on > 0 && (fresh || rate > 0 || on < 1 || easing)) { paint(canvas, ctx, lines, state, clock, state.strength, still ? 1 : on * on * (3 - 2 * on), thin); drawn = true; fresh = false; }
    // (Still, they need drawing again only when something about them changes.)
    if (!still || on < 1 || easing) frame = eachFrame(tick);
  };
  const wake = () => { if (!frame) frame = eachFrame(tick); };
  return {
    set(next: LightState) { state = next; fresh = true; wake(); },
    // Bring their motion to another pace (0: rest; 1: as usual) over `over` ms.
    pace(to: number, over: number) { rateFrom = rate; rateTo = to; rateAt = last || 0; rateOver = Math.max(1, over); wake(); },
    switchOn(asStill: boolean) { if (onAt < 0) { onAt = 0; still = asStill; clear(); } wake(); },
    stop() { if (frame) cancelFrame(frame); frame = 0; clear(); state = null; },
  };
}

// What the page sees of them.
export interface RoadLights { set(state: LightState): void; switchOn(still: boolean): void; pace(to: number, over: number): void; dispose(): void }

const dim = (s: LightState) => s.strength <= 0.004;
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
    post = (m) => { const msg = m as { type: string; state: LightState; still: boolean; to: number; over: number }; if (msg.type === 'set') engine.set(msg.state); else if (msg.type === 'on') engine.switchOn(msg.still); else if (msg.type === 'pace') engine.pace(msg.to, msg.over); };
    end = () => engine.stop();
  }
  const lights: RoadLights = {
    // (Nothing is drawn while the lights are out (strength 0): the camera's moves are not sent then, only the
    // first view (its warm-up drawing) and the next state once they are lit.)
    set(state) { if (same(sent, state) || (sent !== null && sent.view.w > 0 && dim(sent) && dim(state) && sent.dark === state.dark)) return; sent = { ...state, view: { ...state.view } }; post({ type: 'set', state: sent }); },
    switchOn(still) { post({ type: 'on', still }); },
    pace(to, over) { post({ type: 'pace', to, over }); },
    // (Let go a moment later, in case the same canvas is asked for again at once.)
    dispose() { const entry = made.get(el); if (entry) entry.ending = window.setTimeout(() => { made.delete(el); end(); }, 200); },
  };
  made.set(el, { lights, ending: 0 });
  return lights;
}
