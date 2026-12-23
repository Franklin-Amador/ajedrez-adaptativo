// Apariencia: colores del tablero y juego de piezas. Todo original. Algunos
// temas se desbloquean con logros (ver achievements.ts).

import { setPieceSet, type PieceSet } from './pieces';
import type { TextureKind } from './textures';
import type { BoardArt } from './world-boards';

export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  texture?: TextureKind;
  /** Tablero pintado entero (mundos), en vez de dos colores. */
  art?: BoardArt;
  /** Logro que lo desbloquea; sin él, está disponible desde el principio. */
  unlock?: string;
}

export interface PieceTheme {
  id: string;
  name: string;
  set: PieceSet;
  lightFill: string;
  lightLine: string;
  darkFill: string;
  darkLine: string;
  /** Toque de color de las piezas claras y oscuras (mundos). */
  lightGem?: string;
  darkGem?: string;
  /** Brillo alrededor de las piezas (tema neón). */
  glow?: boolean;
  unlock?: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'salvia', name: 'Salvia', light: '#e6dcc6', dark: '#6f8f88' },
  { id: 'nogal', name: 'Nogal', light: '#ecd3a8', dark: '#a06a45', art: 'nogal' },
  { id: 'oceano', name: 'Océano', light: '#dfe8ef', dark: '#55799f', art: 'oceano' },
  { id: 'marmol', name: 'Mármol', light: '#eeeeea', dark: '#7f868b', art: 'marmol' },
  { id: 'arce', name: 'Arce', light: '#ecd2a4', dark: '#b57d4d', texture: 'wood' },
  { id: 'pizarra', name: 'Pizarra', light: '#cfd3cc', dark: '#68766f', texture: 'stone', unlock: 'limpia' },
  { id: 'noche', name: 'Noche', light: '#b9b3d6', dark: '#453d6b', art: 'noche', unlock: 'veterano' },
  { id: 'coral', name: 'Coral', light: '#f3d8ca', dark: '#b95c4c', art: 'coral', unlock: 'brillante' },
  { id: 'jardin', name: 'Jardín', light: '#e3e6b8', dark: '#5d8a55', art: 'jardin' },
  { id: 'abismo', name: 'Abismo', light: '#86c5c1', dark: '#17496a', art: 'abismo', unlock: 'explorador' },
  { id: 'cosmos', name: 'Cosmos', light: '#b4aee0', dark: '#2b2460', art: 'cosmos', unlock: 'domador' },
  { id: 'vitral', name: 'Vitral', light: '#e6e2d8', dark: '#37476b', art: 'vitral', unlock: 'mundos' },
  { id: 'volcan', name: 'Volcán', light: '#d5c5b4', dark: '#2f2829', art: 'volcan', unlock: 'enroque' },
  { id: 'glaciar', name: 'Glaciar', light: '#e9f3f7', dark: '#5590b0', art: 'glaciar', unlock: 'ojo' },
  { id: 'desierto', name: 'Desierto', light: '#f1dcae', dark: '#b06d42', art: 'desierto', unlock: 'coronar' },
  { id: 'tableta', name: 'Tableta', light: '#f7e8ce', dark: '#a96c45', art: 'tableta' },
];

export const PIECE_THEMES: PieceTheme[] = [
  { id: 'geo', name: 'Geométricas', set: 'geo', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'madera', name: 'Bosque', set: 'bosque', lightFill: '#f3dcb2', lightLine: '#4a2f17', darkFill: '#6b3f22', darkLine: '#f6e2c0', lightGem: '#d9803f', darkGem: '#8fbf5a' },
  { id: 'jade', name: 'Templo de jade', set: 'templo', lightFill: '#eef3e8', lightLine: '#24352b', darkFill: '#2f6b55', darkLine: '#e6f2ea', lightGem: '#d8574a', darkGem: '#f0b93c' },
  { id: 'pincel', name: 'Pincel', set: 'pincel', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'origami', name: 'Origami', set: 'origami', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da', lightGem: '#e3b9a0', darkGem: '#5b5f86' },
  { id: 'ecuestre', name: 'Ecuestre', set: 'ecuestre', lightFill: '#f6ead2', lightLine: '#3a2a1a', darkFill: '#3a2a1f', darkLine: '#f3e4c8' },
  { id: 'runas', name: 'Runas', set: 'runas', lightFill: '#e9e6df', lightLine: '#2f3134', darkFill: '#3c4045', darkLine: '#ecebe6', lightGem: '#c2571f', darkGem: '#6fe3f0' },
  { id: 'fichas', name: 'Fichas', set: 'tokens', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'oro', name: 'Tesoro', set: 'tesoro', lightFill: '#e9ebef', lightLine: '#33363d', darkFill: '#d0a43f', darkLine: '#2b1e06', lightGem: '#5a9be0', darkGem: '#c93a55', unlock: 'racha' },
  { id: 'neon', name: 'Robots de neón', set: 'robots', lightFill: '#0f1a1f', lightLine: '#5ef0e1', darkFill: '#1c1020', darkLine: '#ff8a5c', lightGem: '#b6fff6', darkGem: '#ffd9a0', glow: true, unlock: 'precision' },
  { id: 'bichos', name: 'Bichos', set: 'bichos', lightFill: '#fdf8e6', lightLine: '#2f3a22', darkFill: '#26301f', darkLine: '#eef0c4', lightGem: '#e2574c', darkGem: '#f0b429' },
  { id: 'mar', name: 'Criaturas', set: 'mar', lightFill: '#f4fbf6', lightLine: '#12384c', darkFill: '#0c2a3f', darkLine: '#9ff0df', lightGem: '#ff9d7a', darkGem: '#5ff2d6', unlock: 'explorador' },
  { id: 'astros', name: 'Astros', set: 'cosmos', lightFill: '#fbf6ff', lightLine: '#2b2460', darkFill: '#1a1440', darkLine: '#d9ceff', lightGem: '#f2b13c', darkGem: '#ff7ac8', unlock: 'domador' },
  { id: 'invierno', name: 'Invierno', set: 'invierno', lightFill: '#f7fbfd', lightLine: '#1f3f54', darkFill: '#1f4560', darkLine: '#dff3fb', lightGem: '#ef8b43', darkGem: '#ffb066', unlock: 'vigia' },
  { id: 'dulces', name: 'Dulces', set: 'dulces', lightFill: '#fff4e4', lightLine: '#5a2f22', darkFill: '#6b3624', darkLine: '#ffe6cf', lightGem: '#e4627c', darkGem: '#f59bb0' },
  { id: 'desierto', name: 'Desierto', set: 'desierto', lightFill: '#fbeccb', lightLine: '#5a2c17', darkFill: '#4a2418', darkLine: '#f6d9a4', lightGem: '#d9653b', darkGem: '#e8a33d', unlock: 'firme' },
];

/** Variables CSS de un juego de piezas. */
export const pieceVars = (p: PieceTheme): [string, string][] => [
  ['--piece-light', p.lightFill],
  ['--piece-light-line', p.lightLine],
  ['--piece-light-gem', p.lightGem ?? p.lightFill],
  ['--piece-dark', p.darkFill],
  ['--piece-dark-line', p.darkLine],
  ['--piece-dark-gem', p.darkGem ?? p.darkFill],
];

export interface ThemeChoice {
  board: string;
  pieces: string;
}

const KEY = 'ajedrez.theme';

export function loadTheme(): ThemeChoice {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ThemeChoice>;
    return { board: t.board ?? 'salvia', pieces: t.pieces ?? 'geo' };
  } catch {
    return { board: 'salvia', pieces: 'geo' };
  }
}

export function saveTheme(t: ThemeChoice) {
  localStorage.setItem(KEY, JSON.stringify(t));
}

/**
 * Aplica el tema. `unlocked` son los logros conseguidos: un tema bloqueado
 * (por ejemplo, tras borrar el historial) vuelve al de serie.
 */
export function applyTheme(t: ThemeChoice, unlocked: Set<string>): ThemeChoice {
  const ok = (x: { unlock?: string }) => !x.unlock || unlocked.has(x.unlock);
  const board = BOARD_THEMES.find((b) => b.id === t.board && ok(b)) ?? BOARD_THEMES[0];
  const pieces = PIECE_THEMES.find((p) => p.id === t.pieces && ok(p)) ?? PIECE_THEMES[0];
  const root = document.documentElement.style;
  root.setProperty('--sq-light', board.light);
  root.setProperty('--sq-dark', board.dark);
  for (const [k, v] of pieceVars(pieces)) root.setProperty(k, v);
  document.body.classList.toggle('pieces-glow', !!pieces.glow);
  setPieceSet(pieces.set);
  return { board: board.id, pieces: pieces.id };
}
