// The water: the sea, the lake, the reservoir and the park's pond. Its surface is a material of its own, made
// from the world's surface material (scene.ts) so that it is lit, shaded and coloured by theme as everything
// else is, and mirrors the scene's own surroundings (its environment); `waterTime` sets its clock (seconds: the
// scene's own, so that the water comes to rest and goes on with everything else).
//
// On top of the world's own colour for water it has:
// - deeper colour away from the shore, lighter and sandier in the shallows, darker in the harbour at the quay;
// - the surface moving: a slow swell and ripples on it, in noise that never repeats in a pattern, finer ripples
//   fading out where they would be finer than the pixels (so it never crawls);
// - the sky mirrored in it, soft lighter patches drifting, as of clouds;
// - foam: a soft line along every natural shore (not the quay's wall), a second that laps in and out, and a little
//   round what stands in the water (a hull, a pile, a buoy); out on the open sea, now and then a whitecap;
// - by day, a sparkle here and there on the crests; by night, a fainter one in the moon's colour;
// - by night, the lights by the water (the lighthouse, the ship's windows, the pier...) mirrored in it, in long
//   broken streaks, as still water mirrors them.
//
// The shore, what stands in the water and the mirrored lights never move (nor does the camera's angle), so all
// of them are worked out once, when the water is first drawn, into a small map of the ground: for each spot, how
// far the shore is (and whether that shore is the quay), how far the nearest hull, and how much light is
// mirrored there.
import {
  DataTexture, HalfFloatType, LinearFilter, RGBAFormat, Vector4,
  type BufferGeometry, type MeshStandardMaterial,
} from 'three';
import { M } from './palette';

const clock = { value: 0 };

// The lights by the water, as their drawers report them (models/port.ts): where a light is (x, y on the ground,
// z its height), how wide it is along the shore, and how bright its reflection is (about 1 for a lit lantern).
interface WaterLight { x: number; y: number; z: number; width: number; strength: number }
let lights: WaterLight[] = [];
export function lightOnWater(x: number, y: number, z: number, width: number, strength: number) {
  lights.push({ x, y, z, width, strength });
}

// What the water is told about the world round it: the footprints (x0, y0, x1, y1) of what stands in it.
export interface WaterSurrounds { afloat: [number, number, number, number][] }

// How far from the shore the map keeps count (world units), and how fine it is (world units to a texel). (The
// distances are kept exactly, as numbers, not rounded to a few levels: a distance that is exact at every texel
// is exact between them too, along a straight shore, so a thin line of foam follows the shore without a wobble.)
const REACH = 32;
const BEHIND = 4; // (and how far on the land side: the distance is signed, so that it blends smoothly across the shore)
const NEAR = 8;   // (how far from a hull the map keeps count)
const CELL = 2;
// (The part of the world any screen can see, across (u = x - y) and down (v = x + y), with a margin: the map
// covers only shores in it.)
const SEEN = { u0: -900, u1: 1500, v0: 0, v1: 2400 };

export function waterMaterial(base: MeshStandardMaterial, round: WaterSurrounds = { afloat: [] }): MeshStandardMaterial {
  const map = { value: null as DataTexture | null };
  const mapAt = { value: new Vector4(0, 0, 1, 1) };     // the map's corner (x, y) and 1 / its size (x, y)
  // (The lights reported while the world was built belong to this water; the next world starts afresh.)
  const mirrored = lights;
  lights = [];

  const compile = base.onBeforeCompile;
  base.onBeforeCompile = (sh, renderer) => {
    compile.call(base, sh, renderer);
    Object.assign(sh.uniforms, { uClock: clock, uSeaMap: map, uSeaMapAt: mapAt });
    sh.vertexShader = `varying vec2 vSea;\n${sh.vertexShader}`.replace(
      '#include <fog_vertex>',
      '#include <fog_vertex>\n  vSea = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;',
    );
    sh.fragmentShader = `${WATER_PARS}\n${sh.fragmentShader}`
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${WATER_COLOUR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${WATER_NORMAL}`)
      .replace('#include <lights_physical_fragment>', `${WATER_GLOW}\n#include <lights_physical_fragment>`);
  };
  base.customProgramCacheKey = () => 'kyngpyn-water';
  // The map is made from the water's own outline the first time it is drawn.
  base.onBeforeRender = (_renderer, _scene, _camera, geometry) => {
    if (map.value) return;
    const made = seaMap(geometry, mirrored, round.afloat);
    map.value = made.texture;
    // (A texel's value is for its middle.)
    mapAt.value.set(made.x - CELL / 2, made.y - CELL / 2, 1 / made.w, 1 / made.h);
  };
  const dispose = base.dispose.bind(base);
  base.dispose = () => { map.value?.dispose(); dispose(); };
  return base;
}

export function waterTime(seconds: number): void {
  clock.value = seconds;
}

// The map: red, how far the shore is (-BEHIND on land, up to REACH out on the water); green, the light mirrored
// there; blue, 1 where the nearest shore is the quay's wall; alpha, how far the nearest thing standing in the
// water is (up to NEAR).
function seaMap(g: BufferGeometry, mirrored: WaterLight[], afloat: [number, number, number, number][]): { texture: DataTexture; x: number; y: number; w: number; h: number } {
  // The shore: the edges of the water's triangles that belong to only one of them.
  const p = g.getAttribute('position');
  // (The water's level: where it lies lower, at the quay's foot, its edge is the quay's wall.)
  let level = -Infinity;
  for (let i = 0; i < p.count; i++) level = Math.max(level, p.getY(i));
  // (Each with the triangle's third corner, which is on the water's side of it, and whether it is the quay.)
  const edges = new Map<string, { n: number; at: [number, number, number, number, number, number]; quay: boolean }>();
  for (let i = 0; i + 2 < p.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = i + k, b = i + ((k + 1) % 3), c = i + ((k + 2) % 3);
      const ka = `${p.getX(a).toFixed(2)},${p.getZ(a).toFixed(2)}`, kb = `${p.getX(b).toFixed(2)},${p.getZ(b).toFixed(2)}`;
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(id);
      if (e) e.n++;
      else edges.set(id, { n: 1, at: [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b), p.getX(c), p.getZ(c)], quay: Math.min(p.getY(a), p.getY(b)) < level - 0.05 });
    }
  }
  // (Edges out where no screen ever looks, the far side of the sea, are left out.)
  const away = (ax: number, ay: number, bx: number, by: number) => (ax - ay > SEEN.u1 && bx - by > SEEN.u1) || (ax - ay < SEEN.u0 && bx - by < SEEN.u0)
    || (ax + ay > SEEN.v1 && bx + by > SEEN.v1) || (ax + ay < SEEN.v0 && bx + by < SEEN.v0);
  const shore = [...edges.values()].filter((e) => e.n === 1 && !away(e.at[0], e.at[1], e.at[2], e.at[3]));

  // The map covers the shore near where a screen can see, and the lights' reflections, with a margin.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number, r: number) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  // (What a screen can see, as a box on the ground: a long shore is taken only as far as that.)
  const sx0 = (SEEN.u0 + SEEN.v0) / 2, sx1 = (SEEN.u1 + SEEN.v1) / 2, sy0 = (SEEN.v0 - SEEN.u1) / 2, sy1 = (SEEN.v1 - SEEN.u0) / 2;
  const clip = (x: number, y: number, r: number) => grow(Math.min(sx1, Math.max(sx0, x)), Math.min(sy1, Math.max(sy0, y)), r);
  for (const { at: [ax, ay, bx, by] } of shore) { clip(ax, ay, REACH + CELL); clip(bx, by, REACH + CELL); }
  for (const l of mirrored) grow(l.x + l.z, l.y + l.z, l.width + l.z + 24);
  if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = CELL; y1 = CELL; }
  const W = Math.ceil((x1 - x0) / CELL) + 1, H = Math.ceil((y1 - y0) / CELL) + 1;
  const dist = new Float32Array(W * H).fill(REACH), nearest = new Float32Array(W * H).fill(Infinity);
  const quay = new Float32Array(W * H), hull = new Float32Array(W * H).fill(NEAR), glow = new Float32Array(W * H);
  const box = (ax: number, ay: number, bx: number, by: number, r: number) => [
    Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / CELL)), Math.min(W - 1, Math.ceil((Math.max(ax, bx) + r - x0) / CELL)),
    Math.max(0, Math.floor((Math.min(ay, by) - r - y0) / CELL)), Math.min(H - 1, Math.ceil((Math.max(ay, by) + r - y0) / CELL)),
  ];

  // Distance to the shore, edge by edge, only near each edge.
  for (const { at: [ax, ay, bx, by, cx, cy], quay: isQuay } of shore) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const wet = Math.sign(dx * (cy - ay) - dy * (cx - ax));
    const [i0, i1, j0, j1] = box(ax, ay, bx, by, REACH);
    for (let j = j0; j <= j1; j++) {
      const y = y0 + j * CELL;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * CELL;
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2));
        const ex = x - ax - t * dx, ey = y - ay - t * dy, d2 = ex * ex + ey * ey;
        const at = j * W + i;
        if (d2 >= nearest[at]) continue;
        const d = Math.sqrt(d2);
        nearest[at] = d2;
        const signed = Math.sign(dx * (y - ay) - dy * (x - ax)) === wet ? d : -d;
        dist[at] = Math.min(REACH, Math.max(-BEHIND, signed));
        quay[at] = isQuay ? 1 : 0;
      }
    }
  }
  // How far the nearest thing standing in the water is (from its footprint's edge, its corners well rounded:
  // a hull's bow, a buoy, a boat are round in plan, never square).
  for (const [ax, ay, bx, by] of afloat) {
    const [i0, i1, j0, j1] = box(ax, ay, bx, by, NEAR);
    const r = 0.45 * Math.min(bx - ax, by - ay), cx = (ax + bx) / 2, cy = (ay + by) / 2, hx = (bx - ax) / 2 - r, hy = (by - ay) / 2 - r;
    for (let j = j0; j <= j1; j++) {
      const y = y0 + j * CELL, ey = Math.max(0, Math.abs(y - cy) - hy);
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * CELL, ex = Math.max(0, Math.abs(x - cx) - hx);
        const at = j * W + i;
        hull[at] = Math.min(hull[at], Math.max(0, Math.sqrt(ex * ex + ey * ey) - r));
      }
    }
  }
  // The lights, mirrored: a light at height z shows on still water z nearer the viewer along x and along y (the
  // camera looks down the line (1, 1, 1)), drawn out into a streak down the screen, softest at its ends.
  for (const l of mirrored) {
    const cx = l.x + l.z, cy = l.y + l.z;
    const across = Math.max(0.9, l.width * 0.35), along = 2.5 + l.z * 0.45;
    const r = Math.max(across, along) * 1.6;
    const [i0, i1, j0, j1] = box(cx, cy, cx, cy, r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ox = x0 + i * CELL - cx, oy = y0 + j * CELL - cy;
      // (Down the screen is along (1, 1) on the ground; across it, along (1, -1).)
      const a = (ox + oy) * Math.SQRT1_2, c = (ox - oy) * Math.SQRT1_2;
      glow[j * W + i] += l.strength * Math.exp(-(c * c) / (across * across) - (a * a) / (along * along));
    }
  }
  const data = new Uint16Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = half(dist[i]);
    data[i * 4 + 1] = half(Math.min(1, glow[i]));
    data[i * 4 + 2] = quay[i] ? 0x3c00 : 0;
    data[i * 4 + 3] = half(hull[i]);
  }
  const texture = new DataTexture(data, W, H, RGBAFormat, HalfFloatType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return { texture, x: x0, y: y0, w: W * CELL, h: H * CELL };
}

// A number as a half-size float, for the map (fast, for the numbers it holds: none bigger than 64, rounded
// toward zero below a hundred-thousandth).
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v: number): number {
  f32[0] = v;
  const x = u32[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112;
  if (e <= 0) return sign;
  return sign | (e << 10) | ((x >>> 13) & 0x3ff);
}

// (The shader's parts. `uGlow[lamp]` is lit only by night: it tells the water which it is.)
const WATER_PARS = `
uniform float uClock;
uniform sampler2D uSeaMap;
uniform vec4 uSeaMapAt;
varying vec2 vSea;
// Hashes on a lattice, without sin (the same on every graphics card, at any distance from the world's origin).
vec2 seaHash2( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.xx + q.yz ) * q.zy ) * 2.0 - 1.0;
}
float seaHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
// Gradient noise (smooth, with no grid in it to see), and its slope along x and y: (value, d/dx, d/dy).
vec3 seaNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
  vec2 du = 30.0 * f * f * ( f * ( f - 2.0 ) + 1.0 );
  vec2 ga = seaHash2( i ), gb = seaHash2( i + vec2( 1.0, 0.0 ) ), gc = seaHash2( i + vec2( 0.0, 1.0 ) ), gd = seaHash2( i + vec2( 1.0, 1.0 ) );
  float va = dot( ga, f ), vb = dot( gb, f - vec2( 1.0, 0.0 ) ), vc = dot( gc, f - vec2( 0.0, 1.0 ) ), vd = dot( gd, f - vec2( 1.0, 1.0 ) );
  float k = va - vb - vc + vd;
  return vec3( va + u.x * ( vb - va ) + u.y * ( vc - va ) + u.x * u.y * k,
    ga + u.x * ( gb - ga ) + u.y * ( gc - ga ) + u.x * u.y * ( ga - gb - gc + gd ) + du * ( u.yx * k + vec2( vb, vc ) - va ) );
}
// The surface: its height, and its slope along x and y (the world's), at a point; finer ripples fade out where
// a ripple would be narrower than a few pixels (fw: world units to a pixel here).
vec3 seaWaves( vec2 p, float t, float fw ) {
  // A slow swell, three long trains of waves, their crests bent a little by a slow wander so they never line up.
  vec2 w = p + 3.0 * vec2( seaNoise( p * 0.011 + t * 0.01 ).x, seaNoise( p.yx * 0.013 - t * 0.008 ).x );
  vec3 s = vec3( 0.0 );
  vec2 k; float ph;
  k = vec2( 0.161, 0.087 ); ph = dot( k, w ) + t * 0.71; s += vec3( sin( ph ), k * cos( ph ) ) * 0.55;
  k = vec2( -0.052, 0.193 ); ph = dot( k, w ) + t * 0.83; s += vec3( sin( ph ), k * cos( ph ) ) * 0.40;
  k = vec2( 0.243, -0.131 ); ph = dot( k, w ) - t * 1.07; s += vec3( sin( ph ), k * cos( ph ) ) * 0.22;
  // Ripples on it: noise in three octaves, each finer, turned, and drifting its own way.
  vec2 cs = vec2( 1.0, 0.0 );
  float amp = 0.55, freq = 0.23;
  for ( int i = 0; i < 3; i ++ ) {
    float seen = clamp( ( 6.2832 / freq / max( fw, 1e-4 ) - 4.0 ) / 6.0, 0.0, 1.0 );
    vec2 q = freq * vec2( cs.x * p.x - cs.y * p.y, cs.y * p.x + cs.x * p.y );
    vec3 n = seaNoise( q + vec2( t * 0.31, -t * 0.23 ) * float( i + 1 ) );
    // (The noise's slope is in its own turned coordinates: turned back into the world's.)
    s += vec3( n.x, freq * vec2( cs.x * n.y + cs.y * n.z, -cs.y * n.y + cs.x * n.z ) ) * amp * seen;
    cs = vec2( cs.x * 0.8 - cs.y * 0.6, cs.y * 0.8 + cs.x * 0.6 );
    amp *= 0.5; freq *= 2.13;
  }
  return s;
}
`;
const WATER_COLOUR = `
  float seaNight = clamp( dot( uGlow[ ${M.lamp} ], vec3( 0.3 ) ), 0.0, 1.0 );
  vec2 seaUv = ( vSea - uSeaMapAt.xy ) * uSeaMapAt.zw;
  vec4 seaMap = texture2D( uSeaMap, seaUv );
  // (Outside the map, open water, far from any shore.)
  if ( any( lessThan( seaUv, vec2( 0.0 ) ) ) || any( greaterThan( seaUv, vec2( 1.0 ) ) ) ) seaMap = vec4( ${REACH.toFixed(1)}, 0.0, 0.0, ${NEAR.toFixed(1)} );
  float seaShore = max( 0.0, seaMap.r );
  float seaQuay = clamp( seaMap.b, 0.0, 1.0 );
  float seaFw = max( length( fwidth( vSea ) ), 1e-4 );
  vec3 seaW = seaWaves( vSea, uClock, seaFw );
  // Deeper in colour away from the shore; in the shallows lighter, and the sand under them showing through
  // (not at the quay, where the water is deep right up to the wall, and darker).
  float deep = smoothstep( 1.0, 26.0, seaShore );
  diffuseColor.rgb *= mix( 1.1, mix( 0.72, 0.84, seaNight ), deep );
  float shallow = ( 1.0 - smoothstep( 0.0, 7.0, seaShore ) ) * ( 1.0 - seaQuay );
  vec3 sandBelow = mix( diffuseColor.rgb * 1.35 + vec3( 0.02, 0.05, 0.04 ), uAlbedo[ ${M.sand} ], 0.38 );
  diffuseColor.rgb = mix( diffuseColor.rgb, sandBelow, shallow * mix( 0.6, 0.35, seaNight ) );
  diffuseColor.rgb *= 1.0 - 0.22 * seaQuay * ( 1.0 - smoothstep( 0.0, 12.0, seaShore ) );
  // Darker close round what stands in the water (the water in its lee, under its flare).
  float seaHull = seaMap.a;
  diffuseColor.rgb *= mix( 0.86, 1.0, smoothstep( 0.0, 2.2, seaHull ) );
  diffuseColor.rgb *= 1.0 + 0.05 * clamp( seaW.x, -1.0, 1.0 );
  // The sky in it: soft lighter patches, as of clouds mirrored, drifting slowly (two layers of noise, turned).
  float sky = seaNoise( vSea * 0.0105 + vec2( uClock * 0.004, 0.0 ) ).x * 0.65
    + seaNoise( mat2( 0.79, 0.61, -0.61, 0.79 ) * vSea * 0.027 - vec2( 0.0, uClock * 0.006 ) ).x * 0.35;
  sky = smoothstep( 0.02, 0.42, sky ) * deep * ( 1.0 - seaNight * 0.7 );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.92, 0.96, 0.98 ), diffuseColor.rgb * 1.4 + vec3( 0.01, 0.02, 0.03 ), seaNight ), sky * 0.16 );
  // Foam. Along a natural shore: a soft line right at the sand's edge, and a second that laps in and out, in
  // pieces (the noise breaks it), never at the quay's wall.
  vec3 foamColour = uAlbedo[ ${M.foam} ];
  float lapAt = 1.25 + 0.75 * sin( uClock * 0.8 + seaNoise( vSea * 0.035 ).x * 6.0 );
  float broken = smoothstep( -0.15, 0.25, seaNoise( vSea * 0.45 + vec2( uClock * 0.12, 0.0 ) ).x );
  float thin = clamp( 0.45 / seaFw, 0.0, 1.0 );
  float foam = ( 1.0 - smoothstep( 0.35, 1.2, seaShore ) ) * ( 0.45 + 0.3 * broken );
  // (The lapping line in long soft pieces that waver in width and in and out from the shore, and fade rather
  // than switch where they break: never an even dash, like a road's paint.)
  float lapN = seaNoise( vSea * 0.06 - vec2( 0.0, uClock * 0.05 ) ).x;
  float lapBroken = smoothstep( -0.4, 0.5, seaNoise( vSea * 0.15 + vec2( uClock * 0.05, 0.0 ) ).x );
  float lapW = 0.25 + 0.3 * ( 0.5 + 0.5 * lapN );
  foam = max( foam, ( 1.0 - smoothstep( 0.0, lapW, abs( seaShore - 0.35 - lapAt - 0.35 * lapN ) ) ) * lapBroken * 0.45 * thin );
  foam *= 1.0 - seaQuay;
  // Round what stands in the water: a thin ring, broken.
  foam = max( foam, ( 1.0 - smoothstep( 0.05, 0.55, seaHull ) ) * ( 0.35 + 0.35 * broken ) * thin );
  // Out on the open sea, now and then a whitecap on a crest, coming and going.
  float cap = smoothstep( 0.36, 0.52, seaNoise( vSea * 0.33 + vec2( uClock * 0.05, uClock * 0.02 ) ).x )
    * smoothstep( 0.2, 0.45, seaNoise( vSea * 0.021 - vec2( uClock * 0.013, 0.0 ) ).x ) * smoothstep( 14.0, 30.0, seaShore );
  foam = max( foam, cap * 0.45 * clamp( 0.9 / seaFw - 0.6, 0.0, 1.0 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, foamColour, foam );
`;
const WATER_NORMAL = `
  {
    // (Calmer in the shallows and in the harbour; the slope of the waves tilts the surface.)
    float calm = mix( 0.45, 1.0, smoothstep( 0.0, 8.0, seaShore ) ) * mix( 1.0, 0.6, seaQuay );
    vec3 seaN = normalize( vec3( -seaW.y * 0.16 * calm, 1.0, -seaW.z * 0.16 * calm ) );
    normal = normalize( ( viewMatrix * vec4( seaN, 0.0 ) ).xyz );
  }
`;
const WATER_GLOW = `
  {
    // Sparkles: in some cells of a grid on the water, a point that glints for a moment now and then, on a crest.
    vec2 cell = floor( vSea / 2.2 );
    float h = seaHash( cell );
    vec2 spot = ( cell + 0.25 + 0.5 * vec2( h, fract( h * 7.13 ) ) ) * 2.2;
    // (A glint is drawn out across the screen, as light glances off a ripple.)
    vec2 off = vSea - spot;
    float near = 1.0 - smoothstep( 0.04, 0.3, length( vec2( ( off.x - off.y ) * 0.35, ( off.x + off.y ) * 1.4 ) ) );
    float when = pow( max( 0.0, sin( uClock * ( 1.3 + h * 1.7 ) + h * 40.0 ) ), 18.0 );
    float sparkle = near * when * step( 0.5, h ) * smoothstep( 0.2, 0.8, seaW.x ) * ( 1.0 - foam ) * clamp( 1.2 / seaFw - 1.0, 0.0, 1.0 );
    totalEmissiveRadiance += sparkle * mix( vec3( 1.0, 0.98, 0.92 ) * 0.8, vec3( 0.55, 0.68, 0.85 ) * 0.18, seaNight );
    // The lights mirrored by night, broken by the waves into streaks across the screen.
    // (Short dashes across the screen, scattered: the noise is drawn out across it, and squeezed down it.)
    vec2 q = vec2( ( vSea.x + vSea.y ) * 0.75, ( vSea.x - vSea.y ) * 0.09 );
    float streaks = smoothstep( 0.0, 0.3, seaNoise( q + vec2( uClock * 0.6, seaW.x * 0.3 ) ).x );
    totalEmissiveRadiance += seaNight * seaMap.g * streaks * vec3( 1.0, 0.8, 0.5 ) * 0.6;
  }
`;
