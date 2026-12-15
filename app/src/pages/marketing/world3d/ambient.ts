// The small life of the miniature world, where the camera looks: smoke curling from the houses' chimneys and
// drifting down the wind. (The hot-air balloons that drifted over the hills are gone, to lighten the page.)
//
// All of it is worked out on the GPU from the world's clock and each thing's own seed: no work a frame but one
// number, no buffers written. One draw (the smoke); on a phone, the smoke
// from fewer chimneys.
import {
  Color, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending,
  ShaderMaterial, type Scene,
} from 'three';
import type { Tag } from '../miniature';
import { BARE, FLIP, planOf } from './models/houseplans';

// (The wind, along the ground: the same as the trees and flags lean to, life.ts WIND.)
const WIND = [0.894, 0.447];
// Puffs in one chimney's plume, and how long each takes to rise and fade (seconds).
const PUFFS = 9, PUFF_LIFE = 9;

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

  return {
    note,
    build() {
      if (chimneys.length) scene.add(smokeMesh());
    },
    update(seconds) {
      time.value = seconds % 3600;
      const d = scene.userData.dark === true ? 1 : 0;
      dark.value += (d - dark.value) * 0.2;
    },
    dispose() { for (const o of owned) o.dispose(); },
  };
}
