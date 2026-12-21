// Resumen del jugador a partir de sus partidas. Es una vista previa de la
// fase 2: los mismos datos alimentarán el modelo del jugador.

import { classify, cpLoss, isContested, moveAccuracy, type MoveQuality } from './score';
import { explainMove, type TacticKind } from './tactics';
import { AI_REV, isOwnGame, type GameRecord, type MoveRecord } from './types';

export type Phase = 'apertura' | 'medio' | 'final';
export type Speed = 'rapida' | 'normal' | 'lenta';

/** Precisión media (0-100) y número de jugadas analizadas de un grupo. */
export interface Bucket {
  n: number;
  accuracy: number | null;
}

const PIECE_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 };

/**
 * Fase de la partida según la posición previa a la jugada: las 10 primeras
 * jugadas de cada bando son apertura; con 13 puntos o menos de piezas (sin
 * contar reyes ni peones) entre los dos bandos, final; el resto, medio juego.
 */
export function phaseOf(m: Pick<MoveRecord, 'ply' | 'fenBefore'>): Phase {
  let material = 0;
  for (const ch of m.fenBefore.split(' ')[0] ?? '') material += PIECE_VALUE[ch.toLowerCase()] ?? 0;
  if (m.fenBefore && material <= 13) return 'final';
  if (m.ply <= 20) return 'apertura';
  return 'medio';
}

export function speedOf(timeMs: number): Speed {
  if (timeMs < 5000) return 'rapida';
  if (timeMs <= 20000) return 'normal';
  return 'lenta';
}

export interface PlayerStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  unfinished: number;
  playerMoves: number;
  avgTimeMs: number | null;
  avgCpLoss: number | null;
  /** Precisión media (0-100) de todas tus jugadas analizadas. */
  accuracy: number | null;
  quality: Record<MoveQuality, number>;
  /** Primera jugada con blancas -> veces. */
  firstMovesWhite: [string, number][];
  /** Respuesta con negras a la primera jugada de la IA -> veces. */
  repliesBlack: [string, number][];
  /** Dónde fallas más: por fase y por tiempo que tardaste en jugar. */
  byPhase: Record<Phase, Bucket>;
  bySpeed: Record<Speed, Bucket>;
  /** Tu precisión contra la IA normal y contra la que te conoce (para medir la 2b; solo con la IA actual). */
  byAi: Record<'normal' | 'exploit', Bucket>;
  /** Veces que cada patrón táctico explicó uno de tus errores. */
  tactics: Record<TacticKind, number>;
}

function finish<K extends string>(acc: Record<K, { n: number; sum: number }>): Record<K, Bucket> {
  const out = {} as Record<K, Bucket>;
  for (const k of Object.keys(acc) as K[]) {
    const { n, sum } = acc[k];
    out[k] = { n, accuracy: n ? Math.round(sum / n) : null };
  }
  return out;
}

function top(counts: Map<string, number>, n = 5): [string, number][] {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

/** Tus estadísticas; las partidas de dos en el mismo teléfono no cuentan. */
export function computeStats(all: GameRecord[]): PlayerStats {
  const games = all.filter(isOwnGame);
  const s: PlayerStats = {
    games: games.length,
    wins: 0,
    draws: 0,
    losses: 0,
    unfinished: 0,
    playerMoves: 0,
    avgTimeMs: null,
    avgCpLoss: null,
    accuracy: null,
    quality: { brilliant: 0, best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    firstMovesWhite: [],
    repliesBlack: [],
    byPhase: { apertura: { n: 0, accuracy: null }, medio: { n: 0, accuracy: null }, final: { n: 0, accuracy: null } },
    bySpeed: { rapida: { n: 0, accuracy: null }, normal: { n: 0, accuracy: null }, lenta: { n: 0, accuracy: null } },
    byAi: { normal: { n: 0, accuracy: null }, exploit: { n: 0, accuracy: null } },
    tactics: { 'bad-exchange': 0, uncovered: 0, hanging: 0 },
  };
  const phaseAcc = { apertura: { n: 0, sum: 0 }, medio: { n: 0, sum: 0 }, final: { n: 0, sum: 0 } };
  const speedAcc = { rapida: { n: 0, sum: 0 }, normal: { n: 0, sum: 0 }, lenta: { n: 0, sum: 0 } };
  const aiAcc = { normal: { n: 0, sum: 0 }, exploit: { n: 0, sum: 0 } };
  let timeSum = 0;
  let lossSum = 0;
  let lossN = 0;
  let accSum = 0;
  let accN = 0;
  const firstW = new Map<string, number>();
  const replyB = new Map<string, number>();

  for (const g of games) {
    const won = (g.result === '1-0' && g.playerColor === 'w') || (g.result === '0-1' && g.playerColor === 'b');
    if (g.result === '*') s.unfinished++;
    else if (g.result === '1/2-1/2') s.draws++;
    else if (won) s.wins++;
    else s.losses++;

    g.moves.forEach((m, i) => {
      if (m.by !== 'player') return;
      s.playerMoves++;
      timeSum += m.timeMs;
      const loss = cpLoss(m);
      if (loss !== undefined) {
        lossSum += loss;
        lossN++;
      }
      // La precisión solo cuenta jugadas con la partida aún en juego.
      if (loss !== undefined && isContested(m)) {
        const acc = moveAccuracy(m) ?? 100;
        accSum += acc;
        accN++;
        const ph = phaseAcc[phaseOf(m)];
        ph.n++;
        ph.sum += acc;
        const sp = speedAcc[speedOf(m.timeMs)];
        sp.n++;
        sp.sum += acc;
        if (g.mode === 'vs-ai' && g.aiRev === AI_REV) {
          const ai = aiAcc[g.aiExploit ? 'exploit' : 'normal'];
          ai.n++;
          ai.sum += acc;
        }
      }
      const q = classify(m);
      if (q) s.quality[q]++;
      if (q === 'inaccuracy' || q === 'mistake' || q === 'blunder') {
        const t = explainMove(g.moves, i);
        if (t) s.tactics[t.kind]++;
      }
    });
    // En 960 cada partida empieza en otra posición: sus aperturas no se comparan.
    const [m1, m2] = g.variant ? [] : g.moves;
    if (g.playerColor === 'w' && m1) firstW.set(m1.san, (firstW.get(m1.san) ?? 0) + 1);
    if (g.playerColor === 'b' && m1 && m2) {
      const key = `1.${m1.san} ${m2.san}`;
      replyB.set(key, (replyB.get(key) ?? 0) + 1);
    }
  }
  if (s.playerMoves) s.avgTimeMs = Math.round(timeSum / s.playerMoves);
  if (lossN) s.avgCpLoss = Math.round(lossSum / lossN);
  if (accN) s.accuracy = Math.round(accSum / accN);
  s.firstMovesWhite = top(firstW);
  s.repliesBlack = top(replyB);
  s.byPhase = finish(phaseAcc);
  s.bySpeed = finish(speedAcc);
  s.byAi = finish(aiAcc);
  return s;
}
