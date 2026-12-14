// Ajedrez 960 (posición de salida al azar entre 960) encima de chess.js, que
// no sabe enrocar en esta variante. Lo usan la app y el servidor de salas.
//
// Cómo funciona: chess.js lleva la partida con el enroque desactivado
// (campo de enroque "-") y aquí se guardan aparte los derechos de enroque
// (la columna de cada torre). El enroque lo genera y lo ejecuta este módulo:
// el rey acaba en g/c y la torre en f/d, como en el ajedrez normal, venga de
// donde venga. Tras enrocar se recarga la posición en chess.js; no se pierde
// nada para las repeticiones, porque una posición de antes de enrocar ya no
// puede repetirse (cambian los derechos de enroque).
//
// En UCI (Stockfish con UCI_Chess960) el enroque se escribe "rey a la casilla
// de su torre": e1h1. La app acepta eso y también llevar el rey a g1/c1.
// Las partidas normales no pasan por aquí: createChess devuelve chess.js tal cual.

import { Chess } from 'chess.js';

const FILES = 'abcdefgh';
/** Dónde van los dos caballos entre las 5 casillas libres que quedan (numeración de Scharnagl). */
const KNIGHTS = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];

/** La posición 518 es la del ajedrez de siempre. */
export const STANDARD_ID = 518;

/** Fila de atrás (minúsculas, de a a h) de la posición `n` (0-959). */
export function backRank(n) {
  if (!Number.isInteger(n) || n < 0 || n > 959) throw new RangeError('Posición 960 fuera de rango.');
  const r = Array(8).fill('');
  const free = () => r.flatMap((p, i) => (p ? [] : [i]));
  r[(n % 4) * 2 + 1] = 'b'; // alfil de casillas claras: b, d, f, h
  n = Math.floor(n / 4);
  r[(n % 4) * 2] = 'b'; // alfil de casillas oscuras: a, c, e, g
  n = Math.floor(n / 4);
  r[free()[n % 6]] = 'q';
  n = Math.floor(n / 6);
  const [a, b] = KNIGHTS[n];
  const f = free();
  r[f[a]] = 'n';
  r[f[b]] = 'n';
  const [x, y, z] = free();
  r[x] = 'r';
  r[y] = 'k';
  r[z] = 'r';
  return r.join('');
}

/** FEN de salida de la posición `n`, con el enroque en formato Shredder ("HAha"). */
export function startFen960(n) {
  const r = backRank(n);
  const rooks = [...r].flatMap((p, i) => (p === 'r' ? [FILES[i]] : []));
  const castling = `${rooks[1].toUpperCase()}${rooks[0].toUpperCase()}${rooks[1]}${rooks[0]}`;
  return `${r}/pppppppp/8/8/8/8/PPPPPPPP/${r.toUpperCase()} w ${castling} - 0 1`;
}

/** Número de posición al azar (0-959). */
export function random960(random = Math.random) {
  return Math.min(959, Math.floor(random() * 960));
}

const other = (c) => (c === 'w' ? 'b' : 'w');
const backRow = (c) => (c === 'w' ? '1' : '8');

/** Lee los derechos de enroque (Shredder "HAha" o X-FEN "KQkq") de una posición. */
function parseRights(field, chess) {
  const rights = { w: { k: null, q: null }, b: { k: null, q: null } };
  if (!field || field === '-') return rights;
  for (const ch of field) {
    const color = ch === ch.toUpperCase() ? 'w' : 'b';
    const rank = backRow(color);
    const king = chess.findPiece({ type: 'k', color }).find((s) => s[1] === rank);
    if (!king) continue;
    const kf = FILES.indexOf(king[0]);
    const isRook = (i) => {
      const p = chess.get(`${FILES[i]}${rank}`);
      return p && p.type === 'r' && p.color === color;
    };
    const lower = ch.toLowerCase();
    let file = null;
    if (lower === 'k') for (let i = 7; i > kf && file === null; i--) file = isRook(i) ? FILES[i] : null;
    else if (lower === 'q') for (let i = 0; i < kf && file === null; i++) file = isRook(i) ? FILES[i] : null;
    else if (FILES.includes(lower) && isRook(FILES.indexOf(lower))) file = lower;
    if (!file) continue;
    rights[color][FILES.indexOf(file) > kf ? 'k' : 'q'] = file;
  }
  return rights;
}

/** Campo de enroque en formato Shredder a partir de los derechos. */
function rightsField(r) {
  const s = `${(r.w.k ?? '').toUpperCase()}${(r.w.q ?? '').toUpperCase()}${r.b.k ?? ''}${r.b.q ?? ''}`;
  return s || '-';
}

function placement(board) {
  return board
    .map((row) => {
      let s = '';
      let empty = 0;
      for (const p of row) {
        if (!p) {
          empty++;
          continue;
        }
        if (empty) s += empty;
        empty = 0;
        s += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      return empty ? s + empty : s;
    })
    .join('/');
}

/**
 * Partida de ajedrez 960 con la misma forma que chess.js en lo que usan la
 * app y el servidor: move, moves, fen, turn, board, get, findPiece, inCheck,
 * los finales de partida, history, pgn y cabeceras.
 */
export class Chess960 {
  /** @param {string} fen posición de salida (normalmente de startFen960) */
  constructor(fen) {
    const f = String(fen ?? '').trim().split(/\s+/);
    if (f.length < 2) throw new Error('FEN no válida.');
    this._chess = new Chess([f[0], f[1], '-', f[3] ?? '-', f[4] ?? '0', f[5] ?? '1'].join(' '));
    this._rights = parseRights(f[2], this._chess);
    this._start = this.shredderFen();
    this._history = [];
    this._headers = {};
  }

  // --- Lo que es igual que en chess.js ---------------------------------------
  turn() { return this._chess.turn(); }
  board() { return this._chess.board(); }
  get(sq) { return this._chess.get(sq); }
  findPiece(p) { return this._chess.findPiece(p); }
  inCheck() { return this._chess.inCheck(); }
  isCheck() { return this._chess.inCheck(); }
  isAttacked(sq, by) { return this._chess.isAttacked(sq, by); }
  attackers(sq, by) { return this._chess.attackers(sq, by); }
  isCheckmate() { return this._chess.isCheckmate(); } // enrocar nunca saca de un jaque
  isInsufficientMaterial() { return this._chess.isInsufficientMaterial(); }
  isThreefoldRepetition() { return this._chess.isThreefoldRepetition(); }
  isDrawByFiftyMoves() { return this._chess.isDrawByFiftyMoves(); }
  moveNumber() { return this._chess.moveNumber(); }

  /** Ahogado: sin jugadas, contando el enroque (chess.js no lo ve). */
  isStalemate() { return this._chess.isStalemate() && this._castles().length === 0; }
  isDraw() {
    return this.isStalemate() || this.isInsufficientMaterial() || this.isThreefoldRepetition() || this.isDrawByFiftyMoves();
  }
  isGameOver() { return this.isCheckmate() || this.isDraw(); }

  /** FEN sin derechos de enroque: la entiende chess.js (para el análisis y el registro). */
  fen() { return this._chess.fen(); }

  /** FEN completa con el enroque en formato Shredder: para Stockfish con UCI_Chess960. */
  shredderFen() {
    const f = this._chess.fen().split(' ');
    f[2] = rightsField(this._rights);
    return f.join(' ');
  }

  /** Derechos de enroque (columna de cada torre) de cada color. */
  castlingRights() { return structuredClone(this._rights); }

  startFen() { return this._start; }

  setHeader(k, v) { this._headers[k] = String(v); return this._headers; }
  getHeaders() { return { ...this._headers }; }

  history(opts) { return opts?.verbose ? this._history.slice() : this._history.map((m) => m.san); }

  /** PGN con la variante y la posición de salida en las cabeceras. */
  pgn() {
    const h = { ...this._headers, Variant: 'Chess960', SetUp: '1', FEN: this._start };
    const head = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join('\n');
    const parts = [];
    this._history.forEach((m, i) => {
      if (i % 2 === 0) parts.push(`${i / 2 + 1}. ${m.san}`);
      else parts.push(m.san);
    });
    const result = this._headers.Result;
    parts.push(result || '*');
    return `${head}\n\n${parts.join(' ')}`.trimEnd();
  }

  // --- Jugadas -----------------------------------------------------------------

  /** Enroques legales ahora, como jugadas detalladas (to = casilla de la torre). */
  _castles() {
    const color = this.turn();
    const rank = backRow(color);
    const king = this._chess.findPiece({ type: 'k', color })[0];
    if (!king || king[1] !== rank || this._chess.inCheck()) return [];
    const out = [];
    for (const side of ['k', 'q']) {
      const rf = this._rights[color][side];
      if (!rf) continue;
      const rookSq = `${rf}${rank}`;
      const rook = this._chess.get(rookSq);
      if (!rook || rook.type !== 'r' || rook.color !== color) continue;
      const kTo = `${side === 'k' ? 'g' : 'c'}${rank}`;
      const rTo = `${side === 'k' ? 'f' : 'd'}${rank}`;
      const span = (a, b) => {
        const [x, y] = [FILES.indexOf(a[0]), FILES.indexOf(b[0])].sort((p, q) => p - q);
        return Array.from({ length: y - x + 1 }, (_, i) => `${FILES[x + i]}${rank}`);
      };
      // Todo lo que recorren el rey y la torre, vacío (salvo ellos dos).
      const path = new Set([...span(king, kTo), ...span(rookSq, rTo)]);
      if ([...path].some((s) => s !== king && s !== rookSq && this._chess.get(s))) continue;
      // El rey no pasa ni acaba en una casilla atacada (sin él ni la torre en medio).
      const probe = new Chess(this._chess.fen());
      probe.remove(king);
      probe.remove(rookSq);
      if (span(king, kTo).some((s) => probe.isAttacked(s, other(color)))) continue;
      out.push({ color, side, king, rookSq, kTo, rTo });
    }
    return out;
  }

  /** Jugada detallada (al estilo de chess.js) de un enroque, sin hacerlo. */
  _castleMove(c) {
    const san = c.side === 'k' ? 'O-O' : 'O-O-O';
    return {
      color: c.color, piece: 'k', from: c.king, to: c.rookSq, san, lan: c.king + c.rookSq,
      flags: c.side, kingTo: c.kTo, rookFrom: c.rookSq, rookTo: c.rTo,
    };
  }

  moves(opts = {}) {
    const castles = this._castles().filter((c) => !opts.square || opts.square === c.king);
    if (opts.verbose) return [...this._chess.moves(opts), ...castles.map((c) => this._castleMove(c))];
    return [...this._chess.moves(opts), ...castles.map((c) => (c.side === 'k' ? 'O-O' : 'O-O-O'))];
  }

  /** El enroque que pide `arg`, si pide uno. Lanza si lo pide y no es legal. */
  _wantedCastle(arg) {
    const castles = this._castles();
    if (typeof arg === 'string') {
      const s = arg.trim().replace(/[+#]+$/, '').replace(/0/g, 'O');
      if (s !== 'O-O' && s !== 'O-O-O') return null;
      const c = castles.find((x) => x.side === (s === 'O-O' ? 'k' : 'q'));
      if (!c) throw new Error(`Invalid move: ${arg}`);
      return c;
    }
    const from = arg?.from;
    const to = arg?.to;
    const color = this.turn();
    const king = this._chess.findPiece({ type: 'k', color })[0];
    if (!from || from !== king) return null;
    // Rey sobre su propia torre: es un enroque o no es nada.
    const target = this._chess.get(to);
    if (target && target.type === 'r' && target.color === color) {
      const c = castles.find((x) => x.rookSq === to);
      if (!c) throw new Error(`Invalid move: ${from}${to}`);
      return c;
    }
    // Rey a g/c: enroque solo si no es ya una jugada normal del rey.
    const c = castles.find((x) => x.kTo === to && x.kTo !== x.king);
    if (c && !this._chess.moves({ square: from, verbose: true }).some((m) => m.to === to)) return c;
    return null;
  }

  _castle(c) {
    const before = this._chess.fen();
    const f = before.split(' ');
    const board = this._chess.board();
    const at = (sq) => [8 - Number(sq[1]), FILES.indexOf(sq[0])];
    const put = (sq, p) => {
      const [r, i] = at(sq);
      board[r][i] = p;
    };
    put(c.king, null);
    put(c.rookSq, null);
    put(c.kTo, { type: 'k', color: c.color });
    put(c.rTo, { type: 'r', color: c.color });
    const next = [
      placement(board), other(c.color), '-', '-', String(Number(f[4]) + 1), String(Number(f[5]) + (c.color === 'b' ? 1 : 0)),
    ].join(' ');
    this._chess.load(next);
    this._rights[c.color] = { k: null, q: null };
    const mv = this._castleMove(c);
    if (this._chess.isCheckmate()) mv.san += '#';
    else if (this._chess.inCheck()) mv.san += '+';
    mv.before = before;
    mv.after = this._chess.fen();
    return mv;
  }

  /** Igual que chess.js: hace la jugada (SAN o {from, to, promotion}) o lanza si es ilegal. */
  move(arg) {
    const wanted = this._wantedCastle(arg);
    if (wanted) {
      const mv = this._castle(wanted);
      this._history.push(mv);
      return mv;
    }
    const mv = this._chess.move(arg);
    // Mover el rey o una torre de enroque, o capturar una, quita derechos.
    const r = this._rights;
    const before = rightsField(r);
    if (mv.piece === 'k') r[mv.color] = { k: null, q: null };
    for (const side of ['k', 'q']) {
      if (r[mv.color][side] && mv.from === `${r[mv.color][side]}${backRow(mv.color)}`) r[mv.color][side] = null;
      const o = other(mv.color);
      if (r[o][side] && mv.to === `${r[o][side]}${backRow(o)}`) r[o][side] = null;
    }
    // Con otros derechos de enroque, ninguna posición anterior vuelve a
    // repetirse: se olvidan (chess.js no los ve y las contaría).
    if (rightsField(r) !== before) this._chess.load(this._chess.fen());
    this._history.push(mv);
    return mv;
  }
}

/**
 * Partida nueva: chess.js para el ajedrez normal y Chess960 para la variante.
 * @param {string} [variant] '960' o nada
 * @param {string} [startFen] posición de salida (obligatoria en 960)
 */
export function createChess(variant, startFen) {
  if (variant === '960') return new Chess960(startFen);
  return startFen ? new Chess(startFen) : new Chess();
}

/** FEN para el motor: en 960, con el enroque en formato Shredder. */
export function engineFen(chess) {
  return chess instanceof Chess960 ? chess.shredderFen() : chess.fen();
}
