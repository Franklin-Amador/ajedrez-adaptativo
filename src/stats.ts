// Resumen del jugador a partir de sus partidas. Es una vista previa de la
// fase 2: los mismos datos alimentarán el modelo del jugador.

import { classify, cpLoss, type MoveQuality } from './score';
import type { GameRecord } from './types';

export interface PlayerStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  unfinished: number;
  playerMoves: number;
  avgTimeMs: number | null;
  avgCpLoss: number | null;
  quality: Record<MoveQuality, number>;
  /** Primera jugada con blancas -> veces. */
  firstMovesWhite: [string, number][];
  /** Respuesta con negras a la primera jugada de la IA -> veces. */
  repliesBlack: [string, number][];
}

function top(counts: Map<string, number>, n = 5): [string, number][] {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function computeStats(games: GameRecord[]): PlayerStats {
  const s: PlayerStats = {
    games: games.length,
    wins: 0,
    draws: 0,
    losses: 0,
    unfinished: 0,
    playerMoves: 0,
    avgTimeMs: null,
    avgCpLoss: null,
    quality: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    firstMovesWhite: [],
    repliesBlack: [],
  };
  let timeSum = 0;
  let lossSum = 0;
  let lossN = 0;
  const firstW = new Map<string, number>();
  const replyB = new Map<string, number>();

  for (const g of games) {
    const won = (g.result === '1-0' && g.playerColor === 'w') || (g.result === '0-1' && g.playerColor === 'b');
    if (g.result === '*') s.unfinished++;
    else if (g.result === '1/2-1/2') s.draws++;
    else if (won) s.wins++;
    else s.losses++;

    for (const m of g.moves) {
      if (m.by !== 'player') continue;
      s.playerMoves++;
      timeSum += m.timeMs;
      const loss = cpLoss(m);
      if (loss !== undefined) {
        lossSum += loss;
        lossN++;
      }
      const q = classify(m);
      if (q) s.quality[q]++;
    }
    const [m1, m2] = g.moves;
    if (g.playerColor === 'w' && m1) firstW.set(m1.san, (firstW.get(m1.san) ?? 0) + 1);
    if (g.playerColor === 'b' && m1 && m2) {
      const key = `1.${m1.san} ${m2.san}`;
      replyB.set(key, (replyB.get(key) ?? 0) + 1);
    }
  }
  if (s.playerMoves) s.avgTimeMs = Math.round(timeSum / s.playerMoves);
  if (lossN) s.avgCpLoss = Math.round(lossSum / lossN);
  s.firstMovesWhite = top(firstW);
  s.repliesBlack = top(replyB);
  return s;
}
