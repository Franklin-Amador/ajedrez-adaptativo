// Problemas de mate: el reto diario (colección de Lichess, CC0) y tus mates
// perdidos (posiciones de tus partidas donde había mate y no lo viste).
//
// Dos formas de comprobar las jugadas:
// - 'line': el problema trae la solución. Vale la jugada de la solución o
//   cualquier jugada que dé mate en el acto. En la colección, las demás
//   jugadas del que resuelve son "únicas" (cualquier otra pierde el mate o lo
//   alarga), así que no hace falta el motor y funciona sin conexión.
// - 'engine': solo se sabe que hay mate en N (tus partidas). Stockfish dice si
//   tu jugada sigue forzando el mate en lo que queda y cuál es la defensa.

import { Chess, type Move } from 'chess.js';
import type { Color, GameRecord, Score } from './types';

export interface Puzzle {
  id: string;
  /** Posición que se enseña (ya con la última jugada del rival hecha). */
  fen: string;
  /** Última jugada del rival, para marcarla en el tablero. */
  last?: string;
  /** Mate en N jugadas tuyas. */
  mate: number;
  /** Solución completa en UCI ('line') o solo la primera jugada buena ('engine'). */
  solution: string[];
  check: 'line' | 'engine';
  rating?: number;
}

/** Fila del archivo public/puzzles.json: [id, fen, última, solución, dificultad]. */
export type PuzzleRow = [string, string, string, string, number];

export function fromRow([id, fen, last, sol, rating]: PuzzleRow): Puzzle {
  const solution = sol.split(' ');
  return { id, fen, last, solution, mate: Math.ceil(solution.length / 2), check: 'line', rating };
}

/** Lo que el motor tiene que responder para comprobar una jugada en modo 'engine'. */
export type Analyse = (fen: string) => Promise<{ bestUci: string; score?: Score }>;

export type MoveVerdict =
  | { ok: false }
  | { ok: true; solved: true }
  | { ok: true; solved: false; reply: string };

const toUci = (m: Move) => m.from + m.to + (m.promotion ?? '');

export class PuzzleRun {
  readonly chess: Chess;
  readonly solver: Color;
  /** Jugadas hechas desde la posición inicial (tuyas y del rival). */
  readonly played: string[] = [];
  /** Intentos: 1 + jugadas falladas + pistas. */
  attempts = 1;
  solved = false;
  gaveUp = false;
  /** Pista pedida en esta jugada (cuenta una vez). */
  hinted = false;
  /** Te has salido de la solución de la colección (otro mate igual de corto). */
  private offLine = false;

  constructor(
    readonly puzzle: Puzzle,
    private analyse?: Analyse,
  ) {
    this.chess = new Chess(puzzle.fen);
    this.solver = this.chess.turn();
  }

  get over() {
    return this.solved || this.gaveUp;
  }

  /** Jugadas tuyas que quedan para dar mate. */
  get movesLeft() {
    return this.puzzle.mate - Math.ceil(this.played.length / 2);
  }

  /** Jugada buena conocida en esta posición (pista y solución), si la hay. */
  expected(): string | null {
    const i = this.played.length;
    if (this.puzzle.check === 'line' && !this.offLine) return this.puzzle.solution[i] ?? null;
    return i === 0 ? this.puzzle.solution[0] : null;
  }

  /** Completa la promoción con la pieza de la solución (o dama). */
  normalize(from: string, to: string): string {
    const exp = this.expected();
    const piece = this.chess.get(from as never);
    const promotes = piece?.type === 'p' && (to[1] === '8' || to[1] === '1');
    if (!promotes) return from + to;
    return exp && exp.startsWith(from + to) && exp.length === 5 ? exp : `${from}${to}q`;
  }

  /**
   * Prueba tu jugada. Si vale, queda hecha (y la respuesta del rival, que
   * hay que aplicar con `applyReply`); si no, el tablero no cambia y cuenta
   * un intento más.
   */
  async tryMove(uci: string): Promise<MoveVerdict> {
    if (this.over || this.chess.turn() !== this.solver) return { ok: false };
    const probe = new Chess(this.chess.fen());
    let mv: Move;
    try {
      mv = probe.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      return { ok: false }; // ilegal: no cuenta como intento
    }
    const move = toUci(mv);
    if (probe.isCheckmate()) {
      this.commit(move);
      this.solved = true;
      return { ok: true, solved: true };
    }
    const reply = await this.judge(move, probe);
    if (!reply) {
      this.attempts++;
      return { ok: false };
    }
    this.commit(move);
    this.hinted = false;
    return { ok: true, solved: false, reply };
  }

  /** Respuesta del rival tras una jugada buena. */
  applyReply(uci: string) {
    this.commit(uci);
  }

  /** Pista: la pieza que hay que mover. Cuenta como un intento (una vez por jugada). */
  hint(): string | null {
    const exp = this.expected();
    if (exp && !this.hinted) {
      this.hinted = true;
      this.attempts++;
    }
    return exp?.slice(0, 2) ?? null;
  }

  giveUp() {
    if (!this.solved) this.gaveUp = true;
  }

  private commit(uci: string) {
    this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.played.push(uci);
  }

  /** Respuesta del rival si la jugada vale; null si no. */
  private async judge(move: string, after: Chess): Promise<string | null> {
    const i = this.played.length;
    if (this.puzzle.check === 'line' && !this.offLine) {
      if (move === this.puzzle.solution[i]) return this.puzzle.solution[i + 1] ?? null;
      // Otra jugada que no da mate en el acto: en la colección no vale.
      return null;
    }
    if (!this.analyse) return null;
    // Modo motor: tu jugada debe seguir forzando mate en lo que te queda.
    const left = this.movesLeft - 1;
    const r = await this.analyse(after.fen());
    // La jugada buena que ya se conoce vale aunque la búsqueda corta no vea el mate entero.
    if (move === this.expected()) {
      this.offLine = true;
      return r.bestUci;
    }
    const mate = r.score?.mate;
    if (mate === undefined) return null;
    const forSolver = this.solver === 'w' ? mate : -mate;
    if (forSolver <= 0 || forSolver > left) return null;
    this.offLine = true;
    return r.bestUci;
  }
}

// --- Mates perdidos -----------------------------------------------------------


/** Como mucho, mates de hasta 5 jugadas: más largos no son un problema justo. */
const MAX_MISSED_MATE = 5;

export interface MissedMate extends Puzzle {
  gameId: string;
  date: string;
  /** Lo que jugaste (SAN). */
  playedSan: string;
  rival: string;
}

/**
 * Posiciones de tus partidas analizadas donde tenías mate forzado y lo
 * dejaste escapar (la jugada que hiciste ya no daba mate). Más recientes primero.
 */
export function missedMates(games: GameRecord[]): MissedMate[] {
  const out: MissedMate[] = [];
  for (const g of games) {
    g.moves.forEach((m, i) => {
      if (m.by !== 'player' || !m.evalBefore?.mate || !m.bestUci) return;
      const mine = m.color === 'w' ? m.evalBefore.mate : -m.evalBefore.mate;
      if (mine <= 0 || mine > MAX_MISSED_MATE || m.uci === m.bestUci || m.san.endsWith('#')) return;
      const after = m.evalAfter?.mate;
      if (after !== undefined && (m.color === 'w' ? after : -after) > 0) return; // seguía habiendo mate
      out.push({
        id: `${g.id}:${m.ply}`,
        gameId: g.id,
        fen: m.fenBefore,
        last: g.moves[i - 1]?.uci,
        mate: mine,
        solution: [m.bestUci],
        check: 'engine',
        date: g.startedAt,
        playedSan: m.san,
        rival: g.mode === 'vs-human' ? (g.opponentName ?? 'una persona') : `IA nivel ${g.aiLevel}`,
      });
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
