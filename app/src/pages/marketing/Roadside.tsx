import { type CSSProperties } from 'react';

// What fills the ground either side of the flythrough's strip (Flythrough.tsx):
// a city laid out as plain geometry. Streets run alongside the road at even
// spacing, and between them every row of the page has a line of lots. Some
// lots carry a tower drawn in clean lines, some a geometric mark on the
// ground, and the rest are left empty so the city can breathe.
//
// Nothing here can pass through anything else as the page scrolls: every
// tower is a true 3D box standing inside its own lot, lots never overlap,
// and nothing turns to face the camera. Small figures (a tower's height, a
// working note along a cross street, each row's distance) give it the look
// of a working drawing.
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
// edge. Streets run halfway between them (the stylesheet draws those).
const COLUMNS = [120, 360, 600, 840, 1080, 1320];
const MARKS = ['cross', 'diamond', 'rings'] as const;
// Working notes, written small along the cross streets.
const NOTES = ['rate ÷ miles = $/mi', 'ETA = d ÷ v', 'Δ deadhead → 0', 'gross − fuel − pay = margin', 'on time = delivered ÷ due', 'mpg = mi ÷ gal', 'load L-40218', 'I-80 W · 186 mi'] as const;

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
            {roll < 0.16 && <span className="ft-height">{(h / 40).toFixed(1)} m</span>}
          </div>
        );
      }))}
      {dense && <span className="ft-eq" style={{ '--d': `${40 + Math.floor(rnd() * 4) * 240}px` } as CSSProperties}>{NOTES[Math.floor(rnd() * NOTES.length)]}</span>}
    </div>
  );
}

// `opening` rows (where a section begins) also get wide arcs on the ground.
// The figures by the sheet's edges are filled in by Flythrough.tsx with the
// row's distance along the sheet.
export function Roadside({ row, dense, opening }: { row: number; dense: boolean; opening: boolean }) {
  return (
    <>
      {opening && (
        <svg className="ft-arcs" viewBox="-1000 -1000 2000 2000" aria-hidden="true">
          <circle r="620" /><circle r="800" /><circle r="996" />
        </svg>
      )}
      <Side side="left" row={row} dense={dense} />
      <Side side="right" row={row} dense={dense} />
      <span className="ft-mile is-left" aria-hidden="true"><i>x(t)</i><b /></span>
      <span className="ft-mile is-right" aria-hidden="true"><i>y(t)</i><b /></span>
    </>
  );
}
