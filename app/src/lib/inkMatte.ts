// The ink itself: for every pixel of the window and every moment of a flood,
// how much of the new theme shows there (the "matte": white where the ink has
// reached). lib/inkTransition.ts lays the two themes together through it.
//
// It is a disc that grows from the switch, but whether a pixel has been
// reached is tested at a position pushed around by nested noise, so the edge
// comes out bristled at the first splash, fingered in the burst and marbled
// as it creeps, the way ink spreads in water. That displaced figure does not
// depend on time, so it is drawn once for each flood into a texture (the
// "bake") and every frame is a single lookup of it: a threshold that grows,
// seen through a slow zoom. Nothing boils or flickers, and a frame costs the
// graphics card next to nothing. The pace follows a measured flood: a burst,
// a slower creep, and the corner farthest from the switch last.

export const INK_SECONDS = 2.2;

export interface InkShot {
  t: number;                 // seconds since this flood began
  origin: [number, number];  // where it began, in the canvas's pixels, y down
  size: [number, number];    // the canvas, in pixels
  seed: number;              // another seed, another flood of the same character
  invert: boolean;           // draw the share the ink has not reached instead
}

export interface InkMatte {
  // Bakes the flood's figure ahead of its first frame (draw does it itself otherwise).
  prepare(shot: Pick<InkShot, 'origin' | 'size' | 'seed'>): void;
  // Draws the flood at one moment, over the whole of whatever is bound.
  draw(shot: InkShot): void;
  // Gives back the memory of the bake, between floods.
  release(): void;
  dispose(): void;
}

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
const REACH = 0.45;      // most that phi may exceed or fall short of the bare radius (clamped in the bake)
const PHI_MAX = 2.0;     // the bake stores phi / PHI_MAX in 16 bits
const DEL_MAX = 0.16;    // and the film's reach / DEL_MAX in 8 bits
const SOFT_MAX = 0.12;   // and the soft width / SOFT_MAX in 8 bits

// ---------------------------------------------------------------------------------------------
// The bake: phi(q), the "arrival level" of every point of pattern space. Once per flood.
// ---------------------------------------------------------------------------------------------
const BAKE = HEAD + `
uniform vec4 uBox;          // pattern-space rectangle the texture covers: min.xy, size.xy
uniform vec2 uTex;          // texture size
uniform vec4 uPh0;          // seed: phases of the long waves
uniform vec2 uO1; uniform vec2 uO2; uniform vec2 uO3; uniform vec2 uO4; uniform vec2 uO5; uniform vec2 uO6; uniform vec2 uO7;

// Hashes without sine; arguments stay small (a few hundred at most).
float h1(vec2 p) { vec3 p3 = fract(p.xyx * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec4 h4(vec2 p) {
  vec4 p4 = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
// Value noise with its gradient (quintic, so the gradient is smooth too).
vec3 nd(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = h1(i), b = h1(i + vec2(1.0, 0.0)), c = h1(i + vec2(0.0, 1.0)), d = h1(i + vec2(1.0, 1.0));
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * vec2(k1 + k4 * u.y, k2 + k4 * u.x));
}
// Value noise, four independent channels.
vec4 vn(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h4(i), h4(i + vec2(1.0, 0.0)), f.x), mix(h4(i + vec2(0.0, 1.0)), h4(i + vec2(1.0, 1.0)), f.x), f.y);
}
// A divergence-free velocity: the curl of a rotated noise. Stirring with it stretches and folds without swelling.
vec2 flow(vec2 p, mat2 R, float F, vec2 o) {
  vec2 g = nd(R * p * F + o).yz * R;
  return vec2(g.y, -g.x);
}

void main() {
  vec2 q = uBox.xy + uBox.zw * (gl_FragCoord.xy / uTex);
  float rq = length(q);

  // calm sectors and busy sectors; how far the turbulence has developed: none at the splat, full in the creep
  vec4 m = vn(q * 3.6 + uO7);
  float busy = smoothstep(0.25, 0.65, m.x);
  float dev = smoothstep(0.38, 0.62, rq + 0.05 * (busy - 0.5));
  float amp = dev * mix(0.55 + 0.45 * busy, 1.0, smoothstep(0.55, 0.80, rq)) * (1.0 - 0.72 * smoothstep(0.74, 0.98, rq));

  // long waves, so the front is not a circle
  vec2 w0 = vec2(sin(dot(q, vec2(3.1, 1.7)) + uPh0.x) + sin(dot(q, vec2(-1.9, 4.3)) + uPh0.y),
                 sin(dot(q, vec2(2.3, -3.6)) + uPh0.z) + sin(dot(q, vec2(4.4, 2.2)) + uPh0.w));
  vec2 p = q + 0.030 * dev * w0;

  // the stir: the test position is carried along a flow, large eddies first, each looked up where the last one left it
  const mat2 R1 = mat2(0.80, 0.60, -0.60, 0.80);
  const mat2 R2 = mat2(0.28, 0.96, -0.96, 0.28);
  const mat2 R3 = mat2(-0.74, 0.67, -0.67, -0.74);
  const mat2 R4 = mat2(0.47, -0.88, 0.88, 0.47);
  p += 0.027 * dev * flow(p, R1, 3.3, uO1);
  p += 0.027 * dev * flow(p, R1, 3.3, uO1);
  p += 0.025 * amp * flow(p, R2, 7.8, uO2);
  p += 0.025 * amp * flow(p, R2, 7.8, uO2);
  p += 0.018 * amp * flow(p, R3, 17.0, uO3);
  p += 0.018 * amp * flow(p, R3, 17.0, uO3);
  p += 0.009 * amp * flow(p, R4, 35.0, uO4);

  // the radial octaves: noise on a circle whose radius grows slowly with distance = long streaks along the radius
  float rp = length(p);
  vec2 dir = p / max(rp, 1e-4);
  vec4 s1 = vn(dir * (20.0 + 5.6 * rp) + uO5);
  vec4 s2 = vn(dir * (46.0 + 10.0 * rp) + uO6);
  vec4 s3 = vn(dir * (19.0 + 34.0 * rp) + uO6.yx);      // shorter along the radius: torn tongues
  float finger = smoothstep(0.20, 1.0, s1.x); finger *= finger * min(1.0, 0.45 + 0.9 * s1.y);
  float bristle = s2.x * s2.x * s2.x;
  float tear = s3.x - 0.5;
  // bristles and tears slide the test position along the radius, so everything looked up after them is torn along it too
  float slide = tear * 0.10 * amp - bristle * 0.058 * (1.0 - 0.25 * dev);
  p += dir * slide;
  rp += slide;

  vec4 n4 = vn(R4 * p * 5.5 + uO1.yx);                   // bays
  vec4 n5 = vn(R2 * p * 15.5 + uO5.yx);                  // islands
  vec4 n6 = vn(R3 * p * 33.0 + uO3.yx);
  vec4 n7 = vn(R4 * p * 82.0 + uO4.yx);
  vec4 n8 = vn(R1 * p * 21.0 + uO2.yx);                  // its zero crossings: veins
  float vein = 1.0 - abs(2.0 * n8.x - 1.0); vein *= vein; vein *= vein * vein;
  float thin = finger * 0.24 * smoothstep(0.16, 0.36, rq) * (0.55 + 0.45 * busy)
    + vein * (0.15 + 0.06 * smoothstep(0.55, 0.85, rq)) * amp;
  float lift = -thin
    + (n4.x - 0.5) * 0.22 * smoothstep(0.47, 0.86, rq)
    + (n5.x - 0.5) * 0.27 * amp * (1.0 + 0.4 * smoothstep(0.60, 0.80, rq))
    + (n6.x - 0.5) * 0.115 * amp
    + (n7.x - 0.5) * 0.054 * smoothstep(0.215, 0.52, rq);
  // nothing runs further ahead of the body than about 0.2, or lags further behind than about 0.3
  lift = lift / (1.0 + abs(lift) / (lift < 0.0 ? 0.23 : 0.36));
  float phi = clamp(rp + lift, rq - ${REACH.toFixed(2)}, rq + ${REACH.toFixed(2)});

  // the smoke. soft: how far inside its outline a tongue of ink is still thin (grey); only the thin things have it.
  float smoky = smoothstep(0.30, 0.70, m.y);
  float soft = min(thin + max(0.0, -slide), max(0.0, rq - phi)) * (0.12 + 0.40 * smoky);
  // film: a lighter sheet of ink that runs ahead of the body in patches
  float patch = smoothstep(0.55, 0.85, m.z) * smoothstep(0.25, 0.415, rq);
  float del = 0.085 * patch * (0.25 + 0.75 * s3.y) * (0.4 + 0.6 * n5.y);

  float v = clamp(phi / ${PHI_MAX.toFixed(1)}, 0.0, 1.0) * 255.0;
  float k = floor(v + 0.5);
  gl_FragColor = vec4((k + 0.25) / 255.0, v - k + 0.5, soft / ${SOFT_MAX.toFixed(2)}, del / ${DEL_MAX.toFixed(2)});
}`;

// ---------------------------------------------------------------------------------------------
// The frame: one lookup of the bake, a threshold, a pixel of smoothing.
// ---------------------------------------------------------------------------------------------
const FRAME = (deriv: boolean) => `${deriv ? '#extension GL_OES_standard_derivatives : enable' : ''}` + HEAD + `
uniform sampler2D uBake;
uniform vec4 uBox;          // min.xy, 1 / size.xy
uniform vec2 uTexel;        // one screen pixel in bake uv
uniform vec2 uSize;         // canvas, px
uniform vec2 uOrigin;       // switch centre, px, y down
uniform float uD;           // px from the origin to the farthest corner
uniform float uInvG;        // 1 / zoom of the pattern at this moment
uniform float uRho;         // the disc's radius in pattern space
uniform float uGate;        // 0: nothing yet, 1: all done, 0.5: in between
uniform float uInvert;

float phiAt(vec4 b) { return (b.r * 255.0 + b.g - 0.5) * ${(PHI_MAX / 255).toFixed(8)}; }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 q = (px - uOrigin) / uD * uInvG;       // pattern space: the flood is a still figure here
  vec2 uv = (q - uBox.xy) * uBox.zw;
  vec4 b = texture2D(uBake, uv);
  float phi = phiAt(b);
  float pxq = uInvG / uD;                     // one pixel, in pattern units
  ${deriv
    ? 'float fw = length(vec2(dFdx(phi), dFdy(phi)));'
    : 'float fw = length(vec2(phiAt(texture2D(uBake, uv + vec2(uTexel.x, 0.0))) - phi, phiAt(texture2D(uBake, uv + vec2(0.0, uTexel.y))) - phi));'}
  fw = max(fw, 0.25 * pxq);
  float e = uRho - phi;
  float aa = 0.75 * fw;
  float a = smoothstep(-aa, aa + b.b * ${SOFT_MAX.toFixed(2)}, e);

  float del = b.a * ${DEL_MAX.toFixed(2)};
  float ef = e + del;
  float film = smoothstep(-aa, aa, ef) * (0.30 + 0.45 * smoothstep(0.0, 1.0, ef / max(del, 1e-4)));
  a = max(a, film);

  vec2 o = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  a *= o.x * o.y;                             // outside the bake there is nothing yet (by construction)
  a = uGate < 0.25 ? 0.0 : a;
  a = uGate > 0.75 ? 1.0 : a;
  a = mix(a, 1.0 - a, uInvert);
  gl_FragColor = vec4(vec3(a), 1.0);
}`;

// --- timing (in "law seconds": s = t * 2.2 / duration) ------------------------------------------
const law = (s: number) => 0.073 + 0.254 * (1 - Math.exp(-s / 0.18)) + 0.333 * s;
const ZOOM_K = 0.25;       // how much of the growth is the figure itself expanding (0: none, 1: all)
// The pace: law seconds as a function of real (2.2 s flood) seconds, fitted to the reel's coverage. Monotone cubic through the knots.
const PACE_T = [0.0, 0.017, 0.05, 0.1, 0.2, 0.3, 0.4, 0.55, 0.7, 0.85, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.1, 2.16, 2.2];
const PACE_S = [0.0, 0.0134, 0.0406, 0.0516, 0.1084, 0.1592, 0.2221, 0.3437, 0.5009, 0.6025, 0.6933, 0.8092, 1.038, 1.3048, 1.4031, 1.5833, 1.6847, 1.7879, 2.2];
const PACE_M = (() => {
  const n = PACE_T.length;
  const d: number[] = [];
  const m = new Array<number>(n);
  for (let i = 0; i < n - 1; i++) d.push((PACE_S[i + 1] - PACE_S[i]) / (PACE_T[i + 1] - PACE_T[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);   // harmonic mean: no overshoot
  return m;
})();
function pace(t: number): number {
  if (t <= 0) return 0;
  if (t >= 2.2) return 2.2;
  let i = 0;
  while (t > PACE_T[i + 1]) i++;
  const h = PACE_T[i + 1] - PACE_T[i], x = (t - PACE_T[i]) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * PACE_S[i] + (x3 - 2 * x2 + x) * h * PACE_M[i] + (-2 * x3 + 3 * x2) * PACE_S[i + 1] + (x3 - x2) * h * PACE_M[i + 1];
}
function timing(t22: number): { g: number; rho: number } {
  const s = pace(t22);
  const R = law(s) * Math.min(1, Math.max(t22, 0) / 0.02);
  const g = Math.pow(law(s) / law(2.2), ZOOM_K);
  const x = Math.min(1, Math.max(0, (s - 1.6) / 0.6));
  return { g, rho: R / g + 0.42 * x * x };
}

interface Bake { key: string; box: [number, number, number, number]; D: number }

export function createInkMatte(gl: WebGLRenderingContext): InkMatte {
  const deriv = Boolean(gl.getExtension('OES_standard_derivatives'));
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) throw new Error('ink: no shader');
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`ink: ${gl.getShaderInfoLog(s) ?? 'shader'}`);
    return s;
  };
  const program = <N extends string>(frag: string, names: readonly N[]) => {
    const prog = gl.createProgram();
    if (!prog) throw new Error('ink: no program');
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'p');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`ink: ${gl.getProgramInfoLog(prog) ?? 'program'}`);
    const U = {} as Record<N, WebGLUniformLocation | null>;
    for (const n of names) U[n] = gl.getUniformLocation(prog, n);
    return { prog, U };
  };
  const bake = program(BAKE, ['uBox', 'uTex', 'uPh0', 'uO1', 'uO2', 'uO3', 'uO4', 'uO5', 'uO6', 'uO7'] as const);
  const frame = program(FRAME(deriv), ['uBake', 'uBox', 'uTexel', 'uSize', 'uOrigin', 'uD', 'uInvG', 'uRho', 'uGate', 'uInvert'] as const);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  const maxTex = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  // seed -> numbers in [0, 1), worked out here rather than on the graphics card, so two canvases agree exactly
  const h = (seed: number, i: number) => { const x = Math.sin(seed * 12.9898 + i * 78.233 + 1.0) * 43758.5453; return x - Math.floor(x); };
  let baked: Bake | null = null;

  const tri = () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const texture = (tw: number, th: number) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  const prepare: InkMatte['prepare'] = ({ origin, size, seed }) => {
    const key = [origin[0], origin[1], size[0], size[1], seed].join(',');
    if (baked && baked.key === key) return;
    const D = Math.max(1, Math.hypot(Math.max(origin[0], size[0] - origin[0]), Math.max(origin[1], size[1] - origin[1])));
    // The rectangle of pattern space that is ever both on screen and within reach of the front.
    const side = [origin[0] / D, (size[0] - origin[0]) / D, origin[1] / D, (size[1] - origin[1]) / D];   // left, right, up, down
    const ext = [0, 0, 0, 0];
    for (let i = 0; i <= 220; i++) {
      const { g, rho } = timing(i / 100);
      for (let j = 0; j < 4; j++) ext[j] = Math.max(ext[j], Math.min(rho + REACH + DEL_MAX, side[j] / g));
    }
    const pad = 4 / D;
    const box: Bake['box'] = [-ext[0] - pad, -ext[2] - pad, ext[0] + ext[1] + 2 * pad, ext[2] + ext[3] + 2 * pad];
    // one texel per screen pixel at the end of the flood, less on very large canvases
    const dens = Math.min(D, maxTex / box[2], maxTex / box[3], Math.sqrt(6.0e6 / (box[2] * box[3])));
    const tw = Math.max(2, Math.ceil(box[2] * dens));
    const th = Math.max(2, Math.ceil(box[3] * dens));

    const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const prevVp = gl.getParameter(gl.VIEWPORT) as Int32Array;
    texture(tw, th);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, tw, th);
    gl.useProgram(bake.prog);
    gl.uniform4f(bake.U.uBox, box[0], box[1], box[2], box[3]);
    gl.uniform2f(bake.U.uTex, tw, th);
    const TAU = 6.283185307179586;
    gl.uniform4f(bake.U.uPh0, h(seed, 0) * TAU, h(seed, 1) * TAU, h(seed, 2) * TAU, h(seed, 3) * TAU);
    (['uO1', 'uO2', 'uO3', 'uO4', 'uO5', 'uO6', 'uO7'] as const).forEach((name, n) => {
      const i = n + 1;
      gl.uniform2f(bake.U[name], h(seed, 10 + 2 * i) * 97.0, h(seed, 11 + 2 * i) * 97.0);
    });
    tri();
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
    gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);
    baked = { key, box, D };
  };

  return {
    prepare,
    draw({ t, origin, size, seed, invert }) {
      prepare({ origin, size, seed });      // nothing to do when this flood is already baked
      if (!baked) return;
      const { g, rho } = timing(t);
      const { box, D } = baked;
      gl.useProgram(frame.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(frame.U.uBake, 0);
      gl.uniform4f(frame.U.uBox, box[0], box[1], 1 / box[2], 1 / box[3]);
      gl.uniform2f(frame.U.uTexel, 1 / (g * D * box[2]), 1 / (g * D * box[3]));
      gl.uniform2f(frame.U.uSize, size[0], size[1]);
      gl.uniform2f(frame.U.uOrigin, origin[0], origin[1]);
      gl.uniform1f(frame.U.uD, D);
      gl.uniform1f(frame.U.uInvG, 1 / g);
      gl.uniform1f(frame.U.uRho, rho);
      gl.uniform1f(frame.U.uGate, !(t > 0) ? 0 : t >= INK_SECONDS ? 1 : 0.5);
      gl.uniform1f(frame.U.uInvert, invert ? 1 : 0);
      tri();
    },
    release() {
      if (!baked) return;
      texture(2, 2);
      baked = null;
    },
    dispose() {
      gl.deleteProgram(bake.prog);
      gl.deleteProgram(frame.prog);
      gl.deleteBuffer(buf);
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fbo);
    },
  };
}
