import * as THREE from 'three';

// Textures for the truck's night scene (truckScene.ts), drawn once on a
// canvas: the evening sky, wet asphalt, lane paint, the mesh in the grille,
// and the glow and streak of the lamps. Nothing is downloaded.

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

// The sky just after dark: near black overhead, a last band of blue along
// the horizon (the middle of the picture), and the dark of the land below.
export function sky(): THREE.CanvasTexture {
  const t = canvasTexture(8, 512, (g) => {
    const fall = g.createLinearGradient(0, 0, 0, 512);
    fall.addColorStop(0, '#02030a');
    fall.addColorStop(0.3, '#060b18');
    fall.addColorStop(0.46, '#122036');
    fall.addColorStop(0.5, '#27405f');
    fall.addColorStop(0.505, '#0b121d');
    fall.addColorStop(1, '#020305');
    g.fillStyle = fall;
    g.fillRect(0, 0, 8, 512);
  });
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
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

// The grille's mesh: a honeycomb of dark wire, a glint along each strand,
// with the black showing through it. One tile holds two rows of cells.
export function honeycomb(): THREE.CanvasTexture {
  return canvasTexture(128, 111, (g) => {
    g.fillStyle = '#030304';
    g.fillRect(0, 0, 128, 111);
    const r = 37;
    const cell = (cx: number, cy: number) => {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        const x = cx + r * Math.cos(a);
        const y = cy + r * Math.sin(a);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
      g.stroke();
    };
    // Each wire: a dark edge, a body, and a highlight down its middle.
    ([['#0b0c0e', 9], ['#34383e', 5], ['#7d838c', 1.4]] as const).forEach(([colour, width]) => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      for (let row = -1; row <= 3; row++) {
        for (let col = -1; col <= 2; col++) {
          cell(col * 64 + (row % 2 ? 32 : 0), row * 55.5);
        }
      }
    });
  });
}

// A normal map that makes a flat panel catch the light like a curved one:
// across it the surface seems to turn away to each side, and a little up
// and down. Bodywork is never flat, and a flat panel reads as cardboard.
export function crown(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size * 2 - 1;
      const v = (j + 0.5) / size * 2 - 1;
      // Mostly flat in the middle, turning away faster towards the edges.
      const nx = 0.6 * u * Math.abs(u);
      const ny = 0.3 * v * Math.abs(v);
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      data.set([Math.round((nx * 0.5 + 0.5) * 255), Math.round((ny * 0.5 + 0.5) * 255), Math.round((nz * 0.5 + 0.5) * 255), 255], (j * size + i) * 4);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// The soft shadow under the truck.
export function shade(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,0.9)');
    r.addColorStop(0.55, 'rgba(0,0,0,0.6)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

// The round glare around a lit lamp.
export function glow(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,253,246,1)');
    r.addColorStop(0.08, 'rgba(246,248,255,0.85)');
    r.addColorStop(0.3, 'rgba(206,224,255,0.22)');
    r.addColorStop(1, 'rgba(170,200,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
  });
}

// The thin horizontal flare a bright lamp throws across a lens.
export function streak(): THREE.CanvasTexture {
  return canvasTexture(512, 64, (g) => {
    const r = g.createRadialGradient(256, 32, 0, 256, 32, 256);
    r.addColorStop(0, 'rgba(250,250,255,0.95)');
    r.addColorStop(0.25, 'rgba(200,220,255,0.3)');
    r.addColorStop(1, 'rgba(180,205,255,0)');
    g.fillStyle = r;
    g.save();
    g.translate(0, 32);
    g.scale(1, 0.09);
    g.translate(0, -32);
    g.fillRect(0, -400, 512, 864);
    g.restore();
  });
}
