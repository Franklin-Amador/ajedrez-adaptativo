// Logros. Se calculan siempre a partir del historial (no se guardan aparte):
// así cuentan también las partidas importadas y no se pueden "perder". Los
// del reto diario salen de los resultados por día (src/daily.ts) y los del
// entrenador de amenazas, de sus aciertos (src/threats.ts).

import { reviewGame } from './review';
import type { PieceType } from './pieces';
import { isOwnGame, type GameRecord } from './types';
import { bestStreak, type DailyEntry } from './daily';
import { timeCategory } from './clock';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: PieceType;
}

export interface AchievementState extends Achievement {
  done: boolean;
  /** Avance hacia los logros con meta numérica. */
  progress?: { current: number; target: number };
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'primera', title: 'Primera partida', description: 'Termina una partida.', icon: 'p' },
  { id: 'victoria', title: 'Primera victoria', description: 'Gana una partida.', icon: 'k' },
  { id: 'aprendiz', title: 'Aprendiz', description: 'Gana a la IA en nivel 3 o más.', icon: 'n' },
  { id: 'veterano', title: 'Veterano', description: 'Gana a la IA en nivel 5 o más.', icon: 'r' },
  { id: 'maestro', title: 'Domador de máquinas', description: 'Gana a la IA en nivel 8.', icon: 'q' },
  { id: 'mate', title: 'Jaque mate', description: 'Gana una partida por jaque mate.', icon: 'k' },
  { id: 'brillante', title: '¡Brillante!', description: 'Haz una jugada brillante.', icon: 'q' },
  { id: 'precision', title: 'Mano firme', description: 'Termina una partida con un 80 % de precisión o más (al menos 10 jugadas contadas).', icon: 'b' },
  { id: 'limpia', title: 'Partida limpia', description: 'Termina una partida de 20 jugadas o más sin ningún error.', icon: 'b' },
  { id: 'remontada', title: 'Remontada', description: 'Gana una partida en la que ibas claramente perdiendo.', icon: 'n' },
  { id: 'bicolor', title: 'Ambos bandos', description: 'Gana con blancas y con negras.', icon: 'p' },
  { id: 'racha', title: 'En racha', description: 'Gana 3 partidas seguidas.', icon: 'r' },
  { id: 'maraton', title: 'Maratón', description: 'Termina una partida de 60 jugadas o más.', icon: 'r' },
  { id: 'tablas', title: 'Paz honrosa', description: 'Consigue unas tablas.', icon: 'p' },
  { id: 'social', title: 'Sociable', description: 'Termina una partida contra una persona.', icon: 'n' },
  { id: 'duelo', title: 'Duelo ganado', description: 'Gana a una persona.', icon: 'k' },
  { id: 'constancia', title: 'Constancia', description: 'Termina 10 partidas.', icon: 'b' },
  { id: 'dedicacion', title: 'Dedicación', description: 'Termina 50 partidas.', icon: 'q' },
  { id: 'caos', title: 'Caos ordenado', description: 'Gana una partida de ajedrez 960.', icon: 'n' },
  { id: 'bullet', title: 'Sangre fría', description: 'Gana una partida bullet (1+0 o 2+1).', icon: 'b' },
  { id: 'golpe', title: 'Golpe rápido', description: 'Da jaque mate en 20 jugadas tuyas o menos.', icon: 'q' },
  { id: 'explorador', title: 'Explorador del caos', description: 'Termina 5 partidas de ajedrez 960.', icon: 'p' },
  { id: 'domador', title: 'Domador del caos', description: 'Gana en 960 a la IA de nivel 5 o más.', icon: 'q' },
  { id: 'enroque', title: 'Enroque imposible', description: 'Enroca en 960 con el rey fuera de su casilla de siempre.', icon: 'r' },
  { id: 'gemelos', title: 'Caballos gemelos', description: 'Gana una 960 en la que tus dos caballos empezaron juntos.', icon: 'n' },
  { id: 'rincon', title: 'Rey arrinconado', description: 'Gana una 960 en la que tu rey empezó en la columna b o g.', icon: 'k' },
  { id: 'mundos', title: 'Veinte mundos', description: 'Termina partidas de 960 desde 20 posiciones distintas.', icon: 'b' },
  { id: 'reto', title: 'Primer reto', description: 'Resuelve un reto diario.', icon: 'p' },
  { id: 'reto7', title: 'Semana redonda', description: 'Resuelve el reto diario 7 días seguidos.', icon: 'b' },
  { id: 'reto30', title: 'Un mes sin fallar', description: 'Resuelve el reto diario 30 días seguidos.', icon: 'q' },
  { id: 'ojo', title: 'Ojo avizor', description: 'Acierta una posición del entrenador de amenazas.', icon: 'p' },
  { id: 'vigia', title: 'Vigía', description: 'Acierta 25 posiciones del entrenador de amenazas.', icon: 'b' },
  { id: 'firme', title: 'Piezas a salvo', description: 'Gana una partida de 20 jugadas o más sin ningún error grave.', icon: 'r' },
  { id: 'coronar', title: 'Peón con ambiciones', description: 'Gana una partida en la que coronaste un peón.', icon: 'p' },
  { id: 'gigante', title: 'Pequeño gigante', description: 'Da jaque mate con un peón.', icon: 'p' },
  { id: 'coz', title: 'Coz final', description: 'Da jaque mate con un caballo.', icon: 'n' },
  { id: 'imparable', title: 'Imparable', description: 'Gana 5 partidas seguidas.', icon: 'k' },
  { id: 'cien', title: 'Centenario', description: 'Termina 100 partidas.', icon: 'q' },
];

const won = (g: GameRecord) => (g.result === '1-0' && g.playerColor === 'w') || (g.result === '0-1' && g.playerColor === 'b');
const myMoves = (g: GameRecord) => g.moves.filter((m) => m.by === 'player').length;
/** Tu última jugada, si con ella diste mate. */
const mateMove = (g: GameRecord) => (won(g) && g.termination === 'checkmate' && g.moves.at(-1)?.by === 'player' ? g.moves.at(-1)!.san : '');
const LOSING_CP = -300;
/** Tus piezas de atrás en la salida, de la columna a a la h ("rnkbqrbn"); '' si no es 960. */
const myBackRank = (g: GameRecord) => {
  const rows = g.variant === '960' ? g.startFen?.split(' ')[0].split('/') : undefined;
  return (rows?.[g.playerColor === 'w' ? 7 : 0] ?? '').toLowerCase();
};

/** Estado de todos los logros a partir del historial. `threatHits`: aciertos en el entrenador de amenazas. */
export function evaluate(games: GameRecord[], daily: Record<string, DailyEntry> = {}, threatHits = 0): AchievementState[] {
  const finished = games.filter((g) => g.result !== '*' && isOwnGame(g)).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const wins = finished.filter(won);
  const aiWins = wins.filter((g) => g.mode === 'vs-ai');
  const reviews = finished.map((g) => ({ g, rv: reviewGame(g) }));

  let streak = 0;
  let best = 0;
  for (const g of finished) {
    streak = won(g) ? streak + 1 : 0;
    best = Math.max(best, streak);
  }

  const dailyBest = bestStreak(daily);
  const chaos = finished.filter((g) => g.variant === '960');
  const chaosWins = chaos.filter(won);
  const count = (n: number, target: number) => ({ done: n >= target, progress: { current: Math.min(n, target), target } });
  const flag = (done: boolean) => ({ done });

  const result: Record<string, { done: boolean; progress?: { current: number; target: number } }> = {
    primera: flag(finished.length > 0),
    victoria: flag(wins.length > 0),
    aprendiz: flag(aiWins.some((g) => g.aiLevel >= 3)),
    veterano: flag(aiWins.some((g) => g.aiLevel >= 5)),
    maestro: flag(aiWins.some((g) => g.aiLevel >= 8)),
    mate: flag(wins.some((g) => g.termination === 'checkmate')),
    brillante: flag(reviews.some(({ rv }) => rv.counts.brilliant > 0)),
    precision: flag(reviews.some(({ rv }) => rv.accuracy !== null && rv.accuracy >= 80 && rv.contested >= 10)),
    limpia: flag(reviews.some(({ g, rv }) => myMoves(g) >= 20 && rv.analysed >= myMoves(g) && rv.counts.mistake === 0 && rv.counts.blunder === 0)),
    remontada: flag(reviews.some(({ g, rv }) => won(g) && rv.curve.some((v) => v !== null && v <= LOSING_CP))),
    bicolor: flag(wins.some((g) => g.playerColor === 'w') && wins.some((g) => g.playerColor === 'b')),
    racha: count(best, 3),
    maraton: flag(finished.some((g) => myMoves(g) >= 60)),
    tablas: flag(finished.some((g) => g.result === '1/2-1/2')),
    social: flag(finished.some((g) => g.mode === 'vs-human')),
    duelo: flag(wins.some((g) => g.mode === 'vs-human')),
    constancia: count(finished.length, 10),
    dedicacion: count(finished.length, 50),
    caos: flag(wins.some((g) => g.variant === '960')),
    explorador: count(chaos.length, 5),
    domador: flag(chaosWins.some((g) => g.mode === 'vs-ai' && g.aiLevel >= 5)),
    enroque: flag(chaos.some((g) => myBackRank(g) && myBackRank(g)[4] !== 'k' && g.moves.some((m) => m.by === 'player' && m.san.startsWith('O-O')))),
    gemelos: flag(chaosWins.some((g) => myBackRank(g).includes('nn'))),
    rincon: flag(chaosWins.some((g) => [1, 6].includes(myBackRank(g).indexOf('k')))),
    mundos: count(new Set(chaos.map((g) => g.startFen).filter(Boolean)).size, 20),
    bullet: flag(wins.some((g) => timeCategory(g.timeControl) === 'Bullet')),
    golpe: flag(wins.some((g) => g.termination === 'checkmate' && myMoves(g) <= 20)),
    reto: flag(Object.values(daily).some((d) => d.status === 'ok')),
    reto7: count(dailyBest, 7),
    reto30: count(dailyBest, 30),
    ojo: flag(threatHits > 0),
    vigia: count(threatHits, 25),
    firme: flag(reviews.some(({ g, rv }) => won(g) && myMoves(g) >= 20 && rv.analysed >= myMoves(g) && rv.counts.blunder === 0)),
    coronar: flag(wins.some((g) => g.moves.some((m) => m.by === 'player' && m.san.includes('=')))),
    // Si el peón corona al dar mate, el mate lo da la pieza nueva.
    gigante: flag(wins.some((g) => /^[a-h][^=]*$/.test(mateMove(g)))),
    coz: flag(wins.some((g) => mateMove(g).startsWith('N'))),
    imparable: count(best, 5),
    cien: count(finished.length, 100),
  };
  return ACHIEVEMENTS.map((a) => ({ ...a, ...result[a.id] }));
}

// --- Cuáles ya se mostraron como nuevos --------------------------------------

const SEEN_KEY = 'ajedrez.achievementsSeen';

function readSeen(): Set<string> | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

/** Logros ya anunciados en este dispositivo (para sincronizarlos). */
export function seenIds(): string[] {
  return [...(readSeen() ?? [])];
}

export function markSeen(ids: Iterable<string>) {
  const seen = readSeen() ?? new Set<string>();
  for (const id of ids) seen.add(id);
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
}

/**
 * Logros conseguidos que aún no se habían anunciado. La primera vez (sin
 * registro previo) no anuncia nada: lo ya conseguido antes de que existieran
 * los logros se ve en la pantalla de logros, sin avalancha de avisos.
 */
export function takeNew(states: AchievementState[]): AchievementState[] {
  const done = states.filter((s) => s.done);
  const seen = readSeen();
  if (!seen) {
    markSeen(done.map((s) => s.id));
    return [];
  }
  const fresh = done.filter((s) => !seen.has(s.id));
  markSeen(fresh.map((s) => s.id));
  return fresh;
}
