// Entrenador de remate: posiciones de tus partidas donde tenías una ventaja
// clara y la soltaste, y finales básicos para cuando no quedan de las tuyas.
// Se juegan hasta el mate contra el motor.
//
// La ventaja se mide con la curva de lichess (lichessPct): la de la
// clasificación (winPct) es más plana y casi nunca daría una posición por ganada.

import { Chess, type Square } from 'chess.js';
import { addDays, dayKey } from './daily';
import { MAX_GAMES } from './threats';
import { lichessPct } from './score';
import type { Color, GameRecord, MoveRecord, Score, Termination } from './types';

/** Probabilidad de ganar (0-100) que tenías que tener antes de tu jugada. */
const WIN_PCT = 80;
/** Puntos que tiene que bajar tu jugada para que la posición enseñe algo. */
const MIN_DROP = 15;
/** Si tras tu jugada quedas por debajo de esto, la ventaja se ha escapado. */
export const LOST_PCT = 65;
/** Con más piezas que estas al empezar, llegar al mate puede ser muy largo... */
export const CONTROL_PIECES = 10;
/** ...y tras estas jugadas seguidas sin fallo se puede dar por buena. */
export const CONTROL_MOVES = 10;
/** Tablas que, si tenías la ventaja, cuentan como haberla dejado escapar. */
const DRAWN: Termination[] = ['stalemate', 'repetition', 'fifty-moves'];

export interface FinishTask {
  id: string;
  fen: string;
  me: Color;
  /** Las de tus partidas. */
  gameId?: string;
  date?: string;
  rival?: string;
  /** Última jugada del rival, para marcarla en el tablero. */
  last?: string;
  /** Lo que jugaste (SAN). */
  playedSan?: string;
  /** Nombre de los finales básicos. */
  name?: string;
}

// --- Qué posiciones salen --------------------------------------------------------

/** ¿La partida se te fue de las manos con esta jugada, la última tuya? */
function wasted(g: GameRecord): boolean {
  if (DRAWN.includes(g.termination)) return true;
  return g.termination === 'timeout' && g.result === (g.playerColor === 'w' ? '0-1' : '1-0');
}

function toTask(g: GameRecord, m: MoveRecord, i: number): FinishTask | null {
  try {
    // El contador de 50 jugadas empieza de cero: si no, una partida que acabó
    // por esa regla volvería a ser tablas a la primera.
    const f = m.fenBefore.split(' ');
    f[4] = '0';
    const c = new Chess(f.join(' '));
    if (c.isGameOver() || c.turn() !== m.color) return null;
    return {
      id: `${g.id}:${m.ply}`,
      gameId: g.id,
      date: g.startedAt,
      rival: g.mode === 'vs-human' ? (g.opponentName ?? 'una persona') : `IA nivel ${g.aiLevel}`,
      fen: c.fen(),
      last: g.moves[i - 1]?.uci,
      me: m.color,
      playedSan: m.san,
    };
  } catch {
    return null; // partida importada con una posición rara
  }
}

/**
 * Como mucho una posición por partida: la última en la que, ganando claramente,
 * tu jugada estropeó la partida. Las partidas llegan de la más reciente a la
 * más antigua, y en ese orden salen.
 */
export function finishTasks(games: GameRecord[]): FinishTask[] {
  const out: FinishTask[] = [];
  for (const g of games.slice(0, MAX_GAMES)) {
    // En 960 el enroque lleva otra notación y en local no se sabe quién eras.
    if (g.mode === 'local' || g.variant === '960') continue;
    let isLast = true;
    for (let i = g.moves.length - 1; i >= 0; i--) {
      const m = g.moves[i];
      if (m.by !== 'player') continue;
      const last = isLast;
      isLast = false;
      if (!m.evalBefore || m.san.endsWith('#')) continue;
      const before = lichessPct(m.evalBefore, m.color);
      if (before < WIN_PCT) continue;
      const dropped = !!m.evalAfter && before - lichessPct(m.evalAfter, m.color) >= MIN_DROP;
      if (!dropped && !(last && wasted(g))) continue;
      const task = toTask(g, m, i);
      if (!task) continue;
      out.push(task);
      break;
    }
  }
  return out;
}

// --- Finales básicos ---------------------------------------------------------------

const basic = (id: string, name: string, fen: string): FinishTask => ({ id: `b:${id}`, name, fen, me: fen.split(' ')[1] as Color });

/**
 * La reserva, de fácil a difícil. Todos comprobados con Stockfish como ganados
 * para quien mueve y sin mate en 1. No cambiar los ids: guardan el progreso.
 */
export const BASICS: FinishTask[] = [
  basic('qq1', 'Dama y rey', '4k3/8/8/8/8/8/8/3QK3 w - - 0 1'),
  basic('rr1', 'Dos torres', 'r3k2r/8/8/8/8/8/8/4K3 b - - 0 1'),
  basic('qq2', 'Dama y rey', '8/8/8/4K3/8/8/8/1q2k3 b - - 0 1'),
  basic('rr2', 'Dos torres', '8/8/8/4k3/8/8/8/R3K2R w - - 0 1'),
  basic('pr1', 'El peón corre solo', '7k/8/8/1P6/8/8/8/K7 w - - 0 1'),
  basic('pr2', 'El peón corre solo', 'k7/8/8/8/1p6/8/8/7K b - - 0 1'),
  basic('r1', 'Torre y rey', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1'),
  basic('r2', 'Torre y rey', 'r3k3/8/8/8/4K3/8/8/8 b - - 0 1'),
  basic('p1', 'Rey y peón', '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1'),
  basic('p2', 'Rey y peón', '8/8/8/8/3p4/3k4/8/3K4 b - - 0 1'),
  basic('qp1', 'Dama contra peón', '4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1'),
  basic('qp2', 'Dama contra peón', '3qk3/8/8/8/6P1/8/8/4K3 b - - 0 1'),
  basic('p3', 'Rey delante del peón', '8/4k3/8/4K3/8/4P3/8/8 w - - 0 1'),
  basic('p4', 'Rey delante del peón', '8/8/2p5/8/2k5/8/2K5/8 b - - 0 1'),
  basic('r3', 'Torre y rey', '8/8/8/8/3k4/8/8/4K2R w - - 0 1'),
  basic('r4', 'Torre y rey', '4k2r/8/8/3K4/8/8/8/8 b - - 0 1'),
];

// --- Progreso (se queda en el dispositivo, como la práctica) ------------------------

const KEY = 'ajedrez.finish';
/** Una posición no dominada vuelve a salir pasados estos días. */
export const REPEAT_DAYS = 3;
const KEEP = 3000;

export interface FinishState {
  /** Posición -> día en que vuelve a tocar, o "" si ya está dominada. */
  due: Record<string, string>;
  /** Posiciones hechas. */
  done: number;
}

export function loadFinish(): FinishState {
  let raw: Partial<FinishState> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    // Guardado roto: se empieza de cero.
  }
  const due: Record<string, string> = {};
  if (raw.due && typeof raw.due === 'object') for (const [k, v] of Object.entries(raw.due)) if (typeof v === 'string') due[k] = v;
  return { due, done: Number.isInteger(raw.done) && raw.done! >= 0 ? raw.done! : 0 };
}

export function saveFinish(s: FinishState) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/**
 * Apunta una posición. Dominada solo si no volviste atrás ni pediste pista.
 * Con todos los básicos dominados, vuelven a empezar.
 */
export function recordFinish(s: FinishState, id: string, clean: boolean, today = dayKey()): FinishState {
  const { [id]: _old, ...rest } = s.due;
  const entries = [...Object.entries(rest), [id, clean ? '' : addDays(today, REPEAT_DAYS)]];
  const due: Record<string, string> = Object.fromEntries(entries.slice(-KEEP));
  if (BASICS.every((b) => due[b.id] === '')) for (const b of BASICS) delete due[b.id];
  return { due, done: s.done + 1 };
}

/** Las que tocan hoy: tuyas que vuelven, tuyas nuevas, básicos que vuelven, básicos nuevos. */
export function pendingFinish(own: FinishTask[], basics: FinishTask[], s: FinishState, today = dayKey()): FinishTask[] {
  const back = (t: FinishTask) => !!s.due[t.id] && s.due[t.id] <= today;
  const fresh = (t: FinishTask) => s.due[t.id] === undefined;
  return [...own.filter(back), ...own.filter(fresh), ...basics.filter(back), ...basics.filter(fresh)];
}

/**
 * La siguiente posición. El botón está siempre, así que si hoy no toca ninguna
 * se adelanta el básico que antes iba a volver.
 */
export function nextFinish(own: FinishTask[], s: FinishState, today = dayKey()): FinishTask {
  const waiting = BASICS.filter((b) => s.due[b.id]).sort((a, b) => s.due[a.id].localeCompare(s.due[b.id]));
  return pendingFinish(own, BASICS, s, today)[0] ?? waiting[0] ?? BASICS[0];
}

/** Básicos que aún no dominas. */
export const basicsLeft = (s: FinishState) => BASICS.filter((b) => s.due[b.id] !== '').length;

// --- Volver atrás -------------------------------------------------------------------
//
// El juicio es sobre la posición (< LOST_PCT), y la ventaja puede bajar poco a
// poco: se puede llegar a un punto desde el que ninguna jugada lo pasa. Por eso,
// al pararte dos veces seguidas en el mismo punto, se puede volver más atrás.
// `history` son las medias jugadas hechas; empiezas moviendo tú.

/** Paradas seguidas en el mismo punto (medias jugadas antes de tu jugada fallida). */
export interface Stops {
  point: number;
  count: number;
}

/** Tus jugadas en la línea actual. */
export const myMoves = (history: number) => Math.ceil(history / 2);

/**
 * Medias jugadas que hay que deshacer para volver a antes de tu última jugada
 * (`myTurn`: el rival llegó a responder). Con `further`, también la anterior y
 * su respuesta.
 */
export const undoPlies = (myTurn: boolean, further = false) => (myTurn ? 2 : 1) + (further ? 2 : 0);

export function noteStop(prev: Stops | null, history: number, myTurn: boolean): Stops {
  const point = history - undoPlies(myTurn);
  return { point, count: prev?.point === point ? prev.count + 1 : 1 };
}

/** ¿Se ofrece además volver más atrás? Nunca más allá de la posición inicial. */
export const canBackFurther = (s: Stops | null) => !!s && s.count >= 2 && s.point >= 2;

// --- Juicio y textos -------------------------------------------------------------------

export type FinishEnd = 'mate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty' | 'lost';

/**
 * ¿La partida ha acabado en tablas? Hace falta la partida entera (no una FEN
 * suelta) para ver la repetición.
 */
export function drawnBy(c: Chess): FinishEnd | null {
  if (c.isCheckmate()) return null;
  if (c.isStalemate()) return 'stalemate';
  if (c.isInsufficientMaterial()) return 'insufficient';
  if (c.isThreefoldRepetition()) return 'repetition';
  if (c.isDrawByFiftyMoves()) return 'fifty';
  return null;
}

/**
 * Juzga la jugada que acabas de hacer en `c`. `after` es la evaluación del
 * motor de la posición que dejas (no hace falta si la partida ha terminado).
 * null = se sigue jugando. Perder un mate forzado y seguir ganando no es fallo.
 */
export function judgeFinish(c: Chess, after?: Score): FinishEnd | null {
  if (c.isCheckmate()) return 'mate';
  const draw = drawnBy(c);
  if (draw) return draw;
  const me: Color = c.turn() === 'w' ? 'b' : 'w';
  return after && lichessPct(after, me) < LOST_PCT ? 'lost' : null;
}

/** En un ahogado, las casillas junto al rey a las que no puede ir (sin las que ocupan sus piezas). */
export function noEscape(fen: string): { king: string; squares: string[] } {
  const c = new Chess(fen);
  const side = c.turn();
  const king = c.findPiece({ type: 'k', color: side })[0];
  const free = new Set<string>(c.moves({ square: king, verbose: true }).map((m) => m.to));
  const [f, r] = [king.charCodeAt(0) - 97, Number(king[1])];
  const squares: string[] = [];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      const [x, y] = [f + df, r + dr];
      if ((!df && !dr) || x < 0 || x > 7 || y < 1 || y > 8) continue;
      const sq = `${String.fromCharCode(97 + x)}${y}` as Square;
      if (c.get(sq)?.color !== side && !free.has(sq)) squares.push(sq);
    }
  }
  return { king, squares };
}

const NAME: Record<string, string> = { p: 'tu peón', n: 'tu caballo', b: 'tu alfil', r: 'tu torre', q: 'tu dama' };
const list = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ni ${parts.at(-1)}`);

export function stalemateText(fen: string): string {
  const { squares } = noEscape(fen);
  const c = new Chess(fen);
  const others = c.board().flat().some((p) => p && p.color === c.turn() && p.type !== 'k');
  return [
    'Ahogado: el rey no está en jaque, pero no tiene a dónde ir. Son tablas.',
    squares.length ? `No puede ir a ${list(squares)}. ${squares.length > 1 ? 'Esas casillas llevan' : 'Esa casilla lleva'} una X.` : '',
    others ? 'Sus otras piezas tampoco se pueden mover.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** La respuesta del rival en una frase: qué te come, si come algo. */
export function replyText(san: string, captured?: string): string {
  return captured ? `El rival juega ${san} y se come ${NAME[captured]}.` : `El rival responde ${san}.`;
}
