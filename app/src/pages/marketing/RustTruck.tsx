import { useId, type CSSProperties } from 'react';

// The truck on the landing page: a road-beaten rig, side on, driving right.
// Welded patch plates, rivets, a spiked bull bar, a caged headlight, twin
// exhaust stacks and gear lashed to the trailer roof; rust, grime and road
// dust come from SVG noise filters, worked out once when it is drawn.
//
// The wheels are separate pieces laid over the body so they can spin with
// a CSS animation without the body (and its filters) being redrawn.

// The drawing's size; everything below is in these units.
const TRUCK_W = 1000;
const TRUCK_H = 340;

// Where the wheels are: centre and radius.
const WHEELS = [
  { x: 132, y: 288, r: 34 },
  { x: 208, y: 288, r: 34 },
  { x: 590, y: 287, r: 35 },
  { x: 664, y: 287, r: 35 },
  { x: 866, y: 285, r: 37 },
];

function Wheel({ x, y, r }: { x: number; y: number; r: number }) {
  const style = {
    left: `${((x - r) / TRUCK_W) * 100}%`,
    top: `${((y - r) / TRUCK_H) * 100}%`,
    width: `${((2 * r) / TRUCK_W) * 100}%`,
  } as CSSProperties;
  return (
    <div className="rd-wheel" style={style}>
      <svg viewBox="-40 -40 80 80" className="rd-wheel-spin">
        <circle r="39" fill="#16110e" />
        <circle r="35.5" fill="none" stroke="#2d251f" strokeWidth="7" strokeDasharray="6.5 4.2" />
        <circle r="29" fill="#231c17" />
        <circle r="29" fill="none" stroke="#8a6a48" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="1 9 3 14" />
        <circle r="20" fill="#5b4c3e" />
        <circle r="20" fill="none" stroke="#2a211a" strokeWidth="2" />
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <circle key={a} r="3.6" cx="0" cy="-12.5" fill="#17120e" transform={`rotate(${a})`} />
        ))}
        <circle r="7.5" fill="#3a3028" />
        {[0, 72, 144, 216, 288].map((a) => (
          <circle key={a} r="1.4" cx="0" cy="-4.6" fill="#8b7d6b" transform={`rotate(${a})`} />
        ))}
        <path d="M-14 -24 A28 28 0 0 1 10 -26" fill="none" stroke="#a5835c" strokeOpacity="0.45" strokeWidth="3" />
      </svg>
    </div>
  );
}

// Rivets along a line.
function rivets(x1: number, y1: number, x2: number, y2: number, n: number) {
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    return <circle key={`${x1}-${y1}-${i}`} cx={x1 + (x2 - x1) * t} cy={y1 + (y2 - y1) * t} r="2.1" fill="#2a1f18" stroke="#9b7552" strokeOpacity="0.5" strokeWidth="0.8" />;
  });
}

export function RustTruck() {
  // Ids for the filters and gradients, unique per copy of the truck.
  const u = useId().replace(/:/g, '');
  const id = (name: string) => `${name}-${u}`;
  const url = (name: string) => `url(#${id(name)})`;

  return (
    <div className="rd-truck">
      <svg className="rd-truck-body" viewBox={`0 0 ${TRUCK_W} ${TRUCK_H}`} aria-hidden="true">
        <defs>
          <linearGradient id={id('steel')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#74503a" />
            <stop offset="0.5" stopColor="#5b3d2b" />
            <stop offset="1" stopColor="#38261b" />
          </linearGradient>
          <linearGradient id={id('cab')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4b4642" />
            <stop offset="0.55" stopColor="#2f2a27" />
            <stop offset="1" stopColor="#1b1816" />
          </linearGradient>
          <linearGradient id={id('pipe')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#231e1a" />
            <stop offset="0.45" stopColor="#7d7266" />
            <stop offset="1" stopColor="#2e2823" />
          </linearGradient>
          <linearGradient id={id('tank')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7d7567" />
            <stop offset="0.4" stopColor="#ada391" />
            <stop offset="1" stopColor="#4f483e" />
          </linearGradient>
          <linearGradient id={id('dust')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.42" stopColor="#c69a68" stopOpacity="0" />
            <stop offset="1" stopColor="#c69a68" stopOpacity="0.62" />
          </linearGradient>
          <linearGradient id={id('soot')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0b0807" stopOpacity="0.95" />
            <stop offset="1" stopColor="#0b0807" stopOpacity="0" />
          </linearGradient>

          {/* Rust blotches and fine grime, laid over the paint and steel. */}
          <filter id={id('grime')} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.035 0.08" numOctaves="4" seed="9" result="coarse" />
            <feColorMatrix in="coarse" type="matrix" values="0 0 0 0 0.6  0 0 0 0 0.27  0 0 0 0 0.09  0 0 0 4.2 -2.25" result="rust" />
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="fine" />
            <feColorMatrix in="fine" type="matrix" values="0 0 0 0 0.1  0 0 0 0 0.07  0 0 0 0 0.05  0 0 0 -1.8 1.05" result="grit" />
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.3" numOctaves="2" seed="21" result="streak" />
            <feColorMatrix in="streak" type="matrix" values="0 0 0 0 0.85  0 0 0 0 0.72  0 0 0 0 0.55  0 0 0 5 -3.55" result="scratch" />
            <feComposite in="rust" in2="SourceAlpha" operator="in" result="rustIn" />
            <feComposite in="grit" in2="SourceAlpha" operator="in" result="gritIn" />
            <feComposite in="scratch" in2="SourceAlpha" operator="in" result="scratchIn" />
            <feMerge>
              <feMergeNode in="SourceGraphic" />
              <feMergeNode in="rustIn" />
              <feMergeNode in="scratchIn" />
              <feMergeNode in="gritIn" />
            </feMerge>
          </filter>
          {/* Paint worn through in specks: for the stencilled lettering. */}
          <filter id={id('wear')} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="1.1 0.7" numOctaves="2" seed="3" result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3 1.95" result="holes" />
            <feComposite in="SourceGraphic" in2="holes" operator="in" />
          </filter>
          {/* The truck's outline, in white, for the dust that settles low on it. */}
          <filter id={id('white')}>
            <feFlood floodColor="#fff" />
            <feComposite in2="SourceAlpha" operator="in" />
          </filter>
          <mask id={id('shape')} maskUnits="userSpaceOnUse" x="0" y="0" width={TRUCK_W} height={TRUCK_H}>
            <use href={`#${id('body')}`} filter={url('white')} />
          </mask>
        </defs>

        <g filter={url('grime')}>
          <g id={id('body')}>
            {/* — trailer — */}
            <rect x="34" y="236" width="544" height="16" fill="#211a15" />
            <path d="M44 86 L182 82 L300 84 L420 80 L550 87 L553 238 L40 238 Z" fill={url('steel')} />
            <path d="M40 80 L552 82 L552 90 L40 89 Z" fill="#30241c" />
            {[128, 214, 300, 386, 472].map((x) => (
              <g key={x}>
                <line x1={x} y1="90" x2={x} y2="236" stroke="#24190f" strokeWidth="2.4" strokeOpacity="0.8" />
                <line x1={x + 2.5} y1="90" x2={x + 2.5} y2="236" stroke="#e7b98a" strokeWidth="1" strokeOpacity="0.14" />
              </g>
            ))}
            <rect x="40" y="198" width="512" height="8" fill="#2b2019" />
            {/* Welded patch plates: an old painted panel, galvanised sheet, raw rust. */}
            <path d="M56 148 L128 144 L133 224 L60 228 Z" fill="#4b6662" />
            <path d="M328 150 L424 146 L428 196 L325 198 Z" fill="#77705f" />
            <path d="M468 98 L542 100 L539 142 L465 138 Z" fill="#8e3e18" />
            <path d="M232 154 L292 152 L294 196 L236 197 Z" fill="#5f3a24" />
            {rivets(58, 150, 130, 146, 7)}{rivets(60, 226, 132, 222, 7)}
            {rivets(330, 152, 422, 148, 9)}{rivets(327, 196, 426, 194, 9)}
            {rivets(470, 100, 540, 102, 6)}{rivets(467, 136, 537, 140, 6)}
            {rivets(46, 94, 546, 94, 26)}
            {/* Rear: ladder, spiked bumper, mud flap and landing gear. */}
            {[110, 132, 154, 176, 198, 220].map((y) => <rect key={y} x="44" y={y} width="16" height="3" fill="#1d1611" />)}
            <rect x="44" y="104" width="3" height="128" fill="#1d1611" />
            <rect x="58" y="104" width="3" height="128" fill="#1d1611" />
            <path d="M26 232 L44 232 L44 264 L26 264 Z" fill="#2a2019" />
            {[238, 250].map((y) => <path key={y} d={`M26 ${y} L6 ${y + 4} L26 ${y + 9} Z`} fill="#6b5b4a" />)}
            <path d="M238 248 L250 248 L252 304 L236 304 Z" fill="#17120e" />
            <rect x="466" y="250" width="8" height="40" fill="#241b15" />
            <rect x="458" y="288" width="24" height="6" fill="#241b15" />

            {/* Gear on the roof: spare tyres, jerrycans and a lashed tarp. */}
            <path d="M60 80 L60 70 M540 80 L540 70" stroke="#1d1611" strokeWidth="4" />
            <line x1="56" y1="71" x2="546" y2="71" stroke="#1d1611" strokeWidth="3" />
            <ellipse cx="112" cy="62" rx="42" ry="12" fill="#17120f" />
            <ellipse cx="112" cy="60" rx="18" ry="5" fill="#3b3129" />
            <ellipse cx="116" cy="48" rx="40" ry="11" fill="#1b1512" />
            <ellipse cx="116" cy="46" rx="17" ry="4.6" fill="#3b3129" />
            {[250, 274, 298].map((x) => (
              <g key={x}>
                <rect x={x} y="44" width="21" height="27" rx="2" fill="#5f6036" />
                <path d={`M${x + 2} ${46} L${x + 19} ${69} M${x + 19} ${46} L${x + 2} ${69}`} stroke="#3b3b20" strokeWidth="1.6" />
                <rect x={x + 6} y="40" width="9" height="5" fill="#3b3b20" />
              </g>
            ))}
            <path d="M336 71 C 334 52, 352 44, 390 46 C 430 44, 446 52, 444 71 Z" fill="#8a7253" />
            {[352, 380, 410, 432].map((x) => <line key={x} x1={x} y1="47" x2={x - 2} y2="71" stroke="#4a3b28" strokeWidth="2" />)}

            {/* — tractor — */}
            <rect x="560" y="228" width="100" height="11" fill="#29201a" />
            <rect x="552" y="238" width="394" height="19" fill="#211a15" />
            {/* Exhaust stacks with heat shields. */}
            <rect x="636" y="26" width="13" height="212" fill={url('pipe')} />
            <rect x="654" y="36" width="13" height="202" fill={url('pipe')} />
            <rect x="636" y="26" width="13" height="38" fill={url('soot')} />
            <rect x="654" y="36" width="13" height="34" fill={url('soot')} />
            <path d="M633 26 L652 20 L652 26 Z M651 36 L670 30 L670 36 Z" fill="#2a241f" />
            <rect x="632" y="138" width="38" height="58" rx="3" fill="#6b6459" />
            {[146, 156, 166, 176, 186].map((y) => <rect key={y} x="637" y={y} width="28" height="3" fill="#2e2924" />)}
            {/* Cab, with the window plated over and slit. */}
            <path d="M672 98 L762 92 L768 244 L668 244 Z" fill={url('cab')} />
            <rect x="668" y="86" width="102" height="11" fill="#211a15" />
            {[686, 706, 726, 746].map((x) => <circle key={x} className="rd-roof-light" cx={x} cy="82" r="4.2" fill="#e3a34a" />)}
            <rect x="698" y="108" width="58" height="48" fill="#0c0907" />
            {[112, 121, 130, 139, 148].map((y) => <rect key={y} x="696" y={y} width="62" height="4.5" fill="#4b382b" />)}
            <path d="M676 162 L758 160 L760 236 L678 238 Z" fill="none" stroke="#1b140f" strokeWidth="2.4" />
            <rect x="740" y="186" width="12" height="4" rx="1" fill="#1b140f" />
            {rivets(678, 166, 756, 164, 8)}
            <rect x="686" y="244" width="56" height="5" fill="#1b140f" />
            <path d="M764 112 L792 96" stroke="#1b140f" strokeWidth="3" />
            <rect x="788" y="82" width="11" height="32" rx="2" fill="#2a221c" />
            {/* Hood, air cleaner, louvres, fender. */}
            <path d="M760 134 L902 140 Q932 143 936 162 L940 244 L762 244 Z" fill={url('cab')} />
            <rect x="820" y="122" width="48" height="20" rx="4" fill="#2a221c" />
            {[826, 834, 842, 850, 858].map((x) => <line key={x} x1={x} y1="125" x2={x} y2="139" stroke="#5a4c3f" strokeWidth="1.5" />)}
            {[806, 822, 838, 854, 870, 886].map((x) => <line key={x} x1={x} y1="160" x2={x + 8} y2="190" stroke="#20170f" strokeWidth="2.6" />)}
            <rect x="772" y="150" width="20" height="62" rx="7" fill="#6e665a" />
            <rect x="770" y="164" width="24" height="4" fill="#3d362e" />
            <rect x="770" y="196" width="24" height="4" fill="#3d362e" />
            <path d="M816 247 C 828 214, 904 214, 916 247 Z" fill="#1d1712" />
            <rect x="700" y="208" width="104" height="34" rx="16" fill={url('tank')} />
            <rect x="722" y="206" width="7" height="38" fill="#2a241e" />
            <rect x="774" y="206" width="7" height="38" fill="#2a241e" />
            {/* Bull bar with spikes, caged headlight. */}
            <rect x="934" y="150" width="20" height="98" fill="#2a2019" />
            {[938, 945].map((x) => <rect key={x} x={x} y="154" width="3" height="90" fill="#0e0a08" />)}
            <rect x="930" y="236" width="40" height="16" fill="#2c231c" />
            {[160, 184, 208, 232].map((y) => <path key={y} d={`M954 ${y} L990 ${y + 5} L954 ${y + 11} Z`} fill="#77695a" />)}
            <circle cx="926" cy="176" r="12" fill="#ead9ab" className="rd-headlight" />
            <path d="M914 176 L938 176 M926 164 L926 188 M917 168 L935 184 M935 168 L917 184" stroke="#2a2019" strokeWidth="1.6" />
            <circle cx="926" cy="176" r="12" fill="none" stroke="#2a2019" strokeWidth="2.5" />
            {/* Mud thrown up over the wheel arches. */}
            {[[150, 246, 18], [222, 250, 12], [604, 244, 16], [678, 246, 14], [872, 238, 16], [96, 232, 9]].map(([x, y, r]) => (
              <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={r} ry={r * 0.45} fill="#7a5a3a" fillOpacity="0.55" />
            ))}
          </g>
        </g>

        {/* The trailer's stencilled name, worn through to the metal. */}
        <g filter={url('wear')}>
          <text x="300" y="138" textAnchor="middle" className="rd-stencil">RUNTRUCK</text>
          <text x="500" y="226" textAnchor="middle" className="rd-stencil is-small">L-40218</text>
          <text x="712" y="226" textAnchor="middle" className="rd-stencil is-small">07</text>
        </g>

        {/* Road dust settled on everything low down. */}
        <rect x="0" y="0" width={TRUCK_W} height={TRUCK_H} fill={url('dust')} mask={url('shape')} />
      </svg>
      {WHEELS.map((w) => <Wheel key={w.x} {...w} />)}
    </div>
  );
}
