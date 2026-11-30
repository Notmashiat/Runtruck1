import { type CSSProperties } from 'react';

// What stands on the ground either side of the flythrough's strip
// (Flythrough.tsx): a few towers drawn in clean lines, spaced well apart. The
// lines on the ground itself are drawn by groundLines.ts.
//
// Nothing here can pass through anything else as the page scrolls: every
// tower is a true 3D box standing on its own lot, lots never overlap, and
// nothing turns to face the camera.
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
// edge.
const COLUMNS = [360, 600, 840, 1080, 1320];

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
        // Most lots are left empty.
        if (roll > 0.3) return null;
        return (
          <div key={`${c}-${top}`} className="ft-lot" style={{ '--d': `${middle - w / 2}px`, top: `${top}%`, width: w, height: depth } as CSSProperties}>
            <Tower w={w} d={depth} h={h} />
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
