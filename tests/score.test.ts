import { describe, expect, it } from 'vitest';
import { classify, cpLoss, fromUci, toCp } from '../src/score';
import { computeStats } from '../src/stats';
import type { GameRecord, MoveRecord } from '../src/types';

const mv = (o: Partial<MoveRecord>): MoveRecord => ({
  ply: 1, color: 'w', by: 'player', san: 'e4', uci: 'e2e4', fenBefore: '', timeMs: 1000, ...o,
});

describe('score', () => {
  it('pasa la puntuación UCI al punto de vista de las blancas', () => {
    expect(fromUci('cp', 50, 'w')).toEqual({ cp: 50 });
    expect(fromUci('cp', 50, 'b')).toEqual({ cp: -50 });
    expect(fromUci('mate', 3, 'b')).toEqual({ mate: -3 });
  });

  it('ordena los mates por encima de cualquier ventaja material', () => {
    expect(toCp({ mate: 2 })).toBeGreaterThan(toCp({ mate: 5 }));
    expect(toCp({ mate: 5 })).toBeGreaterThan(2000);
    expect(toCp({ mate: -1 })).toBeLessThan(-9000);
  });

  it('calcula la pérdida desde el punto de vista de quien mueve', () => {
    expect(cpLoss(mv({ color: 'w', evalBefore: { cp: 30 }, evalAfter: { cp: -270 } }))).toBe(300);
    expect(cpLoss(mv({ color: 'b', evalBefore: { cp: 30 }, evalAfter: { cp: -100 } }))).toBe(0);
    expect(cpLoss(mv({ color: 'b', evalBefore: { cp: -50 }, evalAfter: { cp: 150 } }))).toBe(200);
    expect(cpLoss(mv({}))).toBeUndefined();
  });

  it('mide la pérdida en probabilidad de ganar, no en peones', async () => {
    const { winPct, winDrop } = await import('../src/score');
    expect(winPct({ cp: 0 }, 'w')).toBeCloseTo(50);
    expect(winPct({ cp: 300 }, 'b')).toBeLessThan(40);
    // El mismo peón regalado pesa mucho igualado y casi nada con la partida perdida.
    const even = winDrop(mv({ evalBefore: { cp: 0 }, evalAfter: { cp: -100 } }))!;
    const lost = winDrop(mv({ evalBefore: { cp: -1000 }, evalAfter: { cp: -1100 } }))!;
    expect(even).toBeGreaterThan(4);
    expect(lost).toBeLessThan(even / 2);
  });

  it('ajusta la gravedad a lo que queda de partida', async () => {
    const piece = (before: number) => classify(mv({ ply: 31, evalBefore: { cp: before }, evalAfter: { cp: before - 300 }, bestUci: 'd2d4' }));
    expect(piece(0)).toBe('blunder');
    expect(piece(-500)).toBe('mistake');
    expect(piece(-1000)).toBe('inaccuracy');
    expect(classify(mv({ evalBefore: { cp: 0 }, evalAfter: { cp: -100 }, bestUci: 'd2d4' }))).toBe('inaccuracy');
  });

  it('en la apertura no marca como error una oscilación del análisis', () => {
    const swing = { evalBefore: { cp: 30 }, evalAfter: { cp: -110 }, bestUci: 'd2d4' };
    expect(classify(mv({ ply: 3, ...swing }))).toBe('inaccuracy');
    expect(classify(mv({ ply: 41, ...swing }))).toBe('mistake');
    // Colgar una pieza en la apertura sigue siendo un error grave.
    expect(classify(mv({ ply: 3, evalBefore: { cp: 30 }, evalAfter: { cp: -300 }, bestUci: 'd2d4' }))).toBe('blunder');
  });

  it('clasifica las jugadas', () => {
    expect(classify(mv({ evalBefore: { cp: 0 }, evalAfter: { cp: 0 }, bestUci: 'e2e4' }))).toBe('best');
    expect(classify(mv({ evalBefore: { cp: 0 }, evalAfter: { cp: -400 }, bestUci: 'd2d4' }))).toBe('blunder');
    expect(classify(mv({ evalBefore: { mate: 2 }, evalAfter: { cp: 0 }, bestUci: 'd2d4' }))).toBe('blunder');
  });
});

describe('stats', () => {
  const game = (o: Partial<GameRecord>): GameRecord => ({
    id: Math.random().toString(), schema: 1, startedAt: '2026-12-10T00:00:00Z', mode: 'vs-ai',
    playerColor: 'w', aiLevel: 3, result: '1-0', termination: 'checkmate', pgn: '', moves: [], ...o,
  });

  it('resume resultados, tiempos y aperturas', () => {
    const s = computeStats([
      game({ moves: [mv({ timeMs: 2000 }), mv({ ply: 2, color: 'b', by: 'engine', san: 'e5', timeMs: 300 })] }),
      game({ result: '1-0', playerColor: 'b', moves: [mv({ by: 'engine', san: 'd4' }), mv({ ply: 2, color: 'b', san: 'Nf6', timeMs: 4000 })] }),
      game({ result: '*', termination: 'abandoned' }),
    ]);
    expect([s.wins, s.losses, s.draws, s.unfinished]).toEqual([1, 1, 0, 1]);
    expect(s.playerMoves).toBe(2);
    expect(s.avgTimeMs).toBe(3000);
    expect(s.firstMovesWhite).toEqual([['e4', 1]]);
    expect(s.repliesBlack).toEqual([['1.d4 Nf6', 1]]);
  });
});

describe('perfil por fase y velocidad', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const MIDDLE = 'r1bq1rk1/pp2bppp/2n2n2/3p4/3P4/2N2N2/PP2BPPP/R1BQ1RK1 w - - 0 12';
  const ENDING = '8/5pk1/6p1/3R4/8/6P1/5PK1/3r4 w - - 0 40';

  it('clasifica la fase por jugada y material', async () => {
    const { phaseOf } = await import('../src/stats');
    expect(phaseOf({ ply: 1, fenBefore: START })).toBe('apertura');
    expect(phaseOf({ ply: 23, fenBefore: MIDDLE })).toBe('medio');
    expect(phaseOf({ ply: 79, fenBefore: ENDING })).toBe('final');
  });

  it('agrupa la pérdida por fase y por tiempo', async () => {
    const { computeStats } = await import('../src/stats');
    const g: GameRecord = {
      id: 'x', schema: 1, startedAt: '', mode: 'vs-ai', playerColor: 'w', aiLevel: 3,
      result: '0-1', termination: 'checkmate', pgn: '',
      moves: [
        mv({ ply: 1, fenBefore: START, timeMs: 2000, evalBefore: { cp: 20 }, evalAfter: { cp: 0 } }),
        mv({ ply: 23, fenBefore: MIDDLE, timeMs: 3000, evalBefore: { cp: 0 }, evalAfter: { cp: -300 } }),
        mv({ ply: 79, fenBefore: ENDING, timeMs: 30000, evalBefore: { cp: 0 }, evalAfter: { cp: -40 } }),
      ],
    };
    const s = computeStats([g]);
    const { apertura, medio, final } = s.byPhase;
    expect([apertura.n, medio.n, final.n]).toEqual([1, 1, 1]);
    // Perder 3 peones con la posición igualada es mucho peor que perder 0,4.
    expect(apertura.accuracy!).toBeGreaterThan(final.accuracy!);
    expect(final.accuracy!).toBeGreaterThan(80);
    expect(medio.accuracy!).toBeLessThan(60);
    expect(final.accuracy!).toBeGreaterThan(medio.accuracy!);
    expect(s.bySpeed.rapida.n).toBe(2);
    expect(s.bySpeed.lenta.accuracy).toBe(final.accuracy);
    expect(s.bySpeed.normal.accuracy).toBeNull();
  });
});
