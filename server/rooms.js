// Lógica de salas de juego entre personas, sin red: recibe acciones y
// devuelve el estado. El transporte (WebSocket en red local, o en el futuro
// un servidor en la nube) solo pasa mensajes. El servidor es la autoridad:
// valida cada jugada con chess.js, así un cliente no puede hacer trampa.

import { randomBytes } from 'node:crypto';
import { Chess } from 'chess.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I
const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // sala inactiva: se borra a las 2 h
const NAME_MAX = 24;

/** @typedef {'w'|'b'} Color */
/**
 * @typedef {{ token: string, name: string, connected: boolean }} Player
 * @typedef {{ san: string, uci: string, timeMs: number }} NetMove
 * @typedef {{
 *   code: string, chess: Chess, moves: NetMove[],
 *   players: { w: Player|null, b: Player|null },
 *   result: string, termination: string, drawOffer: Color|null,
 *   createdAt: number, touchedAt: number
 * }} Room
 */

function cleanName(name) {
  const s = String(name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);
  return s || 'Jugador';
}

export class RoomManager {
  /** @param {{ now?: () => number, random?: () => number }} [deps] */
  constructor(deps = {}) {
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? Math.random;
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
  }

  /** Clave secreta para reconectar: aleatoria de verdad, no Math.random. */
  token() {
    return randomBytes(16).toString('hex');
  }

  newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(this.random() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  /** Crea una sala. `pref`: color deseado ('w', 'b' o 'random'). */
  create(name, pref) {
    const color = pref === 'w' || pref === 'b' ? pref : this.random() < 0.5 ? 'w' : 'b';
    const code = this.newCode();
    const token = this.token();
    const t = this.now();
    /** @type {Room} */
    const room = {
      code, chess: new Chess(), moves: [],
      players: { w: null, b: null },
      result: '*', termination: 'waiting', drawOffer: null,
      createdAt: t, touchedAt: t,
    };
    room.players[color] = { token, name: cleanName(name), connected: true };
    this.rooms.set(code, room);
    return { room, color, token };
  }

  join(code, name) {
    const room = this.rooms.get(String(code ?? '').toUpperCase().trim());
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
    const room = this.rooms.get(String(code ?? '').toUpperCase());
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

  disconnect(room, color) {
    const p = room.players[color];
    if (p) p.connected = false;
    this.touch(room);
  }

  /** @returns {{ error?: string }} */
  move(room, color, uci, timeMs) {
    if (room.result !== '*') return { error: 'La partida ya terminó.' };
    if (!room.players.w || !room.players.b) return { error: 'Falta tu rival.' };
    if (room.chess.turn() !== color) return { error: 'No es tu turno.' };
    const u = String(uci ?? '');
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
    this.checkEnd(room);
    this.touch(room);
    return {};
  }

  resign(room, color) {
    if (room.result !== '*' || !room.players.w || !room.players.b) return { error: 'No se puede abandonar ahora.' };
    this.finish(room, color === 'w' ? '0-1' : '1-0', 'resign');
    return {};
  }

  offerDraw(room, color) {
    if (room.result !== '*' || !room.players.w || !room.players.b) return { error: 'No se pueden ofrecer tablas ahora.' };
    if (room.drawOffer && room.drawOffer !== color) return this.acceptDraw(room, color);
    room.drawOffer = color;
    this.touch(room);
    return {};
  }

  acceptDraw(room, color) {
    if (room.result !== '*' || !room.drawOffer || room.drawOffer === color) return { error: 'No hay oferta de tablas.' };
    this.finish(room, '1/2-1/2', 'agreement');
    return {};
  }

  declineDraw(room, color) {
    if (room.drawOffer && room.drawOffer !== color) room.drawOffer = null;
    this.touch(room);
    return {};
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
    return {
      code: room.code,
      moves: room.moves,
      fen: room.chess.fen(),
      turn: room.chess.turn(),
      result: room.result,
      termination: room.termination,
      drawOffer: room.drawOffer,
      players: { w: pub(room.players.w), b: pub(room.players.b) },
    };
  }

  /** Borra salas inactivas. Devuelve cuántas borró. */
  sweep() {
    const limit = this.now() - ROOM_TTL_MS;
    let n = 0;
    for (const [code, room] of this.rooms) {
      const someoneHere = room.players.w?.connected || room.players.b?.connected;
      if (!someoneHere && room.touchedAt < limit) {
        this.rooms.delete(code);
        n++;
      }
    }
    return n;
  }
}
