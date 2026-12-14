import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { backRank, createChess, engineFen, random960, startFen960, STANDARD_ID } from '../shared/chess960.js';

type Verbose = { from: string; to: string; promotion?: string };

/** Hojas a `depth` jugadas: rehace la partida desde la FEN en cada nodo. */
function perft(fen: string, depth: number): number {
  const c = createChess('960', fen);
  const moves = c.moves({ verbose: true }) as Verbose[];
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) {
    const next = createChess('960', fen);
    next.move({ from: m.from, to: m.to, promotion: m.promotion });
    n += perft(engineFen(next), depth - 1);
  }
  return n;
}

describe('posiciones de salida 960', () => {
  it('son 960 distintas y todas válidas', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 960; n++) {
      const r = backRank(n);
      seen.add(r);
      expect([...r].sort().join('')).toBe('bbknnqrr');
      const bishops = [...r].flatMap((p, i) => (p === 'b' ? [i] : []));
      expect(bishops[0] % 2).not.toBe(bishops[1] % 2); // casillas de distinto color
      const rooks = [...r].flatMap((p, i) => (p === 'r' ? [i] : []));
      const king = r.indexOf('k');
      expect(rooks[0] < king && king < rooks[1]).toBe(true);
    }
    expect(seen.size).toBe(960);
  });

  it('la 518 es la de siempre y la numeración es la habitual', () => {
    expect(backRank(STANDARD_ID)).toBe('rnbqkbnr');
    expect(backRank(0)).toBe('bbqnnrkr');
    expect(backRank(959)).toBe('rkrnnqbb');
    expect(startFen960(STANDARD_ID)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w HAha - 0 1');
    expect(() => backRank(960)).toThrow();
  });

  it('elige al azar dentro del rango', () => {
    expect(random960(() => 0)).toBe(0);
    expect(random960(() => 0.999999999)).toBe(959);
  });
});

describe('reglas 960 (perft)', () => {
  it('posición de salida normal: igual que chess.js', () => {
    expect(perft(startFen960(STANDARD_ID), 3)).toBe(8902);
  });

  it('"kiwipete", la posición de prueba de enroques', () => {
    expect(perft('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w HAha - 0 1', 3)).toBe(97862);
  }, 60_000);

  it('posiciones 960 publicadas con sus perft', () => {
    expect(perft('bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9', 3)).toBe(12189);
    expect(perft('2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w HEhe - 1 9', 3)).toBe(18002);
    expect(perft('b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w GE - 1 9', 3)).toBe(10471);
  }, 60_000);
});

describe('enroque 960', () => {
  // Rey en b1, torres en a1 y h1: el enroque largo deja el rey en c1 y la torre en d1.
  const fen = 'rk5r/pppppppp/8/8/8/8/PPPPPPPP/RK5R w HAha - 0 1';

  it('rey sobre su torre o rey a g/c: las dos formas valen', () => {
    for (const to of ['h1', 'g1']) {
      const c = createChess('960', fen);
      const mv = c.move({ from: 'b1', to });
      expect(mv.san).toBe('O-O');
      expect(c.get('g1')).toEqual({ type: 'k', color: 'w' });
      expect(c.get('f1')).toEqual({ type: 'r', color: 'w' });
      expect(c.get('b1')).toBeUndefined();
      expect(engineFen(c).split(' ')[2]).toBe('ha');
    }
    const c = createChess('960', fen);
    expect(c.move({ from: 'b1', to: 'a1' }).san).toBe('O-O-O');
    expect(c.get('c1')).toEqual({ type: 'k', color: 'w' });
    expect(c.get('d1')).toEqual({ type: 'r', color: 'w' });
  });

  it('con SAN y la jugada en UCI de Stockfish', () => {
    const c = createChess('960', fen);
    c.move('O-O-O');
    const mv = c.move('O-O');
    expect(mv.from + mv.to).toBe('b8h8');
    expect(c.fen().split(' ')[2]).toBe('-'); // la FEN para chess.js no lleva enroques
  });

  it('el rey junto a su torre enroca sin moverse de casilla (rey g1, torre h1)', () => {
    const c = createChess('960', 'r5kr/pppppppp/8/8/8/8/PPPPPPPP/R5KR w HAha - 0 1');
    expect(c.moves()).toContain('O-O');
    c.move({ from: 'g1', to: 'h1' });
    expect(c.get('g1')?.type).toBe('k');
    expect(c.get('f1')?.type).toBe('r');
  });

  it('no se enroca pasando por casillas atacadas ni con piezas en medio', () => {
    // Torre negra en d8 ataca d1: el largo (rey b1 → c1, torre a1 → d1) sigue valiendo,
    // pero el corto pasa por d1 y no.
    const c = createChess('960', 'k2r4/8/8/8/8/8/8/RK5R w HA - 0 1');
    expect(c.moves()).toContain('O-O-O');
    expect(c.moves()).not.toContain('O-O');
    expect(() => c.move('O-O')).toThrow();
    // Un caballo en f1 bloquea el corto.
    const d = createChess('960', 'k7/8/8/8/8/8/8/RK3N1R w HA - 0 1');
    expect(d.moves()).not.toContain('O-O');
    expect(() => d.move({ from: 'b1', to: 'h1' })).toThrow();
  });

  it('mover el rey o una torre, o perder una torre, quita derechos', () => {
    const c = createChess('960', 'rk5r/8/8/8/8/8/8/RK5R w HAha - 0 1');
    c.move('Ra2'); // pierde el largo
    c.move('Rg8'); // las negras pierden el corto
    expect(engineFen(c).split(' ')[2]).toBe('Ha');
    c.move('Kc1');
    expect(engineFen(c).split(' ')[2]).toBe('a');
  });

  it('las repeticiones no confunden posiciones con distintos derechos', () => {
    const c = createChess('960', fen);
    // Rey y vuelta dos veces: la posición se repite, pero sin enroques ya no es la de salida.
    for (const m of ['Kc1', 'Kc8', 'Kb1', 'Kb8', 'Kc1', 'Kc8', 'Kb1', 'Kb8']) c.move(m);
    expect(c.isThreefoldRepetition()).toBe(false);
    for (const m of ['Kc1', 'Kc8', 'Kb1', 'Kb8']) c.move(m);
    expect(c.isThreefoldRepetition()).toBe(true);
  });

  it('el ahogado cuenta el enroque como jugada', () => {
    // Las blancas solo pueden enrocar (rey c1, torre b1 → d1): no es ahogado.
    const c = createChess('960', '3r3k/8/8/8/8/1p6/1P5r/BRK5 w B - 0 1');
    expect(c.moves()).toEqual(['O-O-O']);
    expect(c.isStalemate()).toBe(false);
  });

  it('PGN con la variante y la posición de salida', () => {
    const start = startFen960(0);
    const c = createChess('960', start);
    c.move('e4');
    c.setHeader('Result', '*');
    const pgn = c.pgn();
    expect(pgn).toContain('[Variant "Chess960"]');
    expect(pgn).toContain(`[FEN "${start}"]`);
    expect(pgn.trimEnd().endsWith('1. e4 *')).toBe(true);
  });

  it('el ajedrez normal sigue siendo chess.js', () => {
    expect(createChess()).toBeInstanceOf(Chess);
    expect(engineFen(createChess())).toBe(new Chess().fen());
  });
});
