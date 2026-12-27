import './style.css';
import { Chess } from 'chess.js';
import { Board, type BoardState } from './board';
import { Engine } from './engine';
import { Game, type PlayableGame } from './game';
import { createChess, random960, STANDARD_ID, startFen960 } from '../shared/chess960.js';
import { TIME_GROUPS } from './clock';
import { LocalGame, localOutcome, rematchOptions, sideName as localName, type LocalOptions } from './local';
import { LocalView } from './local-view';
import { OnlineGame, RoomError, savedSeat, type ClockSetting, type OnlineStart } from './online';
import { pieceIcon, pieceSvg, type PieceType } from './pieces';
import { ACHIEVEMENTS, evaluate, markSeen, takeNew, type AchievementState } from './achievements';
import { AVATARS, avatarSvg, effectiveAvatar, loadAvatar, saveAvatar } from './avatars';
import { BANNERS, bannerSvg, effectiveBanner, loadBanner, saveBanner } from './banners';
import {
  answerInvite,
  blockUser,
  cancelInvite,
  FriendPoller,
  getProfile,
  removeFriend,
  respondRequest,
  sendInvite,
  sendRequest,
  unblockUser,
  type FriendState,
  type PublicProfile,
} from './friends';
import { confetti } from './celebrate';
import { play, setSoundEnabled, soundEnabled, unlockAudio } from './sound';
import { textureUrl } from './textures';
import { boardArtUrl } from './world-boards';
import {
  AccountError,
  accountsSupported,
  addPasskey,
  cachedUser,
  closeOtherSessions,
  deleteAccount,
  lastSync,
  listPasskeys,
  login,
  logout,
  recover,
  refreshUser,
  register,
  removePasskey,
  rotateRecoveryCode,
  sync,
  pushDaily,
  pushProfile,
  touchSettings,
  type PublicProfileInput,
  type SyncResult,
} from './account';
import { applyTheme, BOARD_THEMES, loadTheme, type BoardTheme, PIECE_THEMES, pieceVars, saveTheme, type ThemeChoice } from './themes';
import { fmtMove, reviewGame, rivalName, uciToSan, type GameReview, type Moment } from './review';
import { classify, QUALITY_INFO, QUALITY_ORDER, type MoveQuality } from './score';
import { computeStats } from './stats';
import { explainMove, TACTIC_LABEL } from './tactics';
import { allGames, deleteGame, emptyGames, exportJson, exportPgn, getGame, importGames, saveGame } from './storage';
import { addFavs } from './favorites';
import { fitLatest, HistoryList, paintStars, renderLatest, starButton, type ListDeps } from './game-list';
import { Mesa } from './mesa';
import { isWide, wideQuery } from './wide';
import { buildProfile, MIN_PROFILE_MOVES, profileMoves, type PlayerProfile } from './exploit';
import { MAX_IMPORT_BYTES, parseImport } from './importer';
import type { Color, GameRecord, MoveRecord } from './types';
import { checkPush, clearNotifications, disablePush, enablePush, onPushMessage, type PushStatus } from './push';
import { watchUpdates } from './update';
import { fromRow, missedMates, PuzzleRun, type MissedMate, type Puzzle, type PuzzleRow } from './puzzle';
import {
  loadPractice,
  MATE_LENS,
  nextRow,
  recordPractice,
  savePractice,
  type MateLen,
  type PracticeOutcome,
} from './practice';
import {
  checkMarks, judgeMove, loadThreats, MAX_GAMES, nextThreat, pendingThreats, recordThreat, saveThreats, threatTasks,
  type MarkResult, type PlayResult, type ThreatTask,
} from './threats';
import {
  basicsLeft, BASICS, CONTROL_MOVES, CONTROL_PIECES, drawnBy, finishTasks, judgeFinish, loadFinish, nextFinish,
  pendingFinish, recordFinish, replyText, saveFinish, stalemateText, noEscape, canBackFurther, myMoves, noteStop, undoPlies,
  type FinishEnd, type FinishTask, type Stops,
} from './finish';
import { currentStreak, dayKey, liveStreak, loadDaily, markMissedDone, missedDone, puzzleIndex, saveEntry, week } from './daily';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const el = {
  status: $('status'),
  meta: $('meta'),
  turnDot: $('turn-dot'),
  moves: $<HTMLOListElement>('moves'),
  dlgNew: $<HTMLDialogElement>('dlg-new'),
  dlgPromo: $<HTMLDialogElement>('dlg-promo'),
  dlgSummary: $<HTMLDialogElement>('dlg-summary'),
  level: $<HTMLInputElement>('level'),
  levelOut: $<HTMLOutputElement>('level-out'),
  promo: $('promo-choices'),
  stats: $('stats'),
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
  draw: $<HTMLButtonElement>('btn-draw'),
  netBar: $('net-bar'),
  netText: $('net-text'),
  netActions: $('net-actions'),
  netName: $<HTMLInputElement>('net-name'),
  netCode: $<HTMLInputElement>('net-code'),
  netError: $('net-error'),
  modeField: $('mode-field'),
  newTitle: $('new-title'),
};

const CURRENT_KEY = 'ajedrez.currentGame';
const PREFS_KEY = 'ajedrez.prefs';

const engine = new Engine();
const board = new Board($('board'), onBoardMove);
let game: PlayableGame | null = null;
/** La partida actual si es en red. */
const online = () => (game instanceof OnlineGame ? game : null);
/** La partida actual si es de dos en este teléfono. */
const local = () => (game instanceof LocalGame ? game : null);
/** Invitación enviada a un amigo para la sala en la que esperas (se guarda por si recargas). */
let sentInvite: { id: string; to: string; code: string; at: number } | null = null;
const INVITE_KEY = 'ajedrez.invite';
const INVITE_MS = 10 * 60 * 1000; // lo que dura en el servidor
let inviteTimer = 0;
const inviteExpired = () => !!sentInvite && Date.now() - sentInvite.at >= INVITE_MS;
/** Cuenta las partidas pedidas: una conexión que tarda no pisa lo que se eligió después. */
let startSeq = 0;
/** El aviso flotante a la vista lleva a la partida. */
let toastGo = false;
/** La partida actual está a la vista (no el inicio, un entrenador ni un repaso). */
const looking = () => document.body.classList.contains('view-game') && !review && !pz && !th && !fin;
let orientation: Color = 'w';
/** Repaso de una partida: posición tras `index` jugadas (0 = inicial). */
let review: { rec: GameRecord; index: number } | null = null;
let summaryShownFor: string | null = null;
let summaryRec: GameRecord | null = null;

/** Todos los tableros en pantalla llevan el tablero y las piezas elegidos. */
const themedBoards = new Set<Board>([board]);
let boardTexture: { href: string | null; art: boolean } = { href: null, art: false };
function styleBoard(b: Board) {
  themedBoards.add(b);
  b.setTexture(boardTexture.href, boardTexture.art);
}
const dropBoard = (b: Board) => void themedBoards.delete(b);
function setBoardTexture(href: string | null, art = false) {
  boardTexture = { href, art };
  for (const b of themedBoards) b.setTexture(href, art);
}

// --- Favoritas, historial y el inicio en PC ------------------------------------

const inProgress = (g: GameRecord) => g.id === game?.record.id && !game.isOver;

function favToggled(id: string) {
  paintStars();
  historyList.favChanged(id);
  scheduleSync();
}

const listDeps: ListDeps = {
  inProgress,
  tags: (g) => gameTags(g),
  resultText: (g) => resultText(g),
  openSummary: (g) => openSummary(g),
  review: (g) => {
    startReview(g, 0);
    showView('game');
  },
  favToggled,
  styleBoard,
  dropBoard,
  boardLayer: () => boardLayer(BOARD_THEMES.find((t) => t.id === applyTheme(themeChoice, unlocked()).board)!, 800, 800, 448),
};

const historyList = new HistoryList($('game-list'), $('hist-filter'), $('game-detail'), listDeps);

const mesa = new Mesa($('tp-play'), $('mesa-board'), $('mesa-kicker'), $('mesa-title'), {
  game: () => game,
  describe: describeOngoing,
  daily: (day) => dailyPuzzle(day),
  practice: async (mate) => {
    const row = nextRow(await loadPracticeRows(), loadPractice(), mate);
    return row ? fromRow(row) : null;
  },
  moveGame: async (from, to) => {
    showView('game');
    await onBoardMove(from, to);
  },
  moveDaily: async (id, from, to) => {
    await openDaily();
    // Si ha cambiado el día, se abre el reto nuevo sin mover nada.
    if (pz?.ctx.kind === 'daily' && pz.run.puzzle.id === id) await onBoardMove(from, to);
  },
  movePractice: async (id, mate, from, to) => {
    await openPractice(mate);
    if (pz?.ctx.kind === 'practice' && pz.run.puzzle.id === id) await onBoardMove(from, to);
  },
  styleBoard,
  dropBoard,
});

function describeOngoing(g: PlayableGame): { title: string; turn: string } {
  const r = g.record;
  if (g instanceof LocalGame)
    return { title: `${localName(r, 'w')} – ${localName(r, 'b')}${gameTags(r)}`, turn: `turno de ${localName(r, g.chess.turn())}` };
  if (g instanceof OnlineGame) {
    const rival = g.net.opponentName ?? 'tu rival';
    const turn = !g.net.connected
      ? 'sin conexión con el servidor'
      : g.waiting
        ? `esperando rival · sala ${g.net.code}`
        : g.movable()
          ? 'te toca'
          : `le toca a ${rival}`;
    return { title: `Contra ${rival}${gameTags(r)}`, turn };
  }
  return { title: `Contra la IA, nivel ${r.aiLevel}${gameTags(r)}`, turn: g.movable() ? 'te toca' : 'la IA está pensando' };
}

/** El tablero del inicio, si está a la vista (la partida puede cambiar mientras). */
function syncMesa() {
  if (isWide() && onHome() && homeTab === 'play') void mesa.update();
}

/** Lo que el inicio solo tiene en PC: el tablero grande y las últimas partidas. */
async function renderWide() {
  if (!isWide()) {
    mesa.destroy();
    $('latest-list').replaceChildren();
    return;
  }
  if (!onHome() || homeTab !== 'play') return;
  syncMesa();
  const games = await allGames().catch(() => []);
  if (isWide()) renderLatest($('latest-list'), games, listDeps);
}
new ResizeObserver(() => fitLatest($('latest-list'))).observe($('latest-list'));

/** La barra lateral lleva nombres cuando hay sitio; en una partida pide más. */
function syncSide() {
  document.body.classList.toggle('side-full', matchMedia(`(min-width: ${onHome() ? 1200 : 1600}px)`).matches);
  $('tabbar').setAttribute('aria-orientation', isWide() ? 'vertical' : 'horizontal');
}

const TERMINATION_TEXT: Record<string, string> = {
  checkmate: 'por jaque mate',
  stalemate: 'por ahogado',
  repetition: 'por triple repetición',
  insufficient: 'por material insuficiente',
  'fifty-moves': 'por la regla de 50 jugadas',
  resign: 'por abandono',
  agreement: 'por acuerdo',
  timeout: 'por tiempo',
};

// --- Preferencias ------------------------------------------------------------

interface Prefs {
  level?: number;
  /** IA que te conoce (fase 2b). */
  exploit?: boolean;
  color?: string;
  mode?: 'ai' | 'human';
  name?: string;
  showQuality?: boolean;
  /** Reloj para crear salas: "5+3", o "" sin reloj. */
  clock?: string;
  /** Reloj contra la IA. */
  aiClock?: string;
  /** Variante contra la IA y al crear salas: '960' o '' (normal). */
  variant?: string;
  netVariant?: string;
  /** Contra una persona: en línea o en este teléfono, y lo de esta última. */
  where?: 'online' | 'local';
  localWhite?: string;
  localBlack?: string;
  localClock?: string;
  localVariant?: string;
  localFlip?: boolean;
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

/** "5+3" -> { minutes: 5, inc: 3 }; cualquier otra cosa, sin reloj. */
/** Posición de salida 960 al azar (la 518 es la normal: se evita). */
function startFen960Random(): string {
  let n = random960();
  while (n === STANDARD_ID) n = random960();
  return startFen960(n);
}

/** " · 5+3 · 960": ritmo y variante de una partida, para las etiquetas. */
function gameTags(r: GameRecord): string {
  return (r.timeControl ? ` · ${r.timeControl}` : '') + (r.variant === '960' ? ' · 960' : '');
}

function parseClock(v: string | undefined): ClockSetting | null {
  const m = /^(\d{1,2})\+(\d{1,2})$/.exec(v ?? '');
  return m ? { minutes: Number(m[1]), inc: Number(m[2]) } : null;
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

/** ¿Se juzga esta jugada? Las tuyas y, en este teléfono, las de los dos. */
const judged = (m: MoveRecord | undefined) => m?.by === 'player' || m?.by === 'local';

function badgeFor(m: MoveRecord | undefined): BoardState['badge'] {
  if (!m || !judged(m)) return undefined;
  const q = classify(m);
  if (!q) return undefined;
  return { square: m.uci.slice(2, 4), symbol: QUALITY_INFO[q].symbol, kind: q };
}

/** Última jugada que ya sonó (por partida), para sonar cada jugada una sola vez. */
let sounded = { id: '', n: 0 };

function soundForNewMove() {
  if (!game) return;
  const { id, moves } = game.record;
  if (sounded.id !== id) {
    sounded = { id, n: moves.length }; // partida nueva o reanudada: sin sonido
    return;
  }
  if (moves.length <= sounded.n) return;
  sounded.n = moves.length;
  const san = moves.at(-1)!.san;
  play(/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : san.startsWith('O-O') ? 'castle' : 'move');
}

function render() {
  if (toastGo && looking()) hideToast();
  document.body.classList.toggle('local-mode', !!local() && !review && !pz && !th && !fin);
  syncMesa();
  if (pz) return renderPuzzle();
  if (th) return renderThreat();
  if (fin) return renderFinish();
  if (review) return renderReview();
  soundForNewMove();
  el.reviewBar.hidden = true;
  el.gameActions.hidden = false;
  if (!game) {
    board.render({ squares: Array.from({ length: 8 }, () => Array(8).fill(null)), orientation, movable: null });
    return;
  }
  const lg = local();
  if (lg) return renderLocal(lg);
  const c = game.chess;
  const moves = game.record.moves;
  const last = moves.at(-1);
  // La marca se queda sobre tu última jugada hasta la siguiente, salvo que la
  // IA haya capturado justo en esa casilla.
  const lastMine = [...moves].reverse().find((m) => m.by === 'player');
  const captured = last && lastMine && last !== lastMine && last.uci.slice(2, 4) === lastMine.uci.slice(2, 4);
  // Contra una persona no hay marcas en vivo: avisarte de un error sería una ayuda.
  const live = el.showQuality.checked && game.record.mode === 'vs-ai';
  const showBadge = live && lastMine && !captured;
  board.render({
    squares: boardSquares(c),
    orientation,
    lastMove: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined,
    check: checkSquare(c),
    movable: game.movable(),
    badge: showBadge ? badgeFor(lastMine) : undefined,
  });
  renderStatus();
  renderMoves(moves, live || game.isOver);
  renderClocks();
}

// --- Dos en este teléfono -------------------------------------------------------

/** Girar el tablero en cada turno (si no, el lado de arriba va girado). */
let localFlip = false;
let flipTimer = 0;
const localView = new LocalView($('side-top'), $('side-bottom'), {
  changed: () => render(),
  rematch: () => {
    const lg = local();
    if (lg?.isOver) startLocal(rematchOptions(lg.record, startFen960Random()));
  },
  summary: () => local() && openSummary(local()!.record),
  newGame: () => openNewGame(),
});

function renderLocal(lg: LocalGame) {
  const turn = lg.chess.turn();
  clearTimeout(flipTimer);
  if (localFlip && !lg.isOver && orientation !== turn) {
    // Primero se ve la jugada y luego da la vuelta.
    flipTimer = window.setTimeout(() => {
      orientation = turn;
      render();
    }, lg.record.moves.length ? 450 : 0);
  }
  const last = lg.record.moves.at(-1);
  board.render({
    squares: boardSquares(lg.chess),
    orientation,
    rotated: localFlip ? undefined : orientation === 'w' ? 'b' : 'w',
    lastMove: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined,
    check: checkSquare(lg.chess),
    movable: lg.movable(),
  });
  localView.render(lg, orientation, !localFlip, TERMINATION_TEXT[lg.record.termination] ?? '');
  renderClocks();
}

const localMsg = (text: string) => ($('local-msg').textContent = text);
$('local-back').addEventListener('click', () => showView('home'));

function startLocal(opts: LocalOptions | { resume: GameRecord }) {
  startSeq++;
  leaveGame();
  dropSentInvite();
  game?.dispose();
  el.dlgSummary.close();
  localFlip = readPrefs().localFlip ?? false;
  localMsg('');
  setGame(new LocalGame(engine, { onChange: gameEvents.onChange, onError: localMsg }, opts));
}

/**
 * Con el teléfono en la mesa nadie toca la pantalla mientras piensa: se pide
 * que no se apague. El navegador lo suelta al salir; se vuelve a pedir al volver.
 */
let wakeLock: WakeLockSentinel | null = null;
async function syncWakeLock() {
  const lg = local();
  const want = !!lg && !lg.isOver && !document.hidden && document.body.classList.contains('view-game');
  if (!want) {
    void wakeLock?.release().catch(() => undefined);
    wakeLock = null;
  } else if ((!wakeLock || wakeLock.released) && 'wakeLock' in navigator) {
    wakeLock = await navigator.wakeLock.request('screen').catch(() => null); // sin batería o sin permiso: da igual
  }
}
document.addEventListener('visibilitychange', () => void syncWakeLock());

// --- Relojes de las partidas en red ---------------------------------------------

function fmtClock(ms: number): string {
  if (ms < 10_000) return `0:${(ms / 1000).toFixed(1).padStart(4, '0')}`;
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

let clockTimer = 0;

/** Color de las piezas de arriba y de abajo según la orientación del tablero. */
const barColors = (): Record<'top' | 'bottom', Color> => ({ top: orientation === 'w' ? 'b' : 'w', bottom: orientation });

/**
 * Barras de jugador encima y debajo del tablero: avatar, nombre y color. Se
 * pintan solo cuando cambian (el reloj repinta cada décima).
 */
function renderPlayers() {
  const rec = review?.rec ?? game?.record;
  if (!rec) return;
  const opponent = online()?.net.opponentName ?? rec.opponentName;
  const isLocal = rec.mode === 'local';
  for (const [pos, color] of Object.entries(barColors()) as ['top' | 'bottom', Color][]) {
    const bar = $(`pbar-${pos}`);
    const mine = !isLocal && color === rec.playerColor;
    const human = rec.mode !== 'vs-ai';
    const name = isLocal ? localName(rec, color) : mine ? cachedUser() ?? 'Tú' : human ? opponent ?? 'Rival' : `IA nivel ${rec.aiLevel}`;
    const sub = (color === 'w' ? 'blancas' : 'negras') + (!mine && !human && rec.aiExploit ? ' · te conoce' : '');
    const avatar = mine ? effectiveAvatar(loadAvatar(), unlocked()) : `${human ? 'p' : 'n'}-${color}`;
    const key = `${name}|${sub}|${avatar}`;
    if (bar.dataset.key === key) continue;
    bar.dataset.key = key;
    bar.classList.toggle('me', mine);
    bar.querySelector('.pl-name')!.textContent = name;
    bar.querySelector('.pl-sub')!.textContent = sub;
    const av = bar.querySelector<HTMLElement>('.pl-av')!;
    av.classList.toggle('piece-av', !mine);
    av.innerHTML = mine ? avatarSvg(avatar) : pieceIcon(human ? 'p' : 'n', color); // SVG generado aquí
  }
}

/** Pinta los dos relojes; mientras uno corre, se repinta cada décima. */
function renderClocks() {
  renderPlayers();
  const g = review ? null : game;
  const view = g?.clock() ?? null;
  clearTimeout(clockTimer);
  if (g && g === local()) localView.renderClocks(view, fmtClock);
  for (const [pos, color] of Object.entries(barColors()) as ['top' | 'bottom', Color][]) {
    const bar = $(`pbar-${pos}`);
    const time = bar.querySelector<HTMLElement>('.clock-time')!;
    time.hidden = !view;
    bar.classList.toggle('running', !!view && view.running === color);
    bar.classList.toggle('low', !!view && view[color] < 20_000);
    if (view) time.textContent = fmtClock(view[color]);
  }
  if (view?.running) clockTimer = window.setTimeout(renderClocks, 100);
}

function renderStatus() {
  if (!game || review || local()) return; // la local lo dice en sus dos paneles
  const r = game.record;
  el.turnDot.className = `dot ${game.chess.turn() === 'w' ? 'w' : 'b'}`;
  const color = r.playerColor === 'w' ? 'blancas' : 'negras';
  const og = online();
  const net = og?.net;
  el.meta.textContent = net
    ? `Juegas con ${color} contra ${net.opponentName ?? '…'} · sala ${net.code}${gameTags(r)}`
    : `Juegas con ${color} · IA nivel ${r.aiLevel}${r.aiExploit ? ' que te conoce' : ''}${gameTags(r)}`;
  el.resign.disabled = game.isOver || !!og?.waiting;
  el.summaryBtn.hidden = !game.isOver;
  el.draw.hidden = !og || game.isOver || og.waiting;
  if (game.isOver) {
    el.status.textContent = resultText(r);
  } else if (net?.elsewhere) {
    el.status.textContent = 'Conectado desde otro sitio';
  } else if (net && !net.connected) {
    el.status.textContent = 'Sin conexión con el servidor; reintentando…';
  } else if (net && !net.synced) {
    el.status.textContent = 'Conectando con el servidor…';
  } else if (og && net && og.waiting) {
    el.status.textContent = `Esperando rival · comparte el código ${net.code}`;
  } else if (game.thinking) {
    el.status.textContent = net ? `Turno de ${net.opponentName ?? 'tu rival'}` : 'La IA está pensando…';
  } else {
    el.status.textContent = game.chess.inCheck() ? 'Tu turno — ¡jaque!' : 'Tu turno';
  }
  renderNetBar();
}

/** Avisos de la partida en red: rival desconectado y ofertas de tablas. */
/** Botón de revancha del resumen: solo para la partida en red recién terminada. */
function syncSummaryRematch() {
  const og = online();
  const net = og?.net;
  const btn = $<HTMLButtonElement>('sm-rematch');
  const lg = local();
  if (lg?.isOver && summaryRec?.id === lg.record.id) {
    btn.hidden = btn.disabled = false;
    btn.textContent = 'Revancha';
    return;
  }
  btn.hidden = !og || !net || !og.isOver || !net.opponentName || summaryRec?.id !== og.record.id;
  if (btn.hidden || !net) return;
  btn.textContent = net.rematch === 'me' ? 'Revancha pedida…' : net.rematch === 'them' ? 'Aceptar la revancha' : 'Pedir revancha';
  btn.disabled = net.rematch === 'me' || !net.connected;
}

$('sm-rematch').addEventListener('click', () => {
  const lg = local();
  if (lg?.isOver) startLocal(rematchOptions(lg.record, startFen960Random()));
  else online()?.offerRematch();
});

function renderNetBar() {
  syncSummaryRematch();
  const og = online();
  const net = og?.net;
  el.netActions.replaceChildren();
  let text = '';
  if (net?.elsewhere) {
    text = 'La partida está abierta en otra pestaña o dispositivo.';
  } else if (og && net && !net.synced) {
    // Aún no se sabe cómo está la sala: el estado de arriba lo dice.
  } else if (og && net && og.waiting) {
    const invite = sentInvite?.code === net.code ? sentInvite : null;
    text = !invite
      ? `Pásale a tu rival el código ${net.code} o el enlace.`
      : inviteExpired()
        ? `La invitación a ${invite.to} caducó.`
        : `Invitaste a ${invite.to}. Esperando a que entre (sala ${net.code}).`;
    if (invite && inviteExpired()) {
      const again = document.createElement('button');
      again.type = 'button';
      again.textContent = 'Volver a invitar';
      again.disabled = reinviting;
      again.onclick = () => void reinvite();
      el.netActions.append(again);
    }
    const share = document.createElement('button');
    share.type = 'button';
    share.textContent = 'Compartir enlace';
    share.onclick = () => void shareInvite(net.code, share);
    el.netActions.append(share, leaveButton('Cancelar sala', net.connected));
  } else if (og && net && og.isOver && net.opponentName) {
    // Revancha en la misma sala, con los colores cambiados.
    const rival = net.opponentName;
    if (net.rematch === 'me') text = `Pediste la revancha; esperando a ${rival}.`;
    else {
      text = net.rematch === 'them' ? `${rival} quiere la revancha.` : '¿Otra partida con los colores cambiados?';
      const again = document.createElement('button');
      again.type = 'button';
      again.textContent = net.rematch === 'them' ? 'Aceptar la revancha' : 'Pedir revancha';
      again.disabled = !net.connected;
      again.onclick = () => og.offerRematch();
      el.netActions.append(again);
    }
  } else if (og && net && !og.isOver) {
    if (net.drawOffer === 'them') {
      text = `${net.opponentName ?? 'Tu rival'} ofrece tablas.`;
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.textContent = 'Aceptar';
      yes.onclick = () => og.acceptDraw();
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'ghost';
      no.textContent = 'Rechazar';
      no.onclick = () => og.declineDraw();
      el.netActions.append(yes, no);
    } else if (net.drawOffer === 'me') {
      text = 'Ofreciste tablas; esperando respuesta.';
    } else if (!net.opponentConnected) {
      text = `${net.opponentName ?? 'Tu rival'} se desconectó. La partida sigue cuando vuelva.`;
      if (!og.record.moves.length) el.netActions.append(leaveButton('Salir sin jugar', net.connected));
    }
  }
  el.netText.textContent = text;
  el.netBar.hidden = !text;
}

/** Salir de una sala en la que aún no se ha jugado. */
function leaveButton(label: string, enabled: boolean): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ghost';
  b.textContent = label;
  b.disabled = !enabled;
  b.onclick = () => {
    const og = online();
    if (!og || og.record.moves.length) return;
    dropSentInvite();
    og.dispose();
    dropGame();
  };
  return b;
}

/** La partida en red actual desaparece (sala cancelada o perdida). */
function dropGame(notice?: string) {
  // Si está entrenando o repasando, no se le saca de ahí.
  const watching = looking();
  game = null;
  localStorage.removeItem(CURRENT_KEY);
  dropSentInvite();
  el.dlgSummary.close();
  if (toastGo) hideToast();
  el.status.textContent = 'Sin partida';
  el.meta.textContent = '';
  el.netBar.hidden = true;
  if (watching) showView('home');
  else {
    render();
    if (onHome()) {
      void renderHome();
      refreshHomeTab();
    }
  }
  if (notice) showToast(notice, null);
}

function resultText(r: GameRecord): string {
  if (r.result === '*') return r.termination === 'abandoned' ? 'Partida abandonada' : 'Partida sin terminar';
  if (r.mode === 'local') return `${localOutcome(r)} ${TERMINATION_TEXT[r.termination] ?? ''}`.trim();
  const won = (r.result === '1-0' && r.playerColor === 'w') || (r.result === '0-1' && r.playerColor === 'b');
  const head = r.result === '1/2-1/2' ? 'Tablas' : won ? 'Ganaste' : r.mode === 'vs-human' ? `Ganó ${r.opponentName ?? 'tu rival'}` : 'Ganó la IA';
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
      const q = withQuality && judged(m) ? classify(m) : undefined;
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
  const cur = el.moves.querySelector<HTMLElement>('.current');
  // En el móvil la lista es una fila que se desliza; en pantallas anchas, una columna.
  if (cur) el.moves.scrollLeft = cur.offsetLeft - el.moves.clientWidth / 2;
  else el.moves.scrollLeft = el.moves.scrollWidth;
  if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
  renderClocks(); // en el repaso no hay relojes
  const { rec, index } = review!;
  const c = createChess(rec.variant, rec.startFen);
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
  const q = m && judged(m) ? classify(m) : undefined;
  const why = q === 'mistake' || q === 'blunder' || q === 'inaccuracy' ? explainMove(rec.moves, index - 1)?.text : undefined;
  el.reviewWhy.textContent = why ?? '';
  el.reviewWhy.hidden = !why;
  renderMoves(rec.moves, true, index);
}

function describeMove(m: MoveRecord): string {
  const num = `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '...'} ${m.san}`;
  if (!judged(m)) return m.by === 'engine' ? `${num} (IA)` : `${num} (tu rival)`;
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
function chartSvg(rv: GameReview, rival: string): string {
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
    `<p class="chart-legend"><span>Arriba: vas ganando</span><span>Abajo: va ganando ${rival === 'la IA' ? 'la IA' : 'tu rival'}</span></p>`
  );
}

function momentButton(mo: Moment, rec: GameRecord, me: Color): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `moment ${mo.quality}`;
  const head = document.createElement('strong');
  head.textContent = `${fmtMove(mo, me)} ${QUALITY_INFO[mo.quality].symbol}`;
  const body = document.createElement('span');
  const parts: string[] = [];
  if (mo.quality === 'brilliant') parts.push('sacrificio que aguanta la posición');
  else {
    if (mo.bestSan) parts.push(`mejor era ${mo.bestSan}`);
    if (mo.replySan) parts.push(`${rivalName(rec, me)} respondió ${mo.replySan}`);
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

/** En una partida local, el resumen se ve desde un bando u otro. */
function sidePicker(rec: GameRecord, me: Color): HTMLElement {
  const set = document.createElement('fieldset');
  set.className = 'segmented sum-side';
  for (const c of ['w', 'b'] as Color[]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'sum-side';
    input.checked = c === me;
    input.onchange = () => openSummary(rec, c);
    const span = document.createElement('span');
    span.textContent = localName(rec, c);
    label.append(input, span);
    set.append(label);
  }
  return set;
}

function openSummary(rec: GameRecord, me: Color = rec.playerColor) {
  summaryRec = rec;
  const rv = reviewGame(rec, me);
  el.summaryTitle.textContent = resultText(rec);
  const parts: Node[] = [];
  if (rec.mode === 'local') parts.push(sidePicker(rec, me));

  const chart = document.createElement('div');
  chart.innerHTML = chartSvg(rv, rivalName(rec, me) === 'la IA' ? 'la IA' : 'tu rival'); // SVG generado aquí; el nombre del rival no entra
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
  const picked = rec.aiExploit ? rec.moves.filter((m) => m.exploit).length : 0;
  if (rec.aiExploit) {
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = picked
      ? `La IA que te conoce cambió ${picked} ${picked === 1 ? 'jugada' : 'jugadas'} por otra igual de buena que te llevaba a donde sueles fallar.`
      : 'La IA que te conoce no encontró jugadas igual de buenas que te incomodaran más: jugó como la normal.';
    parts.push(note);
  }
  if (rv.analysed < rv.playerMoves) {
    const note = document.createElement('span');
    note.className = 'chip';
    note.textContent = `${rv.playerMoves - rv.analysed} sin analizar`;
    chips.appendChild(note);
  }
  parts.push(chips);

  if (rv.brilliant.length) parts.push(section('Jugadas brillantes', ...rv.brilliant.map((m) => momentButton(m, rec, me))));
  if (rv.worst.length) parts.push(section('Momentos clave', ...rv.worst.map((m) => momentButton(m, rec, me))));

  const ul = document.createElement('ul');
  ul.className = 'tips';
  for (const t of rv.tips) {
    const li = document.createElement('li');
    li.textContent = t;
    ul.appendChild(li);
  }
  parts.push(section('Cómo mejorar', ul));
  const toTrain = threatButton(rec);
  if (toTrain) parts.push(toTrain);
  const toFinish = finishButton(rec);
  if (toFinish) parts.push(toFinish);

  el.summaryBody.replaceChildren(...parts);
  $('summary-star').replaceChildren(...(inProgress(rec) ? [] : [starButton(rec.id, favToggled)]));
  syncSummaryRematch();
  if (!el.dlgSummary.open) el.dlgSummary.showModal();
}

$('btn-summary').addEventListener('click', () => game && openSummary(game.record));
$('sm-review').addEventListener('click', () => {
  el.dlgSummary.close();
  if (summaryRec) {
    startReview(summaryRec, 0);
    showView('game');
  }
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
  const r = g.record;
  const won = (r.result === '1-0' && r.playerColor === 'w') || (r.result === '0-1' && r.playerColor === 'b');
  const party = won || (r.mode === 'local' && r.result !== '1/2-1/2'); // en este teléfono siempre gana alguien
  if (r.result !== '*') play(r.result === '1/2-1/2' ? 'draw' : party ? 'win' : 'lose');
  if (party) confetti();
  if (r.mode === 'local') {
    void syncWakeLock();
    localMsg('Analizando la partida…');
  }
  el.status.textContent = `${resultText(g.record)} · analizando…`;
  await g.whenAnalysed();
  if (game !== g) return;
  if (r.mode === 'local') {
    localMsg('');
    return openSummary(r); // no cuenta para logros ni se sube a la nube
  }
  scheduleSync();
  renderStatus();
  openSummary(g.record);
  const fresh = await refreshAchievements();
  if (fresh.length && summaryRec === g.record) {
    el.summaryBody.prepend(newAchievementsBlock(fresh));
    play('achievement');
    if (!won) confetti(70);
  }
}

// --- Partida -----------------------------------------------------------------

async function onBoardMove(from: string, to: string) {
  if (pz) return puzzleMove(from, to);
  if (th) return threatMove(from, to);
  if (fin) return finishMove(from, to);
  if (!game) return;
  let promotion: string | undefined;
  if (game.needsPromotion(from, to)) {
    const color = game.chess.turn();
    // Quien corona enfrente ve la pregunta derecha desde su lado.
    el.dlgPromo.classList.toggle('rot', !!local() && !localFlip && color !== orientation);
    promotion = await askPromotion(color);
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

const gameEvents = {
  onChange: () => {
    const og = online();
    if (sentInvite && og && !og.waiting) {
      setSentInvite(null);
      poller.setFast(friendsVisible());
    }
    // La sala anterior sigue en pie: el enlace con el que se abrió la app ya no se guarda.
    if (og?.net.synced) pendingLink = null;
    render();
    if (onHome()) renderContinue();
    void maybeShowSummary();
  },
  onError: (msg: string) => {
    el.status.textContent = msg;
  },
  // Revancha: la misma sala, otra partida (con los colores cambiados).
  onRestart: (og: OnlineGame) => {
    if (og !== game) return;
    const away = !looking();
    el.dlgSummary.close();
    summaryShownFor = null;
    if (review) {
      // Repasando: la partida nueva empieza sin sacarte del repaso.
      localStorage.setItem(CURRENT_KEY, og.record.id);
      void og.start();
    } else setGame(og);
    if (away) tellOpponent(og);
  },
  onOpponent: (og: OnlineGame) => {
    if (og === game && !looking()) tellOpponent(og);
  },
  onLost: (og: OnlineGame, reason: string) => {
    if (og !== game) return;
    dropGame(reason);
    if (pendingLink) openInvite(pendingLink);
    pendingLink = null;
  },
};

/** Código del enlace de invitación, por si la sala que se reanuda resulta no existir. */
let pendingLink: string | null = null;

function tellOpponent(og: OnlineGame) {
  showToast(`${og.net.opponentName ?? og.record.opponentName ?? 'Tu rival'} ya está en la sala.`, null, true);
}

/** Deja lo que haya en pantalla y enseña la partida. */
function goToGame() {
  if (!game) return;
  // Con 'cancel': cerrar sin valor repetiría la última acción de «Nueva partida».
  document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close('cancel'));
  leaveGame();
  showView('game');
}

/** Pone una partida (de IA, en red o local) como la actual. */
function setGame(g: PlayableGame) {
  if (toastGo) hideToast();
  game = g;
  review = null;
  // Una partida reanudada que ya había terminado no vuelve a abrir el resumen.
  if (g.isOver) summaryShownFor = g.record.id;
  orientation = g.playerColor;
  localStorage.setItem(CURRENT_KEY, g.record.id);
  render();
  void g.start();
  void syncWakeLock();
}

/**
 * Conecta a una sala y, solo si sale bien, deja la partida anterior. Devuelve
 * null, el error, o undefined si mientras tanto se eligió otra cosa.
 */
async function startOnline(start: OnlineStart): Promise<Error | null | undefined> {
  const current = online();
  // Ya estás en esa sala: entrar otra vez sería jugar contra ti.
  if ('join' in start && current && !current.isOver && current.net.code === start.join.code.toUpperCase()) {
    leaveGame();
    return null;
  }
  const seq = ++startSeq;
  if (!('resume' in start)) el.status.textContent = 'Conectando con el servidor…';
  let next: OnlineGame;
  try {
    next = await OnlineGame.connect(engine, gameEvents, start);
  } catch (err) {
    if (seq !== startSeq) return undefined;
    if (game) render();
    else el.status.textContent = 'Sin partida';
    return err instanceof Error ? err : new Error(String(err));
  }
  if (seq !== startSeq) {
    next.dispose();
    return undefined;
  }
  leaveGame();
  dropSentInvite();
  game?.dispose();
  setGame(next);
  return null;
}

/** Tu perfil para la IA que te conoce; solo si la partida lo usa. */
async function profileFor(opts: ConstructorParameters<typeof Game>[2]): Promise<PlayerProfile | null> {
  const wants = 'resume' in opts ? opts.resume.aiExploit : opts.exploit;
  return wants ? buildProfile(await allGames()) : null;
}

async function startGame(opts: ConstructorParameters<typeof Game>[2]) {
  startSeq++;
  leaveGame();
  dropSentInvite();
  game?.dispose();
  review = null;
  const profile = await profileFor(opts);
  game = new Game(
    engine,
    {
      onChange: () => {
        render();
        if (onHome()) renderContinue();
        void maybeShowSummary();
      },
      onThinking: () => {
        renderStatus();
        syncMesa();
      },
      onAnalysis: () => render(),
      onError: (msg) => {
        el.status.textContent = msg;
      },
    },
    opts,
    profile,
  );
  setGame(game);
}

// --- Nueva partida -----------------------------------------------------------

function selectedMode(): 'ai' | 'human' {
  return el.dlgNew.querySelector<HTMLInputElement>('input[name=mode]:checked')?.value === 'human' ? 'human' : 'ai';
}

/** Ritmos del selector, agrupados (en salas hay alguno más). */
function fillClockOptions(human: boolean, value: string) {
  const sel = $<HTMLSelectElement>('game-clock');
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'Sin reloj';
  const groups = TIME_GROUPS.map((g) => {
    const og = document.createElement('optgroup');
    og.label = g.name;
    for (const o of g.options) {
      if (o.online && !human) continue;
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      og.append(opt);
    }
    return og;
  });
  sel.replaceChildren(none, ...groups);
  sel.value = value;
  if (sel.value !== value) sel.value = '';
}

const selectedWhere = (): 'online' | 'local' =>
  el.dlgNew.querySelector<HTMLInputElement>('input[name=where]:checked')?.value === 'local' ? 'local' : 'online';

function selectedVariant(): '' | '960' {
  return el.dlgNew.querySelector<HTMLInputElement>('input[name=variant]:checked')?.value === '960' ? '960' : '';
}

function syncVariantUi() {
  $('variant-hint').hidden = selectedVariant() !== '960';
}

function syncModeUi() {
  const human = selectedMode() === 'human';
  const here = human && selectedWhere() === 'local';
  const net = human && !here;
  const p = readPrefs();
  fillClockOptions(human, (here ? p.localClock : human ? p.clock : p.aiClock) ?? '');
  $('clock-label').textContent = net ? 'Reloj (cuenta el de quien crea la sala)' : 'Reloj';
  const variant = (here ? p.localVariant : human ? p.netVariant : p.variant) === '960' ? '960' : '';
  el.dlgNew.querySelector<HTMLInputElement>(`input[name=variant][value="${variant}"]`)!.checked = true;
  syncVariantUi();
  $('ai-options').hidden = human;
  $('where-field').hidden = !human;
  $('color-field').hidden = here;
  $('human-options').hidden = !net;
  $('local-options').hidden = !here;
  $('btn-start-ai').hidden = human;
  $('btn-start-local').hidden = !here;
  $('btn-create').hidden = !net;
  $('btn-join').hidden = !net;
}

el.dlgNew.querySelectorAll('input[name=mode], input[name=where]').forEach((r) => r.addEventListener('change', syncModeUi));
el.dlgNew.querySelectorAll('input[name=variant]').forEach((r) => r.addEventListener('change', syncVariantUi));

function loadPrefs() {
  const p = readPrefs();
  if (p.level) el.level.value = String(p.level);
  $<HTMLInputElement>('opt-exploit').checked = p.exploit ?? false;
  void allGames().then((games) => {
    const n = profileMoves(games);
    $('exploit-hint').textContent =
      n >= MIN_PROFILE_MOVES
        ? `Aprende de ${n} jugadas tuyas ya analizadas. No juega más fuerte que el nivel: juega más incómodo.`
        : `Aún no te conoce: necesita ${MIN_PROFILE_MOVES} jugadas tuyas analizadas y tiene ${n}. Hasta entonces juega como la IA normal.`;
  });
  if (p.name) el.netName.value = p.name;
  $<HTMLInputElement>('local-white').value = p.localWhite ?? '';
  $<HTMLInputElement>('local-black').value = p.localBlack ?? '';
  $<HTMLInputElement>('opt-local-flip').checked = p.localFlip ?? false;
  // Sin conexión solo se puede jugar en este teléfono.
  const offline = !navigator.onLine;
  el.dlgNew.querySelector<HTMLInputElement>('input[name=where][value=online]')!.disabled = offline;
  el.dlgNew.querySelector<HTMLInputElement>(`input[name=where][value=${offline ? 'local' : p.where ?? 'online'}]`)!.checked = true;
  const mode = el.dlgNew.querySelector<HTMLInputElement>(`input[name=mode][value="${p.mode ?? 'ai'}"]`);
  if (mode) mode.checked = true;
  syncModeUi();
  if (p.color) {
    const radio = el.dlgNew.querySelector<HTMLInputElement>(`input[name=color][value="${p.color}"]`);
    if (radio) radio.checked = true;
  }
  el.levelOut.textContent = el.level.value;
}

el.level.addEventListener('input', () => (el.levelOut.textContent = el.level.value));

/**
 * Abre "Nueva partida". `mode` fija el rival (desde el menú) y oculta el
 * selector; sin él, se puede elegir. `error` reabre tras un fallo al conectar.
 */
function openNewGame(error?: string, mode?: 'ai' | 'human') {
  if (!error && game && !game.isOver && game.record.moves.length > 0) {
    const msg = online()
      ? 'Si sales, la partida en red cuenta como abandono (pierdes). ¿Empezar otra?'
      : 'La partida actual quedará como abandonada en el historial. ¿Empezar otra?';
    if (!confirm(msg)) return;
  }
  if (!error) {
    loadPrefs();
    if (mode) {
      el.dlgNew.querySelector<HTMLInputElement>(`input[name=mode][value=${mode}]`)!.checked = true;
      syncModeUi();
    }
    el.modeField.hidden = !!mode;
    el.newTitle.textContent = mode === 'ai' ? 'Contra la IA' : mode === 'human' ? 'Contra una persona' : 'Nueva partida';
  }
  el.netError.textContent = error ?? '';
  el.netError.hidden = !error;
  el.dlgNew.showModal();
}

el.dlgNew.addEventListener('close', async () => {
  const action = el.dlgNew.returnValue;
  if (action !== 'start' && action !== 'local' && action !== 'create' && action !== 'join') return;
  const choice = el.dlgNew.querySelector<HTMLInputElement>('input[name=color]:checked')!.value;
  const level = Number(el.level.value);
  const name = el.netName.value.trim();
  const clockPref = $<HTMLSelectElement>('game-clock').value;
  const variant = selectedVariant();
  const exploit = $<HTMLInputElement>('opt-exploit').checked;
  writePrefs({ level, color: choice, mode: selectedMode(), name, exploit });
  if (action === 'local') {
    const whiteName = $<HTMLInputElement>('local-white').value.trim();
    const blackName = $<HTMLInputElement>('local-black').value.trim();
    writePrefs({
      where: 'local',
      localWhite: whiteName,
      localBlack: blackName,
      localClock: clockPref,
      localVariant: variant,
      localFlip: $<HTMLInputElement>('opt-local-flip').checked,
    });
    startLocal({ whiteName, blackName, timeControl: clockPref || undefined, startFen960: variant === '960' ? startFen960Random() : undefined });
    showView('game');
    return;
  }
  if (selectedMode() === 'human') writePrefs({ where: 'online' });
  if (action === 'start') {
    writePrefs({ aiClock: clockPref, variant });
    const playerColor: Color = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : (choice as Color);
    const startFen960 = variant === '960' ? startFen960Random() : undefined;
    await startGame({ playerColor, aiLevel: level, exploit, timeControl: clockPref || undefined, startFen960 });
    showView('game');
    return;
  }
  if (action === 'create') writePrefs({ clock: clockPref, netVariant: variant });
  const code = el.netCode.value.trim().toUpperCase();
  if (action === 'join' && !/^[A-Z0-9]{6}$/.test(code)) return openNewGame('Escribe el código de 6 caracteres que te pasaron.');
  const error = await startOnline(
    action === 'create'
      ? { create: { name, color: choice as Color | 'random', clock: parseClock(clockPref), ...(variant ? { variant } : {}) } }
      : { join: { code, name } },
  );
  if (error === undefined) return;
  if (error) openNewGame(error.message);
  else {
    el.netCode.value = '';
    showView('game');
  }
});

// Enter en un campo pulsaría «Cancelar», que es el primer botón del formulario.
for (const id of ['local-white', 'local-black'])
  $(id).addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    $(id === 'local-white' ? 'local-black' : 'btn-start-local').focus();
  });
$('btn-new').addEventListener('click', () => openNewGame());
el.draw.addEventListener('click', () => {
  const og = online();
  if (og && !og.isOver && confirm('¿Ofrecer tablas a tu rival?')) og.offerDraw();
});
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

/** El historial es una pestaña del inicio (también desde la partida). */
function openHistory() {
  if (review) exitReview();
  showView('home');
  showHomeTab('history');
}

async function renderHistory() {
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
    row('Contra la IA normal', bucket(s.byAi.normal)),
    row('Contra la IA que te conoce', bucket(s.byAi.exploit)),
  );
  for (const [kind, label] of Object.entries(TACTIC_LABEL)) {
    const n = s.tactics[kind as keyof typeof s.tactics];
    grid.append(row(label.many[0].toUpperCase() + label.many.slice(1), String(n)));
  }
  if (s.firstMovesWhite.length) grid.append(row('Abres con blancas', s.firstMovesWhite.map(([m, n]) => `${m} ×${n}`).join(', ')));
  if (s.repliesBlack.length) grid.append(row('Respondes con negras', s.repliesBlack.map(([m, n]) => `${m} ×${n}`).join(', ')));
  el.stats.replaceChildren(grid);

  historyList.render(games, isWide());
}

// --- Importar ------------------------------------------------------------------

const importFile = $<HTMLInputElement>('import-file');
$('btn-import-json').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  importFile.value = ''; // permite volver a elegir el mismo archivo
  if (!file) return;
  const msg = $('import-msg');
  msg.hidden = false;
  msg.className = 'import-msg';
  try {
    if (file.size > MAX_IMPORT_BYTES) throw new Error('El archivo es demasiado grande (máximo 20 MB).');
    const { games, invalid, favorites } = parseImport(await file.text());
    const { added, duplicates } = await importGames(games);
    addFavs(favorites);
    const parts = [`${added} ${added === 1 ? 'partida importada' : 'partidas importadas'}`];
    if (duplicates) parts.push(`${duplicates} ya estaban`);
    if (invalid) parts.push(`${invalid} no válidas, ignoradas`);
    const fresh = await refreshAchievements();
    if (fresh.length) parts.push(`${fresh.length} ${fresh.length === 1 ? 'logro nuevo' : 'logros nuevos'}: ${fresh.map((a) => a.title).join(', ')}`);
    msg.textContent = parts.join(' · ') + '.';
    await renderHistory();
    void renderHome();
    scheduleSync();
  } catch (err) {
    msg.className = 'import-msg error';
    msg.textContent = err instanceof Error ? err.message : 'No se pudo importar el archivo.';
  }
});

$('btn-history').addEventListener('click', openHistory);
$('btn-export-json').addEventListener('click', () => void exportJson());
$('btn-export-pgn').addEventListener('click', () => void exportPgn());

// --- Invitaciones -------------------------------------------------------------

function inviteUrl(code: string): string {
  const u = new URL(location.href);
  u.search = `?sala=${code}`;
  u.hash = '';
  return u.toString();
}

async function shareInvite(code: string, btn: HTMLButtonElement) {
  const url = inviteUrl(code);
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Ajedrez', text: `Juega conmigo al ajedrez. Código de sala: ${code}`, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    btn.textContent = 'Enlace copiado';
  } catch (err) {
    // Cancelar el menú de compartir no es un error.
    if ((err as Error)?.name !== 'AbortError') btn.textContent = url;
  }
}

/** Código de sala si se abrió la app con un enlace de invitación. */
function takeInvite(): string | null {
  const url = new URL(location.href);
  const code = (url.searchParams.get('sala') ?? '').toUpperCase();
  if (!url.searchParams.has('sala')) return null;
  url.searchParams.delete('sala');
  history.replaceState(null, '', url.toString());
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

/** Atajo del icono de la app (manifest "shortcuts"): ?abrir=ia | amigos. Un aviso tocado: invitacion. */
function takeShortcut(): 'ia' | 'amigos' | 'invitacion' | null {
  const url = new URL(location.href);
  const v = url.searchParams.get('abrir');
  if (v === null) return null;
  url.searchParams.delete('abrir');
  history.replaceState(null, '', url.toString());
  return v === 'ia' || v === 'amigos' || v === 'invitacion' ? v : null;
}

function openInvite(code: string) {
  loadPrefs();
  el.dlgNew.querySelector<HTMLInputElement>('input[name=mode][value=human]')!.checked = true;
  syncModeUi();
  el.netCode.value = code;
  el.netError.hidden = true;
  el.modeField.hidden = true;
  el.newTitle.textContent = 'Te invitaron a jugar';
  el.dlgNew.showModal();
  (el.netName.value ? $('btn-join') : el.netName).focus();
}

// --- Menú principal ------------------------------------------------------------

type View = 'home' | 'game';
/** Pestañas del inicio (barra de abajo). */
type HomeTab = 'play' | 'history' | 'friends' | 'me';
const HOME_TABS: HomeTab[] = ['play', 'history', 'friends', 'me'];
let homeTab: HomeTab = 'play';
/** Versión nueva lista: el aviso sale solo en el inicio, nunca en una partida. */
let updateReady = false;
let updateDismissed = false;

const onHome = () => document.body.classList.contains('view-home');
/** La lista de amigos está a la vista: la consulta periódica va más deprisa. */
const friendsVisible = () => onHome() && homeTab === 'friends';

function showView(v: View) {
  document.body.classList.toggle('view-home', v === 'home');
  document.body.classList.toggle('view-game', v === 'game');
  syncSide();
  if (v === 'home') {
    renderHome();
    refreshHomeTab();
  } else render();
  void syncWakeLock();
  syncUpdateBar();
  poller.setFast(friendsVisible() || waitingFriend());
  window.scrollTo(0, 0);
}

function showHomeTab(t: HomeTab) {
  const changed = t !== homeTab;
  homeTab = t;
  for (const x of HOME_TABS) {
    $(`tp-${x}`).hidden = x !== t;
    $(`tb-${x}`).setAttribute('aria-selected', String(x === t));
  }
  if (changed) {
    $('import-msg').hidden = true;
    frMsg('');
  }
  refreshHomeTab();
  if (t === 'friends') {
    poller.kick();
    void refreshPush();
  }
  poller.setFast(friendsVisible() || waitingFriend());
  if (changed) window.scrollTo(0, 0);
  if (changed && t === 'play') void renderWide();
}

/** Vuelve a pintar la pestaña visible con los datos de ahora. */
function refreshHomeTab() {
  if (homeTab === 'history') void renderHistory();
  else if (homeTab === 'friends') renderFriends();
  else if (homeTab === 'me') void renderMyProfile();
}

/** Deja el reto, los entrenadores y el repaso; la partida sigue a medias. */
function leaveGame() {
  if (pz) exitPuzzle();
  if (th) exitThreat();
  if (fin) exitFinish();
  if (review) exitReview();
}

/** En PC las secciones también están a la vista durante la partida. */
function goTab(t: HomeTab) {
  const fromGame = !onHome();
  if (fromGame) leaveGame();
  showHomeTab(t);
  if (fromGame) showView('home');
}

for (const t of HOME_TABS) $(`tb-${t}`).addEventListener('click', () => goTab(t));
$('home-me').addEventListener('click', () => showHomeTab('me'));
$('side-me').addEventListener('click', () => goTab('me'));
$('latest-all').addEventListener('click', () => showHomeTab('history'));
$('mesa-ai').addEventListener('click', () => openNewGame(undefined, 'ai'));

/** Datos del menú: partida en curso y resumen del historial. */
async function renderHome() {
  void renderDailyCard();
  const prefs = readPrefs();
  $('m-ai-info').textContent = `Nivel ${prefs.level ?? 3}${prefs.exploit ? ' · la que te conoce' : ''}${prefs.aiClock ? ` · ${prefs.aiClock}` : ''}${prefs.variant === '960' ? ' · 960' : ''} · análisis de cada jugada`;
  renderContinue();
  void renderWide();
  try {
    const s = computeStats(await allGames());
    const parts = [`${s.games} ${s.games === 1 ? 'partida' : 'partidas'}`, `${s.wins} G · ${s.draws} T · ${s.losses} P`];
    if (s.accuracy !== null) parts.push(`precisión ${s.accuracy} %`);
    $('m-stats').textContent = s.games ? parts.join(' · ') : 'Aún no hay partidas';
    $('side-me-sub').textContent = `${s.games} ${s.games === 1 ? 'partida' : 'partidas'}`;
    if (achievements.length) {
      $('m-ach-info').textContent = `${achievements.filter((a) => a.done).length} de ${achievements.length} conseguidos`;
    }
  } catch {
    // Sin IndexedDB: el menú funciona igual.
  }
}

/** El botón «Continuar partida»: solo con una partida a medias. */
function renderContinue() {
  const g = game;
  const ongoing = g && !g.isOver;
  const cont = $<HTMLButtonElement>('m-continue');
  cont.hidden = !ongoing;
  if (g && ongoing) {
    const r = g.record;
    const net = online()?.net;
    const rival = r.mode === 'local' ? `En este ${isWide() ? 'dispositivo' : 'teléfono'}: ${localName(r, 'w')} – ${localName(r, 'b')}`
      : net ? `contra ${net.opponentName ?? 'tu rival'} · sala ${net.code}` : `contra la IA, nivel ${r.aiLevel}`;
    const n = Math.ceil(r.moves.length / 2);
    $('m-continue-info').textContent = `${rival}${gameTags(r)} · ${n === 0 ? 'sin empezar' : `${n} ${n === 1 ? 'jugada' : 'jugadas'}`}`;
  }
}

$('m-continue').addEventListener('click', () => showView('game'));
$('m-ai').addEventListener('click', () => openNewGame(undefined, 'ai'));
$('m-human').addEventListener('click', () => openNewGame(undefined, 'human'));
$('btn-menu').addEventListener('click', () => {
  leaveGame();
  showView('home');
});
/** Sin conexión: el menú lo dice y desactiva lo que necesita internet. */
function renderConnectivity() {
  const offline = !navigator.onLine;
  const where = isWide() ? 'dispositivo' : 'teléfono';
  $('m-offline').hidden = !offline;
  $('m-offline').textContent = `Sin conexión: puedes jugar contra la IA o con alguien en este ${where}, y repasar tu historial. Las salas en línea necesitan internet.`;
  $('where-local').textContent = `En este ${where}`;
  $('m-human-info').textContent = offline
    ? `Sin conexión: solo en este ${where}`
    : isWide()
      ? 'En línea o en este dispositivo'
      : 'En línea o en este mismo teléfono';
}
window.addEventListener('online', renderConnectivity);
window.addEventListener('offline', renderConnectivity);
renderConnectivity();
// Al cambiar de tamaño entre PC y móvil hay cosas que se pintan de otra manera.
wideQuery.addEventListener('change', () => {
  renderConnectivity();
  renderContinue();
  syncSide();
  void renderWide();
  void renderHistory();
});
for (const px of [1200, 1600]) matchMedia(`(min-width: ${px}px)`).addEventListener('change', syncSide);

engine.ready.then(
  () => ($('m-engine').textContent = 'Motor de análisis listo'),
  () => ($('m-engine').textContent = 'No se pudo cargar el motor de análisis'),
);

// --- Logros -------------------------------------------------------------------

let achievements: AchievementState[] = [];

const unlocked = () => new Set(achievements.filter((a) => a.done).map((a) => a.id));

/** Recalcula los logros desde el historial. Devuelve los recién conseguidos. */
async function refreshAchievements(): Promise<AchievementState[]> {
  try {
    achievements = evaluate(await allGames(), loadDaily(), loadThreats().hits);
  } catch {
    return [];
  }
  const fresh = takeNew(achievements);
  applyCurrentTheme();
  return fresh;
}

/** Qué desbloquea cada logro: temas de apariencia, banners y avatares. */
function rewardOf(id: string): string | null {
  const b = BOARD_THEMES.find((t) => t.unlock === id);
  const p = PIECE_THEMES.find((t) => t.unlock === id);
  const banner = BANNERS.find((t) => t.unlock === id);
  const avatar = AVATARS.find((t) => t.unlock === id);
  const parts = [b && `tablero ${b.name}`, p && `piezas ${p.name}`, banner && `banner ${banner.name}`, avatar && `avatar ${avatar.name}`].filter(Boolean);
  return parts.length ? new Intl.ListFormat('es').format(parts as string[]) : null;
}

function achievementTitle(id: string): string {
  return achievements.find((a) => a.id === id)?.title ?? id;
}

function openAchievements() {
  const done = achievements.filter((a) => a.done).length;
  $('ach-summary').textContent = `${done} de ${achievements.length} conseguidos`;
  const sorted = [...achievements].sort((a, b) => Number(b.done) - Number(a.done));
  $('ach-list').replaceChildren(
    ...sorted.map((a) => {
      const li = document.createElement('li');
      li.className = `ach ${a.done ? 'done' : 'locked'}`;
      const icon = document.createElement('span');
      icon.className = 'ach-icon';
      icon.innerHTML = pieceIcon(a.icon, 'w'); // SVG propio, sin texto del usuario
      const text = document.createElement('span');
      text.className = 'ach-text';
      const title = document.createElement('strong');
      title.textContent = a.title;
      const desc = document.createElement('small');
      desc.textContent = a.description;
      text.append(title, desc);
      const reward = rewardOf(a.id);
      if (reward) {
        const r = document.createElement('small');
        r.className = 'ach-reward';
        r.textContent = a.done ? `Desbloqueaste: ${reward}` : `Desbloquea: ${reward}`;
        text.appendChild(r);
      }
      if (a.progress && !a.done) {
        const bar = document.createElement('span');
        bar.className = 'ach-bar';
        bar.title = `${a.progress.current} de ${a.progress.target}`;
        const fill = document.createElement('span');
        fill.style.width = `${(100 * a.progress.current) / a.progress.target}%`;
        bar.appendChild(fill);
        const n = document.createElement('small');
        n.textContent = `${a.progress.current} de ${a.progress.target}`;
        text.append(bar, n);
      }
      li.append(icon, text);
      if (a.done) {
        const check = document.createElement('span');
        check.className = 'ach-check';
        check.textContent = '✓';
        check.setAttribute('aria-label', 'Conseguido');
        li.appendChild(check);
      }
      return li;
    }),
  );
  markSeen(achievements.filter((a) => a.done).map((a) => a.id));
  $<HTMLDialogElement>('dlg-achievements').showModal();
}

/** Bloque "logros nuevos" para el resumen de la partida o la importación. */
function newAchievementsBlock(fresh: AchievementState[]): HTMLElement {
  const box = document.createElement('div');
  box.className = 'new-achievements';
  const h = document.createElement('h3');
  h.textContent = fresh.length === 1 ? '¡Logro conseguido!' : `¡${fresh.length} logros conseguidos!`;
  const ul = document.createElement('ul');
  for (const a of fresh) {
    const li = document.createElement('li');
    const reward = rewardOf(a.id);
    li.textContent = `${a.title}: ${a.description}${reward ? ` Desbloquea ${reward}.` : ''}`;
    ul.appendChild(li);
  }
  box.append(h, ul);
  return box;
}

// --- Apariencia ----------------------------------------------------------------

let themeChoice: ThemeChoice = loadTheme();

/** Imagen que va sobre las casillas: la textura, o el tablero pintado de un mundo. */
async function boardImage(t: BoardTheme, size?: number): Promise<{ href: string | null; art: boolean }> {
  const art = t.art ? await boardArtUrl(t.art, t.light, t.dark, size) : null;
  return { href: art ?? textureUrl(t.texture), art: !!art };
}

function applyCurrentTheme() {
  const effective = applyTheme(themeChoice, unlocked());
  const theme = BOARD_THEMES.find((t) => t.id === effective.board)!;
  // Los pintados tardan un instante la primera vez: mientras, los dos colores.
  setBoardTexture(textureUrl(theme.texture));
  if (theme.art)
    void boardImage(theme).then(({ href, art }) => {
      if (applyTheme(themeChoice, unlocked()).board === theme.id) setBoardTexture(href, art);
    });
  for (const b of themedBoards) b.invalidate();
  paintMenuIcons();
  render();
  // Los tableritos y el tablero del historial se rehacen con lo elegido.
  if (onHome() && homeTab === 'play') void renderWide();
  if (onHome() && homeTab === 'history') void renderHistory();
  const b = BOARD_THEMES.find((t) => t.id === effective.board)!;
  const p = PIECE_THEMES.find((t) => t.id === effective.pieces)!;
  $('m-look-info').textContent = `Tablero ${b.name} · piezas ${p.name}`;
}

function paintMenuIcons() {
  document.querySelectorAll<HTMLElement>('.menu-icon, .tb-icon').forEach((icon) => {
    icon.innerHTML = pieceIcon(icon.dataset.piece as PieceType, 'w');
  });
  paintHomeAvatar();
}

/** Tu avatar arriba a la derecha del inicio (lleva a la pestaña Tú). */
function paintHomeAvatar() {
  const svg = avatarSvg(effectiveAvatar(loadAvatar(), unlocked())); // SVG generado aquí
  $('home-me').innerHTML = svg;
  $('side-me-av').innerHTML = svg;
}

/** Mini tablero 4x4 con unas piezas, con el tema actual. */
function previewSvg(): string {
  const layout: [number, number, PieceType, 'w' | 'b'][] = [
    [0, 0, 'r', 'b'], [1, 0, 'k', 'b'], [3, 1, 'p', 'b'], [2, 1, 'n', 'b'],
    [1, 2, 'b', 'w'], [0, 3, 'q', 'w'], [2, 3, 'k', 'w'], [3, 2, 'p', 'w'],
  ];
  let svg = '<svg viewBox="0 0 400 400">';
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) svg += `<rect class="sq ${(r + c) % 2 ? 'dark' : 'light'}" x="${c * 100}" y="${r * 100}" width="100" height="100"/>`;
  const theme = BOARD_THEMES.find((b) => b.id === applyTheme(themeChoice, unlocked()).board)!;
  svg += boardLayer(theme, 400, 800);
  for (const [c, r, t, col] of layout) svg += `<svg x="${c * 100}" y="${r * 100}" width="100" height="100" viewBox="0 0 100 100">${pieceSvg(t, col)}</svg>`;
  return svg + '</svg>';
}

/**
 * Lo que va sobre las casillas en una vista previa. Las texturas se estiran a
 * `size`; los tableros pintados miden `artSize`, para que casen las casillas,
 * y en las muestras pequeñas usan una imagen de `px` de lado.
 */
function boardLayer(t: BoardTheme, size: number, artSize: number, px?: number): string {
  if (t.art) {
    // Se rellena cuando la imagen está lista.
    const id = `${t.art}-${px ?? 'grande'}`;
    void boardImage(t, px).then(({ href }) => {
      if (href) document.querySelectorAll(`image[data-art="${id}"]`).forEach((i) => i.setAttribute('href', href));
    });
    return `<image data-art="${id}" width="${artSize}" height="${artSize}"/>`;
  }
  const tex = textureUrl(t.texture);
  return tex ? `<image href="${tex}" width="${size}" height="${size}" preserveAspectRatio="none" opacity="0.55" style="mix-blend-mode: multiply"/>` : '';
}

function lockNote(unlock: string | undefined): string | null {
  return unlock && !unlocked().has(unlock) ? `Logro: ${achievementTitle(unlock)}` : null;
}

function openAppearance() {
  const effective = applyTheme(themeChoice, unlocked());
  $('look-preview').innerHTML = previewSvg();

  const option = (label: string, svg: string, selected: boolean, lock: string | null, onPick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'look-opt';
    b.setAttribute('aria-pressed', String(selected));
    b.innerHTML = svg; // SVG generado aquí, sin texto del usuario
    const name = document.createElement('span');
    name.textContent = label;
    b.appendChild(name);
    if (lock) {
      b.disabled = true;
      const note = document.createElement('small');
      note.textContent = `🔒 ${lock}`;
      b.appendChild(note);
    }
    b.onclick = onPick;
    return b;
  };

  $('look-boards').replaceChildren(
    ...BOARD_THEMES.map((t) => {
      let sq = '<svg viewBox="0 0 200 100">';
      for (let i = 0; i < 8; i++) sq += `<rect x="${(i % 4) * 50}" y="${Math.floor(i / 4) * 50}" width="50" height="50" fill="${(i + Math.floor(i / 4)) % 2 ? t.dark : t.light}"/>`;
      return option(t.name, sq + boardLayer(t, 200, 400, 448) + '</svg>', t.id === effective.board, lockNote(t.unlock), () => pickTheme({ ...themeChoice, board: t.id }));
    }),
  );
  $('look-pieces').replaceChildren(
    ...PIECE_THEMES.map((t) => {
      const vars = pieceVars(t).map(([k, v]) => `${k}:${v}`).join(';');
      const svg =
        `<svg viewBox="0 0 200 100" class="${t.glow ? 'glow' : ''}" style="${vars}">` +
        '<rect class="sq light" width="100" height="100"/><rect class="sq dark" x="100" width="100" height="100"/>' +
        `<svg width="100" height="100" viewBox="0 0 100 100">${pieceSvg('n', 'w', t.set)}</svg>` +
        `<svg x="100" width="100" height="100" viewBox="0 0 100 100">${pieceSvg('k', 'b', t.set)}</svg></svg>`;
      return option(t.name, svg, t.id === effective.pieces, lockNote(t.unlock), () => pickTheme({ ...themeChoice, pieces: t.id }));
    }),
  );
  const dlg = $<HTMLDialogElement>('dlg-appearance');
  const wasOpen = dlg.open;
  if (!wasOpen) dlg.showModal();
  // El foco va a la opción elegida (no a la primera de la lista, que parecería marcada).
  if (!wasOpen) $('look-boards').querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

function pickTheme(t: ThemeChoice) {
  themeChoice = t;
  saveTheme(t);
  touchSettings();
  scheduleSync();
  applyCurrentTheme();
  openAppearance();
}

const soundBox = $<HTMLInputElement>('opt-sound');
soundBox.checked = soundEnabled();
soundBox.addEventListener('change', () => {
  setSoundEnabled(soundBox.checked);
  if (soundBox.checked) {
    unlockAudio();
    play('move');
  }
});
// El audio solo se puede activar tras un gesto del usuario.
document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });

$('m-achievements').addEventListener('click', openAchievements);
$('m-appearance').addEventListener('click', openAppearance);
document.querySelectorAll<HTMLButtonElement>('dialog [data-close]').forEach((b) =>
  b.addEventListener('click', () => b.closest('dialog')!.close()),
);

// --- Cuenta --------------------------------------------------------------------

const accDlg = $<HTMLDialogElement>('dlg-account');
/** Código de recuperación pendiente de que el usuario confirme que lo guardó. */
let pendingCode: { code: string; fromRecovery: boolean } | null = null;
let syncTimer = 0;
let syncError = '';

function scheduleSync(delay = 1500) {
  if (!cachedUser() || !navigator.onLine || !accountsSupported()) return;
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => void runSync(), delay);
}

async function runSync(): Promise<SyncResult | null> {
  try {
    const r = await sync();
    syncError = '';
    if (r.themeChanged) {
      themeChoice = loadTheme();
      applyCurrentTheme();
    }
    if (r.bannerChanged) {
      bannerChoice = loadBanner();
      avatarChoice = loadAvatar();
      paintHomeAvatar();
      if (onHome() && homeTab === 'me') void renderMyProfile();
    }
    if (r.favsChanged) {
      paintStars();
      if (onHome() && homeTab === 'history') await renderHistory();
    }
    await pushProfile(await myPublicProfile()).catch(() => undefined);
    if (r.downloaded || r.dailyChanged) {
      await refreshAchievements();
      void renderHome();
      if (onHome() && homeTab === 'history') await renderHistory();
    }
    return r;
  } catch (e) {
    syncError = e instanceof AccountError ? e.message : 'No se pudo sincronizar.';
    return null;
  } finally {
    renderAccountInfo();
    if (accDlg.open && !pendingCode) renderAccount();
  }
}

function syncText(): string {
  if (syncError) return `Sin sincronizar: ${syncError}`;
  const t = lastSync();
  if (!t) return 'Aún no se ha sincronizado.';
  const mins = Math.round((Date.now() - t) / 60000);
  const when = mins < 1 ? 'ahora mismo' : mins < 60 ? `hace ${mins} min` : new Date(t).toLocaleString();
  return `Última sincronización: ${when}.`;
}

function renderAccountInfo() {
  const user = cachedUser();
  $('side-me-name').textContent = user ?? 'Tú';
  const info = $('m-account-info');
  if (!accountsSupported()) info.textContent = 'No disponible en este navegador';
  else if (!user) info.textContent = 'Guarda tus partidas en la nube';
  else info.textContent = `${user} · ${syncError ? 'sin sincronizar' : lastSync() ? 'partidas a salvo' : 'pendiente de sincronizar'}`;
}

function renderAccount() {
  const user = cachedUser();
  $('acc-code').hidden = !pendingCode;
  $('acc-out').hidden = !!pendingCode || !!user;
  $('acc-in').hidden = !!pendingCode || !user;
  if (pendingCode) {
    $('acc-code-value').textContent = pendingCode.code;
    $('acc-code-addkey').hidden = !pendingCode.fromRecovery;
  }
  if (!user) {
    // Que no quede a la vista la lista de la cuenta anterior.
    $<HTMLDetailsElement>('acc-keys').open = false;
    $('acc-key-list').replaceChildren();
  }
  if (user) {
    $('acc-name').textContent = user;
    $('acc-sync-status').textContent = syncText();
  }
}

function accMsg(text: string, error = false) {
  const m = $('acc-msg');
  m.textContent = text;
  m.classList.toggle('error', error);
  m.hidden = !text;
}

/** Ejecuta una acción de la cuenta con los botones bloqueados y el error a la vista. */
async function accAction(fn: () => Promise<string | void>) {
  const buttons = [...accDlg.querySelectorAll<HTMLButtonElement>('button:not([data-close])')];
  buttons.forEach((b) => (b.disabled = true));
  accMsg('');
  try {
    const text = await fn();
    if (text) accMsg(text);
  } catch (e) {
    accMsg(e instanceof AccountError ? e.message : 'Algo salió mal. Inténtalo de nuevo.', true);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
    renderAccount();
    renderAccountInfo();
    // Tras entrar empieza a consultar amigos; tras salir, para.
    if (cachedUser()) poller.kick();
    else poller.stop();
    friendsChanged();
    void refreshPush();
  }
}

function openAccount() {
  accMsg('');
  renderAccount();
  if (!accountsSupported()) {
    accMsg('Este navegador no permite llaves de acceso. Las cuentas funcionan en la app publicada con un navegador actual.', true);
    accDlg.querySelectorAll<HTMLButtonElement>('section button').forEach((b) => (b.disabled = true));
  } else if (navigator.onLine) {
    // Comprueba que la sesión sigue viva (quizá se cerró desde otro sitio).
    refreshUser().then(
      () => (renderAccount(), renderAccountInfo()),
      () => undefined,
    );
  }
  if (!accDlg.open) accDlg.showModal();
}

$('m-account').addEventListener('click', openAccount);

// --- Instalar como app ------------------------------------------------------------
// En Android, "Añadir a pantalla de inicio" puede dejar solo un acceso directo.
// El aviso propio del navegador (beforeinstallprompt) instala la app de verdad:
// sale en el cajón de apps y en Ajustes > Aplicaciones. Solo llega si la página
// es instalable y aún no está instalada.

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installPrompt: InstallPrompt | null = null;
const installBtn = $<HTMLButtonElement>('m-install');
const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
// iPhone y iPad (también el iPad que se presenta como Mac) no tienen ese aviso:
// solo se instala desde Compartir en Safari.
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // sin la barra automática: el botón del menú la sustituye
  installPrompt = e as InstallPrompt;
  installBtn.hidden = false;
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installBtn.hidden = true;
});
if (isIos && !standalone()) {
  installBtn.hidden = false;
  $('m-install-info').textContent = 'En Safari: botón Compartir y luego "Añadir a pantalla de inicio"';
}
installBtn.addEventListener('click', async () => {
  if (!installPrompt) return; // iPhone: el texto ya dice cómo hacerlo
  const p = installPrompt;
  installPrompt = null;
  await p.prompt();
  await p.userChoice;
  // Aceptada o no, este aviso ya no sirve; el navegador manda otro si procede.
  installBtn.hidden = true;
});

$('acc-register').addEventListener('click', () =>
  accAction(async () => {
    const out = await register($<HTMLInputElement>('acc-username').value);
    pendingCode = { code: out.recoveryCode, fromRecovery: false };
    void runSync();
  }),
);

$('acc-login').addEventListener('click', () =>
  accAction(async () => {
    const user = await login();
    const r = await runSync();
    return r ? `Hola, ${user}. ${syncSummary(r)}` : `Hola, ${user}.`;
  }),
);

$('acc-recover').addEventListener('click', () =>
  accAction(async () => {
    const out = await recover($<HTMLInputElement>('acc-rec-user').value, $<HTMLInputElement>('acc-rec-code').value);
    $<HTMLInputElement>('acc-rec-code').value = '';
    pendingCode = { code: out.recoveryCode, fromRecovery: true };
    void runSync();
    return 'Has entrado. Tu código anterior ya no sirve: este es el nuevo.';
  }),
);

$('acc-code-copy').addEventListener('click', () =>
  accAction(async () => {
    if (!pendingCode) return;
    await navigator.clipboard.writeText(pendingCode.code).catch(() => {
      throw new AccountError('No se pudo copiar. Selecciona el código y cópialo a mano.');
    });
    return 'Código copiado.';
  }),
);

$('acc-code-addkey').addEventListener('click', () =>
  accAction(async () => {
    await addPasskey();
    $('acc-code-addkey').hidden = true;
    return 'Llave creada: la próxima vez entrarás con la huella.';
  }),
);

$('acc-code-done').addEventListener('click', () => {
  const recovered = pendingCode?.fromRecovery;
  pendingCode = null;
  accMsg('');
  renderAccount();
  // Tras recuperar la cuenta, lo siguiente es quitar la llave perdida.
  if (recovered) accKeys.open = true;
});

const accKeys = $<HTMLDetailsElement>('acc-keys');

async function renderKeys() {
  const day = (ms: number) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
  const keys = await listPasskeys();
  $('acc-key-list').replaceChildren(
    ...keys.map((k) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = `Llave del ${day(k.createdAt)}`;
      const used = document.createElement('small');
      used.textContent = k.lastUsedAt ? `Usada por última vez el ${day(k.lastUsedAt)}` : 'Sin usar desde que se creó';
      text.append(used);
      const b = twoStep('Quitar', '¿Seguro?', () =>
        accAction(async () => {
          await removePasskey(k.id);
          await renderKeys();
          return keys.length > 1
            ? 'Llave quitada. Se cerró la sesión en los demás dispositivos.'
            : 'Llave quitada. Era la única: añade otra en este dispositivo o guarda bien tu código de recuperación.';
        }),
        'ghost danger',
      );
      li.append(text, b);
      return li;
    }),
  );
}

accKeys.addEventListener('toggle', () => {
  if (accKeys.open) void accAction(renderKeys);
});

$('acc-close-others').addEventListener('click', () =>
  accAction(async () => {
    await closeOtherSessions();
    return 'Sesión cerrada en los demás dispositivos.';
  }),
);

function syncSummary(r: SyncResult): string {
  if (!r.uploaded && !r.downloaded) return 'Todo estaba al día.';
  const parts = [];
  if (r.uploaded) parts.push(`${r.uploaded} ${r.uploaded === 1 ? 'partida subida' : 'partidas subidas'}`);
  if (r.downloaded) parts.push(`${r.downloaded} ${r.downloaded === 1 ? 'partida recuperada' : 'partidas recuperadas'}`);
  return parts.join(' y ') + '.';
}

$('acc-sync').addEventListener('click', () =>
  accAction(async () => {
    const r = await runSync();
    if (!r) throw new AccountError(syncError);
    return syncSummary(r);
  }),
);

$('acc-addkey').addEventListener('click', () =>
  accAction(async () => {
    await addPasskey();
    if (accKeys.open) await renderKeys();
    return 'Llave añadida a tu cuenta.';
  }),
);

$('acc-newcode').addEventListener('click', () =>
  accAction(async () => {
    pendingCode = { code: await rotateRecoveryCode(), fromRecovery: false };
    return 'El código anterior ya no sirve.';
  }),
);

$('acc-logout').addEventListener('click', () =>
  accAction(async () => {
    await disablePush();
    await logout();
    return 'Sesión cerrada. Tus partidas siguen en este dispositivo.';
  }),
);

$('acc-delete').addEventListener('click', () =>
  accAction(async () => {
    await deleteAccount($<HTMLInputElement>('acc-del-confirm').value);
    $<HTMLInputElement>('acc-del-confirm').value = '';
    await disablePush();
    return 'Cuenta borrada. Tus partidas siguen en este dispositivo.';
  }),
);

window.addEventListener('online', () => scheduleSync(0));

// --- Perfil -------------------------------------------------------------------

const friendDlg = $<HTMLDialogElement>('dlg-friend');
let bannerChoice = loadBanner();
let avatarChoice = loadAvatar();

/** Lo que tus amigos ven de ti, calculado de tu historial (sin partidas). */
async function myPublicProfile(): Promise<PublicProfileInput> {
  const s = computeStats(await allGames());
  return {
    banner: effectiveBanner(bannerChoice, unlocked()),
    avatar: effectiveAvatar(avatarChoice, unlocked()),
    stats: { games: s.wins + s.draws + s.losses, wins: s.wins, draws: s.draws, losses: s.losses, accuracy: s.accuracy },
    achievements: [...unlocked()],
  };
}

function statsLine(st: PublicProfile['stats']): string {
  if (!st || !st.games) return 'Aún sin partidas terminadas';
  const parts = [`${st.games} ${st.games === 1 ? 'partida' : 'partidas'}`, `${st.wins} G · ${st.draws} T · ${st.losses} P`];
  if (st.accuracy !== null) parts.push(`precisión ${st.accuracy} %`);
  return parts.join(' · ');
}

/** Tarjeta con banner, avatar (emblema), nombre y resumen. Sin HTML del usuario. */
const FLAME_SVG =
  '<svg viewBox="0 0 12 14" aria-hidden="true"><path d="M6 .5C7.5 3 10.5 5 10.5 8.8a4.5 4.5 0 0 1-9 0C1.5 6.6 3 5.2 4 4.4c0 1.7.8 2.8 2 3C6.6 5 5.2 3 6 .5z" fill="currentColor"/></svg>';

/** Llama de racha del reto junto a un nombre: desde 2 días; dorada desde 7, encendida desde 30. */
function flame(n: number): HTMLElement[] {
  if (n < 2) return [];
  const el = document.createElement('span');
  el.className = `flame ${n >= 30 ? 'hot' : n >= 7 ? 'gold' : ''}`;
  el.innerHTML = FLAME_SVG; // SVG fijo
  el.append(String(n));
  el.title = `${n} días seguidos resolviendo el reto`;
  return [el];
}

function friendStreak(username: string): number {
  return liveStreak(poller.state?.friends.find((f) => f.username === username)?.daily);
}

function profileCard(name: string, banner: string, avatar: string, line: string, online?: boolean, streak = 0): HTMLElement {
  const card = document.createElement('div');
  card.className = 'pcard';
  card.innerHTML = bannerSvg(banner); // SVG generado aquí
  const body = document.createElement('div');
  body.className = 'pcard-body';
  const av = document.createElement('span');
  av.className = 'avatar';
  av.innerHTML = avatarSvg(avatar); // SVG generado aquí
  const n = document.createElement('p');
  n.className = 'pcard-name';
  n.textContent = name;
  n.append(...flame(streak));
  if (online !== undefined) {
    const dot = document.createElement('span');
    dot.className = `presence ${online ? 'on' : 'off'}`;
    dot.title = online ? 'En línea' : 'Desconectado';
    dot.setAttribute('aria-label', dot.title);
    n.appendChild(dot);
  }
  const l = document.createElement('p');
  l.className = 'pcard-line';
  l.textContent = line;
  body.append(av, n, l);
  card.appendChild(body);
  return card;
}

function statTiles(st: PublicProfile['stats'], achDone: number, extra?: [string, string]): HTMLElement[] {
  const tiles: [string, string][] = [
    ['Partidas', String(st?.games ?? 0)],
    ['Victorias', st && st.games ? `${st.wins} (${Math.round((100 * st.wins) / st.games)} %)` : '0'],
    ['Precisión media', st?.accuracy != null ? `${st.accuracy} %` : '—'],
    ['Logros', `${achDone} de ${ACHIEVEMENTS.length}`],
  ];
  if (extra) tiles.push(extra);
  return tiles.map(([label, value]) => row(label, value));
}

/** Iconos de los logros conseguidos (título al pasar por encima o al tocar). */
function achStrip(ids: string[]): HTMLElement[] {
  const done = ACHIEVEMENTS.filter((a) => ids.includes(a.id));
  if (!done.length) {
    const p = document.createElement('p');
    p.className = 'meta';
    p.textContent = 'Todavía ninguno.';
    return [p];
  }
  return done.map((a) => {
    const i = document.createElement('span');
    i.className = 'ach-icon';
    i.title = `${a.title}: ${a.description}`;
    i.setAttribute('role', 'img');
    i.setAttribute('aria-label', a.title);
    i.innerHTML = pieceIcon(a.icon, 'w'); // SVG propio
    return i;
  });
}

async function renderMyProfile() {
  const user = cachedUser();
  const banner = effectiveBanner(bannerChoice, unlocked());
  const avatar = effectiveAvatar(avatarChoice, unlocked());
  let st: PublicProfile['stats'] = null;
  try {
    st = (await myPublicProfile()).stats;
  } catch {
    // Sin IndexedDB: el perfil se ve igual, sin números.
  }
  $('pf-card').replaceChildren(profileCard(user ?? 'Tú', banner, avatar, statsLine(st), undefined, currentStreak(loadDaily())));
  const done = achievements.filter((a) => a.done).map((a) => a.id);
  $('pf-stats').replaceChildren(...statTiles(st, done.length));
  $('pf-ach').replaceChildren(...achStrip(done));
  $('pf-avatars').replaceChildren(
    ...AVATARS.map((a) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-opt';
      btn.setAttribute('aria-pressed', String(a.id === avatar));
      btn.innerHTML = avatarSvg(a.id); // SVG generado aquí
      const name = document.createElement('span');
      name.textContent = a.name;
      btn.appendChild(name);
      const lock = lockNote(a.unlock ?? undefined);
      if (lock) {
        btn.disabled = true;
        const note = document.createElement('small');
        note.textContent = `🔒 ${lock}`;
        btn.appendChild(note);
      }
      btn.onclick = () => {
        avatarChoice = a.id;
        saveAvatar(a.id);
        paintHomeAvatar();
        touchSettings();
        scheduleSync(500);
        void renderMyProfile();
      };
      return btn;
    }),
  );
  $('pf-banners').replaceChildren(
    ...BANNERS.map((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'banner-opt';
      btn.setAttribute('aria-pressed', String(b.id === banner));
      btn.innerHTML = bannerSvg(b.id, 'banner-thumb'); // SVG generado aquí
      const name = document.createElement('span');
      name.textContent = b.name;
      btn.appendChild(name);
      const lock = lockNote(b.unlock ?? undefined);
      if (lock) {
        btn.disabled = true;
        const note = document.createElement('small');
        note.textContent = `🔒 ${lock}`;
        btn.appendChild(note);
      }
      btn.onclick = () => {
        bannerChoice = b.id;
        saveBanner(b.id);
        touchSettings();
        scheduleSync(500);
        void renderMyProfile();
      };
      return btn;
    }),
  );
  $('pf-privacy').textContent = user
    ? 'Tus amigos ven esta tarjeta, tus números y tus logros. Tus partidas no las ve nadie.'
    : 'Sin cuenta, este perfil solo existe en este dispositivo.';
}

// --- Amigos -------------------------------------------------------------------

/** Invitaciones que el usuario cerró con "Ahora no" (no se vuelven a mostrar). */
const dismissedInvites = new Set<string>();
/** Invitación con la que se está entrando: un segundo toque no entra dos veces. */
let joining: string | null = null;

const poller = new FriendPoller(
  () => !!cachedUser() && accountsSupported(),
  () => friendsPolled(),
  () => friendsChanged(),
);

/** Se abrió la app tocando un aviso: si la invitación ya no vale, hay que decirlo. */
let openedFromPush = false;

/** Respuesta recién llegada del servidor (no un fallo de red). */
function friendsPolled() {
  friendsChanged();
  void clearNotifications().catch(() => undefined);
  if (openedFromPush && !poller.state?.invites.length) showToast('La invitación ya no está disponible.', null);
  openedFromPush = false;
}

function openFromPush() {
  openedFromPush = true;
  poller.kick();
}

onPushMessage((opened) => (opened ? openFromPush() : poller.kick()));

// --- Avisos con la app cerrada (pestaña Amigos) ---

function renderPush(status: PushStatus) {
  // En iPhone solo existen con la app instalada: se explica en vez de callar.
  const install = !status && isIos && !standalone() && !!cachedUser();
  $('fr-push').hidden = !status && !install;
  const btn = $<HTMLButtonElement>('fr-push-btn');
  btn.hidden = install || status === 'denied';
  btn.textContent = status === 'on' ? 'Desactivar' : 'Activar';
  btn.className = status === 'on' ? 'ghost' : '';
  btn.dataset.on = status === 'on' ? '1' : '';
  $('fr-push-info').textContent = install
    ? 'En iPhone y iPad hace falta instalar la app: Compartir › Añadir a pantalla de inicio.'
    : status === 'on'
      ? 'Activados en este dispositivo, también con la app cerrada.'
      : status === 'denied'
        ? 'Están bloqueados. Permite las notificaciones de la app en los ajustes del teléfono o del navegador.'
        : 'Entérate cuando un amigo te invite, aunque la app esté cerrada.';
}

async function refreshPush() {
  renderPush(await checkPush().catch(() => null));
}

$('fr-push-btn').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('fr-push-btn');
  btn.disabled = true;
  frMsg('');
  try {
    if (btn.dataset.on) {
      await disablePush();
      renderPush('off');
    } else renderPush(await enablePush());
  } catch (e) {
    frMsg(errText(e), true);
  } finally {
    btn.disabled = false;
  }
});

/** Hay una partida que se perdería al entrar en otra sala. */
const gameAtStake = () => !!game && !game.isOver && game.record.moves.length > 0;

function frMsg(text: string, error = false) {
  const m = $('fr-msg');
  m.textContent = text;
  m.classList.toggle('error', error);
  m.hidden = !text;
}

const errText = (e: unknown) => (e instanceof AccountError ? e.message : 'Algo salió mal. Inténtalo de nuevo.');

/** Botón que pide un segundo toque para confirmar (sin confirm(), que en algunos sitios no sale). */
function twoStep(label: string, confirmLabel: string, action: () => Promise<void> | void, cls = 'ghost', needsConfirm = true) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  let armed = 0;
  b.onclick = async () => {
    if (needsConfirm && !armed) {
      b.textContent = confirmLabel;
      b.classList.add('armed');
      armed = window.setTimeout(() => {
        armed = 0;
        b.textContent = label;
        b.classList.remove('armed');
      }, 4000);
      return;
    }
    clearTimeout(armed);
    b.disabled = true;
    try {
      await action();
    } finally {
      b.disabled = false;
    }
  };
  return b;
}

/** Ejecuta una acción de amigos y refresca la lista. */
async function frAction(fn: () => Promise<string | void>) {
  frMsg('');
  try {
    const text = await fn();
    if (text) frMsg(text);
  } catch (e) {
    frMsg(errText(e), true);
  }
  poller.kick();
}

function smallButton(text: string, onClick: () => void, cls = 'ghost') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.onclick = onClick;
  return b;
}

function friendRow(name: string, extra: Node[], online?: boolean, avatar?: string): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'friend-row';
  if (avatar) {
    const thumb = document.createElement('span');
    thumb.className = 'friend-avatar';
    thumb.innerHTML = avatarSvg(avatar); // SVG generado aquí
    li.appendChild(thumb);
  }
  const who = document.createElement('span');
  who.className = 'friend-name';
  if (online !== undefined) {
    const dot = document.createElement('span');
    dot.className = `presence ${online ? 'on' : 'off'}`;
    dot.setAttribute('aria-label', online ? 'En línea' : 'Desconectado');
    who.appendChild(dot);
  }
  who.append(name);
  if (online !== undefined) {
    const st = document.createElement('small');
    st.textContent = online ? 'en línea' : 'desconectado';
    who.appendChild(st);
  }
  const actions = document.createElement('span');
  actions.className = 'friend-actions';
  actions.append(...extra);
  li.append(who, actions);
  return li;
}

function listSection(title: string, items: HTMLLIElement[]): HTMLElement[] {
  if (!items.length) return [];
  const h = document.createElement('h3');
  h.textContent = title;
  const ul = document.createElement('ul');
  ul.className = 'friend-list';
  ul.append(...items);
  return [h, ul];
}

function renderFriends() {
  const user = cachedUser();
  $('fr-out').hidden = !!user;
  $('fr-in').hidden = !user;
  const st = poller.state;
  if (!user) return;
  if (!st) {
    $('fr-lists').replaceChildren(Object.assign(document.createElement('p'), { className: 'meta', textContent: navigator.onLine ? 'Cargando…' : 'Sin conexión.' }));
    return;
  }
  const invites = st.invites.map((i) =>
    friendRow(i.from, [
      twoStep('Jugar', 'Dejar mi partida y jugar', () => acceptInvite(i.id), '', gameAtStake()),
      smallButton('No', () => void frAction(async () => void (await answerInvite(i.id, false)))),
    ]),
  );
  const incoming = st.incoming.map((n) =>
    friendRow(n, [
      smallButton('Aceptar', () => void frAction(async () => (await respondRequest(n, true), `Ahora ${n} y tú sois amigos.`)), ''),
      smallButton('Rechazar', () => void frAction(async () => void (await respondRequest(n, false)))),
      twoStep('Bloquear', '¿Bloquear?', () => frAction(async () => (await blockUser(n), `Bloqueaste a ${n}.`)), 'ghost danger'),
    ]),
  );
  const friends = [...st.friends]
    .sort((a, b) => Number(b.online) - Number(a.online))
    .map((f) => {
      const row = friendRow(
        f.username,
        [
          twoStep('Invitar', 'Dejar mi partida e invitar', () => inviteFriend(f.username), '', gameAtStake()),
          smallButton('Perfil', () => void openFriend(f.username)),
        ],
        f.online,
        f.avatar ?? 'brote',
      );
      const status = row.querySelector('.friend-name small');
      status?.before(...flame(liveStreak(f.daily)));
      // Ya hizo el reto de hoy.
      if (status && f.daily?.day === dayKey() && f.daily.solved) {
        const tag = document.createElement('span');
        tag.className = 'fr-daily';
        tag.textContent = ' · reto ✓';
        tag.title = `Resolvió el reto de hoy en ${timesText(f.daily.attempts)}`;
        status.append(tag);
      }
      return row;
    });
  const outgoing = st.outgoing.map((n) =>
    friendRow(n, [smallButton('Retirar', () => void frAction(async () => void (await removeFriend(n))))]),
  );
  const blocked = st.blocked.map((n) =>
    friendRow(n, [smallButton('Desbloquear', () => void frAction(async () => (await unblockUser(n), `Desbloqueaste a ${n}.`)))]),
  );
  const nodes = [
    ...listSection('Te invitan a jugar', invites),
    ...listSection('Solicitudes recibidas', incoming),
    ...listSection(`Amigos (${st.friends.length})`, friends),
    ...listSection('Solicitudes enviadas', outgoing),
    ...listSection('Bloqueados', blocked),
  ];
  if (!st.friends.length && !nodes.length) {
    const p = document.createElement('p');
    p.className = 'meta';
    p.textContent = 'Aún no tienes amigos aquí. Pídele a alguien su nombre de usuario y envíale una solicitud.';
    nodes.push(p);
  }
  $('fr-lists').replaceChildren(...nodes);
}

/** Menú, insignia, aviso de invitación y avisos de rechazo tras cada consulta. */
function friendsChanged() {
  const st = cachedUser() ? poller.state : null;
  if (!cachedUser()) poller.state = null;
  const pending = (st?.incoming.length ?? 0) + (st?.invites.length ?? 0);
  const badge = $('pf-badge');
  badge.textContent = String(pending);
  badge.hidden = !pending;
  const info = $('m-profile-info');
  info.hidden = !st;
  if (st) {
    const on = st.friends.filter((f) => f.online).length;
    const parts = [st.friends.length ? `${on} de ${st.friends.length} ${st.friends.length === 1 ? 'amigo' : 'amigos'} en línea` : 'Sin amigos aún'];
    if (st.invites.length) parts.push(st.invites.length === 1 ? '1 invitación' : `${st.invites.length} invitaciones`);
    if (st.incoming.length) parts.push(st.incoming.length === 1 ? '1 solicitud' : `${st.incoming.length} solicitudes`);
    info.textContent = parts.join(' · ');
  }
  // Quien invitó: rechazo o llegada del amigo.
  if (sentInvite && st) {
    const mine = st.sent.find((x) => x.id === sentInvite!.id);
    if (mine?.status === 'declined') {
      showToast(`${sentInvite.to} no puede jugar ahora.`, null);
      setSentInvite(null);
      render();
    } else if (!online()?.waiting) setSentInvite(null);
  }
  // Quien recibe: aviso de la invitación más reciente.
  const inv = st?.invites.find((i) => !dismissedInvites.has(i.id) && i.id !== joining);
  if (inv && !toastGo) showToast(`${inv.from} te invita a jugar.`, inv.id);
  else if (toastInvite && !st?.invites.some((i) => i.id === toastInvite)) hideToast();
  poller.setFast(friendsVisible() || waitingFriend());
  if (friendsVisible()) renderFriends();
  if (onHome() && homeTab === 'play') void renderDailyCard();
  if (pz?.run.over) render();
}

// Aviso flotante (popover: queda por encima de todo, también de los diálogos).
const toast = $('invite-toast');
let toastInvite: string | null = null;
let toastTimer = 0;
let toastActive = false;

function showToast(text: string, inviteId: string | null, go = false) {
  // La misma invitación ya a la vista y en su sitio: nada que hacer.
  if (toastActive && inviteId && inviteId === toastInvite && toast.parentElement === toastHost()) return;
  $('it-text').textContent = text;
  toastInvite = inviteId;
  toastGo = go;
  $('it-yes').hidden = !inviteId && !go;
  $('it-yes').textContent = go ? 'Ir a la partida' : inviteId && gameAtStake() ? 'Dejar mi partida y jugar' : 'Jugar';
  $('it-no').textContent = inviteId ? 'Ahora no' : 'Vale';
  clearTimeout(toastTimer);
  toastActive = true;
  placeToast();
  if (inviteId && inviteId !== soundedInvite) play('notify');
  soundedInvite = inviteId;
  // El de ir a la partida se queda hasta que se toque o se mire la partida.
  if (!inviteId && !go) toastTimer = window.setTimeout(hideToast, 6000);
}

let soundedInvite: string | null = null;

const toastHost = (): HTMLElement => [...document.querySelectorAll('dialog')].filter((d) => d.matches(':modal')).pop() ?? document.body;

/**
 * Un diálogo modal deja inerte todo lo que está fuera de él, también este
 * aviso: se mete dentro del diálogo abierto (o vuelve al cuerpo) y se vuelve
 * a mostrar, así queda encima y se puede tocar.
 */
function placeToast() {
  const host = toastHost();
  if (toast.parentElement !== host) host.appendChild(toast);
  if (toast.matches(':popover-open')) toast.hidePopover();
  toast.showPopover();
}

document.querySelectorAll('dialog').forEach((d) =>
  d.addEventListener('close', () => {
    if (toastActive && toast.parentElement === d) placeToast();
  }),
);

function hideToast() {
  clearTimeout(toastTimer);
  toastActive = false;
  toastInvite = null;
  toastGo = false;
  if (toast.matches(':popover-open')) toast.hidePopover();
}

// "Ahora no" rechaza de verdad: así quien invitó no se queda esperando.
$('it-no').addEventListener('click', () => {
  const id = toastInvite;
  hideToast();
  if (!id) return;
  dismissedInvites.add(id);
  void answerInvite(id, false)
    .catch(() => undefined)
    .finally(() => poller.kick());
});
$('it-yes').addEventListener('click', () => {
  const id = toastInvite;
  const go = toastGo;
  hideToast();
  if (go) goToGame();
  else if (id) void acceptInvite(id);
});

/** Entra en la sala del amigo y después contesta a la invitación. */
async function acceptInvite(id: string) {
  if (joining) return;
  const inv = poller.state?.invites.find((i) => i.id === id);
  if (!inv) {
    showToast('La invitación ya no está disponible.', null);
    return poller.kick();
  }
  joining = id;
  hideToast();
  const error = await startOnline({ join: { code: inv.code, name: cachedUser() ?? '' } });
  joining = null;
  if (error === undefined) return;
  // Fallo de red: la invitación se queda para volver a intentarlo.
  if (error && !(error instanceof RoomError))
    return showToast(`No se pudo conectar. La invitación de ${inv.from} sigue en pie.`, id);
  dismissedInvites.add(id);
  void answerInvite(id, true)
    .catch(() => undefined)
    .finally(() => poller.kick());
  if (error) return showToast(`${inv.from} ya no está en la sala.`, null);
  friendDlg.close();
  showView('game');
}

let inviting = false;
let reinviting = false;

/** Crea una sala y le manda el código al amigo. */
async function inviteFriend(username: string) {
  if (inviting) return;
  inviting = true;
  try {
    frMsg('');
    const prefs = readPrefs();
    const variant = prefs.netVariant === '960' ? ({ variant: '960' } as const) : {};
    const error = await startOnline({ create: { name: cachedUser() ?? '', color: 'random', clock: parseClock(prefs.clock), ...variant } });
    if (error === undefined) return;
    const room = online();
    if (error || !room) {
      frMsg(error?.message ?? 'No se pudo crear la sala.', true);
      return;
    }
    friendDlg.close();
    showView('game');
    try {
      await sendRoomInvite(room, username);
    } catch (e) {
      const text = `${errText(e)} La sala ${room.net.code} sigue abierta: puedes pasarle el código.`;
      frMsg(text, true);
      showToast(text, null);
    }
    poller.kick();
  } finally {
    inviting = false;
  }
}

/** Avisa al amigo. Si mientras se enviaba saliste de la sala, se retira. */
async function sendRoomInvite(room: OnlineGame, username: string) {
  const code = room.net.code;
  const { id } = await sendInvite(username, code);
  if (game !== room || room.closed || !room.waiting) {
    void cancelInvite(id).catch(() => undefined);
    return;
  }
  setSentInvite({ id, to: username, code, at: Date.now() });
  poller.setFast(true);
  render();
}

/** La invitación caducó: se vuelve a avisar, con la misma sala. */
async function reinvite() {
  const room = online();
  const old = sentInvite;
  if (!room || !old || reinviting) return;
  reinviting = true;
  render();
  try {
    await sendRoomInvite(room, old.to);
  } catch (e) {
    showToast(errText(e), null);
  }
  reinviting = false;
  render();
  poller.kick();
}

/** Esperando a un amigo invitado: se consulta más a menudo. */
function waitingFriend() {
  return !!sentInvite && !inviteExpired();
}

function setSentInvite(value: typeof sentInvite) {
  sentInvite = value;
  clearTimeout(inviteTimer);
  if (!value) return localStorage.removeItem(INVITE_KEY);
  localStorage.setItem(INVITE_KEY, JSON.stringify(value));
  if (!inviteExpired()) inviteTimer = window.setTimeout(inviteTimedOut, value.at + INVITE_MS - Date.now());
}

function inviteTimedOut() {
  if (!sentInvite || !online()?.waiting) return;
  poller.setFast(friendsVisible());
  render();
  if (!looking()) showToast(`La invitación a ${sentInvite.to} caducó.`, null, true);
}

/** Tras recargar, recupera a quién invitaste si se ha vuelto a esa misma sala. */
function restoreInvite() {
  let saved: typeof sentInvite = null;
  try {
    saved = JSON.parse(localStorage.getItem(INVITE_KEY) ?? 'null');
  } catch {
    // Dato estropeado: se descarta.
  }
  const room = online();
  if (saved && room?.waiting && saved.code === room.net.code) setSentInvite(saved);
  else localStorage.removeItem(INVITE_KEY);
}

/** Si dejas la sala antes de que llegue el amigo, se retira la invitación. */
function dropSentInvite() {
  if (!sentInvite) return;
  void cancelInvite(sentInvite.id).catch(() => undefined);
  setSentInvite(null);
}

function fpMsg(text: string, error = false) {
  const m = $('fp-msg');
  m.textContent = text;
  m.classList.toggle('error', error);
  m.hidden = !text;
}

async function openFriend(username: string) {
  fpMsg('');
  $('fp-card').replaceChildren(profileCard(username, 'amanecer', 'brote', 'Cargando…'));
  $('fp-stats').replaceChildren();
  $('fp-ach').replaceChildren();
  $('fp-actions').replaceChildren();
  if (!friendDlg.open) friendDlg.showModal();
  let p: PublicProfile;
  try {
    p = await getProfile(username);
  } catch (e) {
    fpMsg(errText(e), true);
    return;
  }
  const since = new Date(p.memberSince).toLocaleDateString('es', { month: 'long', year: 'numeric' });
  $('fp-card').replaceChildren(
    profileCard(p.username, p.banner, p.avatar ?? 'brote', statsLine(p.stats), p.online, friendStreak(p.username)),
  );
  $('fp-stats').replaceChildren(...statTiles(p.stats, p.achievements.length, ['Juega desde', since]));
  $('fp-ach').replaceChildren(...achStrip(p.achievements));
  const after = async (fn: () => Promise<unknown>, text: string) => {
    try {
      await fn();
      friendDlg.close();
      frMsg(text);
    } catch (e) {
      fpMsg(errText(e), true);
    }
    poller.kick();
  };
  $('fp-actions').replaceChildren(
    twoStep('Invitar a jugar', 'Dejar mi partida e invitar', () => inviteFriend(p.username), '', gameAtStake()),
    twoStep('Eliminar', '¿Eliminar amigo?', () => after(() => removeFriend(p.username), `${p.username} ya no está en tu lista.`), 'ghost danger'),
    twoStep('Bloquear', '¿Bloquear?', () => after(() => blockUser(p.username), `Bloqueaste a ${p.username}.`), 'ghost danger'),
  );
}

/** Perfil o amigos: pestañas del inicio. */
function openProfile(friends = false) {
  if (!onHome()) showView('home');
  showHomeTab(friends ? 'friends' : 'me');
}

$('fr-goaccount').addEventListener('click', openAccount);
$<HTMLFormElement>('fr-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const input = $<HTMLInputElement>('fr-name');
  void frAction(async () => {
    const r = await sendRequest(input.value);
    input.value = '';
    return r.status === 'accepted' ? `${r.username} ya te había enviado una solicitud: ahora sois amigos.` : `Solicitud enviada a ${r.username}.`;
  });
});

// --- Reto diario y mates perdidos ------------------------------------------------

type PuzzleCtx =
  | { kind: 'daily'; day: string }
  | { kind: 'missed'; missed: MissedMate }
  | { kind: 'practice'; mate: MateLen };

interface PuzzleView {
  run: PuzzleRun;
  ctx: PuzzleCtx;
  /** Comprobando una jugada o esperando la respuesta del rival. */
  busy: boolean;
  msg: string;
  msgKind: 'bad' | 'info';
  hintSq: string | null;
  /** Solución en pantalla: se enseña esta posición en vez de la del intento. */
  show: { chess: Chess; last?: string } | null;
  fresh: AchievementState[];
  /** Quedan otros mates perdidos por practicar. */
  more: boolean;
}

let pz: PuzzleView | null = null;
let puzzleRows: PuzzleRow[] | null = null;
let practiceRows: PuzzleRow[] | null = null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sideName = (c: Color) => (c === 'w' ? 'blancas' : 'negras');
const timesText = (n: number) => `${n} ${n === 1 ? 'intento' : 'intentos'}`;
const daysText = (n: number) => `${n} ${n === 1 ? 'día seguido' : 'días seguidos'}`;

/** Los problemas viajan aparte (public/puzzles.json) y quedan guardados para jugar sin conexión. */
async function loadPuzzleRows(): Promise<PuzzleRow[]> {
  if (!puzzleRows) {
    const res = await fetch('./puzzles.json');
    if (!res.ok) throw new Error('No se pudieron cargar los problemas.');
    puzzleRows = (await res.json()) as PuzzleRow[];
  }
  return puzzleRows;
}

/** El lote de la práctica libre (public/practice.json), aparte del reto. */
async function loadPracticeRows(): Promise<PuzzleRow[]> {
  if (!practiceRows) {
    const res = await fetch('./practice.json');
    if (!res.ok) throw new Error('No se pudieron cargar los problemas.');
    practiceRows = (await res.json()) as PuzzleRow[];
  }
  return practiceRows;
}

async function dailyPuzzle(day: string): Promise<Puzzle> {
  const rows = await loadPuzzleRows();
  return fromRow(rows[puzzleIndex(day, rows.length)]);
}

async function pendingMissed(): Promise<MissedMate[]> {
  const done = missedDone();
  return missedMates(await allGames()).filter((m) => !done.has(m.id));
}

/** Tus amigos y su reto de ese día (de la última consulta de amigos). */
function friendsOnDay(day: string) {
  const st = cachedUser() ? poller.state : null;
  return (st?.friends ?? []).map((f) => ({
    name: f.username,
    avatar: f.avatar ?? 'brote',
    result: f.daily?.day === day ? f.daily : null,
    streak: liveStreak(f.daily),
  }));
}

function renderWeek(list: HTMLElement, day: string) {
  const symbol = { ok: '✓', today: '?', miss: '·', future: '' };
  const names = { ok: 'resuelto', today: 'hoy', miss: 'sin resolver', future: '' };
  list.replaceChildren(
    ...week(loadDaily(), day).map((d) => {
      const li = document.createElement('li');
      li.className = 'day';
      const dot = document.createElement('i');
      dot.className = d.state;
      dot.textContent = symbol[d.state];
      li.append(dot, d.label);
      if (names[d.state]) li.title = `${d.day}: ${names[d.state]}`;
      return li;
    }),
  );
}

/** La tarjeta del reto en la pestaña Jugar. */
async function renderDailyCard() {
  const day = dayKey();
  const all = loadDaily();
  const entry = all[day];
  renderWeek($('dc-week'), day);
  const streak = currentStreak(all, day);
  const chip = $('dc-streak');
  chip.hidden = !streak;
  chip.textContent = daysText(streak);
  const done = entry?.status === 'ok' || entry?.status === 'fail';
  $('dc-today').hidden = !done;
  const solvedFriends = friendsOnDay(day).filter((f) => f.result?.solved).length;
  const friendsText = solvedFriends ? `${solvedFriends} ${solvedFriends === 1 ? 'amigo ya lo hizo' : 'amigos ya lo hicieron'}` : '';
  if (done) {
    // Con el de hoy hecho, la tarjeta lleva a la práctica libre.
    $('dc-go-title').textContent = 'Practicar más mates';
    $('dc-go-info').textContent =
      entry.status === 'fail'
        ? 'Hoy: te rendiste'
        : `Hoy: resuelto ${entry.attempts === 1 ? 'a la primera' : `en ${timesText(entry.attempts)}`}`;
  } else {
    const puzzle = await dailyPuzzle(day).catch(() => null);
    $('dc-go-title').textContent = puzzle ? `Resolver: mate en ${puzzle.mate}` : 'Resolver el reto';
    $('dc-go-info').textContent = friendsText || (puzzle ? `Juegan ${sideName(new Chess(puzzle.fen).turn())}` : '');
  }
  const missed = (await pendingMissed().catch(() => [])).length;
  trainButton('dc-missed', missed, `${missed} ${missed === 1 ? 'mate que se te escapó' : 'mates que se te escaparon'} · Practicar`);
  const threats = await threatsLeft().catch(() => 0);
  trainButton('dc-threats', threats, `${threats} ${threats === 1 ? 'posición' : 'posiciones'} con piezas en peligro · Entrenar`);
  // El de remate está siempre: sin posiciones tuyas, los finales básicos.
  const state = loadFinish();
  const own = pendingFinish(finishTasks(await allGames().catch(() => [])), [], state).length;
  const n = own || basicsLeft(state);
  trainButton(
    'dc-finish',
    n,
    own ? `${own} ${own === 1 ? 'ventaja que se te escapó' : 'ventajas que se te escaparon'} · Rematar` : `Finales básicos para rematar, ${n} por dominar`,
  );
  $('dc-finish').querySelector('span')!.textContent = own ? 'Rematar' : 'Finales básicos';
}

/** Un botón de entrenar de la tarjeta: número grande y texto corto; sin nada, oculto. */
function trainButton(id: string, n: number, label: string) {
  const b = $(id);
  b.hidden = !n;
  b.querySelector('b')!.textContent = String(n);
  b.setAttribute('aria-label', label);
}

async function openDaily() {
  const day = dayKey();
  let puzzle: Puzzle;
  try {
    puzzle = await dailyPuzzle(day);
  } catch {
    showToast('No se pudo cargar el reto. Prueba con conexión.', null);
    return;
  }
  const entry = loadDaily()[day];
  const run = new PuzzleRun(puzzle);
  if (entry) run.attempts = Math.max(1, entry.attempts);
  if (entry?.status === 'ok') run.solved = true;
  else if (entry?.status === 'fail') run.gaveUp = true;
  else saveEntry(day, { id: puzzle.id, attempts: run.attempts, status: 'run' });
  startPuzzle(run, { kind: 'daily', day });
}

async function openPractice(mate?: MateLen) {
  let rows: PuzzleRow[];
  try {
    rows = await loadPracticeRows();
  } catch {
    showToast('No se pudo cargar la práctica. Prueba con conexión.', null);
    return;
  }
  const st = loadPractice();
  const m = mate ?? st.mate;
  if (st.mate !== m) savePractice({ ...st, mate: m });
  const row = nextRow(rows, st, m);
  if (row) startPuzzle(new PuzzleRun(fromRow(row)), { kind: 'practice', mate: m });
}

async function openMissed(skip?: string) {
  const list = (await pendingMissed()).filter((m) => m.id !== skip);
  if (!list.length) return exitPuzzle(true);
  startPuzzle(new PuzzleRun(list[0], (fen) => engine.analyse(fen)), { kind: 'missed', missed: list[0] });
}

function startPuzzle(run: PuzzleRun, ctx: PuzzleCtx) {
  if (review) exitReview();
  if (th) exitThreat();
  if (fin) exitFinish();
  pz = { run, ctx, busy: false, msg: '', msgKind: 'info', hintSq: null, show: null, fresh: [], more: false };
  document.body.classList.add('puzzle-mode');
  showView('game');
}

function exitPuzzle(home = false) {
  pz = null;
  $('puzzle-bar').hidden = true;
  document.body.classList.remove('puzzle-mode');
  if (home) showView('home');
}

function puzzleMovable(c: Chess): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const m of c.moves({ verbose: true })) map.set(m.from, [...(map.get(m.from) ?? []), m.to]);
  return map;
}

function renderPuzzle() {
  const p = pz!;
  $('puzzle-bar').hidden = false;
  const { run, ctx } = p;
  const c = p.show?.chess ?? run.chess;
  const last = p.show ? p.show.last : (run.played.at(-1) ?? run.puzzle.last);
  const canMove = !p.show && !run.over && !p.busy && c.turn() === run.solver;
  board.render({
    squares: boardSquares(c),
    orientation: run.solver,
    lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined,
    check: checkSquare(c),
    movable: canMove ? puzzleMovable(c) : null,
    badge: p.hintSq && canMove ? { square: p.hintSq, symbol: '!', kind: 'hint' } : undefined,
  });

  const daily = ctx.kind === 'daily';
  const practice = ctx.kind === 'practice' ? loadPractice() : null;
  $('pz-kicker').textContent =
    ctx.kind === 'daily'
      ? `Reto del ${new Date(`${ctx.day}T12:00`).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`
      : ctx.kind === 'missed'
        ? `Mate perdido · ${new Date(ctx.missed.date).toLocaleDateString('es', { day: 'numeric', month: 'short' })} contra ${ctx.missed.rival}`
        : [
            'Práctica libre',
            run.puzzle.rating ? `dificultad ${run.puzzle.rating}` : '',
            practice?.run ? `${practice.run} ${practice.run === 1 ? 'acierto' : 'seguidos'}` : '',
          ]
            .filter(Boolean)
            .join(' · ');
  const mates = $('pz-mates');
  mates.hidden = !practice;
  if (practice && ctx.kind === 'practice')
    mates.replaceChildren(
      ...MATE_LENS.map((m) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = m === ctx.mate ? 'on' : '';
        b.disabled = p.busy;
        b.setAttribute('aria-pressed', String(m === ctx.mate));
        b.innerHTML = `Mate en ${m}<small>${practice.solved[m]}</small>`; // solo números
        b.title = `${practice.solved[m]} resueltos`;
        b.setAttribute('aria-label', `Mate en ${m}, ${practice.solved[m]} resueltos`);
        b.onclick = () => {
          if (!pz?.busy) void openPractice(m);
        };
        return b;
      }),
    );
  $('pz-title').textContent = `Mate en ${run.puzzle.mate}`;
  $('pz-sub').textContent = run.solved
    ? `Resuelto en ${timesText(run.attempts)}`
    : run.gaveUp
      ? 'Te rendiste'
      : [
          `Juegan ${sideName(run.solver)}`,
          run.movesLeft < run.puzzle.mate ? `te ${run.movesLeft === 1 ? 'queda 1 jugada' : `quedan ${run.movesLeft} jugadas`}` : '',
          `intento ${run.attempts}`,
        ]
          .filter(Boolean)
          .join(' · ');
  const msg = $('pz-msg');
  msg.hidden = !p.msg;
  msg.textContent = p.msg;
  msg.className = `pz-msg ${p.msgKind}`;
  $('pz-tools').hidden = run.over;
  $<HTMLButtonElement>('pz-hint').disabled = !canMove || !run.expected();
  $<HTMLButtonElement>('pz-giveup').disabled = p.busy;
  $('pz-giveup').textContent = practice ? 'Ver solución' : 'Rendirme';
  $('pz-skip').hidden = !practice;
  $<HTMLButtonElement>('pz-skip').disabled = p.busy;
  $('pz-done').hidden = !run.over;
  $('pz-week').hidden = !daily;
  $('pz-credit').hidden = ctx.kind === 'missed';
  if (daily) renderWeek($('pz-week'), ctx.day);
  if (!run.over) return;

  // Resultado.
  $('pz-new-ach').replaceChildren(...(p.fresh.length ? [newAchievementsBlock(p.fresh)] : []));
  const streakBox = $('pz-streak');
  streakBox.hidden = ctx.kind === 'missed';
  if (practice) {
    const n = practice.run;
    $('pz-streak-n').textContent = n ? String(n) : '';
    $('pz-streak-n').hidden = !n;
    $('pz-streak-text').textContent = n
      ? `${n === 1 ? 'acierto' : 'aciertos seguidos'} a la primera. Tu mejor: ${practice.best}.`
      : `Sin fallos ni pista, suma a tu racha de aciertos. Tu mejor: ${practice.best}.`;
  } else if (daily) {
    const n = currentStreak(loadDaily(), ctx.day);
    $('pz-streak-n').textContent = n ? String(n) : '';
    $('pz-streak-n').hidden = !n;
    $('pz-streak-text').textContent = n
      ? `${n === 1 ? 'día seguido' : 'días seguidos'}. Mañana, otro reto.`
      : 'Sin racha por ahora. Mañana, otro reto.';
  }
  const friends = daily ? friendsOnDay(ctx.day) : [];
  $('pz-friends-box').hidden = !friends.length;
  $('pz-friends').replaceChildren(
    ...friends
      .sort((a, b) => Number(!!b.result) - Number(!!a.result) || (a.result?.attempts ?? 0) - (b.result?.attempts ?? 0))
      .map((f) => {
        const li = document.createElement('li');
        const av = document.createElement('span');
        av.className = 'friend-avatar';
        av.innerHTML = avatarSvg(f.avatar); // SVG generado aquí
        const r = document.createElement('small');
        r.className = f.result?.solved ? 'ok' : '';
        r.textContent = !f.result ? 'aún no' : f.result.solved ? timesText(f.result.attempts) : 'se rindió';
        li.append(av, f.name, ...flame(f.streak), r);
        return li;
      }),
  );
  $<HTMLButtonElement>('pz-solution').disabled = !!p.show;
  $('pz-next').hidden = daily || (ctx.kind === 'missed' && !p.more);
}

async function puzzleMove(from: string, to: string) {
  const p = pz;
  if (!p || p.busy || p.show || p.run.over) return render();
  const run = p.run;
  const before = run.attempts;
  p.busy = true;
  p.msg = run.puzzle.check === 'engine' ? 'Comprobando…' : '';
  p.msgKind = 'info';
  render();
  let verdict: Awaited<ReturnType<PuzzleRun['tryMove']>>;
  try {
    verdict = await run.tryMove(run.normalize(from, to));
  } catch {
    verdict = { ok: false };
  } finally {
    p.busy = false;
  }
  if (pz !== p) return;
  if (!verdict.ok) {
    p.msg = run.attempts > before ? `Así no hay mate en ${run.movesLeft}. Prueba otra jugada.` : '';
    p.msgKind = 'bad';
    if (p.ctx.kind === 'daily') saveEntry(p.ctx.day, { id: run.puzzle.id, attempts: run.attempts, status: 'run' });
    return render();
  }
  p.hintSq = null;
  p.msg = '';
  play(run.chess.inCheck() ? 'check' : 'move');
  if (verdict.solved) return void finishPuzzle(p, true);
  p.busy = true;
  render();
  await sleep(450);
  if (pz !== p) return;
  run.applyReply(verdict.reply);
  p.busy = false;
  play('move');
  render();
}

async function finishPuzzle(p: PuzzleView, solved: boolean) {
  const run = p.run;
  if (!solved) run.giveUp();
  p.msg = '';
  play(solved ? 'win' : 'lose');
  if (p.ctx.kind === 'daily') {
    saveEntry(p.ctx.day, { id: run.puzzle.id, attempts: run.attempts, status: solved ? 'ok' : 'fail' });
    p.fresh = await refreshAchievements();
    if (solved) confetti();
    if (cachedUser() && navigator.onLine) {
      void pushDaily()
        .catch(() => undefined)
        .finally(() => poller.kick());
      scheduleSync(); // perfil público con los logros nuevos
    }
  } else if (p.ctx.kind === 'practice') {
    const outcome: PracticeOutcome = !solved ? 'fail' : run.attempts === 1 ? 'clean' : 'solved';
    savePractice(recordPractice(loadPractice(), p.ctx.mate, outcome));
  } else {
    const id = p.ctx.missed.id;
    if (solved) markMissedDone(id);
    p.more = (await pendingMissed()).some((m) => m.id !== id);
  }
  if (pz === p) render();
}

/** Línea de la solución desde la posición inicial. */
async function solutionLine(run: PuzzleRun): Promise<string[]> {
  if (run.puzzle.check === 'line') return run.puzzle.solution;
  const c = new Chess(run.puzzle.fen);
  const line: string[] = [];
  for (let i = 0; i < run.puzzle.mate * 2 - 1 && !c.isGameOver(); i++) {
    const uci = i === 0 ? run.puzzle.solution[0] : (await engine.analyse(c.fen())).bestUci;
    line.push(uci);
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  return line;
}

async function showSolution() {
  const p = pz;
  if (!p || p.show) return;
  const c = new Chess(p.run.puzzle.fen);
  p.show = { chess: c, last: p.run.puzzle.last };
  render();
  const line = await solutionLine(p.run);
  for (const uci of line) {
    await sleep(800);
    if (pz !== p) return;
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    p.show = { chess: c, last: uci };
    play(c.inCheck() ? 'check' : 'move');
    render();
  }
}

$('dc-go').addEventListener('click', () => {
  const s = loadDaily()[dayKey()]?.status;
  void (s === 'ok' || s === 'fail' ? openPractice() : openDaily());
});
$('dc-today').addEventListener('click', () => void openDaily());
$('pz-skip').addEventListener('click', () => {
  const p = pz;
  if (!p || p.busy || p.ctx.kind !== 'practice' || p.run.over) return;
  savePractice(recordPractice(loadPractice(), p.ctx.mate, 'skip'));
  void openPractice(p.ctx.mate);
});
$('dc-missed').addEventListener('click', () => void openMissed());
$('pz-hint').addEventListener('click', () => {
  const p = pz;
  if (!p) return;
  p.hintSq = p.run.hint();
  p.msg = 'Pista: la pieza marcada es la que hay que mover (cuenta como un intento).';
  p.msgKind = 'info';
  if (p.ctx.kind === 'daily') saveEntry(p.ctx.day, { id: p.run.puzzle.id, attempts: p.run.attempts, status: 'run' });
  render();
});
$('pz-giveup').addEventListener('click', () => {
  if (pz && !pz.busy) void finishPuzzle(pz, false).then(() => void showSolution());
});
$('pz-solution').addEventListener('click', () => void showSolution());
$('pz-next').addEventListener('click', () => {
  const ctx = pz?.ctx;
  if (ctx?.kind === 'practice') void openPractice(ctx.mate);
  else void openMissed(ctx?.kind === 'missed' ? ctx.missed.id : undefined);
});
$('pz-close').addEventListener('click', () => exitPuzzle(true));

// --- Entrenador de amenazas --------------------------------------------------------

interface ThreatView {
  task: ThreatTask;
  /** Solo las de esta partida (desde su resumen). */
  gameId?: string;
  /** Señalar, ver la corrección, jugar y ver el resultado. */
  step: 'mark' | 'marked' | 'play' | 'played';
  marks: Set<string>;
  marked: MarkResult | null;
  busy: boolean;
  /** Posición tras tu jugada (o la buena), mientras se enseña. */
  shown: { chess: Chess; uci: string; reply?: string } | null;
  result: PlayResult | null;
  /** Ya apuntada: repetir la jugada no cambia el resultado. */
  recorded: boolean;
  /** Quedan más después de esta. */
  more: boolean;
  /** Logros recién conseguidos con esta posición. */
  fresh: AchievementState[];
}

let th: ThreatView | null = null;

async function trainable(gameId?: string) {
  const games = (await allGames()).filter((g) => !gameId || g.id === gameId).slice(0, MAX_GAMES);
  // La primera vez hay que contar capturas en cada fallo (unos 10 ms por partida
  // en el PC): de una en una, para no congelar la pantalla. Luego queda en memoria.
  for (const g of games) {
    threatTasks([g]);
    await sleep(0);
  }
  return threatTasks(games);
}

const threatsLeft = async (gameId?: string) => pendingThreats((await trainable(gameId)).threats, loadThreats()).length;

/** El botón del resumen: entrenar lo de esa partida. */
function threatButton(rec: GameRecord): HTMLElement | null {
  const n = pendingThreats(threatTasks([rec]).threats, loadThreats()).length;
  if (!n) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dc-link sm-threats';
  b.textContent = `${n === 1 ? 'Una vez' : `${n} veces`} fallaste con piezas en peligro · ${n === 1 ? 'Entrenarla' : 'Entrenarlas'} ›`;
  b.onclick = () => {
    el.dlgSummary.close();
    void openThreat(rec.id);
  };
  return b;
}

async function openThreat(gameId?: string) {
  const task = nextThreat(await trainable(gameId), loadThreats());
  if (!task) return exitThreat(true);
  if (review) exitReview();
  if (pz) exitPuzzle();
  if (fin) exitFinish();
  th = { task, gameId, step: 'mark', marks: new Set(), marked: null, busy: false, shown: null, result: null, recorded: false, more: false, fresh: [] };
  document.body.classList.add('puzzle-mode');
  showView('game');
}

function exitThreat(home = false) {
  th = null;
  $('threat-bar').hidden = true;
  document.body.classList.remove('puzzle-mode');
  if (home) showView('home');
}

function renderThreat() {
  const t = th!;
  const { task, step } = t;
  $('threat-bar').hidden = false;
  const c = t.shown?.chess ?? new Chess(task.fen);
  const own = (sq: string) => {
    const p = c.get(sq as never);
    return !!p && p.color === task.me && p.type !== 'k' && p.type !== 'p';
  };
  const missed = new Set(t.marked?.missed);
  const last = t.shown?.uci ?? task.last;
  board.render({
    squares: boardSquares(c),
    orientation: task.me,
    lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined,
    check: checkSquare(c),
    movable: step === 'play' && !t.busy ? puzzleMovable(c) : null,
    onTap:
      step === 'mark'
        ? (sq) => {
            if (!own(sq)) return;
            if (!t.marks.delete(sq)) t.marks.add(sq);
            render();
          }
        : undefined,
    rings:
      step === 'mark'
        ? [...t.marks].map((square) => ({ square, kind: 'mark' }))
        : step === 'marked'
          ? [
              ...task.dangers.map((d) => ({ square: d.square, kind: missed.has(d.square) ? ('bad' as const) : ('ok' as const) })),
              ...t.marked!.wrong.map((square) => ({ square, kind: 'off' as const })),
            ]
          : step === 'play' && !t.busy
            ? task.dangers.map((d) => ({ square: d.square, kind: 'bad' }))
            : [],
    arrows:
      step === 'marked'
        ? task.dangers.map((d) => ({ from: d.from, to: d.square, kind: missed.has(d.square) ? 'bad' : 'ok' }))
        : t.shown?.reply
          ? [{ from: t.shown.reply.slice(0, 2), to: t.shown.reply.slice(2, 4), kind: 'bad' }]
          : [],
  });

  const calm = !task.dangers.length;
  const over = step === 'played' || (step === 'marked' && calm);
  $('th-kicker').textContent = `Piezas en peligro · ${new Date(task.date).toLocaleDateString('es', { day: 'numeric', month: 'short' })} contra ${task.rival}`;
  $('th-step2').className = step === 'play' || step === 'played' ? '' : 'todo';
  $('th-title').textContent =
    step === 'mark' ? '¿Qué piezas tuyas están en peligro?'
    : step === 'marked' ? (t.marked!.ok ? 'Lo viste todo' : 'Mira bien')
    : step === 'play' ? 'Ahora juega'
    : t.result?.kind === 'good' ? 'Resuelta' : t.result ? 'Había algo mejor' : 'La mejor jugada';
  const sub = $('th-sub');
  sub.textContent =
    step === 'mark' ? 'Tócalas. Puede haber una, varias o ninguna. Los peones no cuentan.'
    : step === 'play' ? `Juegan ${sideName(task.me)}. Salva lo que puedas, o gana algo a cambio.`
    : '';
  sub.hidden = !sub.textContent;
  const msg = $('th-msg');
  const text = step === 'marked' ? t.marked!.text : t.busy ? 'Comprobando…' : step === 'played' ? (t.result?.text ?? `La mejor era ${uciToSan(task.fen, task.bestUci)}.`) : '';
  msg.hidden = !text;
  msg.textContent = text;
  msg.className = `pz-msg ${step === 'marked' ? (t.marked!.ok ? 'ok' : 'bad') : !t.busy && t.result ? { good: 'ok', mid: 'mid', bad: 'bad' }[t.result.kind] : ''}`;
  const played = $('th-played');
  played.hidden = !over;
  played.textContent = `En la partida jugaste ${task.playedSan}.`;
  $('th-new-ach').replaceChildren(...(over && t.fresh.length ? [newAchievementsBlock(t.fresh)] : []));

  const main = $<HTMLButtonElement>('th-main');
  const alt = $<HTMLButtonElement>('th-alt');
  main.disabled = alt.disabled = t.busy;
  main.hidden = step === 'play';
  main.textContent =
    step === 'mark' ? (t.marks.size ? `Comprobar (${t.marks.size})` : 'Ninguna')
    : !over ? 'Ahora, juega'
    : t.more ? 'Siguiente' : 'Listo';
  // Antes de jugar bien se puede repetir; después de rendirse o acertar, no hace falta.
  const altText = step === 'play' ? 'Ver la mejor' : step === 'played' && t.result && t.result.kind !== 'good' ? 'Probar otra' : '';
  alt.hidden = !altText;
  alt.textContent = altText;
  const { recent } = loadThreats();
  const score = $('th-score');
  score.hidden = !over || !recent.length;
  score.textContent = recent.length === 1 ? '' : `En las últimas ${recent.length} viste todo el peligro ${recent.filter(Boolean).length} ${recent.filter(Boolean).length === 1 ? 'vez' : 'veces'}.`;
}

/** Apunta la posición la primera vez que se termina. */
async function recordThreatView(t: ThreatView, played: boolean) {
  if (!t.recorded) {
    t.recorded = true;
    const seen = !!t.marked?.ok;
    saveThreats(recordThreat(loadThreats(), t.task.id, seen, seen && played));
    if (seen) t.fresh = await refreshAchievements();
  }
  t.more = (await threatsLeft(t.gameId)) > 0;
}

async function threatMove(from: string, to: string) {
  const t = th;
  if (!t || t.busy || t.step !== 'play') return render();
  const c = new Chess(t.task.fen);
  let uci = from + to;
  const piece = c.get(from as never);
  if (piece?.type === 'p' && (to[1] === '8' || to[1] === '1')) uci += t.task.bestUci.startsWith(uci) ? (t.task.bestUci[4] ?? 'q') : 'q';
  try {
    c.move({ from, to, promotion: uci[4] });
  } catch {
    return render();
  }
  play(c.inCheck() ? 'check' : 'move');
  t.shown = { chess: c, uci };
  t.busy = true;
  render();
  const after = c.isGameOver() ? null : await engine.analyse(c.fen()).catch(() => null);
  if (th !== t) return;
  t.result = judgeMove(t.task, uci, after);
  t.shown.reply = t.result.reply;
  await recordThreatView(t, t.result.kind === 'good');
  if (th !== t) return;
  t.busy = false;
  t.step = 'played';
  play(t.result.kind === 'good' ? 'win' : 'lose');
  render();
}

$('dc-threats').addEventListener('click', () => void openThreat());
$('th-main').addEventListener('click', async () => {
  const t = th;
  if (!t || t.busy) return;
  if (t.step === 'mark') {
    t.marked = checkMarks(t.task, t.marks);
    t.step = 'marked';
    play(t.marked.ok ? 'move' : 'lose');
    if (!t.task.dangers.length) await recordThreatView(t, true);
    if (th === t) render();
  } else if (t.step === 'marked' && t.task.dangers.length) {
    t.step = 'play';
    render();
  } else if (t.more) void openThreat(t.gameId);
  else exitThreat(true);
});
$('th-alt').addEventListener('click', async () => {
  const t = th;
  if (!t || t.busy) return;
  if (t.step === 'played') {
    t.shown = t.result = null;
    t.step = 'play';
    return render();
  }
  // Ver la mejor: cuenta como fallada, así que volverá otro día.
  const c = new Chess(t.task.fen);
  const uci = t.task.bestUci;
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  t.shown = { chess: c, uci };
  t.result = null;
  t.step = 'played';
  await recordThreatView(t, false);
  if (th === t) render();
});

// --- Entrenador de remate ------------------------------------------------------------

/** Pausa mínima antes de la jugada del rival, para que se vea la tuya. */
const REPLY_MS = 400;
/** Si el motor no contesta en este tiempo, se da por fallado. */
const ENGINE_WAIT_MS = 15_000;
const ENGINE_FAIL = 'El motor no ha respondido. He deshecho tu jugada: prueba otra vez. Si sigue igual, cierra la app y ábrela de nuevo.';

interface FinishView {
  task: FinishTask;
  /** Solo la de esta partida (desde su resumen). */
  gameId?: string;
  /** La partida entera: la repetición necesita la historia. */
  chess: Chess;
  /** Comprobando tu jugada, pensando la del rival o buscando la pista. */
  busy: boolean;
  /** Cómo ha acabado; null mientras se juega. 'accepted' es darla por buena. */
  end: FinishEnd | 'accepted' | null;
  /** Respuesta que castiga tu jugada, sin hacerla (flecha). */
  threat?: string;
  msg: string;
  hintSq: string | null;
  hinted: boolean;
  /** Veces que volviste atrás. */
  backs: number;
  /** Tus jugadas seguidas desde la última vuelta atrás. */
  streak: number;
  /** Paradas seguidas en el mismo punto. */
  stops: Stops | null;
  /** Elegiste seguir hasta el mate: no se vuelve a ofrecer. */
  keepOn: boolean;
  /** Quedan más después de esta. */
  more: boolean;
}

let fin: FinishView | null = null;

const finishGames = async (gameId?: string) => finishTasks((await allGames()).filter((g) => !gameId || g.id === gameId));

/** El botón del resumen: rematar lo de esa partida. */
function finishButton(rec: GameRecord): HTMLElement | null {
  if (!pendingFinish(finishTasks([rec]), [], loadFinish()).length) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dc-link sm-threats';
  b.textContent = 'Se te escapó la ventaja · Rematarla ›';
  b.onclick = () => {
    el.dlgSummary.close();
    void openFinish(rec.id);
  };
  return b;
}

async function openFinish(gameId?: string) {
  const own = await finishGames(gameId).catch(() => []);
  const state = loadFinish();
  const task = gameId ? pendingFinish(own, [], state)[0] : nextFinish(own, state);
  if (!task) return exitFinish(true);
  if (review) exitReview();
  if (pz) exitPuzzle();
  if (th) exitThreat();
  fin = {
    task, gameId, chess: new Chess(task.fen), busy: false, end: null, msg: '', hintSq: null, hinted: false,
    backs: 0, streak: 0, stops: null, keepOn: false, more: false,
  };
  document.body.classList.add('puzzle-mode');
  showView('game');
}

function exitFinish(home = false) {
  fin = null;
  $('finish-bar').hidden = true;
  document.body.classList.remove('puzzle-mode');
  if (home) showView('home');
}

/** ¿Se ofrece darla por buena? Solo en posiciones largas y sin fallos recientes. */
function finishOffer(f: FinishView) {
  const pieces = f.task.fen.split(' ')[0].replace(/[^a-z]/gi, '').length;
  return !f.end && !f.busy && !f.keepOn && pieces > CONTROL_PIECES && f.streak >= CONTROL_MOVES;
}

function renderFinish() {
  const f = fin!;
  const { task, chess: c, end } = f;
  $('finish-bar').hidden = false;
  const last = c.history({ verbose: true }).at(-1);
  const lastUci = last ? last.from + last.to : task.last;
  const playing = !end && !f.busy;
  const rivalKing = c.findPiece({ type: 'k', color: task.me === 'w' ? 'b' : 'w' })[0];
  const stale = end === 'stalemate' && c.turn() !== task.me ? noEscape(c.fen()) : null;
  board.render({
    squares: boardSquares(c),
    orientation: task.me,
    lastMove: lastUci ? [lastUci.slice(0, 2), lastUci.slice(2, 4)] : undefined,
    check: checkSquare(c),
    movable: playing && c.turn() === task.me ? puzzleMovable(c) : null,
    badge: f.hintSq && playing ? { square: f.hintSq, symbol: '!', kind: 'hint' } : undefined,
    rings: stale ? [{ square: rivalKing, kind: 'bad' }] : [],
    crosses: stale?.squares,
    arrows: f.threat ? [{ from: f.threat.slice(0, 2), to: f.threat.slice(2, 4), kind: 'bad' }] : [],
  });

  const won = end === 'mate' || end === 'accepted';
  const moves = myMoves(c.history().length);
  $('fn-kicker').textContent = task.name
    ? `Final básico · ${task.name}`
    : `Rematar · ${new Date(task.date!).toLocaleDateString('es', { day: 'numeric', month: 'short' })} contra ${task.rival}`;
  $('fn-title').textContent =
    end === 'mate' ? '¡Jaque mate!'
    : end === 'accepted' ? 'Dada por buena'
    : end ? 'Para un momento'
    : c.turn() !== task.me ? 'El rival piensa…'
    : 'Te toca: busca el mate';
  $('fn-sub').textContent = won
    ? `${end === 'mate' ? 'Lo diste en' : 'Llevabas'} ${moves} ${moves === 1 ? 'jugada' : 'jugadas'} y ${
        f.backs ? `volviste atrás ${f.backs} ${f.backs === 1 ? 'vez' : 'veces'}` : 'no volviste atrás ninguna vez'
      }.`
    : end
      ? ''
      : `Juegan ${sideName(task.me)}.${task.name ? '' : ' Tenías una ventaja clara: remátala.'}`;
  // Con la oferta en pantalla sobra: así los botones caben en un teléfono pequeño.
  $('fn-sub').hidden = !$('fn-sub').textContent || finishOffer(f);
  const msg = $('fn-msg');
  msg.hidden = !f.msg;
  msg.textContent = f.msg;
  msg.className = `pz-msg ${won ? 'ok' : end ? 'bad' : ''}`;
  const played = $('fn-played');
  played.hidden = !won || !task.playedSan;
  played.textContent = `En la partida jugaste ${task.playedSan}.`;

  $('fn-offer').hidden = !finishOffer(f);
  const main = $<HTMLButtonElement>('fn-main');
  const alt = $<HTMLButtonElement>('fn-alt');
  alt.hidden = won;
  alt.textContent = 'Dejarlo';
  alt.disabled = false;
  $('fn-further').hidden = !end || won || !canBackFurther(f.stops);
  main.textContent = won ? (f.more ? 'Siguiente' : 'Listo') : end ? 'Volver a antes de esa jugada' : 'Pista';
  main.className = !end ? 'ghost' : '';
  main.disabled = !end && f.busy;
}

/** El motor con límite de tiempo: nunca deja el entrenador bloqueado. */
async function finishAnalyse(fen: string) {
  let timer = 0;
  const late = new Promise<never>((_, reject) => (timer = window.setTimeout(reject, ENGINE_WAIT_MS)));
  try {
    return await Promise.race([engine.analyse(fen), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Termina bien: apunta la posición. */
async function finishDone(f: FinishView, end: 'mate' | 'accepted') {
  f.end = end;
  const clean = !f.backs && !f.hinted;
  f.msg = !clean ? 'Bien. Volverá a salir en unos días para que la hagas sin ayuda.'
    : end === 'mate' ? '¡Muy bien! La has rematado sin ayuda.'
    : '¡Muy bien! Sin fallos y sin pistas.';
  saveFinish(recordFinish(loadFinish(), f.task.id, clean));
  play('win');
  f.more = pendingFinish(await finishGames(f.gameId).catch(() => []), f.gameId ? [] : BASICS, loadFinish()).length > 0;
  if (fin === f) render();
}

/** Se para: `reply` es la jugada del rival que lo enseña. */
function finishStop(f: FinishView, end: FinishEnd, mine: string, reply: string) {
  f.end = end;
  f.busy = false;
  f.stops = noteStop(f.stops, f.chess.history().length, f.chess.turn() === f.task.me);
  const why =
    end === 'stalemate' ? stalemateText(f.chess.fen())
    : end === 'repetition' ? 'La misma posición ha salido tres veces. Son tablas.'
    : end === 'fifty' ? 'Van 50 jugadas sin comer nada ni mover un peón. Son tablas.'
    : end === 'insufficient' ? 'Ya no queda material para dar mate. Son tablas.'
    : 'Se te ha escapado la ventaja.';
  f.msg = [`✖ ${mine}.`, why, reply].filter(Boolean).join(' ');
  play('lose');
  render();
}

async function finishMove(from: string, to: string) {
  const f = fin;
  if (!f || f.busy || f.end || f.chess.turn() !== f.task.me) return render();
  const c = f.chess;
  let promotion: string | undefined;
  if (c.moves({ verbose: true }).some((m) => m.from === from && m.to === to && m.promotion)) {
    // Se pregunta: coronar dama a veces ahoga.
    f.busy = true;
    el.dlgPromo.classList.remove('rot');
    promotion = await askPromotion(f.task.me);
    if (fin !== f) return;
    f.busy = false;
    if (!promotion) return render();
  }
  let san: string;
  try {
    san = c.move({ from, to, promotion }).san;
  } catch {
    return render();
  }
  play(c.inCheck() ? 'check' : 'move');
  if (finishOffer(f)) f.keepOn = true; // mover es seguir
  f.streak++;
  f.hintSq = null;
  f.msg = '';
  f.busy = true;
  render();
  const started = Date.now();
  let found: Awaited<ReturnType<Engine['analyse']>> | undefined;
  if (!c.isGameOver()) {
    try {
      found = await finishAnalyse(c.fen());
      if (fin !== f) return;
      if (!found.score) throw new Error('sin evaluación');
    } catch {
      if (fin !== f) return;
      c.undo();
      f.streak--;
      f.busy = false;
      f.msg = ENGINE_FAIL;
      return render();
    }
  }
  const verdict = judgeFinish(c, found?.score);
  if (verdict === 'mate') {
    f.busy = false;
    return void finishDone(f, 'mate');
  }
  const uci = found?.bestUci ?? '';
  const next = { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
  if (verdict) {
    // La respuesta se enseña con una flecha, sin hacerla.
    let reply = '';
    if (verdict === 'lost') {
      try {
        const r = new Chess(c.fen()).move(next);
        f.threat = uci;
        reply = replyText(r.san, r.captured);
      } catch {
        // Sin respuesta del motor que enseñar.
      }
    }
    return finishStop(f, verdict, san, reply);
  }
  await sleep(Math.max(0, REPLY_MS - (Date.now() - started)));
  if (fin !== f) return;
  let r;
  try {
    r = c.move(next);
  } catch {
    c.undo();
    f.streak--;
    f.busy = false;
    f.msg = ENGINE_FAIL;
    return render();
  }
  play(c.inCheck() ? 'check' : 'move');
  // Su respuesta puede cerrar la partida (repetición, 50 jugadas o te come la última pieza).
  const after = c.isCheckmate() ? 'lost' : drawnBy(c);
  if (after) return finishStop(f, after, san, replyText(r.san, r.captured));
  f.busy = false;
  f.msg = `Jugaste ${san}. ${replyText(r.san, r.captured)}`;
  render();
}

/** Deshace tu jugada y, si la hubo, la respuesta; con `further`, también la anterior. */
function finishBack(f: FinishView, further = false) {
  for (let n = undoPlies(f.chess.turn() === f.task.me, further); n > 0; n--) f.chess.undo();
  if (further) f.stops = null; // en el punto nuevo se cuenta de cero
  f.end = null;
  f.threat = undefined;
  f.msg = '';
  f.backs++;
  f.streak = 0;
  render();
}

async function finishHint(f: FinishView) {
  f.busy = true;
  f.msg = '';
  render();
  const found = await finishAnalyse(f.chess.fen()).catch(() => undefined);
  if (fin !== f) return;
  f.busy = false;
  const sq = found?.bestUci.slice(0, 2);
  if (sq && f.chess.get(sq as never)) {
    f.hintSq = sq;
    f.hinted = true;
    f.msg = 'Pista: mueve la pieza marcada.';
  } else f.msg = 'El motor no ha respondido. Prueba otra vez.';
  render();
}

$('dc-finish').addEventListener('click', () => void openFinish());
$('fn-main').addEventListener('click', () => {
  const f = fin;
  if (!f) return;
  if (f.end === 'mate' || f.end === 'accepted') {
    if (f.more) void openFinish(f.gameId);
    else exitFinish(true);
  } else if (f.end) finishBack(f);
  else if (!f.busy) void finishHint(f);
});
$('fn-alt').addEventListener('click', () => {
  if (!fin) return;
  // Dejarlo: cuenta como no dominada y vuelve dentro de unos días.
  saveFinish(recordFinish(loadFinish(), fin.task.id, false));
  exitFinish(true);
});
$('fn-further').addEventListener('click', () => {
  if (fin?.end && canBackFurther(fin.stops)) finishBack(fin, true);
});
$('fn-keep').addEventListener('click', () => {
  if (!fin) return;
  fin.keepOn = true;
  render();
});
$('fn-accept').addEventListener('click', () => {
  if (fin && finishOffer(fin)) void finishDone(fin, 'accepted');
});

// --- Arranque ----------------------------------------------------------------

async function boot() {
  applyCurrentTheme();
  await refreshAchievements();
  showView('home');
  render();
  const invite = takeInvite();
  const shortcut = takeShortcut();
  const id = localStorage.getItem(CURRENT_KEY);
  let resume: GameRecord | undefined;
  if (id) resume = await getGame(id).catch(() => undefined);
  let resumed = false;
  if (resume && resume.mode === 'vs-human' && resume.result === '*' && resume.termination === 'ongoing') {
    // Vuelve a la sala si el servidor la conserva; si no, queda abandonada.
    const error = savedSeat()?.gameId === resume.id ? await startOnline({ resume }) : 'sin datos de la sala';
    if (error === null) resumed = true;
    else if (error) {
      resume.termination = 'abandoned';
      resume.endedAt = new Date().toISOString();
      await saveGame(resume).catch(() => undefined);
      localStorage.removeItem(CURRENT_KEY);
    }
  } else if (resume && resume.result === '*' && resume.termination === 'ongoing') {
    try {
      if (resume.mode === 'local') startLocal({ resume });
      else await startGame({ resume });
      resumed = true;
    } catch (err) {
      // Registro ilegible: no bloquear la app; se queda en el historial.
      console.error('No se pudo reanudar la partida', err);
      game = null;
      localStorage.removeItem(CURRENT_KEY);
    }
  }
  restoreInvite();
  await cleanEmptyGames().catch(() => undefined);
  renderHome();
  renderAccountInfo();
  scheduleSync(0);
  if (shortcut === 'invitacion') openFromPush();
  else poller.kick();
  void refreshPush();
  if (invite && online() && !game!.isOver && !online()!.net.synced) pendingLink = invite;
  if (invite && !(online() && !game!.isOver)) openInvite(invite);
  else if (shortcut === 'amigos') openProfile(true);
  // Con una partida a medias, el atajo no la tira: se queda en ella.
  else if (shortcut === 'ia' && !resumed) openNewGame(undefined, 'ai');
}

/** Partidas que se quedaron sin empezar (de versiones anteriores o al cerrar la app). */
async function cleanEmptyGames() {
  const games = await allGames();
  const keep = [game?.record.id, localStorage.getItem(CURRENT_KEY), savedSeat()?.gameId];
  await Promise.all(emptyGames(games, keep).map(deleteGame));
}

void boot();

// --- Versión nueva ------------------------------------------------------------

function syncUpdateBar() {
  $('update-bar').hidden = !updateReady || updateDismissed || !onHome();
}

$('upd-later').addEventListener('click', () => {
  updateDismissed = true;
  syncUpdateBar();
});
// La partida a medias se guarda en cada jugada y se reanuda al recargar.
$('upd-now').addEventListener('click', () => location.reload());

if (import.meta.env.PROD) {
  watchUpdates(() => {
    updateReady = true;
    syncUpdateBar();
  });
}
