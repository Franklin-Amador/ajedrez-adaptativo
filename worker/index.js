// Servidor en la nube (Cloudflare Workers + Durable Objects).
//
// El Worker sirve la app (archivos estáticos de dist/) y enruta cada
// conexión /ws?room=CÓDIGO al Durable Object de esa sala. Cada sala es un
// objeto propio que guarda su estado en disco, así sobrevive a reinicios y
// puede "hibernar" sin coste mientras nadie juega.
//
// Las reglas de las salas son las mismas que en red local (server/rooms.js).

import { DurableObject } from 'cloudflare:workers';
import { CODE_RE, MessageLimiter, ROOM_TTL_MS, RoomManager, applyMessage, randomCode } from '../server/rooms.js';
import { handleApi, ipKey } from './accounts.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, Date.now(), (p) => ctx.waitUntil(p));
    if (url.pathname !== '/ws') return env.ASSETS.fetch(request);
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se esperaba un WebSocket', { status: 426 });
    // Solo la propia app: otra web no puede abrir salas desde el navegador de sus visitas.
    if (request.headers.get('Origin') !== url.origin) return new Response('Origen no permitido', { status: 403 });
    // Límite por IP al abrir conexiones (crear, unirse o reconectar): frena a
    // quien prueba códigos de sala. Mismo límite que las cuentas, contador propio.
    if (env.AUTH_LIMIT) {
      const { success } = await env.AUTH_LIMIT.limit({ key: `rooms:${ipKey(request)}` });
      if (!success) return new Response('Demasiados intentos. Espera un minuto.', { status: 429 });
    }
    // Sin código: sala nueva, con un código elegido aquí. Con código: esa sala.
    const asked = (url.searchParams.get('room') ?? '').toUpperCase();
    if (asked && !CODE_RE.test(asked)) return new Response('Código no válido', { status: 400 });
    const code = asked || randomCode();
    const headers = new Headers(request.headers);
    headers.set('X-Room-Code', code);
    headers.set('X-Room-New', asked ? '0' : '1');
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(request, { headers }));
  },
};

const MAX_MESSAGE = 4096;

export class ChessRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = new RoomManager();
    /** @type {any} */
    this.room = null;
    /** Freno por conexión; si el objeto hiberna se pierde, y no importa. */
    this.limiters = new WeakMap();
    // Responde al latido del cliente sin despertar al objeto.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const data = await ctx.storage.get('room');
      if (data) this.room = this.rooms.restore(data);
    });
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      code: request.headers.get('X-Room-Code'),
      isNew: request.headers.get('X-Room-New') === '1',
      color: null,
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    let limiter = this.limiters.get(ws);
    if (!limiter) this.limiters.set(ws, (limiter = new MessageLimiter()));
    if (!limiter.allow()) return ws.close(1008, 'Demasiados mensajes');
    if (typeof data !== 'string' || data.length > MAX_MESSAGE) return this.send(ws, { t: 'error', msg: 'Mensaje no válido.' });
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return this.send(ws, { t: 'error', msg: 'Mensaje no válido.' });
    }
    const att = ws.deserializeAttachment();
    // Esta conexión solo puede tocar su propia sala.
    if (msg?.t === 'create' && !att.isNew) return this.send(ws, { t: 'error', msg: 'Acción no válida.' });
    if ((msg?.t === 'join' || msg?.t === 'rejoin') && (typeof msg.code !== 'string' || msg.code.toUpperCase() !== att.code)) {
      return this.send(ws, { t: 'error', msg: 'Código no válido.', fatal: msg.t === 'rejoin' });
    }
    const seat = this.room && att.color ? { room: this.room, color: att.color } : null;
    const r = applyMessage(this.rooms, seat, msg, att.code);
    if (r.closed) return this.closeRoom(ws, r.notice);
    if (r.leave) return ws.close(1000, 'Salió');
    if (r.error) this.send(ws, { t: 'error', msg: r.error, fatal: r.fatal });
    if (r.seat) {
      this.room = r.seat.room;
      // Si ese jugador tenía otra conexión abierta (otra pestaña), se cierra.
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.color === r.seat.color) {
          other.serializeAttachment({ ...other.deserializeAttachment(), color: null });
          other.close(4000, 'Conectado desde otro sitio');
        }
      }
      ws.serializeAttachment({ ...att, color: r.seat.color, isNew: false });
      this.send(ws, r.joined);
    }
    if (r.restarted) this.swapColors();
    if (r.changed) await this.save();
    else if (r.resync) {
      this.syncConnected();
      this.send(ws, { t: 'state', state: this.rooms.publicState(r.resync) });
    }
  }

  async webSocketClose(ws) {
    const color = ws.deserializeAttachment()?.color;
    if (color && this.room) {
      ws.serializeAttachment({ ...ws.deserializeAttachment(), color: null });
      // No hace falta guardar: quién está conectado sale de las conexiones abiertas.
      this.broadcast();
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  /**
   * Alguien salió antes de empezar: se avisa al otro, se sueltan las conexiones
   * y se borra lo guardado. Sin asiento, al cerrarse no tocan nada.
   */
  async closeRoom(leaver, notice) {
    this.room = null;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment();
      const seated = !!att?.color;
      ws.serializeAttachment({ ...att, color: null });
      if (ws !== leaver && seated) this.send(ws, notice);
      if (ws === leaver || seated) ws.close(1000, 'Sala cerrada');
    }
    await this.ctx.storage.deleteAll();
  }

  /** Revancha: cada conexión pasa al otro color y se le avisa. */
  swapColors() {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment();
      if (!att?.color) continue;
      const color = att.color === 'w' ? 'b' : 'w';
      ws.serializeAttachment({ ...att, color });
      this.send(ws, { t: 'rematch', color, gameNo: this.room.gameNo });
    }
  }

  /** Próxima alarma: la caída de bandera si hay reloj en marcha; si no, la limpieza. */
  nextAlarm() {
    const cleanup = Date.now() + ROOM_TTL_MS + 60_000;
    const flag = this.room ? this.rooms.deadline(this.room) : null;
    return flag === null ? cleanup : Math.min(flag + 50, cleanup);
  }

  /** Cae una bandera, o borra la sala si lleva un día sin actividad y no hay nadie. */
  async alarm() {
    if (!this.room) return this.ctx.storage.deleteAll();
    if (this.rooms.checkTime(this.room)) return this.save();
    this.syncConnected();
    const someoneHere = this.room.players.w?.connected || this.room.players.b?.connected;
    if (!someoneHere && this.rooms.expired(this.room)) {
      this.room = null;
      await this.ctx.storage.deleteAll();
    } else {
      await this.schedule();
    }
  }

  /**
   * Programa la alarma solo si hace falta antes que la que ya hay: cada cambio
   * cuenta como una escritura. Si salta de más, `alarm` pone la siguiente.
   */
  async schedule() {
    const at = this.nextAlarm();
    const current = await this.ctx.storage.getAlarm();
    if (current === null || at < current) await this.ctx.storage.setAlarm(at);
  }

  /** "Conectado" sale de las conexiones abiertas, no de lo guardado. */
  syncConnected() {
    const here = new Set(
      this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment()?.color).filter(Boolean),
    );
    for (const c of ['w', 'b']) if (this.room.players[c]) this.room.players[c].connected = here.has(c);
  }

  async save() {
    if (!this.room) return;
    this.rooms.touch(this.room);
    await this.ctx.storage.put('room', this.rooms.serialize(this.room));
    if (!this.room) return; // se cerró mientras se guardaba
    await this.schedule();
    this.broadcast();
  }

  /** Manda el estado a los dos jugadores. */
  broadcast() {
    if (!this.room) return;
    this.syncConnected();
    const state = JSON.stringify({ t: 'state', state: this.rooms.publicState(this.room) });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.deserializeAttachment()?.color) {
        try {
          ws.send(state);
        } catch {
          // conexión cerrándose
        }
      }
    }
  }

  send(ws, msg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // conexión cerrándose
    }
  }
}
