import { describe, expect, it, vi } from 'vitest';
import { evaluate } from '../src/achievements';
import { buildProfile } from '../src/exploit';
import { parseImport } from '../src/importer';
import { LocalGame, localOutcome, rematchOptions, sideName, type LocalOptions } from '../src/local';
import { missedMates } from '../src/puzzle';
import { reviewGame, rivalName } from '../src/review';
import { computeStats } from '../src/stats';
import type { GameRecord, Score } from '../src/types';

const FOOLS = ['f2f3', 'e7e5', 'g2g4', 'd8h4']; // ganan las negras en 2

/** Partida con reloj de mentira, motor de mentira y sin IndexedDB. */
function setup(opts: LocalOptions | { resume: GameRecord } = {}, score: (fen: string) => Score = () => ({ cp: 10 })) {
  const t = { ms: 0 };
  const saved: GameRecord[] = [];
  const analyse = vi.fn(async (fen: string) => ({ bestUci: 'a2a3', score: score(fen) }));
  const errors: string[] = [];
  const removed: string[] = [];
  const g = new LocalGame(
    { ready: Promise.resolve(), analyse, newGame: async () => undefined } as never,
    { onChange: () => undefined, onError: (m) => errors.push(m) },
    opts,
    {
      timer: { reset: () => void (t.ms = 0), elapsed: () => t.ms },
      save: async (r) => saved.push(structuredClone(r)),
      remove: async (id) => removed.push(id),
    },
  );
  const play = async (...ucis: string[]) => {
    for (const u of ucis) await g.playerMove(u.slice(0, 2), u.slice(2, 4), u[4]);
  };
  return { g, t, saved, removed, analyse, errors, play };
}

describe('partida en el mismo teléfono', () => {
  it('mueven los dos bandos por turnos y el mate lo gana quien lo da', async () => {
    const { g, saved, play } = setup({ whiteName: ' Ana ', blackName: 'Bea' });
    await g.start();
    expect([...g.movable()!.keys()]).toContain('e2');
    await play('f2f3');
    expect([...g.movable()!.keys()]).toContain('e7');
    expect([...g.movable()!.keys()]).not.toContain('e2');
    await play(...FOOLS.slice(1));
    expect([g.record.result, g.record.termination]).toEqual(['0-1', 'checkmate']);
    expect(localOutcome(g.record)).toBe('Ganó Bea');
    expect(g.movable()).toBeNull();
    expect(g.record.pgn).toContain('[White "Ana"]');
    expect(g.record.pgn.endsWith('0-1')).toBe(true);
    expect(saved.at(-1)!.moves.every((m) => m.by === 'local')).toBe(true);
    g.dispose();
  });

  it('una jugada ilegal o fuera de turno no cambia nada', async () => {
    const { g, play } = setup();
    await play('e2e5', 'e7e5');
    expect(g.record.moves).toHaveLength(0);
  });

  it('sin nombres, los bandos se llaman por su color', () => {
    const { g } = setup({ whiteName: '   ' });
    expect([sideName(g.record, 'w'), sideName(g.record, 'b')]).toEqual(['Blancas', 'Negras']);
    g.resign();
    expect(localOutcome(g.record)).toBe('Ganaron las negras');
  });

  it('se rinde quien tiene el turno, o el bando que se diga; y tablas de acuerdo', async () => {
    const a = setup();
    await a.play('e2e4');
    a.g.resign();
    expect([a.g.record.result, a.g.record.termination]).toEqual(['1-0', 'resign']);
    const b = setup();
    await b.play('e2e4');
    b.g.resign('w');
    expect(b.g.record.result).toBe('0-1');
    const c = setup();
    await c.play('e2e4');
    c.g.agreeDraw();
    expect([c.g.record.result, c.g.record.termination]).toEqual(['1/2-1/2', 'agreement']);
    c.g.resign(); // ya terminó: no cambia
    expect(c.g.record.result).toBe('1/2-1/2');
  });

  it('el reloj corre para quien tiene el turno y arranca tras la primera jugada', async () => {
    const { g, t, play } = setup({ timeControl: '1+0' });
    t.ms = 30_000;
    expect(g.clock()).toEqual({ w: 60_000, b: 60_000, running: null });
    await play('e2e4');
    t.ms = 10_000;
    expect(g.clock()).toEqual({ w: 60_000, b: 50_000, running: 'b' });
    await play('e7e5');
    t.ms = 61_000;
    expect(g.checkTime()).toBe(true);
    expect([g.record.result, g.record.termination]).toEqual(['0-1', 'timeout']);
    expect(g.clock()).toEqual({ w: 0, b: 50_000, running: null });
  });

  it('una jugada hecha con el tiempo agotado no vale', async () => {
    const { g, t, play } = setup({ timeControl: '1+0' });
    await play('e2e4');
    t.ms = 60_001;
    await play('e7e5');
    expect(g.record.moves).toHaveLength(1);
    expect(g.record.termination).toBe('timeout');
  });

  it('deshacer devuelve la jugada, el turno y el tiempo', async () => {
    const { g, t, play } = setup({ timeControl: '5+0' });
    expect(g.canUndo('w')).toBe(false);
    g.undo('w');
    await play('e2e4');
    t.ms = 20_000;
    await play('e7e5');
    t.ms = 7_000;
    g.undo('b');
    expect(g.record.moves.map((m) => m.san)).toEqual(['e4']);
    expect(g.chess.turn()).toBe('b');
    expect(g.clock()).toEqual({ w: 300_000, b: 300_000, running: 'b' });
    expect(g.record.pgn).not.toContain('e5');
    await play('c7c5');
    expect(g.record.moves.map((m) => m.ply)).toEqual([1, 2]);
    // Las blancas piden deshacer cuando ya respondieron: se deshacen las dos.
    g.undo('w');
    expect(g.record.moves).toHaveLength(0);
    expect(g.chess.turn()).toBe('w');
    await play('e2e4');
    expect([g.canUndo('w'), g.canUndo('b')]).toEqual([true, false]);
    g.undo('b'); // no ha movido: no hay nada suyo que deshacer
    expect(g.record.moves).toHaveLength(1);
    g.resign();
    expect(g.canUndo('w')).toBe(false);
  });

  it('analiza las jugadas de los dos, también si se deshizo alguna', async () => {
    // La evaluación depende de la posición: así se ve si alguna quedó cruzada.
    const score = (fen: string): Score => ({ cp: [...fen.split(' ')[0]].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7) });
    const { g, play } = setup({}, score);
    await g.start();
    await play('e2e4', 'e7e5', 'g1f3');
    g.undo('w');
    g.undo('b');
    await play('c7c5', 'b1c3');
    await g.whenAnalysed();
    const { moves } = g.record;
    moves.forEach((m, i) => {
      expect(m.evalBefore).toEqual(score(m.fenBefore));
      expect(m.evalAfter).toEqual(score(moves[i + 1]?.fenBefore ?? g.chess.fen()));
    });
    g.dispose();
  });

  it('al dejarla sin jugadas se borra y no se vuelve a guardar; con jugadas, no', async () => {
    const empty = setup();
    await empty.g.start();
    empty.g.dispose();
    const saves = empty.saved.length;
    await empty.g.whenAnalysed();
    expect(empty.removed).toEqual([empty.g.record.id]);
    expect(empty.saved.length).toBe(saves);
    const played = setup();
    await played.g.start();
    await played.play('e2e4');
    played.g.dispose();
    expect(played.removed).toEqual([]);
    expect(played.saved.at(-1)!.termination).toBe('abandoned');
  });

  it('se reanuda donde estaba, sin repetir lo ya analizado', async () => {
    const first = setup({ blackName: 'Bea', timeControl: '5+3' });
    await first.g.start();
    await first.play('e2e4', 'e7e5');
    await first.g.whenAnalysed();
    const again = setup({ resume: structuredClone(first.g.record) });
    await again.g.start();
    await again.g.whenAnalysed();
    expect(again.analyse).toHaveBeenCalledTimes(1); // solo la posición actual
    await again.play('g1f3');
    expect(again.g.record.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    first.g.dispose();
    again.g.dispose();
    expect(again.g.record.termination).toBe('abandoned');
  });

  it('960 con su enroque, y la revancha cambia los colores', async () => {
    const startFen960 = 'rk5r/pppppppp/8/8/8/8/PPPPPPPP/RK5R w HAha - 0 1';
    const { g, play } = setup({ whiteName: 'Ana', timeControl: '3+2', startFen960 });
    await play('b1a1', 'b8h8');
    expect(g.record.moves.map((m) => m.san)).toEqual(['O-O-O', 'O-O']);
    g.undo('b');
    expect(g.record.moves).toHaveLength(1);
    expect(rematchOptions(g.record, 'otra')).toEqual({ whiteName: undefined, blackName: 'Ana', timeControl: '3+2', startFen960: 'otra' });
  });
});

describe('las partidas locales no cuentan como tuyas', () => {
  const finished = async () => {
    // Mate pastor: ganan las blancas (que sería "tu" color por defecto).
    const { g, play } = setup({ whiteName: 'Ana', timeControl: '1+0' }, () => ({ mate: 1 }));
    await play('e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7');
    await g.whenAnalysed();
    expect(g.record.result).toBe('1-0');
    return g.record;
  };

  it('ni en estadísticas, ni en logros, ni en la IA que te conoce, ni en los mates perdidos', async () => {
    const rec = await finished();
    const many = Array.from({ length: 12 }, (_, i) => ({ ...rec, id: `l${i}` }));
    const s = computeStats(many);
    expect([s.games, s.wins, s.playerMoves]).toEqual([0, 0, 0]);
    expect(evaluate(many).filter((a) => a.done)).toEqual([]);
    expect(buildProfile(many).moves).toBe(0);
    expect(missedMates(many)).toEqual([]);
    // La misma partida contra la IA sí cuenta: el filtro es por el modo.
    expect(computeStats([{ ...rec, mode: 'vs-ai', aiLevel: 3 }]).wins).toBe(1);
  });

  it('el repaso sirve para los dos bandos y llama a cada uno por su nombre', async () => {
    const rec = await finished();
    expect(reviewGame(rec, 'w').playerMoves).toBe(4);
    expect(reviewGame(rec, 'b').playerMoves).toBe(3);
    expect([rivalName(rec, 'b'), rivalName(rec, 'w')]).toEqual(['Ana', 'tu rival']);
    const tips = [...reviewGame(rec, 'w').tips, ...reviewGame(rec, 'b').tips].join(' ');
    expect(tips).not.toMatch(/la IA|nivel/);
  });

  it('se exporta y se importa con sus nombres', async () => {
    const rec = await finished();
    const { games, invalid } = parseImport(JSON.stringify({ games: [rec] }));
    expect(invalid).toBe(0);
    expect(games[0]).toMatchObject({ mode: 'local', whiteName: 'Ana', aiLevel: 0, result: '1-0' });
    expect(games[0].moves.every((m) => m.by === 'local')).toBe(true);
    expect(computeStats(games).games).toBe(0);
  });
});
