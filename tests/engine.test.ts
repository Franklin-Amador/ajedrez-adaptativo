import { describe, expect, it } from 'vitest';
import { LEVELS, pickLoose } from '../src/engine';

describe('niveles fáciles', () => {
  // Vista de las blancas: buena, un peón peor y dama colgada.
  const lines = [
    { uci: 'e2e4', score: { cp: 30 } },
    { uci: 'a2a3', score: { cp: -70 } },
    { uci: 'd1h5', score: { cp: -900 } },
  ];
  const share = (spread: number, side: 'w' | 'b' = 'w') => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const u = pickLoose(lines, side, spread, () => i / 1000)!;
      n[u] = (n[u] ?? 0) + 1;
    }
    return n;
  };

  it('casi siempre la mejor, y cuanto más `spread`, más errores', () => {
    const strict = share(60);
    const loose = share(300);
    expect(strict.e2e4).toBeGreaterThan(800);
    expect(strict.d1h5 ?? 0).toBe(0);
    expect(loose.e2e4).toBeLessThan(strict.e2e4);
    expect(loose.d1h5).toBeGreaterThan(0);
  });

  it('las evaluaciones se miran desde quien mueve', () => {
    expect(share(60, 'b').d1h5).toBeGreaterThan(990);
  });

  it('no falla sin líneas ni en el extremo del azar', () => {
    expect(pickLoose([], 'w', 100)).toBeUndefined();
    expect(pickLoose(lines, 'w', 100, () => 1)).toBe('d1h5');
  });

  it('hay ocho niveles', () => expect(LEVELS).toHaveLength(8));
});
