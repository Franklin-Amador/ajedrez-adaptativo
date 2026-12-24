// Tablero SVG escalable con entrada táctil y de ratón: tocar-tocar o
// arrastrar. No conoce las reglas: recibe las jugadas legales ya calculadas.

import type { Color } from './types';
import { pieceSvg, type PieceType } from './pieces';

const NS = 'http://www.w3.org/2000/svg';
const FILES = 'abcdefgh';

export interface BoardPiece {
  type: PieceType;
  color: Color;
}

export interface BoardState {
  /** board[0] es la fila 8, igual que chess.js board(). */
  squares: (BoardPiece | null)[][];
  orientation: Color;
  lastMove?: [string, string];
  check?: string;
  /** Bando que se dibuja girado 180°, para quien está sentado enfrente. */
  rotated?: Color;
  /** Marca de calidad sobre una casilla (por ejemplo "??" en tu última jugada). */
  badge?: { square: string; symbol: string; kind: string };
  /** Jugadas permitidas ahora (origen -> destinos); null = no se puede mover. */
  movable: Map<string, string[]> | null;
  /** Aros sobre casillas (entrenador de amenazas). */
  rings?: { square: string; kind: MarkKind }[];
  /** Equis sobre casillas: el rey no puede ir (entrenador de remate). */
  crosses?: string[];
  /** Flechas de una casilla a otra. */
  arrows?: { from: string; to: string; kind: MarkKind }[];
  /** Si está, tocar una casilla la señala en vez de mover. */
  onTap?: (square: string) => void;
}

/** Color de un aro o flecha: señalado, bien, mal o de más. */
export type MarkKind = 'mark' | 'ok' | 'bad' | 'off';

export class Board {
  private svg: SVGSVGElement;
  private layerSquares: SVGGElement;
  private layerMarks: SVGGElement;
  private layerPieces: SVGGElement;
  private layerHints: SVGGElement;
  private layerBadge: SVGGElement;
  private layerRings: SVGGElement;
  private state: BoardState | null = null;
  private selected: string | null = null;
  private drag: { from: string; el: SVGElement; moved: boolean; pointerId: number } | null = null;
  /** Casilla donde se soltó una pieza arrastrada: esa jugada no se anima. */
  private dropped: string | null = null;
  private checkKey = '';
  /** Posición dibujada; si no cambia, las piezas no se redibujan (ni se corta una animación). */
  private piecesKey = '';
  private layerTexture: SVGGElement;
  private layerCoords: SVGGElement;

  constructor(
    container: HTMLElement,
    private onMove: (from: string, to: string) => void,
  ) {
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('viewBox', '0 0 800 800');
    this.svg.classList.add('board');
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', 'Tablero de ajedrez');
    this.layerSquares = this.layer();
    this.layerTexture = this.layer();
    this.layerTexture.style.pointerEvents = 'none';
    this.layerCoords = this.layer(); // encima de los tableros pintados
    this.layerMarks = this.layer();
    this.layerPieces = this.layer();
    this.layerHints = this.layer();
    this.layerRings = this.layer();
    this.layerRings.style.pointerEvents = 'none';
    this.layerBadge = this.layer();
    this.layerBadge.style.pointerEvents = 'none';
    container.appendChild(this.svg);
    this.drawSquares('w');
    this.svg.addEventListener('pointerdown', (e) => this.onDown(e));
    this.svg.addEventListener('pointermove', (e) => this.onDrag(e));
    this.svg.addEventListener('pointerup', (e) => this.onUp(e));
    this.svg.addEventListener('pointercancel', () => this.cancelDrag());
  }

  private layer() {
    const g = document.createElementNS(NS, 'g');
    this.svg.appendChild(g);
    return g;
  }

  /** Esquina superior izquierda de una casilla según la orientación. */
  private xy(sq: string, orientation: Color): [number, number] {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]) - 1;
    return orientation === 'w' ? [f * 100, (7 - r) * 100] : [(7 - f) * 100, r * 100];
  }

  private squareAt(x: number, y: number): string | null {
    if (!this.state || x < 0 || y < 0 || x >= 800 || y >= 800) return null;
    const c = Math.floor(x / 100);
    const r = Math.floor(y / 100);
    return this.state.orientation === 'w' ? FILES[c] + (8 - r) : FILES[7 - c] + (r + 1);
  }

  private drawSquares(orientation: Color) {
    let html = '';
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = FILES[f] + (r + 1);
        const [x, y] = this.xy(sq, orientation);
        const cls = (f + r) % 2 === 0 ? 'sq dark' : 'sq light';
        html += `<rect class="${cls}" x="${x}" y="${y}" width="100" height="100"/>`;
      }
    }
    this.layerSquares.innerHTML = html;
    // Coordenadas en el borde, dentro de las casillas.
    html = '';
    for (let i = 0; i < 8; i++) {
      const file = orientation === 'w' ? FILES[i] : FILES[7 - i];
      const rank = orientation === 'w' ? 8 - i : i + 1;
      // La esquina inferior izquierda siempre es oscura y la superior izquierda, clara.
      html += `<text class="coord ${i % 2 ? 'on-light' : 'on-dark'}" x="${i * 100 + 92}" y="793" text-anchor="end">${file}</text>`;
      html += `<text class="coord ${i % 2 ? 'on-dark' : 'on-light'}" x="5" y="${i * 100 + 20}">${rank}</text>`;
    }
    this.layerCoords.innerHTML = html;
  }

  /** Textura sobre las casillas, tablero pintado entero (`art`) o ninguno. */
  setTexture(href: string | null, art = false) {
    this.svg.classList.toggle('painted', !!href && art);
    this.layerTexture.innerHTML = href
      ? art
        ? `<image href="${href}" width="800" height="800"/>`
        : `<image href="${href}" width="800" height="800" preserveAspectRatio="none" opacity="0.55" style="mix-blend-mode: multiply"/>`
      : '';
  }

  render(state: BoardState) {
    const prev = this.state;
    const flipped = prev?.orientation !== state.orientation;
    this.state = state;
    if (flipped) this.drawSquares(state.orientation);
    if (this.selected && !state.movable?.has(this.selected)) this.selected = null;
    // Un arrastre a medias deja la pieza fuera de su sitio: hay que redibujar.
    if (this.cancelDrag()) this.piecesKey = '';
    this.drawMarks();
    const key = this.keyOf(state);
    const moved = key !== this.piecesKey;
    if (moved) this.drawPieces();
    this.drawHints();
    this.drawRings();
    this.drawBadge();
    if (prev && !flipped && moved) this.animate(prev, state);
    this.dropped = null;
  }

  /**
   * Si el estado nuevo es el anterior más la última jugada, la pieza se desliza
   * desde su origen (y la torre, si es un enroque) y la capturada se desvanece.
   */
  private animate(prev: BoardState, next: BoardState) {
    const mv = next.lastMove;
    if (!mv || (prev.lastMove && prev.lastMove[0] === mv[0] && prev.lastMove[1] === mv[1])) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const [from, to] = mv;
    const at = (st: BoardState, sq: string) => st.squares[8 - Number(sq[1])][FILES.indexOf(sq[0])];
    const moving = at(prev, from);
    // Solo jugadas hacia delante: el origen tenía la pieza y ahora está vacío.
    if (!moving || at(next, from) || !at(next, to)) return;
    const captured = at(prev, to) ?? (moving.type === 'p' && from[0] !== to[0] ? at(prev, to[0] + from[1]) : null);
    if (captured) {
      const sq = at(prev, to) ? to : to[0] + from[1];
      const [x, y] = this.xy(sq, next.orientation);
      const ghost = document.createElementNS(NS, 'svg');
      ghost.setAttribute('class', 'pc captured');
      for (const [k, v] of [['x', x], ['y', y], ['width', 100], ['height', 100]]) ghost.setAttribute(String(k), String(v));
      ghost.setAttribute('viewBox', '0 0 100 100');
      ghost.innerHTML = this.piece(captured);
      this.layerPieces.prepend(ghost);
      ghost.addEventListener('animationend', () => ghost.remove());
    }
    if (this.dropped !== to) this.slide(to, from, next.orientation);
    // Enroque: la torre también se mueve.
    if (moving.type === 'k' && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2) {
      const kingSide = to[0] === 'g';
      const rank = from[1];
      this.slide((kingSide ? 'f' : 'd') + rank, (kingSide ? 'h' : 'a') + rank, next.orientation);
    }
  }

  private slide(sq: string, fromSq: string, orientation: Color) {
    const el = this.layerPieces.querySelector<SVGElement>(`[data-sq="${sq}"]`);
    if (!el) return;
    const [x0, y0] = this.xy(fromSq, orientation);
    const [x1, y1] = this.xy(sq, orientation);
    const start = performance.now();
    const ms = 180;
    const step = (t: number) => {
      if (!el.isConnected || el.classList.contains('dragging')) return;
      const k = Math.min(1, Math.max(0, (t - start) / ms));
      const e = 1 - (1 - k) ** 3; // sale rápido y frena al llegar
      el.setAttribute('x', String(x0 + (x1 - x0) * e));
      el.setAttribute('y', String(y0 + (y1 - y0) * e));
      if (k < 1) requestAnimationFrame(step);
    };
    el.setAttribute('x', String(x0));
    el.setAttribute('y', String(y0));
    requestAnimationFrame(step);
  }

  private drawRings() {
    const s = this.state!;
    const center = (sq: string) => this.xy(sq, s.orientation).map((v) => v + 50);
    let html = '';
    for (const square of s.crosses ?? []) {
      const [x, y] = center(square);
      const d = `M${x - 24} ${y - 24}l48 48M${x + 24} ${y - 24}l-48 48`;
      html += `<g class="cross"><path class="edge" d="${d}"/><path d="${d}"/></g>`;
    }
    for (const { square, kind } of s.rings ?? []) {
      const [x, y] = center(square);
      html += `<g class="ring ${kind}"><circle class="edge" cx="${x}" cy="${y}" r="43"/><circle cx="${x}" cy="${y}" r="43"/></g>`;
    }
    for (const { from, to, kind } of s.arrows ?? []) {
      const [x1, y1] = center(from);
      const [x2, y2] = center(to);
      const d = Math.hypot(x2 - x1, y2 - y1);
      if (!d) continue;
      const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
      const [tx, ty] = [x2 - ux * 20, y2 - uy * 20]; // punta, sin tapar del todo la pieza
      const [bx, by] = [tx - ux * 40, ty - uy * 40];
      html +=
        `<g class="arrow ${kind}"><path d="M${x1 + ux * 28} ${y1 + uy * 28}L${bx} ${by}"/>` +
        `<path class="tip" d="M${tx} ${ty}L${bx - uy * 24} ${by + ux * 24}L${bx + uy * 24} ${by - ux * 24}z"/></g>`;
    }
    this.layerRings.innerHTML = html;
  }

  private badgeKey = '';

  private drawBadge() {
    const b = this.state!.badge;
    // Solo se redibuja si cambia, para que la animación de entrada no se repita.
    const key = b ? `${b.square}|${b.symbol}|${this.state!.orientation}` : '';
    if (key === this.badgeKey) return;
    this.badgeKey = key;
    if (!b) {
      this.layerBadge.innerHTML = '';
      return;
    }
    const [x, y] = this.xy(b.square, this.state!.orientation);
    // Esquina superior derecha de la casilla, siempre dentro del tablero.
    this.layerBadge.innerHTML =
      `<g class="badge ${b.kind}"><circle cx="${x + 80}" cy="${y + 20}" r="19"/>` +
      `<text x="${x + 80}" y="${y + 27}" text-anchor="middle">${b.symbol}</text></g>`;
  }

  private drawMarks() {
    const s = this.state!;
    let html = '';
    const mark = (sq: string, cls: string) => {
      const [x, y] = this.xy(sq, s.orientation);
      html += `<rect class="${cls}" x="${x}" y="${y}" width="100" height="100"/>`;
    };
    if (s.lastMove) s.lastMove.forEach((sq) => mark(sq, 'mark last'));
    if (this.selected) mark(this.selected, 'mark selected');
    // El destello del jaque solo cuando aparece, no en cada redibujado.
    const checkKey = s.check ? `${s.check}|${s.lastMove?.join('')}` : '';
    if (s.check) {
      const [x, y] = this.xy(s.check, s.orientation);
      const flash = checkKey !== this.checkKey ? ' flash' : '';
      html += `<circle class="mark check${flash}" cx="${x + 50}" cy="${y + 50}" r="48"/>`;
    }
    this.checkKey = checkKey;
    this.layerMarks.innerHTML = html;
  }

  private keyOf(s: BoardState) {
    return s.orientation + (s.rotated ?? '') + JSON.stringify(s.squares);
  }

  private piece(p: BoardPiece): string {
    const svg = pieceSvg(p.type, p.color);
    return p.color === this.state!.rotated ? `<g transform="rotate(180 50 50)">${svg}</g>` : svg;
  }

  private drawPieces() {
    const s = this.state!;
    this.piecesKey = this.keyOf(s);
    let html = '';
    s.squares.forEach((row, ri) =>
      row.forEach((p, fi) => {
        if (!p) return;
        const sq = FILES[fi] + (8 - ri);
        const [x, y] = this.xy(sq, s.orientation);
        html += `<svg class="pc" data-sq="${sq}" x="${x}" y="${y}" width="100" height="100" viewBox="0 0 100 100">${this.piece(p)}</svg>`;
      }),
    );
    this.layerPieces.innerHTML = html;
  }

  private drawHints() {
    const s = this.state!;
    let html = '';
    const targets = this.selected ? s.movable?.get(this.selected) ?? [] : [];
    for (const to of targets) {
      const [x, y] = this.xy(to, s.orientation);
      const occupied = this.pieceAt(to) !== null;
      const on = (FILES.indexOf(to[0]) + Number(to[1])) % 2 ? 'on-dark' : 'on-light'; // a1 es oscura
      html += occupied
        ? `<circle class="hint capture ${on}" cx="${x + 50}" cy="${y + 50}" r="44"/>`
        : `<circle class="hint ${on}" cx="${x + 50}" cy="${y + 50}" r="14"/>`;
    }
    this.layerHints.innerHTML = html;
  }

  private pieceAt(sq: string): BoardPiece | null {
    const f = FILES.indexOf(sq[0]);
    const r = 8 - Number(sq[1]);
    return this.state?.squares[r]?.[f] ?? null;
  }

  private toBoard(e: PointerEvent): [number, number] {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM()!.inverse());
    return [pt.x, pt.y];
  }

  private select(sq: string | null) {
    this.selected = sq;
    this.drawMarks();
    this.drawHints();
  }

  private tryMove(from: string, to: string): boolean {
    if (!this.state?.movable?.get(from)?.includes(to)) return false;
    this.select(null);
    this.onMove(from, to);
    return true;
  }

  private onDown(e: PointerEvent) {
    if (this.state?.onTap && e.button <= 0) {
      const at = this.squareAt(...this.toBoard(e));
      if (at) this.state.onTap(at);
      return;
    }
    if (!this.state?.movable || e.button > 0) return;
    const sq = this.squareAt(...this.toBoard(e));
    if (!sq) return;
    // Segundo toque: mover a la casilla destino.
    if (this.selected && this.selected !== sq && this.tryMove(this.selected, sq)) return;
    if (this.state.movable.has(sq)) {
      e.preventDefault();
      this.select(sq);
      const el = this.layerPieces.querySelector<SVGElement>(`[data-sq="${sq}"]`);
      if (el) {
        this.svg.setPointerCapture(e.pointerId);
        this.drag = { from: sq, el, moved: false, pointerId: e.pointerId };
        el.classList.add('dragging');
        this.layerPieces.appendChild(el); // encima del resto
      }
    } else {
      this.select(null);
    }
  }

  private onDrag(e: PointerEvent) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const [x, y] = this.toBoard(e);
    this.drag.moved = true;
    this.drag.el.setAttribute('x', String(x - 50));
    this.drag.el.setAttribute('y', String(y - 50));
  }

  private onUp(e: PointerEvent) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const { from, moved } = this.drag;
    const to = this.squareAt(...this.toBoard(e));
    this.cancelDrag();
    if (moved && to && to !== from) {
      this.dropped = to;
      if (this.tryMove(from, to)) return;
      this.dropped = null;
    }
    // Soltó en el sitio o en una casilla ilegal: la pieza vuelve, queda seleccionada.
    this.drawPieces();
  }

  /** Fuerza a redibujar las piezas (por ejemplo, al cambiar de juego de piezas). */
  invalidate() {
    this.piecesKey = '';
  }

  /** Termina un arrastre; devuelve si había uno en curso. */
  private cancelDrag(): boolean {
    if (!this.drag) return false;
    this.drag.el.classList.remove('dragging');
    if (this.svg.hasPointerCapture(this.drag.pointerId)) this.svg.releasePointerCapture(this.drag.pointerId);
    this.drag = null;
    return true;
  }
}
