// Entrenador de amenazas: posiciones de tus partidas donde tenías piezas en
// peligro y te equivocaste. Primero señalas cuáles son y después juegas.
//
// "En peligro" es que el rival gana material capturando ahí, contando la serie
// de capturas entera (con clavadas incluidas): es más fino que el `threatsOf`
// de exploit.ts, que solo necesita ser rápido. Los peones no cuentan.

import { Chess, type Square } from 'chess.js';
import { addDays, dayKey } from './daily';
import { isContested, winPct } from './score';
import type { Color, GameRecord, Score } from './types';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME: Record<string, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' };
const feminine = (type: string) => type === 'r' || type === 'q';
/** "el alfil" / "la torre". */
const theName = (type: string) => `${feminine(type) ? 'la' : 'el'} ${NAME[type]}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export type DangerReason = 'undefended' | 'cheaper' | 'outnumbered';

export interface Danger {
  square: string;
  type: string;
  /** Pieza del rival que captura primero (la que menos vale). */
  from: string;
  /** Puntos que pierdes si no haces nada (peón 1, caballo 3...). */
  loss: number;
  reason: DangerReason;
}

/** Captura legal en `sq` con la pieza que menos vale; null si no hay ninguna. */
function cheapestCapture(c: Chess, sq: Square) {
  const from = c.attackers(sq, c.turn()).sort((a, b) => VALUE[c.get(a)!.type] - VALUE[c.get(b)!.type]);
  for (const f of from) {
    try {
      return c.move({ from: f, to: sq, promotion: 'q' });
    } catch {
      // Clavada, o el rey no puede capturar algo defendido.
    }
  }
  return null;
}

/** Lo que gana quien mueve si empieza a capturar en `sq` (0 si no le conviene). */
function exchange(c: Chess, sq: Square): { gain: number; from?: string } {
  const mv = cheapestCapture(c, sq);
  if (!mv) return { gain: 0 };
  const gain = VALUE[mv.captured!] - exchange(c, sq).gain;
  c.undo();
  return { gain: Math.max(0, gain), from: mv.from };
}

/** La posición con el turno del rival de `me`; null si `me` está en jaque. */
function asRival(fen: string, me: Color): Chess | null {
  const f = fen.split(' ');
  if (f[1] !== me) return new Chess(fen);
  if (new Chess(fen).inCheck()) return null; // pasar el turno no tendría sentido
  f[1] = me === 'w' ? 'b' : 'w';
  f[3] = '-';
  return new Chess(f.join(' '));
}

/** Piezas de `me` (sin peones ni rey) que el rival puede capturar ganando material. */
export function dangers(fen: string, me: Color): Danger[] {
  const c = asRival(fen, me);
  if (!c) return [];
  const rival = c.turn();
  if (rival === me) return [];
  const out: Danger[] = [];
  for (const s of c.board().flat()) {
    if (!s || s.color !== me || s.type === 'k' || s.type === 'p' || !c.isAttacked(s.square, rival)) continue;
    const { gain, from } = exchange(c, s.square);
    if (!gain || !from) continue;
    const reason: DangerReason = !c.isAttacked(s.square, me)
      ? 'undefended'
      : VALUE[c.get(from as Square)!.type] < VALUE[s.type]
        ? 'cheaper'
        : 'outnumbered';
    out.push({ square: s.square, type: s.type, from, loss: gain, reason });
  }
  return out.sort((a, b) => b.loss - a.loss);
}

// --- Qué posiciones salen --------------------------------------------------------

/** Con menos de esto en juego (en puntos) no es una amenaza seria. */
const MIN_LOSS = 2;
/** Puntos de probabilidad de ganar que perdiste para que la posición enseñe algo. */
const MIN_DROP = 5;
/** Los primeros movimientos son teoría, no amenazas. */
const MIN_PLY = 6;
/** Solo las partidas más recientes: lo de hace meses ya no dice cómo juegas. */
export const MAX_GAMES = 60;

export interface ThreatTask {
  id: string;
  gameId: string;
  date: string;
  rival: string;
  fen: string;
  /** Última jugada del rival, para marcarla en el tablero. */
  last?: string;
  me: Color;
  /** Tus piezas en peligro; vacío en las posiciones trampa (ninguna lo está). */
  dangers: Danger[];
  /** Lo que jugaste (SAN). */
  playedSan: string;
  bestUci: string;
  evalBefore: Score;
}

const cache = new Map<string, Danger[]>();
function cachedDangers(fen: string, me: Color): Danger[] {
  let d = cache.get(fen);
  if (!d) cache.set(fen, (d = dangers(fen, me)));
  return d;
}

/** ¿Hay alguna pieza tuya (no peón) atacada, aunque esté bien defendida? */
function somethingAttacked(fen: string, me: Color): boolean {
  const c = new Chess(fen);
  const rival: Color = me === 'w' ? 'b' : 'w';
  return c.board().flat().some((s) => s && s.color === me && !'pk'.includes(s.type) && c.isAttacked(s.square, rival));
}

/**
 * Posiciones de tus partidas analizadas en las que fallaste con la partida aún
 * abierta. `threats`: tenías piezas en peligro. `calm`: algo tuyo estaba
 * atacado, pero nada en peligro; se cuelan de vez en cuando para que la
 * respuesta no sea siempre "algo hay". Las partidas llegan de la más reciente
 * a la más antigua, y en ese orden salen.
 */
export function threatTasks(games: GameRecord[]): { threats: ThreatTask[]; calm: ThreatTask[] } {
  const threats: ThreatTask[] = [];
  const calm: ThreatTask[] = [];
  for (const g of games.slice(0, MAX_GAMES)) {
    // En 960 el enroque lleva otra notación y en local no se sabe quién eras.
    if (g.mode === 'local' || g.variant === '960') continue;
    let before = { ply: -9, key: '' };
    g.moves.forEach((m, i) => {
      if (m.by !== 'player' || m.ply < MIN_PLY || !m.evalBefore || !m.evalAfter || !m.bestUci) return;
      if (m.uci === m.bestUci || m.san.endsWith('#') || !isContested(m)) return;
      if (winPct(m.evalBefore, m.color) - winPct(m.evalAfter, m.color) < MIN_DROP) return;
      let found: Danger[];
      let isCalm = false;
      try {
        if (new Chess(m.fenBefore).inCheck()) return;
        found = cachedDangers(m.fenBefore, m.color);
        isCalm = !found.length && somethingAttacked(m.fenBefore, m.color);
      } catch {
        return; // partida importada con una posición rara
      }
      if (!isCalm && !found.some((d) => d.loss >= MIN_LOSS)) return;
      // Si la misma pieza seguía colgada en tu jugada siguiente, basta con una vez.
      const key = found.map((d) => d.square + d.type).join() || 'nada';
      const repeated = key === before.key && m.ply - before.ply <= 2;
      before = { ply: m.ply, key };
      if (repeated) return;
      (isCalm ? calm : threats).push({
        id: `${g.id}:${m.ply}`,
        gameId: g.id,
        date: g.startedAt,
        rival: g.mode === 'vs-human' ? (g.opponentName ?? 'una persona') : `IA nivel ${g.aiLevel}`,
        fen: m.fenBefore,
        last: g.moves[i - 1]?.uci,
        me: m.color,
        dangers: found,
        playedSan: m.san,
        bestUci: m.bestUci,
        evalBefore: m.evalBefore,
      });
    });
  }
  return { threats, calm };
}

// --- Progreso (se queda en el dispositivo, como la práctica) ------------------------

const KEY = 'ajedrez.threats';
/** Una posición fallada vuelve a salir pasados estos días. */
export const REPEAT_DAYS = 3;
/** Cada cuántas posiciones se cuela una sin nada en peligro. */
const CALM_EVERY = 4;
const RECENT = 10;
const KEEP = 3000;

export interface ThreatState {
  /** Posición -> día en que vuelve a tocar, o "" si ya está dominada. */
  due: Record<string, string>;
  /** Posiciones hechas. */
  done: number;
  /** Posiciones en las que señalaste bien todo (para los logros). */
  hits: number;
  /** Las últimas: ¿señalaste bien todo? */
  recent: boolean[];
}

export function loadThreats(): ThreatState {
  let raw: Partial<ThreatState> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    // Guardado roto: se empieza de cero.
  }
  const whole = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0);
  const due: Record<string, string> = {};
  if (raw.due && typeof raw.due === 'object') for (const [k, v] of Object.entries(raw.due)) if (typeof v === 'string') due[k] = v;
  return {
    due,
    done: whole(raw.done),
    hits: whole(raw.hits),
    recent: Array.isArray(raw.recent) ? raw.recent.map(Boolean).slice(-RECENT) : [],
  };
}

export function saveThreats(s: ThreatState) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** Apunta una posición. Dominada solo si señalaste todo y jugaste bien a la primera. */
export function recordThreat(s: ThreatState, id: string, seen: boolean, clean: boolean, today = dayKey()): ThreatState {
  const { [id]: _old, ...rest } = s.due;
  const entries = [...Object.entries(rest), [id, clean ? '' : addDays(today, REPEAT_DAYS)]];
  return {
    due: Object.fromEntries(entries.slice(-KEEP)),
    done: s.done + 1,
    hits: s.hits + (seen ? 1 : 0),
    recent: [...s.recent, seen].slice(-RECENT),
  };
}

/** Las que tocan hoy: primero las que fallaste y ya vuelven, luego las nuevas. */
export function pendingThreats(tasks: ThreatTask[], s: ThreatState, today = dayKey()): ThreatTask[] {
  const back = tasks.filter((t) => s.due[t.id] && s.due[t.id] <= today);
  const fresh = tasks.filter((t) => s.due[t.id] === undefined);
  return [...back, ...fresh];
}

/** La siguiente posición: de vez en cuando, una sin nada en peligro. */
export function nextThreat(all: { threats: ThreatTask[]; calm: ThreatTask[] }, s: ThreatState, today = dayKey()): ThreatTask | null {
  const threats = pendingThreats(all.threats, s, today);
  if (!threats.length) return null;
  const calm = s.done % CALM_EVERY === CALM_EVERY - 1 ? pendingThreats(all.calm, s, today) : [];
  return calm[0] ?? threats[0];
}

// --- Textos y corrección -------------------------------------------------------------

const list = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`);

function why(c: Chess, d: Danger): string {
  const by = c.get(d.from as Square)!.type;
  if (d.reason === 'undefended') return `${theName(d.type)} de ${d.square}, sin defensa y atacad${feminine(d.type) ? 'a' : 'o'} desde ${d.from}`;
  if (d.reason === 'cheaper') return `${theName(d.type)} de ${d.square}, porque l${feminine(d.type) ? 'a' : 'o'} ataca ${theName(by)} de ${d.from}, que vale menos`;
  return `${theName(d.type)} de ${d.square}, con más atacantes que defensas`;
}

/** Por qué una pieza que señalaste no estaba en peligro. */
function whyNot(c: Chess, sq: string, me: Color): string {
  const type = c.get(sq as Square)!.type;
  const who = `${cap(theName(type))} de ${sq}`;
  const o = feminine(type) ? 'a' : 'o';
  const rival: Color = me === 'w' ? 'b' : 'w';
  if (!c.isAttacked(sq as Square, rival)) return `${who} no está atacad${o}.`;
  return c.isAttacked(sq as Square, me)
    ? `${who} está atacad${o}, pero bien defendid${o}: el rival no gana nada con el cambio.`
    : `${who} no corre peligro: la pieza que l${o} ataca no puede capturarl${o}.`;
}

export interface MarkResult {
  /** Señalaste todas y solo las que estaban en peligro. */
  ok: boolean;
  missed: string[];
  wrong: string[];
  text: string;
}

export function checkMarks(t: ThreatTask, marks: Iterable<string>): MarkResult {
  const c = new Chess(t.fen);
  const set = new Set(marks);
  const missed = t.dangers.filter((d) => !set.has(d.square));
  const wrong = [...set].filter((sq) => !t.dangers.some((d) => d.square === sq));
  const ok = !missed.length && !wrong.length;
  let text: string;
  if (ok) {
    text = t.dangers.length
      ? `¡Bien visto! ${cap(list(t.dangers.map((d) => why(c, d))))}.`
      : '¡Exacto, ninguna! Hay piezas atacadas, pero el rival no gana nada capturándolas.';
  } else {
    const parts: string[] = [];
    if (missed.length) parts.push(`Se te ${missed.length > 1 ? 'pasaron' : 'pasó'} ${list(missed.map((d) => why(c, d)))}.`);
    else if (t.dangers.length) parts.push(`Bien por ${list(t.dangers.map((d) => `${theName(d.type)} de ${d.square}`))}, pero señalaste de más.`);
    parts.push(...wrong.map((sq) => whyNot(c, sq, t.me)));
    if (!t.dangers.length) parts.push('Aquí no había nada en peligro.');
    text = parts.join(' ');
  }
  return { ok, missed: missed.map((d) => d.square), wrong, text };
}

export interface PlayResult {
  kind: 'good' | 'mid' | 'bad';
  text: string;
  /** Respuesta del rival que castiga tu jugada, para dibujarla. */
  reply?: string;
}

/** Puntos de probabilidad de ganar que puede perder una jugada buena, y una regular. */
const GOOD_DROP = 3;
const MID_DROP = 8;

/**
 * Corrige tu jugada con el motor: `after` es lo que Stockfish dice de la
 * posición que dejas (y `bestUci`, la mejor respuesta del rival).
 */
export function judgeMove(t: ThreatTask, uci: string, after: { bestUci: string; score?: Score } | null): PlayResult {
  const c = new Chess(t.fen);
  const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (c.isCheckmate()) return { kind: 'good', text: '¡Jaque mate! No hay mejor forma de salvar las piezas.' };
  const score: Score = c.isGameOver() ? { cp: 0 } : (after?.score ?? t.evalBefore);
  const drop = uci === t.bestUci ? 0 : winPct(t.evalBefore, t.me) - winPct(score, t.me);
  const left = dangers(c.fen(), t.me);
  if (drop < GOOD_DROP) {
    const start = uci === t.bestUci ? `¡Muy bien! ${mv.san} es la mejor jugada.` : `¡Bien! ${mv.san} es una buena jugada.`;
    if (!left.length) return { kind: 'good', text: `${start} Ya no te queda ninguna pieza en peligro.` };
    const still = list(left.map((d) => `${theName(d.type)} de ${d.square}`));
    return {
      kind: 'good',
      text: `${start} ${cap(still)} ${left.length > 1 ? 'siguen atacadas' : 'sigue bajo ataque'}, pero lo que ganas a cambio lo compensa.`,
    };
  }
  const kind = drop < MID_DROP ? 'mid' : 'bad';
  let reply: string | undefined;
  let cost = '';
  if (after?.bestUci && !c.isGameOver()) {
    try {
      const r = c.move({ from: after.bestUci.slice(0, 2), to: after.bestUci.slice(2, 4), promotion: after.bestUci[4] });
      reply = after.bestUci;
      cost = r.captured
        ? `El rival juega ${r.san} y se come tu ${NAME[r.captured]} de ${r.to}.`
        : `El rival responde ${r.san} y quedas peor.`;
    } catch {
      // Sin respuesta del motor que enseñar.
    }
  }
  const start = kind === 'mid' ? `${mv.san} no está mal, pero había una jugada más segura.` : `${mv.san} no resuelve el problema.`;
  return { kind, text: [start, cost].filter(Boolean).join(' '), reply };
}
