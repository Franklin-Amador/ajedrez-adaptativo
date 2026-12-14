import { beforeEach, describe, expect, it } from 'vitest';
import { evaluate, takeNew } from '../src/achievements';
import type { GameRecord } from '../src/types';

let n = 0;
function g(over: Partial<GameRecord>): GameRecord {
  n++;
  return {
    id: `g${n}`, schema: 1, startedAt: `2026-12-01T10:${String(n).padStart(2, '0')}:00.000Z`,
    mode: 'vs-ai', playerColor: 'w', aiLevel: 3, result: '1-0', termination: 'resign', pgn: '', moves: [],
    ...over,
  };
}
const state = (games: GameRecord[]) => Object.fromEntries(evaluate(games).map((a) => [a.id, a]));

describe('logros', () => {
  it('sin partidas no hay nada conseguido', () => {
    expect(evaluate([]).every((a) => !a.done)).toBe(true);
  });

  it('victorias por nivel, mate, colores y rivales', () => {
    const s = state([
      g({ aiLevel: 5, termination: 'checkmate' }),
      g({ playerColor: 'b', result: '0-1', aiLevel: 1 }),
      g({ mode: 'vs-human', aiLevel: 0, result: '1/2-1/2', termination: 'agreement' }),
    ]);
    expect([s.victoria.done, s.aprendiz.done, s.veterano.done, s.maestro.done]).toEqual([true, true, true, false]);
    expect([s.mate.done, s.bicolor.done, s.tablas.done, s.social.done, s.duelo.done]).toEqual([true, true, true, true, false]);
  });

  it('960, bullet y mate rápido', () => {
    const moves = (n: number) => Array.from({ length: n * 2 }, (_, i) => ({ by: i % 2 ? 'engine' : 'player' }) as GameRecord['moves'][number]);
    const none = state([
      g({ variant: '960', result: '0-1' }),
      g({ timeControl: '3+2' }),
      g({ timeControl: '1+0', result: '1/2-1/2', termination: 'agreement' }),
      g({ termination: 'checkmate', moves: moves(21) }),
      g({ termination: 'resign', moves: moves(10) }),
    ]);
    expect([none.caos.done, none.bullet.done, none.golpe.done]).toEqual([false, false, false]);
    const all = state([
      g({ variant: '960', mode: 'vs-human', aiLevel: 0 }),
      g({ timeControl: '2+1', playerColor: 'b', result: '0-1' }),
      g({ termination: 'checkmate', moves: moves(20) }),
    ]);
    expect([all.caos.done, all.bullet.done, all.golpe.done]).toEqual([true, true, true]);
  });

  it('las partidas sin terminar no cuentan', () => {
    const s = state([g({ result: '*', termination: 'abandoned' })]);
    expect(s.primera.done).toBe(false);
  });

  it('racha y constancia con progreso', () => {
    const games = [g({}), g({}), g({ result: '0-1' }), g({}), g({})];
    const s = state(games);
    expect(s.racha).toMatchObject({ done: false, progress: { current: 2, target: 3 } });
    expect(s.constancia.progress).toEqual({ current: 5, target: 10 });
    expect(state([...games, g({})]).racha.done).toBe(true);
  });
});

describe('avisos de logros nuevos', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
  });

  it('la primera vez no anuncia lo que ya tenías; luego solo lo nuevo, una vez', () => {
    expect(takeNew(evaluate([g({})]))).toEqual([]);
    const fresh = takeNew(evaluate([g({}), g({ aiLevel: 8 })]));
    expect(fresh.map((a) => a.id).sort()).toEqual(['maestro', 'veterano']);
    expect(takeNew(evaluate([g({}), g({ aiLevel: 8 })]))).toEqual([]);
  });
});
