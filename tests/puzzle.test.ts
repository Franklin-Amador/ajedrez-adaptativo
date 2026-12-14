import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { evaluate } from '../src/achievements';
import {
  addDays, bestStreak, currentStreak, dayKey, EPOCH, liveStreak, loadDaily, mergeRemote, puzzleIndex, saveEntry, week,
  type DailyEntry,
} from '../src/daily';
import { fromRow, missedMates, PuzzleRun, type Puzzle, type PuzzleRow } from '../src/puzzle';
import { loadPractice, nextRow, recordPractice, rowMate, savePractice } from '../src/practice';
import type { GameRecord, MoveRecord } from '../src/types';

beforeEach(() => {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage;
});

// Mate en 2 de la colección: tras ...Rd7, Ae6+ Rd8 Df8#.
const START = new Chess('q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17');
START.move('Kd7');
const MATE2: Puzzle = { id: 'x', fen: START.fen(), last: 'e8d7', mate: 2, solution: ['a2e6', 'd7d8', 'f7f8'], check: 'line' };

describe('problema con solución', () => {
  it('la solución resuelve; la respuesta del rival la pone el problema', async () => {
    const run = new PuzzleRun(MATE2);
    expect(run.solver).toBe('w');
    expect(run.movesLeft).toBe(2);
    expect(await run.tryMove('a2e6')).toEqual({ ok: true, solved: false, reply: 'd7d8' });
    run.applyReply('d7d8');
    expect(run.movesLeft).toBe(1);
    expect(await run.tryMove('f7f8')).toEqual({ ok: true, solved: true });
    expect(run.solved && run.over).toBe(true);
    expect(run.attempts).toBe(1);
  });

  it('una jugada mala cuenta un intento y no cambia el tablero; una ilegal, no', async () => {
    const run = new PuzzleRun(MATE2);
    const fen = run.chess.fen();
    expect(await run.tryMove('f7g7')).toEqual({ ok: false });
    expect(run.attempts).toBe(2);
    expect(run.chess.fen()).toBe(fen);
    expect(await run.tryMove('a2a5')).toEqual({ ok: false });
    expect(run.attempts).toBe(2);
  });

  it('vale cualquier mate en la última jugada', async () => {
    const run = new PuzzleRun({ id: 'y', fen: '6k1/5ppp/8/8/8/8/5PPP/R2R2K1 w - - 0 1', mate: 1, solution: ['a1a8'], check: 'line' });
    expect(await run.tryMove('d1d8')).toEqual({ ok: true, solved: true });
  });

  it('la pista marca la pieza y cuenta una vez por jugada', () => {
    const run = new PuzzleRun(MATE2);
    expect(run.hint()).toBe('a2');
    expect(run.hint()).toBe('a2');
    expect(run.attempts).toBe(2);
  });

  it('rendirse termina el problema sin resolverlo', () => {
    const run = new PuzzleRun(MATE2);
    run.giveUp();
    expect(run.over && !run.solved).toBe(true);
  });

  it('una promoción se completa con la pieza de la solución', () => {
    const run = new PuzzleRun({ id: 'p', fen: '7k/1P6/7K/8/8/8/8/8 w - - 0 1', mate: 1, solution: ['b7b8r'], check: 'line' });
    expect(run.normalize('b7', 'b8')).toBe('b7b8r');
    expect(run.normalize('h6', 'g6')).toBe('h6g6');
  });

  it('lee una fila del archivo', () => {
    const p = fromRow(['id1', MATE2.fen, 'e8d7', 'a2e6 d7d8 f7f8', 1500]);
    expect(p).toMatchObject({ mate: 2, solution: ['a2e6', 'd7d8', 'f7f8'], check: 'line', last: 'e8d7' });
  });
});

describe('problema comprobado con el motor (mates perdidos)', () => {
  const missed: Puzzle = { ...MATE2, solution: ['a2e6'], check: 'engine' };

  it('la jugada buena conocida vale y el motor pone la defensa', async () => {
    const run = new PuzzleRun(missed, async () => ({ bestUci: 'd7d8' }));
    expect(await run.tryMove('a2e6')).toEqual({ ok: true, solved: false, reply: 'd7d8' });
    run.applyReply('d7d8');
    expect(await run.tryMove('f7f8')).toEqual({ ok: true, solved: true });
  });

  it('otra jugada vale si el motor ve mate en lo que queda', async () => {
    const good = new PuzzleRun(missed, async () => ({ bestUci: 'd7c8', score: { mate: 1 } }));
    expect(await good.tryMove('f7e7')).toEqual({ ok: true, solved: false, reply: 'd7c8' });
    const slow = new PuzzleRun(missed, async () => ({ bestUci: 'd7c8', score: { mate: 2 } }));
    expect(await slow.tryMove('f7e7')).toEqual({ ok: false });
    const none = new PuzzleRun(missed, async () => ({ bestUci: 'd7c8', score: { cp: 900 } }));
    expect(await none.tryMove('f7e7')).toEqual({ ok: false });
    expect(none.attempts).toBe(2);
  });
});

describe('mates perdidos', () => {
  const mv = (o: Partial<MoveRecord>): MoveRecord => ({
    ply: 1, color: 'w', by: 'player', san: 'Dxg7', uci: 'f7g7', fenBefore: MATE2.fen, timeMs: 1000, ...o,
  });
  const game = (moves: MoveRecord[], startedAt = '2026-12-10T10:00:00Z'): GameRecord => ({
    id: `g-${startedAt}`, schema: 1, startedAt, mode: 'vs-ai', playerColor: 'w', aiLevel: 4,
    result: '0-1', termination: 'resign', pgn: '', moves,
  });

  it('encuentra el mate que se escapó y nada más', () => {
    const found = missedMates([
      game([
        mv({ ply: 3, evalBefore: { mate: 2 }, bestUci: 'a2e6', evalAfter: { cp: 150 } }), // perdido
        mv({ ply: 5, evalBefore: { mate: 3 }, bestUci: 'a2e6', evalAfter: { mate: 3 } }), // seguía habiendo mate
        mv({ ply: 7, evalBefore: { mate: 2 }, bestUci: 'f7g7', evalAfter: { mate: 1 } }), // la jugó bien
        mv({ ply: 9, evalBefore: { mate: 9 }, bestUci: 'a2e6', evalAfter: { cp: 0 } }), // demasiado largo
        mv({ ply: 11, by: 'engine', evalBefore: { mate: 2 }, bestUci: 'a2e6', evalAfter: { cp: 0 } }), // de la IA
      ]),
      game([mv({ ply: 2, color: 'b', evalBefore: { mate: -1 }, bestUci: 'a8a1', evalAfter: { cp: 0 } })], '2026-12-12T10:00:00Z'),
    ]);
    expect(found.map((m) => [m.id, m.mate])).toEqual([
      ['g-2026-12-12T10:00:00Z:2', 1],
      ['g-2026-12-10T10:00:00Z:3', 2],
    ]);
    expect(found[1]).toMatchObject({ check: 'engine', solution: ['a2e6'], playedSan: 'Dxg7', rival: 'IA nivel 4' });
  });
});

describe('calendario del reto', () => {
  const ok = (attempts = 1): DailyEntry => ({ id: 'p', attempts, status: 'ok' });

  it('el problema del día sale de la fecha y da la vuelta', () => {
    expect(puzzleIndex(EPOCH, 10)).toBe(0);
    expect(puzzleIndex(addDays(EPOCH, 1), 10)).toBe(1);
    expect(puzzleIndex(addDays(EPOCH, 12), 10)).toBe(2);
    expect(puzzleIndex(addDays(EPOCH, -1), 10)).toBe(9);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('racha actual y la mejor', () => {
    const t = '2026-12-20';
    const all = { [addDays(t, -1)]: ok(), [addDays(t, -2)]: ok(), [addDays(t, -4)]: ok() };
    expect(currentStreak(all, t)).toBe(2); // hoy aún no: cuenta hasta ayer
    expect(currentStreak({ ...all, [t]: ok() }, t)).toBe(3);
    expect(currentStreak({ ...all, [addDays(t, -1)]: { ...ok(), status: 'fail' } }, t)).toBe(0);
    expect(bestStreak({ ...all, [t]: ok() })).toBe(3);
  });

  it('la semana va de lunes a domingo', () => {
    const t = '2026-12-16'; // miércoles
    const w = week({ '2026-12-14': ok() }, t);
    expect(w.map((d) => d.label).join('')).toBe('LMXJVSD');
    expect(w.map((d) => d.state)).toEqual(['ok', 'miss', 'today', 'future', 'future', 'future', 'future']);
    expect(week({ [t]: { ...ok(), status: 'fail' } }, t)[2].state).toBe('miss');
  });

  it('un día terminado no se reescribe; lo del servidor completa lo de aquí', () => {
    const t = dayKey();
    saveEntry(t, { id: 'p', attempts: 2, status: 'run' });
    saveEntry(t, { id: 'p', attempts: 3, status: 'fail' });
    saveEntry(t, { id: 'p', attempts: 1, status: 'ok' });
    expect(loadDaily()[t]).toEqual({ id: 'p', attempts: 3, status: 'fail' });
    // Resuelto en otro teléfono: cuenta como resuelto.
    expect(mergeRemote([{ day: t, attempts: 2, solved: true }, { day: addDays(t, -1), attempts: 1, solved: true }])).toBe(true);
    expect(loadDaily()[t].status).toBe('ok');
    expect(currentStreak(loadDaily(), t)).toBe(2);
    expect(mergeRemote([{ day: t, attempts: 5, solved: false }])).toBe(false);
  });

  it('logros de racha', () => {
    const days: Record<string, DailyEntry> = {};
    for (let i = 0; i < 7; i++) days[addDays('2026-12-01', i)] = ok();
    const s = Object.fromEntries(evaluate([], days).map((a) => [a.id, a]));
    expect(s.reto.done && s.reto7.done).toBe(true);
    expect(s.reto30).toMatchObject({ done: false, progress: { current: 7, target: 30 } });
  });
});

describe('racha de un amigo', () => {
  const today = '2026-12-14';
  it('sigue viva hoy y si resolvió ayer; si no, se apagó', () => {
    expect(liveStreak({ day: today, attempts: 1, solved: true, streak: 5 }, today)).toBe(5);
    // Hoy se rindió: la de ayer sigue viva hasta que acabe el día.
    expect(liveStreak({ day: today, attempts: 3, solved: false, streak: 4 }, today)).toBe(4);
    expect(liveStreak({ day: '2026-12-13', attempts: 1, solved: true, streak: 9 }, today)).toBe(9);
    expect(liveStreak({ day: '2026-12-13', attempts: 2, solved: false, streak: 9 }, today)).toBe(0);
    expect(liveStreak({ day: '2026-12-12', attempts: 1, solved: true, streak: 9 }, today)).toBe(0);
    // En otro huso ya es mañana.
    expect(liveStreak({ day: '2026-12-15', attempts: 1, solved: true, streak: 2 }, today)).toBe(2);
    // Una versión vieja del servidor no manda racha.
    expect(liveStreak({ day: today, attempts: 1, solved: true }, today)).toBe(0);
    expect(liveStreak(null, today)).toBe(0);
  });
});

describe('práctica libre', () => {
  const row = (id: string, mate: number, rating: number): PuzzleRow => [
    id, '8/8/8/8/8/8/8/8 w - - 0 1', 'a1a2', Array.from({ length: mate * 2 - 1 }, () => 'a2a3').join(' '), rating,
  ];
  const rows = [row('a', 1, 700), row('b', 2, 800), row('c', 1, 900), row('d', 2, 1000)];

  it('avanza en orden dentro de cada longitud y vuelve a empezar', () => {
    let st = loadPractice();
    expect(st.mate).toBe(2);
    expect(nextRow(rows, st, 1)?.[0]).toBe('a');
    st = recordPractice(st, 1, 'clean');
    expect(nextRow(rows, st, 1)?.[0]).toBe('c');
    expect(nextRow(rows, st, 2)?.[0]).toBe('b'); // las otras longitudes no se mueven
    st = recordPractice(st, 1, 'skip');
    expect(nextRow(rows, st, 1)?.[0]).toBe('a');
    expect(rowMate(rows[1])).toBe(2);
  });

  it('cuenta resueltos y aciertos seguidos a la primera', () => {
    let st = loadPractice();
    st = recordPractice(st, 2, 'clean');
    st = recordPractice(st, 2, 'clean');
    expect([st.run, st.best, st.solved[2]]).toEqual([2, 2, 2]);
    st = recordPractice(st, 3, 'solved'); // con fallo o pista: cuenta, pero corta la racha
    expect([st.run, st.best, st.solved[3]]).toEqual([0, 2, 1]);
    st = recordPractice(st, 3, 'fail');
    expect([st.solved[3], st.pos[3]]).toEqual([1, 2]);
    savePractice(st);
    expect(loadPractice()).toEqual(st);
  });

  it('un guardado roto empieza de cero', () => {
    localStorage.setItem('ajedrez.practice', '{"mate":7,"pos":{"1":-3},"run":"x"');
    expect(loadPractice()).toMatchObject({ mate: 2, run: 0, pos: { 1: 0 } });
  });
});

describe('archivo de problemas', () => {
  const rows = JSON.parse(readFileSync(new URL('../public/puzzles.json', import.meta.url), 'utf8')) as PuzzleRow[];
  const practice = JSON.parse(readFileSync(new URL('../public/practice.json', import.meta.url), 'utf8')) as PuzzleRow[];

  it('la práctica no adelanta ningún reto y va de más fácil a más difícil', () => {
    const daily = new Set(rows.map((r) => r[0]));
    expect(practice.length).toBeGreaterThanOrEqual(1000);
    expect(practice.filter((r) => daily.has(r[0]))).toEqual([]);
    expect(new Set(practice.map((r) => r[0])).size).toBe(practice.length);
    for (let i = 1; i < practice.length; i++) {
      const [a, b] = [practice[i - 1], practice[i]];
      expect(rowMate(a) < rowMate(b) || (rowMate(a) === rowMate(b) && a[4] <= b[4]), b[0]).toBe(true);
    }
  });

  it('todos son mates correctos de 1 a 4 jugadas, sin repetir', () => {
    expect(rows.length).toBeGreaterThanOrEqual(1000);
    expect(new Set(rows.map((r) => r[0])).size).toBe(rows.length);
    for (const row of [...rows, ...practice]) {
      const p = fromRow(row);
      expect(p.mate).toBeGreaterThanOrEqual(1);
      expect(p.mate).toBeLessThanOrEqual(4);
      expect(p.solution.length).toBe(p.mate * 2 - 1);
      const c = new Chess(p.fen);
      for (const u of p.solution) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      expect(c.isCheckmate(), row[0]).toBe(true);
    }
  }, 30_000); // unos 3500 problemas con chess.js
});
