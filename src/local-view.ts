// Paneles de la partida de dos en el mismo teléfono: uno a cada lado del
// tablero, el de arriba girado hacia quien está enfrente. Cada jugador tiene
// su reloj y sus botones; lo que necesita acuerdo se pregunta en el lado del otro.

import { other, sideName, type LocalGame } from './local';
import { pieceIcon } from './pieces';
import type { ClockView } from './game';
import type { Color, GameRecord } from './types';

type AskKind = 'draw' | 'undo' | 'resign';
interface Ask {
  kind: AskKind;
  from: Color;
  /** Jugadas que había al preguntar: si alguien mueve, la pregunta caduca. */
  ply: number;
}

const ICON: Record<string, string> = {
  undo: '<path d="M9 5 4 10l5 5M4 10h11a5 5 0 0 1 0 10h-3"/>',
  draw: '<path d="M5 9h14M5 15h14"/>',
  resign: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  rematch: '<path d="M7 4v13M7 17l-3-3M7 17l3-3M17 20V7M17 7l-3 3M17 7l3 3"/>',
  summary: '<path d="M4 19h16M7 16v-5M12 16V6M17 16v-8"/>',
  new: '<path d="M12 5v14M5 12h14"/>',
};
const PLAYING: [string, string][] = [['undo', 'Deshacer'], ['draw', 'Tablas'], ['resign', 'Rendirse']];
const OVER: [string, string][] = [['rematch', 'Revancha'], ['summary', 'Resumen'], ['new', 'Nueva']];

/** Quién pide qué, dicho para el otro: con nombre, o "Las blancas…". */
export function askText(rec: GameRecord, kind: AskKind, from: Color): string {
  if (kind === 'resign') return '¿Seguro que te rindes?';
  const name = from === 'w' ? rec.whiteName : rec.blackName;
  const who = name ?? `Las ${from === 'w' ? 'blancas' : 'negras'}`;
  if (kind === 'draw') return `${who} ${name ? 'ofrece' : 'ofrecen'} tablas`;
  return `${who} ${name ? 'quiere' : 'quieren'} deshacer`;
}

/** Línea pequeña bajo el nombre. */
function subText(g: LocalGame, color: Color, ending: string): string {
  const r = g.record;
  if (g.isOver) {
    const head = r.result === '1/2-1/2' ? 'Tablas' : (r.result === '1-0') === (color === 'w') ? 'Ganaste' : 'Perdiste';
    return `${head} ${ending}`.trim();
  }
  if (g.chess.turn() !== color) {
    const named = color === 'w' ? r.whiteName : r.blackName;
    return !named ? 'esperando' : color === 'w' ? 'blancas' : 'negras';
  }
  return g.chess.inCheck() ? 'te toca · ¡jaque!' : 'te toca';
}

export interface LocalViewActions {
  /** Hubo un cambio en los paneles que hay que volver a pintar. */
  changed: () => void;
  rematch: () => void;
  summary: () => void;
  newGame: () => void;
}

export class LocalView {
  private ask: Ask | null = null;
  private game: LocalGame | null = null;

  constructor(
    private top: HTMLElement,
    private bottom: HTMLElement,
    private actions: LocalViewActions,
  ) {
    for (const side of [top, bottom]) {
      side.innerHTML =
        '<div class="side-head"><span class="pl-av piece-av" aria-hidden="true"></span>' +
        '<span class="pl-who"><b class="pl-name"></b><small class="pl-sub"></small></span><strong class="side-clock" hidden></strong></div>' +
        '<div class="side-actions"></div>';
      side.addEventListener('click', (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
        if (btn) this.act(btn.dataset.act!, side.dataset.color as Color);
      });
    }
  }

  /** `ending`: cómo acabó ("por jaque mate"), para decirlo en los dos lados. */
  render(g: LocalGame, bottomColor: Color, rotateTop: boolean, ending: string) {
    if (this.game !== g || g.isOver || (this.ask && this.ask.ply !== g.record.moves.length)) this.ask = null;
    this.game = g;
    this.top.classList.toggle('rot', rotateTop);
    this.renderSide(this.top, g, other(bottomColor), ending);
    this.renderSide(this.bottom, g, bottomColor, ending);
  }

  renderClocks(view: ClockView | null, format: (ms: number) => string) {
    for (const side of [this.top, this.bottom]) {
      const color = side.dataset.color as Color;
      const time = side.querySelector<HTMLElement>('.side-clock')!;
      time.hidden = !view;
      side.classList.toggle('low', !!view && view[color] < 20_000);
      if (view) time.textContent = format(view[color]);
    }
  }

  private renderSide(side: HTMLElement, g: LocalGame, color: Color, ending: string) {
    const sub = subText(g, color, ending);
    const name = sideName(g.record, color);
    const ask = this.ask && (this.ask.kind === 'resign' ? this.ask.from : other(this.ask.from)) === color ? this.ask : null;
    const busy = !!this.ask;
    // Solo se repinta si algo cambia: redibujar un botón a medio pulsar pierde el toque.
    const key = [color, name, sub, g.isOver, ask?.kind, busy, g.canUndo(color)].join('|');
    if (side.dataset.key === key) return;
    side.dataset.key = key;
    side.dataset.color = color;
    side.classList.toggle('turn', !g.isOver && g.chess.turn() === color);
    side.querySelector('.pl-av')!.innerHTML = pieceIcon('p', color); // SVG generado aquí
    side.querySelector('.pl-name')!.textContent = name;
    side.querySelector('.pl-sub')!.textContent = sub;

    const box = side.querySelector<HTMLElement>('.side-actions')!;
    box.classList.toggle('asking', !!ask);
    if (ask) {
      const text = document.createElement('p');
      text.textContent = askText(g.record, ask.kind, ask.from);
      const no = this.button('no', 'No');
      no.className = 'ghost';
      const yes = this.button('yes', ask.kind === 'resign' ? 'Rendirme' : 'Aceptar');
      box.replaceChildren(text, no, yes);
      return;
    }
    box.replaceChildren(
      ...(g.isOver ? OVER : PLAYING).map(([act, label]) => {
        const b = this.button(act, label, true);
        if (act === 'resign') b.classList.add('danger');
        if (act === 'rematch') b.classList.add('main');
        b.disabled = !g.isOver && (busy || (act === 'undo' && !g.canUndo(color)) || (act !== 'undo' && !g.record.moves.length));
        return b;
      }),
    );
  }

  private button(act: string, label: string, icon = false): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.act = act;
    if (icon) {
      b.className = 'side-btn';
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[act]}</svg>`;
    }
    const text = document.createElement('span');
    text.textContent = label;
    b.append(text);
    return b;
  }

  private act(act: string, color: Color) {
    const g = this.game;
    if (!g) return;
    if (act === 'rematch') return this.actions.rematch();
    if (act === 'summary') return this.actions.summary();
    if (act === 'new') return this.actions.newGame();
    if (act === 'undo' || act === 'draw' || act === 'resign') this.ask = { kind: act, from: color, ply: g.record.moves.length };
    else {
      const ask = this.ask;
      this.ask = null;
      if (act === 'yes' && ask) {
        // La partida avisa del cambio y se repinta todo.
        if (ask.kind === 'draw') g.agreeDraw();
        else if (ask.kind === 'undo') g.undo(ask.from);
        else g.resign(ask.from);
      }
    }
    this.actions.changed();
  }
}
