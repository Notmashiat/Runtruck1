// Small textures for the landing page, drawn once in the browser and handed
// to the stylesheet as CSS variables: film grain, and a "worn" mask that
// eats specks and scratches out of big type so it looks stencilled on a
// road-beaten truck. Nothing is downloaded. Where a canvas cannot be drawn
// (tests), the variables stay unset and the page just looks cleaner.

let made: Record<string, string> | null = null;

function draw(size: number, paint: (g: CanvasRenderingContext2D, size: number) => void): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return '';
  paint(g, size);
  return c.toDataURL('image/png');
}

// A pseudo-random sequence that is the same on every visit.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function landingTextures(): Record<string, string> {
  if (made) return made;
  const vars: Record<string, string> = {};
  try {
    const grain = draw(160, (g, n) => {
      const img = g.createImageData(n, n);
      const rnd = seeded(7);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(rnd() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = Math.floor(rnd() * 60);
      }
      g.putImageData(img, 0, 0);
    });
    const wear = draw(320, (g, n) => {
      const rnd = seeded(42);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, n, n);
      g.globalCompositeOperation = 'destination-out';
      // Specks and chips.
      for (let i = 0; i < 900; i++) {
        const r = rnd() < 0.92 ? rnd() * 1.6 + 0.3 : rnd() * 4 + 2;
        g.globalAlpha = 0.5 + rnd() * 0.5;
        g.beginPath();
        g.arc(rnd() * n, rnd() * n, r, 0, Math.PI * 2);
        g.fill();
      }
      // Scratches.
      g.lineCap = 'round';
      for (let i = 0; i < 40; i++) {
        const x = rnd() * n;
        const y = rnd() * n;
        const a = (rnd() - 0.5) * 0.9;
        const len = 20 + rnd() * 90;
        g.globalAlpha = 0.35 + rnd() * 0.5;
        g.lineWidth = 0.6 + rnd() * 1.4;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      }
    });
    if (grain) vars['--rd-grain'] = `url(${grain})`;
    if (wear) vars['--rd-wear'] = `url(${wear})`;
  } catch {
    // No canvas here: the page works without the textures.
  }
  made = vars;
  return vars;
}
