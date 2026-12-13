// Piezas originales, de estilo geométrico, en un viewBox de 100x100. Todas
// comparten la misma base y se distinguen por la silueta superior.
// Las claras van con relleno crema y trazo oscuro; las oscuras, al revés.

import type { Color } from './types';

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

export type PieceSet = 'geo' | 'tokens';
let currentSet: PieceSet = 'geo';

/** Cambia el juego de piezas que dibuja pieceSvg (lo usa el tema elegido). */
export function setPieceSet(set: PieceSet) {
  currentSet = set;
}

export function pieceSvg(type: PieceType, color: Color, set: PieceSet = currentSet): string {
  const cls = color === 'w' ? 'piece light' : 'piece dark';
  const body = set === 'tokens' ? TOKEN_BASE + TOKENS[type] : BASE + SHAPES[type];
  return `<g class="${cls}">${body}</g>`;
}

/** SVG completo e independiente (para botones de promoción, etc.). */
export function pieceIcon(type: PieceType, color: Color, set?: PieceSet): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${pieceSvg(type, color, set)}</svg>`;
}
