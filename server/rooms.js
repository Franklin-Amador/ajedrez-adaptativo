// Lógica de salas de juego entre personas, sin red: recibe acciones y
// devuelve el estado. El transporte (WebSocket en red local con Node, o un
// Durable Object en Cloudflare) solo pasa mensajes. El servidor es la
// autoridad: valida cada jugada con chess.js (o con el módulo 960, que
// enroca en esa variante), así nadie puede hacer trampa.
// Solo usa APIs comunes a Node y a Workers (crypto.getRandomValues).

import { createChess, random960, STANDARD_ID, startFen960 } from '../shared/chess960.js';

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I
// 32^6 ≈ mil millones de códigos: en internet no se adivinan probando.
export const CODE_LENGTH = 6;
export const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // sala inactiva: se borra a las 24 h
const NAME_MAX = 24;
const MAX_CLOCK_MIN = 60;
const MAX_INC_SEC = 60;

/** @typedef {'w'|'b'} Color */
/**
 * @typedef {{ token: string, name: string, connected: boolean }} Player
 * @typedef {{ san: string, uci: string, timeMs: number }} NetMove
 * @typedef {{
 *   code: string, chess: import('chess.js').Chess, moves: NetMove[],
 *   players: { w: Player|null, b: Player|null },
 *   result: string, termination: string, drawOffer: Color|null,
 *   createdAt: number, touchedAt: number,
 *   clock: { initialMs: number, incMs: number } | null,
 *   remaining: { w: number, b: number } | null,
 *   turnStartedAt: number|null, rematch: Color|null, gameNo: number,
 *   variant?: '960', startFen?: string
 * }} Room
 */

/** Aleatorio uniforme en [0, 1) con calidad criptográfica. */
export function secureRandom() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

/** Código de sala aleatorio. */
export function randomCode(random = secureRandom) {
  let c = '';
  for (let i = 0; i < CODE_LENGTH; i++) c += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
  return c;
}

/**
 * Control de tiempo pedido al crear la sala: { minutes, inc } (incremento en
 * segundos). Cualquier otra cosa = sin reloj.
 */
export function cleanClock(clock) {
  const m = clock?.minutes;
  const i = clock?.inc ?? 0;
  if (!Number.isInteger(m) || m < 1 || m > MAX_CLOCK_MIN) return null;
  if (!Number.isInteger(i) || i < 0 || i > MAX_INC_SEC) return null;
  return { initialMs: m * 60_000, incMs: i * 1000 };
}

/** Solo rey, o rey y una pieza menor: no puede dar mate (tablas si el rival pierde por tiempo). */
function cannotMate(chess, color) {
  const pieces = chess.board().flat().filter((p) => p && p.color === color && p.type !== 'k');
  return pieces.length === 0 || (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b'));
}

/**
 * Texto de un mensaje, o vacío si llega otra cosa. String() no vale: un objeto
 * como {"toString":null} lo hace fallar y tumbaría el servidor.
 */
const text = (v) => (typeof v === 'string' ? v : '');

/**
 * Freno de mensajes por conexión: hasta 30 seguidos y luego 3 por segundo, muy
 * por encima de lo que manda una partida bullet.
 */
export class MessageLimiter {
  constructor(now = Date.now) {
    this.now = now;
    this.left = 30;
    this.at = now();
  }

  /** false: demasiados mensajes, hay que cortar la conexión. */
  allow() {
    const t = this.now();
    this.left = Math.min(30, this.left + ((t - this.at) / 1000) * 3);
    this.at = t;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}

function cleanName(name) {
  const s = text(name).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);
  return s || 'Jugador';
}

export class RoomManager {
  /** @param {{ now?: () => number, random?: () => number }} [deps] */
  constructor(deps = {}) {
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? secureRandom;
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
  }

  /** Clave secreta para reconectar: aleatoria de verdad, no Math.random. */
  token() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  newCode() {
    for (;;) {
      const c = randomCode(this.random);
      if (!this.rooms.has(c)) return c;
    }
  }

  /** Partida nueva de la sala: en 960, con otra posición de salida al azar. */
  newBoard(room) {
    if (room.variant === '960') {
      let n = random960(this.random);
      if (n === STANDARD_ID) n = (n + 1) % 960; // la normal no cuenta como 960
      room.startFen = startFen960(n);
    }
    room.chess = createChess(room.variant, room.startFen);
  }

  /**
   * Crea una sala. `pref`: color deseado ('w', 'b' o 'random'). `code`: si
   * se da (en la nube lo elige quien enruta), se usa ese. `variant`: '960'
   * para ajedrez 960; cualquier otra cosa, ajedrez normal.
   */
  create(name, pref, code, clock, variant) {
    if (code !== undefined && this.rooms.has(code)) return { error: 'Ese código ya está en uso; vuelve a intentarlo.' };
    const color = pref === 'w' || pref === 'b' ? pref : this.random() < 0.5 ? 'w' : 'b';
    code ??= this.newCode();
    const token = this.token();
    const t = this.now();
    /** @type {Room} */
    const room = {
      code, chess: null, moves: [],
      players: { w: null, b: null },
      result: '*', termination: 'waiting', drawOffer: null,
      createdAt: t, touchedAt: t,
      clock: cleanClock(clock), remaining: null, turnStartedAt: null, rematch: null, gameNo: 1,
    };
    if (room.clock) room.remaining = { w: room.clock.initialMs, b: room.clock.initialMs };
    if (variant === '960') room.variant = '960';
    this.newBoard(room);
    room.players[color] = { token, name: cleanName(name), connected: true };
    this.rooms.set(code, room);
    return { room, color, token };
  }

  join(code, name) {
    const room = this.rooms.get(text(code).toUpperCase().trim());
    if (!room) return { error: 'No existe una sala con ese código.' };
    const color = room.players.w ? (room.players.b ? null : 'b') : 'w';
    if (!color) return { error: 'La sala ya está llena.' };
    const token = this.token();
    room.players[color] = { token, name: cleanName(name), connected: true };
    room.termination = 'ongoing';
    this.touch(room);
    return { room, color, token };
  }

  /** Vuelve a entrar tras recargar o perder la conexión. */
  rejoin(code, token) {
    const room = this.rooms.get(text(code).toUpperCase());
    if (!room) return { error: 'La sala ya no existe.' };
    for (const color of /** @type {Color[]} */ (['w', 'b'])) {
      const p = room.players[color];
      if (p && p.token === token) {
        p.connected = true;
        this.touch(room);
        return { room, color };
      }
    }
    return { error: 'No perteneces a esa sala.' };
  }

  /**
   * Alguien se va a propósito antes de empezar (sin jugadas ni resultado): la
   * sala ya no sirve y se borra. Con jugadas o terminada no se toca.
   * @returns {boolean} true si la sala se cerró
   */
  abandon(room) {
    if (room.result !== '*' || room.moves.length > 0 || this.rooms.get(room.code) !== room) return false;
    this.rooms.delete(room.code);
    return true;
  }

  disconnect(room, color) {
    const p = room.players[color];
    if (p) p.connected = false;
    this.touch(room);
  }

  /**
   * Las acciones devuelven `changed` cuando la sala cambió de verdad: solo
   * entonces se guarda. Si no, bastaría repetir mensajes sin efecto para gastar
   * las escrituras diarias de todas las salas.
   * @returns {{ error?: string, changed?: boolean }}
   */
  move(room, color, uci, timeMs) {
    if (room.result !== '*') return { error: 'La partida ya terminó.' };
    if (!room.players.w || !room.players.b) return { error: 'Falta tu rival.' };
    if (room.chess.turn() !== color) return { error: 'No es tu turno.' };
    // El reloj corre desde la primera jugada de blancas; cuenta la hora del servidor.
    const now = this.now();
    let left = 0;
    if (room.clock && room.turnStartedAt !== null) {
      left = room.remaining[color] - (now - room.turnStartedAt);
      if (left <= 0) {
        this.flag(room, color);
        return { error: 'Se te acabó el tiempo.', changed: true };
      }
    }
    const u = text(uci);
    let mv;
    try {
      mv = room.chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
    } catch {
      return { error: 'Jugada ilegal.' };
    }
    const t = Number(timeMs);
    room.moves.push({
      san: mv.san,
      uci: mv.from + mv.to + (mv.promotion ?? ''),
      timeMs: Number.isFinite(t) && t >= 0 ? Math.min(Math.round(t), 24 * 3600 * 1000) : 0,
    });
    room.drawOffer = null;
    if (room.clock) {
      if (room.turnStartedAt !== null) room.remaining[color] = left + room.clock.incMs;
      room.turnStartedAt = now;
    }
    this.checkEnd(room);
    this.touch(room);
    return { changed: true };
  }

  /** Cae la bandera de `color`: pierde, salvo que el rival no pueda dar mate. */
  flag(room, color) {
    room.remaining[color] = 0;
    room.turnStartedAt = null;
    const other = color === 'w' ? 'b' : 'w';
    const result = cannotMate(room.chess, other) ? '1/2-1/2' : other === 'w' ? '1-0' : '0-1';
    this.finish(room, result, 'timeout');
  }

  /** Hora (del servidor) en que se acaba el tiempo de quien mueve; null si no corre. */
  deadline(room) {
    if (room.result !== '*' || !room.clock || room.turnStartedAt === null) return null;
    return room.turnStartedAt + room.remaining[room.chess.turn()];
  }

  /** Comprueba si a quien mueve se le acabó el tiempo. Devuelve true si terminó la partida. */
  checkTime(room) {
    const d = this.deadline(room);
    if (d === null || this.now() < d) return false;
    this.flag(room, room.chess.turn());
    return true;
  }

  /**
   * Revancha: cuando los dos la piden, la misma sala vuelve a empezar con los
   * colores cambiados (cada jugador conserva su token).
   * @returns {{ error?: string, changed?: boolean, restarted?: boolean }}
   */
  offerRematch(room, color) {
    if (room.result === '*' || !room.players.w || !room.players.b) return { error: 'La revancha se pide al terminar la partida.' };
    if (room.rematch === color) return {}; // ya la había pedido
    if (!room.rematch) {
      room.rematch = color;
      this.touch(room);
      return { changed: true };
    }
    const { w, b } = room.players;
    room.players = { w: b, b: w };
    this.newBoard(room);
    room.moves = [];
    room.result = '*';
    room.termination = 'ongoing';
    room.drawOffer = null;
    room.drawPly = {};
    room.rematch = null;
    room.turnStartedAt = null;
    if (room.clock) room.remaining = { w: room.clock.initialMs, b: room.clock.initialMs };
    room.gameNo = (room.gameNo ?? 1) + 1;
    this.touch(room);
    return { changed: true, restarted: true };
  }

  resign(room, color) {
    if (room.result !== '*' || !room.players.w || !room.players.b) return { error: 'No se puede abandonar ahora.' };
    this.finish(room, color === 'w' ? '0-1' : '1-0', 'resign');
    return { changed: true };
  }

  offerDraw(room, color) {
    if (room.result !== '*' || !room.players.w || !room.players.b) return { error: 'No se pueden ofrecer tablas ahora.' };
    if (room.drawOffer && room.drawOffer !== color) return this.acceptDraw(room, color);
    if (room.drawOffer === color) return {}; // la oferta sigue en pie
    // Una oferta por jugada: si la rechazan, no se puede insistir sin mover.
    room.drawPly ??= {};
    if (room.drawPly[color] === room.moves.length) return { error: 'Ya ofreciste tablas. Espera a la próxima jugada.' };
    room.drawPly[color] = room.moves.length;
    room.drawOffer = color;
    this.touch(room);
    return { changed: true };
  }

  acceptDraw(room, color) {
    if (room.result !== '*' || !room.drawOffer || room.drawOffer === color) return { error: 'No hay oferta de tablas.' };
    this.finish(room, '1/2-1/2', 'agreement');
    return { changed: true };
  }

  declineDraw(room, color) {
    if (!room.drawOffer || room.drawOffer === color) return {};
    room.drawOffer = null;
    this.touch(room);
    return { changed: true };
  }

  checkEnd(room) {
    const c = room.chess;
    if (c.isCheckmate()) this.finish(room, c.turn() === 'w' ? '0-1' : '1-0', 'checkmate');
    else if (c.isStalemate()) this.finish(room, '1/2-1/2', 'stalemate');
    else if (c.isThreefoldRepetition()) this.finish(room, '1/2-1/2', 'repetition');
    else if (c.isInsufficientMaterial()) this.finish(room, '1/2-1/2', 'insufficient');
    else if (c.isDraw()) this.finish(room, '1/2-1/2', 'fifty-moves');
  }

  finish(room, result, termination) {
    // El reloj se para con el tiempo que le quedaba a quien movía.
    if (room.clock && room.turnStartedAt !== null) {
      const turn = room.chess.turn();
      room.remaining[turn] = Math.max(0, room.remaining[turn] - (this.now() - room.turnStartedAt));
      room.turnStartedAt = null;
    }
    room.result = result;
    room.termination = termination;
    room.drawOffer = null;
    this.touch(room);
  }

  touch(room) {
    room.touchedAt = this.now();
  }

  /** Estado que ve cada jugador (sin tokens). */
  publicState(room) {
    const pub = (p) => (p ? { name: p.name, connected: p.connected } : null);
    let clock = null;
    if (room.clock) {
      // Lo que le queda a cada uno ahora mismo; el cliente descuenta desde que lo recibe.
      const running = room.result === '*' && room.turnStartedAt !== null ? room.chess.turn() : null;
      const left = { ...room.remaining };
      if (running) left[running] = Math.max(0, left[running] - (this.now() - room.turnStartedAt));
      clock = { initialMs: room.clock.initialMs, incMs: room.clock.incMs, w: left.w, b: left.b, running };
    }
    return {
      code: room.code,
      moves: room.moves,
      fen: room.chess.fen(),
      turn: room.chess.turn(),
      result: room.result,
      termination: room.termination,
      drawOffer: room.drawOffer,
      players: { w: pub(room.players.w), b: pub(room.players.b) },
      clock,
      rematch: room.rematch ?? null,
      gameNo: room.gameNo ?? 1,
      ...(room.variant === '960' ? { variant: '960', startFen: room.startFen } : {}),
    };
  }

  /** Datos de la sala para guardar en disco (sin el objeto de chess.js). */
  serialize(room) {
    const { chess, ...data } = room;
    return structuredClone(data);
  }

  /** Recupera una sala guardada: rehace la partida jugada a jugada. */
  restore(data) {
    const chess = createChess(data.variant, data.startFen);
    for (const m of data.moves) chess.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] || undefined });
    const room = { ...structuredClone(data), chess };
    this.rooms.set(room.code, room);
    return room;
  }

  /** Borra salas inactivas. Devuelve cuántas borró. */
  sweep() {
    const limit = this.now() - ROOM_TTL_MS;
    let n = 0;
    for (const [code, room] of this.rooms) {
      const someoneHere = room.players.w?.connected || room.players.b?.connected;
      if (!someoneHere && this.expired(room, limit)) {
        this.rooms.delete(code);
        n++;
      }
    }
    return n;
  }

  /** Inactiva demasiado tiempo (sin mirar si hay alguien conectado). */
  expired(room, limit = this.now() - ROOM_TTL_MS) {
    return room.touchedAt < limit;
  }
}

export { ROOM_TTL_MS };

/**
 * Aplica un mensaje de un cliente. Común a los dos servidores: cada uno solo
 * guarda la conexión (`seat`) y envía lo que esto devuelve.
 * Si la sala vuelve a empezar (revancha), `restarted` avisa al transporte de
 * que los colores de las conexiones se intercambian. `resync`: no cambió nada,
 * pero quien mandó el mensaje debe recibir el estado (su pantalla iba por detrás).
 * `closed`: alguien salió antes de empezar; el transporte manda `notice` al otro
 * jugador, cierra su conexión y olvida la sala.
 * @returns {{ error?: string, fatal?: boolean, seat?: {room: Room, color: Color},
 *             joined?: object, changed?: Room, resync?: Room, leave?: boolean, restarted?: boolean,
 *             closed?: Room, notice?: object }}
 */
export function applyMessage(rooms, seat, msg, newCode) {
  switch (msg?.t) {
    case 'create':
    case 'join':
    case 'rejoin': {
      const r = msg.t === 'create' ? rooms.create(msg.name, msg.color, newCode, msg.clock, msg.variant)
        : msg.t === 'join' ? rooms.join(msg.code, msg.name)
        : rooms.rejoin(msg.code, msg.token);
      if (r.error) return { error: r.error, fatal: msg.t === 'rejoin' };
      return {
        seat: { room: r.room, color: r.color },
        joined: { t: 'joined', code: r.room.code, color: r.color, token: r.token ?? msg.token },
        changed: r.room,
      };
    }
    case 'move':
    case 'resign':
    case 'draw-offer':
    case 'draw-accept':
    case 'draw-decline': {
      if (!seat) return { error: 'No estás en ninguna sala.' };
      const { room, color } = seat;
      const r = msg.t === 'move' ? rooms.move(room, color, msg.uci, msg.timeMs)
        : msg.t === 'resign' ? rooms.resign(room, color)
        : msg.t === 'draw-offer' ? rooms.offerDraw(room, color)
        : msg.t === 'draw-accept' ? rooms.acceptDraw(room, color)
        : rooms.declineDraw(room, color);
      return { error: r.error, changed: r.changed ? room : undefined, resync: r.changed ? undefined : room };
    }
    case 'rematch': {
      if (!seat) return { error: 'No estás en ninguna sala.' };
      const r = rooms.offerRematch(seat.room, seat.color);
      return { error: r.error, changed: r.changed ? seat.room : undefined, restarted: r.restarted };
    }
    case 'claim-time': {
      // El cliente vio llegar a cero el reloj del rival: el servidor lo comprueba.
      if (!seat) return { error: 'No estás en ninguna sala.' };
      return { changed: rooms.checkTime(seat.room) ? seat.room : undefined };
    }
    case 'leave': {
      if (!seat || !rooms.abandon(seat.room)) return { leave: true };
      const name = seat.room.players[seat.color]?.name ?? 'Tu rival';
      return { leave: true, closed: seat.room, notice: { t: 'error', fatal: true, msg: `${name} salió antes de empezar.` } };
    }
    default:
      return { error: 'Acción desconocida.' };
  }
}
