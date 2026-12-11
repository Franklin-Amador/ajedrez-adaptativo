import './style.css';
import { Chess } from 'chess.js';
import { Board, type BoardState } from './board';
import { Engine } from './engine';
import { Game } from './game';
import { pieceIcon, type PieceType } from './pieces';
import { fmtMove, reviewGame, uciToSan, type GameReview, type Moment } from './review';
import { classify, QUALITY_INFO, QUALITY_ORDER, type MoveQuality } from './score';
import { computeStats } from './stats';
import { explainMove, TACTIC_LABEL } from './tactics';
import { allGames, exportJson, exportPgn, getGame } from './storage';
import type { Color, GameRecord, MoveRecord } from './types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const el = {
  status: $('status'),
  meta: $('meta'),
  turnDot: $('turn-dot'),
  moves: $<HTMLOListElement>('moves'),
  dlgNew: $<HTMLDialogElement>('dlg-new'),
  dlgPromo: $<HTMLDialogElement>('dlg-promo'),
  dlgHistory: $<HTMLDialogElement>('dlg-history'),
  dlgSummary: $<HTMLDialogElement>('dlg-summary'),
  level: $<HTMLInputElement>('level'),
  levelOut: $<HTMLOutputElement>('level-out'),
  promo: $('promo-choices'),
  stats: $('stats'),
  gameList: $<HTMLUListElement>('game-list'),
  resign: $<HTMLButtonElement>('btn-resign'),
  summaryBtn: $<HTMLButtonElement>('btn-summary'),
  showQuality: $<HTMLInputElement>('opt-quality'),
  reviewBar: $('review-bar'),
  reviewPos: $('review-pos'),
  reviewNote: $('review-note'),
  reviewWhy: $('review-why'),
  gameActions: $('game-actions'),
  summaryBody: $('summary-body'),
  summaryTitle: $('summary-title'),
};

const CURRENT_KEY = 'ajedrez.currentGame';
const PREFS_KEY = 'ajedrez.prefs';

const engine = new Engine();
const board = new Board($('board'), onBoardMove);
let game: Game | null = null;
let orientation: Color = 'w';
/** Repaso de una partida: posición tras `index` jugadas (0 = inicial). */
let review: { rec: GameRecord; index: number } | null = null;
let summaryShownFor: string | null = null;
let summaryRec: GameRecord | null = null;

const TERMINATION_TEXT: Record<string, string> = {
  checkmate: 'por jaque mate',
  stalemate: 'por ahogado',
  repetition: 'por triple repetición',
  insufficient: 'por material insuficiente',
  'fifty-moves': 'por la regla de 50 jugadas',
  resign: 'por abandono',
};

// --- Preferencias ------------------------------------------------------------

interface Prefs {
  level?: number;
  color?: string;
  showQuality?: boolean;
}

function readPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function writePrefs(patch: Prefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
}

el.showQuality.checked = readPrefs().showQuality ?? true;
el.showQuality.addEventListener('change', () => {
  writePrefs({ showQuality: el.showQuality.checked });
  render();
});

// --- Dibujo ------------------------------------------------------------------

function boardSquares(c: Chess): BoardState['squares'] {
  return c.board().map((row) => row.map((p) => (p ? { type: p.type as PieceType, color: p.color } : null)));
}

function checkSquare(c: Chess): string | undefined {
  return c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : undefined;
}

function badgeFor(m: MoveRecord | undefined): BoardState['badge'] {
  if (!m || m.by !== 'player') return undefined;
  const q = classify(m);
  if (!q) return undefined;
  return { square: m.uci.slice(2, 4), symbol: QUALITY_INFO[q].symbol, kind: q };
}

function render() {
  if (review) return renderReview();
  el.reviewBar.hidden = true;
  el.gameActions.hidden = false;
  if (!game) {
    board.render({ squares: Array.from({ length: 8 }, () => Array(8).fill(null)), orientation, movable: null });
    return;
  }
  const c = game.chess;
  const moves = game.record.moves;
  const last = moves.at(-1);
  // La marca se queda sobre tu última jugada hasta la siguiente, salvo que la
  // IA haya capturado justo en esa casilla.
  const lastMine = [...moves].reverse().find((m) => m.by === 'player');
  const captured = last && lastMine && last !== lastMine && last.uci.slice(2, 4) === lastMine.uci.slice(2, 4);
  const showBadge = el.showQuality.checked && lastMine && !captured;
  board.render({
    squares: boardSquares(c),
    orientation,
    lastMove: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined,
    check: checkSquare(c),
    movable: game.movable(),
    badge: showBadge ? badgeFor(lastMine) : undefined,
  });
  renderStatus();
  renderMoves(moves, el.showQuality.checked || game.isOver);
}

function renderStatus() {
  if (!game || review) return;
  const r = game.record;
  el.turnDot.className = `dot ${game.chess.turn() === 'w' ? 'w' : 'b'}`;
  el.meta.textContent = `Juegas con ${r.playerColor === 'w' ? 'blancas' : 'negras'} · IA nivel ${r.aiLevel}`;
  el.resign.disabled = game.isOver;
  el.summaryBtn.hidden = !game.isOver;
  if (game.isOver) {
    el.status.textContent = resultText(r);
  } else if (game.thinking) {
    el.status.textContent = 'La IA está pensando…';
  } else {
    el.status.textContent = game.chess.inCheck() ? 'Tu turno — ¡jaque!' : 'Tu turno';
  }
}

function resultText(r: GameRecord): string {
  if (r.result === '*') return r.termination === 'abandoned' ? 'Partida abandonada' : 'Partida sin terminar';
  const won = (r.result === '1-0' && r.playerColor === 'w') || (r.result === '0-1' && r.playerColor === 'b');
  const head = r.result === '1/2-1/2' ? 'Tablas' : won ? 'Ganaste' : 'Ganó la IA';
  return `${head} ${TERMINATION_TEXT[r.termination] ?? ''}`.trim();
}

/** Lista de jugadas; `current` resalta una (repaso) y la hace clicable. */
function renderMoves(moves: MoveRecord[], withQuality: boolean, current?: number) {
  el.moves.replaceChildren();
  for (let i = 0; i < moves.length; i += 2) {
    const li = document.createElement('li');
    for (const j of [i, i + 1]) {
      const m = moves[j];
      if (!m) continue;
      const span = document.createElement('span');
      span.textContent = m.san;
      if (m.by === 'player') span.classList.add('mine');
      const q = withQuality && m.by === 'player' ? classify(m) : undefined;
      if (q && q !== 'good') {
        const sym = document.createElement('b');
        sym.className = `q ${q}`;
        sym.textContent = QUALITY_INFO[q].symbol;
        sym.title = QUALITY_INFO[q].label;
        span.appendChild(sym);
      }
      if (current !== undefined) {
        span.classList.add('jump');
        span.onclick = () => goTo(j + 1);
        if (j === current - 1) span.classList.add('current');
      }
      li.appendChild(span);
    }
    el.moves.appendChild(li);
  }
  const cur = el.moves.querySelector('.current');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
  else el.moves.scrollTop = el.moves.scrollHeight;
}

// --- Repaso ------------------------------------------------------------------

function startReview(rec: GameRecord, index = rec.moves.length) {
  review = { rec, index };
  orientation = rec.playerColor;
  render();
}

function goTo(index: number) {
  if (!review) return;
  review.index = Math.max(0, Math.min(review.rec.moves.length, index));
  render();
}

function exitReview() {
  review = null;
  if (game) orientation = game.playerColor;
  render();
}

function renderReview() {
  const { rec, index } = review!;
  const c = new Chess();
  for (const m of rec.moves.slice(0, index)) c.move(m.san);
  const m = rec.moves[index - 1];
  board.render({
    squares: boardSquares(c),
    orientation,
    lastMove: m ? [m.uci.slice(0, 2), m.uci.slice(2, 4)] : undefined,
    check: checkSquare(c),
    movable: null,
    badge: badgeFor(m),
  });
  el.reviewBar.hidden = false;
  el.gameActions.hidden = true;
  el.summaryBtn.hidden = true;
  el.turnDot.className = `dot ${c.turn()}`;
  el.status.textContent = 'Repaso';
  el.meta.textContent = resultText(rec);
  el.reviewPos.textContent = `${index} / ${rec.moves.length}`;
  el.reviewNote.textContent = m ? describeMove(m) : 'Posición inicial';
  const q = m && m.by === 'player' ? classify(m) : undefined;
  const why = q === 'mistake' || q === 'blunder' || q === 'inaccuracy' ? explainMove(rec.moves, index - 1)?.text : undefined;
  el.reviewWhy.textContent = why ?? '';
  el.reviewWhy.hidden = !why;
  renderMoves(rec.moves, true, index);
}

function describeMove(m: MoveRecord): string {
  const num = `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '...'} ${m.san}`;
  if (m.by !== 'player') return `${num} (IA)`;
  const q = classify(m);
  if (!q) return `${num} · sin analizar`;
  let text = `${num} · ${QUALITY_INFO[q].label}`;
  if (q !== 'best' && q !== 'brilliant' && m.bestUci) {
    const best = uciToSan(m.fenBefore, m.bestUci);
    if (best) text += ` — mejor era ${best}`;
  }
  return text;
}

$('rv-first').addEventListener('click', () => goTo(0));
$('rv-prev').addEventListener('click', () => goTo((review?.index ?? 0) - 1));
$('rv-next').addEventListener('click', () => goTo((review?.index ?? 0) + 1));
$('rv-last').addEventListener('click', () => goTo(Infinity));
$('rv-exit').addEventListener('click', exitReview);
document.addEventListener('keydown', (e) => {
  if (!review || document.querySelector('dialog[open]')) return;
  if (e.key === 'ArrowLeft') goTo(review.index - 1);
  else if (e.key === 'ArrowRight') goTo(review.index + 1);
  else if (e.key === 'Escape') exitReview();
});

// --- Resumen de la partida ---------------------------------------------------

/** Curva de evaluación como SVG. Escala no lineal: los detalles cerca del 0 importan más. */
function chartSvg(rv: GameReview): string {
  const W = 300;
  const H = 100;
  const n = rv.curve.length;
  if (!n) return '';
  const y = (cp: number) => H / 2 - (H / 2 - 4) * (2 / (1 + Math.exp(-0.004 * cp)) - 1);
  const x = (i: number) => (n === 1 ? W : (i / (n - 1)) * W);
  const pts = rv.curve.map((cp, i) => `${x(i).toFixed(1)},${y(cp ?? 0).toFixed(1)}`);
  const area = `0,${H / 2} ${pts.join(' ')} ${W},${H / 2}`;
  const dots = rv.worst
    .map((mo) => `<circle class="dot-${mo.quality}" cx="${x(mo.index).toFixed(1)}" cy="${y(rv.curve[mo.index] ?? 0).toFixed(1)}" r="4"/>`)
    .join('');
  return (
    `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Evaluación a lo largo de la partida">` +
    `<rect class="chart-bg" width="${W}" height="${H}"/>` +
    `<polygon class="chart-area" points="${area}"/>` +
    `<line class="chart-mid" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}"/>` +
    `<polyline class="chart-line" points="${pts.join(' ')}"/>${dots}</svg>` +
    '<p class="chart-legend"><span>Arriba: vas ganando</span><span>Abajo: va ganando la IA</span></p>'
  );
}

function momentButton(mo: Moment, rec: GameRecord): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `moment ${mo.quality}`;
  const head = document.createElement('strong');
  head.textContent = `${fmtMove(mo, rec.playerColor)} ${QUALITY_INFO[mo.quality].symbol}`;
  const body = document.createElement('span');
  const parts: string[] = [];
  if (mo.quality === 'brilliant') parts.push('sacrificio que aguanta la posición');
  else {
    if (mo.bestSan) parts.push(`mejor era ${mo.bestSan}`);
    if (mo.replySan) parts.push(`la IA respondió ${mo.replySan}`);
    parts.push(`tu probabilidad de ganar pasó de ${Math.round(mo.winBefore)} % a ${Math.round(mo.winAfter)} %`);
    if (mo.timeMs < 5000) parts.push(`en ${(mo.timeMs / 1000).toFixed(1)} s`);
  }
  body.textContent = parts.join(' · ');
  b.append(head, body);
  if (mo.explanation) {
    const why = document.createElement('em');
    why.textContent = mo.explanation;
    b.append(why);
  }
  b.onclick = () => {
    el.dlgSummary.close();
    startReview(rec, mo.index + 1);
  };
  return b;
}

function section(title: string, ...children: Node[]) {
  const s = document.createElement('section');
  const h = document.createElement('h3');
  h.textContent = title;
  s.append(h, ...children);
  return s;
}

function openSummary(rec: GameRecord) {
  summaryRec = rec;
  const rv = reviewGame(rec);
  el.summaryTitle.textContent = resultText(rec);
  const parts: Node[] = [];

  const chart = document.createElement('div');
  chart.innerHTML = chartSvg(rv); // SVG generado aquí, sin texto del usuario
  parts.push(chart);

  const chips = document.createElement('div');
  chips.className = 'chips';
  for (const q of QUALITY_ORDER) {
    if (!rv.counts[q]) continue;
    const chip = document.createElement('span');
    chip.className = `chip ${q}`;
    chip.textContent = `${QUALITY_INFO[q].symbol} ${rv.counts[q]} ${(rv.counts[q] === 1 ? QUALITY_INFO[q].label : QUALITY_INFO[q].plural).toLowerCase()}`;
    chips.appendChild(chip);
  }
  const acc = document.createElement('p');
  acc.className = 'accuracy';
  acc.textContent =
    rv.accuracy === null
      ? 'Precisión: — (la partida se decidió antes de que pudieras jugar)'
      : `Precisión ${rv.accuracy} % en las ${rv.contested} jugadas en que la partida seguía abierta`;
  parts.push(acc);
  if (rv.analysed < rv.playerMoves) {
    const note = document.createElement('span');
    note.className = 'chip';
    note.textContent = `${rv.playerMoves - rv.analysed} sin analizar`;
    chips.appendChild(note);
  }
  parts.push(chips);

  if (rv.brilliant.length) parts.push(section('Jugadas brillantes', ...rv.brilliant.map((m) => momentButton(m, rec))));
  if (rv.worst.length) parts.push(section('Momentos clave', ...rv.worst.map((m) => momentButton(m, rec))));

  const ul = document.createElement('ul');
  ul.className = 'tips';
  for (const t of rv.tips) {
    const li = document.createElement('li');
    li.textContent = t;
    ul.appendChild(li);
  }
  parts.push(section('Cómo mejorar', ul));

  el.summaryBody.replaceChildren(...parts);
  if (!el.dlgSummary.open) el.dlgSummary.showModal();
}

$('btn-summary').addEventListener('click', () => game && openSummary(game.record));
$('sm-review').addEventListener('click', () => {
  el.dlgSummary.close();
  if (summaryRec) startReview(summaryRec, 0);
});
$('sm-new').addEventListener('click', () => {
  el.dlgSummary.close();
  openNewGame();
});
$('sm-close').addEventListener('click', () => el.dlgSummary.close());

/** Al terminar, espera a que se analicen las últimas jugadas y abre el resumen. */
async function maybeShowSummary() {
  if (!game || !game.isOver || summaryShownFor === game.record.id) return;
  const g = game;
  summaryShownFor = g.record.id;
  el.status.textContent = `${resultText(g.record)} · analizando…`;
  await g.whenAnalysed();
  if (game !== g) return;
  renderStatus();
  openSummary(g.record);
}

// --- Partida -----------------------------------------------------------------

async function onBoardMove(from: string, to: string) {
  if (!game) return;
  let promotion: string | undefined;
  if (game.needsPromotion(from, to)) {
    promotion = await askPromotion(game.playerColor);
    if (!promotion) return render();
  }
  await game.playerMove(from, to, promotion);
}

function askPromotion(color: Color): Promise<string | undefined> {
  return new Promise((resolve) => {
    el.promo.replaceChildren();
    for (const t of ['q', 'r', 'b', 'n'] as PieceType[]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'promo-btn';
      b.setAttribute('aria-label', { q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo' }[t as 'q']);
      b.innerHTML = pieceIcon(t, color);
      b.onclick = () => {
        el.dlgPromo.close();
        resolve(t);
      };
      el.promo.appendChild(b);
    }
    el.dlgPromo.onclose = () => resolve(undefined);
    el.dlgPromo.showModal();
  });
}

function startGame(opts: ConstructorParameters<typeof Game>[2]) {
  game?.dispose();
  review = null;
  game = new Game(
    engine,
    {
      onChange: () => {
        render();
        void maybeShowSummary();
      },
      onThinking: () => renderStatus(),
      onAnalysis: () => render(),
      onError: (msg) => {
        el.status.textContent = msg;
      },
    },
    opts,
  );
  // Una partida reanudada que ya había terminado no vuelve a abrir el resumen.
  if (game.isOver) summaryShownFor = game.record.id;
  orientation = game.playerColor;
  localStorage.setItem(CURRENT_KEY, game.record.id);
  render();
  void game.start();
}

// --- Nueva partida -----------------------------------------------------------

function loadPrefs() {
  const p = readPrefs();
  if (p.level) el.level.value = String(p.level);
  if (p.color) {
    const radio = el.dlgNew.querySelector<HTMLInputElement>(`input[name=color][value="${p.color}"]`);
    if (radio) radio.checked = true;
  }
  el.levelOut.textContent = el.level.value;
}

el.level.addEventListener('input', () => (el.levelOut.textContent = el.level.value));

function openNewGame() {
  if (game && !game.isOver && game.record.moves.length > 0 &&
      !confirm('La partida actual quedará como abandonada en el historial. ¿Empezar otra?')) return;
  loadPrefs();
  el.dlgNew.showModal();
}

el.dlgNew.addEventListener('close', () => {
  if (el.dlgNew.returnValue !== 'start') return;
  const choice = el.dlgNew.querySelector<HTMLInputElement>('input[name=color]:checked')!.value;
  const level = Number(el.level.value);
  writePrefs({ level, color: choice });
  const playerColor: Color = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : (choice as Color);
  startGame({ playerColor, aiLevel: level });
});

$('btn-new').addEventListener('click', openNewGame);
$('btn-flip').addEventListener('click', () => {
  orientation = orientation === 'w' ? 'b' : 'w';
  render();
});
el.resign.addEventListener('click', () => {
  if (game && !game.isOver && confirm('¿Rendirte?')) game.resign();
});

// --- Historial ---------------------------------------------------------------

function row(label: string, value: string) {
  const div = document.createElement('div');
  div.className = 'stat';
  const a = document.createElement('span');
  a.textContent = label;
  const b = document.createElement('strong');
  b.textContent = value;
  div.append(a, b);
  return div;
}

async function openHistory() {
  const games = await allGames();
  const s = computeStats(games);
  const grid = document.createElement('div');
  grid.className = 'stats-grid';
  grid.append(
    row('Partidas', String(s.games)),
    row('G / T / P', `${s.wins} / ${s.draws} / ${s.losses}`),
    row('Tiempo medio por jugada', s.avgTimeMs === null ? '—' : `${(s.avgTimeMs / 1000).toFixed(1)} s`),
    row('Precisión media', s.accuracy === null ? '—' : `${s.accuracy} %`),
  );
  for (const q of QUALITY_ORDER) grid.append(row(QUALITY_INFO[q].plural, String(s.quality[q as MoveQuality])));
  const bucket = (b: { n: number; accuracy: number | null }) => (b.accuracy === null ? '—' : `${b.accuracy} % (${b.n} jug.)`);
  grid.append(
    row('Precisión en apertura', bucket(s.byPhase.apertura)),
    row('Precisión en medio juego', bucket(s.byPhase.medio)),
    row('Precisión en finales', bucket(s.byPhase.final)),
    row('Jugadas rápidas (<5 s)', bucket(s.bySpeed.rapida)),
    row('Jugadas normales (5-20 s)', bucket(s.bySpeed.normal)),
    row('Jugadas pensadas (>20 s)', bucket(s.bySpeed.lenta)),
  );
  for (const [kind, label] of Object.entries(TACTIC_LABEL)) {
    const n = s.tactics[kind as keyof typeof s.tactics];
    grid.append(row(label.many[0].toUpperCase() + label.many.slice(1), String(n)));
  }
  if (s.firstMovesWhite.length) grid.append(row('Abres con blancas', s.firstMovesWhite.map(([m, n]) => `${m} ×${n}`).join(', ')));
  if (s.repliesBlack.length) grid.append(row('Respondes con negras', s.repliesBlack.map(([m, n]) => `${m} ×${n}`).join(', ')));
  el.stats.replaceChildren(grid);

  el.gameList.replaceChildren(
    ...games.slice(0, 50).map((g) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'game-row';
      const date = new Date(g.startedAt).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });
      const result =
        g.result !== '*' ? g.result
        : g.id === game?.record.id && !game.isOver ? 'en curso'
        : g.termination === 'abandoned' ? 'abandonada'
        : 'sin terminar';
      btn.textContent = `${date} · ${g.playerColor === 'w' ? 'Blancas' : 'Negras'} · nivel ${g.aiLevel} · ${Math.ceil(g.moves.length / 2)} jug. · ${result}`;
      const inProgress = g.id === game?.record.id && !game.isOver;
      btn.disabled = inProgress || g.moves.length === 0;
      btn.title = inProgress ? 'Termina la partida para ver su resumen' : 'Ver resumen';
      btn.onclick = () => {
        el.dlgHistory.close();
        openSummary(g);
      };
      li.appendChild(btn);
      return li;
    }),
  );
  if (!games.length) el.gameList.innerHTML = '<li>Aún no hay partidas.</li>';
  el.dlgHistory.showModal();
}

$('btn-history').addEventListener('click', () => void openHistory());
$('btn-close-history').addEventListener('click', () => el.dlgHistory.close());
$('btn-export-json').addEventListener('click', () => void exportJson());
$('btn-export-pgn').addEventListener('click', () => void exportPgn());

// --- Arranque ----------------------------------------------------------------

async function boot() {
  render();
  const id = localStorage.getItem(CURRENT_KEY);
  let resume: GameRecord | undefined;
  if (id) resume = await getGame(id).catch(() => undefined);
  let resumed = false;
  if (resume && resume.result === '*' && resume.termination === 'ongoing') {
    try {
      startGame({ resume });
      resumed = true;
    } catch (err) {
      // Registro ilegible: no bloquear la app; se queda en el historial.
      console.error('No se pudo reanudar la partida', err);
      game = null;
      localStorage.removeItem(CURRENT_KEY);
    }
  }
  if (!resumed) {
    el.status.textContent = 'Elige color y nivel para empezar';
    loadPrefs();
    el.dlgNew.showModal();
  }
  engine.ready.then(() => game || (el.status.textContent = 'Motor listo. Elige color y nivel.'));
}

void boot();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}
