// Envoltorio del motor Stockfish (build WASM "lite single-thread", que corre
// en cualquier navegador sin cabeceras especiales) dentro de un Web Worker.
// Todas las peticiones se encolan: el motor solo hace una cosa a la vez.

import type { Color, Score } from './types';
import { fromUci } from './score';

export interface SearchResult {
  bestUci: string;
  score?: Score; // desde el punto de vista de las blancas
  /** Mejores líneas (solo si se pidieron): primera jugada y evaluación. */
  lines?: { uci: string; score: Score }[];
}

interface LevelSpec {
  skill: number; // "Skill Level" de Stockfish, 0-20
  movetime: number; // ms
  depth: number;
}

/** Niveles 1-8 de la IA "normal" (en la fase 2 se sumará la explotación). */
export const LEVELS: LevelSpec[] = [
  { skill: 0, movetime: 80, depth: 2 },
  { skill: 3, movetime: 120, depth: 4 },
  { skill: 6, movetime: 200, depth: 6 },
  { skill: 9, movetime: 300, depth: 8 },
  { skill: 12, movetime: 400, depth: 10 },
  { skill: 15, movetime: 600, depth: 12 },
  { skill: 18, movetime: 800, depth: 14 },
  { skill: 20, movetime: 1200, depth: 18 },
];

/** Análisis a fuerza completa, usado para registrar evaluaciones. */
const ANALYSIS = { depth: 11, movetime: 700 };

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

  private search(fen: string, skill: number, go: string, multiPv = 1): Promise<SearchResult> {
    return this.enqueue(async () => {
      const side = fen.split(' ')[1] as Color;
      const lines = new Map<number, { uci: string; score: Score }>();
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
   */
  play(fen: string, level: number, lines = 1): Promise<SearchResult> {
    const spec = LEVELS[Math.min(Math.max(level, 1), LEVELS.length) - 1];
    return this.search(fen, spec.skill, `go depth ${spec.depth} movetime ${spec.movetime}`, lines);
  }

  /** Evaluación objetiva de una posición (para el registro y el ML). */
  analyse(fen: string): Promise<SearchResult> {
    return this.search(fen, 20, `go depth ${ANALYSIS.depth} movetime ${ANALYSIS.movetime}`);
  }

  terminate() {
    this.worker.terminate();
  }
}
