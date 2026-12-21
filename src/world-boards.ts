// Tableros pintados de los mundos: se generan por código como un SVG de
// 800x800 (con sus casillas) y se convierten una sola vez en imagen, para no
// redibujar cientos de trazos cada vez que se mueve una pieza.

import { rng } from './textures';

export type BoardArt = 'abismo' | 'cosmos' | 'jardin' | 'vitral';

const f = (n: number) => n.toFixed(1);
const pt = (p: number[]) => p.map(f).join(' ');

/** Las 64 casillas; `deco` pinta encima de cada una, en un cuadro de 100x100. */
function grid(light: string, dark: string, deco: (x: number, y: number, dark: boolean, r: () => number) => string): string {
  const r = rng(5);
  let s = '';
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const d = (x + y) % 2 === 1;
      s += `<rect x="${x * 100}" y="${y * 100}" width="100" height="100" fill="${d ? dark : light}"/>`;
      s += `<svg x="${x * 100}" y="${y * 100}" width="100" height="100" viewBox="0 0 100 100">${deco(x, y, d, r)}</svg>`;
    }
  return s;
}

/** Luz que baja por el agua y plancton que brilla en las casillas oscuras. */
function abismo(light: string, dark: string): string {
  const r = rng(9);
  let waves = '';
  for (let i = 0; i < 26; i++) {
    let y = r() * 800;
    let x = -40;
    let d = `M${x} ${f(y)}`;
    while (x < 840) {
      const nx = x + 60 + r() * 70;
      const cy = y + (r() - 0.5) * 90;
      y += (r() - 0.5) * 36;
      d += `Q${f((x + nx) / 2)} ${f(cy)} ${f(nx)} ${f(y)}`;
      x = nx;
    }
    waves += `<path d="${d}" fill="none" stroke="#d8fff6" stroke-opacity="${(0.05 + r() * 0.1).toFixed(2)}" stroke-width="${f(1 + r() * 5)}"/>`;
  }
  const squares = grid(light, dark, (_x, _y, d, q) => {
    let s = '';
    for (let i = 0; d && i < 5; i++) {
      const at = `cx="${f(q() * 100)}" cy="${f(q() * 100)}"`;
      const m = 1 + q() * 2.2;
      s += `<circle ${at} r="${f(m * 3.2)}" fill="#5ff2d6" opacity=".13"/><circle ${at} r="${f(m)}" fill="#a9ffe9" opacity=".75"/>`;
    }
    return s;
  });
  const depth =
    '<linearGradient id="hondo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8fff4" stop-opacity=".16"/>' +
    '<stop offset="1" stop-color="#031a2c" stop-opacity=".3"/></linearGradient>';
  return `<defs>${depth}</defs>${squares}${waves}<rect width="800" height="800" fill="url(#hondo)"/>`;
}

/** Nebulosas, estrellas y constelaciones inventadas. */
function cosmos(light: string, dark: string): string {
  const r = rng(23);
  const defs = ['#ff7ac8', '#6f7bff', '#43e0e8', '#a45cff']
    .map((c, i) => `<radialGradient id="neb${i}"><stop offset="0" stop-color="${c}" stop-opacity=".2"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`)
    .join('');
  let sky = '';
  for (let i = 0; i < 12; i++) sky += `<circle cx="${f(r() * 800)}" cy="${f(r() * 800)}" r="${f(90 + r() * 150)}" fill="url(#neb${i % 4})"/>`;
  for (let i = 0; i < 6; i++) {
    let x = 60 + r() * 680;
    let y = 60 + r() * 680;
    const pts = [[x, y]];
    for (let j = 0; j < 4; j++) pts.push([(x += (r() - 0.5) * 190), (y += (r() - 0.5) * 190)]);
    sky += `<polyline points="${pts.map(pt).join(' ')}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.6"/>`;
    for (const [a, b] of pts) sky += `<circle cx="${f(a)}" cy="${f(b)}" r="3.4" fill="#fff" opacity=".8"/>`;
  }
  const squares = grid(light, dark, (_x, _y, d, q) => {
    let s = '';
    for (let i = 0; d && i < 9; i++) s += `<circle cx="${f(q() * 100)}" cy="${f(q() * 100)}" r="${f(0.5 + q() * 1.3)}" fill="#fff" opacity="${f(0.3 + q() * 0.6)}"/>`;
    return s;
  });
  return `<defs>${defs}</defs>${squares}${sky}`;
}

/** Una hoja por casilla, cada una hacia un lado. */
const jardin = (light: string, dark: string) =>
  grid(
    light,
    dark,
    (x, y, d) =>
      `<g transform="rotate(${(x * 90 + y * 180) % 360} 50 50)"><path d="M8 92C6 40 40 8 92 8 94 60 60 94 8 92z" fill="${d ? '#4b7646' : '#d3dba0'}"/>` +
      `<path d="M8 92 84 16M28 72V46M44 56V28M28 72h27M44 56h29M60 40h20" stroke="${d ? '#6f9d64' : '#eef0cc'}" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>`,
  );

/** Cristales de colores unidos con plomo. */
function vitral(light: string, dark: string): string {
  const darks = ['#1f5f7a', '#2a4f8f', '#5a3b86', '#7d2f5e', '#1f6b5c', '#8a4a24'];
  const lights = ['#f3e3b5', '#dcebd8', '#d5e6ef', '#f2d8d2', '#ece0f0'];
  const corners = [[0, 0], [100, 0], [100, 100], [0, 100]];
  return grid(light, dark, (x, y, d, q) => {
    const colors = d ? darks : lights;
    const base = Math.floor((x + 2 * y) / 2);
    const c = [38 + q() * 24, 38 + q() * 24];
    const edge = () => q() * 50 + 25;
    const e = [[edge(), 0], [100, edge()], [edge(), 100], [0, edge()]];
    let s = '';
    e.forEach((p, i) => {
      const shard = `M${pt(c)}L${pt(p)}L${pt(corners[(i + 1) % 4])}L${pt(e[(i + 1) % 4])}z`;
      s += `<path d="${shard}" fill="${colors[(base + (i === 2 ? 1 : 0)) % colors.length]}"/>`;
      s += `<path d="${shard}" fill="${i % 2 ? '#fff' : '#000'}" opacity="${d ? 0.1 : 0.05}"/>`;
    });
    const lead = e.map((p) => `<path d="M${pt(c)}L${pt(p)}"/>`).join('');
    return `${s}<g stroke="${d ? '#0d1216' : '#5a5548'}" stroke-width="2" opacity="${d ? 0.8 : 0.45}">${lead}</g><rect width="100" height="100" fill="none" stroke="#14191c" stroke-width="4"/>`;
  });
}

const DRAW: Record<BoardArt, (light: string, dark: string) => string> = { abismo, cosmos, jardin, vitral };

/** SVG completo del tablero pintado. */
export function boardArtSvg(art: BoardArt, light: string, dark: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 800 800">${DRAW[art](light, dark)}</svg>`;
}

const cache = new Map<BoardArt, Promise<string | null>>();

/** El tablero pintado como imagen PNG (o null si el navegador no puede). */
export function boardArtUrl(art: BoardArt, light: string, dark: string): Promise<string | null> {
  let hit = cache.get(art);
  if (!hit) {
    hit = (async () => {
      const img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(boardArtSvg(art, light, dark))}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1024;
      const g = canvas.getContext('2d');
      if (!g) return null;
      g.drawImage(img, 0, 0, 1024, 1024);
      return canvas.toDataURL('image/png');
    })().catch(() => null);
    cache.set(art, hit);
  }
  return hit;
}
