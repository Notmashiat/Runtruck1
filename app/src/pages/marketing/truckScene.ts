import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OPENING, START, distanceAt, verticalFov } from './introTimeline';
import { asphalt, dashes, glow, shade, sky, streak } from './sceneTextures';
import { buildTruckFront } from './truckFront';

// The way into the flythrough, as a picture: just after dark, a wet road, and
// the face of a truck coming straight at the camera with its lights on. Far
// off it is a shape behind its lamps; closer, the paint, the chrome and the
// mesh of the grille catch the light; then the grille fills the frame and the
// lamps sweep out past the edges of the screen. Built with three.js: paint
// and chrome lit by a soft studio environment, the lamps' glare, the light
// they throw on the road, and their reflection in the wet asphalt.
//
// The camera rides at the height of the middle of the grille and looks
// straight ahead, so the grille's opening stays in the middle of the screen
// and introTimeline.ts can say exactly where it is.
//
// It draws only when told to (set, resize). Nothing runs on its own, so when
// the page is not being scrolled, nothing moves.

export interface TruckScene {
  // Puts the truck where it is when its approach is `t` done (0 to 1), and
  // draws.
  set(t: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

const NIGHT = 0x0b121d;

export function createTruckScene(canvas: HTMLCanvasElement): TruckScene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.background = sky();
  scene.fog = new THREE.Fog(NIGHT, 14, 130);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
  camera.position.set(0, OPENING.y, 0);
  camera.lookAt(0, OPENING.y, -50);

  // A soft studio to reflect in the chrome and the paint, and the last of
  // the daylight from above and behind the camera.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.3;
  scene.add(new THREE.HemisphereLight(0x9db4dc, 0x05070a, 0.22));
  const key = new THREE.DirectionalLight(0xc8d8ff, 0.8);
  key.position.set(-4, 7, 9);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x7f9bd0, 0.3);
  fill.position.set(5, 3, 6);
  scene.add(fill);

  // The road: wet asphalt, see-through enough to show the reflection under it.
  const roadMap = asphalt();
  roadMap.repeat.set(10, 80);
  roadMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 320),
    new THREE.MeshStandardMaterial({ color: 0x6e6e6e, map: roadMap, roughness: 0.42, metalness: 0.15, transparent: true, opacity: 0.87 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -150);
  scene.add(road);
  const line = (x: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 320), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.006, -150);
    scene.add(m);
  };
  const dashMap = dashes();
  dashMap.repeat.set(1, 320 / 12);
  dashMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
  line(-1.85, new THREE.MeshStandardMaterial({ color: 0x9a988f, map: dashMap, transparent: true, alphaTest: 0.5, roughness: 0.6 }));
  line(1.85, new THREE.MeshStandardMaterial({ color: 0x77756e, roughness: 0.6 }));

  // The truck's face.
  const truck = buildTruckFront();
  const rig = new THREE.Group();
  rig.add(truck.group);
  scene.add(rig);
  // The shadow it stands on.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 5),
    new THREE.MeshBasicMaterial({ map: shade(), transparent: true, depthWrite: false, fog: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.012, -1.4);
  rig.add(shadow);

  // Each lamp's glare, and a wide bloom and a flare across each headlamp.
  const glowMap = glow();
  const glare = new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const bloom = new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const flare = new THREE.SpriteMaterial({ map: streak(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const glares: THREE.Sprite[] = [];
  const blooms: THREE.Sprite[] = [];
  const flares: THREE.Sprite[] = [];
  truck.lamps.forEach((at, i) => {
    const g = new THREE.Sprite(glare);
    g.position.set(at.x, at.y, at.z);
    glares.push(g);
    truck.group.add(g);
    if (i % 2 === 0) {
      const mid = at.x + Math.sign(at.x) * 0.1;
      const b = new THREE.Sprite(bloom);
      b.position.set(mid, at.y, at.z + 0.01);
      const f = new THREE.Sprite(flare);
      f.position.set(mid, at.y, at.z + 0.02);
      blooms.push(b);
      flares.push(f);
      truck.group.add(b, f);
    }
  });
  // Its reflection in the wet road: the same face, upside down under it.
  const mirror = truck.group.clone(true);
  mirror.scale.y = -1;
  rig.add(mirror);
  mirror.traverse((o) => {
    if (o instanceof THREE.Sprite) {
      if (o.material === glare) glares.push(o);
      else if (o.material === bloom) blooms.push(o);
      else flares.push(o);
    }
  });
  // The light each headlamp throws on the road ahead.
  [-1, 1].forEach((s) => {
    const spot = new THREE.SpotLight(0xeaf2ff, 260, 70, 0.5, 0.9, 1.5);
    spot.position.set(s * 0.94, 1.3, 0.1);
    spot.target.position.set(s * 0.6, 0, 16);
    rig.add(spot, spot.target);
  });

  let width = 1;
  let height = 1;
  let at = 0;

  function draw() {
    const d = distanceAt(at, width, height);
    rig.position.z = -d;
    // Far away the lamps are points of light, so their glare is drawn larger
    // the further off they are; in the last few metres it eases off, so the
    // lamps themselves, the chrome and the mesh can be seen.
    const lit = THREE.MathUtils.clamp((d - 1.5) / 6, 0, 1);
    const far = d / START;
    glare.opacity = 0.55 + lit * 0.45;
    bloom.opacity = 0.14 + lit * 0.34;
    flare.opacity = 0.2 + lit * 0.4;
    glares.forEach((g) => g.scale.setScalar(0.34 + d * 0.04));
    blooms.forEach((b) => b.scale.setScalar(1.5 + d * 0.14));
    flares.forEach((f) => f.scale.set(3 + d * 0.24, 0.4 + d * 0.03, 1));
    // The studio's reflections come up as it arrives, as if under the lights
    // of a yard.
    scene.environmentIntensity = 0.3 + (1 - far) * 0.25;
    renderer.render(scene, camera);
  }

  return {
    set(t) {
      at = t;
      draw();
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setSize(width, height, false);
      camera.fov = verticalFov(width / height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
    },
    dispose() {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        mats.forEach((mat) => {
          Object.values(mat).forEach((v) => { if (v instanceof THREE.Texture) v.dispose(); });
          mat.dispose();
        });
      });
      if (scene.background instanceof THREE.Texture) scene.background.dispose();
      env.dispose();
      room.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
