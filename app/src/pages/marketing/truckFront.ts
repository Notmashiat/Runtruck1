import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The face of a long-nose semi, in metres, and nothing behind it: a tall
// chrome grille with its bars, twin round headlamps each side (chrome bezel,
// mirrored reflector bowl, bulb and glass lens), the chrome bumper with its
// driving lamps, the nose of the hood and the fenders over the front tyres.
// What would be the cab is a black shape that keeps the dark behind it dark.
// It faces +z with the grille's face at z = 0, standing on the ground (y = 0).

export interface TruckFront {
  group: THREE.Group;
  // Where the four headlamps are (the middle of each lens).
  lamps: THREE.Vector3[];
  wheels: THREE.Object3D[];
  radius: number;
}

const R = 0.52;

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

export function buildTruckFront(): TruckFront {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const lamps: THREE.Vector3[] = [];

  const paint = new THREE.MeshPhysicalMaterial({ color: 0x6e0f18, metalness: 0.5, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.04 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, metalness: 0.5, roughness: 0.55 });
  const pitch = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.92 });
  // Lit from inside: the reflector bowl glows, the bulb burns white.
  const bowl = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1, emissive: 0xffe2ae, emissiveIntensity: 1.5, side: THREE.DoubleSide });
  const bulb = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
  const lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2.5, depthWrite: false });
  const amber = new THREE.MeshStandardMaterial({ color: 0xff9a2a, emissive: 0xff7a00, emissiveIntensity: 1.6, roughness: 0.3 });
  const driving = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d2, emissiveIntensity: 0.9, roughness: 0.2 });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, round = 0) =>
    add(round > 0 ? new RoundedBoxGeometry(w, h, d, 4, round) : new THREE.BoxGeometry(w, h, d), mat, x, y, z);

  // — the grille: a chrome surround, upright bars, cross bars, the dark behind —
  const frame = roundedRect(1.2, 1.42, 0.09);
  frame.holes.push(roundedRect(1.02, 1.24, 0.05));
  const surround = new THREE.ExtrudeGeometry(frame, { depth: 0.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 16 });
  add(surround, chrome, 0, 1.55, -0.11);
  const upright = new THREE.CylinderGeometry(0.011, 0.011, 1.24, 12);
  for (let i = 0; i < 19; i++) add(upright, chrome, -0.468 + i * 0.052, 1.55, -0.045);
  for (let i = 0; i < 5; i++) box(1.02, 0.012, 0.012, chrome, 0, 1.03 + i * 0.26, -0.065);
  box(1.04, 1.26, 0.02, dark, 0, 1.55, -0.1);
  // A chrome crown on top of the surround.
  box(0.34, 0.05, 0.14, chrome, 0, 2.285, -0.06, 0.02);

  // — hood nose and fenders, in paint —
  box(1.34, 0.9, 2.2, paint, 0, 1.75, -1.27, 0.14);
  const arch = new THREE.Shape();
  arch.moveTo(0.7, 0);
  arch.absarc(0, 0, 0.7, 0, Math.PI, false);
  arch.lineTo(-0.6, 0);
  arch.absarc(0, 0, 0.6, Math.PI, 0, true);
  arch.closePath();
  const fender = new THREE.ExtrudeGeometry(arch, { depth: 0.46, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 32 });
  [-1.25, 0.79].forEach((x) => {
    add(fender, paint, x, R, -0.95).rotation.y = Math.PI / 2;
  });

  // — headlamps: a chrome pod each side with two round lamps —
  // The reflector bowl, as a parabola spun round its axis.
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    profile.push(new THREE.Vector2(0.008 + t * 0.104, t * t * 0.075));
  }
  const bowlGeo = new THREE.LatheGeometry(profile, 40);
  bowlGeo.rotateX(Math.PI / 2);
  const bezelGeo = new THREE.TorusGeometry(0.118, 0.017, 14, 48);
  const lensGeo = new THREE.SphereGeometry(0.21, 36, 12, 0, Math.PI * 2, 0, 0.56);
  lensGeo.rotateX(Math.PI / 2);
  const bulbGeo = new THREE.SphereGeometry(0.02, 16, 12);
  [-1, 1].forEach((s) => {
    box(0.62, 0.32, 0.2, chrome, s * 0.99, 1.18, -0.2, 0.08);
    [0.86, 1.12].forEach((x) => {
      const at = new THREE.Vector3(s * x, 1.18, -0.085);
      add(bowlGeo, bowl, at.x, at.y, at.z - 0.075);
      add(bulbGeo, bulb, at.x, at.y, at.z - 0.04);
      add(bezelGeo, chrome, at.x, at.y, at.z + 0.002);
      add(lensGeo, lens, at.x, at.y, at.z - 0.178);
      lamps.push(at);
    });
    // An amber marker on the fender, and a driving lamp set into the bumper.
    box(0.2, 0.06, 0.1, amber, s * 1.0, 1.4, -0.22, 0.02);
    box(0.24, 0.1, 0.03, driving, s * 0.78, 0.66, 0.128, 0.012);
  });

  // — bumper —
  box(2.5, 0.38, 0.3, chrome, 0, 0.66, -0.03, 0.07);
  box(2.3, 0.16, 0.24, dark, 0, 0.4, -0.1);

  // — front tyres, under the fenders —
  [-1, 1].forEach((s) => {
    const w = new THREE.Group();
    w.position.set(s * 1.02, R, -0.95);
    const tyre = new THREE.CylinderGeometry(R, R, 0.3, 44);
    tyre.rotateZ(Math.PI / 2);
    add(tyre, rubber, 0, 0, 0, w);
    group.add(w);
    wheels.push(w);
  });

  // — the dark where the cab would be —
  box(2.5, 4.2, 0.1, pitch, 0, 2.1, -2.5);

  return { group, lamps, wheels, radius: R };
}
