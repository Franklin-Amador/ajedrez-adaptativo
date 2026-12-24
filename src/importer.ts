// Importar partidas desde un JSON exportado (de otro dispositivo o dirección).
// Nada del archivo se usa tal cual: cada partida se reconstruye campo a campo
// y sus jugadas se rehacen con chess.js, así un archivo dañado o manipulado no
// puede meter datos raros en el historial.

import { Chess } from 'chess.js';
import { createChess } from '../shared/chess960.js';
import { AI_REV, SCHEMA_VERSION, type Color, type GameRecord, type MoveRecord, type Result, type Score, type Termination } from './types';

const MODES: GameRecord['mode'][] = ['vs-ai', 'vs-human', 'local'];
const EVENT = { 'vs-ai': 'Partida contra la IA', 'vs-human': 'Partida en red', local: 'Partida en el mismo teléfono' };
const RESULTS: Result[] = ['1-0', '0-1', '1/2-1/2', '*'];
const TERMINATIONS: Termination[] = [
  'checkmate', 'stalemate', 'repetition', 'insufficient', 'fifty-moves', 'resign', 'agreement', 'timeout', 'abandoned', 'ongoing',
];
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const MAX_MOVES = 1000;
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

export interface ImportParse {
  games: GameRecord[];
  invalid: number;
  /** Ids marcados como favoritos, de entre las partidas del archivo. */
  favorites: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isColor = (v: unknown): v is Color => v === 'w' || v === 'b';
const cleanText = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) || undefined : undefined;

function isoDate(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

function score(v: unknown): Score | undefined {
  if (!isObj(v)) return undefined;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 100000 ? Math.round(x) : undefined);
  const cp = num(v.cp);
  const mate = num(v.mate);
  if (mate !== undefined) return { mate };
  if (cp !== undefined) return { cp };
  return undefined;
}

/** Una partida válida, rehecha desde cero, o null si no se puede confiar en ella. */
export function sanitizeGame(raw: unknown): GameRecord | null {
  if (!isObj(raw)) return null;
  const id = cleanText(raw.id, 64);
  const startedAt = isoDate(raw.startedAt);
  const mode = MODES.find((m) => m === raw.mode);
  if (!id || !startedAt || !mode || !isColor(raw.playerColor) || !Array.isArray(raw.moves) || raw.moves.length > MAX_MOVES) return null;
  let result = RESULTS.includes(raw.result as Result) ? (raw.result as Result) : null;
  let termination = TERMINATIONS.includes(raw.termination as Termination) ? (raw.termination as Termination) : null;
  if (!result || !termination) return null;
  const level = typeof raw.aiLevel === 'number' && Number.isInteger(raw.aiLevel) ? raw.aiLevel : -1;
  if (mode === 'local' && raw.playerColor !== 'w') return null;
  if (mode === 'vs-ai' ? level < 1 || level > 8 : level !== 0) return null;

  // Ajedrez 960: la partida se rehace desde su posición de salida (una FEN válida).
  let chess: Chess;
  let startFen: string | undefined;
  if (raw.variant === '960') {
    if (typeof raw.startFen !== 'string' || raw.startFen.length > 100) return null;
    try {
      chess = createChess('960', raw.startFen);
    } catch {
      return null;
    }
    startFen = raw.startFen;
  } else chess = new Chess();
  const moves: MoveRecord[] = [];
  for (const [i, m] of raw.moves.entries()) {
    if (!isObj(m) || typeof m.uci !== 'string' || !UCI_RE.test(m.uci)) return null;
    const color = chess.turn();
    const fenBefore = chess.fen();
    let mv;
    try {
      mv = chess.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] || undefined });
    } catch {
      return null; // jugada ilegal: el archivo no es fiable
    }
    const mine = color === raw.playerColor;
    const time = typeof m.timeMs === 'number' && Number.isFinite(m.timeMs) && m.timeMs >= 0 ? Math.min(Math.round(m.timeMs), 864e5) : 0;
    const rec: MoveRecord = {
      ply: i + 1,
      color,
      by: mode === 'local' ? 'local' : mine ? 'player' : mode === 'vs-ai' ? 'engine' : 'opponent',
      san: mv.san,
      uci: mv.from + mv.to + (mv.promotion ?? ''),
      fenBefore,
      timeMs: time,
    };
    const before = score(m.evalBefore);
    const after = score(m.evalAfter);
    if (before) rec.evalBefore = before;
    if (after) rec.evalAfter = after;
    if (typeof m.bestUci === 'string' && UCI_RE.test(m.bestUci)) rec.bestUci = m.bestUci;
    if (m.exploit === true && rec.by === 'engine') rec.exploit = true;
    moves.push(rec);
  }

  // Una partida a medias no se puede reanudar en otro dispositivo.
  if (result === '*' && termination === 'ongoing') termination = 'abandoned';
  // Si el tablero dice que terminó, manda el tablero.
  if (chess.isCheckmate()) {
    result = chess.turn() === 'w' ? '0-1' : '1-0';
    termination = 'checkmate';
  }

  chess.setHeader('Event', EVENT[mode]);
  chess.setHeader('Date', startedAt.slice(0, 10).replace(/-/g, '.'));
  chess.setHeader('Result', result);
  const pgn = chess.pgn();

  const game: GameRecord = {
    id,
    schema: SCHEMA_VERSION,
    startedAt,
    mode,
    playerColor: raw.playerColor,
    aiLevel: level,
    result,
    termination,
    pgn: pgn.endsWith(result) ? pgn : `${pgn} ${result}`.trim(),
    moves,
  };
  if (mode === 'vs-ai' && raw.aiExploit === true) game.aiExploit = true;
  if (mode === 'vs-ai' && raw.aiRev === AI_REV) game.aiRev = AI_REV;
  if (startFen) {
    game.variant = '960';
    game.startFen = startFen;
  }
  if (typeof raw.timeControl === 'string' && /^\d{1,2}\+\d{1,2}$/.test(raw.timeControl)) game.timeControl = raw.timeControl;
  const endedAt = isoDate(raw.endedAt);
  if (endedAt) game.endedAt = endedAt;
  if (mode === 'vs-human') {
    const name = cleanText(raw.opponentName, 24);
    const code = cleanText(raw.roomCode, 8);
    if (name) game.opponentName = name;
    if (code) game.roomCode = code;
  }
  if (mode === 'local') {
    const white = cleanText(raw.whiteName, 24);
    const black = cleanText(raw.blackName, 24);
    if (white) game.whiteName = white;
    if (black) game.blackName = black;
  }
  return game;
}

/** Lee el texto de un archivo exportado (`{ games: [...], favorites?: [...] }` o una lista). */
export function parseImport(text: string): ImportParse {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  const list = Array.isArray(data) ? data : isObj(data) && Array.isArray(data.games) ? data.games : null;
  if (!list) throw new Error('El archivo no tiene partidas exportadas desde esta app.');
  const games: GameRecord[] = [];
  let invalid = 0;
  const seen = new Set<string>();
  for (const raw of list) {
    const g = sanitizeGame(raw);
    if (!g || seen.has(g.id)) invalid += g ? 0 : 1;
    else {
      seen.add(g.id);
      games.push(g);
    }
  }
  const marked = new Set(isObj(data) && Array.isArray(data.favorites) ? data.favorites : []);
  return { games, invalid, favorites: games.filter((g) => marked.has(g.id)).map((g) => g.id) };
}
