// The miniature world in 3D (three.js): the same world as miniature.ts models, built once into a few meshes and
// drawn under real light, with soft shadows, a little shade where things meet the ground, and by night lit
// windows and lamps that glow.
//
// The camera looks down at the world exactly as the page's isometric drawing does (miniature.ts: iso), so
// everything laid over it on the page (the place names, the truck's label, the light on the roads) is where
// it always was: the scene is told where the page has it (`render`, with the board's place and scale) and
// frames itself to match, pixel for pixel.
//
// What moves (your truck, the traffic, the forklifts, the train...) is a Mover: the page puts it where it is
// each frame. Day and night are the palette's two themes (palette.ts); changing theme changes the colours the
// graphics card looks up and the light, and nothing has to be built again.
//
// What it costs. Almost all of the look is made once, as the world is built: the soft shade on the ground round
// everything that stands on it (a texture, baked from the boxes' footprints, see bakeGround), the ground's
// gentle unevenness (a small texture of noise), the kerbs along the roads (a few hundred plain boxes). Each
// frame the graphics card draws the world once for the sun's shadow and once for the screen; every surface
// looks up its colours in the palette, takes a grid of shadow samples (16, or 9 on a phone), and the ground
// two more texture samples for its shade and unevenness. A cloud is no geometry at all, only its shadow, worked
// out where it falls (one sample of a small texture per cloud). By night, and not on a phone, the glow of
// what is lit is a bloom pass over the picture.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, DirectionalLight, DoubleSide, Group,
  HalfFloatType, HemisphereLight, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NeutralToneMapping, Object3D, OrthographicCamera, PCFShadowMap, PMREMGenerator, RedFormat, RepeatWrapping,
  RGFormat, Scene, ShaderChunk, ShapeUtils, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderer,
  WebGLRenderTarget, type Material,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Box, Heading, Patch, Tag, World } from '../miniature';
import { Shapes } from './geometry';
import { DRAWERS } from './models';
import { plain } from './models/common';
import { MATERIAL_COUNT, M, MATERIALS, THEMES, type Theme } from './palette';
import { waterMaterial, waterTime } from './water';

// Where the page has the scene (the same numbers it places its own layers by): the board's offset on the
// stage (tx, ty, px), its scale (z), the stage's size (w, h), the drawing's origin (ox, oy: the world's iso
// coordinates are moved by these to start at 0), and the screen's pixels to the page's.
// `seconds`: the scene's own clock (what the water moves by), if the page keeps one.
export interface View3D { tx: number; ty: number; z: number; w: number; h: number; ox: number; oy: number; dpr: number; seconds?: number }

export interface Mover {
  // Where it is: on the ground at (x, y), facing `heading` (or `yaw`, radians, 0 facing +x and turning toward
  // +y), lifted by `lift`.
  place(x: number, y: number, heading: Heading | number, lift?: number): void;
  fade(opacity: number): void;
  show(on: boolean): void;
  part(name: string, on: boolean): void;
  scale(s: number): void;
  spin(angle: number): void;          // a rotor's turn, about its own facing
}
export interface MoverSpec {
  // Its model, drawn about its own centre facing +x; and parts that come and go (a forklift's load).
  draw: (out: Shapes) => void;
  parts?: Record<string, (out: Shapes) => void>;
  rotor?: { at: [number, number, number]; draw: (out: Shapes) => void };
  see?: boolean;                      // it can be seen through (smoke): drawn after the rest, soft at its edges
  shadow?: boolean;                   // it casts a shadow (default yes)
  // A cloud, `size` across as the world's model has it, `height` above the ground: it is seen only by the
  // soft shadow it casts on the world (a cloud drawn between the viewer and the world hides what matters).
  cloud?: { size: number; height: number };
}

export interface World3D {
  theme(dark: boolean): void;
  nature(k: number): void;            // how much of nature is there (0: none, behind the page's opening)
  mover(spec: MoverSpec): Mover;
  render(view: View3D): void;
  dispose(): void;
}

// The isometric drawing: screen pixels per world unit along any axis, at a zoom of 1 (miniature.ts: UNIT is 5
// px a unit along x on the screen, which is √(2/3) of a unit's true length seen from (1, 1, 1)).
const PX = 5 / Math.sqrt(2 / 3);
const RIGHT = new Vector3(1, 0, -1).normalize();
const UPC = new Vector3(-1, 2, -1).normalize();
const TOWARD = new Vector3(1, 1, 1).normalize();   // from the world toward the eye
const DIST = 2400;
// The sun comes from the left and behind, a little under 40 degrees high: shadows fall to the right and toward
// the viewer, as the page's drawing always had them, about one and a third times as long as what casts them is
// tall. (World coordinates: x, y on the ground, z up.)
const SUN = new Vector3(-0.66, 0.62, 0.46).normalize();   // (as the 3D drawing has it: x, up, y)
// The sun's own view (as its shadow camera has it): looking down SUN, with the world's up as near its up as can be.
const SUN_Z = SUN.clone();
const SUN_X = new Vector3(0, 1, 0).cross(SUN_Z).normalize();
const SUN_Y = SUN_Z.clone().cross(SUN_X).normalize();
const TILE = 128;
const HEADING_YAW: Record<Heading, number> = { x: 0, y: Math.PI / 2, '-x': Math.PI, '-y': -Math.PI / 2 };
// How many clouds' shadows the surfaces can show at once.
const CLOUD_SLOTS = 6;
// (A kerb's short straight piece round a curve: a unit box without its bottom, moved and turned into place.)
const UNIT_BOX = (() => {
  const g = new BoxGeometry(1, 1, 1);
  g.clearGroups();
  // (A box's faces in order +x, -x, +y, -y, +z, -z, six indices each: all but the bottom, -y.)
  const index = g.getIndex()!.array;
  g.setIndex([...index.slice(0, 18), ...index.slice(24)]);
  return g.toNonIndexed();
})();
const kerbPiece = new Matrix4();

interface Palette { albedo: Color[]; glow: Color[]; rough: number[] }
const paletteOf = (t: Theme): Palette => ({
  albedo: MATERIALS.map((m) => new Color(t.looks[m]?.albedo ?? '#ff00ff')),
  glow: MATERIALS.map((m) => { const l = t.looks[m]; return l?.glow ? new Color(l.glow).multiplyScalar(l.strength ?? 1) : new Color(0, 0, 0); }),
  rough: MATERIALS.map((m) => t.looks[m]?.rough ?? 0.8),
});

// A number from 0 to 1 that is always the same for the same seed and call (the world looks the same each visit).
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// A soft, lumpy cloud's shape (1 inside, fading to 0 at its edge), seen from above: a small texture, made once.
function cloudShape(): DataTexture {
  const n = 96, rand = seeded(7101), data = new Uint8Array(n * n);
  const lumps = Array.from({ length: 9 }, () => {
    const a = rand() * Math.PI * 2, d = rand() * 0.45;
    return { x: 0.5 + Math.cos(a) * d * 0.9, y: 0.5 + Math.sin(a) * d * 0.6, r: 0.13 + rand() * 0.12 };
  });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n, y = (j + 0.5) / n;
    let v = 0;
    for (const l of lumps) v += Math.exp(-((x - l.x) ** 2 + (y - l.y) ** 2) / (l.r * l.r));
    // (Nothing at the texture's own edge, so a cloud never shows a square.)
    const edge = Math.min(x, 1 - x, y, 1 - y);
    v = Math.min(1, Math.max(0, (v - 0.35) / 0.9)) * Math.min(1, edge * 8);
    data[j * n + i] = Math.round(v * v * (3 - 2 * v) * 255);
  }
  const t = new DataTexture(data, n, n, RedFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Gentle unevenness for the ground: two layers of smooth noise that tile, in a small texture made once.
function groundNoise(): DataTexture {
  const n = 128, data = new Uint8Array(n * n * 2);
  const layer = (cells: number, seed: number, channel: number) => {
    const rand = seeded(seed), g = Array.from({ length: cells * cells }, rand);
    const at = (i: number, j: number) => g[((j + cells) % cells) * cells + ((i + cells) % cells)];
    const s = (t: number) => t * t * (3 - 2 * t);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i / n) * cells, y = (j / n) * cells, x0 = Math.floor(x), y0 = Math.floor(y), fx = s(x - x0), fy = s(y - y0);
      const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      data[(j * n + i) * 2 + channel] = Math.round(v * 255);
    }
  };
  layer(6, 311, 0);
  layer(12, 977, 1);
  const t = new DataTexture(data, n, n, RGFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// The soft shade on the ground round the foot of everything that stands on it, as a texture laid over the whole
// ground, made once: red for what is built, green for what grows (which the page's opening hides, its shade with
// it). Each footprint is stamped already soft, its shade fading out with the distance from its edge, the wider
// the taller it is; where two meet, the deeper wins. (Only the cells near something are touched, so it costs
// little however big the texture.) `rect` maps the world's (x, y) to the texture: (x0, y0, 1/span, 1/span).
function bakeGround(world: World, things: Map<Tag, Box[]>, loose: Box[], n: number): { tex: DataTexture; rect: Vector4 } {
  const xs = world.ground.map((p) => p[0]), ys = world.ground.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
  const cell = span / n;
  const data = new Uint8Array(n * n * 2);
  // A rectangle (a disc, if `round`) from (ax, ay) to (bx, by), its shade `v` (0..1) inside, fading to nothing
  // `soft` units beyond its edge, into `channel` (0 built, 1 grown).
  const stamp = (channel: number, ax: number, ay: number, bx: number, by: number, v: number, soft: number, round = false) => {
    const cx = (ax + bx) / 2, cy = (ay + by) / 2, rr = (bx - ax) / 2;
    // (Never in the texture's outermost texels: past its edge, where the ground goes on, they are what is seen.)
    const i0 = Math.max(1, Math.floor((ax - soft - x0) / cell)), i1 = Math.min(n - 2, Math.ceil((bx + soft - x0) / cell));
    const j0 = Math.max(1, Math.floor((ay - soft - y0) / cell)), j1 = Math.min(n - 2, Math.ceil((by + soft - y0) / cell));
    const top = v * 255;
    for (let j = j0; j <= j1; j++) {
      const py = y0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell;
        let d: number;
        if (round) d = Math.max(0, Math.hypot(px - cx, py - cy) - rr);
        else { const dx = Math.max(ax - px, 0, px - bx), dy = Math.max(ay - py, 0, py - by); d = Math.sqrt(dx * dx + dy * dy); }
        if (d >= soft) continue;
        const t = 1 - d / soft;
        const k = (j * n + i) * 2 + channel, val = top * t * t;
        if (data[k] < val) data[k] = val;
      }
    }
  };
  // What stands on the ground (not on a roof or a hill): the taller, the deeper and wider the shade at its foot.
  const foot = (b: Box) => {
    if (b.z > 0.3 || b.mat === 'beam') return;
    const v = Math.min(1, 0.35 + b.h / 10), soft = Math.min(5, 1.4 + b.h * 0.12);
    stamp(b.nature ? 1 : 0, b.x, b.y, b.x + b.w, b.y + b.d, v, soft);
  };
  for (const [tag, boxes] of things) {
    if (tag.kind === 'tree' || tag.kind === 'pine' || tag.kind === 'orchard') {
      // (Under a tree, the shade of its crown, soft and round.)
      if ((tag.z ?? 0) > 0.3) continue;
      const r = Math.max(...boxes.map((b) => Math.max(b.w, b.d))) * 0.5;
      stamp(1, tag.x - r * 0.45, tag.y - r * 0.45, tag.x + r * 0.45, tag.y + r * 0.45, 0.55, r * 0.75, true);
    } else boxes.forEach(foot);
  }
  loose.forEach(foot);
  const tex = new DataTexture(data, n, n, RGFormat, UnsignedByteType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return { tex, rect: new Vector4(x0, y0, 1 / span, 1 / span) };
}

// The kerbs along the roads: a low edge of pale stone just outside every edge of the asphalt, left open where
// another road or a yard meets it. (Roads are rectangles along x or y; an edge's kerb is what is left of it
// once every stretch with asphalt or a yard beyond it is taken out.) Round a curved piece of road (a bend's
// outside, a junction's corner) the kerb follows its curve (`kerb`), and the straight kerbs stop where it begins
// (`cut`); a curved kerb is laid in short straight pieces, `along`, from (ax, ay) to (bx, by).
function kerbs(flats: Patch[], out: (x: number, y: number, w: number, d: number) => void, along: (ax: number, ay: number, bx: number, by: number) => void) {
  type R = [number, number, number, number];
  const bounds = (p: Patch): R => {
    const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const roads = flats.filter((p) => p.kind === 'asphalt' && p.points.length === 4 && !p.cut).map(bounds);
  const yards = flats.filter((p) => p.kind === 'plaza').map(bounds);
  const curved = flats.filter((p) => p.kind === 'asphalt' && p.cut);
  const cuts = curved.map((p) => p.cut!);
  const open = [...roads, ...yards, ...cuts];
  const K = 0.7;
  roads.forEach((r, ri) => {
    // Each edge: the line it lies on, which way is out, and its run along the other axis.
    for (const [alongX, at, out1] of [[true, r[1], -1], [true, r[3], 1], [false, r[0], -1], [false, r[2], 1]] as const) {
      const lo = alongX ? r[0] : r[1], hi = alongX ? r[2] : r[3];
      let runs: [number, number][] = [[lo, hi]];
      // (What lies just beyond the edge, across its whole kerb.)
      const beyond = at + out1 * K * 0.5;
      open.forEach((o, oi) => {
        if (oi === ri) return;
        const [a0, b0, a1, b1] = alongX ? [o[1], o[0], o[3], o[2]] : [o[0], o[1], o[2], o[3]];
        if (!(beyond > a0 - 0.6 && beyond < a1 + 0.6)) return;
        runs = runs.flatMap(([s, e]): [number, number][] => (b1 <= s || b0 >= e ? [[s, e]] : [...(b0 > s ? [[s, b0] as [number, number]] : []), ...(b1 < e ? [[b1, e] as [number, number]] : [])]));
      });
      // (An end that meets a curved kerb is not carried round a corner.)
      const meets = (v: number) => cuts.some((c) => {
        const [a0, b0, a1, b1] = alongX ? [c[1], c[0], c[3], c[2]] : [c[0], c[1], c[2], c[3]];
        return beyond > a0 - 0.6 && beyond < a1 + 0.6 && v >= b0 - 0.01 && v <= b1 + 0.01;
      });
      for (const [s0, e0] of runs) {
        // (Round an outer corner, the kerb goes on to meet the other edge's.)
        const s = s0 === lo && !meets(s0) ? s0 - K : s0, e = e0 === hi && !meets(e0) ? e0 + K : e0;
        if (e - s < 1.2) continue;
        const across = out1 > 0 ? at : at - K;
        // (In pieces, so that each sits in its own tile of the world.)
        for (let p = s; p < e; p += 60) {
          const q = Math.min(e, p + 60);
          if (alongX) out(p, across, q - p, K); else out(across, p, K, q - p);
        }
      }
    }
  });
  // The curved kerbs, but not across a yard (where the yard meets the road, there is no kerb).
  for (const p of curved) {
    const line = p.kerb ?? [];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (yards.some(([x0, y0, x1, y1]) => mx > x0 && mx < x1 && my > y0 && my < y1)) continue;
      along(ax, ay, bx, by);
    }
  }
}

export function createWorld3D(canvas: HTMLCanvasElement, world: World, opts: { dark: boolean; lean: boolean }): World3D | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch {
    return null;
  }
  const lean = opts.lean;
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 10, DIST * 4);
  camera.position.copy(TOWARD).multiplyScalar(DIST);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  // — the light —
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  const hemi = new HemisphereLight('#ffffff', '#e0d8c8', 1);
  scene.add(hemi);
  const sun = new DirectionalLight('#ffffff', 2);
  sun.castShadow = true;
  const MAP = lean ? 1024 : 2048;
  sun.shadow.mapSize.set(MAP, MAP);
  // (The spacing of the shadow's grid of samples, in its own pixels: see softShadows.)
  sun.shadow.radius = lean ? 1.1 : 1.0;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  // — the palette, shared by every surface —
  const day = paletteOf(THEMES.day), night = paletteOf(THEMES.night);
  const clouds = Array.from({ length: CLOUD_SLOTS }, () => new Vector4(0, 0, 0, 0));
  const shared = {
    uAlbedo: { value: day.albedo.map((c) => c.clone()) },
    uGlow: { value: day.glow.map((c) => c.clone()) },
    uRough: { value: [...day.rough] },
    uAo: { value: new Vector2(0.62, 3.2) },
    uCloud: { value: clouds },
    uCloudShade: { value: 0 },
    uCloudMap: { value: cloudShape() },
  };
  // The ground's own: its shade round what stands on it, its unevenness, and how much of nature is shown.
  const groundShared = {
    uAoMap: { value: null as DataTexture | null },
    uAoRect: { value: new Vector4() },
    uNoise: { value: groundNoise() },
    uContact: { value: new Vector2(0.5, 0.4) },
    uNature: { value: 1 },
  };
  // (Material numbers the shaders single out, by name, so that the palette's order can grow.)
  const defines = (['glass', 'window', 'wheat', 'soil', 'pasture', 'grass', 'asphalt', 'tarmac2', 'lane', 'ground', 'plaza', 'sand'] as const)
    .map((k) => `#define MAT_${k.toUpperCase()} ${M[k]}`).join('\n');
  // The sun's shadow, sampled on a grid (4 by 4, or 3 by 3 on a phone), each sample filtered by the graphics
  // card: a soft edge with no grain, the same at every pixel. (three.js's own turns its few samples about at
  // random from pixel to pixel, which shows as a fine noise in a wide soft edge.)
  const softShadows = ShaderChunk.shadowmap_pars_fragment.replace(
    /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;[\s\S]*?\) \* 0\.2;/,
    `shadow = 0.0;
				for ( int i = 0; i < SHADOW_TAPS; i ++ ) for ( int j = 0; j < SHADOW_TAPS; j ++ ) {
					vec2 o = ( vec2( float( i ), float( j ) ) - 0.5 * float( SHADOW_TAPS - 1 ) ) * radius;
					shadow += texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z ) );
				}
				shadow /= float( SHADOW_TAPS * SHADOW_TAPS );`,
  );

  const surfaces: MeshStandardMaterial[] = [];
  const glowMats: MeshBasicMaterial[] = [];
  type Surface = MeshStandardMaterial & { userData: { fade: { value: number } } };
  // Every surface of the world: its colour, roughness and glow looked up in the palette by its material's number.
  // `ground`: the ground and what lies on it (its shade, unevenness, a field's rows); `see`: smoke, soft at its edges.
  const surface = (fade = 1, kind: 'solid' | 'ground' | 'see' = 'solid'): Surface => {
    const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 }) as Surface;
    m.userData.fade = { value: fade };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared, { uFade: m.userData.fade }, kind === 'ground' ? groundShared : {});
      const head = `${defines}\n#define SHADOW_TAPS ${lean ? 3 : 4}\n#define CLOUD_SLOTS ${CLOUD_SLOTS}\n${kind === 'ground' ? '#define GROUND\n' : ''}${kind === 'see' ? '#define SEE\n' : ''}`;
      sh.vertexShader = `${head}attribute float mat;\nvarying float vMat;\nvarying vec3 vWorld;\nvarying vec3 vNormalW;\n#ifdef GROUND\nattribute float row;\nvarying float vRow;\n#endif\n${sh.vertexShader}`.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
  vMat = mat;
  vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vNormalW = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz );
  #ifdef GROUND
  vRow = row;
  #endif`,
      );
      sh.fragmentShader = `${head}uniform vec3 uAlbedo[${MATERIAL_COUNT}];
uniform vec3 uGlow[${MATERIAL_COUNT}];
uniform float uRough[${MATERIAL_COUNT}];
uniform vec2 uAo;
uniform float uFade;
uniform vec4 uCloud[ CLOUD_SLOTS ];
uniform float uCloudShade;
uniform sampler2D uCloudMap;
varying float vMat;
varying vec3 vWorld;
varying vec3 vNormalW;
#ifdef GROUND
uniform sampler2D uAoMap;
uniform vec4 uAoRect;
uniform sampler2D uNoise;
uniform vec2 uContact;
uniform float uNature;
varying float vRow;
#endif
// How much of the sun reaches a point for the clouds overhead (1: all of it).
float cloudLight( vec2 p ) {
  float c = 0.0;
  for ( int i = 0; i < CLOUD_SLOTS; i ++ ) {
    vec4 k = uCloud[ i ];
    if ( k.z == 0.0 ) continue;
    vec2 uv = ( p - k.xy ) / k.zw * 0.5 + 0.5;
    if ( uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 ) c = max( c, texture2D( uCloudMap, uv ).r );
  }
  return 1.0 - uCloudShade * c;
}
${sh.fragmentShader}`
        .replace('#include <shadowmap_pars_fragment>', softShadows)
        .replace('#include <color_fragment>', `#include <color_fragment>
  int mi = int( vMat + 0.5 );
  diffuseColor.rgb *= uAlbedo[ mi ];
  // (Walls are a little darker near the ground, as where light cannot reach under a wall's foot.)
  float footShade = mix( uAo.x, 1.0, smoothstep( 0.0, uAo.y, vWorld.y ) );
  diffuseColor.rgb *= mix( 1.0, footShade, 1.0 - abs( vNormalW.y ) );
  float groundShade = 1.0;
  #ifdef GROUND
  {
    // The ground is never quite one colour: broad, faint patches, stronger on grass and fields.
    float n = texture2D( uNoise, vWorld.xz / 260.0 ).r * 0.62 + texture2D( uNoise, vWorld.xz / 70.0 ).g * 0.38 - 0.5;
    float vary = mi == MAT_PASTURE || mi == MAT_GRASS ? 0.16 : mi == MAT_WHEAT || mi == MAT_SOIL ? 0.1 : mi == MAT_GROUND ? 0.09 : mi == MAT_LANE ? 0.0 : 0.05;
    diffuseColor.rgb *= 1.0 + n * vary;
    // (Grass, and the open ground, greener in places and drier in others.)
    if ( mi == MAT_PASTURE || mi == MAT_GRASS || mi == MAT_GROUND ) diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.04, 1.02, 0.9 ), clamp( n * 2.0 + 0.5, 0.0, 1.0 ) );
    // Paving in slabs, a fine joint between them every six units; asphalt with a fine grain. (Both fade out where
    // they would be finer than the pixels.)
    if ( mi == MAT_PLAZA ) {
      vec2 c = vWorld.xz / 6.0, w = fwidth( c );
      vec2 j = smoothstep( w * 1.5, vec2( 0.0 ), abs( fract( c + 0.5 ) - 0.5 ) ) * ( 1.0 - smoothstep( vec2( 0.08 ), vec2( 0.2 ), w ) );
      diffuseColor.rgb *= 1.0 - 0.07 * max( j.x, j.y );
    }
    if ( mi == MAT_ASPHALT || mi == MAT_TARMAC2 ) {
      float g = texture2D( uNoise, vWorld.xz / 23.0 ).g - 0.5, w = length( fwidth( vWorld.xz ) );
      diffuseColor.rgb *= 1.0 + g * 0.09 * ( 1.0 - smoothstep( 0.25, 0.6, w ) );
    }
    // A field's rows, a furrow every 1.5 units (fading out where they would be finer than the pixels).
    if ( vRow > 0.5 ) {
      float c = ( vRow < 1.5 ? vWorld.z : vWorld.x ) / 1.5;
      float w = fwidth( c );
      float f = abs( fract( c ) - 0.5 ) * 2.0;
      diffuseColor.rgb *= 1.0 - 0.2 * smoothstep( 0.45 - w, 0.85 + w, f ) * ( 1.0 - smoothstep( 0.25, 0.5, w ) );
    }
    // The soft shade round the foot of what stands here.
    vec2 occ = texture2D( uAoMap, ( vWorld.xz - uAoRect.xy ) * uAoRect.zw ).rg;
    groundShade = 1.0 - min( 0.85, occ.r * uContact.x + occ.g * uContact.y * uNature );
  }
  #endif
  diffuseColor.a *= uFade;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uRough[ mi ];')
        .replace('#include <emissivemap_fragment>', `vec3 glow = uGlow[ mi ];
  #ifndef GROUND
  // Lit windows are not all alike: window by window (cells about the size of one), some brighter, some dimmer,
  // a few dark, a few in a cooler light.
  if ( ( mi == MAT_GLASS || mi == MAT_WINDOW ) && glow.r + glow.g + glow.b > 0.0 ) {
    vec3 cell = floor( ( vWorld - vNormalW * 0.1 ) / vec3( 2.4, 2.8, 2.4 ) );
    float h = fract( sin( dot( cell, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
    float h2 = fract( h * 17.31 + 0.13 );
    glow *= ( h < 0.14 ? 0.08 : 0.6 + 0.6 * h2 ) * ( h2 > 0.86 ? vec3( 0.86, 0.98, 1.16 ) : vec3( 1.0 ) );
  }
  #endif
  totalEmissiveRadiance = glow;
  #ifdef SEE
  // (Smoke thins out toward its edges, as seen.)
  diffuseColor.a *= smoothstep( 0.0, 0.8, abs( normal.z ) );
  #endif`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  // Clouds take some of the sun; the shade at the foot of things takes from the light all round and a little
  // from the sun's.
  float sunLeft = uCloudShade > 0.0 ? cloudLight( vWorld.xz ) : 1.0;
  reflectedLight.directDiffuse *= sunLeft * mix( 1.0, groundShade, 0.6 );
  reflectedLight.directSpecular *= sunLeft * groundShade;
  reflectedLight.indirectDiffuse *= groundShade;
  reflectedLight.indirectSpecular *= groundShade;`);
    };
    m.customProgramCacheKey = () => `kyngpyn-${kind}`;
    surfaces.push(m);
    return m;
  };

  // — the world, built once —
  const built = surface(), wild = surface();
  const statics = new Group();
  scene.add(statics);
  const natureMeshes: Mesh[] = [];
  {
    // Each thing is drawn by its kind's drawer, from all its boxes together; anything else box by box. The world
    // is cut into tiles, so that only what is on screen is drawn.
    const things = new Map<Tag, Box[]>();
    const loose: Box[] = [];
    for (const b of world.boxes) {
      if (b.tag) { const list = things.get(b.tag); if (list) list.push(b); else things.set(b.tag, [b]); } else loose.push(b);
    }
    const tiles = new Map<string, { built: Shapes; wild: Shapes }>();
    const tileOf = (x: number, y: number) => {
      const key = `${Math.floor(x / TILE)}|${Math.floor(y / TILE)}`;
      let t = tiles.get(key);
      if (!t) { t = { built: new Shapes(), wild: new Shapes() }; tiles.set(key, t); }
      return t;
    };
    const glows = new Shapes();
    for (const [tag, boxes] of things) {
      const t = tileOf(tag.x, tag.y);
      const out = boxes[0].nature ? t.wild : t.built;
      const draw = DRAWERS[tag.kind];
      if (draw) draw(tag, boxes, out);
      else boxes.forEach((b) => (b.mat === 'beam' ? plain(b, glows, 0) : plain(b, out)));
    }
    for (const b of loose) {
      const t = tileOf(b.x + b.w / 2, b.y + b.d / 2);
      if (b.mat === 'beam') plain(b, glows, 0);
      else plain(b, b.nature ? t.wild : t.built);
    }
    kerbs(world.flats, (x, y, w, d) => tileOf(x + w / 2, y + d / 2).built.box(x, y, 0, w, d, 0.32, 'kerb'), (ax, ay, bx, by) => {
      // (A short straight piece from a to b, a hair longer, so that pieces meet without a gap round the curve.)
      const len = Math.hypot(bx - ax, by - ay) + 0.12;
      kerbPiece.makeRotationY(-Math.atan2(by - ay, bx - ax)).scale(new Vector3(len, 0.32, 0.7)).setPosition((ax + bx) / 2, 0.16, (ay + by) / 2);
      tileOf((ax + bx) / 2, (ay + by) / 2).built.add(UNIT_BOX, kerbPiece, 'kerb');
    });
    for (const t of tiles.values()) {
      for (const [shapes, mat, isWild] of [[t.built, built, false], [t.wild, wild, true]] as const) {
        if (!shapes.size) continue;
        const mesh = new Mesh(shapes.geometry(), mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        statics.add(mesh);
        if (isWild) natureMeshes.push(mesh);
      }
    }
    const baked = bakeGround(world, things, loose, lean ? 1024 : 1536);
    groundShared.uAoMap.value = baked.tex;
    groundShared.uAoRect.value.copy(baked.rect);

    // The ground, and what lies flat on it: one geometry, each corner with its material and, on a field, which
    // way its rows run (`row`: 1 along x, 2 along y, 0 none). Each flat thing lies at its own height, as the
    // world's model has it (miniature.ts: LAYER), never in the plane of anything it overlaps.
    const pos: number[] = [], mats: number[] = [], rows: number[] = [];
    const flat = (p: { kind: string; points: [number, number, number][]; holes?: [number, number, number][][] }, into: { pos: number[]; mats: number[]; rows?: number[] }) => {
      const ring = (ps: [number, number, number][]) => {
        const v = ps.map(([x, y]) => new Vector2(x, y));
        // (An outline goes round one way, a hole the other; each corner keeps its own height.)
        return ShapeUtils.isClockWise(v) ? { v: v.reverse(), z: ps.map((q) => q[2]).reverse() } : { v, z: ps.map((q) => q[2]) };
      };
      const outer = ring(p.points);
      const holes = (p.holes ?? []).map((h) => { const r = ring(h); return { v: r.v.reverse(), z: r.z.reverse() }; });
      const tris = ShapeUtils.triangulateShape(outer.v, holes.map((h) => h.v));
      const pts = [outer, ...holes].flatMap((r) => r.v), zs = [outer, ...holes].flatMap((r) => r.z);
      let row = 0;
      if (p.kind === 'wheat' || p.kind === 'soil') {
        const xs = outer.v.map((q) => q.x), ys = outer.v.map((q) => q.y);
        row = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 1 : 2;
      }
      const mi = M[p.kind as keyof typeof M] ?? M.ground;
      for (const [a, b, c] of tris) for (const k of [a, c, b]) { into.pos.push(pts[k].x, zs[k], pts[k].y); into.mats.push(mi); into.rows?.push(row); }
    };
    const groundAt = { pos, mats, rows };
    // The ground, far bigger than anything a screen shows (so its edge is never seen), a hair under everything
    // that lies on it (by far more than the depth buffer can tell apart, even where its triangles are long and
    // thin), and never under the water, which meets it at the shores, under their sand.
    const level = (ps: [number, number][]) => ps.map(([x, y]): [number, number, number] => [x, y, -0.03]);
    flat({ kind: 'ground', points: level(world.land.outline), holes: world.land.holes.map(level) }, groundAt);
    // (A pool of light is brightest at its middle and fades to nothing at its edge: drawn as a fan from its
    // middle, its brightness given by `soft`, 1 there and 0 round the rim.)
    const pools: number[] = [], poolSoft: number[] = [];
    const water = { pos: [] as number[], mats: [] as number[] };
    for (const p of world.flats) {
      if (p.kind === 'shadow') continue;
      if (p.kind === 'water') { flat(p, water); continue; }
      if (p.kind !== 'glow') { flat(p, groundAt); continue; }
      const n = p.points.length;
      const cx = p.points.reduce((a, q) => a + q[0], 0) / n, cy = p.points.reduce((a, q) => a + q[1], 0) / n, z = p.points[0][2];
      for (let i = 0; i < n; i++) {
        const a = p.points[i], b = p.points[(i + 1) % n];
        pools.push(cx, z, cy, b[0], z, b[1], a[0], z, a[1]);
        poolSoft.push(1, 0, 0);
      }
    }
    const flatGeometry = (into: { pos: number[]; mats: number[]; rows?: number[] }) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(into.pos), 3));
      const up = new Float32Array(into.pos.length);
      for (let i = 1; i < up.length; i += 3) up[i] = 1;
      g.setAttribute('normal', new BufferAttribute(up, 3));
      g.setAttribute('mat', new BufferAttribute(new Float32Array(into.mats), 1));
      if (into.rows) g.setAttribute('row', new BufferAttribute(new Float32Array(into.rows), 1));
      g.computeBoundingSphere();
      return g;
    };
    const lights = new BufferGeometry();
    lights.setAttribute('position', new BufferAttribute(new Float32Array(pools), 3));
    lights.setAttribute('mat', new BufferAttribute(new Float32Array(poolSoft.length).fill(M.glow), 1));
    lights.setAttribute('soft', new BufferAttribute(new Float32Array(poolSoft), 1));
    const groundMesh = new Mesh(flatGeometry(groundAt), surface(1, 'ground'));
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    // The water: a surface of its own (water.ts), told where its beaches are (where the sand meets it) and what
    // stands in it (a hull, a pile, a buoy: whatever stands on the water's level, its footprint).
    if (water.pos.length) {
      const inside = (poly: [number, number, number][], x: number, y: number) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i], [xj, yj] = poly[j];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
        }
        return c;
      };
      const wet = world.flats.filter((p) => p.kind === 'water');
      const inWater = (x: number, y: number) => wet.some((p) => inside(p.points, x, y) && !(p.holes ?? []).some((h) => inside(h, x, y)));
      const afloat = world.boxes.filter((b) => Math.abs(b.z) < 0.05 && b.h > 0.4 && inWater(b.x + b.w / 2, b.y + b.d / 2))
        .map((b): [number, number, number, number] => [b.x, b.y, b.x + b.w, b.y + b.d]);
      const waterMat = waterMaterial(surface(), { afloat });
      // (And a hair farther from the eye than it is, so that what lies on its edge, a bank's sand, a causeway,
      // always wins where the two meet.)
      waterMat.polygonOffset = true;
      waterMat.polygonOffsetFactor = 1;
      waterMat.polygonOffsetUnits = 2;
      const waterMesh = new Mesh(flatGeometry(water), waterMat);
      waterMesh.receiveShadow = true;
      scene.add(waterMesh);
    }
    // Pools of light under the lamps, and the trucks' headlamps on the road: light laid on, seen only by night.
    const beams = glows.geometry();
    beams.setAttribute('soft', new BufferAttribute(new Float32Array(glows.size).fill(0.75), 1));
    for (const g of [lights, beams]) {
      if (!g.getAttribute('position').count) continue;
      const m = new Mesh(g, glowMaterial());
      m.renderOrder = 2;
      m.userData.glow = true;
      scene.add(m);
    }
  }

  // Light laid on what is under it (added, not painted over), in the colour of each surface's material's glow.
  function glowMaterial() {
    const m = new MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared);
      sh.vertexShader = `attribute float mat;\nattribute float soft;\nvarying float vMat;\nvarying float vSoft;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMat = mat;\n  vSoft = soft;');
      sh.fragmentShader = `uniform vec3 uGlow[${MATERIAL_COUNT}];\nvarying float vMat;\nvarying float vSoft;\n${sh.fragmentShader}`
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= uGlow[ int( vMat + 0.5 ) ] * vSoft * vSoft;');
    };
    m.customProgramCacheKey = () => 'kyngpyn-glow';
    glowMats.push(m);
    return m;
  }

  // The soft shade right under something that moves (a vehicle, a person, a stack of pallets): a dark rectangle
  // the size of its footprint, fading out round its edge, that goes where it goes.
  const contacts: { mat: MeshBasicMaterial; fade: number }[] = [];
  const contactOf = (g: BufferGeometry): { mesh: Mesh; mat: MeshBasicMaterial } | null => {
    g.computeBoundingBox();
    const b = g.boundingBox;
    if (!b || b.isEmpty() || b.min.y > 1 || b.max.y - b.min.y < 0.3) return null;
    const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
    const m = Math.min(1.4, 0.25 * Math.min(w, d) + 0.35);
    const xs = [b.min.x - m * 0.6, b.min.x + m * 0.4, b.max.x - m * 0.4, b.max.x + m * 0.6];
    const zs = [b.min.z - m * 0.6, b.min.z + m * 0.4, b.max.z - m * 0.4, b.max.z + m * 0.6];
    const pos: number[] = [], col: number[] = [];
    const corner = (i: number, j: number) => { pos.push(xs[i], 0.16, zs[j]); col.push(0, 0, 0, i > 0 && i < 3 && j > 0 && j < 3 ? 1 : 0); };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { corner(i, j); corner(i, j + 1); corner(i + 1, j + 1); corner(i, j); corner(i + 1, j + 1); corner(i + 1, j); }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
    const mat = new MeshBasicMaterial({ color: '#000000', vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
    const mesh = new Mesh(geo, mat);
    mesh.renderOrder = 1;
    return { mesh, mat };
  };

  // — what moves —
  const movers: Group[] = [];
  const cloudMovers: { g: Group; size: number; height: number; opacity: () => number }[] = [];
  const mover = (spec: MoverSpec): Mover => {
    const g = new Group();
    const mat = surface(1, spec.see ? 'see' : 'solid');
    const meshOf = (draw: (out: Shapes) => void) => {
      const s = new Shapes();
      draw(s);
      const mesh = new Mesh(s.geometry(), mat);
      mesh.castShadow = spec.shadow !== false;
      mesh.receiveShadow = !spec.see;
      return mesh;
    };
    // (A cloud has no body: only its shadow, see placeClouds.)
    const body = spec.cloud ? null : meshOf(spec.draw);
    if (body) g.add(body);
    const contact = body && !spec.see ? contactOf(body.geometry) : null;
    const shade = contact ? { mat: contact.mat, fade: 1 } : null;
    if (contact && shade) { g.add(contact.mesh); contacts.push(shade); contact.mat.opacity = theme.contact; }
    const parts: Record<string, Object3D> = {};
    for (const [name, draw] of Object.entries(spec.parts ?? {})) { parts[name] = meshOf(draw); g.add(parts[name]); }
    let rotor: Object3D | null = null;
    if (spec.rotor) {
      const [x, y, z] = spec.rotor.at;
      const hub = new Group();
      hub.position.set(x, z, y);
      rotor = meshOf(spec.rotor.draw);
      hub.add(rotor);
      g.add(hub);
    }
    if (spec.see) { mat.transparent = true; mat.depthWrite = false; g.renderOrder = 3; }
    scene.add(g);
    movers.push(g);
    let shownOpacity = 1;
    if (spec.cloud) cloudMovers.push({ g, ...spec.cloud, opacity: () => shownOpacity });
    return {
      place(x, y, heading, lift = 0) {
        g.position.set(x, lift, y);
        g.rotation.y = -(typeof heading === 'number' ? heading : HEADING_YAW[heading]);
      },
      fade(o) {
        if (o === shownOpacity) return;
        shownOpacity = o;
        mat.userData.fade.value = o;
        if (shade) { shade.fade = o; shade.mat.opacity = theme.contact * o; }
        const through = spec.see || o < 0.999;
        if (mat.transparent !== through) { mat.transparent = through; mat.needsUpdate = true; }
        g.visible = o > 0.001;
      },
      show(on) { g.visible = on && shownOpacity > 0.001; },
      part(name, on) { if (parts[name]) parts[name].visible = on; },
      scale(s) { g.scale.setScalar(s); },
      spin(angle) { if (rotor) rotor.rotation.x = angle; },
    };
  };

  // Where each cloud's shadow falls (down the sun's rays from the cloud, onto the ground), for the surfaces.
  const placeClouds = () => {
    let k = 0;
    for (const c of cloudMovers) {
      if (k >= CLOUD_SLOTS) break;
      if (!c.g.visible) continue;
      const lift = c.height + c.g.position.y;
      const s = c.size * Math.min(1, c.opacity() / 0.8);
      clouds[k++].set(c.g.position.x - (SUN.x / SUN.y) * lift, c.g.position.z - (SUN.z / SUN.y) * lift, 62 * s, 40 * s);
    }
    for (; k < CLOUD_SLOTS; k++) clouds[k].set(0, 0, 0, 0);
  };

  // — the night's glow —
  let composer: EffectComposer | null = null, bloom: UnrealBloomPass | null = null;
  const makeComposer = () => {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new Vector2(256, 256), 0.6, 0.22, 1.05);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  };

  // — day and night —
  let theme: Theme = THEMES.day;
  const setTheme = (dark: boolean) => {
    theme = dark ? THEMES.night : THEMES.day;
    const p = dark ? night : day;
    shared.uAlbedo.value.forEach((c, i) => c.copy(p.albedo[i]));
    shared.uGlow.value.forEach((c, i) => c.copy(p.glow[i]));
    shared.uRough.value.splice(0, p.rough.length, ...p.rough);
    shared.uCloudShade.value = theme.cloudShade;
    groundShared.uContact.value.set(theme.contact, theme.contact * 0.85);
    for (const c of contacts) c.mat.opacity = theme.contact * c.fade;
    hemi.color.set(theme.sky);
    hemi.groundColor.set(theme.groundLight);
    hemi.intensity = theme.hemi;
    sun.color.set(theme.sun);
    sun.intensity = theme.sunStrength;
    sun.shadow.intensity = theme.shade;
    scene.environmentIntensity = theme.ambient;
    renderer.toneMappingExposure = theme.exposure;
    renderer.setClearColor(theme.paper);
    for (const o of scene.children) if (o.userData.glow) o.visible = dark;
    if (dark && theme.bloom > 0 && !lean && !composer) makeComposer();
    if (bloom) { bloom.strength = theme.bloom; bloom.radius = theme.bloomRadius; }
  };
  setTheme(opts.dark);

  // — nature, behind the page's opening —
  let natureNow = 1;
  const setNature = (k: number) => {
    if (k === natureNow) return;
    natureNow = k;
    wild.userData.fade.value = k;
    groundShared.uNature.value = k;
    const through = k < 0.999;
    if (wild.transparent !== through) { wild.transparent = through; wild.needsUpdate = true; }
    for (const m of natureMeshes) { m.visible = k > 0.001; m.castShadow = k > 0.5; }
  };

  // — framing the page's view —
  let size = { w: 0, h: 0, dpr: 0 };
  const centre = new Vector3(), light = new Vector3();
  const render = (view: View3D) => {
    const { w, h } = view;
    if (!w || !h) return;
    const dpr = Math.min(view.dpr, lean ? 1.5 : 2);
    if (w !== size.w || h !== size.h || dpr !== size.dpr) {
      size = { w, h, dpr };
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      composer?.setPixelRatio(dpr);
      composer?.setSize(w, h);
      bloom?.resolution.set(w / 2, h / 2);
    }
    // The page's pixel (sx, sy) is at camera coordinates ((sx - ox z - tx) / k, (oy z + ty - sy) / k).
    const k = PX * view.z;
    camera.left = (-view.ox * view.z - view.tx) / k;
    camera.right = (w - view.ox * view.z - view.tx) / k;
    camera.top = (view.oy * view.z + view.ty) / k;
    camera.bottom = (view.oy * view.z + view.ty - h) / k;
    camera.updateProjectionMatrix();

    // The sun's shadows are worked out for what is on screen (and a margin, for what stands just off it and
    // casts onto it), on a grid of whole shadow pixels so that they do not shimmer as the camera moves.
    const cx = (camera.left + camera.right) / 2, cy = (camera.top + camera.bottom) / 2;
    centre.copy(RIGHT).multiplyScalar(cx).addScaledVector(UPC, cy);
    // (Down the line of sight to the ground.)
    centre.addScaledVector(TOWARD, -centre.y / TOWARD.y);
    const span = Math.max(camera.right - camera.left, camera.top - camera.bottom) * 1.25 + 60;
    const texel = span / MAP;
    const sc = sun.shadow.camera;
    sc.left = -span / 2; sc.right = span / 2; sc.top = span / 2; sc.bottom = -span / 2;
    sc.near = 1; sc.far = 1600;
    // (Each point looks up its shadow from a little above itself, by about the width of the shadow's softening,
    // so that a surface never shades itself in fine stripes.)
    sun.shadow.normalBias = texel * (lean ? 2.2 : 2.6);
    // (Snapped: the centre moved, across the sun's view, onto the shadow's own pixel grid.)
    const lx = centre.dot(SUN_X), ly = centre.dot(SUN_Y);
    light.copy(centre).addScaledVector(SUN_X, Math.round(lx / texel) * texel - lx).addScaledVector(SUN_Y, Math.round(ly / texel) * texel - ly);
    sun.position.copy(light).addScaledVector(SUN, 700);
    sun.target.position.copy(light);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sc.updateProjectionMatrix();

    if (theme.cloudShade > 0) placeClouds();
    // (The water moves on the scene's own clock, when the page gives it: it comes to rest, and goes on, with
    // everything else.)
    waterTime(view.seconds ?? performance.now() / 1000);
    if (composer && theme.bloom > 0) composer.render();
    else renderer.render(scene, camera);
  };

  const dispose = () => {
    scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    for (const m of [...surfaces, ...glowMats, ...contacts.map((c) => c.mat)] as Material[]) m.dispose();
    shared.uCloudMap.value.dispose();
    groundShared.uNoise.value.dispose();
    groundShared.uAoMap.value?.dispose();
    scene.environment?.dispose();
    composer?.dispose();
    renderer.dispose();
  };

  return { theme: setTheme, nature: setNature, mover, render, dispose };
}

// (So M is used where models refer to materials by number.)
export { M };
