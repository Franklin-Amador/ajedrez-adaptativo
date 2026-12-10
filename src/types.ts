// Modelo de datos de una partida registrada. Es el contrato entre el juego
// (que lo escribe) y el análisis/ML de la fase 2 (que lo lee desde la
// exportación JSON). Si cambia, sube SCHEMA_VERSION.

export const SCHEMA_VERSION = 1;

export type Color = 'w' | 'b';

/** Evaluación del motor SIEMPRE desde el punto de vista de las blancas. */
export interface Score {
  /** Centipeones (100 = un peón). Ausente si hay mate forzado. */
  cp?: number;
  /** Mate en N jugadas: positivo = ganan las blancas, negativo = las negras. */
  mate?: number;
}

export interface MoveRecord {
  ply: number; // 1 = primera jugada de las blancas
  color: Color;
  by: 'player' | 'engine';
  san: string;
  uci: string;
  fenBefore: string;
  /** Tiempo que tardó en decidir (ms), sin contar la app en segundo plano. */
  timeMs: number;
  /** Evaluación de la posición antes de la jugada (motor a fuerza completa). */
  evalBefore?: Score;
  /** Mejor jugada según ese análisis, en UCI. */
  bestUci?: string;
  /** Evaluación de la posición después de la jugada. */
  evalAfter?: Score;
}

export type Result = '1-0' | '0-1' | '1/2-1/2' | '*';

export type Termination =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'insufficient'
  | 'fifty-moves'
  | 'resign'
  | 'abandoned'
  | 'ongoing';

export interface GameRecord {
  id: string;
  schema: number;
  startedAt: string; // ISO
  endedAt?: string;
  mode: 'vs-ai';
  playerColor: Color;
  aiLevel: number;
  result: Result;
  termination: Termination;
  pgn: string;
  moves: MoveRecord[];
}
