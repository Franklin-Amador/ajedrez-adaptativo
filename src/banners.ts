// Banners del perfil: SVG de 600x150 generados por código, todos originales.
// Diseños aprobados en docs/propuestas/banners.html, racha.html (Treinta
// faroles) y coleccion.html. Unos son libres y otros se desbloquean con logros.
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

/** Puntos con un decimal (los banners de coleccion.html). */
const f = (n: number) => n.toFixed(1);
const band = (color: string, y = 0, h = H) => `<rect y="${y}" width="${W}" height="${h}" fill="${color}"/>`;

function iceberg(): string {
  const r = seeded(5);
  let s = band('#16324a') + band('#1f4a66', 0, 60) + '<circle cx="480" cy="34" r="17" fill="#f3f7ee"/><circle cx="480" cy="34" r="27" fill="#f3f7ee" opacity=".12"/>';
  for (let i = 0; i < 46; i++) s += `<circle cx="${f(r() * W)}" cy="${f(r() * 62)}" r="${f(0.5 + r() * 1.1)}" fill="#dff1f7"/>`;
  s += '<path d="M0 86 46 58l30 14 40-34 36 30 24-10 40 28H0zM384 86l50-30 26 12 38-26 44 34 26-12 32 22z" fill="#4c819d"/>' + band('#0f4460', 86, 64);
  s += '<path d="M196 86 236 40l20 12 26-36 34 30 18-8 44 48z" fill="#e6f4f9"/><path d="M282 16l34 30-14 40h-34l12-32zM334 38l44 48h-34z" fill="#a9d0e0"/><path d="M196 86h182l-30 26-26-6-34 34-40-30-22 6z" fill="#3f86a3" opacity=".75"/>';
  for (let i = 0; i < 16; i++) {
    const [x, y] = [r() * W, 94 + r() * 50];
    s += `<path d="M${f(x)} ${f(y)}h${f(14 + r() * 34)}" stroke="#7fc0d6" stroke-width="1.6" opacity=".45"/>`;
  }
  s += '<path d="M404 118h152l-16 12H420z" fill="#e6f4f9"/><path d="M420 130h120l-14 9h-92z" fill="#8fc0d3"/>';
  for (const [x, k] of [[436, 1], [462, 0.8], [486, 1.05], [516, 0.7]])
    s += `<g transform="translate(${x} 119) scale(${k})"><path d="M-8 0c-3-12 0-28 8-28s11 16 8 28z" fill="#12222e"/><path d="M-4.5 0c-2-9 0-17 4.5-17s6.5 8 4.5 17z" fill="#f4f8f6"/><path d="M-2.5-21h5l-2.5 4z" fill="#f0913f"/></g>`;
  return s;
}

function pasteleria(): string {
  const r = seeded(33);
  let s = band('#f7c9cf');
  for (let i = 0; i < 9; i++) s += `<circle cx="${i * 76}" cy="${i % 2 ? 22 : 12}" r="${i % 2 ? 26 : 34}" fill="#fbdfe1"/>`;
  const lollipop = (x: number, y: number, k: number, color: string) => {
    const at = (a: number, d: number) => `${f(Math.cos(a) * d)} ${f(Math.sin(a) * d)}`;
    let swirl = '';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047;
      swirl += `<path d="M0 0Q${at(a + 0.9, 15)} ${at(a, 22)}A22 22 0 0 1 ${at(a + 0.52, 22)}Q${at(a + 1.4, 13)} 0 0z" fill="${color}"/>`;
    }
    return `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-2.5" y="0" width="5" height="70" fill="#fff6ea"/><circle r="22" fill="#fbeee0"/>${swirl}</g>`;
  };
  s += '<path d="M0 92Q80 58 170 84T360 78T600 88V150H0z" fill="#b9e0d3"/>';
  s += lollipop(92, 48, 1, '#e2677f') + lollipop(150, 64, 0.68, '#7fc4ae') + lollipop(520, 46, 1.08, '#e59a4a') + lollipop(462, 68, 0.62, '#a99be0');
  s +=
    '<path d="M250 100V62h100v38z" fill="#8a5138"/><path d="M268 62V38h64v24z" fill="#a9694a"/><path d="M246 62h108v7q-6 10-12 0-6 14-14 0-6 8-13 0-7 14-14 0-6 9-14 0-6 13-14 0-6 8-13 0-6 9-14 0z" fill="#fff6ea"/><path d="M264 38h72v5q-6 9-12 0-6 11-12 0-6 8-12 0-6 11-12 0-6 8-12 0-6 9-12 0z" fill="#f2a7b5"/><path d="M288 38V22h5v5h5v-5h5v5h5v-5h5v16z" fill="#fff6ea"/><circle cx="300" cy="16" r="6" fill="#d4405c"/>';
  s +=
    '<path d="M0 112Q120 90 260 108T600 104V150H0z" fill="#7a4631"/><path d="M0 112Q120 90 260 108T600 104v8q-20 16-34 0-14 22-34 2-20 14-38 0-18 24-40 2-20 12-40 0-18 22-42 2-20 12-44 0-20 20-44 0-22 10-46-2-20 18-44-2-24 8-46 0-22 20-46 2-18 8-32 0-14 14-30 0z" fill="#fff1e2"/>';
  const colors = ['#f2a7b5', '#9fd3c4', '#f4cf7c', '#b9b2e6'];
  for (let i = 0; i < 44; i++)
    s += `<rect x="${f(r() * W)}" y="${f(128 + r() * 18)}" width="8" height="3" rx="1.5" transform="rotate(${f(r() * 90 - 45)} ${f(r() * W)} 138)" fill="${colors[i % 4]}"/>`;
  return s;
}

const CAMEL =
  '<path d="M-24 0-22-17c-4-5-6-10-6-16-4 1-8 1-10-1-1-6 4-9 11-9 6 1 8 5 8 10 0 6 2 9 5 9 1-9 5-14 9-14 5 0 9 6 11 14 6 1 9 5 9 11L17 0h-4l-2-11H-14L-18 0z"/>';

function caravana(): string {
  let s = band('#e98a55') + band('#f2a765', 34, 40) + band('#f8c987', 62, 60);
  s += '<circle cx="196" cy="76" r="36" fill="#fbe7b6"/><circle cx="196" cy="76" r="52" fill="#fbe7b6" opacity=".25"/>';
  s +=
    '<path d="M0 92Q90 60 190 86T390 74T600 94V150H0z" fill="#c9683f"/><path d="M520 82 558 40l42 46V96z" fill="#a9522f"/><path d="M558 40l42 46V96l-34-8z" fill="#8c4027"/><path d="M462 84l30-30 34 34z" fill="#b35b36"/><path d="M492 54l34 34-22-3z" fill="#944629"/>';
  s += '<path d="M0 118Q140 78 330 104T600 100V150H0z" fill="#8a3f28"/>';
  const camels = [[236, 99, 0.78], [292, 101, 0.9], [354, 105, 1], [420, 107, 0.86]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${CAMEL}</g>`);
  s += `<g fill="#3c1b18">${camels.join('')}</g><path d="M256 82 276 84M314 82 330 80M378 82 400 86" stroke="#3c1b18" stroke-width="1.2" fill="none"/>`;
  s += '<path d="M0 138Q170 104 360 130T600 122V150H0z" fill="#5a2620"/>';
  const leaves = [-165, -140, -100, -62, -28, 8].map((deg) => {
    const a = (deg * Math.PI) / 180;
    const at = (dx: number, y: number, dy: number) => `${f(66 + Math.cos(a) * dx)} ${f(y + Math.sin(a) * dy)}`;
    return `<path d="M66 80Q${at(20, 68, 22)} ${at(34, 89, 20)}Q${at(16, 78, 14)} 66 80z"/>`;
  });
  return s + `<g fill="#2f1513"><path d="M58 130q-4-28 6-50l5 2q-8 22-3 48z"/>${leaves.join('')}<circle cx="63" cy="84" r="3"/><circle cx="69" cy="85" r="3"/></g>`;
}

/** Guirnalda de treinta faroles, uno por día, sobre una muralla de torres. */
function faroles(): string {
  const rnd = seeded(30);
  let s = `${band('#151d30')}<circle cx="470" cy="24" r="13" fill="#e8e1cc" opacity=".9"/><circle cx="476" cy="20" r="11.5" fill="#151d30"/>`;
  for (let i = 0; i < 60; i++) s += `<circle cx="${rnd() * W}" cy="${rnd() * 60}" r="${rnd() * 1.1 + 0.3}" fill="#cfd6e6" opacity="${0.3 + rnd() * 0.5}"/>`;
  // La cuerda: dos tramos colgantes.
  const rope = (t: number, a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c;
  s += '<path d="M-10 22Q150 78 300 30Q450 78 610 22" fill="none" stroke="#3b4660" stroke-width="1.5"/>';
  for (let i = 0; i < 30; i++) {
    const t = ((i % 15) + 0.5) / 15;
    const [x, y] = i < 15 ? [rope(t, -10, 150, 300), rope(t, 22, 78, 30)] : [rope(t, 300, 450, 610), rope(t, 30, 78, 22)];
    for (const [size, o] of [[13, 0.08], [10, 0.12], [7, 0.18]]) s += `<circle cx="${f(x)}" cy="${f(y + 9)}" r="${size}" fill="#f2c98a" opacity="${o}"/>`;
    s += `<path d="M${f(x)} ${f(y)}v3" stroke="#3b4660" stroke-width="1.2"/><rect x="${f(x - 4)}" y="${f(y + 3)}" width="8" height="11" rx="3" fill="${i % 3 === 2 ? '#fbecc9' : '#e0a458'}"/><rect x="${f(x - 3)}" y="${f(y + 2)}" width="6" height="2" fill="#5a4630"/>`;
  }
  let wall = 'M0 150V112';
  for (let x = 0; x < W; x += 24) wall += `H${x + 12}V104H${x + 18}V112H${x + 24}`;
  s += `<path d="${wall}V150z" fill="#0f1524"/>`;
  for (const [x, h] of [[60, 64], [235, 72], [395, 60], [545, 68]]) {
    const top = H - h;
    s += `<path d="M${x - 20} 150V${top}h8v-9h8v9h8v-9h8v9h8V150z" fill="#0f1524"/><rect x="${x - 4}" y="${top + 18}" width="8" height="12" rx="4" fill="#e0a458" opacity=".85"/>`;
  }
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
  { id: 'iceberg', name: 'Iceberg', unlock: 'imparable', draw: iceberg },
  { id: 'pasteleria', name: 'Pastelería', unlock: null, draw: pasteleria },
  { id: 'caravana', name: 'Caravana', unlock: 'cien', draw: caravana },
  { id: 'faroles', name: 'Treinta faroles', unlock: 'reto30', draw: faroles },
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
