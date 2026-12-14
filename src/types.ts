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
  /** Quién la jugó: tú, la IA o una persona (partidas en red). */
  by: 'player' | 'engine' | 'opponent';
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
  /** Jugada de la IA que te conoce elegida por tu perfil (no la normal del nivel). */
  exploit?: boolean;
}

export type Result = '1-0' | '0-1' | '1/2-1/2' | '*';

export type Termination =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'insufficient'
  | 'fifty-moves'
  | 'resign'
  | 'agreement'
  | 'timeout'
  | 'abandoned'
  | 'ongoing';

export interface GameRecord {
  id: string;
  schema: number;
  startedAt: string; // ISO
  endedAt?: string;
  mode: 'vs-ai' | 'vs-human';
  playerColor: Color;
  /** Nivel de la IA (0 en partidas contra personas). */
  aiLevel: number;
  /** IA que te conoce: busca las posiciones donde sueles fallar (fase 2b). */
  aiExploit?: boolean;
  /** Nombre del rival en partidas contra personas. */
  opponentName?: string;
  /** Código de la sala en partidas contra personas. */
  roomCode?: string;
  /** Control de tiempo, p. ej. "5+3" (minutos + segundos). Sin él, no hay reloj. */
  timeControl?: string;
  /** Ajedrez 960: piezas de atrás al azar. Sin él, ajedrez normal. */
  variant?: '960';
  /** Posición de salida en 960 (FEN con el enroque en letras de columna). */
  startFen?: string;
  result: Result;
  termination: Termination;
  pgn: string;
  moves: MoveRecord[];
}
