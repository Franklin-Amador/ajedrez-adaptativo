import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { between, explainMove } from '../src/tactics';
import type { Color, MoveRecord } from '../src/types';

/** Convierte una lista de jugadas SAN en registros, como los guarda el juego. */
function record(sans: string[], player: Color): MoveRecord[] {
  const c = new Chess();
  return sans.map((san, i) => {
    const fenBefore = c.fen();
    const mv = c.move(san);
    return {
      ply: i + 1, color: mv.color, by: mv.color === player ? 'player' : 'engine', san: mv.san,
      uci: mv.from + mv.to + (mv.promotion ?? ''), fenBefore, timeMs: 3000,
    };
  });
}

// Partida real del usuario (blancas, nivel 8), hasta la jugada 13.
const REAL = ('e4 e5 Bc4 Nf6 d3 c6 Nc3 d5 exd5 cxd5 Bxd5 Nxd5 Nxd5 Qxd5 Ne2 Nc6 c4 Qxg2 ' +
  'Rf1 Bg4 Be3 Bb4+ Nc3 Bxd1 Kxd1 Qxf1+').split(' ');

describe('patrones tácticos', () => {
  const moves = record(REAL, 'w');

  it('reconoce casillas entre dos piezas', () => {
    expect(between('g4', 'd1', 'e2')).toBe(true);
    expect(between('g4', 'd1', 'f2')).toBe(false);
    expect(between('a1', 'a8', 'a4')).toBe(true);
    expect(between('a1', 'b3', 'a2')).toBe(false);
  });

  it('6.Bxd5: cambio mal contado', () => {
    const t = explainMove(moves, 10);
    expect(t?.kind).toBe('bad-exchange');
    expect(t?.text).toBe('En d5 atacabas con 2 y defendían 2: tras Bxd5 Nxd5 Nxd5 Qxd5 perdiste 2 puntos de material.');
  });

  it('12.Nc3: dejó de tapar el ataque sobre la dama', () => {
    const t = explainMove(moves, 22);
    expect(t?.kind).toBe('uncovered');
    expect(t?.text).toBe('Al mover tu caballo de e2 dejaste de tapar el ataque del alfil de g4 sobre tu dama de d1 (Bxd1).');
  });

  it('13.Kxd1: la torre de f1 estaba sin defensa', () => {
    const t = explainMove(moves, 24);
    expect(t?.kind).toBe('hanging');
    expect(t?.text).toBe('Tras Kxd1, tu torre de f1 estaba sin defensa y la IA la ganó con Qxf1+.');
  });

  it('no explica jugadas normales', () => {
    expect(explainMove(moves, 0)).toBeUndefined(); // 1.e4
  });

  it('una pieza atacada por otra de menos valor', () => {
    // 1.e4 e6 2.Nc3 d6 3.Nd5?? exd5: el caballo lo defiende un peón, pero lo ataca otro.
    const m = record(['e4', 'e6', 'Nc3', 'd6', 'Nd5', 'exd5'], 'w');
    expect(explainMove(m, 4)?.text).toBe('Tras Nd5, tu caballo de d5 lo atacaba un peón, que vale menos, y la IA lo ganó con exd5.');
  });

  it('no culpa a un cambio equilibrado de lo que vino después', () => {
    expect(explainMove(moves, 8)).toBeUndefined(); // 5.exd5 cxd5 queda igual
  });
});
