import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { OPENING } from './introTimeline';
import { crown, honeycomb } from './sceneTextures';

// The front of a modern, aerodynamic semi, in metres, seen head-on: a smooth
// gunmetal nose (full-width fenders drawing in to the hood) with a tall
// honeycomb grille in a chrome surround, a slim
// swept headlamp each side (two projector lamps under a strip of running
// light), a silver bumper with a dark intake and a lit fog lamp in each
// corner, and behind and above it the cab: a raked dark windscreen, a visor
// with five marker lamps, and a mirror on an arm each side.
//
// It faces +z with the grille's face at z = 0, standing on the road (y = 0).
// The grille's opening is exactly OPENING (introTimeline.ts), because the
// page's window onto the website is cut to that shape.

export interface TruckFront {
  group: THREE.Group;
  // Where the lamps that glare are (the middle of each lens): two projectors
  // in each headlamp.
  lamps: THREE.Vector3[];
}

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// A frame: a rounded rectangle with a rounded hole, `rim` wide all round.
function frame(w: number, h: number, r: number, rim: number): THREE.Shape {
  const s = roundedRect(w + rim * 2, h + rim * 2, r + rim);
  s.holes.push(roundedRect(w, h, r));
  return s;
}

export function buildTruckFront(): TruckFront {
  const group = new THREE.Group();
  const lamps: THREE.Vector3[] = [];

  // Paint: gunmetal on the nose and cab, silver on the bumper.
  const gunmetal = new THREE.MeshPhysicalMaterial({ color: 0x20242a, metalness: 0.6, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.16, envMapIntensity: 0.45 });
  const silver = new THREE.MeshPhysicalMaterial({ color: 0x565c64, metalness: 0.65, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.14, envMapIntensity: 0.5 });
  // The big panels get a curve to their shading (sceneTextures' crown): the
  // map is laid over each panel from edge to edge, given where the panel is.
  const curved = (base: THREE.MeshPhysicalMaterial, left: number, bottom: number, width: number, height: number) => {
    const m = base.clone();
    const map = crown();
    map.repeat.set(1 / width, 1 / height);
    map.offset.set(-left / width, -bottom / height);
    m.normalMap = map;
    return m;
  };
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd4da, metalness: 1, roughness: 0.14, envMapIntensity: 0.75 });
  // The cab stands back in the dark, and takes less of the light.
  const roof = new THREE.MeshPhysicalMaterial({ color: 0x1a1d22, metalness: 0.5, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x08090b, metalness: 0.6, roughness: 0.5 });
  const gloss = new THREE.MeshPhysicalMaterial({ color: 0x050608, metalness: 0.9, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x06090e, metalness: 0.95, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.6 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.92 });
  // Lit: these burn at full brightness whatever the light around them.
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const running = new THREE.MeshBasicMaterial({ color: 0xdcebff, toneMapped: false });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffa436, toneMapped: false });
  const lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2.2, depthWrite: false });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, round = 0, parent: THREE.Object3D = group) =>
    add(round > 0 ? new RoundedBoxGeometry(w, h, d, 5, round) : new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const extrude = (shape: THREE.Shape, depth: number, bevel = 0.008) =>
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 20 });

  // — the nose: fenders the full width of the truck, drawing in at the
  //   shoulders to a narrower hood, with every edge rounded off —
  const nose = new THREE.Shape();
  nose.moveTo(-1.23, 0.74);
  nose.lineTo(1.23, 0.74);
  nose.lineTo(1.23, 1.5);
  nose.quadraticCurveTo(1.23, 1.74, 1.08, 1.82);
  nose.lineTo(0.99, 1.95);
  nose.quadraticCurveTo(0.95, 2.05, 0.8, 2.05);
  nose.lineTo(-0.8, 2.05);
  nose.quadraticCurveTo(-0.95, 2.05, -0.99, 1.95);
  nose.lineTo(-1.08, 1.82);
  nose.quadraticCurveTo(-1.23, 1.74, -1.23, 1.5);
  nose.closePath();
  add(new THREE.ExtrudeGeometry(nose, { depth: 1.4, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 6, curveSegments: 24 }), curved(gunmetal, -1.23, 0.74, 2.46, 1.31), 0, 0, -1.46);
  // The hood, rising from the top of the nose back to the foot of the
  // windscreen.
  const hood = box(1.74, 0.08, 1.3, gunmetal, 0, 2.14, -0.68, 0.03);
  hood.rotation.x = 0.2;

  // — the grille: honeycomb mesh, set back in a chrome surround —
  const { w, h, y, r } = OPENING;
  add(extrude(frame(w, h, r, 0.036), 0.05, 0.01), chrome, 0, y, -0.01);
  // A slim dark step inside the chrome, so the mesh sits in shadow.
  add(extrude(frame(w - 0.03, h - 0.03, r - 0.012, 0.03), 0.03, 0), gloss, 0, y, 0.002);
  const meshMap = honeycomb();
  meshMap.repeat.set(w / 0.16, h / 0.1388);
  const meshGeo = new THREE.ShapeGeometry(roundedRect(w + 0.02, h + 0.02, r), 20);
  // Shape geometry's texture coordinates are its own metres: stretch them
  // over the opening.
  const uv = meshGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / h + 0.5);
  add(meshGeo, new THREE.MeshStandardMaterial({ map: meshMap, metalness: 0.5, roughness: 0.5, envMapIntensity: 0.5 }), 0, y, 0.008);

  // — headlamps: a slim swept unit each side, higher at its outer end —
  const sweep = new THREE.Shape();
  sweep.moveTo(-0.26, -0.075);
  sweep.lineTo(0.25, -0.02);
  sweep.quadraticCurveTo(0.285, -0.015, 0.285, 0.03);
  sweep.lineTo(0.28, 0.095);
  sweep.quadraticCurveTo(0.275, 0.12, 0.24, 0.115);
  sweep.lineTo(-0.25, 0.045);
  sweep.quadraticCurveTo(-0.28, 0.04, -0.28, 0.005);
  sweep.lineTo(-0.28, -0.05);
  sweep.quadraticCurveTo(-0.28, -0.078, -0.26, -0.075);
  const housing = extrude(sweep, 0.03, 0.006);
  const cover = new THREE.ShapeGeometry(sweep, 12);
  const projector = new THREE.SphereGeometry(0.03, 24, 16);
  const ring = new THREE.TorusGeometry(0.037, 0.006, 10, 36);
  [-1, 1].forEach((s) => {
    const lamp = new THREE.Group();
    lamp.position.set(s * 0.94, 1.33, 0.004);
    lamp.scale.x = s;
    group.add(lamp);
    add(housing, gloss, 0, 0, 0, lamp);
    // The strip of running light along the top edge.
    const strip = box(0.5, 0.01, 0.012, running, -0.005, 0.069, 0.044, 0, lamp);
    strip.rotation.z = Math.atan2(0.07, 0.49);
    // Two projector lamps.
    [-0.13, 0.07].forEach((x) => {
      const py = -0.012 + (x + 0.13) * 0.11;
      add(projector, white, x, py, 0.03, lamp);
      add(ring, gloss, x, py, 0.045, lamp);
      lamps.push(new THREE.Vector3(s * (0.94 + x), 1.33 + py, 0.08));
    });
    add(cover, lens, 0, 0, 0.062, lamp);
  });

  // — the bumper: silver, with a dark intake across the middle and a fog
  //   lamp in a chrome-edged pocket at each corner —
  const bumper = silver.clone();
  bumper.normalMap = crown();
  box(2.5, 0.5, 0.6, bumper, 0, 0.5, -0.24, 0.12);
  add(extrude(roundedRect(1.2, 0.2, 0.06), 0.02, 0.006), dark, 0, 0.47, 0.05);
  [-0.06, 0, 0.06].forEach((dy) => box(1.14, 0.012, 0.012, gloss, 0, 0.47 + dy, 0.078));
  [-1, 1].forEach((s) => {
    add(extrude(roundedRect(0.4, 0.22, 0.06), 0.02, 0.006), dark, s * 0.94, 0.5, 0.05);
    add(extrude(frame(0.4, 0.22, 0.06, 0.01), 0.026, 0.004), gloss, s * 0.94, 0.5, 0.05);
    box(0.15, 0.02, 0.012, white, s * 0.94, 0.5, 0.082, 0.005);
  });
  // The dark air dam under it.
  box(2.3, 0.1, 0.4, dark, 0, 0.24, -0.2, 0.04);

  // — the cab, set back behind the hood: a tall rounded front, most of it
  //   a raked dark windscreen —
  add(new THREE.ExtrudeGeometry(roundedRect(2.5, 2.14, 0.42), { depth: 2.2, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 6, curveSegments: 24 }), curved(roof, -1.25, -1.07, 2.5, 2.14), 0, 2.95, -3.58);
  const pane = new THREE.Shape();
  pane.moveTo(-1.0, 0);
  pane.lineTo(1.0, 0);
  pane.quadraticCurveTo(1.07, 0, 1.065, 0.07);
  pane.lineTo(0.99, 0.9);
  pane.quadraticCurveTo(0.98, 0.98, 0.9, 0.98);
  pane.lineTo(-0.9, 0.98);
  pane.quadraticCurveTo(-0.98, 0.98, -0.99, 0.9);
  pane.lineTo(-1.065, 0.07);
  pane.quadraticCurveTo(-1.07, 0, -1.0, 0);
  const screen = add(new THREE.ShapeGeometry(pane, 12), glass, 0, 2.32, -1.02);
  screen.rotation.x = -0.26;
  // The wipers, parked at its foot.
  [-1, 1].forEach((s) => {
    box(0.74, 0.016, 0.016, dark, s * 0.5 - 0.1, 2.44, -1.04).rotation.z = 0.2;
  });
  // The cowl at the foot of the windscreen, and the visor over it with five
  // marker lamps.
  box(2.2, 0.1, 0.36, dark, 0, 2.28, -1.16, 0.03);
  box(2.36, 0.09, 0.44, dark, 0, 3.37, -1.2, 0.03);
  [-0.84, -0.42, 0, 0.42, 0.84].forEach((x) => box(0.09, 0.028, 0.02, amber, x, 3.37, -0.975, 0.008));
  // A mirror on an arm each side.
  [-1, 1].forEach((s) => {
    box(0.34, 0.03, 0.03, dark, s * 1.4, 3.06, -1.4);
    box(0.34, 0.03, 0.03, dark, s * 1.4, 2.7, -1.4);
    box(0.17, 0.46, 0.14, dark, s * 1.6, 2.88, -1.38, 0.05);
  });

  // — the front tyres, showing under the bumper's ends —
  const tyre = new THREE.CylinderGeometry(0.52, 0.52, 0.32, 44);
  tyre.rotateZ(Math.PI / 2);
  [-1, 1].forEach((s) => add(tyre, rubber, s * 1.04, 0.52, -1.1));

  return { group, lamps };
}
