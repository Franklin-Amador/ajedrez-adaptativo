// Las partidas a la vista: filas del historial (con la estrella de favorita y
// el filtro), la partida elegida a la derecha en el PC y las «Últimas
// partidas» del inicio. Nada de aquí usa innerHTML con texto de una partida.

import { Board, type BoardState } from './board';
import { createChess } from '../shared/chess960.js';
import { isFav, loadFavs, toggleFav } from './favorites';
import { localOutcome, sideName as localName } from './local';
import { pieceSvg, type PieceType } from './pieces';
import { reviewGame } from './review';
import type { GameRecord } from './types';

export interface ListDeps {
  /** La partida que se está jugando: ni se abre ni lleva estrella. */
  inProgress: (g: GameRecord) => boolean;
  /** " · 5+3 · 960". */
  tags: (g: GameRecord) => string;
  resultText: (g: GameRecord) => string;
  openSummary: (g: GameRecord) => void;
  review: (g: GameRecord) => void;
  /** Alguien marcó o quitó una favorita. */
  favToggled: (id: string) => void;
  /** Pone el tablero y las piezas que tiene puestos el usuario. */
  styleBoard: (b: Board) => void;
  dropBoard: (b: Board) => void;
  /** Lo que va sobre las casillas (textura o tablero pintado), en un SVG de 800. */
  boardLayer: () => string;
}

const el = (tag: string, className: string, text?: string) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

// --- La estrella ---------------------------------------------------------------

const STAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.5 6 .9-4.35 4.25 1.02 6-5.37-2.82-5.37 2.82 1.02-6L3.3 9.6l6-.9z"/></svg>';

function paintStar(b: HTMLElement, on: boolean) {
  const label = on ? 'Quitar de favoritas' : 'Añadir a favoritas';
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', label);
  b.title = label;
}

/** Pone al día todas las estrellas que haya en pantalla. */
export function paintStars() {
  const favs = loadFavs();
  document.querySelectorAll<HTMLElement>('.star[data-fav]').forEach((b) => paintStar(b, isFav(b.dataset.fav!, favs)));
}

export function starButton(id: string, toggled: (id: string) => void): HTMLButtonElement {
  const b = el('button', 'star') as HTMLButtonElement;
  b.type = 'button';
  b.dataset.fav = id;
  b.innerHTML = STAR; // SVG fijo
  paintStar(b, isFav(id));
  b.onclick = () => {
    toggleFav(id);
    toggled(id);
  };
  return b;
}

// --- Textos ----------------------------------------------------------------------

/** Resultado en una palabra. En las de dos en un dispositivo, quién ganó. */
export function resultWord(g: GameRecord, inProgress: boolean): { word: string; kind: 'won' | 'lost' | 'draw' | 'none' } {
  if (g.result === '*')
    return { word: inProgress ? 'En curso' : g.termination === 'abandoned' ? 'Abandonada' : 'Sin terminar', kind: 'none' };
  if (g.result === '1/2-1/2') return { word: 'Tablas', kind: 'draw' };
  if (g.mode === 'local') return { word: localOutcome(g)!, kind: 'none' };
  const won = (g.result === '1-0') === (g.playerColor === 'w');
  return { word: won ? 'Ganada' : 'Perdida', kind: won ? 'won' : 'lost' };
}

const rivalShort = (g: GameRecord) => (g.mode === 'vs-human' ? g.opponentName ?? 'una persona' : `IA nivel ${g.aiLevel}`);

export const rivalLabel = (g: GameRecord) =>
  g.mode === 'local' ? `${localName(g, 'w')} – ${localName(g, 'b')}` : `contra ${rivalShort(g)}`;

const colorLabel = (g: GameRecord) => (g.playerColor === 'w' ? 'Blancas' : 'Negras');

export function shortDate(iso: string): string {
  const d = new Date(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return d.toLocaleDateString('es', { day: 'numeric', month: 'short', year });
}

const moveCount = (g: GameRecord) => Math.ceil(g.moves.length / 2);

function chip(g: GameRecord, inProgress: boolean): HTMLElement {
  const r = resultWord(g, inProgress);
  return el('span', `res ${r.kind}`, r.word);
}

// --- Posición final ----------------------------------------------------------------

function finalPosition(g: GameRecord): { squares: BoardState['squares']; last?: [string, string]; check?: string } {
  const c = createChess(g.variant, g.startFen);
  let last: [string, string] | undefined;
  try {
    for (const m of g.moves) {
      c.move(m.san);
      last = [m.uci.slice(0, 2), m.uci.slice(2, 4)];
    }
  } catch {
    // Registro dañado: se enseña hasta donde se pueda.
  }
  return {
    squares: c.board().map((row) => row.map((p) => (p ? { type: p.type as PieceType, color: p.color } : null))),
    last,
    check: c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : undefined,
  };
}

/** Tablerito quieto de cómo acabó: casillas, textura y piezas, sin letras. */
function miniBoard(g: GameRecord, layer: string): string {
  const { squares } = finalPosition(g);
  const flip = g.playerColor === 'b';
  let back = '';
  let pieces = '';
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const x = f * 100;
      const y = r * 100;
      back += `<rect class="sq ${(r + f) % 2 ? 'dark' : 'light'}" x="${x}" y="${y}" width="100" height="100"/>`;
      const p = squares[flip ? 7 - r : r][flip ? 7 - f : f];
      if (p) pieces += `<svg x="${x}" y="${y}" width="100" height="100" viewBox="0 0 100 100">${pieceSvg(p.type, p.color)}</svg>`;
    }
  }
  return `<svg class="mini" viewBox="0 0 800 800" aria-hidden="true">${back}${layer}${pieces}</svg>`; // SVG generado aquí
}

// --- Historial -------------------------------------------------------------------

/** En «Todas» se ven las últimas; en «Favoritas», todas las marcadas. */
const RECENT = 50;

export class HistoryList {
  private games: GameRecord[] = [];
  private onlyFavs = false;
  private wide = false;
  private selected: string | null = null;
  private board: Board | null = null;

  constructor(
    private list: HTMLElement,
    private filter: HTMLElement,
    private detail: HTMLElement,
    private deps: ListDeps,
  ) {
    for (const [i, b] of [...filter.querySelectorAll('button')].entries())
      b.addEventListener('click', () => {
        this.onlyFavs = i === 1;
        this.draw();
        this.list.scrollTop = 0;
      });
  }

  render(games: GameRecord[], wide: boolean) {
    this.games = games;
    this.wide = wide;
    this.draw();
  }

  private eligible(g: GameRecord) {
    return !this.deps.inProgress(g) && g.moves.length > 0;
  }

  private shown(): GameRecord[] {
    if (!this.onlyFavs) return this.games.slice(0, RECENT);
    const favs = loadFavs();
    return this.games.filter((g) => isFav(g.id, favs));
  }

  private paintFilter() {
    const favs = loadFavs();
    const [all, fav] = this.filter.querySelectorAll('button');
    fav.textContent = `Favoritas (${this.games.filter((g) => isFav(g.id, favs)).length})`;
    all.setAttribute('aria-pressed', String(!this.onlyFavs));
    fav.setAttribute('aria-pressed', String(this.onlyFavs));
  }

  private draw() {
    const scroll = this.list.scrollTop;
    this.paintFilter();
    const shown = this.shown();
    if (this.wide && !shown.some((g) => g.id === this.selected && this.eligible(g)))
      this.selected = shown.find((g) => this.eligible(g))?.id ?? null;
    this.list.replaceChildren(...shown.map((g) => this.row(g)));
    if (!shown.length) {
      const text = !this.onlyFavs
        ? 'Aún no hay partidas.'
        : 'Aún no tienes favoritas. Toca la estrella de una partida para guardarla aquí.';
      this.list.append(el('li', 'game-empty', text));
    }
    this.list.scrollTop = scroll;
    this.drawDetail();
  }

  /** Marcaron o quitaron una favorita: aquí o en cualquier otro sitio. */
  favChanged(id: string) {
    this.paintFilter();
    if (!this.onlyFavs) return;
    const rows = [...this.list.querySelectorAll('li.game-item')];
    const at = rows.findIndex((li) => li.querySelector<HTMLElement>('[data-id]')?.dataset.id === id);
    // Si la estrella que se tocó va a desaparecer, el foco no se pierde.
    const focused = document.activeElement as HTMLElement | null;
    const hadFocus = focused?.dataset.fav === id && (this.list.contains(focused) || this.detail.contains(focused));
    this.draw();
    if (!hadFocus) return;
    const stars = this.list.querySelectorAll<HTMLElement>('.star');
    const next = stars[Math.min(Math.max(at, 0), stars.length - 1)];
    (next ?? this.filter.querySelectorAll('button')[1]).focus();
  }

  private row(g: GameRecord): HTMLLIElement {
    const inProgress = this.deps.inProgress(g);
    const li = el('li', 'game-item') as HTMLLIElement;
    const btn = el('button', 'game-row') as HTMLButtonElement;
    btn.type = 'button';
    btn.dataset.id = g.id;
    const local = g.mode === 'local';
    const color = local ? (this.wide ? 'En este dispositivo' : 'En este teléfono') : colorLabel(g);
    const moves = el('span', 'gr-moves', String(moveCount(g)));
    moves.toggleAttribute('data-one', moveCount(g) === 1);
    const sub = el('span', 'gr-sub');
    sub.append(el('span', 'gr-meta', `${shortDate(g.startedAt)} · ${color}${this.deps.tags(g)}`), moves);
    btn.append(chip(g, inProgress), el('span', 'gr-rival', rivalLabel(g)), sub);
    btn.disabled = !this.eligible(g);
    btn.title = inProgress ? 'Termina la partida para ver su resumen' : this.wide ? 'Ver la partida' : 'Ver resumen';
    if (this.wide && g.id === this.selected) btn.setAttribute('aria-current', 'true');
    btn.onclick = () => {
      if (!this.wide) return this.deps.openSummary(g);
      this.selected = g.id;
      this.list.querySelectorAll('.game-row').forEach((b) => b.removeAttribute('aria-current'));
      btn.setAttribute('aria-current', 'true');
      this.drawDetail();
    };
    li.append(btn, inProgress ? el('span', 'star-gap') : starButton(g.id, this.deps.favToggled));
    return li;
  }

  /** La partida elegida, a la derecha (solo en PC). */
  private drawDetail() {
    if (this.board) this.deps.dropBoard(this.board);
    this.board = null;
    const g = this.wide ? this.games.find((x) => x.id === this.selected) : undefined;
    if (!this.wide) return this.detail.replaceChildren();
    if (!g || !this.shown().includes(g)) {
      const why = this.games.length ? 'Elige una partida de la lista.' : 'Aquí verás cómo acabó cada partida que juegues.';
      return this.detail.replaceChildren(el('p', 'gd-empty', why));
    }
    const me = g.playerColor;
    const local = g.mode === 'local';
    const head = el('div', 'gd-head');
    const titles = el('div', 'gd-titles');
    const sub = local
      ? `${rivalLabel(g)} · ${shortDate(g.startedAt)} · en este dispositivo`
      : `${rivalLabel(g)} · ${shortDate(g.startedAt)} · jugaste con ${colorLabel(g).toLowerCase()}`;
    titles.append(el('h3', '', this.deps.resultText(g)), el('p', 'meta', sub + this.deps.tags(g)));
    head.append(titles, starButton(g.id, this.deps.favToggled));

    const accuracy = reviewGame(g, me).accuracy; // la misma que enseña el resumen
    const tiles = el('dl', 'gd-tiles');
    for (const [label, value] of [
      ['Resultado', resultWord(g, false).word],
      [local ? 'Precisión blancas' : 'Precisión', accuracy === null ? '—' : `${accuracy} %`],
      ['Jugadas', String(moveCount(g))],
      local ? ['Partida', 'Dos personas'] : ['Rival', rivalShort(g)],
    ]) {
      const t = el('div', 'stat');
      t.append(el('dt', '', label), el('dd', '', value));
      tiles.append(t);
    }

    const frame = el('div', 'gd-frame');
    const holder = el('div', 'gd-board');
    frame.append(holder);
    const actions = el('div', 'actions');
    const summary = el('button', 'ghost', 'Ver resumen') as HTMLButtonElement;
    summary.type = 'button';
    summary.onclick = () => this.deps.openSummary(g);
    const review = el('button', '', 'Repasar') as HTMLButtonElement;
    review.type = 'button';
    review.onclick = () => this.deps.review(g);
    actions.append(summary, review);
    this.detail.replaceChildren(head, tiles, frame, actions);

    this.board = new Board(holder, () => undefined);
    this.deps.styleBoard(this.board);
    const end = finalPosition(g);
    this.board.render({ squares: end.squares, orientation: me, lastMove: end.last, check: end.check, movable: null });
    holder.firstElementChild?.setAttribute('aria-label', 'Posición final de la partida');
  }
}

// --- Últimas partidas (inicio en PC) ----------------------------------------------

/** Como mucho; en pantalla quedan las que quepan enteras. */
const LATEST = 8;

export function renderLatest(list: HTMLElement, games: GameRecord[], deps: ListDeps) {
  const latest = games.filter((g) => !deps.inProgress(g) && g.moves.length > 0).slice(0, LATEST);
  const layer = latest.length ? deps.boardLayer() : '';
  list.replaceChildren(
    ...latest.map((g) => {
      const li = el('li', 'latest-item');
      const btn = el('button', 'latest-row') as HTMLButtonElement;
      btn.type = 'button';
      btn.title = 'Ver resumen';
      const art = el('span', 'latest-art');
      art.innerHTML = miniBoard(g, layer); // SVG generado aquí
      const text = el('span', 'latest-text');
      const line = el('span', 'latest-line');
      line.append(chip(g, false), el('strong', '', rivalLabel(g)));
      const n = moveCount(g);
      const who = g.mode === 'local' ? 'En este dispositivo' : colorLabel(g);
      text.append(line, el('small', '', `${shortDate(g.startedAt)} · ${n} ${n === 1 ? 'jugada' : 'jugadas'} · ${who}`));
      btn.append(art, text);
      btn.onclick = () => deps.openSummary(g);
      li.append(btn, starButton(g.id, deps.favToggled));
      return li;
    }),
  );
  if (!latest.length)
    list.append(el('li', 'game-empty', 'Aquí saldrán tus partidas cuando las termines. Contra la IA, tú eliges el nivel.'));
  fitLatest(list);
}

/** Deja a la vista las filas que quepan enteras, sin desplazar la página. */
export function fitLatest(list: HTMLElement) {
  const rows = [...list.querySelectorAll<HTMLElement>('.latest-item')];
  for (const li of rows) li.hidden = false;
  const limit = list.getBoundingClientRect().bottom + 1;
  const over = rows.filter((li, i) => i > 0 && li.getBoundingClientRect().bottom > limit);
  for (const li of over) li.hidden = true;
}
