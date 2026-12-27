// Partida contra otra persona a través del servidor de salas. El servidor es
// la autoridad (valida jugadas y resultado); aquí solo se refleja su estado,
// se registra la partida y se analiza en silencio con el motor local para el
// resumen final y el perfil del jugador.

import type { Chess } from 'chess.js';
import { createChess } from '../shared/chess960.js';
import type { Engine } from './engine';
import { analysePosition, movableMap, MoveTimer, newId, type ClockView, type PlayableGame } from './game';
import { deleteGame, saveGame } from './storage';
import { SCHEMA_VERSION, type Color, type GameRecord, type Result, type Score, type Termination } from './types';

const NET_KEY = 'ajedrez.net';
const BEAT_MS = 25_000; // latido: sin tráfico, algunas redes cortan la conexión
const PROBE_MS = 3_000; // sin contestar a un ping en este tiempo, la conexión está muerta
const OPEN_MS = 10_000; // un intento de conexión que no contesta cuenta como fallido
const NO_SERVER =
  'No se pudo conectar con el servidor de partidas. Revisa la conexión a internet o, si lo intentaste muchas veces seguidas, espera un minuto.';

/** El servidor contestó que no (sala inexistente, llena…): no es un fallo de red. */
export class RoomError extends Error {}

interface NetMove {
  san: string;
  uci: string;
  timeMs: number;
}

interface NetPlayer {
  name: string;
  connected: boolean;
}

export interface RoomState {
  code: string;
  moves: NetMove[];
  fen: string;
  turn: Color;
  result: Result;
  termination: string;
  drawOffer: Color | null;
  players: { w: NetPlayer | null; b: NetPlayer | null };
  /** Milisegundos que le quedan a cada uno al enviar el estado; `running` = de quién corre. */
  clock: { initialMs: number; incMs: number; w: number; b: number; running: Color | null } | null;
  rematch: Color | null;
  gameNo: number;
  /** Ajedrez 960: la posición de salida la elige el servidor. */
  variant?: '960';
  startFen?: string;
}

/** Control de tiempo al crear una sala. */
export interface ClockSetting {
  minutes: number;
  inc: number;
}

export interface OnlineEvents {
  onChange: () => void;
  onError: (msg: string) => void;
  /** Revancha aceptada: empieza otra partida en la misma sala. */
  onRestart?: (g: OnlineGame) => void;
  /** El rival acaba de entrar en la sala. */
  onOpponent?: (g: OnlineGame) => void;
  /** La sala se perdió y la partida no puede seguir; `reason` es para enseñarlo. */
  onLost?: (g: OnlineGame, reason: string) => void;
}

/** Lo que la interfaz muestra sobre la conexión. */
export interface NetInfo {
  code: string;
  connected: boolean;
  opponentName: string | null;
  opponentConnected: boolean;
  drawOffer: 'me' | 'them' | null;
  rematch: 'me' | 'them' | null;
  /** Ya llegó el estado de la sala (tras reanudar sin conexión, aún no). */
  synced: boolean;
  /** La partida se abrió en otra pestaña o dispositivo y esta quedó apartada. */
  elsewhere: boolean;
}

export type OnlineStart =
  | { create: { name: string; color: Color | 'random'; clock?: ClockSetting | null; variant?: '960' } }
  | { join: { code: string; name: string } }
  | { resume: GameRecord };

type ServerMsg =
  | { t: 'joined'; code: string; color: Color; token: string }
  | { t: 'state'; state: RoomState }
  | { t: 'rematch'; color: Color; gameNo: number }
  | { t: 'error'; msg: string; fatal?: boolean };

/** Sin código, el servidor crea una sala nueva; con código, entra en esa. */
function wsUrl(room?: string) {
  const q = room ? `?room=${encodeURIComponent(room)}` : '';
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${q}`;
}

/** Mensaje del servidor; null si es la respuesta al latido u otra cosa. */
function parseMsg(ev: MessageEvent): ServerMsg | null {
  if (ev.data === 'pong') return null;
  try {
    return JSON.parse(String(ev.data)) as ServerMsg;
  } catch {
    return null;
  }
}

/** Credenciales para volver a la sala tras recargar (no van en el registro exportable). */
interface NetSeat {
  gameId: string;
  code: string;
  token: string;
}

export function savedSeat(): NetSeat | null {
  try {
    return JSON.parse(localStorage.getItem(NET_KEY) ?? 'null');
  } catch {
    return null;
  }
}

const TERMINATIONS: Termination[] = ['checkmate', 'stalemate', 'repetition', 'insufficient', 'fifty-moves', 'resign', 'agreement', 'timeout'];

export class OnlineGame implements PlayableGame {
  /** Se rehace al saber la variante (la manda el servidor con el primer estado). */
  chess: Chess = createChess();
  record!: GameRecord;
  private ws: WebSocket | null = null;
  private seat: NetSeat | null = null;
  private state: RoomState | null = null;
  private timer = new MoveTimer();
  private pending = false;
  private disposed = false;
  private retry = 0;
  private retryTimer = 0;
  private openTimer = 0;
  private probeTimer = 0;
  private beat = 0;
  /** Se mandó un ping y aún no ha llegado nada. */
  private unanswered = false;
  private elsewhere = false;
  /** Reanudada sin rival: si el primer estado ya lo trae, es que acaba de entrar. */
  private expecting = false;
  /** Se dejó sin jugadas: borrada del historial, no se vuelve a guardar. */
  private discarded = false;
  private analyses: Promise<{ score?: Score; bestUci?: string }>[] = [];
  /** Momento (reloj local) en que llegó el último estado, para descontar el reloj. */
  private stateAt = 0;
  private claimedAt = 0;

  private constructor(
    private engine: Engine,
    private events: OnlineEvents,
  ) {}

  /**
   * Conecta y entra en la sala; se resuelve cuando ya tienes color asignado. Al
   * reanudar se resuelve enseguida: la partida queda en pantalla y se conecta
   * sola cuando pueda (solo se pierde si el servidor dice que la sala no existe).
   */
  static connect(engine: Engine, events: OnlineEvents, start: OnlineStart): Promise<OnlineGame> {
    const g = new OnlineGame(engine, events);
    return g.open(start).then(() => {
      g.listen();
      return g;
    });
  }

  private open(start: OnlineStart): Promise<void> {
    return new Promise((resolve, reject) => {
      if ('resume' in start) {
        const seat = savedSeat();
        if (!seat || seat.gameId !== start.resume.id) return reject(new Error('No hay datos para volver a esa sala.'));
        this.seat = seat;
        this.record = start.resume;
        this.chess = createChess(this.record.variant, this.record.startFen);
        for (const m of this.record.moves) this.chess.move(m.san);
        this.expecting = !this.record.opponentName;
        // Analiza lo que ya hubiera para completar el registro.
        this.record.moves.forEach((_, i) => this.analyseMove(i));
        this.link(seat.code, { t: 'rejoin', code: seat.code, token: seat.token });
        return resolve();
      }
      const hello = 'create' in start ? { t: 'create', ...start.create } : { t: 'join', ...start.join };
      this.link('join' in start ? start.join.code : undefined, hello, {
        joined: (msg) => {
          this.record = this.newRecord(msg.color, msg.code);
          this.seat = { gameId: this.record.id, code: msg.code, token: msg.token };
          resolve();
        },
        failed: reject,
      });
    });
  }

  /**
   * Abre una conexión con su latido y saluda con `hello`. `joining`: es la
   * primera; si falla, no se reintenta.
   */
  private link(
    code: string | undefined,
    hello: object,
    joining?: { joined: (msg: { code: string; color: Color; token: string }) => void; failed: (e: Error) => void },
  ) {
    const ws = new WebSocket(wsUrl(code));
    this.ws = ws;
    this.unanswered = false;
    const closed = (why = 0) => {
      this.drop();
      if (joining) return joining.failed(new Error(NO_SERVER));
      // Otra pestaña tomó el asiento: reconectar solo la echaría a ella, sin fin.
      if (why === 4000) {
        this.elsewhere = true;
        this.events.onChange();
      } else this.retryLater();
    };
    this.openTimer = window.setTimeout(closed, OPEN_MS);
    this.beat = window.setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (this.unanswered && this.record && !this.isOver) return this.reconnect();
      this.unanswered = true;
      ws.send('ping');
    }, BEAT_MS);
    ws.onopen = () => ws.send(JSON.stringify(hello));
    ws.onmessage = (ev) => {
      clearTimeout(this.openTimer);
      clearTimeout(this.probeTimer);
      this.unanswered = false;
      this.retry = 0;
      const msg = parseMsg(ev);
      if (!msg) return;
      if (joining && msg.t === 'joined') {
        joining.joined(msg);
        joining = undefined;
      } else if (joining && msg.t === 'error') {
        this.drop();
        joining.failed(new RoomError(msg.msg));
      } else this.onMessage(msg);
    };
    ws.onclose = (ev) => closed(ev.code);
  }

  /** Suelta la conexión actual sin esperar a su cierre: sus avisos tardíos ya no cuentan. */
  private drop() {
    clearTimeout(this.openTimer);
    clearTimeout(this.probeTimer);
    clearInterval(this.beat);
    const ws = this.ws;
    if (!ws) return;
    this.ws = null;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.close();
  }

  private newRecord(color: Color, code: string): GameRecord {
    return {
      id: newId(),
      schema: SCHEMA_VERSION,
      startedAt: new Date().toISOString(),
      mode: 'vs-human',
      playerColor: color,
      aiLevel: 0,
      roomCode: code,
      result: '*',
      termination: 'ongoing',
      pgn: '',
      moves: [],
    };
  }

  private onMessage(msg: ServerMsg) {
    if (this.disposed) return;
    if (msg.t === 'state') this.applyState(msg.state);
    else if (msg.t === 'rematch') this.restart(msg.color);
    else if (msg.t === 'error') {
      this.pending = false;
      if (msg.fatal) return this.lostRoom(msg.msg);
      this.events.onError(msg.msg);
      this.events.onChange();
    }
  }

  /** Reconexión automática con espera creciente (1 s, 2 s, 4 s... hasta 15 s). */
  private retryLater() {
    if (this.disposed || this.isOver) return;
    this.events.onChange();
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.reconnect(), Math.min(15000, 1000 * 2 ** this.retry++));
  }

  private reconnect() {
    clearTimeout(this.retryTimer);
    this.retryTimer = 0;
    const seat = this.seat;
    if (this.disposed || !seat) return;
    this.drop();
    this.link(seat.code, { t: 'rejoin', code: seat.code, token: seat.token });
    this.events.onChange();
  }

  /** Una conexión puede parecer abierta y estar muerta (móvil dormido): se comprueba. */
  private probe() {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    clearTimeout(this.probeTimer);
    this.ws.send('ping');
    this.probeTimer = window.setTimeout(() => this.reconnect(), PROBE_MS);
  }

  /** La app vuelve a primer plano o vuelve la red. */
  private wake = (ev: Event) => {
    if (document.visibilityState === 'hidden') return;
    if (this.elsewhere) {
      if (ev.type === 'online') return;
      this.elsewhere = false;
      this.reconnect();
    } else if (this.isOver) return;
    else if (this.retryTimer) this.reconnect();
    else this.probe();
  };

  private listen(on = true) {
    const set = on ? 'addEventListener' : 'removeEventListener';
    document[set]('visibilitychange', this.wake);
    for (const type of ['online', 'pageshow', 'focus']) window[set](type, this.wake);
  }

  /** La sala ya no existe en el servidor (o el rival se fue antes de empezar). */
  private lostRoom(msg: string) {
    if (this.isOver) {
      this.shutdown();
      return this.events.onChange();
    }
    let reason = msg;
    if (this.record.moves.length === 0) this.discard();
    else {
      reason = 'La sala ya no existe en el servidor; la partida queda como abandonada.';
      this.record.termination = 'abandoned';
      this.record.endedAt = new Date().toISOString();
      void this.persist();
    }
    this.forgetSeat();
    this.shutdown();
    this.events.onLost?.(this, reason);
  }

  /** Borra del historial una partida que no llegó a empezar. */
  private discard() {
    this.discarded = true;
    void deleteGame(this.record.id).catch(() => undefined);
  }

  /** Solo si el asiento guardado es el de esta partida (puede haber ya otro). */
  private forgetSeat() {
    if (savedSeat()?.gameId === this.record.id) localStorage.removeItem(NET_KEY);
  }

  private shutdown() {
    this.disposed = true;
    clearTimeout(this.retryTimer);
    this.listen(false);
    this.drop();
  }

  /** Revancha: la partida anterior ya está guardada; empieza otra con el color nuevo. */
  private restart(color: Color) {
    const code = this.seat?.code ?? this.record.roomCode ?? '';
    const opponent = this.record.opponentName;
    this.chess = createChess();
    this.analyses = [];
    this.state = null;
    this.pending = false;
    this.record = this.newRecord(color, code);
    if (opponent) this.record.opponentName = opponent;
    if (this.seat) {
      this.seat = { ...this.seat, gameId: this.record.id };
      localStorage.setItem(NET_KEY, JSON.stringify(this.seat));
    }
    this.events.onRestart?.(this);
  }

  private applyState(st: RoomState) {
    const arrived = !!st.players.w && !!st.players.b && (this.state ? this.waiting : this.expecting);
    this.expecting = false;
    this.state = st;
    this.stateAt = performance.now();
    this.pending = false;
    if (st.clock && !this.record.timeControl)
      this.record.timeControl = `${Math.round(st.clock.initialMs / 60_000)}+${Math.round(st.clock.incMs / 1000)}`;
    const opp = st.players[this.playerColor === 'w' ? 'b' : 'w'];
    if (opp) this.record.opponentName = opp.name;
    // Partida 960 aún sin jugadas: la posición de salida es la del servidor.
    if (st.variant === '960' && st.startFen && this.record.moves.length === 0 && this.record.startFen !== st.startFen) {
      this.record.variant = '960';
      this.record.startFen = st.startFen;
      this.chess = createChess('960', st.startFen);
    }
    // Añade las jugadas nuevas que trae el servidor.
    const before = this.record.moves.length;
    for (let i = before; i < st.moves.length; i++) {
      const nm = st.moves[i];
      const fenBefore = this.chess.fen();
      const mv = this.chess.move(nm.san);
      this.record.moves.push({
        ply: i + 1,
        color: mv.color,
        by: mv.color === this.playerColor ? 'player' : 'opponent',
        san: mv.san,
        uci: nm.uci,
        fenBefore,
        timeMs: nm.timeMs,
      });
      this.analyseMove(i);
    }
    if (st.moves.length > before && this.chess.turn() === this.playerColor) this.timer.reset();
    if (st.result !== '*' && this.record.result === '*') {
      this.record.result = st.result;
      this.record.termination = TERMINATIONS.includes(st.termination as Termination) ? (st.termination as Termination) : 'resign';
      this.record.endedAt = new Date().toISOString();
      this.forgetSeat();
    }
    this.updatePgn();
    void this.persist();
    this.events.onChange();
    if (arrived) this.events.onOpponent?.(this);
  }

  /** Encola el análisis de la posición anterior y posterior a la jugada i. */
  private analyseMove(i: number) {
    const record = this.record; // tras una revancha, this.record ya es otra partida
    const rec = record.moves[i];
    const at = (k: number, fen: string) => (this.analyses[k] ??= analysePosition(this.engine, fen));
    const before = at(i, rec.fenBefore);
    const nextFen = this.record.moves[i + 1]?.fenBefore ?? this.chess.fen();
    const after = at(i + 1, nextFen);
    void before.then((a) => {
      rec.evalBefore = a.score;
      rec.bestUci = a.bestUci;
    });
    void after.then(async (a) => {
      rec.evalAfter = a.score;
      await this.persist(record);
    });
  }

  // --- PlayableGame ---------------------------------------------------------

  get playerColor(): Color {
    return this.record.playerColor;
  }
  get isOver() {
    return this.record.result !== '*';
  }
  /** Ya se salió de esta sala. */
  get closed() {
    return this.disposed;
  }
  get waiting() {
    return !this.state || !this.state.players.w || !this.state.players.b;
  }
  get thinking() {
    return !this.isOver && this.chess.turn() !== this.playerColor;
  }
  private get myTurn() {
    const open = this.ws?.readyState === WebSocket.OPEN;
    return !this.isOver && !this.waiting && !this.pending && open && this.chess.turn() === this.playerColor;
  }

  get net(): NetInfo {
    const st = this.state;
    const opp = st?.players[this.playerColor === 'w' ? 'b' : 'w'] ?? null;
    return {
      code: this.seat?.code ?? this.record.roomCode ?? '',
      connected: !!this.ws && this.ws.readyState === WebSocket.OPEN,
      opponentName: opp?.name ?? null,
      opponentConnected: !!opp?.connected,
      drawOffer: !st?.drawOffer ? null : st.drawOffer === this.playerColor ? 'me' : 'them',
      rematch: !st?.rematch ? null : st.rematch === this.playerColor ? 'me' : 'them',
      synced: !!st,
      elsewhere: this.elsewhere,
    };
  }

  /** Reloj descontado hasta ahora; null si la sala no tiene reloj. */
  clock(): ClockView | null {
    const c = this.state?.clock;
    if (!c) return null;
    const view = { w: c.w, b: c.b, running: this.isOver ? null : c.running };
    if (view.running) {
      view[view.running] = Math.max(0, view[view.running] - (performance.now() - this.stateAt));
      // A cero: que el servidor lo compruebe (por si su alarma se retrasa).
      if (view[view.running] === 0 && performance.now() - this.claimedAt > 2000) {
        this.claimedAt = performance.now();
        this.send({ t: 'claim-time' });
      }
    }
    return view;
  }

  async start() {
    // El asiento se guarda al pasar a ser la partida actual: una conexión que se
    // descarta antes no pisa el de la anterior.
    if (this.seat && !this.isOver && !this.disposed) localStorage.setItem(NET_KEY, JSON.stringify(this.seat));
    await this.persist();
    if (this.chess.turn() === this.playerColor) this.timer.reset();
    this.events.onChange();
  }

  movable(): Map<string, string[]> | null {
    if (!this.myTurn) return null;
    return movableMap(this.chess);
  }

  needsPromotion(from: string, to: string): boolean {
    return this.chess.moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion);
  }

  async playerMove(from: string, to: string, promotion?: string) {
    if (!this.myTurn) return;
    this.pending = true;
    this.send({ t: 'move', uci: from + to + (promotion ?? ''), timeMs: this.timer.elapsed() });
    this.events.onChange();
  }

  resign() {
    this.send({ t: 'resign' });
  }
  offerDraw() {
    this.send({ t: 'draw-offer' });
  }
  acceptDraw() {
    this.send({ t: 'draw-accept' });
  }
  declineDraw() {
    this.send({ t: 'draw-decline' });
  }
  offerRematch() {
    this.send({ t: 'rematch' });
  }

  async whenAnalysed() {
    await Promise.all(this.analyses);
    await this.persist();
  }

  /**
   * Salir de la partida. Si sigue en juego y hay rival, cuenta como abandono;
   * sin jugadas, se cierra la sala y no queda en el historial.
   */
  dispose() {
    if (this.disposed) return;
    // Apartada por otra pestaña: la partida y su asiento son ahora de aquella.
    if (!this.elsewhere) {
      if (!this.isOver && this.record.moves.length > 0) {
        if (!this.waiting) this.send({ t: 'resign' });
        this.record.termination = 'abandoned';
        this.record.endedAt = new Date().toISOString();
        void this.persist();
      } else if (!this.isOver) {
        if (this.ws?.readyState === WebSocket.OPEN) this.send({ t: 'leave' });
        this.discard();
      }
      this.forgetSeat();
    }
    this.shutdown();
  }

  private send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else this.events.onError('Sin conexión con el servidor; reintentando…');
  }

  private updatePgn() {
    const r = this.record;
    const me = 'Jugador';
    const them = r.opponentName ?? 'Rival';
    this.chess.setHeader('Event', 'Partida en red');
    this.chess.setHeader('Date', r.startedAt.slice(0, 10).replace(/-/g, '.'));
    this.chess.setHeader('White', r.playerColor === 'w' ? me : them);
    this.chess.setHeader('Black', r.playerColor === 'b' ? me : them);
    this.chess.setHeader('Result', r.result);
    let pgn = this.chess.pgn();
    if (r.result !== '*' && !pgn.trimEnd().endsWith(r.result)) pgn = pgn.trimEnd() + ' ' + r.result;
    r.pgn = pgn;
  }

  private persist(record = this.record) {
    if (this.discarded && record === this.record) return Promise.resolve();
    return saveGame(record).catch((e) => this.events.onError(`No se pudo guardar: ${String(e)}`));
  }
}

