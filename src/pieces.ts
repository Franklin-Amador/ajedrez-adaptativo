// Piezas originales, de estilo geométrico, en un viewBox de 100x100. Todas
// comparten la misma base y se distinguen por la silueta superior.
// Las claras van con relleno crema y trazo oscuro; las oscuras, al revés.

import type { Color } from './types';
import { BICHOS, COSMOS, MAR } from './world-pieces';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

const BASE = '<path d="M24 90h52a5 5 0 0 0 5-5v-1a5 5 0 0 0-5-5H24a5 5 0 0 0-5 5v1a5 5 0 0 0 5 5z"/>';

const SHAPES: Record<PieceType, string> = {
  p: `<path d="M33 79 41 60h18l8 19z"/>
      <rect x="37" y="55" width="26" height="7" rx="3"/>
      <circle cx="50" cy="42" r="12"/>`,
  r: `<path d="M31 79 35 42h30l4 37z"/>
      <path d="M29 43V22h9v7h8v-7h8v7h8v-7h9v21z"/>`,
  b: `<path d="M34 79 42 52h16l8 27z"/>
      <rect x="38" y="48" width="24" height="7" rx="3"/>
      <ellipse cx="50" cy="32" rx="13" ry="17"/>
      <circle cx="50" cy="11" r="4"/>
      <path class="detail" d="M44 26 56 38"/>`,
  n: `<path d="M30 79 33 58 26 51 28 39 42 24 46 12 53 21C66 25 73 39 70 57L72 79z"/>
      <path class="detail" d="M52 26C60 32 63 44 61 56"/>
      <circle class="eye" cx="43" cy="34" r="3"/>`,
  q: `<path d="M32 79 38 46h24l6 33z"/>
      <path d="M35 46 28 24 40 34 50 17 60 34 72 24 65 46z"/>
      <circle cx="28" cy="21" r="4"/><circle cx="50" cy="13" r="4"/><circle cx="72" cy="21" r="4"/>`,
  k: `<path d="M30 79 36 44h28l6 35z"/>
      <rect x="32" y="37" width="36" height="8" rx="3"/>
      <path d="M37 37Q50 21 63 37z"/>
      <path d="M46 6h8v8h7v7h-7v6h-8v-6h-7v-7h7z"/>`,
};

// Segundo juego: fichas planas con un símbolo, legibles incluso en pequeño.
const TOKEN_BASE = '<circle cx="50" cy="52" r="38"/><circle class="detail" cx="50" cy="52" r="31"/>';
const TOKENS: Record<PieceType, string> = {
  p: '<circle class="glyph" cx="50" cy="52" r="9"/>',
  r: '<path class="glyph" d="M37 67V43h6v6h4v-6h6v6h4v-6h6v24z"/>',
  b: '<path class="glyph" d="M50 33c8 8 12 15 12 22a12 12 0 0 1-24 0c0-7 4-14 12-22z"/>',
  n: '<path class="glyph" d="M39 68 41 56 36 52 38 44 48 35 51 29 56 35c7 3 10 12 8 22l1 11z"/>',
  q: '<path class="glyph" d="M35 65 32 41 42 50 50 35 58 50 68 41 65 65z"/>',
  k: '<path class="glyph" d="M46 33h8v9h9v8h-9v17h-8V50h-9v-8h9z"/>',
};

// Pincel: trazos curvos, como pinceladas de caligrafía.
const PINCEL_BASE = '<path d="M20 88q30-11 60 0q-30 5-60 0z"/>';
const PINCEL: Record<PieceType, string> = {
  p: '<path d="M36 84c4-12 8-18 8-26-6-2-8-8-6-13 3-8 15-8 18 0 2 5 0 11-6 13 0 8 4 14 8 26z"/>',
  r: '<path d="M32 84c3-14 5-28 4-40h28c-1 12 1 26 4 40z"/><path d="M33 45c-2-8-2-15-1-21 4 3 8 3 9-1 3 4 6 4 9 0 3 4 6 4 9 0 1 4 5 4 9 1 1 6 1 13-1 21z"/>',
  n: '<path d="M32 84c2-10 6-16 4-24-6-2-10-8-8-14 6-14 18-24 30-30-2 6 0 8 4 10 10 6 12 20 6 32-3 8-4 16-2 26z"/><path class="detail" d="M52 30c6 6 7 16 4 26"/><circle class="eye" cx="44" cy="36" r="2.6"/>',
  b: '<path d="M38 84c2-10 6-16 6-24-8-4-12-14-8-24 3-8 9-14 14-20 5 6 11 12 14 20 4 10 0 20-8 24 0 8 4 14 6 24z"/><path class="detail" d="M45 30q6 2 10 12"/>',
  q: '<path d="M34 84c3-12 6-22 6-32h20c0 10 3 20 6 32z"/><path d="M38 53c-6-8-10-20-8-31 4 6 8 8 12 6 0-8 4-14 8-18 4 4 8 10 8 18 4 2 8 0 12-6 2 11-2 23-8 31z"/>',
  k: '<path d="M33 84c3-12 6-22 6-34h22c0 12 3 22 6 34z"/><path d="M37 51c-4-10-2-20 13-25 15 5 17 15 13 25z"/><path d="M47 26v-9h-6v-6h6V5h6v6h6v6h-6v9z"/>',
};

// Origami: facetas planas con las líneas de pliegue marcadas.
const ORIGAMI_BASE = '<path d="M20 88 28 80h44l8 8z"/>';
const ORIGAMI: Record<PieceType, string> = {
  p: '<path d="M36 80 44 58 38 46 50 30 62 46 56 58 64 80z"/><path class="detail" d="M50 30v50M38 46h24"/>',
  r: '<path d="M32 80 36 44 30 24h40l-6 20 4 36z"/><path class="detail" d="M36 44h28M30 24l10 8 10-8 10 8 10-8M50 32v48"/>',
  n: '<path d="M30 80 36 60 26 50 34 34 46 26 50 12 58 24 70 34 72 56 66 80z"/><path class="detail" d="M46 26 52 46 36 60M52 46 70 34M52 46 66 80"/><path class="eye" d="M38 38l5-2-1 5z"/>',
  b: '<path d="M36 80 44 56 36 38 50 12 64 38 56 56 64 80z"/><path class="detail" d="M50 12v68M36 38h28M44 56h12"/>',
  q: '<path d="M32 80 40 50 26 26 40 36 50 16 60 36 74 26 60 50 68 80z"/><path class="detail" d="M40 50h20M50 16v64M40 36l10 14 10-14"/>',
  k: '<path d="M32 80 40 48 34 36 50 26 66 36 60 48 68 80z"/><path class="detail" d="M40 48h20M50 26v54M34 36l16 12 16-12"/><path d="M50 3 54 10 62 12 54 15 52 25h-4l-2-10-8-3 8-2z"/>',
};

// Runas: piedras de distinta altura con un símbolo tallado de cómo se mueve
// cada pieza (flecha, cruz, aspa, L, asterisco y casilla).
const stone = (top: number) =>
  `<path d="M33 84C30 ${top + 30} 31 ${top + 8} 36 ${top + 3}C42 ${top - 1} 58 ${top - 1} 64 ${top + 3}C69 ${top + 8} 70 ${top + 30} 67 84z"/>`;
const mid = (top: number) => Math.round((top + 84) / 2);
const RUNAS_BASE = '<ellipse cx="50" cy="86" rx="28" ry="4"/>';
const RUNAS: Record<PieceType, string> = {
  p: stone(52) + `<path class="detail" d="M50 ${mid(52) + 6}v-12M45 ${mid(52) - 1}l5-5 5 5"/>`,
  r: stone(36) + `<path class="detail" d="M50 ${mid(36) - 9}v18M41 ${mid(36)}h18"/>`,
  b: stone(40) + `<path class="detail" d="M43 ${mid(40) - 7}l14 14M57 ${mid(40) - 7}l-14 14"/>`,
  n: stone(40) + `<path class="detail" d="M45 ${mid(40) - 9}v18h10"/>`,
  q: stone(26) + `<path class="detail" d="M50 ${mid(26) - 10}v20M40 ${mid(26)}h20M43 ${mid(26) - 7}l14 14M57 ${mid(26) - 7}l-14 14"/>`,
  k: stone(20) + `<rect class="detail" x="44" y="${mid(20) - 6}" width="12" height="12"/><path class="detail" d="M50 ${mid(20) - 14}v4M50 ${mid(20) + 10}v4M36 ${mid(20)}h4M60 ${mid(20)}h4"/>`,
};

// Ecuestre: piezas torneadas y un caballo con orejas, crin y ojo.
const ECUESTRE_BASE = '<path d="M20 90h60v-4q0-5-6-6H26q-6 1-6 6z"/>';
const ECUESTRE: Record<PieceType, string> = {
  p: '<path d="M36 82q2-12 8-17h12q6 5 8 17z"/><ellipse cx="50" cy="64" rx="12" ry="3"/><circle cx="50" cy="50" r="11"/>',
  r: '<path d="M34 82 38 46h24l4 36z"/><rect x="32" y="41" width="36" height="6" rx="2"/><path d="M33 41V25h8v6h6v-6h6v6h6v-6h8v16z"/>',
  b: '<path d="M38 82q2-17 6-26h12q4 9 6 26z"/><ellipse cx="50" cy="56" rx="13" ry="3"/><path d="M50 16c10 8 14 17 12 26-2 8-22 8-24 0-2-9 2-18 12-26z"/><circle cx="50" cy="12" r="3.5"/><path class="detail" d="M46 26l9 10"/>',
  q: '<path d="M36 82q2-19 8-30h12q6 11 8 30z"/><ellipse cx="50" cy="52" rx="15" ry="3"/><path d="M36 50 30 26 41 38 45 22 50 36 55 22 59 38 70 26 64 50z"/><circle cx="30" cy="24" r="3"/><circle cx="45" cy="20" r="3"/><circle cx="55" cy="20" r="3"/><circle cx="70" cy="24" r="3"/>',
  k: '<path d="M36 82q2-19 8-30h12q6 11 8 30z"/><ellipse cx="50" cy="52" rx="15" ry="3"/><path d="M37 49q0-18 13-21q13 3 13 21z"/><path d="M47 28v-7h-6v-6h6V8h6v7h6v6h-6v7z"/>',
  n: '<path d="M32 82C33 72 36 64 40 58C36 56 30 55 26 54C22 53 20 50 21 46C22 42 24 40 26 38C30 32 36 26 42 22L44 11L50 19C58 20 66 26 70 36C74 48 74 64 72 82Z"/><path class="detail" d="M40 58C46 51 46 43 42 38M55 22c6 2 9 7 10 12M62 31c4 4 6 10 5 16M67 44c3 6 3 12 2 18"/><path class="eye" d="M36 32q4-3 7 0q-3 3-7 0z"/>',
};

const SETS = {
  geo: (t: PieceType) => BASE + SHAPES[t],
  tokens: (t: PieceType) => TOKEN_BASE + TOKENS[t],
  pincel: (t: PieceType) => PINCEL_BASE + PINCEL[t],
  origami: (t: PieceType) => ORIGAMI_BASE + ORIGAMI[t],
  runas: (t: PieceType) => RUNAS_BASE + RUNAS[t],
  ecuestre: (t: PieceType) => ECUESTRE_BASE + ECUESTRE[t],
  mar: (t: PieceType) => MAR[t],
  cosmos: (t: PieceType) => COSMOS[t],
  bichos: (t: PieceType) => BICHOS[t],
};

/** Juegos con más detalle: llevan el trazo algo más fino. */
const FINE = new Set<string>(['mar', 'cosmos', 'bichos']);

export type PieceSet = keyof typeof SETS;
let currentSet: PieceSet = 'geo';

/** Cambia el juego de piezas que dibuja pieceSvg (lo usa el tema elegido). */
export function setPieceSet(set: PieceSet) {
  currentSet = set;
}

export function pieceSvg(type: PieceType, color: Color, set: PieceSet = currentSet): string {
  const cls = (color === 'w' ? 'piece light' : 'piece dark') + (FINE.has(set) ? ' fine' : '');
  return `<g class="${cls}">${(SETS[set] ?? SETS.geo)(type)}</g>`;
}

/** SVG completo e independiente (para botones de promoción, etc.). */
export function pieceIcon(type: PieceType, color: Color, set?: PieceSet): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${pieceSvg(type, color, set)}</svg>`;
}
