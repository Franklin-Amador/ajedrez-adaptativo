// Controlador de una partida contra la IA: reglas (chess.js), turnos,
// cronómetro por jugada, análisis para el registro y guardado incremental.

import { Chess, type Move } from 'chess.js';
import { Engine } from './engine';
import { chooseMove, type PlayerProfile } from './exploit';
import { saveGame } from './storage';
import { SCHEMA_VERSION, type Color, type GameRecord, type MoveRecord, type Result, type Score, type Termination } from './types';

export interface GameEvents {
  onChange: () => void;
  onThinking: (thinking: boolean) => void;
  onError: (msg: string) => void;
  /** Ya están las evaluaciones de una jugada (para mostrar su calidad). */
  onAnalysis?: (move: MoveRecord) => void;
}

/** Mide el tiempo del jugador sin contar la app en segundo plano. */
export class MoveTimer {
  private start = 0;
  private hiddenSince: number | null = null;
  private hiddenTotal = 0;
  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.hiddenSince = performance.now();
      else if (this.hiddenSince !== null) {
        this.hiddenTotal += performance.now() - this.hiddenSince;
        this.hiddenSince = null;
      }
    });
  }
  reset() {
    this.start = performance.now();
    this.hiddenTotal = 0;
    this.hiddenSince = document.hidden ? this.start : null;
  }
  elapsed(): number {
    const hidden = this.hiddenTotal + (this.hiddenSince !== null ? performance.now() - this.hiddenSince : 0);
    return Math.max(0, Math.round(performance.now() - this.start - hidden));
  }
}

/** Lo que la interfaz necesita de una partida, sea contra la IA o en red. */
export interface PlayableGame {
  readonly chess: Chess;
  readonly record: GameRecord;
  readonly playerColor: Color;
  readonly isOver: boolean;
  /** Le toca al rival (la IA pensando o la otra persona). */
  readonly thinking: boolean;
  start(): Promise<void>;
  dispose(): void;
  movable(): Map<string, string[]> | null;
  needsPromotion(from: string, to: string): boolean;
  playerMove(from: string, to: string, promotion?: string): Promise<void>;
  resign(): void;
  whenAnalysed(): Promise<void>;
}

/** Evaluación de una posición; las posiciones finales no necesitan motor. */
export function analysePosition(engine: Engine, fen: string): Promise<{ score?: Score; bestUci?: string }> {
  const c = new Chess(fen);
  if (c.isCheckmate()) return Promise.resolve({ score: { cp: c.turn() === 'w' ? -10000 : 10000 } });
  if (c.isGameOver()) return Promise.resolve({ score: { cp: 0 } });
  return engine.analyse(fen).catch(() => ({}));
}

export function newId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export class Game implements PlayableGame {
  readonly chess = new Chess();
  record: GameRecord;
  private timer = new MoveTimer();
  /** Análisis de la posición actual, en curso o terminado. */
  private currentAnalysis: Promise<{ score?: Score; bestUci?: string }> | null = null;
  private disposed = false;
  thinking = false;

  constructor(
    private engine: Engine,
    private events: GameEvents,
    opts: { playerColor: Color; aiLevel: number; exploit?: boolean } | { resume: GameRecord },
    /** Tu perfil, para la IA que te conoce (null: aún no hay datos). */
    private profile: PlayerProfile | null = null,
  ) {
    if ('resume' in opts) {
      this.record = opts.resume;
      for (const m of this.record.moves) this.chess.move(m.san);
    } else {
      this.record = {
        id: newId(),
        schema: SCHEMA_VERSION,
        startedAt: new Date().toISOString(),
        mode: 'vs-ai',
        playerColor: opts.playerColor,
        aiLevel: opts.aiLevel,
        ...(opts.exploit ? { aiExploit: true } : {}),
        result: '*',
        termination: 'ongoing',
        pgn: '',
        moves: [],
      };
      void engine.newGame();
    }
    this.updatePgn();
  }

  get playerColor() {
    return this.record.playerColor;
  }
  get isOver() {
    return this.record.result !== '*';
  }
  get playerToMove() {
    return !this.isOver && !this.thinking && this.chess.turn() === this.playerColor;
  }

  /** Arranca (o reanuda) el flujo: si le toca a la IA, mueve. */
  async start() {
    await this.engine.ready;
    await this.persist();
    this.analyseCurrent();
    if (this.chess.turn() === this.playerColor) this.timer.reset();
    else await this.engineMove();
    this.events.onChange();
  }

  /** Se resuelve cuando todas las jugadas hechas tienen su evaluación. */
  async whenAnalysed() {
    await this.currentAnalysis;
    await this.persist();
  }

  dispose() {
    this.disposed = true;
    // Una partida dejada a medias queda registrada como abandonada (sin
    // resultado): también es un dato de comportamiento.
    if (!this.isOver && this.record.moves.length > 0) {
      this.record.termination = 'abandoned';
      this.record.endedAt = new Date().toISOString();
      void this.persist();
    }
  }

  /** Jugadas legales del jugador, en el formato que espera el tablero. */
  movable(): Map<string, string[]> | null {
    if (!this.playerToMove) return null;
    const map = new Map<string, string[]>();
    for (const m of this.chess.moves({ verbose: true })) {
      const list = map.get(m.from) ?? [];
      if (!list.includes(m.to)) list.push(m.to);
      map.set(m.from, list);
    }
    return map;
  }

  needsPromotion(from: string, to: string): boolean {
    return this.chess.moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion);
  }

  async playerMove(from: string, to: string, promotion?: string) {
    if (!this.playerToMove) return;
    const timeMs = this.timer.elapsed();
    await this.applyMove({ from, to, promotion }, 'player', timeMs);
    if (!this.isOver && !this.disposed) await this.engineMove();
  }

  private async engineMove() {
    this.thinking = true;
    this.events.onThinking(true);
    this.events.onChange();
    const t0 = performance.now();
    try {
      // Primero el análisis objetivo (para el registro), luego la jugada con
      // la fuerza del nivel. Comparten el motor, así que van en serie.
      await this.currentAnalysis;
      const fen = this.chess.fen();
      const exploit = this.record.aiExploit && this.profile;
      const found = await this.engine.play(fen, this.record.aiLevel, exploit ? 4 : 1);
      if (this.disposed) return;
      const pick = exploit
        ? chooseMove(this.profile, fen, this.record.moves.length + 1, found.bestUci, found.lines ?? [])
        : { uci: found.bestUci, exploited: false };
      const bestUci = pick.uci;
      const move = { from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4], exploit: pick.exploited };
      // Pausa mínima para que la jugada de la IA no sea instantánea a ojos humanos.
      const wait = 350 - (performance.now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.thinking = false;
      await this.applyMove(move, 'engine', Math.round(performance.now() - t0));
    } catch (err) {
      this.events.onError(`El motor falló: ${String(err)}`);
    } finally {
      this.thinking = false;
      this.events.onThinking(false);
      if (!this.disposed) {
        this.timer.reset();
        this.events.onChange();
      }
    }
  }

  private async applyMove(
    input: { from: string; to: string; promotion?: string; exploit?: boolean },
    by: 'player' | 'engine',
    timeMs: number,
  ) {
    const fenBefore = this.chess.fen();
    const analysisBefore = this.currentAnalysis;
    let move: Move;
    try {
      move = this.chess.move({ from: input.from, to: input.to, promotion: input.promotion });
    } catch {
      return; // ilegal: el tablero ya lo impide, esto es solo defensa
    }
    const rec: MoveRecord = {
      ply: this.record.moves.length + 1,
      color: move.color,
      by,
      san: move.san,
      uci: move.from + move.to + (move.promotion ?? ''),
      fenBefore,
      timeMs,
    };
    if (input.exploit) rec.exploit = true;
    this.record.moves.push(rec);
    this.checkEnd();
    this.updatePgn();
    this.events.onChange();
    await this.persist();

    // Completa las evaluaciones en segundo plano sin bloquear el juego.
    void analysisBefore?.then((a) => {
      rec.evalBefore = a.score;
      rec.bestUci = a.bestUci;
    });
    this.analyseCurrent();
    void this.currentAnalysis?.then(async (a) => {
      rec.evalAfter = a.score;
      await this.persist();
      if (!this.disposed) this.events.onAnalysis?.(rec);
    });
  }

  private analyseCurrent() {
    if (this.chess.isCheckmate()) {
      // Quien tiene el turno está mateado.
      const score: Score = { cp: this.chess.turn() === 'w' ? -10000 : 10000 };
      this.currentAnalysis = Promise.resolve({ score });
    } else if (this.chess.isGameOver()) {
      this.currentAnalysis = Promise.resolve({ score: { cp: 0 } });
    } else {
      const fen = this.chess.fen();
      this.currentAnalysis = this.engine.analyse(fen).catch(() => ({}));
    }
  }

  private checkEnd() {
    const c = this.chess;
    let result: Result = '*';
    let termination: Termination = 'ongoing';
    if (c.isCheckmate()) {
      result = c.turn() === 'w' ? '0-1' : '1-0';
      termination = 'checkmate';
    } else if (c.isStalemate()) termination = 'stalemate';
    else if (c.isThreefoldRepetition()) termination = 'repetition';
    else if (c.isInsufficientMaterial()) termination = 'insufficient';
    else if (c.isDraw()) termination = 'fifty-moves';
    if (termination !== 'ongoing' && result === '*') result = '1/2-1/2';
    if (result !== '*') this.finish(result, termination);
  }

  resign() {
    if (this.isOver) return;
    this.finish(this.playerColor === 'w' ? '0-1' : '1-0', 'resign');
    this.updatePgn();
    void this.persist();
    this.events.onChange();
  }

  private finish(result: Result, termination: Termination) {
    this.record.result = result;
    this.record.termination = termination;
    this.record.endedAt = new Date().toISOString();
  }

  private updatePgn() {
    const r = this.record;
    const date = r.startedAt.slice(0, 10).replace(/-/g, '.');
    const human = 'Jugador';
    const ai = `IA nivel ${r.aiLevel}`;
    this.chess.setHeader('Event', 'Partida contra la IA');
    this.chess.setHeader('Date', date);
    this.chess.setHeader('White', r.playerColor === 'w' ? human : ai);
    this.chess.setHeader('Black', r.playerColor === 'b' ? human : ai);
    this.chess.setHeader('Result', r.result);
    let pgn = this.chess.pgn();
    // chess.js no añade el resultado al final del movetext si la partida acabó
    // por abandono; lo forzamos para que el PGN sea válido.
    if (r.result !== '*' && !pgn.trimEnd().endsWith(r.result)) pgn = pgn.trimEnd() + ' ' + r.result;
    r.pgn = pgn;
  }

  private persist() {
    return saveGame(this.record).catch((e) => this.events.onError(`No se pudo guardar: ${String(e)}`));
  }
}
