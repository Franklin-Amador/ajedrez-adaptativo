// Envoltorio del motor Stockfish (build WASM "lite single-thread", que corre
// en cualquier navegador sin cabeceras especiales) dentro de un Web Worker.
// Todas las peticiones se encolan: el motor solo hace una cosa a la vez.

import type { Color, Score } from './types';
import { cpFor, fromUci } from './score';

export interface SearchResult {
  bestUci: string;
  score?: Score; // desde el punto de vista de las blancas
  /** Mejores líneas (solo si se pidieron): primera jugada y evaluación. */
  lines?: { uci: string; score: Score }[];
}

interface LevelSpec {
  movetime: number; // ms
  depth: number;
  /** "Skill Level" de Stockfish, 0-20: se equivoca a propósito. */
  skill?: number;
  /**
   * Niveles fáciles, por debajo de lo que baja Skill Level: se valoran todas
   * las jugadas y se elige con un azar que castiga cada una según lo que
   * pierde. Cuanto mayor (en cp), más errores.
   */
  spread?: number;
}

/**
 * Niveles 1-8, repartidos con torneos entre ellos (2026-12-21): cada uno gana
 * al anterior más o menos lo mismo (ver docs/ARQUITECTURA.md).
 */
export const LEVELS: LevelSpec[] = [
  { spread: 200, movetime: 500, depth: 4 },
  { spread: 140, movetime: 500, depth: 4 },
  { spread: 95, movetime: 500, depth: 4 },
  { spread: 55, movetime: 500, depth: 4 },
  { skill: 6, movetime: 200, depth: 6 },
  { skill: 10, movetime: 350, depth: 9 },
  { skill: 15, movetime: 600, depth: 12 },
  { skill: 20, movetime: 1200, depth: 18 },
];

/** Análisis a fuerza completa, usado para registrar evaluaciones. */
const ANALYSIS = { depth: 11, movetime: 700 };
/** Líneas que se piden en los niveles fáciles: casi siempre, todas. */
const ALL_MOVES = 60;
/** Una dama colgada y un mate en contra se castigan igual (cp). */
const WORST = 1000;

/** Elige una línea al azar: la mejor es la más probable, y las malas, según `spread`. */
export function pickLoose(lines: { uci: string; score: Score }[], side: Color, spread: number, random = Math.random): string | undefined {
  const top = Math.max(...lines.map((l) => cpFor(l.score, side)));
  const weights = lines.map((l) => Math.exp(-Math.min(top - cpFor(l.score, side), WORST) / spread));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  return (lines.find((_, i) => (r -= weights[i]) < 0) ?? lines[lines.length - 1])?.uci;
}

export class Engine {
  private worker: Worker;
  private queue: Promise<unknown> = Promise.resolve();
  private listener: ((line: string) => void) | null = null;
  readonly ready: Promise<void>;

  constructor() {
    const url = new URL('engine/stockfish-19-lite-single.js', document.baseURI);
    this.worker = new Worker(url);
    this.worker.onmessage = (ev: MessageEvent) => {
      const line = typeof ev.data === 'string' ? ev.data : String(ev.data);
      this.listener?.(line);
    };
    this.ready = this.enqueue(async () => {
      await this.waitFor('uci', (l) => l === 'uciok');
      await this.sync();
    });
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd);
  }

  private waitFor(cmd: string | null, done: (line: string) => boolean, onLine?: (l: string) => void) {
    return new Promise<string>((resolve) => {
      this.listener = (line) => {
        onLine?.(line);
        if (done(line)) {
          this.listener = null;
          resolve(line);
        }
      };
      if (cmd) this.send(cmd);
    });
  }

  private sync() {
    return this.waitFor('isready', (l) => l === 'readyok');
  }

  newGame() {
    return this.enqueue(async () => {
      this.send('ucinewgame');
      await this.sync();
    });
  }

  private search(fen: string, skill: number, go: string, multiPv = 1, fresh = false): Promise<SearchResult> {
    return this.enqueue(async () => {
      const side = fen.split(' ')[1] as Color;
      const lines = new Map<number, { uci: string; score: Score }>();
      if (fresh) this.send('ucinewgame');
      this.send(`setoption name Skill Level value ${skill}`);
      this.send(`setoption name MultiPV value ${multiPv}`);
      // Ajedrez 960: enroque con letras de columna ("HAha") y en UCI "rey a su torre".
      this.send(`setoption name UCI_Chess960 value ${/[A-Ha-h]/.test(fen.split(' ')[2] ?? '')}`);
      this.send(`position fen ${fen}`);
      await this.sync();
      let score: Score | undefined;
      const last = await this.waitFor(go, (l) => l.startsWith('bestmove'), (l) => {
        if (!l.startsWith('info')) return;
        const m = / score (cp|mate) (-?\d+)/.exec(l);
        if (!m || / (lowerbound|upperbound)/.test(l)) return;
        const s = fromUci(m[1] as 'cp' | 'mate', Number(m[2]), side);
        const k = Number(/ multipv (\d+)/.exec(l)?.[1] ?? 1);
        // Nos quedamos con la última puntuación de cada línea.
        if (k === 1) score = s;
        const pv = / pv (\S+)/.exec(l)?.[1];
        if (multiPv > 1 && pv) lines.set(k, { uci: pv, score: s });
      });
      const bestUci = last.split(' ')[1];
      return multiPv > 1 ? { bestUci, score, lines: [...lines.values()] } : { bestUci, score };
    });
  }

  /**
   * Jugada de la IA con la fuerza del nivel (1-8). Con `lines`, devuelve
   * también las mejores líneas de la misma búsqueda (para la IA que te conoce).
   *
   * Se borra antes la memoria del motor: guarda el análisis a fondo de esa
   * misma posición y le soplaría la respuesta (unos 100 Elo de más).
   */
  async play(fen: string, level: number, lines = 1): Promise<SearchResult> {
    const spec = LEVELS[Math.min(Math.max(level, 1), LEVELS.length) - 1];
    const go = `go depth ${spec.depth} movetime ${spec.movetime}`;
    if (!spec.spread) return this.search(fen, spec.skill ?? 20, go, lines, true);
    const found = await this.search(fen, 20, go, ALL_MOVES, true);
    const uci = pickLoose(found.lines ?? [], fen.split(' ')[1] as Color, spec.spread);
    return { ...found, bestUci: uci ?? found.bestUci };
  }

  /** Evaluación objetiva de una posición (para el registro y el ML). */
  analyse(fen: string): Promise<SearchResult> {
    return this.search(fen, 20, `go depth ${ANALYSIS.depth} movetime ${ANALYSIS.movetime}`);
  }

  terminate() {
    this.worker.terminate();
  }
}
