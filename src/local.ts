// Partida de dos personas en el mismo teléfono. Mueven por turnos los dos
// bandos; no hay servidor ni rival "de la app". El motor solo analiza en
// segundo plano para el repaso del final: durante la partida no se enseña nada.
//
// No es una partida "tuya" (podrías llevar tú los dos colores), así que no
// cuenta para estadísticas, logros, la IA que te conoce ni la nube: sus
// jugadas llevan by: 'local' y su modo es 'local' (ver isOwnGame en types.ts).

import type { Chess } from 'chess.js';
import { createChess, engineFen } from '../shared/chess960.js';
import { parseTimeControl, remainingMs, type TimeControl } from './clock';
import type { Engine } from './engine';
import { boardEnd, cannotMate, movableMap, MoveTimer, newId, type ClockView, type PlayableGame } from './game';
import { deleteGame, saveGame } from './storage';
import { SCHEMA_VERSION, type Color, type GameRecord, type Result, type Score, type Termination } from './types';

export interface LocalOptions {
  whiteName?: string;
  blackName?: string;
  /** Ritmo, p. ej. "5+3"; sin él, sin reloj. */
  timeControl?: string;
  /** Posición de salida 960 (sin ella, ajedrez normal). */
  startFen960?: string;
}

export interface LocalEvents {
  onChange: () => void;
  onError: (msg: string) => void;
}

/** Lo que se cambia en las pruebas, que no tienen pantalla ni IndexedDB. */
export interface LocalDeps {
  timer: Pick<MoveTimer, 'reset' | 'elapsed'>;
  save: (g: GameRecord) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
}

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

const cleanName = (v: string | undefined) => v?.replace(/\s+/g, ' ').trim().slice(0, 24) || undefined;

/** Nombre de un bando, o su color si no se puso ("Blancas"). */
export function sideName(rec: GameRecord, color: Color): string {
  return (color === 'w' ? rec.whiteName : rec.blackName) ?? (color === 'w' ? 'Blancas' : 'Negras');
}

/** "Ganó Ana", "Ganaron las negras" o "Tablas"; null si no terminó. */
export function localOutcome(rec: GameRecord): string | null {
  if (rec.result === '*') return null;
  if (rec.result === '1/2-1/2') return 'Tablas';
  const color: Color = rec.result === '1-0' ? 'w' : 'b';
  const name = color === 'w' ? rec.whiteName : rec.blackName;
  return name ? `Ganó ${name}` : `Ganaron las ${color === 'w' ? 'blancas' : 'negras'}`;
}

/** Revancha: los mismos, con los colores cambiados. El 960 lleva una posición nueva. */
export function rematchOptions(rec: GameRecord, startFen960?: string): LocalOptions {
  return {
    whiteName: rec.blackName,
    blackName: rec.whiteName,
    timeControl: rec.timeControl,
    ...(rec.variant === '960' && startFen960 ? { startFen960 } : {}),
  };
}

type Analysis = { score?: Score; bestUci?: string };

export class LocalGame implements PlayableGame {
  chess: Chess;
  readonly record: GameRecord;
  readonly thinking = false;
  private tc: TimeControl | null;
  private timer: LocalDeps['timer'];
  private save: LocalDeps['save'];
  private flagWatch: ReturnType<typeof setInterval> | undefined;
  /** Análisis de la posición tras k jugadas. */
  private analyses: Promise<Analysis>[] = [];
  private disposed = false;
  private remove: LocalDeps['remove'];
  /** Se dejó sin jugadas: borrada del historial, no se vuelve a guardar. */
  private discarded = false;

  constructor(
    private engine: Pick<Engine, 'ready' | 'analyse' | 'newGame'>,
    private events: LocalEvents,
    opts: LocalOptions | { resume: GameRecord },
    deps: Partial<LocalDeps> = {},
  ) {
    this.timer = deps.timer ?? new MoveTimer();
    this.save = deps.save ?? saveGame;
    this.remove = deps.remove ?? deleteGame;
    if ('resume' in opts) this.record = opts.resume;
    else {
      const whiteName = cleanName(opts.whiteName);
      const blackName = cleanName(opts.blackName);
      this.record = {
        id: newId(),
        schema: SCHEMA_VERSION,
        startedAt: new Date().toISOString(),
        mode: 'local',
        playerColor: 'w', // ninguno eres tú: solo dice quién empieza abajo
        aiLevel: 0,
        ...(whiteName ? { whiteName } : {}),
        ...(blackName ? { blackName } : {}),
        ...(parseTimeControl(opts.timeControl) ? { timeControl: opts.timeControl } : {}),
        ...(opts.startFen960 ? { variant: '960' as const, startFen: opts.startFen960 } : {}),
        result: '*',
        termination: 'ongoing',
        pgn: '',
        moves: [],
      };
      void engine.newGame();
    }
    this.chess = this.replay();
    this.tc = parseTimeControl(this.record.timeControl);
    this.updatePgn();
  }

  private replay(): Chess {
    const c = createChess(this.record.variant, this.record.startFen);
    for (const m of this.record.moves) c.move(m.san);
    return c;
  }

  get playerColor(): Color {
    return this.record.playerColor;
  }
  get isOver() {
    return this.record.result !== '*';
  }
  /** ¿Tiene ese bando alguna jugada suya que deshacer? */
  canUndo(color: Color) {
    return !this.isOver && this.record.moves.some((m) => m.color === color);
  }

  async start() {
    this.timer.reset();
    if (this.tc && !this.isOver) this.flagWatch = setInterval(() => this.checkTime(), 200);
    this.analysePending();
    this.events.onChange();
    await this.persist();
  }

  clock(): ClockView | null {
    if (!this.tc) return null;
    const left = remainingMs(this.record.moves, this.tc);
    const turn = this.chess.turn();
    if (this.record.termination === 'timeout') left[turn] = 0;
    // Como en las salas y contra la IA, arranca tras la primera jugada.
    const running = !this.isOver && this.record.moves.length > 0 ? turn : null;
    if (running) left[running] -= this.timer.elapsed();
    return { w: Math.max(0, left.w), b: Math.max(0, left.b), running };
  }

  /** ¿Se acabó el tiempo de quien tiene el turno? Pierde (o tablas, si no hay mate posible). */
  checkTime(): boolean {
    const view = this.clock();
    if (!view?.running || view[view.running] > 0) return false;
    const winner = other(view.running);
    this.end(cannotMate(this.chess, winner) ? '1/2-1/2' : winner === 'w' ? '1-0' : '0-1', 'timeout');
    return true;
  }

  movable(): Map<string, string[]> | null {
    return this.isOver ? null : movableMap(this.chess);
  }

  needsPromotion(from: string, to: string): boolean {
    return this.chess.moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion);
  }

  async playerMove(from: string, to: string, promotion?: string) {
    if (this.isOver || this.disposed || this.checkTime()) return;
    const timeMs = this.timer.elapsed();
    const fenBefore = this.chess.fen();
    let move;
    try {
      move = this.chess.move({ from, to, promotion });
    } catch {
      return; // ilegal: el tablero ya lo impide
    }
    this.record.moves.push({
      ply: this.record.moves.length + 1,
      color: move.color,
      by: 'local',
      san: move.san,
      uci: move.from + move.to + (move.promotion ?? ''),
      fenBefore,
      timeMs,
    });
    this.timer.reset();
    const over = boardEnd(this.chess);
    if (over) this.finish(over.result, over.termination);
    this.changed();
    this.analysePending();
    await this.persist();
  }

  /**
   * Deshace hasta la última jugada de ese bando, que vuelve a tener el turno:
   * una jugada si el otro aún no respondió, o dos. El tiempo de lo deshecho
   * vuelve a cada reloj y lo que llevaba pensando el del turno no se le cobra.
   */
  undo(color: Color) {
    if (!this.canUndo(color)) return;
    while (this.record.moves.pop()!.color !== color);
    this.chess = this.replay();
    this.analyses.length = Math.min(this.analyses.length, this.record.moves.length + 1);
    this.timer.reset();
    this.changed();
    void this.persist();
  }

  /** Se rinde el bando que diga (por defecto, quien tiene el turno). */
  resign(color: Color = this.chess.turn()) {
    if (!this.isOver) this.end(color === 'w' ? '0-1' : '1-0', 'resign');
  }

  /** Tablas de mutuo acuerdo: están los dos delante, no hay oferta que esperar. */
  agreeDraw() {
    if (!this.isOver) this.end('1/2-1/2', 'agreement');
  }

  async whenAnalysed() {
    await Promise.all(this.analyses);
    await this.persist();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.flagWatch);
    if (!this.isOver && this.record.moves.length > 0) {
      this.record.termination = 'abandoned';
      this.record.endedAt = new Date().toISOString();
      void this.persist();
    } else if (!this.isOver) {
      this.discarded = true;
      void this.remove(this.record.id).catch(() => undefined);
    }
  }

  /**
   * Analiza las posiciones que falten y reparte los resultados: la posición k
   * es la de antes de la jugada k y la de después de la k-1.
   */
  private analysePending() {
    const c = createChess(this.record.variant, this.record.startFen);
    for (let k = 0; k <= this.record.moves.length; k++) {
      const m = this.record.moves[k];
      // Partida reanudada: lo que ya venía analizado no se repite.
      const p = (this.analyses[k] ??= m?.evalBefore
        ? Promise.resolve({ score: m.evalBefore, bestUci: m.bestUci })
        : this.analyse(c));
      void p.then((a) => {
        if (this.analyses[k] !== p || !a.score) return; // se deshizo: esa posición ya no está
        const next = this.record.moves[k];
        const prev = this.record.moves[k - 1];
        if (next) Object.assign(next, { evalBefore: a.score, bestUci: a.bestUci });
        if (prev) prev.evalAfter = a.score;
      });
      if (m) c.move(m.san);
    }
  }

  private analyse(c: Chess): Promise<Analysis> {
    if (c.isCheckmate()) return Promise.resolve({ score: { cp: c.turn() === 'w' ? -10000 : 10000 } });
    if (c.isGameOver()) return Promise.resolve({ score: { cp: 0 } });
    const fen = engineFen(c);
    return this.engine.ready.then(() => this.engine.analyse(fen)).catch(() => ({}));
  }

  private end(result: Result, termination: Termination) {
    this.finish(result, termination);
    this.changed();
    void this.persist();
  }

  private finish(result: Result, termination: Termination) {
    clearInterval(this.flagWatch);
    this.record.result = result;
    this.record.termination = termination;
    this.record.endedAt = new Date().toISOString();
  }

  private changed() {
    this.updatePgn();
    this.events.onChange();
  }

  private updatePgn() {
    const r = this.record;
    this.chess.setHeader('Event', 'Partida en el mismo teléfono');
    this.chess.setHeader('Date', r.startedAt.slice(0, 10).replace(/-/g, '.'));
    this.chess.setHeader('White', sideName(r, 'w'));
    this.chess.setHeader('Black', sideName(r, 'b'));
    this.chess.setHeader('Result', r.result);
    if (this.tc) this.chess.setHeader('TimeControl', `${this.tc.initialMs / 1000}+${this.tc.incMs / 1000}`);
    let pgn = this.chess.pgn();
    if (r.result !== '*' && !pgn.trimEnd().endsWith(r.result)) pgn = pgn.trimEnd() + ' ' + r.result;
    r.pgn = pgn;
  }

  private persist() {
    if (this.discarded) return Promise.resolve();
    return this.save(this.record).catch((e) => this.events.onError(`No se pudo guardar: ${String(e)}`));
  }
}
