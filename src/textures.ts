// Texturas del tablero dibujadas por código una sola vez y guardadas como
// imagen: nada que descargar y nada que recalcular en cada fotograma.
// Se pintan en gris sobre blanco y el tablero las mezcla en modo "multiply",
// así oscurecen los colores de las casillas sin cambiarlos.

export type TextureKind = 'wood' | 'stone';

const cache = new Map<TextureKind, string>();

/** Aleatorio con semilla: la textura sale igual cada vez. */
export function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function wood(g: CanvasRenderingContext2D, size: number) {
  const r = rng(7);
  for (let i = 0; i < 140; i++) {
    const y0 = r() * size;
    const amp = 3 + r() * 10;
    const freq = (0.5 + r() * 1.5) * ((2 * Math.PI) / size);
    const phase = r() * 10;
    g.strokeStyle = `rgba(70, 45, 25, ${0.05 + r() * 0.13})`;
    g.lineWidth = 0.6 + r() * 2.2;
    g.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1) * amp * 0.25;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // Algún nudo suelto.
  for (let k = 0; k < 3; k++) {
    const cx = r() * size;
    const cy = r() * size;
    for (let ring = 1; ring < 6; ring++) {
      g.strokeStyle = `rgba(70, 45, 25, ${0.18 - ring * 0.025})`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(cx, cy, ring * 5, ring * 2.2, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

function stone(g: CanvasRenderingContext2D, size: number) {
  const r = rng(11);
  for (let i = 0; i < 70; i++) {
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    const a = 0.04 + r() * 0.08;
    grad.addColorStop(0, `rgba(40, 45, 45, ${a})`);
    grad.addColorStop(1, 'rgba(40, 45, 45, 0)');
    g.save();
    g.translate(r() * size, r() * size);
    g.scale(30 + r() * 90, 20 + r() * 60);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(30, 30, 30, ${0.05 + r() * 0.2})`;
    const s = r() * 1.8 + 0.4;
    g.fillRect(r() * size, r() * size, s, s);
  }
  // Vetas finas.
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = `rgba(40, 40, 40, ${0.08 + r() * 0.1})`;
    g.lineWidth = 0.7;
    g.beginPath();
    let x = r() * size;
    let y = 0;
    g.moveTo(x, y);
    while (y < size) {
      x += (r() - 0.5) * 30;
      y += 15 + r() * 25;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

/** URL de la imagen de la textura (o null sin textura o sin canvas). */
export function textureUrl(kind: TextureKind | undefined): string | null {
  if (!kind) return null;
  const hit = cache.get(kind);
  if (hit) return hit;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  (kind === 'wood' ? wood : stone)(g, size);
  const url = canvas.toDataURL('image/png');
  cache.set(kind, url);
  return url;
}
