// El tablero grande del inicio en PC («La mesa»): tu partida a medias, el reto
// de hoy o el siguiente problema de práctica. Mover una pieza ahí abre la
// pantalla de siempre con esa jugada hecha; aquí no se juega nada por sí solo.

import { Chess } from 'chess.js';
import { Board, type BoardState } from './board';
import { dayKey, loadDaily } from './daily';
import type { PlayableGame } from './game';
import { loadPractice, type MateLen } from './practice';
import type { PieceType } from './pieces';
import type { Puzzle } from './puzzle';
import type { Color } from './types';

export interface MesaDeps {
  game: () => PlayableGame | null;
  /** Con quién es la partida a medias y a quién le toca. */
  describe: (g: PlayableGame) => { title: string; turn: string };
  daily: (day: string) => Promise<Puzzle>;
  practice: (mate: MateLen) => Promise<Puzzle | null>;
  moveGame: (from: string, to: string) => Promise<void>;
  moveDaily: (puzzleId: string, from: string, to: string) => Promise<void>;
  movePractice: (puzzleId: string, mate: MateLen, from: string, to: string) => Promise<void>;
  styleBoard: (b: Board) => void;
  dropBoard: (b: Board) => void;
}

/** game: partida a medias; daily: reto sin terminar; done: reto hecho; offline: no se pudo cargar. */
type Kind = 'game' | 'daily' | 'done' | 'offline';

interface Position {
  kind: Kind;
  kicker: string;
  title: string;
  board: BoardState;
  move?: (from: string, to: string) => Promise<void>;
}

const squaresOf = (c: Chess): BoardState['squares'] =>
  c.board().map((row) => row.map((p) => (p ? { type: p.type as PieceType, color: p.color } : null)));
const checkOf = (c: Chess) => (c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : undefined);
const sideName = (c: Color) => (c === 'w' ? 'blancas' : 'negras');

export class Mesa {
  private board: Board | null = null;
  private current: Position | null = null;
  private seq = 0;
  private moving = false;

  constructor(
    private root: HTMLElement,
    private holder: HTMLElement,
    private kicker: HTMLElement,
    private heading: HTMLElement,
    private deps: MesaDeps,
  ) {}

  /** Fuera del PC no hay tablero en el inicio. */
  destroy() {
    this.seq++;
    if (!this.board) return;
    this.deps.dropBoard(this.board);
    this.holder.replaceChildren();
    this.board = null;
    this.current = null;
    delete this.root.dataset.mesa;
  }

  async update() {
    const seq = ++this.seq;
    const pos = await this.position();
    if (seq !== this.seq) return;
    this.current = pos;
    this.root.dataset.mesa = pos.kind;
    this.kicker.textContent = pos.kicker;
    this.heading.textContent = pos.title;
    if (!this.board) {
      this.board = new Board(this.holder, (from, to) => void this.move(from, to));
      this.deps.styleBoard(this.board);
    }
    this.board.render(pos.board);
  }

  private async move(from: string, to: string) {
    if (this.moving || !this.current?.move) return;
    this.moving = true;
    try {
      await this.current.move(from, to);
    } finally {
      this.moving = false;
    }
  }

  private async position(): Promise<Position> {
    const g = this.deps.game();
    if (g && !g.isOver) return this.ongoing(g);
    const day = dayKey();
    const entry = loadDaily()[day];
    const done = entry?.status === 'ok' || entry?.status === 'fail';
    const date = new Date(`${day}T12:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' });
    try {
      if (!done) {
        const p = await this.deps.daily(day);
        return this.puzzle('daily', `Reto de hoy · ${date}`, p, (f, t) => this.deps.moveDaily(p.id, f, t));
      }
      const mate = loadPractice().mate;
      const p = await this.deps.practice(mate);
      if (!p) throw new Error('sin problemas');
      const how = entry.status === 'fail' ? 'te rendiste' : entry.attempts === 1 ? 'resuelto a la primera' : `resuelto en ${entry.attempts} intentos`;
      return this.puzzle('done', `Práctica · reto de hoy: ${how}`, p, (f, t) => this.deps.movePractice(p.id, mate, f, t));
    } catch {
      const c = new Chess();
      return {
        kind: 'offline',
        kicker: 'Sin conexión con los problemas',
        title: 'Juega una partida contra la IA',
        board: { squares: squaresOf(c), orientation: 'w', movable: null },
      };
    }
  }

  private puzzle(kind: Kind, kicker: string, p: Puzzle, move: Position['move']): Position {
    const c = new Chess(p.fen);
    const movable = new Map<string, string[]>();
    for (const m of c.moves({ verbose: true })) movable.set(m.from, [...(movable.get(m.from) ?? []), m.to]);
    return {
      kind,
      kicker,
      title: `Mate en ${p.mate}: juegan ${sideName(c.turn())}`,
      board: {
        squares: squaresOf(c),
        orientation: c.turn(),
        lastMove: p.last ? [p.last.slice(0, 2), p.last.slice(2, 4)] : undefined,
        check: checkOf(c),
        movable,
      },
      move,
    };
  }

  private ongoing(g: PlayableGame): Position {
    const { title, turn } = this.deps.describe(g);
    const local = g.record.mode === 'local';
    const last = g.record.moves.at(-1);
    const id = g.record.id;
    return {
      kind: 'game',
      kicker: `Tu partida a medias · ${turn}`,
      title,
      board: {
        squares: squaresOf(g.chess),
        orientation: g.playerColor,
        lastMove: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined,
        check: checkOf(g.chess),
        // Entre dos en un dispositivo no se mueve desde aquí: cada uno mira desde su lado.
        movable: local ? null : g.movable(),
      },
      move: async (from, to) => {
        if (this.deps.game()?.record.id === id) await this.deps.moveGame(from, to);
      },
    };
  }
}
