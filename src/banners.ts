// Banners del perfil: SVG de 600x150 generados por código, todos originales.
// Diseños aprobados en docs/propuestas/banners.html (se copian tal cual).
// Tres son libres y cinco se desbloquean con logros, como los temas.
// El servidor (worker/social.js, BANNER_UNLOCKS) tiene la misma lista de ids y
// logros; una prueba comprueba que coinciden.

const W = 600;
const H = 150;

/** Aleatorio con semilla (LCG), para que cada banner salga siempre igual. */
function seeded(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

const pawn = (x: number, y: number, s: number, c: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><circle cx="0" cy="-22" r="7"/><path d="M-9 0l4-13h10l4 13z"/><rect x="-11" y="0" width="22" height="4" rx="2"/></g>`;

function amanecer(): string {
  let s = `<rect width="${W}" height="${H}" fill="#f2c98a"/><circle cx="430" cy="105" r="62" fill="#f7e2b3"/><circle cx="430" cy="105" r="44" fill="#fbecc9"/>`;
  s += `<path d="M0 105Q120 80 250 100T600 92V150H0z" fill="#d9875a"/><path d="M0 125Q160 105 330 122T600 115V150H0z" fill="#a8553a"/>`;
  for (const [x, y, k] of [[90, 108, 1], [150, 104, 0.8], [520, 96, 0.9], [560, 98, 0.7]]) s += pawn(x, y, k, '#5a2e22');
  return s;
}

function fuga(): string {
  let s = `<rect width="${W}" height="${H}" fill="#1f2a3a"/><rect y="0" width="${W}" height="52" fill="#2b3b52"/>`;
  const y = (z: number) => 52 + 98 / z;
  const x = (c: number, z: number) => 300 + (c * 110) / z;
  for (let r = 0; r < 10; r++) {
    const z0 = 1 + r * 0.55;
    const z1 = 1 + (r + 1) * 0.55;
    for (let c = -8; c < 8; c++) {
      s += `<path d="M${x(c, z0)} ${y(z0)}L${x(c + 1, z0)} ${y(z0)}L${x(c + 1, z1)} ${y(z1)}L${x(c, z1)} ${y(z1)}z" fill="${(r + c + 20) % 2 ? '#6f8f88' : '#e6dcc6'}"/>`;
    }
  }
  return s + `<rect y="50" width="${W}" height="4" fill="#e0a458"/>`;
}

function oleaje(): string {
  let s = `<rect width="${W}" height="${H}" fill="#ecd2a4"/>`;
  const cols = ['#d9a874', '#b57d4d', '#8c5a33', '#c48f5e', '#a26b40'];
  for (let i = 0; i < 9; i++) {
    const y0 = 10 + i * 17;
    const a = 6 + (i % 3) * 4;
    s += `<path d="M0 ${y0}Q75 ${y0 - a} 150 ${y0}T300 ${y0}T450 ${y0}T600 ${y0}V${y0 + 12}Q525 ${y0 + 12 + a} 450 ${y0 + 12}T300 ${y0 + 12}T150 ${y0 + 12}T0 ${y0 + 12}z" fill="${cols[i % 5]}" opacity="0.85"/>`;
  }
  return (
    s +
    `<ellipse cx="470" cy="70" rx="22" ry="9" fill="none" stroke="#6e4426" stroke-width="2"/><ellipse cx="470" cy="70" rx="12" ry="4.5" fill="none" stroke="#6e4426" stroke-width="2"/>`
  );
}

function aurora(): string {
  const rnd = seeded(3);
  let s = `<rect width="${W}" height="${H}" fill="#0f1d24"/>`;
  for (let i = 0; i < 50; i++) s += `<circle cx="${rnd() * W}" cy="${rnd() * 70}" r="${rnd() * 1.3 + 0.4}" fill="#dfe9e4"/>`;
  const bands: [string, number, number][] = [['#1d9e75', 40, 0.55], ['#5dcaa5', 58, 0.45], ['#2f6b55', 80, 0.7], ['#9fe1cb', 66, 0.25]];
  bands.forEach(([c, y, o], i) => {
    s += `<path d="M0 ${y}C120 ${y - 40 - i * 6} 240 ${y + 30} 360 ${y - 10}S560 ${y - 30} 600 ${y - 5}V${y + 26}C480 ${y + 10} 380 ${y + 40} 260 ${y + 22}S80 ${y + 10} 0 ${y + 30}z" fill="${c}" opacity="${o}"/>`;
  });
  return s + `<path d="M0 128L80 118L170 126L260 112L360 124L470 114L600 122V150H0z" fill="#0a1419"/>`;
}

function runas(): string {
  let s = `<rect width="${W}" height="${H}" fill="#5d6a64"/>`;
  const rnd = seeded(11);
  for (let r = 0; r < 4; r++) {
    const off = r % 2 ? -45 : 0;
    for (let c = 0; c < 8; c++) {
      const x = off + c * 90;
      const y = r * 38;
      s += `<rect x="${x + 3}" y="${y + 3}" width="84" height="32" rx="4" fill="${['#68766f', '#74827b', '#6c7a73'][Math.floor(rnd() * 3)]}"/>`;
    }
  }
  const g = ['M-6 8v-16M-11 -3l5-5 5 5', 'M0 -9v18M-9 0h18', 'M-7 -7l14 14M7 -7l-14 14', 'M-4 -9v18h9', 'M0 -9v18M-9 0h18M-6 -6l12 12M6 -6l-12 12'];
  [[75, 22], [255, 60], [435, 22], [165, 98], [525, 98], [345, 136]].forEach(([x, y], i) => {
    s += `<path transform="translate(${x} ${y})" d="${g[i % 5]}" stroke="#3f4843" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  });
  return s;
}

function mosaico(): string {
  let s = `<rect width="${W}" height="${H}" fill="#2b2d33"/>`;
  const sh = ['<circle r="6"/>', '<path d="M-2 -8h4v5h5v4h-5v7h-4v-7h-5v-4h5z"/>', '<path d="M0 -8l7 8-7 8-7-8z"/>', '<path d="M-7 7v-12h4v4h2v-4h2v4h2v-4h4v12z"/>'];
  let k = 0;
  for (let y = 12; y < H + 20; y += 26) {
    for (let x = ((y / 26) % 2) * 20; x < W + 20; x += 40) {
      k++;
      s += `<g transform="translate(${x} ${y}) rotate(-12)" fill="${k % 11 === 0 ? '#e0a458' : '#3d4048'}">${sh[k % 4]}</g>`;
    }
  }
  return s;
}

function corona(): string {
  let s = `<rect width="${W}" height="${H}" fill="#3a1f2e"/>`;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const b = a + Math.PI / 18;
    s += `<path d="M300 80L${300 + Math.cos(a) * 400} ${80 + Math.sin(a) * 400}L${300 + Math.cos(b) * 400} ${80 + Math.sin(b) * 400}z" fill="#4a2a3c"/>`;
  }
  return (
    s +
    `<circle cx="300" cy="80" r="46" fill="#55304a"/><path d="M268 102l-8-38 20 16 20-30 20 30 20-16-8 38z" fill="#d4a640"/><rect x="266" y="102" width="68" height="9" rx="3" fill="#b88a2c"/><circle cx="260" cy="62" r="4" fill="#d4a640"/><circle cx="300" cy="48" r="4" fill="#d4a640"/><circle cx="340" cy="62" r="4" fill="#d4a640"/>`
  );
}

function constelacion(): string {
  const rnd = seeded(21);
  let s = `<rect width="${W}" height="${H}" fill="#141a2e"/>`;
  for (let i = 0; i < 90; i++) s += `<circle cx="${rnd() * W}" cy="${rnd() * H}" r="${rnd() * 1.2 + 0.3}" fill="#cfd6e6" opacity="${0.4 + rnd() * 0.6}"/>`;
  const p = [[120, 110], [150, 50], [210, 80], [270, 40], [330, 70], [390, 30], [450, 60], [480, 120]];
  s += `<path d="M${p.map((q) => q.join(' ')).join('L')}" fill="none" stroke="#e0a458" stroke-width="1.5" opacity="0.8"/>`;
  for (const [x, y] of p) s += `<circle cx="${x}" cy="${y}" r="5" fill="#e0a458" opacity="0.25"/><circle cx="${x}" cy="${y}" r="2.6" fill="#fbecc9"/>`;
  return s;
}

export interface Banner {
  id: string;
  name: string;
  /** Logro que lo desbloquea; null = libre. */
  unlock: string | null;
  draw: () => string;
}

export const BANNERS: Banner[] = [
  { id: 'amanecer', name: 'Amanecer', unlock: null, draw: amanecer },
  { id: 'fuga', name: 'Tablero en fuga', unlock: null, draw: fuga },
  { id: 'oleaje', name: 'Oleaje de arce', unlock: null, draw: oleaje },
  { id: 'aurora', name: 'Aurora', unlock: 'constancia', draw: aurora },
  { id: 'runas', name: 'Muro de runas', unlock: 'limpia', draw: runas },
  { id: 'mosaico', name: 'Mosaico', unlock: 'racha', draw: mosaico },
  { id: 'corona', name: 'Corona', unlock: 'mate', draw: corona },
  { id: 'constelacion', name: 'Constelación del caballo', unlock: 'maestro', draw: constelacion },
];

const cache = new Map<string, string>();

/** SVG completo del banner (uno desconocido se dibuja como el de serie). */
export function bannerSvg(id: string, className = 'banner'): string {
  const b = BANNERS.find((x) => x.id === id) ?? BANNERS[0];
  let inner = cache.get(b.id);
  if (!inner) cache.set(b.id, (inner = b.draw()));
  return `<svg class="${className}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`;
}

const KEY = 'ajedrez.banner';

export function loadBanner(): string {
  const id = localStorage.getItem(KEY);
  return BANNERS.some((b) => b.id === id) ? id! : BANNERS[0].id;
}

export function saveBanner(id: string) {
  localStorage.setItem(KEY, id);
}

/** El banner elegido si está desbloqueado; si no (p. ej. tras borrar el historial), el de serie. */
export function effectiveBanner(id: string, unlocked: Set<string>): string {
  const b = BANNERS.find((x) => x.id === id);
  return b && (!b.unlock || unlocked.has(b.unlock)) ? b.id : BANNERS[0].id;
}
