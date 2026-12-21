import { describe, expect, it } from 'vitest';
import { classify, isSacrifice } from '../src/score';
import { reviewGame, uciToSan } from '../src/review';
import { missedMates } from '../src/puzzle';
import type { GameRecord, MoveRecord } from '../src/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6, blancas mueven.
const ITALIAN = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

const mv = (o: Partial<MoveRecord>): MoveRecord => ({
  ply: 1, color: 'w', by: 'player', san: 'e4', uci: 'e2e4', fenBefore: START, timeMs: 8000, ...o,
});

describe('sacrificios y brillantes', () => {
  it('detecta una pieza entregada', () => {
    expect(isSacrifice(ITALIAN, 'c4f7')).toBe(true); // Bxf7+, el rey la captura
  });

  it('no confunde jugadas normales con sacrificios', () => {
    expect(isSacrifice(START, 'e2e4')).toBe(false); // peón
    expect(isSacrifice(START, 'g1f3')).toBe(false); // nadie la ataca
    expect(isSacrifice(ITALIAN, 'e1g1')).toBe(false); // enroque
    expect(isSacrifice('', 'e2e4')).toBe(false);
  });

  it('marca como brillante el sacrificio que mantiene la evaluación', () => {
    const base = { fenBefore: ITALIAN, uci: 'c4f7', san: 'Bxf7+', ply: 7, bestUci: 'c4f7' };
    expect(classify(mv({ ...base, evalBefore: { cp: 30 }, evalAfter: { cp: 25 } }))).toBe('brilliant');
    // Si ya ganabas de sobra no cuenta como brillante.
    expect(classify(mv({ ...base, evalBefore: { cp: 900 }, evalAfter: { cp: 900 } }))).toBe('best');
    // Si el sacrificio pierde, es un error grave.
    expect(classify(mv({ ...base, bestUci: 'e1g1', evalBefore: { cp: 30 }, evalAfter: { cp: -350 } }))).toBe('blunder');
  });
});

describe('resumen de la partida', () => {
  const rec = (moves: MoveRecord[]): GameRecord => ({
    id: 'r', schema: 1, startedAt: '', mode: 'vs-ai', playerColor: 'w', aiLevel: 3,
    result: '0-1', termination: 'checkmate', pgn: '', moves,
  });

  it('convierte la mejor jugada a SAN', () => {
    expect(uciToSan(START, 'g1f3')).toBe('Nf3');
    expect(uciToSan(START, 'zz')).toBeUndefined();
  });

  it('encuentra los peores momentos y da consejos según los datos', () => {
    const r = rec([
      mv({ ply: 1, timeMs: 2000, evalBefore: { cp: 20 }, evalAfter: { cp: -300 }, bestUci: 'd2d4' }),
      mv({ ply: 2, color: 'b', by: 'engine', san: 'Nxe4', evalAfter: { cp: -300 } }),
      mv({ ply: 3, timeMs: 1500, evalBefore: { cp: -300 }, evalAfter: { cp: -800 }, bestUci: 'd2d4' }),
      mv({ ply: 4, color: 'b', by: 'engine', san: 'Qxd1', evalAfter: { cp: -800 } }),
      mv({ ply: 5, timeMs: 9000, evalBefore: { cp: -800 }, evalAfter: { cp: -810 }, bestUci: 'd2d4' }),
    ]);
    const rv = reviewGame(r);
    // Perder una pieza igualado y luego 5 peones más con −3: los dos son graves
    // para un aficionado; seguir con −8 sin empeorar es una jugada buena.
    expect(rv.counts.blunder).toBe(2);
    expect(rv.counts.good).toBe(1);
    expect(rv.worst.map((m) => m.index)).toEqual([2, 0]);
    expect(rv.worst[1]).toMatchObject({ bestSan: 'd4', replySan: 'Nxe4', quality: 'blunder' });
    expect(Math.round(rv.worst[1].winBefore)).toBe(51);
    expect(Math.round(rv.worst[1].winAfter)).toBe(35);
    expect(rv.accuracy).toBeGreaterThan(30);
    expect(rv.accuracy).toBeLessThan(70);
    expect(rv.tips.some((t) => t.includes('menos de 5 s'))).toBe(true);
    expect(rv.tips.some((t) => t.includes('capturó'))).toBe(true);
    expect(rv.curve).toEqual([-300, -300, -800, -800, -810]);
  });

  it('avisa de un mate que se escapó', () => {
    const r = rec([
      mv({ ply: 1, evalBefore: { cp: 0 }, evalAfter: { cp: 0 }, bestUci: 'e2e4' }),
      mv({ ply: 3, evalBefore: { mate: 2 }, evalAfter: { cp: 400 }, bestUci: 'g1f3' }),
      mv({ ply: 5, evalBefore: { cp: 400 }, evalAfter: { cp: 400 }, bestUci: 'e2e4' }),
    ]);
    expect(reviewGame(r).tips[0]).toMatch(/mate forzado empezando por Nf3/);
  });

  it('no inventa conclusiones con pocas jugadas', () => {
    expect(reviewGame(rec([mv({ evalBefore: { cp: 0 }, evalAfter: { cp: 0 } })])).tips).toEqual([
      'Partida demasiado corta para sacar conclusiones.',
    ]);
  });
});

describe('dar mate no es dejarlo escapar', () => {
  // La partida acabada se guarda como cp ±10000, sin "mate en N".
  const FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const mate = mv({ ply: 7, san: 'Qxf7#', uci: 'h5f7', fenBefore: FEN, bestUci: 'h5f7', evalBefore: { mate: 1 }, evalAfter: { cp: 10000 } });
  const quiet = (ply: number) => mv({ ply, evalBefore: { cp: 20 }, evalAfter: { cp: 20 }, bestUci: 'e2e4' });
  const game = (last: MoveRecord): GameRecord => ({
    id: 'm', schema: 1, startedAt: '', mode: 'vs-ai', playerColor: 'w', aiLevel: 3,
    result: '1-0', termination: 'checkmate', pgn: '', moves: [quiet(1), quiet(3), quiet(5), last],
  });

  it('ni en los consejos ni en los mates perdidos', () => {
    expect(reviewGame(game(mate)).tips.join(' ')).not.toContain('se escapó');
    // Otro mate distinto del que proponía el motor también vale.
    expect(missedMates([game({ ...mate, bestUci: 'c4f7' })])).toEqual([]);
  });

  it('y si de verdad se escapó, se dice', () => {
    const missed = { ...mate, san: 'Qf3', uci: 'h5f3', evalAfter: { cp: 30 } };
    expect(reviewGame(game(missed)).tips.join(' ')).toContain('se escapó');
    expect(missedMates([game(missed)])).toHaveLength(1);
  });
});
