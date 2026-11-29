import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { asphalt, dashes, glow, streak } from './sceneTextures';
import { buildTruckFront } from './truckFront';

// The landing page's opening shot: night, a wet road, and the face of a semi
// coming straight at the camera. Far off it is two points of light; closer,
// the lamps resolve into bezels, reflectors and glass, and the chrome grille
// and bumper catch the light; then it fills the frame and the lamps sweep out
// past the edges of the screen. Built with three.js: chrome and paint lit by
// a soft studio environment, the lamps' glare and beams, the light they throw
// on the road, and their reflection in the wet asphalt.
//
// It draws only when told to (setTruck, resize). Nothing runs on its own, so
// when the page is not being scrolled, nothing moves.

export interface RoadScene {
  // Puts the grille this many metres from the camera (negative is ahead of
  // it, positive is past it) and draws.
  setTruck(z: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

const EYE = 1.36;
const FAR = -140;

export function createRoadScene(canvas: HTMLCanvasElement): RoadScene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x020203);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x020203, 12, 120);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
  camera.position.set(0, EYE, 0);
  camera.lookAt(0, EYE - 0.02, -50);

  // A soft studio to reflect in the chrome and the paint, kept dim.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.32;
  scene.add(new THREE.HemisphereLight(0x8fa0c4, 0x000000, 0.12));
  const rim = new THREE.DirectionalLight(0xbfd2ff, 0.7);
  rim.position.set(-3, 6, 4);
  scene.add(rim);

  // The road: wet asphalt, see-through enough to show the reflection under it.
  const roadMap = asphalt();
  roadMap.repeat.set(10, 80);
  roadMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 320),
    new THREE.MeshStandardMaterial({ color: 0x6e6e6e, map: roadMap, roughness: 0.42, metalness: 0.15, transparent: true, opacity: 0.8 }),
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
  line(-1.85, new THREE.MeshStandardMaterial({ map: dashMap, transparent: true, alphaTest: 0.5, roughness: 0.5 }));
  line(1.85, new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.5 }));

  // The truck's face.
  const truck = buildTruckFront();
  const rig = new THREE.Group();
  rig.add(truck.group);
  scene.add(rig);

  // Each lamp's glare, and a wide bloom and a flare across each pair.
  const glowMap = glow();
  const glare = new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const bloom = new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const flare = new THREE.SpriteMaterial({ map: streak(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const glares: THREE.Sprite[] = [];
  const blooms: THREE.Sprite[] = [];
  const flares: THREE.Sprite[] = [];
  truck.lamps.forEach((at, i) => {
    const g = new THREE.Sprite(glare);
    g.position.set(at.x, at.y, at.z + 0.06);
    glares.push(g);
    truck.group.add(g);
    if (i % 2 === 0) {
      const mid = at.x + Math.sign(at.x) * 0.13;
      const b = new THREE.Sprite(bloom);
      b.position.set(mid, at.y, at.z + 0.07);
      const f = new THREE.Sprite(flare);
      f.position.set(mid, at.y, at.z + 0.08);
      blooms.push(b);
      flares.push(f);
      truck.group.add(b, f);
    }
  });
  // Its reflection in the wet road: the same face, upside down under it.
  const mirror = truck.group.clone(true);
  mirror.scale.y = -1;
  rig.add(mirror);
  const mirrorWheels = mirror.children.filter((c) => c.type === 'Group');
  mirror.traverse((o) => {
    if (o instanceof THREE.Sprite) {
      if (o.material === glare) glares.push(o);
      else if (o.material === bloom) blooms.push(o);
      else flares.push(o);
    }
  });
  // The light each pair of lamps throws on the road ahead.
  [-1, 1].forEach((s) => {
    const spot = new THREE.SpotLight(0xfff0d4, 240, 70, 0.5, 0.9, 1.5);
    spot.position.set(s * 0.99, 1.18, 0.05);
    spot.target.position.set(s * 0.6, 0, 16);
    rig.add(spot, spot.target);
  });

  let z = FAR;

  function draw() {
    rig.position.z = z;
    const turn = (z - FAR) / truck.radius;
    truck.wheels.forEach((w) => { w.rotation.x = turn; });
    mirrorWheels.forEach((w) => { w.rotation.x = turn; });
    // Far away the lamps are points of light, so their glare is drawn larger
    // the further off they are; in the last few metres it eases off, so the
    // bezels, reflectors and glass can be seen.
    const d = Math.max(0, -z);
    const lit = THREE.MathUtils.clamp((d - 1.2) / 5, 0, 1);
    glare.opacity = 0.3 + lit * 0.7;
    bloom.opacity = 0.1 + lit * 0.45;
    flare.opacity = 0.15 + lit * 0.5;
    glares.forEach((g) => g.scale.setScalar(0.7 + d * 0.03));
    blooms.forEach((b) => b.scale.setScalar(3.6 + d * 0.09));
    flares.forEach((f) => f.scale.set(6 + d * 0.16, 0.7 + d * 0.02, 1));
    renderer.render(scene, camera);
  }

  return {
    setTruck(next) {
      z = next;
      draw();
    },
    resize(width, height) {
      const aspect = width / Math.max(1, height);
      renderer.setSize(width, height, false);
      // Keep about 58° across, so the lamps leave by the sides on any screen.
      const across = THREE.MathUtils.degToRad(58);
      camera.fov = Math.min(75, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect)));
      camera.aspect = aspect;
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
      env.dispose();
      room.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
