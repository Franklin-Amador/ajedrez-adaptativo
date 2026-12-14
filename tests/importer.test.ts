import { describe, expect, it } from 'vitest';
import { parseImport, sanitizeGame } from '../src/importer';

const mv = (uci: string, extra: object = {}) => ({ uci, timeMs: 1500, ...extra });

function game(over: object = {}) {
  return {
    id: 'g1',
    schema: 1,
    startedAt: '2026-12-01T10:00:00.000Z',
    mode: 'vs-ai',
    playerColor: 'w',
    aiLevel: 3,
    result: '1-0',
    termination: 'checkmate',
    pgn: '',
    moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'].map((u) => mv(u)),
    ...over,
  };
}

describe('importar partidas', () => {
  it('partidas 960 con enroque y reloj contra la IA', () => {
    const startFen = 'rk5r/pppppppp/8/8/8/8/PPPPPPPP/RK5R w HAha - 0 1';
    const g = sanitizeGame(
      game({ variant: '960', startFen, timeControl: '3+2', result: '*', termination: 'abandoned', moves: ['b1a1', 'b8h8', 'a2a4'].map((u) => mv(u)) }),
    )!;
    expect(g.moves.map((m) => m.san)).toEqual(['O-O-O', 'O-O', 'a4']);
    expect([g.variant, g.startFen, g.timeControl]).toEqual(['960', startFen, '3+2']);
    expect(g.pgn).toContain('[Variant "Chess960"]');
    // Sin posición de salida válida no se acepta.
    expect(sanitizeGame(game({ variant: '960', startFen: 'basura' }))).toBeNull();
  });

  it('acepta una exportación normal y rehace las jugadas', () => {
    const { games, invalid } = parseImport(JSON.stringify({ exportedAt: 'x', games: [game()] }));
    expect(invalid).toBe(0);
    const g = games[0];
    expect(g.moves.map((m) => m.san).join(' ')).toBe('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
    expect(g.moves.map((m) => m.by)).toEqual(['player', 'engine', 'player', 'engine', 'player', 'engine', 'player']);
    expect(g.moves[1].fenBefore).toContain('4P3');
    expect(g.pgn).toMatch(/Qxf7# 1-0$/);
  });

  it('conserva la IA que te conoce, el reloj y la derrota por tiempo', () => {
    const moves = ['e2e4', 'e7e5'].map((u) => mv(u, { exploit: true }));
    const ai = sanitizeGame(game({ aiExploit: true, moves, result: '*', termination: 'ongoing' }))!;
    expect(ai.aiExploit).toBe(true);
    expect(ai.moves.map((m) => m.exploit)).toEqual([undefined, true]); // solo las de la IA
    const net = sanitizeGame(game({ mode: 'vs-human', aiLevel: 0, aiExploit: true, timeControl: '5+3', result: '0-1', termination: 'timeout', moves: [mv('e2e4')] }))!;
    expect([net.aiExploit, net.timeControl, net.termination]).toEqual([undefined, '5+3', 'timeout']);
    expect(sanitizeGame(game({ mode: 'vs-human', aiLevel: 0, timeControl: '5 min' }))!.timeControl).toBeUndefined();
  });

  it('rechaza jugadas ilegales y datos sin sentido', () => {
    expect(sanitizeGame(game({ moves: [mv('e2e5')] }))).toBeNull();
    expect(sanitizeGame(game({ playerColor: 'x' }))).toBeNull();
    expect(sanitizeGame(game({ aiLevel: 99 }))).toBeNull();
    expect(sanitizeGame(game({ startedAt: 'ayer' }))).toBeNull();
    const { games, invalid } = parseImport(JSON.stringify([game(), game({ id: 'g2', moves: [mv('a1a8')] }), 'basura']));
    expect([games.length, invalid]).toEqual([1, 2]);
  });

  it('no se fía de lo que dice el archivo: lo recalcula', () => {
    const g = sanitizeGame(game({
      result: '0-1', termination: 'resign', // el tablero dice mate de las blancas
      moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'].map((u) => mv(u, { san: '<img>', by: 'engine', timeMs: -5, evalBefore: { cp: 'x' }, bestUci: 'zz' })),
      extra: 'campo desconocido',
    }))!;
    expect([g.result, g.termination]).toEqual(['1-0', 'checkmate']);
    expect(g.moves[0]).toEqual({ ply: 1, color: 'w', by: 'player', san: 'e4', uci: 'e2e4', fenBefore: expect.any(String), timeMs: 0 });
    expect('extra' in g).toBe(false);
  });

  it('limpia el nombre del rival y deja abandonadas las partidas a medias', () => {
    const g = sanitizeGame(game({
      mode: 'vs-human', aiLevel: 0, opponentName: '<script>alert(1)</script>', result: '*', termination: 'ongoing',
      moves: [mv('e2e4')],
    }))!;
    expect(g.opponentName).not.toMatch(/[<>]/);
    expect(g.moves[0].by).toBe('player');
    expect(g.termination).toBe('abandoned');
  });

  it('errores claros con archivos que no son de la app', () => {
    expect(() => parseImport('no es json')).toThrow(/JSON válido/);
    expect(() => parseImport('{"hola":1}')).toThrow(/esta app/);
  });
});
