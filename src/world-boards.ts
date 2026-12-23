// Tableros pintados: se generan por código como un SVG de
// 800x800 (con sus casillas) y se convierten una sola vez en imagen, para no
// redibujar cientos de trazos cada vez que se mueve una pieza.

import { rng } from './textures';

export type BoardArt = 'abismo' | 'cosmos' | 'jardin' | 'vitral' | 'volcan' | 'nogal' | 'oceano' | 'marmol' | 'noche' | 'coral' | 'glaciar' | 'desierto' | 'tableta';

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

/** Un dibujo seguido para las casillas claras y otro para las oscuras. */
function twoLayers(light: string, dark: string): string {
  const squares = (d: boolean) => {
    let s = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (((x + y) % 2 === 1) === d) s += `<rect x="${x * 100}" y="${y * 100}" width="100" height="100"/>`;
    return s;
  };
  return (
    `<defs><clipPath id="claras">${squares(false)}</clipPath><clipPath id="oscuras">${squares(true)}</clipPath></defs>` +
    `<g clip-path="url(#claras)">${light}</g><g clip-path="url(#oscuras)">${dark}</g>`
  );
}

const fill = (color: string) => `<rect width="800" height="800" fill="${color}"/>`;

/** Columnas de basalto con la lava brillando entre ellas; las claras, de ceniza. */
function volcan(light: string): string {
  const r = rng(31);
  const pick = (colors: string[]) => colors[Math.floor(r() * colors.length)];
  const hex = (cx: number, cy: number, size: number) =>
    `M${[0, 1, 2, 3, 4, 5].map((i) => pt([cx + size * Math.cos((i * Math.PI) / 3), cy + size * Math.sin((i * Math.PI) / 3)])).join('L')}z`;
  const columns = (draw: (x: number, y: number) => string) => {
    const h = 29 * Math.sqrt(3);
    let s = '';
    for (let c = 0; c * 43.5 < 860; c++) for (let q = -1; q * h < 860; q++) s += draw(c * 43.5, q * h + (c % 2 ? h / 2 : 0));
    return s;
  };
  const glow =
    '<defs><radialGradient id="lava"><stop offset="0" stop-color="#ffb347"/><stop offset=".45" stop-color="#f0592a"/>' +
    '<stop offset="1" stop-color="#4a1a16"/></radialGradient></defs>';
  const pools = [[170, 610, 330], [640, 190, 300], [560, 720, 210], [90, 120, 190]]
    .map(([x, y, size]) => `<circle cx="${x}" cy="${y}" r="${size}" fill="url(#lava)" opacity=".95"/>`)
    .join('');
  const rock = columns(
    (x, y) =>
      `<path d="${hex(x, y, 26.5)}" fill="${pick(['#2b2628', '#332c2e', '#262123', '#3a3132'])}"/>` +
      `<path d="${hex(x, y - 1.5, 20)}" fill="#fff" opacity="${(0.02 + r() * 0.05).toFixed(3)}"/>`,
  );
  const ash = columns((x, y) => `<path d="${hex(x, y, 27.5)}" fill="${pick(['#d9c9b8', '#d1c0af', '#dfd1c1', light])}"/>`);
  return glow + twoLayers(fill('#b9a594') + ash, fill('#4a1a16') + pools + rock);
}

/** Marquetería: la veta cambia de sentido en cada casilla. */
const nogal = (light: string, dark: string) =>
  grid(light, dark, (_x, _y, d, q) => {
    let s = '';
    for (let i = 0; i < 9; i++) {
      const y = i * 12 + q() * 6;
      s += `<path d="M-25 ${f(y)}Q15 ${f(y + (q() - 0.5) * 14)} 50 ${f(y + (q() - 0.5) * 6)}T125 ${f(y)}" fill="none" stroke="${d ? '#6f4326' : '#cfa56c'}" stroke-width="${f(1 + q() * 2.4)}" opacity="${(0.25 + q() * 0.35).toFixed(2)}"/>`;
    }
    return `<g transform="rotate(${d ? 45 : -45} 50 50)">${s}</g><rect x="1" y="1" width="98" height="98" fill="none" stroke="#5e3820" stroke-width="1.6" opacity=".35"/>`;
  });

/** Olas dibujadas. */
function oceano(light: string, dark: string): string {
  const waves = (color: string, opacity: number) => {
    let s = '';
    for (let y = 0; y < 34; y++) s += `<path d="M${y % 2 ? -33 : 0} ${y * 25}${'q16.7-20 33.3 0t33.3 0'.repeat(14)}" fill="none" stroke="${color}" stroke-width="3" opacity="${opacity}"/>`;
    return s;
  };
  return twoLayers(fill(light) + waves('#b3c8da', 0.6), fill(dark) + waves('#8fb0cf', 0.5));
}

/** Vetas grises y doradas. */
function marmol(light: string, dark: string): string {
  const r = rng(44);
  const veins = (color: string, n: number, opacity: number) => {
    let s = '';
    for (let i = 0; i < n; i++) {
      let x = r() * 900 - 100;
      let y = -20;
      let d = `M${f(x)} ${y}`;
      while (y < 820) {
        const nx = x + (r() - 0.35) * 90;
        const ny = y + 40 + r() * 60;
        d += `Q${f(x + (r() - 0.5) * 70)} ${f((y + ny) / 2)} ${f(nx)} ${f(ny)}`;
        x = nx;
        y = ny;
      }
      s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(0.8 + r() * 3.4)}" opacity="${(opacity * (0.4 + r() * 0.6)).toFixed(2)}"/>`;
    }
    return s;
  };
  return twoLayers(
    fill(light) + veins('#a9adb0', 16, 0.5) + veins('#cfae62', 5, 0.6),
    fill(dark) + veins('#c9ced1', 16, 0.6) + veins('#d2b26a', 6, 0.7),
  );
}

/** Fases de la luna y estrellas en las oscuras. */
const noche = (light: string, dark: string) =>
  grid(light, dark, (x, y, d, q) => {
    if (!d) return '<path d="M0 100 100 0M0 50 50 0M50 100 100 50" stroke="#c9c4e2" stroke-width="2" opacity=".6"/>';
    const phase = (x + y * 3) % 5; // 0-2 lunas en fase, 3 llena, 4 solo estrellas
    const shadow = phase < 3 ? `<circle cx="${[62, 74, 36][phase]}" cy="${[44, 46, 44][phase]}" r="${[23, 24, 24][phase]}" fill="${dark}"/>` : '';
    let s = phase < 4 ? `<g opacity=".5"><circle cx="50" cy="50" r="24" fill="#8f86bd"/>${shadow}</g>` : '';
    for (let i = 0; i < 4; i++) s += `<circle cx="${f(q() * 100)}" cy="${f(q() * 100)}" r="${f(0.8 + q())}" fill="#e8e3ff" opacity=".7"/>`;
    return s;
  });

/** La piel de un coral vista de cerca: pólipos que siguen de una casilla a otra. */
function coral(light: string, dark: string): string {
  const r = rng(12);
  const polyps: [number, number, number][] = [];
  // De grandes a pequeños: cada tamaño rellena los huecos del anterior.
  for (let size = 27; size >= 8; size -= 1.4)
    for (let i = 0; i < 420; i++) {
      const x = r() * 840 - 20;
      const y = r() * 840 - 20;
      if (polyps.every((p) => (p[0] - x) ** 2 + (p[1] - y) ** 2 > (p[2] + size + 2.5) ** 2)) polyps.push([x, y, size]);
    }
  // Los que no asoman en ninguna casilla de ese color no se dibujan, y los del
  // mismo tamaño van en un solo trazo: así el SVG pesa un cuarto menos.
  const shows = ([x, y, size]: [number, number, number], tone: number) => {
    for (const cx of [x - size, x + size])
      for (const cy of [y - size, y + size]) if ((Math.floor(cx / 100) + Math.floor(cy / 100)) % 2 === tone) return true;
    return false;
  };
  const disc = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
  const skin = (tone: number, base: string, cup: string, ray: string, mouth: string) => {
    let cups = '';
    let mouths = '';
    const rays = new Map<number, string>();
    for (const p of polyps) {
      if (!shows(p, tone)) continue;
      const [x, y, size] = p;
      const n = size > 19 ? 16 : size > 12 ? 12 : 8;
      let d = '';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI + x;
        const from = size * (i % 2 ? 0.62 : 0.42);
        const to = size * 0.93;
        d += `M${f(x + Math.cos(a) * from)} ${f(y + Math.sin(a) * from)}L${f(x + Math.cos(a) * to)} ${f(y + Math.sin(a) * to)}`;
      }
      cups += disc(x, y, size);
      mouths += disc(x, y, size * 0.3);
      rays.set(size, (rays.get(size) ?? '') + d);
    }
    const strokes = [...rays].map(([size, d]) => `<path d="${d}" stroke="${ray}" stroke-width="${f(Math.max(1.4, size * 0.11))}" stroke-linecap="round"/>`);
    return `${fill(base)}<path d="${cups}" fill="${cup}"/>${strokes.join('')}<path d="${mouths}" fill="${mouth}"/>`;
  };
  return twoLayers(skin(0, light, '#f8e6dc', '#e9c3b1', '#eccab9'), skin(1, dark, '#cb7362', '#e2a08d', '#a64c3e'));
}

/** Hielo agrietado, con las grietas siguiendo de una casilla a otra; las claras, nieve barrida por el viento. */
function glaciar(light: string): string {
  const r = rng(8);
  let snow = '';
  let cracks = '';
  let bubbles = '';
  for (let i = 0; i < 150; i++) {
    const [x, y, w] = [r() * 800, r() * 800, 20 + r() * 60];
    snow += `<path d="M${f(x)} ${f(y)}q${f(w / 2)} ${f(-6 - r() * 8)} ${f(w)} 0" fill="none" stroke="#c5dde8" stroke-width="${f(1.6 + r() * 2)}" stroke-linecap="round"/>`;
  }
  for (let i = 0; i < 70; i++) {
    const [x, y, k] = [r() * 800, r() * 800, 2 + r() * 3];
    snow += `<path d="M${f(x - k)} ${f(y)}h${f(2 * k)}M${f(x)} ${f(y - k)}v${f(2 * k)}" stroke="#a9cbdb" stroke-width="1.3"/>`;
  }
  const crack = (x: number, y: number, angle: number, length: number, width: number, forks: number) => {
    let d = `M${f(x)} ${f(y)}`;
    while (length > 0) {
      const step = 16 + r() * 30;
      angle += (r() - 0.5) * 0.9;
      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
      length -= step;
      d += `L${f(x)} ${f(y)}`;
      if (forks && r() < 0.42) crack(x, y, angle + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.5), length * 0.45, width * 0.6, forks - 1);
    }
    cracks += `<path d="${d}" fill="none" stroke="#eaf7fc" stroke-width="${f(width)}" stroke-linejoin="round" opacity=".62"/>`;
  };
  for (let i = 0; i < 15; i++) crack(r() * 800, r() * 800, r() * 6.28, 520, 3.2, 2);
  for (let i = 0; i < 150; i++) {
    const size = 1.5 + r() * 4;
    bubbles += `<circle cx="${f(r() * 800)}" cy="${f(r() * 800)}" r="${f(size)}" fill="#cfeaf5" opacity=".4"/>`;
  }
  const ice =
    '<defs><linearGradient id="hielo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6ea6c2"/><stop offset=".5" stop-color="#5590b0"/><stop offset="1" stop-color="#43799c"/></linearGradient></defs>';
  return ice + twoLayers(fill(light) + snow, `${fill('url(#hielo)')}${bubbles}${cracks}`);
}

/** Barro seco cuarteado; las claras, arena rizada por el viento. */
function desierto(light: string, dark: string): string {
  const r = rng(27);
  let sand = '';
  for (let y = -20; y < 830; y += 13) {
    let d = `M-20 ${f(y + r() * 4)}`;
    for (let x = -20; x < 820; x += 80) d += `q20 ${f(-7 - r() * 6)} 40 0t40 0`;
    sand += `<path d="${d}" fill="none" stroke="${r() < 0.5 ? '#dcbd84' : '#e3c891'}" stroke-width="${f(1.8 + r() * 2.4)}"/>`;
  }
  // Las losas son una rejilla de 20x20 con las esquinas movidas y un hueco entre ellas.
  const n = 20;
  const side = 800 / n;
  const colors = ['#b8764a', dark, '#bd7e52', '#a9673d'];
  const nodes = Array.from({ length: n + 2 }, (_, y) =>
    Array.from({ length: n + 2 }, (_, x) => [(x - 0.5 + (y % 2) * 0.5) * side + (r() - 0.5) * side * 0.55, (y - 0.5) * side + (r() - 0.5) * side * 0.55]),
  );
  let mud = '';
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const slab = [nodes[y][x], nodes[y][x + 1], nodes[y + 1][x + 1], nodes[y + 1][x]];
      const cx = slab.reduce((sum, p) => sum + p[0], 0) / 4;
      const cy = slab.reduce((sum, p) => sum + p[1], 0) / 4;
      const inner = slab.map(([a, b]) => {
        const k = Math.max(0, 1 - 2.6 / (Math.hypot(a - cx, b - cy) || 1));
        return pt([cx + (a - cx) * k, cy + (b - cy) * k]);
      });
      mud += `<path d="M${inner.join('L')}z" fill="${colors[Math.floor(r() * colors.length)]}"/>`;
    }
  return twoLayers(fill(light) + sand, fill('#8f5330') + mud);
}

/** Lo que va grabado en las onzas de la tableta. */
const STAMPS = [
  // Remolino
  'M50 50c0-5 8-5 8 1 0 9-15 10-17-1-2-14 18-20 26-7 8 16-8 31-24 26-19-6-21-31-6-41',
  // Corazón
  'M50 71C33 59 27 49 32 40c5-8 15-6 18 2 3-8 13-10 18-2 5 9-1 19-18 31z',
  // Estrella
  'M50 27l6 16 17 1-13 11 4 17-14-9-14 9 4-17-13-11 17-1z',
  // Olas
  'M27 40q11.5-11 23 0t23 0M27 52q11.5-11 23 0t23 0M27 64q11.5-11 23 0t23 0',
  // Grano de cacao
  'M31 69c-7-8-1-23 10-32s25-12 30-5-1 22-11 31-23 13-29 6zM35 64c6 1 9-3 10-8s5-7 10-7 8-4 9-11',
  // Flor
  'M50 28v44M28 50h44M34.5 34.5l31 31M65.5 34.5l-31 31M50 38a12 12 0 1 1 0 24a12 12 0 1 1 0-24z',
];

/** Una tableta: onzas de chocolate blanco y con leche, con su bisel y un dibujo grabado. */
function tableta(light: string, dark: string): string {
  const white = { groove: '#e3c9a2', top: '#fffaf0', left: '#fbf0dc', right: '#ecd7b5', bottom: '#dfc498', face: light, shine: '#fffaf0', shade: '#e6cfa8', gloss: '#fff' };
  const milk = { groove: '#6e3f25', top: '#cf9468', left: '#bd8058', right: '#935936', bottom: '#7f4a2b', face: dark, shine: '#bf835b', shade: '#935a37', gloss: '#ffe3c4' };
  let s = '';
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const c = (x + y) % 2 ? milk : white;
      const stamp = STAMPS[(x * 2 + y * 3) % STAMPS.length];
      s +=
        `<g transform="translate(${x * 100} ${y * 100})"><rect width="100" height="100" fill="${c.groove}"/>` +
        `<path d="M2 2h96L87 13H13z" fill="${c.top}"/><path d="M2 2v96l11-11V13z" fill="${c.left}"/>` +
        `<path d="M98 2v96L87 87V13z" fill="${c.right}"/><path d="M2 98h96L87 87H13z" fill="${c.bottom}"/>` +
        `<rect x="13" y="13" width="74" height="74" rx="4" fill="${c.face}"/><path d="M13 45 45 13h16L13 61z" fill="${c.gloss}" opacity=".13"/>` +
        `<g fill="none" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="${stamp}" stroke="${c.shine}" transform="translate(1.4 1.6)"/><path d="${stamp}" stroke="${c.shade}"/></g></g>`;
    }
  return s;
}

const DRAW: Record<BoardArt, (light: string, dark: string) => string> = { abismo, cosmos, jardin, vitral, volcan, nogal, oceano, marmol, noche, coral, glaciar, desierto, tableta };

/** SVG completo del tablero pintado. */
export function boardArtSvg(art: BoardArt, light: string, dark: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 800 800">${DRAW[art](light, dark)}</svg>`;
}

const FULL = 1024;
const cache = new Map<string, Promise<string | null>>();
// Las muestras se pintan de una en una, dejando respirar a la pantalla.
let samples: Promise<unknown> = Promise.resolve();
const pause = () => new Promise((ok) => setTimeout(ok));

/** El tablero pintado como imagen de `size` px de lado (o null si el navegador no puede). */
export function boardArtUrl(art: BoardArt, light: string, dark: string, size = FULL): Promise<string | null> {
  const key = `${art}-${size}`;
  let hit = cache.get(key);
  if (!hit) {
    const paint = async () => {
      const img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(boardArtSvg(art, light, dark))}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const g = canvas.getContext('2d');
      if (!g) return null;
      g.drawImage(img, 0, 0, size, size);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok));
      return blob && URL.createObjectURL(blob);
    };
    hit = (size < FULL ? samples.then(pause).then(paint) : paint()).catch(() => null);
    if (size < FULL) samples = hit;
    cache.set(key, hit);
  }
  return hit;
}
