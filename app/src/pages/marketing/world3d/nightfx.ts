// Light in the air by night: the soft cone of light under each street lamp, the floodlights over the docks and
// under the fuel canopy, a halo round every lamp's head, and fireflies drifting about some of the lamps. All of
// it added on (it only brightens), drawn in two calls (the cones; the halos and fireflies), shown only by night
// (scene.ts shows what is marked `glow` only then) and placed once: only the fireflies move, on the GPU.
import {
  AdditiveBlending, Color, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  ShaderMaterial, type Scene,
} from 'three';
import type { Tag } from '../miniature';
import { BARE, FLIP, planOf } from './models/houseplans';

// A cone of light: its apex (the lamp) at (x, y, z), its foot's middle on the ground at (fx, fy), `r` across
// there, how strong, and how warm (1: a lamp's sodium yellow; 0: a floodlight's cool white).
interface Cone { x: number; y: number; z: number; fx: number; fy: number; r: number; k: number; warm: number }
// A pool of light on the ground: its middle, its half-sizes along x and y, how strong and how warm, and a seed
// (a house's windows: put on and out slowly, now and then, over minutes).
interface Pool { x: number; y: number; rx: number; ry: number; k: number; warm: number; blink: number }
interface Halo { x: number; y: number; z: number; size: number; k: number; warm: number; fly: number }

const SEGMENTS = 22;
// (Fireflies about one lamp in FLY_EVERY, FLIES about each: none on a phone.)
const FLY_EVERY = 3, FLIES = 5;

export interface NightFx {
  // A thing of the standing world: noted, if it gives light.
  note(tag: Tag): void;
  // Made once every tag is noted.
  build(): void;
  update(seconds: number): void;
  dispose(): void;
}

export function createNightFx(scene: Scene, lean: boolean): NightFx {
  const cones: Cone[] = [], halos: Halo[] = [], pools: Pool[] = [];
  const pool = (x: number, y: number, rx: number, ry: number, k: number, warm: number, blink = 0) => pools.push({ x, y, rx, ry, k, warm, blink });
  const owned: { dispose(): void }[] = [];
  const time = { value: 0 };
  let lamps = 0;

  const lamp = (x: number, y: number, z: number, r: number, k: number, warm: number, haloSize: number, fx = x, fy = y) => {
    cones.push({ x, y, z, fx, fy, r, k, warm });
    pool(fx, fy, r * 1.6, r * 1.6, 0.9 * k, warm);
    halos.push({ x, y, z: z - 0.1, size: haloSize, k: 0.9 * k, warm, fly: 0 });
  };

  function note(tag: Tag) {
    switch (tag.kind) {
      case 'lamp': {
        // (miniature.ts: a lamp's arm reaches 2.4 over the road, +y on a road along x (its heading -y), else +x.)
        const ax = tag.heading === '-y' || tag.heading === 'y' ? 0 : 2.4, ay = ax ? 0 : 2.4;
        const x = tag.x + ax, y = tag.y + ay;
        lamp(x, y, 8.4, 5.6, 1, 1, 4.2);
        if (!lean && lamps++ % FLY_EVERY === 1) for (let i = 0; i < FLIES; i++) halos.push({ x, y, z: 3 + i * 0.7, size: 0.55, k: 1, warm: 0.6, fly: 1 + i + lamps * 7 });
        break;
      }
      case 'dock':
        // A floodlight over the dock's door, thrown out onto the apron in front of it.
        lamp(tag.x + 3, tag.y + 0.8, 8.2, 6.5, 0.85, 0.25, 3.2, tag.x + 3, tag.y + 6.5);
        break;
      case 'canopy': {
        // The fuel canopy, lit from underneath: four lamps in its ceiling.
        const w = tag.w ?? 30, d = tag.d ?? 24, z = (tag.z ?? 9) - 0.2;
        for (const [u, v] of [[0.3, 0.33], [0.7, 0.33], [0.3, 0.72], [0.7, 0.72]]) lamp(tag.x + w * u, tag.y + d * v, z, 6.8, 0.75, 0.15, 3.4);
        break;
      }
      case 'building': {
        // Light from the lit windows spilling onto the pavement before the two faces the camera sees.
        const w = tag.w ?? 20, d = tag.d ?? 20;
        pool(tag.x + w / 2, tag.y + d + 2.6, w * 0.55, 4.2, 0.55, 1);
        pool(tag.x + w + 2.6, tag.y + d / 2, 4.2, d * 0.55, 0.55, 1);
        break;
      }
      case 'house': {
        // Warm light from the front windows on the garden, and from the side's; one house in four with its
        // lights going out and on again now and then.
        const flags = tag.s ?? BARE, seed = tag.every ?? 0;
        const b = planOf(tag.w ?? 0, (flags & FLIP) !== 0, (flags & BARE) !== 0, seed).blocks[0];
        const blink = seed % 4 === 1 ? 1 + (seed % 13) : 0;
        pool(tag.x + b.u + b.w / 2, tag.y + b.v + b.d + 1.8, b.w * 0.55, 2.8, 0.5, 1, blink);
        pool(tag.x + b.u + b.w + 1.6, tag.y + b.v + b.d / 2, 2.4, b.d * 0.45, 0.32, 1, blink);
        break;
      }
      case 'shelter':
        pool(tag.x, tag.y, 4.5, 4.5, 0.7, 0.4);
        break;
      case 'floodlight':
        lamp(tag.x, tag.y, 22.5, 16, 0.7, 0.2, 6);
        break;
      default:
    }
  }

  // — the cones —
  const coneMesh = () => {
    const pos: number[] = [];
    // (A fan of triangles from the apex (h 0) to the foot's ring (h 1): `position` is (cos, h, sin).)
    for (let i = 0; i < SEGMENTS; i++) {
      const a0 = (i / SEGMENTS) * Math.PI * 2, a1 = ((i + 1) / SEGMENTS) * Math.PI * 2;
      pos.push(Math.cos(a0), 0, Math.sin(a0), Math.cos(a0), 1, Math.sin(a0), Math.cos(a1), 1, Math.sin(a1));
      pos.push(Math.cos(a0), 0, Math.sin(a0), Math.cos(a1), 1, Math.sin(a1), Math.cos(a1), 0, Math.sin(a1));
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    const a = new Float32Array(cones.length * 4), b = new Float32Array(cones.length * 4);
    cones.forEach((c, i) => {
      a.set([c.x, c.z, c.y, c.r], i * 4);
      b.set([c.fx - c.x, c.fy - c.y, c.k, c.warm], i * 4);
    });
    g.setAttribute('iA', new InstancedBufferAttribute(a, 4));
    g.setAttribute('iB', new InstancedBufferAttribute(b, 4));
    g.instanceCount = cones.length;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, toneMapped: false,
      uniforms: { uWarm: { value: new Color('#ffc978') }, uCool: { value: new Color('#dff2ff') } },
      vertexShader: /* glsl */`
        attribute vec4 iA;
        attribute vec4 iB;
        varying float vH;
        varying float vEdge;
        varying float vK;
        varying float vWarm;
        void main() {
          // (The lamp's own small disc at the top, opening to the foot on the ground.)
          float h = position.y, top = 0.12, rad = mix( top, iA.w, h );
          vec3 foot = vec3( iB.x, -iA.y, iB.y );
          vec3 p = iA.xyz + foot * h + vec3( position.x, 0.0, position.z ) * rad;
          // (Its side's normal, for how much of the cone's depth is seen through: thin at its edges.)
          vec3 n = normalize( vec3( position.x * iA.y, iA.w, position.z * iA.y ) );
          vec3 vn = normalize( mat3( viewMatrix ) * n );
          vEdge = abs( vn.z );
          vH = h;
          vK = iB.z;
          vWarm = iB.w;
          gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uWarm;
        uniform vec3 uCool;
        varying float vH;
        varying float vEdge;
        varying float vK;
        varying float vWarm;
        void main() {
          // Brightest under the lamp, thinning toward the ground, and soft at the cone's sides.
          float along = ( 1.0 - 0.72 * vH ) * smoothstep( 0.0, 0.1, vH ) * ( 1.0 - 0.25 * smoothstep( 0.9, 1.0, vH ) );
          float side = pow( vEdge, 1.6 );
          vec3 c = mix( uCool, uWarm, vWarm );
          gl_FragColor = vec4( c * along * side * vK * 0.19, 1.0 );
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.userData.glow = true;
    owned.push(g, m);
    return mesh;
  };

  // — the halos and fireflies: soft discs facing the eye —
  const haloMesh = () => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    const a = new Float32Array(halos.length * 4), b = new Float32Array(halos.length * 4);
    halos.forEach((h, i) => {
      a.set([h.x, h.z, h.y, h.size], i * 4);
      b.set([h.k, h.warm, h.fly, 0], i * 4);
    });
    g.setAttribute('iA', new InstancedBufferAttribute(a, 4));
    g.setAttribute('iB', new InstancedBufferAttribute(b, 4));
    g.instanceCount = halos.length;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      uniforms: { uTime: time, uWarm: { value: new Color('#ffd08a') }, uCool: { value: new Color('#e6f6ff') }, uFly: { value: new Color('#d8ff9a') } },
      vertexShader: /* glsl */`
        uniform float uTime;
        attribute vec4 iA;
        attribute vec4 iB;
        varying vec2 vXy;
        varying vec3 vLook;
        void main() {
          vXy = position.xy;
          vec3 at = iA.xyz;
          float k = iB.x;
          vLook = vec3( k, iB.y, 0.0 );
          if ( iB.z > 0.0 ) {
            // A firefly: wandering slowly round its lamp, lighting up and going out in its own time.
            float s = iB.z, t = uTime;
            at += vec3( 3.2 * sin( t * 0.31 + s * 1.7 ) + 1.4 * sin( t * 0.83 + s ), 0.9 * sin( t * 0.57 + s * 2.3 ), 3.2 * cos( t * 0.27 + s * 2.9 ) + 1.4 * cos( t * 0.71 + s * 0.6 ) );
            float blink = smoothstep( 0.35, 0.9, sin( t * ( 0.9 + 0.13 * mod( s, 5.0 ) ) + s * 3.1 ) );
            vLook = vec3( blink, 0.0, 1.0 );
          }
          vec4 p = viewMatrix * vec4( at, 1.0 );
          // (A little toward the eye: never cut by the lamp's own head.)
          p.z += 2.0;
          p.xy += position.xy * iA.w;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uWarm;
        uniform vec3 uCool;
        uniform vec3 uFly;
        varying vec2 vXy;
        varying vec3 vLook;
        void main() {
          float r = length( vXy );
          if ( r >= 1.0 ) discard;
          float core = exp( -r * r * 5.5 ), wide = ( 1.0 - r ) * ( 1.0 - r );
          vec3 c = vLook.z > 0.5 ? uFly * ( core * 1.4 + wide * 0.25 ) : mix( uCool, uWarm, vLook.y ) * ( core * 0.26 + wide * 0.15 );
          gl_FragColor = vec4( c * vLook.x, 1.0 );
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.userData.glow = true;
    owned.push(g, m);
    return mesh;
  };

  // — the pools: soft light on the ground, each its own flat quad just over it —
  const poolMesh = () => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    const a = new Float32Array(pools.length * 4), b = new Float32Array(pools.length * 4);
    pools.forEach((p, i) => {
      a.set([p.x, p.y, p.rx, p.ry], i * 4);
      b.set([p.k, p.warm, p.blink, 0], i * 4);
    });
    g.setAttribute('iA', new InstancedBufferAttribute(a, 4));
    g.setAttribute('iB', new InstancedBufferAttribute(b, 4));
    g.instanceCount = pools.length;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      uniforms: { uTime: time, uWarm: { value: new Color('#ffb35c') }, uCool: { value: new Color('#cfe8ff') } },
      vertexShader: /* glsl */`
        uniform float uTime;
        attribute vec4 iA;
        attribute vec4 iB;
        varying vec2 vXy;
        varying vec3 vLook;
        void main() {
          vXy = position.xz;
          float on = 1.0;
          if ( iB.z > 0.0 ) {
            // (Off for a while every few minutes, faded out and in over some seconds: someone gone to bed, or back.)
            float c = fract( uTime / ( 140.0 + 23.0 * iB.z ) + iB.z * 0.37 );
            on = 1.0 - smoothstep( 0.55, 0.6, c ) * ( 1.0 - smoothstep( 0.85, 0.9, c ) );
          }
          vLook = vec3( iB.x * on, iB.y, 0.0 );
          vec3 p = vec3( iA.x + position.x * iA.z, 0.45, iA.y + position.z * iA.w );
          gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uWarm;
        uniform vec3 uCool;
        varying vec2 vXy;
        varying vec3 vLook;
        void main() {
          float r = length( vXy );
          if ( r >= 1.0 ) discard;
          float f = exp( -r * r * 3.2 ) * ( 1.0 - r * r );
          gl_FragColor = vec4( mix( uCool, uWarm, vLook.y ) * f * vLook.x * 0.6, 1.0 );
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.userData.glow = true;
    owned.push(g, m);
    return mesh;
  };

  return {
    note,
    build() {
      if (pools.length) scene.add(poolMesh());
      if (cones.length && !lean) scene.add(coneMesh());
      if (halos.length) scene.add(haloMesh());
    },
    update(seconds) { time.value = seconds % 3600; },
    dispose() { for (const o of owned) o.dispose(); },
  };
}
