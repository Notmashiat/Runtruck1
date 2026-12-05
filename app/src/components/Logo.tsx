// The Kyngpyn logo, drawn as strokes so it is sharp at any size and takes
// the colour of the text around it (currentColor).
//
// The mark is two chevrons, locked together the way a trailer's kingpin
// locks into a truck's fifth wheel. As the owner reads it, the small one is
// the semi-truck and the large one the trailer it backs up to (How it works
// plays exactly that: pages/marketing/JourneyWorld.tsx). The names below
// (`TRUCK`, `kp-truck` for the large one; `TRAILER`, `kp-trailer` for the
// small one) are older than that reading: take them as "large" and "small". The wordmark, KYNGPYN, is drawn in the same rounded
// stroke. With `animate`, the truck draws itself in and the trailer backs
// in and couples (styles in styles/logo.css); with reduced motion on, the
// logo is simply there.
import type { Ref } from 'react';
import '../styles/logo.css';

// The mark, in its own units: 128 wide, 151 tall, strokes 21 wide.
export const TRUCK = 'M75.5 10.5 10.5 75.5 75.5 140.5';
export const TRAILER = 'M83.5 41.5 117.5 75.5 83.5 109.5';
const MARK_STROKE = 21;

// The letters, as centre lines in a cap height of 62 with strokes 14 wide,
// each from its own left edge (measured from the logo as supplied).
const LETTERS: { d: string; advance: number }[] = [
  { d: 'M7 7V55M44 7 9.5 37M21 26 44 55', advance: 60 }, // K
  { d: 'M7 7 27.75 31 48.5 7M27.75 31V55', advance: 64.5 }, // Y
  { d: 'M7 55V7L46.5 55V7', advance: 62.5 }, // N
  { d: 'M45.89 16.22A21.75 24 0 1 0 50.5 31H33', advance: 66.5 }, // G
  { d: 'M7 55V7H28.3A13 13 0 0 1 28.3 33H7', advance: 57.3 }, // P
  { d: 'M7 7 27.75 31 48.5 7M27.75 31V55', advance: 64.5 }, // Y
  { d: 'M7 55V7L46.5 55V7', advance: 53.5 }, // N
];
export const WORDMARK = (() => {
  let x = 0;
  return LETTERS.map((l) => {
    const at = x;
    x += l.advance;
    return { d: l.d, x: at };
  });
})();
const WORD_WIDTH = WORDMARK[WORDMARK.length - 1].x + 53.5; // the last N is 53.5 wide

interface Props { className?: string; animate?: boolean; title?: string }

const strokes = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Chevrons({ animate }: { animate?: boolean }) {
  return (
    <g strokeWidth={MARK_STROKE}>
      <path className="kp-truck" d={TRUCK} pathLength={animate ? 1 : undefined} />
      <path className="kp-trailer" d={TRAILER} />
    </g>
  );
}

// The mark alone: for the browser tab, the app's sidebar, small places.
export function KyngpynMark({ className = '', animate = false, title }: Props) {
  return (
    <svg
      className={`kp${animate ? ' kp-anim' : ''}${className ? ` ${className}` : ''}`}
      viewBox="0 0 128 151" {...strokes}
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}
    >
      <Chevrons animate={animate} />
    </svg>
  );
}

// The wordmark alone, KYNGPYN in the logo's rounded stroke.
export function KyngpynWord({ className = '', title, ref }: Omit<Props, 'animate'> & { ref?: Ref<SVGSVGElement> }) {
  return (
    <svg
      ref={ref} className={`kp${className ? ` ${className}` : ''}`} viewBox={`0 0 ${Math.ceil(WORD_WIDTH)} 62`} {...strokes}
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}
    >
      <g className="kp-word" strokeWidth={14}>
        {WORDMARK.map((l, i) => <path key={i} d={l.d} transform={`translate(${l.x} 0)`} />)}
      </g>
    </svg>
  );
}

// The mark and the wordmark side by side.
export function KyngpynLogo({ className = '', animate = false, title = 'Kyngpyn' }: Props) {
  const wordX = 159, wordY = 44.5;
  return (
    <svg
      className={`kp${animate ? ' kp-anim' : ''}${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${Math.ceil(wordX + WORD_WIDTH)} 151`} {...strokes}
      role="img" aria-label={title}
    >
      <Chevrons animate={animate} />
      <g className="kp-word" strokeWidth={14} transform={`translate(${wordX} ${wordY})`}>
        {WORDMARK.map((l, i) => <path key={i} d={l.d} transform={`translate(${l.x} 0)`} />)}
      </g>
    </svg>
  );
}
