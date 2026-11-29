import * as THREE from 'three';

// Textures for the headlight scene (truckScene.ts), drawn once on a canvas:
// wet asphalt, lane paint, and the glow and streak of the lamps.
// Nothing is downloaded.

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The same speckles on every visit.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function asphalt(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g) => {
    const rnd = seeded(11);
    g.fillStyle = '#2a2a2d';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = rnd() < 0.5 ? '#5c5c62' : '#131315';
      g.globalAlpha = 0.15 + rnd() * 0.35;
      const r = rnd() * 1.6 + 0.4;
      g.fillRect(rnd() * 512, rnd() * 512, r, r);
    }
    g.globalAlpha = 1;
  });
}

// A 3 m dash and a 9 m gap, along the length of the texture.
export function dashes(): THREE.CanvasTexture {
  return canvasTexture(16, 256, (g) => {
    g.clearRect(0, 0, 16, 256);
    g.fillStyle = '#d9d6cc';
    g.fillRect(0, 0, 16, 64);
  });
}

// The round glare around a lit lamp.
export function glow(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,250,236,1)');
    r.addColorStop(0.08, 'rgba(255,244,214,0.85)');
    r.addColorStop(0.3, 'rgba(255,226,170,0.22)');
    r.addColorStop(1, 'rgba(255,210,150,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
  });
}

// The thin horizontal flare a bright lamp throws across a lens.
export function streak(): THREE.CanvasTexture {
  return canvasTexture(512, 64, (g) => {
    const r = g.createRadialGradient(256, 32, 0, 256, 32, 256);
    r.addColorStop(0, 'rgba(255,246,224,0.95)');
    r.addColorStop(0.25, 'rgba(210,225,255,0.3)');
    r.addColorStop(1, 'rgba(190,210,255,0)');
    g.fillStyle = r;
    g.save();
    g.translate(0, 32);
    g.scale(1, 0.09);
    g.translate(0, -32);
    g.fillRect(0, -400, 512, 864);
    g.restore();
  });
}
