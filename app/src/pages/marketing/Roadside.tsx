import { type CSSProperties, type ReactNode } from 'react';

// What fills the ground either side of the flythrough's strip (Flythrough.tsx),
// so the page is never flanked by empty space: wireframe trucks, trailers and
// warehouses standing by the road, line drawings of depots, container yards,
// tank farms, cranes and skylines further out, and, flat on the ground,
// compass rings, route networks and measured labels like a drawing's notes.
//
// Every row of the page gets its own arrangement on each side, worked out
// from the row's number, so it is the same on every visit. Things are placed
// by their distance from the strip's edge (`--d`) and how far down the row
// they sit; styles/flythrough.css stands them up or lays them flat.

// A small pseudo-random sequence from a seed.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(rnd: () => number, from: readonly T[]): T => from[Math.floor(rnd() * from.length)];

// — things standing right beside the road: true 3D wireframe boxes —

// A wireframe box standing on the ground: w across, d along the road, h tall.
function Box({ x, y, w, d, h }: { x: number; y: number; w: number; d: number; h: number }) {
  return (
    <div className="ft-box" style={{ left: x, top: y, width: w, height: d, '--h': `${h}px` } as CSSProperties}>
      <i className="is-floor" />
      <i className="is-roof" />
      <i className="is-back" />
      <i className="is-front" />
      <i className="is-left" />
      <i className="is-right" />
    </div>
  );
}

const SOLIDS = ['truck', 'trailer', 'warehouse', 'stack', 'tower'] as const;
const SOLID: Record<(typeof SOLIDS)[number], ReactNode> = {
  // A tractor and its trailer, nose towards the camera.
  truck: (
    <>
      <Box x={0} y={0} w={64} d={250} h={96} />
      <Box x={4} y={262} w={56} d={64} h={78} />
    </>
  ),
  trailer: <Box x={0} y={0} w={64} d={260} h={96} />,
  warehouse: (
    <>
      <Box x={0} y={0} w={190} d={220} h={100} />
      <Box x={30} y={230} w={130} d={36} h={8} />
    </>
  ),
  stack: (
    <>
      <Box x={0} y={0} w={70} d={150} h={70} />
      <Box x={0} y={0} w={70} d={150} h={140} />
      <Box x={80} y={10} w={70} d={150} h={70} />
    </>
  ),
  tower: (
    <>
      <Box x={0} y={0} w={90} d={90} h={230} />
      <Box x={18} y={18} w={54} d={54} h={300} />
    </>
  ),
};

// — line drawings standing further out: boxes and cylinders in isometric view —

const COS = Math.cos(Math.PI / 6);
type Solid = { box: [number, number, number, number, number, number] } | { drum: [number, number, number, number] };

// Draws solids (x, y on the ground, z up) as one path, and says how big it is.
function drawing(solids: Solid[]): { d: string; w: number; h: number } {
  const pts: [number, number][] = [];
  const cmds: string[] = [];
  const P = (x: number, y: number, z: number): [number, number] => [(x - y) * COS, (x + y) * 0.5 - z];
  const line = (a: [number, number], b: [number, number]) => {
    pts.push(a, b);
    cmds.push(`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
  };
  for (const s of solids) {
    if ('box' in s) {
      const [x, y, z, w, dp, h] = s.box;
      const foot = [P(x, y, z), P(x + w, y, z), P(x + w, y + dp, z), P(x, y + dp, z)];
      const top = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + dp, z + h), P(x, y + dp, z + h)];
      for (let i = 0; i < 4; i++) {
        line(foot[i], foot[(i + 1) % 4]);
        line(top[i], top[(i + 1) % 4]);
        line(foot[i], top[i]);
      }
    } else {
      // A drum: an ellipse top and bottom, joined at the sides.
      const [x, y, r, h] = s.drum;
      const rx = r * 1.2247;
      const ry = r * 0.7071;
      const [cx, cy] = P(x, y, 0);
      for (const zz of [0, h]) {
        cmds.push(`M${(cx - rx).toFixed(1)} ${(cy - zz).toFixed(1)}a${rx.toFixed(1)} ${ry.toFixed(1)} 0 1 0 ${(rx * 2).toFixed(1)} 0a${rx.toFixed(1)} ${ry.toFixed(1)} 0 1 0 ${(-rx * 2).toFixed(1)} 0`);
        pts.push([cx - rx, cy - zz - ry], [cx + rx, cy - zz + ry]);
      }
      line([cx - rx, cy], [cx - rx, cy - h]);
      line([cx + rx, cy], [cx + rx, cy - h]);
    }
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs) - 2;
  const minY = Math.min(...ys) - 2;
  // Moved so the drawing starts at 0, 0.
  const d = cmds.join('').replace(/([ML])(-?[\d.]+) (-?[\d.]+)/g, (_, c: string, x: string, y: string) => `${c}${(Number(x) - minX).toFixed(1)} ${(Number(y) - minY).toFixed(1)}`);
  return { d, w: Math.max(...xs) - minX + 2, h: Math.max(...ys) - minY + 2 };
}

const box = (x: number, y: number, z: number, w: number, d: number, h: number): Solid => ({ box: [x, y, z, w, d, h] });
const drum = (x: number, y: number, r: number, h: number): Solid => ({ drum: [x, y, r, h] });

const DRAWINGS = {
  // A skyline of offices.
  city: drawing([box(0, 0, 0, 44, 44, 170), box(54, 0, 0, 38, 38, 116), box(0, 54, 0, 46, 42, 84), box(58, 50, 0, 32, 32, 214), box(104, 8, 0, 42, 64, 62), box(100, 82, 0, 50, 36, 130)]),
  // A container yard: stacks of boxes in rows.
  yard: drawing([0, 1, 2].flatMap((r) => [0, 1, 2, 3].flatMap((c) => Array.from({ length: 1 + ((r * 2 + c * 3) % 3) }, (_, k) => box(c * 70, r * 34, k * 26, 62, 26, 26))))),
  // A cross-dock: a long shed, dock doors, an office block.
  depot: drawing([box(0, 0, 0, 220, 120, 54), ...Array.from({ length: 7 }, (_, i) => box(10 + i * 30, 120, 0, 20, 6, 30)), box(232, 16, 0, 46, 46, 96), box(-70, 150, 6, 110, 26, 30), box(60, 150, 6, 110, 26, 30)]),
  // A tank farm.
  tanks: drawing([drum(0, 0, 34, 70), drum(86, 0, 34, 96), drum(0, 86, 34, 54), drum(86, 86, 26, 120), box(150, 20, 0, 60, 90, 30)]),
  // A gantry crane over a stack.
  gantry: drawing([box(0, 0, 0, 10, 10, 150), box(170, 0, 0, 10, 10, 150), box(0, 70, 0, 10, 10, 150), box(170, 70, 0, 10, 10, 150), box(-20, 0, 150, 220, 80, 12), box(70, 24, 120, 34, 30, 30), box(40, 26, 0, 62, 26, 26), box(40, 26, 26, 62, 26, 26), box(108, 26, 0, 62, 26, 26)]),
  // A rig parked up: trailer, cab, a second trailer beside it.
  rig: drawing([box(0, 0, 14, 160, 34, 46), box(166, 2, 8, 36, 30, 44), box(0, 60, 14, 160, 34, 46), box(-6, -44, 0, 220, 4, 4)]),
} as const;
const DRAWN = Object.keys(DRAWINGS) as (keyof typeof DRAWINGS)[];

// — notes flat on the ground —

const NOTES = [
  'Mile 128', 'I-80 West', '53 ft', '80,000 lb', 'Dock 14', 'Rate con', 'Bill of lading', 'Proof of delivery',
  'ETA 14:20', 'Fresno, CA', 'Reno, NV', 'L-40218', '$2.61 / mi', 'Line haul', 'Fuel surcharge', 'Detention', 'Settlement', 'Net 30',
] as const;

function Rings() {
  return (
    <svg className="ft-rings" viewBox="-100 -100 200 200" width="260" height="260">
      <circle r="96" /><circle r="70" /><circle r="40" strokeDasharray="2 5" /><circle r="4" />
      {Array.from({ length: 36 }, (_, i) => (
        <line key={i} x1="0" y1={i % 3 === 0 ? -96 : -90} x2="0" y2="-84" transform={`rotate(${i * 10})`} />
      ))}
      <path d="M-100 0H100M0 -100V100" strokeDasharray="1 6" />
    </svg>
  );
}

// Stops joined by routes, like a network on a planner's map.
function Network({ rnd }: { rnd: () => number }) {
  const nodes = Array.from({ length: 8 }, () => [20 + rnd() * 300, 20 + rnd() * 220] as const);
  const links = nodes.slice(1).map((n, i) => [nodes[Math.floor(rnd() * (i + 1))], n] as const);
  return (
    <svg className="ft-net" viewBox="0 0 340 260" width="340" height="260">
      {links.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)}
      {nodes.map(([x, y], i) => <rect key={i} x={x - 4} y={y - 4} width="8" height="8" />)}
    </svg>
  );
}

function Side({ side, row, dense }: { side: 'left' | 'right'; row: number; dense: boolean }) {
  const rnd = seeded(row * 7919 + (side === 'left' ? 1 : 2) * 104729);
  const at = (d: number, top: number) => ({ '--d': `${Math.round(d)}px`, top: `${Math.round(top)}%` }) as CSSProperties;
  const stand = (band: [number, number], scale: number, key: string) => {
    const g = DRAWINGS[pick(rnd, DRAWN)];
    return (
      <svg key={key} className="ft-iso" style={at(band[0] + rnd() * (band[1] - band[0]), 15 + rnd() * 75)} viewBox={`0 0 ${g.w.toFixed(0)} ${g.h.toFixed(0)}`} width={g.w * scale} height={g.h * scale}>
        <path d={g.d} />
      </svg>
    );
  };
  return (
    <div className={`ft-side is-${side}`} aria-hidden="true">
      {dense && <div className="ft-solid" style={at(330 + rnd() * 150, rnd() * 30)}>{SOLID[pick(rnd, SOLIDS)]}</div>}
      {stand([620, 860], 1.25, 'b')}
      {stand([1000, 1300], 1.8, 'c')}
      {dense && stand([760, 1150], 1.4, 'd')}
      <div className="ft-flat" style={at(60 + rnd() * 120, 86 + rnd() * 8)}><span className="ft-note">{pick(rnd, NOTES)}</span></div>
      <div className="ft-flat" style={at(520 + rnd() * 500, 40 + rnd() * 50)}><span className="ft-note">{pick(rnd, NOTES)}</span></div>
      {dense && <div className="ft-flat" style={at(540 + rnd() * 420, 30 + rnd() * 40)}>{rnd() < 0.5 ? <Rings /> : <Network rnd={rnd} />}</div>}
    </div>
  );
}

export function Roadside({ row, dense }: { row: number; dense: boolean }) {
  return (
    <>
      <Side side="left" row={row} dense={dense} />
      <Side side="right" row={row} dense={dense} />
    </>
  );
}
