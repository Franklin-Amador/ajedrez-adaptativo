// Avatares del perfil: emblemas de 100x100 dibujados por código, originales.
// Diseños aprobados en docs/propuestas/avatares.html (opción C, se copian tal
// cual). Cuatro libres y cuatro por logro, como los banners. El servidor
// (worker/social.js, AVATAR_UNLOCKS) tiene la misma lista; una prueba lo comprueba.

const CREAM = '#f6ead2';

const KNIGHT =
  '<path d="M34 82q0-16 8-26l-8-4q-2-12 10-22l4-10 5 8q17 2 19 24q2 18-2 30z"/><circle cx="47" cy="34" r="2.6" fill="#141a2e"/>';

const rays = [-62, -38, -14, 14, 38, 62]
  .map(
    (a) =>
      `<path d="M50 38L${50 + Math.sin((a * Math.PI) / 180) * 46} ${38 - Math.cos((a * Math.PI) / 180) * 46}" stroke="#e0a458" stroke-width="2.5" stroke-linecap="round" opacity=".55"/>`,
  )
  .join('');

const petals = [0, 1, 2, 3, 4]
  .map((i) => `<ellipse cx="50" cy="30" rx="7" ry="15" fill="#e8a0b4" transform="rotate(${-60 + i * 30} 50 52)"/>`)
  .join('');

const shieldSquares = Array.from(
  { length: 36 },
  (_, k) =>
    `<rect x="${18 + (k % 6) * 11}" y="${12 + Math.floor(k / 6) * 13}" width="11" height="13" fill="${(k % 6 + Math.floor(k / 6)) % 2 ? '#e6dcc6' : '#6f8f88'}"/>`,
).join('');

export interface Avatar {
  id: string;
  name: string;
  /** Logro que lo desbloquea (null = libre). */
  unlock: string | null;
  bg: string;
  art: string;
}

export const AVATARS: Avatar[] = [
  { id: 'brote', name: 'Peón que brota', unlock: null, bg: '#2f6b55', art: `<path d="M36 84q3-18 9-24h10q6 6 9 24z" fill="${CREAM}"/><circle cx="50" cy="44" r="11" fill="${CREAM}"/><path d="M50 33q-2-10 6-17q10-3 14 2q-6 9-20 15z" fill="#9fe1cb"/><path d="M50 33q0-8-9-12q-7 1-8 6q7 6 17 6z" fill="#5dcaa5"/>` },
  { id: 'faro', name: 'Torre faro', unlock: null, bg: '#1f2a3a', art: `<circle cx="50" cy="38" r="30" fill="#e0a458" opacity=".12"/><circle cx="50" cy="38" r="20" fill="#e0a458" opacity=".14"/>${rays}<path d="M38 84l3-36h18l3 36z" fill="${CREAM}"/><path d="M36 48V30h6v5h5v-5h6v5h5v-5h6v18z" fill="${CREAM}"/><rect x="45" y="56" width="10" height="7" rx="2" fill="#e0a458"/><path d="M41 70h18" stroke="#1f2a3a" stroke-width="3"/>` },
  { id: 'cometa', name: 'Caballo cometa', unlock: null, bg: '#141a2e', art: `<path d="M10 74L44 52M14 84L46 62M6 62L40 46" stroke="#e0a458" stroke-width="3" stroke-linecap="round" opacity=".7"/><g transform="translate(14 4) scale(.84)" fill="${CREAM}">${KNIGHT}</g><circle cx="80" cy="18" r="2" fill="${CREAM}"/><circle cx="20" cy="22" r="1.5" fill="${CREAM}"/>` },
  { id: 'luna', name: 'Alfil luna', unlock: null, bg: '#3a3550', art: `<circle cx="50" cy="50" r="40" fill="#4a4466"/><path d="M38 86q3-20 8-28h8q5 8 8 28z" fill="${CREAM}"/><path d="M50 16q15 12 13 29q-2 10-13 10q-11 0-13-10q-2-17 13-29z" fill="${CREAM}"/><path d="M56 26a10 10 0 1 0 2 16a8 8 0 1 1-2-16z" fill="#3a3550"/>` },
  { id: 'flor', name: 'Dama en flor', unlock: 'limpia', bg: '#6b2f45', art: `${petals}<path d="M34 86q3-20 10-30h12q7 10 10 30z" fill="${CREAM}"/><circle cx="50" cy="50" r="8" fill="#d4a640"/>` },
  { id: 'cumbre', name: 'Rey de la cumbre', unlock: 'mate', bg: '#5d6a64', art: `<path d="M2 88L34 46L48 62L64 36L98 88z" fill="#3f4843"/><path d="M64 36L72 48L66 46L60 52L56 48z" fill="${CREAM}"/><path d="M61 26v-6h-5v-5h5V9h6v6h5v5h-5v6z" fill="#d4a640"/>` },
  { id: 'arena', name: 'Reloj de arena', unlock: 'racha', bg: '#a8553a', art: `<rect x="28" y="14" width="44" height="7" rx="3" fill="${CREAM}"/><rect x="28" y="79" width="44" height="7" rx="3" fill="${CREAM}"/><path d="M33 21h34q0 18-14 29q14 11 14 29H33q0-18 14-29q-14-11-14-29z" fill="none" stroke="${CREAM}" stroke-width="4" stroke-linejoin="round"/><path d="M40 30h20q-3 9-10 14q-7-5-10-14z" fill="#f2c98a"/><path d="M50 52v14M38 76q12-12 24 0z" stroke="#f2c98a" stroke-width="3" fill="#f2c98a"/>` },
  { id: 'escudo', name: 'Escudo de casillas', unlock: 'maestro', bg: '#2b2d33', art: `<clipPath id="sh"><path d="M50 12L82 22V48Q82 74 50 88Q18 74 18 48V22z"/></clipPath><g clip-path="url(#sh)">${shieldSquares}</g><path d="M50 12L82 22V48Q82 74 50 88Q18 74 18 48V22z" fill="none" stroke="#e0a458" stroke-width="4"/>` },
];

/** SVG del emblema (el de serie si el id no existe). */
export function avatarSvg(id: string): string {
  const a = AVATARS.find((x) => x.id === id) ?? AVATARS[0];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${a.bg}"/>${a.art}</svg>`;
}

const KEY = 'ajedrez.avatar';

export function loadAvatar(): string {
  const id = localStorage.getItem(KEY);
  return AVATARS.some((a) => a.id === id) ? id! : AVATARS[0].id;
}

export function saveAvatar(id: string) {
  localStorage.setItem(KEY, id);
}

/** El avatar elegido si está desbloqueado; si no, el de serie. */
export function effectiveAvatar(id: string, unlocked: Set<string>): string {
  const a = AVATARS.find((x) => x.id === id);
  return a && (!a.unlock || unlocked.has(a.unlock)) ? a.id : AVATARS[0].id;
}
