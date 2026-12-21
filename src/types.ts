// Modelo de datos de una partida registrada. Es el contrato entre el juego
// (que lo escribe) y el análisis/ML de la fase 2 (que lo lee desde la
// exportación JSON). Si cambia, sube SCHEMA_VERSION.

export const SCHEMA_VERSION = 1;
/** Versión de la IA de las partidas nuevas (ver GameRecord.aiRev). */
export const AI_REV = 2;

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
  /**
   * Quién la jugó: tú, la IA o una persona (partidas en red). 'local': uno de
   * los dos del mismo teléfono; no se sabe si eras tú, así que no cuenta.
   */
  by: 'player' | 'engine' | 'opponent' | 'local';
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
  /** 'local': dos personas en el mismo teléfono. */
  mode: 'vs-ai' | 'vs-human' | 'local';
  /** Tu color ('w' en las partidas locales, donde no eres ninguno). */
  playerColor: Color;
  /** Nombres en las partidas locales, si se pusieron. */
  whiteName?: string;
  blackName?: string;
  /** Nivel de la IA (0 en partidas contra personas). */
  aiLevel: number;
  /** IA que te conoce: busca las posiciones donde sueles fallar (fase 2b). */
  aiExploit?: boolean;
  /**
   * Versión de la IA. Sin él, la de antes del 2026-12-21, que jugaba por encima
   * de su nivel: no se compara con la de ahora.
   */
  aiRev?: number;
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

/**
 * ¿Es una partida tuya, que cuenta para estadísticas, logros y la nube? Las
 * de dos en el mismo teléfono no: jugando contra ti mismo saldría cualquier logro.
 */
export const isOwnGame = (g: Pick<GameRecord, 'mode'>) => g.mode !== 'local';
