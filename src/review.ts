// Resumen de una partida terminada: curva de evaluación, momentos clave y
// consejos concretos sacados de tus propias jugadas (sin texto genérico si
// los datos no lo justifican).

import { Chess } from 'chess.js';
import { classify, cpFor, isContested, moveAccuracy, QUALITY_ORDER, winDrop, winPct, type MoveQuality } from './score';
import { phaseOf, speedOf, type Phase } from './stats';
import { explainMove, TACTIC_LABEL, type TacticKind } from './tactics';
import type { Color, GameRecord, MoveRecord } from './types';

export interface Moment {
  /** Índice en record.moves. */
  index: number;
  moveNumber: number;
  san: string;
  bestSan?: string;
  /** Respuesta de la IA justo después. */
  replySan?: string;
  /** Puntos de probabilidad de ganar perdidos (0-100). */
  drop: number;
  /** Tu probabilidad de ganar antes y después de la jugada. */
  winBefore: number;
  winAfter: number;
  quality: MoveQuality;
  timeMs: number;
  /** Por qué fue un error, si encaja en un patrón táctico. */
  explanation?: string;
}

export interface GameReview {
  playerMoves: number;
  analysed: number;
  /** Precisión media (0-100), como la de lichess, solo mientras había partida. */
  accuracy: number | null;
  /** Jugadas que cuentan para la precisión. */
  contested: number;
  counts: Record<MoveQuality, number>;
  /** Evaluación tras cada jugada, desde tu punto de vista, acotada a ±1000. */
  curve: (number | null)[];
  worst: Moment[];
  brilliant: Moment[];
  tips: string[];
}

const PHASE_NAME: Record<Phase, string> = { apertura: 'la apertura', medio: 'el medio juego', final: 'el final' };

/** Convierte una jugada UCI a notación SAN en la posición dada. */
export function uciToSan(fen: string, uci: string | undefined): string | undefined {
  if (!fen || !uci) return undefined;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return undefined;
  }
}

function moment(rec: GameRecord, i: number, quality: MoveQuality): Moment {
  const m = rec.moves[i];
  return {
    index: i,
    moveNumber: Math.ceil(m.ply / 2),
    san: m.san,
    bestSan: uciToSan(m.fenBefore, m.bestUci),
    replySan: rec.moves[i + 1]?.san,
    drop: winDrop(m) ?? 0,
    winBefore: m.evalBefore ? winPct(m.evalBefore, m.color) : 50,
    winAfter: m.evalAfter ? winPct(m.evalAfter, m.color) : 50,
    quality,
    timeMs: m.timeMs,
    explanation: quality === 'brilliant' ? undefined : explainMove(rec.moves, i)?.text,
  };
}

/** Cómo llamar al rival en los textos. `me`: el bando que se repasa. */
export function rivalName(rec: GameRecord, me: Color = rec.playerColor): string {
  if (rec.mode === 'local') return (me === 'w' ? rec.blackName : rec.whiteName) ?? 'tu rival';
  return rec.mode === 'vs-human' ? rec.opponentName ?? 'tu rival' : 'la IA';
}

const fmtMove = (mo: Moment, color: 'w' | 'b') => `${mo.moveNumber}${color === 'w' ? '.' : '...'} ${mo.san}`;

/** Repaso desde un bando: el tuyo, o el que se pida en una partida local. */
export function reviewGame(rec: GameRecord, me: Color = rec.playerColor): GameReview {
  const counts = Object.fromEntries(QUALITY_ORDER.map((q) => [q, 0])) as Record<MoveQuality, number>;
  const classified: Classified[] = [];
  let playerMoves = 0;

  rec.moves.forEach((m, i) => {
    if (m.color !== me) return;
    playerMoves++;
    const q = classify(m);
    if (!q) return;
    counts[q]++;
    classified.push({ m, i, q, drop: winDrop(m) ?? 0 });
  });

  let prev: number | null = 0;
  const curve = rec.moves.map((m) => {
    if (m.evalAfter) prev = Math.max(-1000, Math.min(1000, cpFor(m.evalAfter, me)));
    return prev;
  });

  const worst = classified
    .filter((c) => c.q === 'mistake' || c.q === 'blunder' || c.q === 'inaccuracy')
    .sort((a, b) => b.drop - a.drop)
    .slice(0, 3)
    .map((c) => moment(rec, c.i, c.q));
  const brilliant = classified.filter((c) => c.q === 'brilliant').map((c) => moment(rec, c.i, c.q));

  const contested = classified.filter((c) => isContested(c.m));
  const accuracy = contested.length
    ? Math.round(contested.reduce((acc, c) => acc + (moveAccuracy(c.m) ?? 100), 0) / contested.length)
    : null;
  return { playerMoves, analysed: classified.length, accuracy, contested: contested.length, counts, curve, worst, brilliant, tips: buildTips(rec, classified, me) };
}

interface Classified {
  m: MoveRecord;
  i: number;
  q: MoveQuality;
  drop: number;
}

function buildTips(rec: GameRecord, classified: Classified[], me: Color): string[] {
  const tips: string[] = [];
  const rival = rivalName(rec, me);
  const vsAi = rec.mode === 'vs-ai';
  if (classified.length < 3) return ['Partida demasiado corta para sacar conclusiones.'];

  // 1. Mates que se escaparon.
  // Dar mate no cuenta: la posición final se guarda como cp ±10000, sin "mate en N".
  const missedMate = classified.find(
    (c) => !c.m.san.endsWith('#') && (c.m.evalBefore?.mate ?? 0) * (me === 'w' ? 1 : -1) > 0 && !((c.m.evalAfter?.mate ?? 0) * (me === 'w' ? 1 : -1) > 0),
  );
  if (missedMate) {
    const best = uciToSan(missedMate.m.fenBefore, missedMate.m.bestUci);
    tips.push(
      `En la jugada ${Math.ceil(missedMate.m.ply / 2)} tenías mate forzado${best ? ` empezando por ${best}` : ''} y se escapó. ` +
        'Cuando el rey rival tenga pocas casillas, revisa primero todos los jaques.',
    );
  }

  // 2. Errores por precipitación.
  const bad = classified.filter((c) => c.q === 'mistake' || c.q === 'blunder');
  const fastBad = bad.filter((c) => speedOf(c.m.timeMs) === 'rapida');
  if (bad.length >= 2 && fastBad.length / bad.length >= 0.5) {
    tips.push(
      (fastBad.length === bad.length
        ? `Tus ${bad.length} errores fueron jugadas de menos de 5 s. `
        : `${fastBad.length} de tus ${bad.length} errores fueron jugadas de menos de 5 s. `) +
        `Antes de mover, pregúntate qué amenaza la última jugada de ${vsAi ? 'la IA' : 'tu rival'}.`,
    );
  }

  // 3. Patrones tácticos concretos (cambios mal contados, piezas destapadas o
  //    colgadas). Si no hay ninguno, el aviso genérico de material regalado.
  // Cuentan también las imprecisiones: perder una pieza con la partida ya
  // perdida pesa poco en probabilidad, pero el patrón es el mismo.
  const tactics = new Map<TacticKind, number>();
  for (const c of classified.filter((x) => x.q === 'inaccuracy' || x.q === 'mistake' || x.q === 'blunder')) {
    const t = explainMove(rec.moves, c.i);
    if (t) tactics.set(t.kind, (tactics.get(t.kind) ?? 0) + 1);
  }
  for (const [kind, n] of [...tactics.entries()].sort((a, b) => b[1] - a[1])) {
    const l = TACTIC_LABEL[kind];
    tips.push(`${n === 1 ? `1 ${l.one}` : `${n} ${l.many}`}. ${l.advice}`);
  }
  const punished = bad.filter((c) => rec.moves[c.i + 1]?.san.includes('x'));
  if (!tactics.size && (punished.length >= 2 || (punished.length === 1 && bad.length === 1))) {
    tips.push(
      punished.length === 1
        ? `Tras ${punished[0].m.san}, ${rival} capturó con ${rec.moves[punished[0].i + 1].san}. Antes de soltar la pieza, comprueba qué queda sin defensa.`
        : `En ${punished.length} ocasiones ${rival} capturó material justo después de tu error. Antes de soltar la pieza, comprueba qué queda sin defensa.`,
    );
  }

  // 4. Fase más floja (con un mínimo de jugadas para que no sea ruido).
  const byPhase = new Map<Phase, { n: number; sum: number }>();
  for (const c of classified) {
    const p = phaseOf(c.m);
    const acc = byPhase.get(p) ?? { n: 0, sum: 0 };
    acc.n++;
    acc.sum += c.drop;
    byPhase.set(p, acc);
  }
  const weakest = [...byPhase.entries()].filter(([, a]) => a.n >= 3).sort((a, b) => b[1].sum / b[1].n - a[1].sum / a[1].n)[0];
  if (weakest && weakest[1].sum / weakest[1].n > 6) {
    tips.push(
      `Donde más perdiste fue en ${PHASE_NAME[weakest[0]]}: ${Math.round(weakest[1].sum / weakest[1].n)} puntos de probabilidad de ganar por jugada, de media.`,
    );
  }

  // 5. Lo positivo, para saber qué repetir.
  const good = classified.filter((c) => c.q === 'best' || c.q === 'brilliant').length;
  if (good / classified.length >= 0.3) {
    tips.push(`Encontraste la mejor jugada en ${good} de ${classified.length} ocasiones.`);
  }

  if (!tips.length) {
    const lost = (rec.result === '1-0' && me === 'b') || (rec.result === '0-1' && me === 'w');
    const small = classified.filter((c) => c.q === 'inaccuracy').length;
    if (lost && !bad.length) {
      tips.push(
        `No hubo un error que decidiera la partida: la fuiste perdiendo poco a poco, con ${small} imprecisiones. ` +
          (vsAi ? 'Contra este nivel eso basta; prueba a bajar uno y fíjate en los momentos clave.' : 'Fíjate en los momentos clave.'),
      );
    } else if (bad.length) {
      tips.push('Sin un patrón claro esta vez: revisa los momentos clave.');
    } else {
      tips.push(`Partida limpia, sin errores serios.${vsAi ? ' Prueba a subir un nivel.' : ''}`);
    }
  }
  return tips.slice(0, 4);
}

export { fmtMove };
