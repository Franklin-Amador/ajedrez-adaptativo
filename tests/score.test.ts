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
