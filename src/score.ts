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

/**
 * Centipeones que perdió quien movió con esta jugada (>= 0). Se acota a 1000
 * para que un mate fallado no domine los promedios.
 */
export function cpLoss(m: MoveRecord): number | undefined {
  if (!m.evalBefore || !m.evalAfter) return undefined;
  const sign = m.color === 'w' ? 1 : -1;
  const before = sign * toCp(m.evalBefore);
  const after = sign * toCp(m.evalAfter);
  return Math.min(1000, Math.max(0, before - after));
}

export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export function classify(m: MoveRecord): MoveQuality | undefined {
  const loss = cpLoss(m);
  if (loss === undefined) return undefined;
  if (m.bestUci && m.bestUci === m.uci) return 'best';
  if (loss < 50) return 'good';
  if (loss < 100) return 'inaccuracy';
  if (loss < 250) return 'mistake';
  return 'blunder';
}
