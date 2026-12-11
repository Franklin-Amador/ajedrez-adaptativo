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
  /** Marca de calidad sobre una casilla (por ejemplo "??" en tu última jugada). */
  badge?: { square: string; symbol: string; kind: string };
  /** Jugadas permitidas ahora (origen -> destinos); null = no se puede mover. */
  movable: Map<string, string[]> | null;
}

export class Board {
  private svg: SVGSVGElement;
  private layerSquares: SVGGElement;
  private layerMarks: SVGGElement;
  private layerPieces: SVGGElement;
  private layerHints: SVGGElement;
  private layerBadge: SVGGElement;
  private state: BoardState | null = null;
  private selected: string | null = null;
  private drag: { from: string; el: SVGElement; moved: boolean; pointerId: number } | null = null;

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
    this.layerMarks = this.layer();
    this.layerPieces = this.layer();
    this.layerHints = this.layer();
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
    // Coordenadas en el borde, dentro de las casillas.
    for (let i = 0; i < 8; i++) {
      const file = orientation === 'w' ? FILES[i] : FILES[7 - i];
      const rank = orientation === 'w' ? 8 - i : i + 1;
      // La esquina inferior izquierda siempre es oscura y la superior izquierda, clara.
      html += `<text class="coord ${i % 2 ? 'on-light' : 'on-dark'}" x="${i * 100 + 92}" y="793" text-anchor="end">${file}</text>`;
      html += `<text class="coord ${i % 2 ? 'on-dark' : 'on-light'}" x="5" y="${i * 100 + 20}">${rank}</text>`;
    }
    this.layerSquares.innerHTML = html;
  }

  render(state: BoardState) {
    const flipped = this.state?.orientation !== state.orientation;
    this.state = state;
    if (flipped) this.drawSquares(state.orientation);
    if (this.selected && !state.movable?.has(this.selected)) this.selected = null;
    this.cancelDrag();
    this.drawMarks();
    this.drawPieces();
    this.drawHints();
    this.drawBadge();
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
    if (s.check) {
      const [x, y] = this.xy(s.check, s.orientation);
      html += `<circle class="mark check" cx="${x + 50}" cy="${y + 50}" r="48"/>`;
    }
    this.layerMarks.innerHTML = html;
  }

  private drawPieces() {
    const s = this.state!;
    let html = '';
    s.squares.forEach((row, ri) =>
      row.forEach((p, fi) => {
        if (!p) return;
        const sq = FILES[fi] + (8 - ri);
        const [x, y] = this.xy(sq, s.orientation);
        html += `<svg class="pc" data-sq="${sq}" x="${x}" y="${y}" width="100" height="100" viewBox="0 0 100 100">${pieceSvg(p.type, p.color)}</svg>`;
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
      html += occupied
        ? `<circle class="hint capture" cx="${x + 50}" cy="${y + 50}" r="44"/>`
        : `<circle class="hint" cx="${x + 50}" cy="${y + 50}" r="14"/>`;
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
    if (moved && to && to !== from && this.tryMove(from, to)) return;
    // Soltó en el sitio o en una casilla ilegal: la pieza vuelve, queda seleccionada.
    this.drawPieces();
  }

  private cancelDrag() {
    if (!this.drag) return;
    this.drag.el.classList.remove('dragging');
    if (this.svg.hasPointerCapture(this.drag.pointerId)) this.svg.releasePointerCapture(this.drag.pointerId);
    this.drag = null;
  }
}
