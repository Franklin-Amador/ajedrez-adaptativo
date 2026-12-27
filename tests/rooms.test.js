import { describe, expect, it } from 'vitest';
import { MessageLimiter, RoomManager, applyMessage, cleanClock } from '../server/rooms.js';

function seq(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

function setup() {
  let t = 0;
  const rm = new RoomManager({ now: () => t, random: seq([0.1, 0.7, 0.3, 0.9, 0.5, 0.2]) });
  const a = rm.create('Ana', 'w');
  const b = rm.join(a.room.code.toLowerCase(), 'Beto');
  return { rm, a, b, room: a.room, advance: (ms) => (t += ms) };
}

describe('salas', () => {
  it('crea y une: cada uno con su color', () => {
    const { a, b, room, rm } = setup();
    expect(room.code).toMatch(/^[A-Z2-9]{6}$/);
    expect([a.color, b.color]).toEqual(['w', 'b']);
    expect(a.token).not.toBe(b.token);
    expect(rm.publicState(room).players).toEqual({ w: { name: 'Ana', connected: true }, b: { name: 'Beto', connected: true } });
    expect(JSON.stringify(rm.publicState(room))).not.toContain(a.token);
  });

  it('rechaza un tercer jugador y códigos inexistentes', () => {
    const { rm, room } = setup();
    expect(rm.join(room.code, 'Caro').error).toMatch(/llena/);
    expect(rm.join('ZZZZZZ', 'Caro').error).toMatch(/No existe/);
  });

  it('valida turno y legalidad en el servidor', () => {
    const { rm, room } = setup();
    expect(rm.move(room, 'b', 'e7e5', 0).error).toMatch(/turno/);
    expect(rm.move(room, 'w', 'e2e5', 0).error).toMatch(/ilegal/);
    expect(rm.move(room, 'w', 'e2e4', 1500)).toEqual({ changed: true });
    expect(room.moves).toEqual([{ san: 'e4', uci: 'e2e4', timeMs: 1500 }]);
  });

  it('no deja mover sin rival', () => {
    const rm = new RoomManager();
    const a = rm.create('Ana', 'w');
    expect(rm.move(a.room, 'w', 'e2e4', 0).error).toMatch(/rival/);
  });

  it('detecta el mate (mate del pastor)', () => {
    const { rm, room } = setup();
    for (const [c, u] of [['w', 'e2e4'], ['b', 'e7e5'], ['w', 'f1c4'], ['b', 'b8c6'], ['w', 'd1h5'], ['b', 'g8f6'], ['w', 'h5f7']]) {
      expect(rm.move(room, c, u, 0)).toEqual({ changed: true });
    }
    expect([room.result, room.termination]).toEqual(['1-0', 'checkmate']);
    expect(rm.move(room, 'b', 'e8e7', 0).error).toMatch(/terminó/);
  });

  it('abandono y tablas de mutuo acuerdo', () => {
    const s1 = setup();
    s1.rm.resign(s1.room, 'b');
    expect([s1.room.result, s1.room.termination]).toEqual(['1-0', 'resign']);

    const s2 = setup();
    expect(s2.rm.acceptDraw(s2.room, 'b').error).toBeTruthy();
    s2.rm.offerDraw(s2.room, 'w');
    expect(s2.room.drawOffer).toBe('w');
    expect(s2.rm.acceptDraw(s2.room, 'w').error).toBeTruthy(); // no puedes aceptar tu propia oferta
    s2.rm.acceptDraw(s2.room, 'b');
    expect([s2.room.result, s2.room.termination]).toEqual(['1/2-1/2', 'agreement']);
  });

  it('una jugada retira la oferta de tablas', () => {
    const { rm, room } = setup();
    rm.offerDraw(room, 'w');
    rm.move(room, 'w', 'e2e4', 0);
    expect(room.drawOffer).toBeNull();
  });

  it('reconexión con el token correcto', () => {
    const { rm, a, room } = setup();
    rm.disconnect(room, 'w');
    expect(rm.publicState(room).players.w.connected).toBe(false);
    expect(rm.rejoin(room.code, 'otro').error).toBeTruthy();
    expect(rm.rejoin(room.code, a.token).color).toBe('w');
    expect(rm.publicState(room).players.w.connected).toBe(true);
  });

  it('limpia salas vacías e inactivas', () => {
    const { rm, room, advance } = setup();
    rm.disconnect(room, 'w');
    advance(60 * 60 * 1000);
    expect(rm.sweep()).toBe(0); // alguien sigue conectado
    rm.disconnect(room, 'b');
    advance(25 * 60 * 60 * 1000);
    expect(rm.sweep()).toBe(1);
    expect(rm.rooms.size).toBe(0);
  });

  it('limpia nombres', () => {
    const rm = new RoomManager();
    expect(rm.create('  <b>x</b>  ', 'w').room.players.w.name).toBe('bx/b');
    expect(rm.create('', 'w').room.players.w.name).toBe('Jugador');
  });

  it('guarda y recupera una sala a mitad de partida', () => {
    const { rm, a, room } = setup();
    for (const [c, u] of [['w', 'e2e4'], ['b', 'e7e5'], ['w', 'g1f3']]) rm.move(room, c, u, 100);
    const data = JSON.parse(JSON.stringify(rm.serialize(room)));
    expect(data.chess).toBeUndefined();
    const other = new RoomManager();
    const back = other.restore(data);
    expect(back.chess.fen()).toBe(room.chess.fen());
    expect(other.rejoin(room.code, a.token).color).toBe('w');
    expect(other.move(back, 'b', 'b8c6', 0)).toEqual({ changed: true });
  });

  it('crea con un código dado y no pisa una sala existente', () => {
    const rm = new RoomManager();
    expect(rm.create('Ana', 'w', 'ABCDEF').room.code).toBe('ABCDEF');
    expect(rm.create('Otro', 'w', 'ABCDEF').error).toMatch(/en uso/);
  });

  it('protocolo común: unirse, jugar y errores', () => {
    const rm = new RoomManager();
    const c = applyMessage(rm, null, { t: 'create', name: 'Ana', color: 'w' });
    expect(c.joined).toMatchObject({ t: 'joined', color: 'w' });
    const j = applyMessage(rm, null, { t: 'join', code: c.joined.code, name: 'Beto' });
    expect(applyMessage(rm, c.seat, { t: 'move', uci: 'e2e4', timeMs: 5 })).toEqual({ error: undefined, changed: c.seat.room });
    expect(applyMessage(rm, j.seat, { t: 'move', uci: 'e2e4' }).error).toMatch(/ilegal/);
    expect(applyMessage(rm, null, { t: 'resign' }).error).toMatch(/ninguna sala/);
    expect(applyMessage(rm, null, { t: 'rejoin', code: 'XXXXXX', token: 'x' })).toMatchObject({ fatal: true });
    expect(applyMessage(rm, null, { t: 'hack' }).error).toMatch(/desconocida/);
  });
});

describe('reloj', () => {
  /** Sala con reloj de 1 min + 2 s; el tiempo lo controla la prueba. */
  function clockRoom(clock = { minutes: 1, inc: 2 }) {
    let t = 1_000_000;
    const rm = new RoomManager({ now: () => t });
    const a = rm.create('Ana', 'w', undefined, clock);
    rm.join(a.room.code, 'Beto');
    return { rm, room: a.room, advance: (ms) => (t += ms) };
  }

  it('valida el control de tiempo pedido', () => {
    expect(cleanClock({ minutes: 5, inc: 3 })).toEqual({ initialMs: 300_000, incMs: 3000 });
    for (const bad of [null, {}, { minutes: 0 }, { minutes: 61 }, { minutes: 5, inc: -1 }, { minutes: 2.5 }, { minutes: '5' }])
      expect(cleanClock(bad)).toBeNull();
    const rm = new RoomManager();
    expect(rm.publicState(rm.create('Ana', 'w').room).clock).toBeNull();
  });

  it('arranca tras la primera jugada de blancas, descuenta y suma el incremento', () => {
    const { rm, room, advance } = clockRoom();
    advance(30_000); // pensar la primera jugada no cuenta
    rm.move(room, 'w', 'e2e4', 0);
    expect(rm.publicState(room).clock).toMatchObject({ w: 60_000, b: 60_000, running: 'b' });
    advance(10_000);
    expect(rm.publicState(room).clock).toMatchObject({ b: 50_000, running: 'b' });
    rm.move(room, 'b', 'e7e5', 0);
    expect(rm.publicState(room).clock).toMatchObject({ w: 60_000, b: 52_000, running: 'w' });
    advance(5_000);
    rm.move(room, 'w', 'g1f3', 0);
    expect(rm.publicState(room).clock).toMatchObject({ w: 57_000, b: 52_000, running: 'b' });
  });

  it('cae la bandera: el servidor lo detecta aunque nadie mueva', () => {
    const { rm, room, advance } = clockRoom();
    rm.move(room, 'w', 'e2e4', 0);
    advance(59_000);
    expect(rm.checkTime(room)).toBe(false);
    expect(rm.deadline(room)).toBe(1_000_000 + 60_000);
    advance(1_000);
    expect(rm.checkTime(room)).toBe(true);
    expect([room.result, room.termination]).toEqual(['1-0', 'timeout']);
    expect(rm.publicState(room).clock).toMatchObject({ b: 0, running: null });
    expect(rm.deadline(room)).toBeNull();
  });

  it('una jugada que llega tarde no vale y pierde por tiempo', () => {
    const { rm, room, advance } = clockRoom();
    rm.move(room, 'w', 'e2e4', 0);
    advance(61_000);
    expect(rm.move(room, 'b', 'e7e5', 0).error).toMatch(/tiempo/);
    expect(room.moves).toHaveLength(1);
    expect(room.result).toBe('1-0');
  });

  it('si al rival solo le queda el rey, perder por tiempo es tablas', () => {
    const { rm, room } = clockRoom();
    room.chess.load('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1'); // negras solo tienen el rey
    rm.flag(room, 'w');
    expect([room.result, room.termination]).toEqual(['1/2-1/2', 'timeout']);
  });

  it('abandonar para el reloj con el tiempo que quedaba', () => {
    const { rm, room, advance } = clockRoom();
    rm.move(room, 'w', 'e2e4', 0);
    advance(20_000);
    rm.resign(room, 'w');
    advance(60_000);
    expect(rm.publicState(room).clock).toMatchObject({ b: 40_000, running: null });
  });

  it('el reloj sobrevive a guardar y recuperar la sala', () => {
    const { rm, room, advance } = clockRoom();
    rm.move(room, 'w', 'e2e4', 0);
    advance(10_000);
    const rm2 = new RoomManager({ now: () => 1_000_000 + 10_000 });
    const back = rm2.restore(rm.serialize(room));
    expect(rm2.publicState(back).clock).toMatchObject({ b: 50_000, running: 'b' });
  });
});

describe('revancha', () => {
  it('cuando los dos la piden, la sala vuelve a empezar con los colores cambiados', () => {
    const { rm, a, b, room } = setup();
    expect(rm.offerRematch(room, 'w').error).toMatch(/terminar/);
    rm.resign(room, 'b');
    expect(rm.offerRematch(room, 'w')).toEqual({ changed: true });
    expect(rm.publicState(room).rematch).toBe('w');
    expect(rm.offerRematch(room, 'w')).toEqual({}); // pedirla dos veces no la acepta
    expect(rm.offerRematch(room, 'b')).toEqual({ changed: true, restarted: true });
    const st = rm.publicState(room);
    expect(st).toMatchObject({ result: '*', termination: 'ongoing', moves: [], rematch: null, gameNo: 2 });
    expect(st.players).toEqual({ w: { name: 'Beto', connected: true }, b: { name: 'Ana', connected: true } });
    // Cada uno vuelve a entrar con su token, ahora con el otro color.
    expect(rm.rejoin(room.code, a.token).color).toBe('b');
    expect(rm.rejoin(room.code, b.token).color).toBe('w');
  });

  it('reinicia también el reloj', () => {
    let t = 0;
    const rm = new RoomManager({ now: () => t });
    const { room } = rm.create('Ana', 'w', undefined, { minutes: 3, inc: 0 });
    rm.join(room.code, 'Beto');
    rm.move(room, 'w', 'e2e4', 0);
    t += 5000;
    rm.resign(room, 'b');
    rm.offerRematch(room, 'b');
    rm.offerRematch(room, 'w');
    expect(rm.publicState(room).clock).toMatchObject({ w: 180_000, b: 180_000, running: null });
  });

  it('protocolo: rematch y claim-time', () => {
    let t = 0;
    const rm = new RoomManager({ now: () => t });
    const c = applyMessage(rm, null, { t: 'create', name: 'Ana', color: 'w', clock: { minutes: 1, inc: 0 } });
    const j = applyMessage(rm, null, { t: 'join', code: c.joined.code, name: 'Beto' });
    applyMessage(rm, c.seat, { t: 'move', uci: 'e2e4', timeMs: 0 });
    expect(applyMessage(rm, j.seat, { t: 'claim-time' }).changed).toBeUndefined();
    t += 60_000;
    expect(applyMessage(rm, c.seat, { t: 'claim-time' }).changed).toBe(c.seat.room);
    expect(c.seat.room.termination).toBe('timeout');
    expect(applyMessage(rm, c.seat, { t: 'rematch' }).restarted).toBeUndefined();
    expect(applyMessage(rm, j.seat, { t: 'rematch' }).restarted).toBe(true);
  });
});

describe('ajedrez 960 en salas', () => {
  it('el servidor elige la posición y la manda a los dos', () => {
    const rm = new RoomManager({ random: seq([0.1, 0.7, 0.3, 0.9, 0.5, 0.2, 0.35]) });
    const c = applyMessage(rm, null, { t: 'create', name: 'Ana', color: 'w', variant: '960' });
    applyMessage(rm, null, { t: 'join', code: c.joined.code, name: 'Beto' });
    const st = rm.publicState(c.seat.room);
    expect(st.variant).toBe('960');
    expect(st.startFen).toMatch(/^[bnrqk]{8}\/p{8}\/8\/8\/8\/8\/P{8}\/[BNRQK]{8} w [A-H]{2}[a-h]{2} - 0 1$/);
    expect(st.fen.split(' ')[0]).toBe(st.startFen.split(' ')[0]);
    // Una sala normal no lleva variante.
    const n = applyMessage(rm, null, { t: 'create', name: 'Ana', color: 'w', variant: 'otra' });
    expect(rm.publicState(n.seat.room).variant).toBeUndefined();
  });

  it('valida el enroque 960 y lo recupera tras guardar', () => {
    const { rm, room } = setup();
    const data = rm.serialize(room);
    data.variant = '960';
    data.startFen = 'rk5r/pppppppp/8/8/8/8/PPPPPPPP/RK5R w HAha - 0 1';
    const rm2 = new RoomManager();
    const r = rm2.restore(data);
    expect(rm2.move(r, 'w', 'b1a1', 0)).toEqual({ changed: true }); // largo: rey sobre su torre
    expect(rm2.move(r, 'b', 'b8g8', 0)).toEqual({ changed: true }); // corto: rey a g8
    expect(r.moves.map((m) => [m.san, m.uci])).toEqual([['O-O-O', 'b1a1'], ['O-O', 'b8h8']]);
    expect(rm2.move(r, 'w', 'c1b1', 0)).toEqual({ changed: true });
    const back = new RoomManager().restore(rm2.serialize(r));
    expect(back.chess.fen()).toBe(r.chess.fen());
    expect(back.chess.get('f8')).toEqual({ type: 'r', color: 'b' });
  });

  it('la revancha empieza en otra posición', () => {
    let k = 0;
    const rm = new RoomManager({ random: () => [0.1, 0.9][k++ % 2] });
    const { room } = rm.create('Ana', 'w', undefined, null, '960');
    rm.join(room.code, 'Beto');
    const first = room.startFen;
    rm.resign(room, 'b');
    rm.offerRematch(room, 'b');
    rm.offerRematch(room, 'w');
    expect(room.startFen).not.toBe(first);
    expect(rm.publicState(room).fen.split(' ')[0]).toBe(room.startFen.split(' ')[0]);
  });
});

describe('abusos', () => {
  it('lo que no cambia la sala no se guarda: solo se reenvía el estado a quien lo mandó', () => {
    const { rm, room } = setup();
    const seat = { room, color: 'w' };
    for (const msg of [{ t: 'draw-decline' }, { t: 'draw-accept' }, { t: 'move', uci: 'e2e5' }]) {
      const r = applyMessage(rm, seat, msg);
      expect(r.changed).toBeUndefined();
      expect(r.resync).toBe(room);
    }
    expect(applyMessage(rm, seat, { t: 'rematch' }).changed).toBeUndefined();
  });

  it('una oferta de tablas por jugada', () => {
    const { rm, room } = setup();
    expect(rm.offerDraw(room, 'w')).toEqual({ changed: true });
    expect(rm.offerDraw(room, 'w')).toEqual({});
    rm.declineDraw(room, 'b');
    expect(rm.offerDraw(room, 'w').error).toMatch(/próxima jugada/);
    rm.move(room, 'w', 'e2e4', 0);
    expect(rm.offerDraw(room, 'w')).toEqual({ changed: true });
  });

  it('un mensaje con objetos en lugar de texto no lanza', () => {
    const { rm, room } = setup();
    const bad = { toString: null, valueOf: null };
    expect(applyMessage(rm, null, { t: 'create', name: bad }).seat.room.players).toBeTruthy();
    expect(applyMessage(rm, null, { t: 'join', code: bad }).error).toBeTruthy();
    expect(applyMessage(rm, null, { t: 'rejoin', code: bad, token: bad }).error).toBeTruthy();
    expect(applyMessage(rm, { room, color: 'w' }, { t: 'move', uci: bad, timeMs: 1 }).error).toMatch(/ilegal/);
  });

  it('frena a quien manda mensajes sin parar, y no a una partida rápida', () => {
    let t = 0;
    const flood = new MessageLimiter(() => t);
    let ok = 0;
    for (let i = 0; i < 1000; i++) if (flood.allow()) ok++;
    expect(ok).toBe(30);
    const bullet = new MessageLimiter(() => t);
    for (let i = 0; i < 300; i++) {
      t += 400;
      expect(bullet.allow()).toBe(true);
    }
  });
});

describe('salir antes de empezar', () => {
  const create = () => {
    const rm = new RoomManager();
    const a = applyMessage(rm, null, { t: 'create', name: 'Ana', color: 'w' });
    return { rm, a, code: a.joined.code };
  };
  const full = () => {
    const s = create();
    const b = applyMessage(s.rm, null, { t: 'join', code: s.code, name: 'Beto' });
    return { ...s, b };
  };

  it('quien está solo cierra la sala', () => {
    const { rm, a, code } = create();
    const r = applyMessage(rm, a.seat, { t: 'leave' });
    expect(r.closed).toBe(a.seat.room);
    expect(rm.join(code, 'Beto').error).toBe('No existe una sala con ese código.');
    expect(rm.rejoin(code, a.joined.token).error).toBe('La sala ya no existe.');
  });

  it('con rival y sin jugadas, se cierra y al otro se le dice quién salió', () => {
    const { rm, b, code } = full();
    const r = applyMessage(rm, b.seat, { t: 'leave' });
    expect(r.closed.code).toBe(code);
    expect(r.notice).toEqual({ t: 'error', fatal: true, msg: 'Beto salió antes de empezar.' });
    expect(rm.rooms.has(code)).toBe(false);
  });

  it('con jugadas o terminada, la sala sigue', () => {
    const s = full();
    s.rm.move(s.a.seat.room, 'w', 'e2e4', 0);
    expect(applyMessage(s.rm, s.a.seat, { t: 'leave' })).toEqual({ leave: true });
    expect(s.rm.rooms.has(s.code)).toBe(true);
    const t = full();
    t.rm.resign(t.a.seat.room, 'w'); // terminada sin jugadas
    expect(applyMessage(t.rm, t.a.seat, { t: 'leave' })).toEqual({ leave: true });
    expect(t.rm.rooms.has(t.code)).toBe(true);
  });

  it('tras la revancha, la partida nueva aún sin jugadas también se cierra', () => {
    const { rm, a, b, code } = full();
    rm.move(a.seat.room, 'w', 'e2e4', 0);
    rm.resign(a.seat.room, 'b');
    applyMessage(rm, a.seat, { t: 'rematch' });
    applyMessage(rm, b.seat, { t: 'rematch' });
    expect(applyMessage(rm, { room: a.seat.room, color: 'b' }, { t: 'leave' }).notice.msg).toBe('Ana salió antes de empezar.');
    expect(rm.rooms.has(code)).toBe(false);
  });

  it('sin asiento no cierra nada', () => {
    const { rm, code } = create();
    expect(applyMessage(rm, null, { t: 'leave' })).toEqual({ leave: true });
    expect(rm.rooms.has(code)).toBe(true);
  });
});
