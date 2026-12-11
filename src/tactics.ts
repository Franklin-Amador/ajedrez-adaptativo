// Explica POR QUÉ una jugada fue un error, mirando lo que pasó en la partida
// con las reglas del ajedrez (sin motor). Detecta tres patrones:
//  - cambio mal contado: capturas en una casilla y la serie de capturas que
//    sigue te deja con menos material;
//  - pieza destapada: mueves una pieza que tapaba un ataque y el rival
//    captura lo que había detrás;
//  - pieza colgada: dejas una pieza sin defensa (o atacada por otra de menos
//    valor) y el rival la captura.
// Son aproximaciones: no ven amenazas que el rival no ejecutó, ni clavadas.

import { Chess, type Move, type Square } from 'chess.js';
import type { Color, MoveRecord } from './types';

export type TacticKind = 'bad-exchange' | 'uncovered' | 'hanging';

export interface Tactic {
  kind: TacticKind;
  text: string;
}

export const TACTIC_LABEL: Record<TacticKind, { one: string; many: string; advice: string }> = {
  'bad-exchange': {
    one: 'cambio mal contado',
    many: 'cambios mal contados',
    advice: 'Antes de capturar, cuenta cuántas piezas atacan la casilla y cuántas la defienden.',
  },
  uncovered: {
    one: 'pieza que dejaste de tapar',
    many: 'piezas que dejaste de tapar',
    advice: 'Antes de mover una pieza, mira qué hay detrás de ella en su fila, columna y diagonales.',
  },
  hanging: {
    one: 'pieza sin defensa',
    many: 'piezas sin defensa',
    advice: 'Antes de soltar la pieza, comprueba que ninguna de las tuyas queda sin defensa.',
  },
};

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME: Record<string, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' };
const name = (type: string) => NAME[type] ?? type;
const feminine = (type: string) => type === 'r' || type === 'q';
/** "del alfil" / "de la torre". */
const delName = (type: string) => (feminine(type) ? `de la ${name(type)}` : `del ${name(type)}`);
/** "un alfil" / "una dama". */
const aName = (type: string) => (feminine(type) ? `una ${name(type)}` : `un ${name(type)}`);
/** Pronombre de objeto: "lo" / "la". */
const pron = (type: string) => (feminine(type) ? 'la' : 'lo');

function playUci(c: Chess, uci: string): Move | null {
  try {
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
}

function playSan(c: Chess, san: string): Move | null {
  try {
    return c.move(san);
  } catch {
    return null;
  }
}

/** ¿Está `mid` estrictamente entre `a` y `b` en línea recta (fila, columna o diagonal)? */
export function between(a: string, b: string, mid: string): boolean {
  const xy = (s: string) => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
  const [ax, ay] = xy(a);
  const [bx, by] = xy(b);
  const [mx, my] = xy(mid);
  const dx = Math.sign(bx - ax);
  const dy = Math.sign(by - ay);
  const straight = ax === bx || ay === by || Math.abs(bx - ax) === Math.abs(by - ay);
  if (!straight || (dx === 0 && dy === 0)) return false;
  for (let x = ax + dx, y = ay + dy; x !== bx || y !== by; x += dx, y += dy) {
    if (x === mx && y === my) return true;
  }
  return false;
}

function points(n: number) {
  return n === 1 ? '1 punto' : `${n} puntos`;
}

/**
 * Explica la jugada `moves[i]` (tuya) si encaja en uno de los patrones.
 * Usa la respuesta real de la IA (`moves[i + 1]`) y lo que siguió.
 */
export function explainMove(moves: MoveRecord[], i: number): Tactic | undefined {
  const m = moves[i];
  const reply = moves[i + 1];
  if (!m?.fenBefore) return undefined;
  const me: Color = m.color;
  const opp: Color = me === 'w' ? 'b' : 'w';
  const before = new Chess(m.fenBefore);
  const after = new Chess(m.fenBefore);
  const mine = playUci(after, m.uci);
  if (!mine) return undefined;

  // 1. Cambio mal contado: sigue la serie de capturas en la misma casilla.
  if (mine.captured) {
    const sq = mine.to;
    const attackers = before.attackers(sq as Square, me).length;
    const defenders = before.attackers(sq as Square, opp).length;
    const c = new Chess(m.fenBefore);
    const seq: string[] = [];
    let net = 0;
    let afterRecapture = 0;
    for (let j = i; j < moves.length; j++) {
      const mv = j === i ? playUci(c, moves[j].uci) : playSan(c, moves[j].san);
      if (!mv || mv.to !== sq || !mv.captured) break;
      net += (mv.color === me ? 1 : -1) * VALUE[mv.captured];
      seq.push(mv.san);
      if (seq.length === 2) afterRecapture = net;
    }
    // Solo cuenta si ya perdías tras la primera recaptura: si el cambio estaba
    // equilibrado y luego seguiste capturando tú, el error es esa otra jugada.
    if (seq.length >= 2 && afterRecapture <= -2 && net <= -2) {
      return {
        kind: 'bad-exchange',
        text:
          `En ${sq} atacabas con ${attackers} y defendían ${defenders}: tras ${seq.join(' ')} ` +
          `perdiste ${points(-net)} de material.`,
      };
    }
  }

  if (!reply) return undefined;
  const answer = playSan(new Chess(after.fen()), reply.san);
  if (!answer?.captured || VALUE[answer.captured] < 3) return undefined;
  const target = answer.to;
  const rival = reply.by === 'opponent' ? 'tu rival' : 'la IA';

  // 2. Pieza destapada: el atacante no veía la casilla antes de tu jugada y
  //    la pieza que moviste estaba en medio.
  if (
    target !== mine.to &&
    'brq'.includes(answer.piece) &&
    !before.attackers(target as Square, opp).includes(answer.from as Square) &&
    between(answer.from, target, mine.from)
  ) {
    return {
      kind: 'uncovered',
      text:
        `Al mover tu ${name(mine.piece)} de ${mine.from} dejaste de tapar el ataque ` +
        `${delName(answer.piece)} de ${answer.from} sobre tu ${name(answer.captured)} de ${target} (${reply.san}).`,
    };
  }

  // 3. Pieza colgada: tras tu jugada, nadie la defendía o la atacaba una pieza
  //    de menos valor.
  const defended = after.attackers(target as Square, me).length > 0;
  const cheaper = VALUE[answer.piece] < VALUE[answer.captured];
  if (!defended || cheaper) {
    const p = pron(answer.captured);
    const why = defended ? `${p} atacaba ${aName(answer.piece)}, que vale menos,` : 'estaba sin defensa';
    return {
      kind: 'hanging',
      text: `Tras ${m.san}, tu ${name(answer.captured)} de ${target} ${why} y ${rival} ${p} ganó con ${reply.san}.`,
    };
  }
  return undefined;
}
