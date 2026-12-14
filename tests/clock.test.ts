import { describe, expect, it } from 'vitest';
import { aiThinkMs, parseTimeControl, remainingMs, timeCategory, TIME_GROUPS, type ThinkInput } from '../src/clock';

describe('ritmos', () => {
  it('lee "minutos+segundos"', () => {
    expect(parseTimeControl('5+3')).toEqual({ initialMs: 300_000, incMs: 3000 });
    expect(parseTimeControl('1+0')).toEqual({ initialMs: 60_000, incMs: 0 });
    expect(parseTimeControl('')).toBeNull();
    expect(parseTimeControl('0+5')).toBeNull();
    expect(parseTimeControl('5')).toBeNull();
  });

  it('contra la IA: bullet, blitz y rápida, dos de cada', () => {
    const ai = TIME_GROUPS.map((g) => [g.name, g.options.filter((o) => !o.online).map((o) => o.value)]);
    expect(ai).toEqual([['Bullet', ['1+0', '2+1']], ['Blitz', ['3+2', '5+3']], ['Rápida', ['10+5', '15+10']]]);
    expect(timeCategory('2+1')).toBe('Bullet');
    expect(timeCategory('30+0')).toBe('Rápida');
    expect(timeCategory(undefined)).toBeNull();
  });

  it('lo que queda: la primera jugada de las blancas no cuenta', () => {
    const tc = parseTimeControl('3+2')!;
    const moves = [
      { ply: 1, color: 'w' as const, timeMs: 9000 },
      { ply: 2, color: 'b' as const, timeMs: 4000 },
      { ply: 3, color: 'w' as const, timeMs: 10_000 },
    ];
    expect(remainingMs(moves, tc)).toEqual({ w: 180_000 - 10_000 + 2000, b: 180_000 - 4000 + 2000 });
  });
});

describe('la IA reparte su tiempo como una persona', () => {
  const base: ThinkInput = { leftMs: 300_000, incMs: 3000, moveNumber: 20, legalMoves: 30, inCheck: false, random: 0.5 };

  it('en el medio juego, unos segundos (5+3)', () => {
    const ms = aiThinkMs(base);
    expect(ms).toBeGreaterThan(5000);
    expect(ms).toBeLessThan(15_000);
  });

  it('más rápido en la apertura, en jugadas forzadas y con la partida decidida', () => {
    const normal = aiThinkMs(base);
    expect(aiThinkMs({ ...base, moveNumber: 3 })).toBeLessThan(normal / 2);
    expect(aiThinkMs({ ...base, legalMoves: 1 })).toBeLessThan(normal / 4);
    expect(aiThinkMs({ ...base, score: { cp: 900 } })).toBeLessThan(normal);
    expect(aiThinkMs({ ...base, score: { mate: 3 } })).toBeLessThan(normal);
  });

  it('varía de una jugada a otra', () => {
    expect(aiThinkMs({ ...base, random: 0.95 })).toBeGreaterThan(aiThinkMs({ ...base, random: 0.05 }) * 2);
  });

  it('se apura con poco tiempo y nunca gasta más de una parte pequeña', () => {
    for (const leftMs of [600_000, 60_000, 20_000, 8000]) {
      for (const random of [0, 0.5, 0.999]) {
        const ms = aiThinkMs({ ...base, leftMs, random });
        expect(ms).toBeLessThanOrEqual(Math.max(350, leftMs * 0.12));
      }
    }
    expect(aiThinkMs({ ...base, leftMs: 8000 })).toBeLessThanOrEqual(400);
  });

  it('a 15+10 puede pensarse alguna jugada medio minuto', () => {
    expect(aiThinkMs({ ...base, leftMs: 900_000, incMs: 10_000, random: 0.9 })).toBeGreaterThan(25_000);
  });
});
