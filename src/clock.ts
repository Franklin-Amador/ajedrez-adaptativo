// Reloj de las partidas contra la IA: ritmos, tiempo que queda y cuánto
// tarda la IA en cada jugada para repartir su tiempo como una persona.
// Sin DOM: se prueba aparte.

import type { Color, MoveRecord, Score } from './types';

export interface TimeControl {
  initialMs: number;
  incMs: number;
}

/** Ritmos que se ofrecen, agrupados por tipo. `online`: solo en salas con amigos. */
export const TIME_GROUPS: { name: string; options: { value: string; label: string; online?: boolean }[] }[] = [
  { name: 'Bullet', options: [{ value: '1+0', label: '1 min' }, { value: '2+1', label: '2 min + 1 s' }] },
  {
    name: 'Blitz',
    options: [
      { value: '3+2', label: '3 min + 2 s' },
      { value: '5+0', label: '5 min', online: true },
      { value: '5+3', label: '5 min + 3 s' },
    ],
  },
  {
    name: 'Rápida',
    options: [
      { value: '10+0', label: '10 min', online: true },
      { value: '10+5', label: '10 min + 5 s' },
      { value: '15+10', label: '15 min + 10 s' },
      { value: '30+0', label: '30 min', online: true },
    ],
  },
];

/** "5+3" → 5 minutos y 3 segundos de incremento. Cualquier otra cosa: sin reloj. */
export function parseTimeControl(v: string | undefined): TimeControl | null {
  const m = /^(\d{1,2})\+(\d{1,2})$/.exec(v ?? '');
  if (!m || Number(m[1]) < 1) return null;
  return { initialMs: Number(m[1]) * 60_000, incMs: Number(m[2]) * 1000 };
}

/** Bullet, Blitz o Rápida, como en la lista de ritmos. */
export function timeCategory(v: string | undefined): string | null {
  return TIME_GROUPS.find((g) => g.options.some((o) => o.value === v))?.name ?? null;
}

/**
 * Tiempo que le queda a cada uno tras las jugadas hechas. Como en las salas,
 * el reloj arranca tras la primera jugada de las blancas: esa no cuenta.
 */
export function remainingMs(moves: Pick<MoveRecord, 'ply' | 'color' | 'timeMs'>[], tc: TimeControl): Record<Color, number> {
  const left = { w: tc.initialMs, b: tc.initialMs };
  for (const m of moves) {
    if (m.ply > 1) left[m.color] += tc.incMs - m.timeMs;
  }
  return left;
}

export interface ThinkInput {
  /** Lo que le queda a la IA. */
  leftMs: number;
  incMs: number;
  /** Número de jugada (1, 2, 3...). */
  moveNumber: number;
  /** Jugadas legales de la IA. */
  legalMoves: number;
  inCheck: boolean;
  /** Evaluación de la posición (desde las blancas), si ya está. */
  score?: Score;
  /** Para variar: un número en [0, 1). */
  random: number;
}

/**
 * Cuánto tarda la IA en esta jugada (ms). Reparte lo que le queda como lo
 * haría una persona: rápido en la apertura, en las jugadas forzadas y con la
 * partida decidida; más cuanto más opciones hay; y se apura cuando le queda
 * poco. La jugada no cambia (la marca el nivel): solo cuándo la hace.
 */
export function aiThinkMs(t: ThinkInput): number {
  if (t.leftMs <= 0) return 0;
  let ms = t.leftMs / 40 + t.incMs * 0.75;
  if (t.moveNumber <= 5) ms *= 0.3; // se sabe la apertura
  if (t.legalMoves <= 1) ms *= 0.15;
  else if (t.legalMoves <= 3) ms *= 0.5;
  if (t.inCheck) ms *= 0.7;
  const s = t.score;
  if (s && (s.mate !== undefined || Math.abs(s.cp ?? 0) >= 500)) ms *= 0.6; // partida decidida
  ms *= 0.7 + (Math.min(t.legalMoves, 40) / 40) * 0.6; // más opciones, más duda
  ms *= 0.6 + t.random * 0.9; // unas jugadas las ve enseguida y otras no
  // Nunca se juega más de una parte pequeña de lo que le queda.
  ms = Math.min(ms, t.leftMs * (t.leftMs < 15_000 ? 0.05 : 0.12));
  return Math.max(350, Math.round(ms));
}
