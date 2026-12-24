import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  basicsLeft, BASICS, drawnBy, finishTasks, judgeFinish, loadFinish, nextFinish, noEscape, pendingFinish,
  recordFinish, replyText, saveFinish, stalemateText, canBackFurther, myMoves, noteStop, undoPlies,
  type FinishState, type FinishTask, type Stops,
} from '../src/finish';
import type { GameRecord, MoveRecord } from '../src/types';

beforeEach(() => {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage;
});

/** La de la maqueta: Dg6 y Rf7 ahogan. */
const WON = '7k/8/5K2/8/8/3Q4/8/8 w - - 0 1';
const move = (over: Partial<MoveRecord> = {}): MoveRecord => ({
  ply: 41, color: 'w', by: 'player', san: 'Qg3', uci: 'd3g3', fenBefore: WON, timeMs: 1000,
  evalBefore: { mate: 2 }, evalAfter: { cp: 0 }, ...over,
});
const game = (moves: MoveRecord[], over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', schema: 1, startedAt: '2026-12-20T10:00:00Z', mode: 'vs-ai', playerColor: 'w', aiLevel: 2,
  result: '0-1', termination: 'checkmate', pgn: '', moves, ...over,
});
const count = (m: Partial<MoveRecord>, g: Partial<GameRecord> = {}) => finishTasks([game([move(m)], g)]).length;

describe('qué posiciones salen', () => {
  it('ganando claramente y la jugada baja la ventaja, también si al final ganaste', () => {
    const [t] = finishTasks([game([move()], { result: '1-0' })]);
    expect(t).toMatchObject({ id: 'g1:41', gameId: 'g1', rival: 'IA nivel 2', me: 'w', playedSan: 'Qg3', fen: WON });
  });

  it('sin ventaja de sobra antes, sin bajada o dando mate, no', () => {
    expect(count({ evalBefore: { cp: 300 } })).toBe(0); // 75 %
    expect(count({ evalAfter: { cp: 800 } })).toBe(0);
    expect(count({ evalAfter: undefined })).toBe(0);
    expect(count({ evalBefore: undefined })).toBe(0);
    expect(count({ san: 'Qg7#' })).toBe(0);
    expect(count({ by: 'engine' })).toBe(0);
  });

  it('tu última jugada en unas tablas, aunque falte la evaluación de después', () => {
    for (const termination of ['stalemate', 'repetition', 'fifty-moves'] as const)
      expect(count({ evalAfter: undefined }, { termination, result: '1/2-1/2' })).toBe(1);
    expect(count({ evalAfter: undefined }, { termination: 'agreement', result: '1/2-1/2' })).toBe(0);
    // Solo la última: una anterior buena no se cuela.
    const good = move({ ply: 39, evalAfter: { mate: 2 } });
    const last = move({ ply: 41, evalBefore: { cp: 0 }, evalAfter: undefined });
    expect(finishTasks([game([good, last], { termination: 'stalemate' })])).toHaveLength(0);
  });

  it('por tiempo, solo si la perdiste', () => {
    const m = { evalAfter: undefined };
    expect(count(m, { termination: 'timeout', result: '0-1' })).toBe(1);
    expect(count(m, { termination: 'timeout', result: '1-0' })).toBe(0);
    expect(count(m, { termination: 'timeout', result: '1/2-1/2' })).toBe(0);
    expect(count({ ...m, color: 'b', fenBefore: BLACK, evalBefore: { mate: -2 } }, { termination: 'timeout', result: '1-0', playerColor: 'b' })).toBe(1);
  });

  it('una por partida: la última; con negras también', () => {
    const tasks = finishTasks([game([move({ ply: 31 }), move({ ply: 41 }), move({ ply: 43, evalAfter: { mate: 2 } })])]);
    expect(tasks.map((t) => t.id)).toEqual(['g1:41']);
    const black = move({ color: 'b', fenBefore: BLACK, evalBefore: { mate: -2 }, ply: 42 });
    expect(finishTasks([game([black], { playerColor: 'b' })])[0]).toMatchObject({ me: 'b', id: 'g1:42' });
  });

  it('fuera las de dos en el teléfono, el 960, las posiciones rotas y las que pasan de 60', () => {
    expect(count({}, { mode: 'local' })).toBe(0);
    expect(count({}, { variant: '960' })).toBe(0);
    expect(count({ fenBefore: 'no es una posición' })).toBe(0);
    const many = Array.from({ length: 70 }, (_, i) => game([move()], { id: `g${i}` }));
    expect(finishTasks(many).map((t) => t.gameId).at(-1)).toBe('g59');
  });

  it('el contador de 50 jugadas empieza de cero', () => {
    const [t] = finishTasks([game([move({ fenBefore: WON.replace('0 1', '99 90') })], { termination: 'fifty-moves' })]);
    expect(t.fen.split(' ')[4]).toBe('0');
  });
});

const BLACK = '8/8/8/8/8/3q4/5k2/7K b - - 0 1';

/** Juega y juzga con la evaluación dada (desde las blancas). */
function judge(fen: string, san: string, cp?: number) {
  const c = new Chess(fen);
  c.move(san);
  return judgeFinish(c, cp === undefined ? undefined : { cp });
}

describe('juicio', () => {
  it('mate y ahogado', () => {
    expect(judge('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8#')).toBe('mate');
    expect(judge(WON, 'Qg6')).toBe('stalemate');
    expect(judge(WON, 'Kf7')).toBe('stalemate');
  });

  it('la ventaja se escapa por debajo del 65 %; perder un mate y seguir ganando no es fallo', () => {
    expect(judge(WON, 'Qg3', 9900)).toBeNull();
    expect(judge(WON, 'Qg3', 600)).toBeNull();
    expect(judge(WON, 'Qg3', 100)).toBe('lost');
    // Con negras, la evaluación (de las blancas) va al revés.
    expect(judge(BLACK, 'Qd8', -600)).toBeNull();
    expect(judge(BLACK, 'Qd8', 0)).toBe('lost');
  });

  it('material insuficiente, 50 jugadas y repetición', () => {
    expect(judge('4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', 'Kxd2')).toBe('insufficient');
    expect(judge('4k3/8/8/8/8/8/8/R3K3 w - - 99 80', 'Ra2', 900)).toBe('fifty');
    const c = new Chess(WON);
    for (const m of ['Qd4', 'Kh7', 'Qd3+', 'Kh8', 'Qd4', 'Kh7', 'Qd3+']) c.move(m);
    expect(drawnBy(c)).toBeNull();
    c.move('Kh8'); // la posición inicial por tercera vez
    expect(drawnBy(c)).toBe('repetition');
    expect(judgeFinish(c, { cp: 900 })).toBe('repetition');
  });

  it('las casillas del ahogado, sin las que ocupan sus piezas', () => {
    const c = new Chess(WON);
    c.move('Qg6');
    expect(noEscape(c.fen())).toEqual({ king: 'h8', squares: ['g7', 'g8', 'h7'] });
    expect(stalemateText(c.fen())).toBe(
      'Ahogado: el rey no está en jaque, pero no tiene a dónde ir. Son tablas. No puede ir a g7, g8 ni h7. Esas casillas llevan una X.',
    );
    // Con un peón bloqueado junto al rey: ahí no hay X y se avisa.
    const own = '7k/5Q1p/7P/8/8/8/8/K7 b - - 0 1';
    expect(new Chess(own).isStalemate()).toBe(true);
    expect(noEscape(own).squares).toEqual(['g7', 'g8']);
    expect(stalemateText(own)).toContain('Sus otras piezas tampoco se pueden mover.');
  });

  it('qué te come la respuesta', () => {
    expect(replyText('Kxg7', 'q')).toBe('El rival juega Kxg7 y se come tu dama.');
    expect(replyText('Kf7')).toBe('El rival responde Kf7.');
  });
});

describe('volver atrás', () => {
  it('a la segunda parada seguida en el mismo punto se ofrece ir más atrás', () => {
    // Una jugada buena (2 medias jugadas) y fallas: sin respuesta (3) o con ella (4).
    let s = noteStop(null, 3, false);
    expect(s).toEqual({ point: 2, count: 1 });
    expect(canBackFurther(s)).toBe(false);
    s = noteStop(s, 4, true);
    expect(s).toEqual({ point: 2, count: 2 });
    expect(canBackFurther(s)).toBe(true);
    expect(canBackFurther(noteStop(s, 3, false))).toBe(true);
    // En otro punto se cuenta de cero.
    expect(noteStop(s, 5, false)).toEqual({ point: 4, count: 1 });
    expect(canBackFurther(null)).toBe(false);
  });

  it('en la posición inicial no hay más atrás', () => {
    let s: Stops | null = null;
    for (let i = 0; i < 5; i++) s = noteStop(s, 1, false);
    expect(s).toEqual({ point: 0, count: 5 });
    expect(canBackFurther(s)).toBe(false);
  });

  it('cuántas medias jugadas se deshacen y cuántas jugadas tuyas quedan', () => {
    expect([undoPlies(false), undoPlies(true), undoPlies(false, true), undoPlies(true, true)]).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3, 4].map(myMoves)).toEqual([0, 1, 1, 2, 2]);
    // Siempre se queda en tu turno y sin pasar del inicio.
    for (const history of [3, 4, 5, 6]) {
      const left = history - undoPlies(history % 2 === 0, true);
      expect(left % 2, `${history}`).toBe(0);
      expect(left).toBeGreaterThanOrEqual(0);
    }
  });

  it('tras deshacer y rehacer, la triple repetición se sigue contando bien', () => {
    const c = new Chess(WON);
    const lap = ['Qd4', 'Kh7', 'Qd3+', 'Kh8'];
    for (const m of lap) c.move(m); // segunda vez la inicial
    for (let n = undoPlies(true, true); n > 0; n--) c.undo();
    expect(c.history()).toEqual([]);
    for (const m of lap) c.move(m);
    expect(drawnBy(c)).toBeNull(); // lo deshecho no cuenta
    for (const m of lap.slice(0, 3)) c.move(m);
    expect(drawnBy(c)).toBeNull();
    c.move(lap[3]);
    expect(drawnBy(c)).toBe('repetition');
    c.undo();
    expect(drawnBy(c)).toBeNull();
    c.move(lap[3]);
    expect(drawnBy(c)).toBe('repetition');
  });
});

describe('finales básicos', () => {
  it('legales, sin mate en 1, con ids distintos y mitad de cada color', () => {
    for (const b of BASICS) {
      const c = new Chess(b.fen);
      expect(c.isGameOver(), b.id).toBe(false);
      expect(c.moves().some((m) => m.endsWith('#')), b.id).toBe(false);
      const other = b.fen.split(' ');
      other[1] = b.me === 'w' ? 'b' : 'w';
      expect(new Chess(other.join(' ')).inCheck(), b.id).toBe(false);
      expect(b.fen.split(' ')[1]).toBe(b.me);
    }
    expect(new Set(BASICS.map((b) => b.id)).size).toBe(BASICS.length);
    expect(BASICS.filter((b) => b.me === 'w')).toHaveLength(BASICS.length / 2);
  });
});

describe('progreso', () => {
  const D = '2026-12-23';
  const own = (id: string): FinishTask => ({ id, fen: WON, me: 'w' });
  const empty: FinishState = { due: {}, done: 0 };

  it('aguanta un guardado roto', () => {
    const s = recordFinish(empty, 'a', false, D);
    saveFinish(s);
    expect(loadFinish()).toEqual(s);
    localStorage.setItem('ajedrez.finish', '{"due":3,"done":"x"}');
    expect(loadFinish()).toEqual(empty);
    localStorage.setItem('ajedrez.finish', '{{');
    expect(loadFinish()).toEqual(empty);
    localStorage.setItem('ajedrez.finish', 'null');
    expect(loadFinish()).toEqual(empty);
  });

  it('la no dominada vuelve a los tres días; la dominada, no', () => {
    let s = recordFinish(empty, 'a', false, D);
    s = recordFinish(s, 'b', true, D);
    const ids = (day: string) => pendingFinish([own('a'), own('b')], [], s, day).map((t) => t.id);
    expect(ids('2026-12-25')).toEqual([]);
    expect(ids('2026-12-26')).toEqual(['a']);
    expect(s.done).toBe(2);
  });

  it('primero las tuyas que tocan, tus nuevas, básicos que tocan y básicos nuevos', () => {
    let s = recordFinish(empty, 'back', false, D);
    s = recordFinish(s, BASICS[3].id, false, D);
    const list = pendingFinish([own('new'), own('back')], BASICS, s, '2026-12-27').map((t) => t.id);
    expect(list.slice(0, 4)).toEqual(['back', 'new', BASICS[3].id, BASICS[0].id]);
  });

  it('con todos los básicos dominados vuelven a empezar', () => {
    let s = empty;
    for (const b of BASICS.slice(1)) s = recordFinish(s, b.id, true, D);
    expect(basicsLeft(s)).toBe(1);
    expect(nextFinish([], s, D).id).toBe(BASICS[0].id);
    s = recordFinish(s, BASICS[0].id, true, D);
    expect(basicsLeft(s)).toBe(BASICS.length);
  });

  it('si hoy no toca ninguna, adelanta la que antes vuelve', () => {
    let s = empty;
    for (const b of BASICS.slice(2)) s = recordFinish(s, b.id, true, D);
    s = recordFinish(s, BASICS[1].id, false, D);
    s = recordFinish(s, BASICS[0].id, false, '2026-12-24');
    expect(pendingFinish([], BASICS, s, '2026-12-24')).toEqual([]);
    expect(nextFinish([], s, '2026-12-24').id).toBe(BASICS[1].id);
  });
});
