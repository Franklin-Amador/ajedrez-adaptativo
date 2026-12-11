import { describe, expect, it } from 'vitest';
import { RoomManager } from '../server/rooms.js';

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
    expect(room.code).toMatch(/^[A-Z2-9]{4}$/);
    expect([a.color, b.color]).toEqual(['w', 'b']);
    expect(a.token).not.toBe(b.token);
    expect(rm.publicState(room).players).toEqual({ w: { name: 'Ana', connected: true }, b: { name: 'Beto', connected: true } });
    expect(JSON.stringify(rm.publicState(room))).not.toContain(a.token);
  });

  it('rechaza un tercer jugador y códigos inexistentes', () => {
    const { rm, room } = setup();
    expect(rm.join(room.code, 'Caro').error).toMatch(/llena/);
    expect(rm.join('ZZZZ', 'Caro').error).toMatch(/No existe/);
  });

  it('valida turno y legalidad en el servidor', () => {
    const { rm, room } = setup();
    expect(rm.move(room, 'b', 'e7e5', 0).error).toMatch(/turno/);
    expect(rm.move(room, 'w', 'e2e5', 0).error).toMatch(/ilegal/);
    expect(rm.move(room, 'w', 'e2e4', 1500)).toEqual({});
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
      expect(rm.move(room, c, u, 0)).toEqual({});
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
    advance(3 * 60 * 60 * 1000);
    expect(rm.sweep()).toBe(1);
    expect(rm.rooms.size).toBe(0);
  });

  it('limpia nombres', () => {
    const rm = new RoomManager();
    expect(rm.create('  <b>x</b>  ', 'w').room.players.w.name).toBe('bx/b');
    expect(rm.create('', 'w').room.players.w.name).toBe('Jugador');
  });
});
