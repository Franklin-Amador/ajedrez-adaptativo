// Controlador de una partida contra la IA: reglas (chess.js, o el módulo 960),
// turnos, reloj, cronómetro por jugada, análisis para el registro y guardado
// incremental.

import { Chess, type Move } from 'chess.js';
import { createChess, engineFen } from '../shared/chess960.js';
import { aiThinkMs, parseTimeControl, remainingMs, type TimeControl } from './clock';
import { Engine } from './engine';
import { chooseMove, type PlayerProfile } from './exploit';
import { deleteGame, saveGame } from './storage';
import { AI_REV, SCHEMA_VERSION, type Color, type GameRecord, type MoveRecord, type Result, type Score, type Termination } from './types';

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

/** Reloj tal como se muestra: lo que queda ahora a cada uno y de quién corre. */
export interface ClockView {
  w: number;
  b: number;
  running: Color | null;
}

/** Solo rey, o rey y una pieza menor: no puede dar mate (tablas si el rival pierde por tiempo). */
export function cannotMate(chess: Chess, color: Color): boolean {
  const pieces = chess.board().flat().filter((p) => p && p.color === color && p.type !== 'k');
  return pieces.length === 0 || (pieces.length === 1 && (pieces[0]!.type === 'n' || pieces[0]!.type === 'b'));
}

/** Final que marca el tablero (mate o tablas de reglamento), o null si se sigue jugando. */
export function boardEnd(c: Chess): { result: Result; termination: Termination } | null {
  if (c.isCheckmate()) return { result: c.turn() === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
  const draw = (termination: Termination) => ({ result: '1/2-1/2' as const, termination });
  if (c.isStalemate()) return draw('stalemate');
  if (c.isThreefoldRepetition()) return draw('repetition');
  if (c.isInsufficientMaterial()) return draw('insufficient');
  if (c.isDraw()) return draw('fifty-moves');
  return null;
}

/** Casillas a las que puede ir cada pieza. En 960 el rey también va a g/c para enrocar. */
export function movableMap(chess: Chess): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const m of chess.moves({ verbose: true }) as (Move & { kingTo?: string })[]) {
    const list = map.get(m.from) ?? [];
    for (const to of [m.to, m.kingTo]) if (to && to !== m.from && !list.includes(to)) list.push(to);
    map.set(m.from, list);
  }
  return map;
}

/** Lo que la interfaz necesita de una partida, sea contra la IA, en red o en el mismo teléfono. */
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
  /** Relojes, o null si la partida no tiene. */
  clock(): ClockView | null;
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

export interface NewGameOptions {
  playerColor: Color;
  aiLevel: number;
  exploit?: boolean;
  /** Ritmo, p. ej. "5+3"; sin él, sin reloj. */
  timeControl?: string;
  /** Posición de salida 960 (sin ella, ajedrez normal). */
  startFen960?: string;
}

export class Game implements PlayableGame {
  readonly chess: Chess;
  record: GameRecord;
  private timer = new MoveTimer();
  private tc: TimeControl | null;
  /** Desde cuándo corre el reloj de la IA (tras el análisis para el registro). */
  private aiTurnStart: number | null = null;
  private flagWatch = 0;
  /** Análisis de la posición actual, en curso o terminado. */
  private currentAnalysis: Promise<{ score?: Score; bestUci?: string }> | null = null;
  private disposed = false;
  /** Se dejó sin jugadas: borrada del historial, no se vuelve a guardar. */
  private discarded = false;
  thinking = false;

  constructor(
    private engine: Engine,
    private events: GameEvents,
    opts: NewGameOptions | { resume: GameRecord },
    /** Tu perfil, para la IA que te conoce (null: aún no hay datos). */
    private profile: PlayerProfile | null = null,
  ) {
    if ('resume' in opts) {
      this.record = opts.resume;
      this.chess = createChess(this.record.variant, this.record.startFen);
      for (const m of this.record.moves) this.chess.move(m.san);
    } else {
      this.record = {
        id: newId(),
        schema: SCHEMA_VERSION,
        startedAt: new Date().toISOString(),
        mode: 'vs-ai',
        playerColor: opts.playerColor,
        aiLevel: opts.aiLevel,
        aiRev: AI_REV,
        ...(opts.exploit ? { aiExploit: true } : {}),
        ...(parseTimeControl(opts.timeControl) ? { timeControl: opts.timeControl } : {}),
        ...(opts.startFen960 ? { variant: '960' as const, startFen: opts.startFen960 } : {}),
        result: '*',
        termination: 'ongoing',
        pgn: '',
        moves: [],
      };
      this.chess = createChess(this.record.variant, this.record.startFen);
      void engine.newGame();
    }
    this.tc = parseTimeControl(this.record.timeControl);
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
    if (this.disposed) return;
    await this.persist();
    if (this.disposed) return;
    this.analyseCurrent();
    if (this.tc && !this.isOver) this.flagWatch = window.setInterval(() => this.checkPlayerTime(), 200);
    if (this.chess.turn() === this.playerColor) this.timer.reset();
    else await this.engineMove();
    this.events.onChange();
  }

  /** Lo que le queda a cada uno, descontando el turno en curso. */
  clock(): ClockView | null {
    if (!this.tc) return null;
    const left = remainingMs(this.record.moves, this.tc);
    // Perdió por tiempo quien tenía el turno: su reloj se quedó en cero.
    if (this.record.termination === 'timeout') left[this.chess.turn()] = 0;
    let running: Color | null = null;
    // Como en las salas, el reloj arranca tras la primera jugada de las blancas.
    if (!this.isOver && this.record.moves.length > 0) {
      const turn = this.chess.turn();
      if (turn === this.playerColor && !this.thinking) {
        running = turn;
        left[turn] -= this.timer.elapsed();
      } else if (turn !== this.playerColor && this.aiTurnStart !== null) {
        running = turn;
        left[turn] -= performance.now() - this.aiTurnStart;
      }
    }
    return { w: Math.max(0, left.w), b: Math.max(0, left.b), running };
  }

  /** ¿Se te acabó el tiempo? Entonces pierdes (o tablas si la IA no puede dar mate). */
  private checkPlayerTime(): boolean {
    const view = this.clock();
    if (!view || view.running !== this.playerColor || view[this.playerColor] > 0) return false;
    this.flag(this.playerColor);
    return true;
  }

  private flag(color: Color) {
    if (this.isOver) return;
    const other: Color = color === 'w' ? 'b' : 'w';
    this.finish(cannotMate(this.chess, other) ? '1/2-1/2' : other === 'w' ? '1-0' : '0-1', 'timeout');
    this.updatePgn();
    void this.persist();
    this.events.onChange();
  }

  /** Se resuelve cuando todas las jugadas hechas tienen su evaluación. */
  async whenAnalysed() {
    await this.currentAnalysis;
    await this.persist();
  }

  dispose() {
    this.disposed = true;
    clearInterval(this.flagWatch);
    // Una partida dejada a medias queda registrada como abandonada (sin
    // resultado): también es un dato de comportamiento.
    if (!this.isOver && this.record.moves.length > 0) {
      this.record.termination = 'abandoned';
      this.record.endedAt = new Date().toISOString();
      void this.persist();
    } else if (!this.isOver) {
      this.discarded = true;
      void deleteGame(this.record.id).catch(() => undefined);
    }
  }

  /** Jugadas legales del jugador, en el formato que espera el tablero. */
  movable(): Map<string, string[]> | null {
    if (!this.playerToMove) return null;
    return movableMap(this.chess);
  }

  needsPromotion(from: string, to: string): boolean {
    return this.chess.moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion);
  }

  async playerMove(from: string, to: string, promotion?: string) {
    if (!this.playerToMove || this.checkPlayerTime()) return;
    const timeMs = this.timer.elapsed();
    await this.applyMove({ from, to, promotion }, 'player', timeMs);
    if (!this.isOver && !this.disposed) await this.engineMove();
  }

  private async engineMove() {
    this.thinking = true;
    this.events.onThinking(true);
    this.events.onChange();
    try {
      // Primero el análisis objetivo (para el registro), luego la jugada con
      // la fuerza del nivel. Comparten el motor, así que van en serie. El
      // análisis no gasta reloj de la IA: es para tu registro, no para jugar.
      const analysis = await this.currentAnalysis;
      if (this.disposed || this.isOver) return;
      const t0 = performance.now();
      if (this.tc && this.record.moves.length > 0) {
        this.aiTurnStart = t0;
        this.events.onChange();
      }
      const fen = this.chess.fen();
      const exploit = this.record.aiExploit && this.profile;
      const found = await this.engine.play(engineFen(this.chess), this.record.aiLevel, exploit ? 4 : 1);
      if (this.disposed || this.isOver) return;
      const pick = exploit
        ? chooseMove(this.profile, fen, this.record.moves.length + 1, found.bestUci, found.lines ?? [])
        : { uci: found.bestUci, exploited: false };
      const bestUci = pick.uci;
      const move = { from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4], exploit: pick.exploited };
      // Cuándo juega: con reloj, reparte su tiempo como una persona; sin él,
      // una pausa mínima para que la jugada no sea instantánea a ojos humanos.
      const used = performance.now() - t0;
      const clockOn = this.tc && this.record.moves.length > 0;
      const left = this.tc ? remainingMs(this.record.moves, this.tc)[this.chess.turn()] : Infinity;
      const target = clockOn
        ? aiThinkMs({
            leftMs: left,
            incMs: this.tc!.incMs,
            moveNumber: Math.floor(this.record.moves.length / 2) + 1,
            legalMoves: this.chess.moves().length,
            inCheck: this.chess.inCheck(),
            score: analysis?.score,
            random: Math.random(),
          })
        : 350;
      const wait = target - used;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (this.disposed || this.isOver) return;
      const timeMs = Math.round(Math.max(used, target));
      this.thinking = false;
      this.aiTurnStart = null;
      // También a la IA se le puede acabar el tiempo.
      if (clockOn && timeMs >= left) return this.flag(this.chess.turn());
      await this.applyMove(move, 'engine', timeMs);
    } catch (err) {
      this.events.onError(`El motor falló: ${String(err)}`);
    } finally {
      this.thinking = false;
      this.aiTurnStart = null;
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
      this.currentAnalysis = this.engine.analyse(engineFen(this.chess)).catch(() => ({}));
    }
  }

  private checkEnd() {
    const end = boardEnd(this.chess);
    if (end) this.finish(end.result, end.termination);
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
    if (this.tc) this.chess.setHeader('TimeControl', `${this.tc.initialMs / 1000}+${this.tc.incMs / 1000}`);
    let pgn = this.chess.pgn();
    // chess.js no añade el resultado al final del movetext si la partida acabó
    // por abandono; lo forzamos para que el PGN sea válido.
    if (r.result !== '*' && !pgn.trimEnd().endsWith(r.result)) pgn = pgn.trimEnd() + ' ' + r.result;
    r.pgn = pgn;
  }

  private persist() {
    if (this.discarded) return Promise.resolve();
    return saveGame(this.record).catch((e) => this.events.onError(`No se pudo guardar: ${String(e)}`));
  }
}
