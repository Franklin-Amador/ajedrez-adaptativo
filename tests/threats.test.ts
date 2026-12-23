import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkMarks, dangers, judgeMove, loadThreats, nextThreat, pendingThreats, recordThreat, saveThreats, threatTasks,
  type ThreatTask,
} from '../src/threats';
import type { GameRecord, MoveRecord } from '../src/types';

beforeEach(() => {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage;
});

/** Dos alfiles atacados por peones; Bxf6 los salva a los dos (la de la propuesta). */
const TWO = 'r1bqkb1r/pp5p/3ppnp1/2p5/P2BpP2/1P3B2/2PP2PP/1NRQKN1R w Kkq - 0 16';
const squares = (fen: string, me: 'w' | 'b' = 'w') => dangers(fen, me).map((d) => d.square).sort();

describe('piezas en peligro', () => {
  it('atacadas por un peón, aunque estén defendidas', () => {
    const d = dangers(TWO, 'w');
    expect(d.map((x) => [x.square, x.from, x.reason, x.loss])).toEqual([
      ['d4', 'c5', 'undefended', 3],
      ['f3', 'e4', 'cheaper', 2],
    ]);
  });

  it('una pieza bien defendida ante otra igual no está en peligro', () => {
    expect(squares('4k3/8/2n5/8/3N4/4P3/8/4K3 w - - 0 1')).toEqual([]);
    expect(squares('4k3/8/2n5/8/3N4/8/8/4K3 w - - 0 1')).toEqual(['d4']);
  });

  it('cuenta la serie de capturas entera', () => {
    // Dos torres contra un caballo defendido una vez: cae.
    expect(dangers('3rk3/3r4/8/8/3N4/4P3/8/4K3 w - - 0 1', 'w')).toEqual([]); // torre por caballo y peón: no compensa
    expect(squares('4k3/8/2n2b2/8/3N4/4P3/8/4K3 w - - 0 1')).toEqual(['d4']); // dos menores contra una defensa
  });

  it('un atacante clavado no amenaza', () => {
    // El caballo de e5 está clavado por la torre de e1 contra el rey de e8.
    expect(squares('4k3/8/8/4n3/2B5/8/8/K3R3 w - - 0 1')).toEqual([]);
    expect(squares('4k3/8/8/4n3/2B5/8/8/K4R2 w - - 0 1')).toEqual(['c4']);
  });

  it('no cuenta peones ni rey, sirve para negras y con el turno ya del rival', () => {
    expect(squares('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')).toEqual([]);
    expect(squares('4k3/8/8/2b5/3P4/8/8/4K3 b - - 0 1', 'b')).toEqual(['c5']);
    expect(squares('4k3/8/8/2b5/3P4/8/8/4K3 w - - 0 1', 'b')).toEqual(['c5']);
  });

  it('en jaque no se pregunta', () => expect(squares('4k3/8/8/8/1b6/3n4/8/R3K3 w - - 0 1')).toEqual([]));
});

const move = (over: Partial<MoveRecord>): MoveRecord => ({
  ply: 31, color: 'w', by: 'player', san: 'Be2', uci: 'f3e2', fenBefore: TWO, timeMs: 1000,
  evalBefore: { cp: 270 }, evalAfter: { cp: -426 }, bestUci: 'd4f6', ...over,
});
const game = (moves: MoveRecord[], over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', schema: 1, startedAt: '2026-12-20T10:00:00Z', mode: 'vs-ai', playerColor: 'w', aiLevel: 2,
  result: '0-1', termination: 'checkmate', pgn: '', moves, ...over,
});
/** Caballo atacado por otro, defendido: nada en peligro. */
const CALM = '4k2r/8/2n5/8/3N4/4P3/8/R3K3 w - - 0 20';

describe('qué posiciones salen', () => {
  const n = (m: Partial<MoveRecord>, g: Partial<GameRecord> = {}) => {
    const r = threatTasks([game([move(m)], g)]);
    return [r.threats.length, r.calm.length];
  };

  it('las tuyas con piezas en peligro donde fallaste', () => {
    const { threats } = threatTasks([game([move({})])]);
    expect(threats).toHaveLength(1);
    expect(threats[0]).toMatchObject({ id: 'g1:31', rival: 'IA nivel 2', me: 'w', playedSan: 'Be2', bestUci: 'd4f6' });
  });

  it('solo cuentan las 60 partidas más recientes', () => {
    const many = Array.from({ length: 70 }, (_, i) => game([move({})], { id: `g${i}` }));
    expect(threatTasks(many).threats.map((t) => t.gameId).at(-1)).toBe('g59');
  });

  it('la misma pieza colgada en jugadas seguidas sale una vez', () => {
    const at = (ply: number) => move({ ply });
    const ids = threatTasks([game([at(31), at(33), at(35), at(41)])]).threats.map((t) => t.id);
    expect(ids).toEqual(['g1:31', 'g1:41']);
  });

  it('las tranquilas van aparte', () => expect(n({ fenBefore: CALM })).toEqual([0, 1]));

  it('fuera las buenas, las del rival, las decididas y las que no se analizaron', () => {
    expect(n({ evalAfter: { cp: 250 } })).toEqual([0, 0]);
    expect(n({ uci: 'd4f6', san: 'Bxf6' })).toEqual([0, 0]);
    expect(n({ by: 'engine' })).toEqual([0, 0]);
    expect(n({ evalBefore: { cp: -1200 }, evalAfter: { cp: -2500 } })).toEqual([0, 0]);
    expect(n({ evalAfter: undefined })).toEqual([0, 0]);
  });

  it('fuera las partidas de dos en el teléfono, el 960 y las posiciones rotas', () => {
    expect(n({}, { mode: 'local' })).toEqual([0, 0]);
    expect(n({}, { variant: '960' })).toEqual([0, 0]);
    expect(n({ fenBefore: 'no es una posición' })).toEqual([0, 0]);
  });
});

const task = (id: string, over: Partial<ThreatTask> = {}): ThreatTask => ({
  ...threatTasks([game([move({})])]).threats[0], id, ...over,
});

describe('orden y repetición', () => {
  const D = '2026-12-22';
  it('la fallada vuelve a los tres días, antes que las nuevas; la dominada, nunca', () => {
    const tasks = [task('a'), task('b'), task('c')];
    let s = recordThreat(loadThreats(), 'c', false, false, D);
    s = recordThreat(s, 'a', true, true, D);
    const ids = (day: string) => pendingThreats(tasks, s, day).map((t) => t.id);
    expect(ids(D)).toEqual(['b']);
    expect(ids('2026-12-24')).toEqual(['b']);
    expect(ids('2026-12-25')).toEqual(['c', 'b']);
    s = recordThreat(s, 'c', true, true, '2026-12-25');
    expect(ids('2027-02-01')).toEqual(['b']);
  });

  it('una de cada cuatro es tranquila, si queda alguna', () => {
    const all = { threats: [task('a')], calm: [task('t', { dangers: [] })] };
    const at = (done: number) => nextThreat(all, { due: {}, done, hits: 0, recent: [] }, D)?.id;
    expect([0, 1, 2, 3, 4].map(at)).toEqual(['a', 'a', 'a', 't', 'a']);
    expect(nextThreat({ ...all, calm: [] }, { due: {}, done: 3, hits: 0, recent: [] }, D)?.id).toBe('a');
    expect(nextThreat({ threats: [], calm: all.calm }, { due: {}, done: 3, hits: 0, recent: [] }, D)).toBeNull();
  });

  it('guarda y aguanta un guardado roto', () => {
    let s = loadThreats();
    for (let i = 0; i < 12; i++) s = recordThreat(s, `p${i}`, i % 2 === 0, false, D);
    saveThreats(s);
    expect(loadThreats()).toEqual(s);
    expect(s.recent).toHaveLength(10);
    expect(s.hits).toBe(6);
    localStorage.setItem('ajedrez.threats', '{"due":3,"done":"x","recent":7}');
    expect(loadThreats()).toEqual({ due: {}, done: 0, hits: 0, recent: [] });
    localStorage.setItem('ajedrez.threats', '{{');
    expect(loadThreats().done).toBe(0);
  });
});

describe('corrección', () => {
  const t = task('x');
  it('lo que señalas', () => {
    expect(checkMarks(t, ['d4', 'f3'])).toMatchObject({ ok: true, missed: [], wrong: [] });
    const r = checkMarks(t, ['d4', 'f1']);
    expect(r).toMatchObject({ ok: false, missed: ['f3'], wrong: ['f1'] });
    expect(r.text).toBe('Se te pasó el alfil de f3, porque lo ataca el peón de e4, que vale menos. El caballo de f1 no está atacado.');
  });

  it('señalar de más', () => {
    expect(checkMarks(t, ['d4', 'f3', 'c1']).text).toBe(
      'Bien por el alfil de d4 y el alfil de f3, pero señalaste de más. La torre de c1 no está atacada.',
    );
  });

  it('una posición tranquila', () => {
    const calm = task('c', { fen: CALM, dangers: [] });
    expect(checkMarks(calm, []).ok).toBe(true);
    expect(checkMarks(calm, ['d4']).text).toBe(
      'El caballo de d4 está atacado, pero bien defendido: el rival no gana nada con el cambio. Aquí no había nada en peligro.',
    );
  });

  it('la mejor jugada, otra buena, una regular y una mala', () => {
    const reply = (uci: string, cp: number) => ({ bestUci: uci, score: { cp } });
    const best = judgeMove(t, 'd4f6', reply('d8f6', 260));
    expect(best.kind).toBe('good');
    expect(best.text).toContain('es la mejor jugada');
    expect(judgeMove(t, 'd4b2', reply('e4f3', 230)).kind).toBe('good');
    expect(judgeMove(t, 'd4b2', reply('e4f3', 20)).kind).toBe('bad');
    const mid = judgeMove(t, 'd4b2', reply('e4f3', 140));
    expect(mid).toMatchObject({ kind: 'mid', reply: 'e4f3' });
    expect(mid.text).toBe('Bb2 no está mal, pero había una jugada más segura. El rival juega exf3 y se come tu alfil de f3.');
  });

  it('dar mate siempre vale', () => {
    const c = new Chess('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1');
    const m = task('m', { fen: c.fen(), dangers: [], bestUci: 'e1e2' });
    expect(judgeMove(m, 'a1a8', null).kind).toBe('good');
  });
});
