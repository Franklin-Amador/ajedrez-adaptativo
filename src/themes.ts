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
  { id: 'nogal', name: 'Nogal', light: '#ecd3a8', dark: '#a9744f' },
  { id: 'oceano', name: 'Océano', light: '#dfe8ef', dark: '#5b7fa3' },
  { id: 'marmol', name: 'Mármol', light: '#ebebe6', dark: '#8e9196' },
  { id: 'arce', name: 'Arce', light: '#ecd2a4', dark: '#b57d4d', texture: 'wood' },
  { id: 'pizarra', name: 'Pizarra', light: '#cfd3cc', dark: '#68766f', texture: 'stone', unlock: 'limpia' },
  { id: 'noche', name: 'Noche', light: '#b9b3d6', dark: '#4b4370', unlock: 'veterano' },
  { id: 'coral', name: 'Coral', light: '#f6dfd3', dark: '#d27c6a', unlock: 'brillante' },
  { id: 'jardin', name: 'Jardín', light: '#e3e6b8', dark: '#5d8a55', art: 'jardin' },
  { id: 'abismo', name: 'Abismo', light: '#86c5c1', dark: '#17496a', art: 'abismo', unlock: 'explorador' },
  { id: 'cosmos', name: 'Cosmos', light: '#b4aee0', dark: '#2b2460', art: 'cosmos', unlock: 'domador' },
  { id: 'vitral', name: 'Vitral', light: '#e6e2d8', dark: '#37476b', art: 'vitral', unlock: 'mundos' },
];

export const PIECE_THEMES: PieceTheme[] = [
  { id: 'geo', name: 'Geométricas', set: 'geo', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'madera', name: 'Madera', set: 'geo', lightFill: '#efd3a6', lightLine: '#4a2f17', darkFill: '#6b3f22', darkLine: '#f6e2c0' },
  { id: 'jade', name: 'Jade', set: 'geo', lightFill: '#eef3e8', lightLine: '#24352b', darkFill: '#2f6b55', darkLine: '#e6f2ea' },
  { id: 'pincel', name: 'Pincel', set: 'pincel', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'origami', name: 'Origami', set: 'origami', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'ecuestre', name: 'Ecuestre', set: 'ecuestre', lightFill: '#f6ead2', lightLine: '#3a2a1a', darkFill: '#3a2a1f', darkLine: '#f3e4c8' },
  { id: 'runas', name: 'Runas', set: 'runas', lightFill: '#e9e6df', lightLine: '#2f3134', darkFill: '#45494d', darkLine: '#ecebe6' },
  { id: 'fichas', name: 'Fichas', set: 'tokens', lightFill: '#fbf6ea', lightLine: '#2a2622', darkFill: '#2b2b33', darkLine: '#f0e9da' },
  { id: 'oro', name: 'Oro y plata', set: 'geo', lightFill: '#e4e6ea', lightLine: '#33363d', darkFill: '#c39a3c', darkLine: '#2b1e06', unlock: 'racha' },
  { id: 'neon', name: 'Neón', set: 'geo', lightFill: '#0f1a1f', lightLine: '#5ef0e1', darkFill: '#1c1020', darkLine: '#ff8a5c', glow: true, unlock: 'precision' },
  { id: 'bichos', name: 'Bichos', set: 'bichos', lightFill: '#fdf8e6', lightLine: '#2f3a22', darkFill: '#26301f', darkLine: '#eef0c4', lightGem: '#e2574c', darkGem: '#f0b429' },
  { id: 'mar', name: 'Criaturas', set: 'mar', lightFill: '#f4fbf6', lightLine: '#12384c', darkFill: '#0c2a3f', darkLine: '#9ff0df', lightGem: '#ff9d7a', darkGem: '#5ff2d6', unlock: 'explorador' },
  { id: 'astros', name: 'Astros', set: 'cosmos', lightFill: '#fbf6ff', lightLine: '#2b2460', darkFill: '#1a1440', darkLine: '#d9ceff', lightGem: '#f2b13c', darkGem: '#ff7ac8', unlock: 'domador' },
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
