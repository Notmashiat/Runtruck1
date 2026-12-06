// The water: the sea, the lake, the reservoir and the park's pond. Its surface is a material of its own, made
// from the world's surface material (scene.ts) so that it is lit, shaded and coloured by theme as everything
// else is; `waterTime` keeps its clock (seconds) for what moves on it.
//
// On top of the world's own colour for water it has:
// - gentle waves, a few trains of them crossing, that tilt the surface so the light plays on it;
// - by day, a sparkle here and there on the crests; by night, a fainter, cooler one;
// - a lighter band where the water meets the shore, a line of foam that laps at it, and the water a little
//   deeper in colour away from the shore;
// - by night, the lights by the water (the lighthouse, the ship's windows, the pier...) mirrored in it, in
//   long broken streaks, as still water mirrors them.
//
// The shore and the mirrored lights never move (nor does the camera's angle), so both are worked out once, when
// the water is first drawn, into a small map of the ground: for each spot, how far the shore is, and how much
// light is mirrored there.
import {
  DataTexture, LinearFilter, RGFormat, UnsignedByteType, Vector4,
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

// How far from the shore the map keeps count (world units), and how fine it is (world units to a texel).
const REACH = 32;
const BEHIND = 4; // (and how far on the land side: the distance is signed, so that it blends smoothly across the shore)
const CELL = 2;

export function waterMaterial(base: MeshStandardMaterial): MeshStandardMaterial {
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
    const made = seaMap(geometry, mirrored);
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

// The map: red, how far the shore is (0 BEHIND it on land, 1 REACH or more out on the water); green, the light
// mirrored there.
function seaMap(g: BufferGeometry, mirrored: WaterLight[]): { texture: DataTexture; x: number; y: number; w: number; h: number } {
  // The shore: the edges of the water's triangles that belong to only one of them. (Edges out where no screen
  // ever looks, the far side of the sea, are left out.)
  const p = g.getAttribute('position');
  // (Each with the triangle's third corner, which is on the water's side of it.)
  const edges = new Map<string, { n: number; at: [number, number, number, number, number, number] }>();
  for (let i = 0; i + 2 < p.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = i + k, b = i + ((k + 1) % 3), c = i + ((k + 2) % 3);
      const ka = `${p.getX(a).toFixed(2)},${p.getZ(a).toFixed(2)}`, kb = `${p.getX(b).toFixed(2)},${p.getZ(b).toFixed(2)}`;
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(id);
      if (e) e.n++;
      else edges.set(id, { n: 1, at: [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b), p.getX(c), p.getZ(c)] });
    }
  }
  const far = (x: number, y: number) => x - y > 1500 || x + y > 2300 || x + y < 0;
  const shore = [...edges.values()].filter((e) => e.n === 1 && !far(e.at[0], e.at[1]) && !far(e.at[2], e.at[3])).map((e) => e.at);

  // The map covers the shore and the lights' reflections, with a margin.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number, r: number) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const [ax, ay, bx, by] of shore) { grow(ax, ay, REACH + CELL); grow(bx, by, REACH + CELL); }
  for (const l of mirrored) grow(l.x + l.z, l.y + l.z, l.width + l.z + 24);
  if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = CELL; y1 = CELL; }
  const W = Math.ceil((x1 - x0) / CELL) + 1, H = Math.ceil((y1 - y0) / CELL) + 1;
  const data = new Uint8Array(W * H * 2);
  for (let i = 0; i < W * H; i++) data[i * 2] = 255;
  const nearest = new Float32Array(W * H).fill(Infinity);

  // Distance to the shore, edge by edge, only near each edge.
  for (const [ax, ay, bx, by, cx, cy] of shore) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const wet = Math.sign(dx * (cy - ay) - dy * (cx - ax));
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - REACH - x0) / CELL)), i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + REACH - x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - REACH - y0) / CELL)), j1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + REACH - y0) / CELL));
    for (let j = j0; j <= j1; j++) {
      const y = y0 + j * CELL;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + i * CELL;
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2));
        const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
        const at = j * W + i;
        if (d >= nearest[at]) continue;
        nearest[at] = d;
        const signed = Math.sign(dx * (y - ay) - dy * (x - ax)) === wet ? d : -d;
        data[at * 2] = Math.round(Math.min(1, Math.max(0, (signed + BEHIND) / (REACH + BEHIND))) * 255);
      }
    }
  }
  // The lights, mirrored: a light at height z shows on still water z nearer the viewer along x and along y (the
  // camera looks down the line (1, 1, 1)), drawn out into a streak down the screen, softest at its ends.
  const glow = new Float32Array(W * H);
  for (const l of mirrored) {
    const cx = l.x + l.z, cy = l.y + l.z;
    const across = Math.max(0.9, l.width * 0.35), along = 2.5 + l.z * 0.45;
    const r = Math.max(across, along) * 1.6;
    const i0 = Math.max(0, Math.floor((cx - r - x0) / CELL)), i1 = Math.min(W - 1, Math.ceil((cx + r - x0) / CELL));
    const j0 = Math.max(0, Math.floor((cy - r - y0) / CELL)), j1 = Math.min(H - 1, Math.ceil((cy + r - y0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ox = x0 + i * CELL - cx, oy = y0 + j * CELL - cy;
      // (Down the screen is along (1, 1) on the ground; across it, along (1, -1).)
      const a = (ox + oy) * Math.SQRT1_2, c = (ox - oy) * Math.SQRT1_2;
      glow[j * W + i] += l.strength * Math.exp(-(c * c) / (across * across) - (a * a) / (along * along));
    }
  }
  for (let i = 0; i < W * H; i++) data[i * 2 + 1] = Math.min(255, Math.round(Math.min(1, glow[i]) * 255));

  const texture = new DataTexture(data, W, H, RGFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return { texture, x: x0, y: y0, w: W * CELL, h: H * CELL };
}

// (The shader's parts. `uGlow[lamp]` is lit only by night: it tells the water which it is.)
const WATER_PARS = `
uniform float uClock;
uniform sampler2D uSeaMap;
uniform vec4 uSeaMapAt;
varying vec2 vSea;
// The waves: height, and its slope along x and y (the world's), at a point.
vec3 seaWaves( vec2 p, float t ) {
  p += 1.6 * sin( p.yx * vec2( 0.031, 0.027 ) + t * 0.13 );
  vec3 s = vec3( 0.0 );
  vec2 k; float ph;
  k = vec2( 0.21, 0.09 ); ph = dot( k, p ) + t * 1.05; s += vec3( sin( ph ), k * cos( ph ) ) * 0.50;
  k = vec2( -0.07, 0.24 ); ph = dot( k, p ) + t * 1.31; s += vec3( sin( ph ), k * cos( ph ) ) * 0.38;
  k = vec2( 0.37, -0.29 ); ph = dot( k, p ) - t * 1.73; s += vec3( sin( ph ), k * cos( ph ) ) * 0.22;
  k = vec2( 0.61, 0.47 ); ph = dot( k, p ) + t * 2.30; s += vec3( sin( ph ), k * cos( ph ) ) * 0.12;
  k = vec2( -0.83, 0.71 ); ph = dot( k, p ) - t * 2.90; s += vec3( sin( ph ), k * cos( ph ) ) * 0.07;
  return s;
}
float seaHash( vec2 c ) { return fract( sin( dot( c, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float seaNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( seaHash( i ), seaHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( seaHash( i + vec2( 0.0, 1.0 ) ), seaHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;
const WATER_COLOUR = `
  float seaNight = clamp( dot( uGlow[ ${M.lamp} ], vec3( 0.3 ) ), 0.0, 1.0 );
  vec2 seaUv = ( vSea - uSeaMapAt.xy ) * uSeaMapAt.zw;
  vec2 seaMap = texture2D( uSeaMap, seaUv ).rg;
  float seaShore = max( 0.0, seaMap.r * ${(REACH + BEHIND).toFixed(1)} - ${BEHIND.toFixed(1)} );
  vec3 seaW = seaWaves( vSea, uClock );
  // Deeper in colour away from the shore, lighter and greener near it, a little lighter on the crests.
  float shallow = 1.0 - smoothstep( 0.0, 10.0, seaShore );
  diffuseColor.rgb *= mix( 1.0, 0.8, smoothstep( 3.0, ${REACH.toFixed(1)}, seaShore ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.80, 0.93, 0.90 ), diffuseColor.rgb * 1.9 + vec3( 0.02, 0.05, 0.05 ), seaNight ), shallow * 0.32 );
  diffuseColor.rgb *= 1.0 + 0.045 * seaW.x;
  // The sky in it: soft lighter patches, as of clouds mirrored, drifting slowly.
  float sky = seaNoise( vSea * 0.014 + vec2( uClock * 0.006, 0.0 ) ) * 0.65 + seaNoise( vSea * 0.037 - vec2( 0.0, uClock * 0.01 ) ) * 0.35;
  sky = smoothstep( 0.45, 0.85, sky ) * ( 1.0 - shallow );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.93, 0.97, 0.98 ), diffuseColor.rgb * 1.35 + vec3( 0.01, 0.02, 0.03 ), seaNight ), sky * 0.2 );
  // Foam lapping at the shore: a line that comes in and goes out.
  float lap = 0.7 + 0.55 * sin( uClock * 1.1 + dot( vSea, vec2( 0.045, 0.035 ) ) );
  float foam = 1.0 - smoothstep( 0.15, 0.55, abs( seaShore - lap ) );
  foam = max( foam, 1.0 - smoothstep( 0.0, 0.5, seaShore ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.97, 0.99, 0.98 ), diffuseColor.rgb * 2.2 + vec3( 0.03 ), seaNight ), foam * 0.75 );
`;
const WATER_NORMAL = `
  {
    vec3 seaN = normalize( vec3( -seaW.y * 0.16, 1.0, -seaW.z * 0.16 ) );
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
    float sparkle = near * when * step( 0.45, h ) * smoothstep( 0.1, 0.6, seaW.x );
    totalEmissiveRadiance += sparkle * mix( vec3( 1.0, 0.98, 0.92 ) * 0.9, vec3( 0.55, 0.68, 0.85 ) * 0.35, seaNight );
    // The lights mirrored by night, broken by the waves into streaks across the screen.
    // (Short dashes across the screen, scattered: the noise is drawn out across it, and squeezed down it.)
    vec2 q = vec2( ( vSea.x + vSea.y ) * 0.75, ( vSea.x - vSea.y ) * 0.09 );
    float broken = smoothstep( 0.42, 0.78, seaNoise( q + vec2( uClock * 0.6, seaW.x * 0.3 ) ) );
    totalEmissiveRadiance += seaNight * seaMap.g * broken * vec3( 1.0, 0.8, 0.5 ) * 0.6;
  }
`;
