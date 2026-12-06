// The miniature world in 3D (three.js): the same world as miniature.ts models, built once into a few meshes and
// drawn under real light, with soft shadows, a little shade where walls meet the ground, and by night lit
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
import {
  AdditiveBlending, Color, DirectionalLight, DoubleSide, Group, HalfFloatType, HemisphereLight, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, OrthographicCamera, PCFShadowMap,
  PMREMGenerator, Scene, ShapeUtils, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, BufferGeometry, BufferAttribute,
  type Material,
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
export interface View3D { tx: number; ty: number; z: number; w: number; h: number; ox: number; oy: number; dpr: number }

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
  see?: boolean;                      // it can be seen through (smoke, clouds): drawn after the rest
  shadow?: boolean;                   // it casts a shadow (default yes)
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
// The sun comes from the left and behind, high: shadows fall to the right and toward the viewer, as the page's
// drawing always had them. (World coordinates: x, y on the ground, z up.)
const SUN = new Vector3(-0.66, 0.8, 0.46).normalize();   // (as the 3D drawing has it: x, up, y)
// The sun's own view (as its shadow camera has it): looking down SUN, with the world's up as near its up as can be.
const SUN_Z = SUN.clone();
const SUN_X = new Vector3(0, 1, 0).cross(SUN_Z).normalize();
const SUN_Y = SUN_Z.clone().cross(SUN_X).normalize();
const TILE = 128;
const HEADING_YAW: Record<Heading, number> = { x: 0, y: Math.PI / 2, '-x': Math.PI, '-y': -Math.PI / 2 };

interface Palette { albedo: Color[]; glow: Color[]; rough: number[] }
const paletteOf = (t: Theme): Palette => ({
  albedo: MATERIALS.map((m) => new Color(t.looks[m]?.albedo ?? '#ff00ff')),
  glow: MATERIALS.map((m) => { const l = t.looks[m]; return l?.glow ? new Color(l.glow).multiplyScalar(l.strength ?? 1) : new Color(0, 0, 0); }),
  rough: MATERIALS.map((m) => t.looks[m]?.rough ?? 0.8),
});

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
  sun.shadow.radius = lean ? 2.5 : 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // — the palette, shared by every surface —
  const day = paletteOf(THEMES.day), night = paletteOf(THEMES.night);
  const shared = {
    uAlbedo: { value: day.albedo.map((c) => c.clone()) },
    uGlow: { value: day.glow.map((c) => c.clone()) },
    uRough: { value: [...day.rough] },
    uAo: { value: new Vector2(0.62, 3.2) },
  };
  const surfaces: MeshStandardMaterial[] = [];
  const glowMats: MeshBasicMaterial[] = [];
  const surface = (fade = 1): MeshStandardMaterial & { userData: { fade: { value: number } } } => {
    const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 }) as MeshStandardMaterial & { userData: { fade: { value: number } } };
    m.userData.fade = { value: fade };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared, { uFade: m.userData.fade });
      sh.vertexShader = `attribute float mat;\nvarying float vMat;\nvarying float vY;\nvarying float vUp;\n${sh.vertexShader}`.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n  vMat = mat;\n  vec4 wp4 = modelMatrix * vec4( transformed, 1.0 );\n  vY = wp4.y;\n  vUp = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz ).y;',
      );
      sh.fragmentShader = `uniform vec3 uAlbedo[${MATERIAL_COUNT}];\nuniform vec3 uGlow[${MATERIAL_COUNT}];\nuniform float uRough[${MATERIAL_COUNT}];\nuniform vec2 uAo;\nuniform float uFade;\nvarying float vMat;\nvarying float vY;\nvarying float vUp;\n${sh.fragmentShader}`
        .replace('#include <color_fragment>', `#include <color_fragment>
  int mi = int( vMat + 0.5 );
  diffuseColor.rgb *= uAlbedo[ mi ];
  // (Walls are a little darker near the ground, as where light cannot reach under a wall's foot.)
  float footShade = mix( uAo.x, 1.0, smoothstep( 0.0, uAo.y, vY ) );
  diffuseColor.rgb *= mix( 1.0, footShade, 1.0 - abs( vUp ) );
  diffuseColor.a *= uFade;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uRough[ mi ];')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = uGlow[ mi ];');
    };
    m.customProgramCacheKey = () => 'kyngpyn-surface';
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

    // The ground, and what lies flat on it.
    const ground = new Shapes();
    const flat = (p: Patch, out: Shapes) => {
      const pts = p.points.map(([x, y]) => new Vector2(x, y));
      if (ShapeUtils.isClockWise(pts)) pts.reverse();
      const tris = ShapeUtils.triangulateShape(pts, []);
      const z = p.points[0][2];
      const pos: number[] = [];
      for (const [a, b, c] of tris) for (const k of [a, c, b]) pos.push(pts[k].x, z, pts[k].y);
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.computeVertexNormals();
      out.add(g, new Matrix4(), p.kind as never);
      g.dispose();
    };
    flat({ kind: 'ground' as never, points: world.ground.map(([x, y]) => [x, y, 0]) }, ground);
    // (A pool of light is brightest at its middle and fades to nothing at its edge: drawn as a fan from its
    // middle, its brightness given by `soft`, 1 there and 0 round the rim.)
    const pools: number[] = [], poolSoft: number[] = [];
    const water = new Shapes();
    for (const p of world.flats) {
      if (p.kind === 'shadow') continue;
      if (p.kind === 'water') { flat(p, water); continue; }
      if (p.kind !== 'glow') { flat(p, ground); continue; }
      const n = p.points.length;
      const cx = p.points.reduce((a, q) => a + q[0], 0) / n, cy = p.points.reduce((a, q) => a + q[1], 0) / n, z = p.points[0][2];
      for (let i = 0; i < n; i++) {
        const a = p.points[i], b = p.points[(i + 1) % n];
        pools.push(cx, z, cy, b[0], z, b[1], a[0], z, a[1]);
        poolSoft.push(1, 0, 0);
      }
    }
    const lights = new BufferGeometry();
    lights.setAttribute('position', new BufferAttribute(new Float32Array(pools), 3));
    lights.setAttribute('mat', new BufferAttribute(new Float32Array(poolSoft.length).fill(M.glow), 1));
    lights.setAttribute('soft', new BufferAttribute(new Float32Array(poolSoft), 1));
    const groundMesh = new Mesh(ground.geometry(), built);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    // The water: a surface of its own (water.ts).
    if (water.size) {
      const waterMesh = new Mesh(water.geometry(), waterMaterial(surface()));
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

  // — what moves —
  const movers: Group[] = [];
  const see: MeshStandardMaterial[] = [];
  const mover = (spec: MoverSpec): Mover => {
    const g = new Group();
    const mat = surface();
    const meshOf = (draw: (out: Shapes) => void) => {
      const s = new Shapes();
      draw(s);
      const mesh = new Mesh(s.geometry(), mat);
      mesh.castShadow = spec.shadow !== false;
      mesh.receiveShadow = !spec.see;
      return mesh;
    };
    g.add(meshOf(spec.draw));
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
    if (spec.see) { mat.transparent = true; mat.depthWrite = false; see.push(mat); g.renderOrder = 3; }
    scene.add(g);
    movers.push(g);
    let shownOpacity = 1;
    return {
      place(x, y, heading, lift = 0) {
        g.position.set(x, lift, y);
        g.rotation.y = -(typeof heading === 'number' ? heading : HEADING_YAW[heading]);
      },
      fade(o) {
        if (o === shownOpacity) return;
        shownOpacity = o;
        mat.userData.fade.value = o;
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

  // — the night's glow —
  let composer: EffectComposer | null = null, bloom: UnrealBloomPass | null = null;
  const makeComposer = () => {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new Vector2(256, 256), 0.6, 0.55, 0.92);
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
    if (bloom) bloom.strength = theme.bloom * 0.6;
  };
  setTheme(opts.dark);

  // — nature, behind the page's opening —
  let natureNow = 1;
  const setNature = (k: number) => {
    if (k === natureNow) return;
    natureNow = k;
    wild.userData.fade.value = k;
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
    // (Snapped: the centre moved, across the sun's view, onto the shadow's own pixel grid.)
    const lx = centre.dot(SUN_X), ly = centre.dot(SUN_Y);
    light.copy(centre).addScaledVector(SUN_X, Math.round(lx / texel) * texel - lx).addScaledVector(SUN_Y, Math.round(ly / texel) * texel - ly);
    sun.position.copy(light).addScaledVector(SUN, 700);
    sun.target.position.copy(light);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sc.updateProjectionMatrix();

    waterTime(performance.now() / 1000);
    if (composer && theme.bloom > 0) composer.render();
    else renderer.render(scene, camera);
  };

  const dispose = () => {
    scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    for (const m of [...surfaces, ...glowMats] as Material[]) m.dispose();
    scene.environment?.dispose();
    composer?.dispose();
    renderer.dispose();
  };

  return { theme: setTheme, nature: setNature, mover, render, dispose };
}

// (So M is used where models refer to materials by number.)
export { M };
