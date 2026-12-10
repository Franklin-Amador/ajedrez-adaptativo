import './style.css';
import { Board } from './board';
import { Engine } from './engine';
import { Game } from './game';
import { pieceIcon, type PieceType } from './pieces';
import { computeStats } from './stats';
import { allGames, exportJson, exportPgn, getGame } from './storage';
import type { Color, GameRecord } from './types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const el = {
  status: $('status'),
  meta: $('meta'),
  turnDot: $('turn-dot'),
  moves: $<HTMLOListElement>('moves'),
  dlgNew: $<HTMLDialogElement>('dlg-new'),
  dlgPromo: $<HTMLDialogElement>('dlg-promo'),
  dlgHistory: $<HTMLDialogElement>('dlg-history'),
  level: $<HTMLInputElement>('level'),
  levelOut: $<HTMLOutputElement>('level-out'),
  promo: $('promo-choices'),
  stats: $('stats'),
  gameList: $<HTMLUListElement>('game-list'),
  resign: $<HTMLButtonElement>('btn-resign'),
};

const CURRENT_KEY = 'ajedrez.currentGame';
const PREFS_KEY = 'ajedrez.prefs';

const engine = new Engine();
const board = new Board($('board'), onBoardMove);
let game: Game | null = null;
let orientation: Color = 'w';

const TERMINATION_TEXT: Record<string, string> = {
  checkmate: 'por jaque mate',
  stalemate: 'por ahogado',
  repetition: 'por triple repetición',
  insufficient: 'por material insuficiente',
  'fifty-moves': 'por la regla de 50 jugadas',
  resign: 'por abandono',
};

function render() {
  if (!game) {
    board.render({ squares: emptyBoard(), orientation, movable: null });
    return;
  }
  const c = game.chess;
  const last = game.record.moves.at(-1);
  let check: string | undefined;
  if (c.inCheck()) {
    const k = c.findPiece({ type: 'k', color: c.turn() })[0];
    check = k;
  }
  board.render({
    squares: c.board().map((row) => row.map((p) => (p ? { type: p.type as PieceType, color: p.color } : null))),
    orientation,
    lastMove: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined,
    check,
    movable: game.movable(),
  });
  renderStatus();
  renderMoves();
}

function renderStatus() {
  if (!game) return;
  const r = game.record;
  el.turnDot.className = `dot ${game.chess.turn() === 'w' ? 'w' : 'b'}`;
  el.meta.textContent = `Juegas con ${r.playerColor === 'w' ? 'blancas' : 'negras'} · IA nivel ${r.aiLevel}`;
  el.resign.disabled = game.isOver;
  if (game.isOver) {
    const won = (r.result === '1-0' && r.playerColor === 'w') || (r.result === '0-1' && r.playerColor === 'b');
    const head = r.result === '1/2-1/2' ? 'Tablas' : won ? 'Ganaste' : 'Ganó la IA';
    el.status.textContent = `${head} ${TERMINATION_TEXT[r.termination] ?? ''}`.trim();
  } else if (game.thinking) {
    el.status.textContent = 'La IA está pensando…';
  } else {
    el.status.textContent = game.chess.inCheck() ? 'Tu turno — ¡jaque!' : 'Tu turno';
  }
}

function renderMoves() {
  if (!game) return;
  const moves = game.record.moves;
  el.moves.replaceChildren();
  for (let i = 0; i < moves.length; i += 2) {
    const li = document.createElement('li');
    for (const m of [moves[i], moves[i + 1]]) {
      if (!m) continue;
      const span = document.createElement('span');
      span.textContent = m.san;
      if (m.by === 'player') span.className = 'mine';
      li.appendChild(span);
    }
    el.moves.appendChild(li);
  }
  el.moves.scrollTop = el.moves.scrollHeight;
}

function emptyBoard() {
  return Array.from({ length: 8 }, () => Array(8).fill(null));
}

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
  game = new Game(engine, {
    onChange: render,
    onThinking: () => renderStatus(),
    onError: (msg) => {
      el.status.textContent = msg;
    },
  }, opts);
  orientation = game.playerColor;
  localStorage.setItem(CURRENT_KEY, game.record.id);
  render();
  void game.start();
}

// --- Nueva partida -----------------------------------------------------------

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    if (p.level) el.level.value = String(p.level);
    if (p.color) {
      const radio = el.dlgNew.querySelector<HTMLInputElement>(`input[name=color][value=${p.color}]`);
      if (radio) radio.checked = true;
    }
  } catch {
    /* preferencias corruptas: se ignoran */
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
  localStorage.setItem(PREFS_KEY, JSON.stringify({ level, color: choice }));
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

const QUALITY_LABEL = { best: 'Mejor jugada', good: 'Buenas', inaccuracy: 'Imprecisiones', mistake: 'Errores', blunder: 'Errores graves' };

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
    row('Pérdida media (cp)', s.avgCpLoss === null ? '—' : String(s.avgCpLoss)),
  );
  for (const [k, label] of Object.entries(QUALITY_LABEL)) {
    grid.append(row(label, String(s.quality[k as keyof typeof s.quality])));
  }
  const bucket = (b: { n: number; avgLoss: number | null }) => (b.avgLoss === null ? '—' : `${b.avgLoss} cp (${b.n} jug.)`);
  grid.append(
    row('Pérdida en apertura', bucket(s.byPhase.apertura)),
    row('Pérdida en medio juego', bucket(s.byPhase.medio)),
    row('Pérdida en finales', bucket(s.byPhase.final)),
    row('Jugadas rápidas (<5 s)', bucket(s.bySpeed.rapida)),
    row('Jugadas normales (5-20 s)', bucket(s.bySpeed.normal)),
    row('Jugadas pensadas (>20 s)', bucket(s.bySpeed.lenta)),
  );
  if (s.firstMovesWhite.length) grid.append(row('Abres con blancas', s.firstMovesWhite.map(([m, n]) => `${m} ×${n}`).join(', ')));
  if (s.repliesBlack.length) grid.append(row('Respondes con negras', s.repliesBlack.map(([m, n]) => `${m} ×${n}`).join(', ')));
  el.stats.replaceChildren(grid);

  el.gameList.replaceChildren(
    ...games.slice(0, 50).map((g) => {
      const li = document.createElement('li');
      const date = new Date(g.startedAt).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });
      const result =
        g.result !== '*' ? g.result
        : g.id === game?.record.id && !game.isOver ? 'en curso'
        : g.termination === 'abandoned' ? 'abandonada'
        : 'sin terminar';
      li.textContent = `${date} · ${g.playerColor === 'w' ? 'Blancas' : 'Negras'} · nivel ${g.aiLevel} · ${Math.ceil(g.moves.length / 2)} jug. · ${result}`;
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
