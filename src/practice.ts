// Práctica libre de mates: un lote aparte del reto (public/practice.json, sin
// ningún problema del reto para no adelantar retos), ordenado por longitud y
// dificultad. Se avanza en orden dentro de cada longitud; el progreso y la
// racha de aciertos se quedan en el teléfono.

import type { PuzzleRow } from './puzzle';

export type MateLen = 1 | 2 | 3 | 4;
export const MATE_LENS: MateLen[] = [1, 2, 3, 4];

/** Cómo acabó un problema de práctica. */
export type PracticeOutcome = 'clean' | 'solved' | 'fail' | 'skip';

export interface PracticeState {
  /** Última longitud elegida. */
  mate: MateLen;
  /** Siguiente problema de cada longitud (posición en su lista). */
  pos: Record<MateLen, number>;
  /** Resueltos de cada longitud. */
  solved: Record<MateLen, number>;
  /** Aciertos seguidos a la primera (sin fallo ni pista) y el mejor. */
  run: number;
  best: number;
}

const KEY = 'ajedrez.practice';

const zero = (): Record<MateLen, number> => ({ 1: 0, 2: 0, 3: 0, 4: 0 });
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);

export function loadPractice(): PracticeState {
  let raw: Partial<PracticeState> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    // Guardado roto: se empieza de cero.
  }
  const pos = zero();
  const solved = zero();
  for (const m of MATE_LENS) {
    pos[m] = count(raw.pos?.[m]);
    solved[m] = count(raw.solved?.[m]);
  }
  return {
    mate: MATE_LENS.includes(raw.mate as MateLen) ? (raw.mate as MateLen) : 2,
    pos,
    solved,
    run: count(raw.run),
    best: count(raw.best),
  };
}

export function savePractice(s: PracticeState) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** Longitud de un problema (mate en N) a partir de su solución. */
export const rowMate = (r: PuzzleRow) => ((r[3].split(' ').length + 1) / 2) as MateLen;

/** El problema que toca de esa longitud; al acabar la lista, vuelve a empezar. */
export function nextRow(rows: PuzzleRow[], s: PracticeState, mate: MateLen): PuzzleRow | null {
  const list = rows.filter((r) => rowMate(r) === mate);
  return list.length ? list[s.pos[mate] % list.length] : null;
}

/** Apunta el resultado y pasa al siguiente de esa longitud. */
export function recordPractice(s: PracticeState, mate: MateLen, outcome: PracticeOutcome): PracticeState {
  const next: PracticeState = { ...s, mate, pos: { ...s.pos }, solved: { ...s.solved } };
  next.pos[mate]++;
  if (outcome === 'clean' || outcome === 'solved') next.solved[mate]++;
  next.run = outcome === 'clean' ? s.run + 1 : 0;
  next.best = Math.max(s.best, next.run);
  return next;
}
