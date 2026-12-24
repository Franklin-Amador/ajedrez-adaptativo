import { Chess, type Square } from 'chess.js';
import type { Color, MoveRecord, Score } from './types';

const MATE_CP = 10000;

/** Convierte una puntuación a centipeones comparables (los mates se acotan). */
export function toCp(s: Score): number {
  if (s.mate !== undefined) {
    if (s.mate === 0) return 0;
    const sign = s.mate > 0 ? 1 : -1;
    return sign * (MATE_CP - Math.min(Math.abs(s.mate), 100) * 10);
  }
  return s.cp ?? 0;
}

/**
 * Pasa la salida UCI ("score cp 34" o "score mate -3", relativa al bando que
 * mueve) a una puntuación desde el punto de vista de las blancas.
 */
export function fromUci(kind: 'cp' | 'mate', value: number, sideToMove: Color): Score {
  const v = sideToMove === 'w' ? value : -value;
  return kind === 'cp' ? { cp: v } : { mate: v };
}

/** Puntuación en centipeones desde el punto de vista de un bando. */
export function cpFor(s: Score, color: Color): number {
  return (color === 'w' ? 1 : -1) * toCp(s);
}

/**
 * Centipeones que perdió quien movió con esta jugada (>= 0). Se acota a 1000
 * para que un mate fallado no domine los promedios.
 */
export function cpLoss(m: MoveRecord): number | undefined {
  if (!m.evalBefore || !m.evalAfter) return undefined;
  const before = cpFor(m.evalBefore, m.color);
  const after = cpFor(m.evalAfter, m.color);
  return Math.min(1000, Math.max(0, before - after));
}

/**
 * Pendiente de la curva evaluación -> probabilidad de ganar. La de lichess
 * (0,0037) está pensada para jugadores fuertes: con 4 peones de desventaja da
 * la partida por perdida y todo lo que haces después parece "bueno". Para un
 * aficionado esa posición aún se puede salvar, así que usamos una curva más
 * plana. Si subes de nivel, se puede acercar a la de lichess.
 */
const WIN_SLOPE = 0.002;

/**
 * Probabilidad de ganar (0-100) de un bando según la evaluación: con la
 * posición igualada un peón pesa mucho; con diez de ventaja, casi nada.
 */
export function winPct(s: Score, color: Color): number {
  return 100 / (1 + Math.exp(-WIN_SLOPE * cpFor(s, color)));
}

/** Puntos de probabilidad de ganar que perdió quien movió (0-100). */
export function winDrop(m: MoveRecord): number | undefined {
  if (!m.evalBefore || !m.evalAfter) return undefined;
  return Math.max(0, winPct(m.evalBefore, m.color) - winPct(m.evalAfter, m.color));
}

/**
 * Precisión de una jugada (0-100) con la fórmula de lichess. Esa fórmula está
 * calibrada para su propia curva de probabilidad, así que aquí se usa esa
 * curva y no la más plana de la clasificación.
 */
export const lichessPct = (sc: Score, color: Color) => 100 / (1 + Math.exp(-0.00368208 * cpFor(sc, color)));

export function moveAccuracy(m: MoveRecord): number | undefined {
  if (!m.evalBefore || !m.evalAfter) return undefined;
  const drop = Math.max(0, lichessPct(m.evalBefore, m.color) - lichessPct(m.evalAfter, m.color));
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
}

/**
 * ¿Seguía la partida en juego antes de esta jugada? (entre el 10 % y el 90 %
 * de probabilidad de ganar con la curva de lichess). La precisión solo cuenta
 * estas jugadas: jugar bien una posición ya decidida no debe inflarla.
 */
export function isContested(m: MoveRecord): boolean {
  if (!m.evalBefore) return false;
  const p = lichessPct(m.evalBefore, m.color);
  return p >= 10 && p <= 90;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/**
 * ¿La jugada deja material en juego a propósito? Aproximación: la pieza que
 * se movió (al menos un caballo o alfil) queda donde el rival puede
 * capturarla ganando material, porque la ataca una pieza de menos valor o
 * porque nadie la defiende. No detecta sacrificios indirectos (por ejemplo,
 * dejar colgada otra pieza al mover).
 */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  if (!fenBefore || uci.length < 4) return false;
  try {
    const c = new Chess(fenBefore);
    const move = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const to = move.to as Square;
    const value = VALUE[move.promotion ?? move.piece];
    const gained = move.captured ? VALUE[move.captured] : 0;
    if (value < 3 || value - gained < 2) return false;
    const enemy: Color = move.color === 'w' ? 'b' : 'w';
    const attackers = c.attackers(to, enemy);
    if (!attackers.length) return false;
    const cheapest = Math.min(...attackers.map((sq) => VALUE[c.get(sq as Square)!.type]));
    const defended = c.attackers(to, move.color).length > 0;
    return cheapest < value || !defended;
  } catch {
    return false;
  }
}

export type MoveQuality = 'brilliant' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const QUALITY_ORDER: MoveQuality[] = ['brilliant', 'best', 'good', 'inaccuracy', 'mistake', 'blunder'];

export const QUALITY_INFO: Record<MoveQuality, { symbol: string; label: string; plural: string }> = {
  brilliant: { symbol: '!!', label: 'Brillante', plural: 'Brillantes' },
  best: { symbol: '!', label: 'Mejor jugada', plural: 'Mejores' },
  good: { symbol: '✓', label: 'Buena', plural: 'Buenas' },
  inaccuracy: { symbol: '?!', label: 'Imprecisión', plural: 'Imprecisiones' },
  mistake: { symbol: '?', label: 'Error', plural: 'Errores' },
  blunder: { symbol: '??', label: 'Error grave', plural: 'Errores graves' },
};

/**
 * Umbrales sobre la pérdida de probabilidad de ganar (puntos sobre 100):
 * menos de 3 buena, menos de 6 imprecisión, menos de 12 error, y desde 12
 * error grave. Con la curva de arriba, con la posición igualada regalar un
 * peón es una imprecisión, peón y medio un error y una pieza un error grave;
 * la misma pieza con 5 peones abajo es un error (con 10 abajo, una
 * imprecisión).
 */
export function classify(m: MoveRecord): MoveQuality | undefined {
  const drop = winDrop(m);
  if (drop === undefined) return undefined;
  const isBest = m.bestUci !== undefined && m.bestUci === m.uci;
  // Brillante: la mejor jugada (o casi) entregando material, sin estar ya
  // ganando de sobra y sin quedar peor después.
  if ((isBest || drop < 1.5) && isSacrifice(m.fenBefore, m.uci)) {
    const before = winPct(m.evalBefore!, m.color);
    const after = winPct(m.evalAfter!, m.color);
    if (before < 85 && after > 40) return 'brilliant';
  }
  if (isBest) return 'best';
  if (drop < 3) return 'good';
  if (drop < 6) return 'inaccuracy';
  // En la apertura, el análisis a poca profundidad oscila bastante entre
  // posiciones: por debajo de un error grave, como mucho imprecisión, para no
  // marcar como error una línea teórica normal.
  if (m.ply <= 20 && drop < 12) return 'inaccuracy';
  if (drop < 12) return 'mistake';
  return 'blunder';
}
