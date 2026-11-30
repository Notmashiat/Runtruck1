import { type CSSProperties } from 'react';

// What fills the ground either side of the flythrough's strip (Flythrough.tsx):
// a city laid out as plain geometry. Streets run alongside the road at even
// spacing, and between them every row of the page has a line of lots. Some
// lots carry a tower drawn in clean lines, some a geometric mark on the
// ground, and the rest are left empty so the city can breathe.
//
// Nothing here can pass through anything else as the page scrolls: every
// tower is a true 3D box standing inside its own lot, lots never overlap,
// and nothing turns to face the camera.
//
// Each row's arrangement on each side is worked out from the row's number,
// so it is the same on every visit. styles/flythrough.css draws the pieces.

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

// Where the middle of each line of lots is, in pixels out from the strip's
// edge. Streets run halfway between them (groundLines.ts draws those).
const COLUMNS = [360, 600, 840, 1080, 1320];
const MARKS = ['cross', 'diamond', 'rings'] as const;

// A tower: a box standing on its lot, w across, d along the road, h tall.
function Tower({ w, d, h }: { w: number; d: number; h: number }) {
  return (
    <div className="ft-box" style={{ width: w, height: d, '--h': `${h}px` } as CSSProperties}>
      <i className="is-back" />
      <i className="is-left" />
      <i className="is-right" />
      <i className="is-front" />
      <i className="is-roof" />
    </div>
  );
}

// A mark on an empty lot: its outline with a cross, a diamond or rings in it.
function Mark({ kind }: { kind: (typeof MARKS)[number] }) {
  return (
    <svg className="ft-mark" viewBox="0 0 100 100" preserveAspectRatio="none">
      <rect x="0.5" y="0.5" width="99" height="99" />
      {kind === 'cross' && <path d="M0 0L100 100M100 0L0 100" />}
      {kind === 'diamond' && <path d="M50 0L100 50L50 100L0 50Z" />}
      {kind === 'rings' && <><ellipse cx="50" cy="50" rx="44" ry="44" /><ellipse cx="50" cy="50" rx="24" ry="24" /></>}
    </svg>
  );
}

function Side({ side, row, dense }: { side: 'left' | 'right'; row: number; dense: boolean }) {
  const rnd = seeded(row * 7919 + (side === 'left' ? 1 : 2) * 104729);
  // Tall rows have two lots in each line, short rows one; a lot is always
  // shorter than its share of the row, so lots never meet.
  const places = dense ? [27, 73] : [50];
  const depth = dense ? 88 : 46;
  return (
    <div className={`ft-side is-${side}`} aria-hidden="true">
      {COLUMNS.flatMap((middle, c) => places.map((top) => {
        const w = 96 + Math.floor(rnd() * 4) * 12;
        const roll = rnd();
        // Towers stand taller the further they are from the road.
        const h = Math.round((70 + c * 48) * (0.7 + rnd() * 0.7));
        const mark = MARKS[Math.floor(rnd() * MARKS.length)];
        if (roll > 0.5) return null;
        return (
          <div key={`${c}-${top}`} className="ft-lot" style={{ '--d': `${middle - w / 2}px`, top: `${top}%`, width: w, height: depth } as CSSProperties}>
            {roll < 0.3 ? <Tower w={w} d={depth} h={h} /> : <Mark kind={mark} />}
          </div>
        );
      }))}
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
