import { type CSSProperties } from 'react';

// What fills the ground either side of the flythrough's strip (Flythrough.tsx):
// a city. Right beside the road stand true 3D towers; behind them, blocks of
// buildings drawn as line art that stands up to face the camera, larger the
// further out they are, so the sides read as a skyline. A few measured notes
// lie on the ground by the road, like a drawing's annotations.
//
// Buildings are drawn solid (their faces take the page's colour), so nearer
// ones hide what is behind them instead of everything showing through.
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

// — towers right beside the road: true 3D boxes —

// A box standing on the ground: w across, d along the road, h tall.
function Box({ x, y, w, d, h }: { x: number; y: number; w: number; d: number; h: number }) {
  return (
    <div className="ft-box" style={{ left: x, top: y, width: w, height: d, '--h': `${h}px` } as CSSProperties}>
      <i className="is-floor" />
      <i className="is-back" />
      <i className="is-left" />
      <i className="is-right" />
      <i className="is-front" />
      <i className="is-roof" />
    </div>
  );
}

// One or two towers, some with a narrower upper part.
interface Tower { x: number; y: number; w: number; d: number; h: number; cap: number }
function towers(rnd: () => number): Tower[] {
  const list: Tower[] = [];
  const count = rnd() < 0.55 ? 2 : 1;
  for (let i = 0, x = 0; i < count; i++) {
    const w = 70 + Math.round(rnd() * 60);
    const d = 70 + Math.round(rnd() * 60);
    const h = 150 + Math.round(rnd() * 260);
    list.push({ x, y: Math.round(rnd() * 40), w, d, h, cap: rnd() < 0.45 ? 60 + Math.round(rnd() * 90) : 0 });
    x += w + 26;
  }
  return list;
}

function Towers({ of }: { of: Tower[] }) {
  return (
    <>
      {of.map((t) => (
        <div key={t.x}>
          <Box x={t.x} y={t.y} w={t.w} d={t.d} h={t.h} />
          {t.cap > 0 && <Box x={t.x + t.w * 0.2} y={t.y + t.d * 0.2} w={t.w * 0.6} d={t.d * 0.6} h={t.h + t.cap} />}
        </div>
      ))}
    </>
  );
}

// — city blocks further out: line art in isometric view —

const COS = Math.cos(Math.PI / 6);
const P = (x: number, y: number, z: number): [number, number] => [(x - y) * COS, (x + y) * 0.5 - z];
const pts = (...p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

interface Building {
  // Its three faces that can be seen (roof and the two nearer walls), and
  // the floor lines across those walls.
  faces: string[];
  floors: string;
  // How near it is: nearer ones are drawn later, over the ones behind.
  near: number;
}

function building(x: number, y: number, z: number, w: number, d: number, h: number, spire: number): Building {
  const top = z + h;
  const faces = [
    pts(P(x, y, top), P(x + w, y, top), P(x + w, y + d, top), P(x, y + d, top)),
    pts(P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, top), P(x + w, y, top)),
    pts(P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, top), P(x, y + d, top)),
  ];
  let floors = '';
  for (let f = z + 22; f < top - 6; f += 22) {
    const [a, b, c] = [P(x + w, y, f), P(x + w, y + d, f), P(x, y + d, f)];
    floors += `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  if (spire > 0) {
    const [a, b] = [P(x + w / 2, y + d / 2, top), P(x + w / 2, y + d / 2, top + spire)];
    floors += `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
  }
  return { faces, floors, near: x + y + z * 0.001 };
}

interface Block {
  buildings: Building[];
  // The picture's frame: where it starts and how big it is.
  box: string;
  w: number;
  h: number;
}

// A city block: lots on a grid, most with a building, some stepped, some with a spire.
function block(seed: number, lots: number, tall: number): Block {
  const rnd = seeded(seed);
  const all: Building[] = [];
  for (let r = 0; r < lots; r++) {
    for (let c = 0; c < lots; c++) {
      if (rnd() < 0.2) continue;
      const w = 40 + rnd() * 26;
      const d = 40 + rnd() * 26;
      const x = c * 84 + rnd() * 10;
      const y = r * 84 + rnd() * 10;
      // A few towers, more mid-rises.
      const h = rnd() < 0.3 ? tall * (0.6 + rnd() * 0.4) : tall * (0.15 + rnd() * 0.3);
      const stepped = h > tall * 0.5 && rnd() < 0.5;
      all.push(building(x, y, 0, w, d, stepped ? h * 0.7 : h, 0));
      if (stepped) all.push(building(x + w * 0.2, y + d * 0.2, h * 0.7, w * 0.6, d * 0.6, h * 0.3, rnd() < 0.6 ? 30 + rnd() * 40 : 0));
    }
  }
  all.sort((a, b) => a.near - b.near);
  const size = lots * 84;
  const [left, right] = [P(0, size, 0)[0] - 4, P(size, 0, 0)[0] + 4];
  const [up, down] = [-tall - 80, size + 4];
  return { buildings: all, box: `${left.toFixed(0)} ${up.toFixed(0)} ${(right - left).toFixed(0)} ${(down - up).toFixed(0)}`, w: right - left, h: down - up };
}

const BLOCKS: Block[] = [block(11, 3, 300), block(23, 3, 420), block(37, 4, 360), block(41, 3, 520), block(59, 4, 460), block(71, 2, 380)];

function Skyline({ of, scale, style }: { of: Block; scale: number; style: CSSProperties }) {
  return (
    <svg className="ft-iso" style={style} viewBox={of.box} width={of.w * scale} height={of.h * scale}>
      {of.buildings.map((b, i) => (
        <g key={i}>
          {b.faces.map((f) => <polygon key={f} points={f} />)}
          <path d={b.floors} />
        </g>
      ))}
    </svg>
  );
}

// — notes flat on the ground —

const NOTES = [
  'Mile 128', 'I-80 West', '53 ft', '80,000 lb', 'Dock 14', 'Rate con', 'Bill of lading', 'Proof of delivery',
  'ETA 14:20', 'Fresno, CA', 'Reno, NV', 'L-40218', '$2.61 / mi', 'Line haul', 'Fuel surcharge', 'Detention', 'Settlement', 'Net 30',
] as const;

function Side({ side, row, dense }: { side: 'left' | 'right'; row: number; dense: boolean }) {
  const rnd = seeded(row * 7919 + (side === 'left' ? 1 : 2) * 104729);
  const at = (d: number, top: number) => ({ '--d': `${Math.round(d)}px`, top: `${Math.round(top)}%` }) as CSSProperties;
  // Further out, the blocks are drawn bigger, so the skyline rises away from the road.
  const skyline = (from: number, to: number, scale: number) => <Skyline of={pick(rnd, BLOCKS)} scale={scale} style={at(from + rnd() * (to - from), 20 + rnd() * 70)} />;
  return (
    <div className={`ft-side is-${side}`} aria-hidden="true">
      <div className="ft-flat" style={at(60 + rnd() * 100, 88 + rnd() * 8)}><span className="ft-note">{pick(rnd, NOTES)}</span></div>
      {skyline(1050, 1300, 2.1)}
      {skyline(720, 960, 1.55)}
      {dense && skyline(880, 1150, 1.8)}
      {dense && skyline(480, 640, 1.15)}
      {dense && <div className="ft-solid" style={at(250 + rnd() * 90, rnd() * 25)}><Towers of={towers(rnd)} /></div>}
      {dense && <div className="ft-solid" style={at(260 + rnd() * 100, 55 + rnd() * 25)}><Towers of={towers(rnd)} /></div>}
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
