// The small life of the miniature world, where the camera looks: smoke curling from the houses' chimneys and
// drifting down the wind; hot-air balloons in the brand's colours drifting slowly over the hills, their soft
// shadows on the ground under them; and sprinklers turning over the fields, throwing arcs of spray.
//
// All of it is worked out on the GPU from the world's clock and each thing's own seed: no work a frame but one
// number, no buffers written. Five draws (smoke; balloons and their shadows; the spray); on a phone, the smoke
// from fewer chimneys and no spray.
import {
  Color, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending,
  ShaderMaterial, Vector4, type Scene,
} from 'three';
import type { Tag } from '../miniature';
import { BARE, FLIP, planOf } from './models/houseplans';

const TAU = Math.PI * 2;
// (The wind, along the ground: the same as the trees and flags lean to, life.ts WIND.)
const WIND = [0.894, 0.447];
// Puffs in one chimney's plume, and how long each takes to rise and fade (seconds).
const PUFFS = 9, PUFF_LIFE = 9;

// The balloons: where each drifts about (the middle of its round, x y on the ground, z its height), how far it
// wanders, how fast round, and its colours (the envelope's gores, in turn).
const BALLOONS: { x: number; y: number; z: number; rx: number; ry: number; pace: number; off: number; size: number; paint: string[] }[] = [
  { x: 610, y: 520, z: 96, rx: 30, ry: 18, pace: 0.011, off: 0.0, size: 1.0, paint: ['#ee5c3e', '#f3e6c8'] },
  { x: 680, y: 430, z: 112, rx: 24, ry: 30, pace: 0.008, off: 2.1, size: 0.86, paint: ['#1f6b68', '#7fdcb4', '#f3e6c8', '#7fdcb4'] },
  { x: 540, y: 610, z: 84, rx: 26, ry: 16, pace: 0.0095, off: 4.0, size: 0.8, paint: ['#f2b84b', '#ee5c3e', '#f3e6c8', '#ee5c3e'] },
  { x: 450, y: 330, z: 104, rx: 30, ry: 20, pace: 0.007, off: 1.2, size: 0.92, paint: ['#7fdcb4', '#ffffff'] },
];
// The sprinklers: where each stands, its arm's reach, and how fast it turns (radians a second).
const SPRINKLERS: { x: number; y: number; r: number; spin: number }[] = [];

export interface Ambient {
  note(tag: Tag): void;
  build(): void;
  update(seconds: number): void;
  dispose(): void;
}

export function createAmbient(scene: Scene, lean: boolean): Ambient {
  const owned: { dispose(): void }[] = [];
  const time = { value: 0 };
  const dark = { value: 0 };
  const chimneys: number[] = [];
  let houses = 0;

  function note(tag: Tag) {
    if (tag.kind === 'house') {
      // (Smoke from one house in two, or one in five on a phone.)
      if (houses++ % (lean ? 5 : 2) !== 0) return;
      const flags = tag.s ?? BARE, seed = tag.every ?? 0;
      const plan = planOf(tag.w ?? 0, (flags & FLIP) !== 0, (flags & BARE) !== 0, seed);
      const main = plan.blocks[0];
      // (houses.ts: the pot on the chimney's cap, its top.)
      chimneys.push(tag.x + plan.chimney[0] - 0.2, tag.y + plan.chimney[1], main.h + main.rise + 1.25 + 0.84, (seed % 97) / 97);
    }
  }

  // — smoke —
  const smokeMesh = () => {
    const n = chimneys.length / 4, count = n * (lean ? 6 : PUFFS);
    const per = count / n;
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    const a = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const c = Math.floor(i / per) * 4, k = i % per;
      // (x, height, y; and the puff's place in its plume's cycle, with its chimney's own offset.)
      a.set([chimneys[c], chimneys[c + 2], chimneys[c + 1], k / per + chimneys[c + 3]], i * 4);
    }
    g.setAttribute('iA', new InstancedBufferAttribute(a, 4));
    g.instanceCount = count;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: { uTime: time, uDark: dark, uDay: { value: new Color('#f4f1ea') }, uNight: { value: new Color('#7c8f90') } },
      vertexShader: /* glsl */`
        uniform float uTime;
        attribute vec4 iA;
        varying vec2 vXy;
        varying float vA;
        varying float vK;
        void main() {
          vXy = position.xy;
          float k = fract( uTime / ${PUFF_LIFE.toFixed(1)} + iA.w );
          vK = k;
          // Up from the pot, slowing as it cools, bent over by the wind and swelling as it goes.
          float rise = 7.5 * ( 1.0 - ( 1.0 - k ) * ( 1.0 - k ) ) + 1.2 * k;
          float drift = 9.0 * k * k + 2.0 * k;
          float s = iA.w * 37.0;
          vec3 at = iA.xyz + vec3( ${WIND[0]} * drift + 0.6 * sin( uTime * 0.7 + s ) * k, rise, ${WIND[1]} * drift + 0.6 * cos( uTime * 0.6 + s ) * k );
          float size = 0.55 + 2.4 * k;
          vA = smoothstep( 0.0, 0.08, k ) * ( 1.0 - k ) * ( 1.0 - k );
          vec4 p = viewMatrix * vec4( at, 1.0 );
          p.xy += position.xy * size;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */`
        uniform float uDark;
        uniform vec3 uDay;
        uniform vec3 uNight;
        varying vec2 vXy;
        varying float vA;
        varying float vK;
        void main() {
          float r = length( vXy );
          if ( r >= 1.0 ) discard;
          float a = ( 1.0 - r * r ) * ( 1.0 - r * r ) * vA * 0.5;
          // (Lit from above: its top a little lighter than its foot.)
          vec3 c = mix( uDay, uNight, uDark ) * ( 0.9 + 0.12 * vXy.y ) * mix( 0.92, 1.0, vK );
          gl_FragColor = vec4( c, a );
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    owned.push(g, m);
    return mesh;
  };

  // — balloons —
  // One balloon's shape, made once: the envelope (a turned profile, gores in turn coloured), its skirt, the
  // basket, and the four ropes; each vertex's colour and normal, lit by the sun in the shader.
  const balloonGeometry = () => {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], who: number[] = [];
    const GORES = 16, RINGS = 14;
    // (The envelope's profile, bottom (the mouth) to crown: radius at height; an inverted teardrop.)
    const profile: [number, number][] = [];
    // (From the mouth, widening to the envelope's belly, then round over its crown.)
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS;
      if (t <= 0.5) {
        const k = t / 0.5;
        profile.push([1.3 + 4.7 * Math.sin(k * Math.PI / 2) ** 1.25, 3.4 + 7.4 * k]);
      } else {
        const a = ((t - 0.5) / 0.5) * Math.PI / 2;
        profile.push([Math.max(0.001, 6 * Math.cos(a)), 10.8 + 6.2 * Math.sin(a)]);
      }
    }
    const tmp = new Color();
    BALLOONS.forEach((b, bi) => {
      const paints = b.paint.map((p) => new Color(p));
      const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: Color) => {
        pos.push(x * b.size, y * b.size, z * b.size); nor.push(nx, ny, nz); col.push(c.r, c.g, c.b); who.push(bi);
      };
      for (let g = 0; g < GORES; g++) {
        const c = paints[g % paints.length];
        // (Each gore bulges a little between its seams: its middle a little further out.)
        for (let i = 0; i < RINGS; i++) {
          const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
          const a0 = (g / GORES) * TAU, a1 = ((g + 1) / GORES) * TAU, am = (a0 + a1) / 2;
          const bulge = 1.045;
          const ring = (r: number, y: number, a: number, k: number) => [Math.cos(a) * r * k, y, Math.sin(a) * r * k] as const;
          const pts = [ring(r0, y0, a0, 1), ring(r0, y0, am, bulge), ring(r0, y0, a1, 1), ring(r1, y1, a0, 1), ring(r1, y1, am, bulge), ring(r1, y1, a1, 1)];
          const dy = y1 - y0, dr = r1 - r0, len = Math.hypot(dy, dr) || 1;
          const nOf = (a: number) => [Math.cos(a) * dy / len, -dr / len, Math.sin(a) * dy / len] as const;
          // (A band of colour round the envelope's equator, in the second paint, on the first balloon's kind.)
          const cc = i === 7 && paints.length === 2 ? tmp.copy(paints[1]) : c;
          const quad = (p: readonly (readonly [number, number, number])[], na: number[]) => {
            const ns = na.map(nOf);
            for (const [ia, ib, ic] of [[0, 3, 1], [1, 3, 4], [1, 4, 2], [2, 4, 5]]) for (const ix of [ia, ib, ic]) push(p[ix][0], p[ix][1], p[ix][2], ns[ix][0], ns[ix][1], ns[ix][2], cc);
          };
          quad(pts, [a0, am, a1, a0, am, a1]);
        }
      }
      // The basket: a small box under the mouth, wicker brown, with a dark rim; and four ropes up to the skirt.
      const wicker = new Color('#8a5a33'), rim = new Color('#3a2a1e'), rope = new Color('#5a4a3a');
      const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Color) => {
        const f: [number[], number[]][] = [
          [[x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0], [0, 0, -1]], [[x1, y0, z1, x0, y0, z1, x0, y1, z1, x1, y1, z1], [0, 0, 1]],
          [[x0, y0, z1, x0, y0, z0, x0, y1, z0, x0, y1, z1], [-1, 0, 0]], [[x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0], [1, 0, 0]],
          [[x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1], [0, 1, 0]], [[x0, y0, z1, x1, y0, z1, x1, y0, z0, x0, y0, z0], [0, -1, 0]],
        ];
        for (const [p, n] of f) for (const ix of [0, 1, 2, 0, 2, 3]) push(p[ix * 3], p[ix * 3 + 1], p[ix * 3 + 2], n[0], n[1], n[2], c);
      };
      box(-0.75, -0.6, -0.75, 0.75, 0.6, 0.75, wicker);
      box(-0.82, 0.6, -0.82, 0.82, 0.78, 0.82, rim);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        // (A thin rope from the basket's corner up to the mouth's rim.)
        const x0 = sx * 0.7, z0 = sz * 0.7, x1 = sx * 1.15, z1 = sz * 1.15;
        const w = 0.07;
        const p = [[x0 - w, 0.7, z0], [x0 + w, 0.7, z0], [x1 + w, 3.3, z1], [x1 - w, 3.3, z1]];
        for (const ix of [0, 1, 2, 0, 2, 3]) push(p[ix][0], p[ix][1], p[ix][2], 0, 0, 1, rope);
      }
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setAttribute('aWho', new Float32BufferAttribute(who, 1));
    return g;
  };
  // (Where balloon i is at time t: the same in the balloon's and its shadow's shader.)
  const DRIFT = /* glsl */`
    uniform float uTime;
    uniform vec4 uRound[${BALLOONS.length}];
    uniform vec4 uWay[${BALLOONS.length}];
    vec3 balloonAt( int i ) {
      vec4 r = uRound[i], w = uWay[i];
      float a = uTime * w.x + w.y;
      // A slow wandering round, rising and sinking a little as the burner is worked.
      vec3 p = vec3( r.x + w.z * sin( a ) + 4.0 * sin( a * 3.1 ), r.z + 3.0 * sin( a * 2.3 + 1.0 ) + 1.2 * sin( uTime * 0.21 + w.y ), r.y + w.w * sin( a * 0.77 + 1.3 ) );
      return p;
    }`;
  const roundU = BALLOONS.map((b) => ({ x: b.x, y: b.y, z: b.z, w: b.size }));
  const wayU = BALLOONS.map((b) => ({ x: b.pace * TAU, y: b.off, z: b.rx, w: b.ry }));
  const vec4s = (list: { x: number; y: number; z: number; w: number }[]) => list.map((v) => new Vector4(v.x, v.y, v.z, v.w));
  const balloonMesh = () => {
    const g = balloonGeometry();
    g.instanceCount = 1;
    const m = new ShaderMaterial({
      side: DoubleSide,
      uniforms: {
        uTime: time, uDark: dark, uRound: { value: vec4s(roundU) }, uWay: { value: vec4s(wayU) },
      },
      vertexShader: /* glsl */`
        ${DRIFT}
        uniform float uDark;
        attribute vec3 color;
        attribute float aWho;
        varying vec3 vColour;
        varying vec3 vN;
        varying float vY;
        void main() {
          int i = int( aWho + 0.5 );
          vec3 at = balloonAt( i );
          // (A gentle sway: the envelope leaning a little as it drifts.)
          float lean = 0.04 * sin( uTime * 0.5 + aWho * 2.0 );
          vec3 p = position;
          p.x += p.y * lean;
          vColour = color;
          vN = normal;
          vY = position.y;
          gl_Position = projectionMatrix * viewMatrix * vec4( at + p, 1.0 );
        }`,
      fragmentShader: /* glsl */`
        uniform float uDark;
        varying vec3 vColour;
        varying vec3 vN;
        varying float vY;
        void main() {
          vec3 n = normalize( vN ) * ( gl_FrontFacing ? 1.0 : -1.0 );
          // The sun from high in the south west, the sky's light over all, and a little light from the ground.
          vec3 sun = normalize( vec3( -0.45, 0.8, 0.4 ) );
          float d = max( dot( n, sun ), 0.0 );
          float sky = 0.5 + 0.5 * n.y;
          vec3 day = vColour * ( 0.42 + 0.22 * sky + 0.62 * d );
          // By night: dim under the moon, but the burner's glow warms the inside of its mouth, now and then.
          vec3 night = vColour * ( 0.16 + 0.12 * sky ) + vec3( 1.0, 0.62, 0.3 ) * 0.5 * smoothstep( 6.0, 2.5, vY ) * ( 1.0 - n.y );
          gl_FragColor = vec4( mix( day, night, uDark ), 1.0 );
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    owned.push(g, m);
    return mesh;
  };
  const shadowMesh = () => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setAttribute('aWho', new InstancedBufferAttribute(new Float32Array(BALLOONS.map((_, i) => i)), 1));
    g.instanceCount = BALLOONS.length;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: time, uDark: dark, uRound: { value: vec4s(roundU) }, uWay: { value: vec4s(wayU) } },
      vertexShader: /* glsl */`
        ${DRIFT}
        attribute float aWho;
        varying vec2 vXy;
        varying float vK;
        void main() {
          int i = int( aWho + 0.5 );
          vec3 at = balloonAt( i );
          // (Cast down the sun's way: the higher, the further off and the softer.)
          vec3 g = vec3( at.x + at.y * 0.3, 0.35, at.z - at.y * 0.25 );
          float s = 7.0 * uRound[i].w + at.y * 0.04;
          vXy = position.xz;
          vK = 60.0 / at.y;
          gl_Position = projectionMatrix * viewMatrix * vec4( g + position * vec3( s, 1.0, s * 1.15 ), 1.0 );
        }`,
      fragmentShader: /* glsl */`
        uniform float uDark;
        varying vec2 vXy;
        varying float vK;
        void main() {
          float r = length( vXy );
          float a = ( 1.0 - smoothstep( 0.2, 1.0, r ) ) * 0.2 * min( vK, 1.0 ) * ( 1.0 - 0.7 * uDark );
          gl_FragColor = vec4( 0.0, 0.06, 0.07, a );
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    owned.push(g, m);
    return mesh;
  };

  return {
    note,
    build() {
      if (chimneys.length) scene.add(smokeMesh());
      scene.add(shadowMesh(), balloonMesh());
      void SPRINKLERS;
    },
    update(seconds) {
      time.value = seconds % 3600;
      const d = scene.userData.dark === true ? 1 : 0;
      dark.value += (d - dark.value) * 0.2;
    },
    dispose() { for (const o of owned) o.dispose(); },
  };
}
