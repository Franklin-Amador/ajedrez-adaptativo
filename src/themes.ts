// Apariencia: colores del tablero y juego de piezas. Todo original. Algunos
// temas se desbloquean con logros (ver achievements.ts).

import { setPieceSet, type PieceSet } from './pieces';
import type { TextureKind } from './textures';

export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  texture?: TextureKind;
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
export function applyTheme(t: ThemeChoice, unlocked: Set<string>): ThemeChoice & { texture?: TextureKind } {
  const ok = (x: { unlock?: string }) => !x.unlock || unlocked.has(x.unlock);
  const board = BOARD_THEMES.find((b) => b.id === t.board && ok(b)) ?? BOARD_THEMES[0];
  const pieces = PIECE_THEMES.find((p) => p.id === t.pieces && ok(p)) ?? PIECE_THEMES[0];
  const root = document.documentElement.style;
  root.setProperty('--sq-light', board.light);
  root.setProperty('--sq-dark', board.dark);
  root.setProperty('--piece-light', pieces.lightFill);
  root.setProperty('--piece-light-line', pieces.lightLine);
  root.setProperty('--piece-dark', pieces.darkFill);
  root.setProperty('--piece-dark-line', pieces.darkLine);
  document.body.classList.toggle('pieces-glow', !!pieces.glow);
  setPieceSet(pieces.set);
  return { board: board.id, pieces: pieces.id, texture: board.texture };
}
