// Reto diario: qué problema toca, tus resultados por día, la racha y la semana.
//
// El problema del día sale de la fecha local: el día N desde EPOCH es la fila
// N (módulo el total) de public/puzzles.json, igual en todos los teléfonos.
// Por eso ese archivo solo puede crecer por el final: reordenarlo cambiaría
// el reto de hoy a media mañana.

export const EPOCH = '2026-12-15';

export type DayStatus = 'run' | 'ok' | 'fail';

export interface DailyEntry {
  /** Problema de ese día. */
  id: string;
  attempts: number;
  status: DayStatus;
}

/** Resultado de un día tal como lo guarda el servidor (y lo ven tus amigos). */
export interface DailyResult {
  day: string;
  attempts: number;
  solved: boolean;
  /** Racha que calcula el servidor (solo llega en lo de los amigos). */
  streak?: number;
}

const KEY = 'ajedrez.daily';
const MISSED_KEY = 'ajedrez.missedDone';
const DAY_MS = 86_400_000;
/** Días de resultados que se guardan y se sincronizan. */
export const KEEP_DAYS = 400;

const pad = (n: number) => String(n).padStart(2, '0');

/** Fecha local "AAAA-MM-DD". */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const toUtc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export function addDays(key: string, n: number): string {
  const d = new Date(toUtc(key) + n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export const isDayKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUtc(v));

/** Fila de public/puzzles.json para ese día. */
export function puzzleIndex(day: string, total: number): number {
  const n = Math.round((toUtc(day) - toUtc(EPOCH)) / DAY_MS);
  return ((n % total) + total) % total;
}

// --- Guardado local -------------------------------------------------------------

export function loadDaily(): Record<string, DailyEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function store(all: Record<string, DailyEntry>) {
  // Solo los últimos KEEP_DAYS días.
  const oldest = addDays(dayKey(), -KEEP_DAYS);
  for (const k of Object.keys(all)) if (k < oldest) delete all[k];
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function saveEntry(day: string, entry: DailyEntry) {
  const all = loadDaily();
  // Un día terminado no se reescribe (ni se "arregla" repitiéndolo).
  if (all[day] && all[day].status !== 'run') return;
  all[day] = entry;
  store(all);
}

/** Días terminados, para subirlos al servidor. */
export function finishedResults(all = loadDaily()): DailyResult[] {
  return Object.entries(all)
    .filter(([, e]) => e.status !== 'run')
    .map(([day, e]) => ({ day, attempts: e.attempts, solved: e.status === 'ok' }));
}

/**
 * Junta lo que guarda el servidor (otro teléfono, o este antes de
 * reinstalar). Un día resuelto en cualquier sitio queda resuelto.
 */
export function mergeRemote(remote: DailyResult[]): boolean {
  const all = loadDaily();
  let changed = false;
  for (const r of remote) {
    if (!isDayKey(r.day) || !Number.isInteger(r.attempts)) continue;
    const cur = all[r.day];
    const status: DayStatus = r.solved ? 'ok' : 'fail';
    if (!cur || cur.status === 'run' || (cur.status === 'fail' && r.solved)) {
      all[r.day] = { id: cur?.id ?? '', attempts: r.attempts, status };
      changed = true;
    }
  }
  if (changed) store(all);
  return changed;
}

// --- Racha y semana ----------------------------------------------------------------

/** Días seguidos resueltos hasta hoy (o hasta ayer, si hoy aún no lo has hecho). */
export function currentStreak(all: Record<string, DailyEntry>, today = dayKey()): number {
  let day = all[today]?.status === 'ok' ? today : addDays(today, -1);
  let n = 0;
  while (all[day]?.status === 'ok') {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/**
 * Racha viva de un amigo a partir de su último resultado (0 si se cortó).
 * Un día con el reto sin hacer o rendido no la corta hasta que acaba.
 */
export function liveStreak(last: DailyResult | null | undefined, today = dayKey()): number {
  if (!last?.streak) return 0;
  if (last.day >= today) return last.streak; // hoy (o mañana en otro huso)
  return last.day === addDays(today, -1) && last.solved ? last.streak : 0;
}

/** La racha más larga de siempre. */
export function bestStreak(all: Record<string, DailyEntry>): number {
  const days = Object.keys(all).filter((d) => all[d].status === 'ok').sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export type WeekDayState = 'ok' | 'miss' | 'today' | 'future';

/** Lunes a domingo de esta semana. */
export function week(all: Record<string, DailyEntry>, today = dayKey()): { day: string; label: string; state: WeekDayState }[] {
  const dow = (new Date(toUtc(today)).getUTCDay() + 6) % 7; // 0 = lunes
  const monday = addDays(today, -dow);
  return 'LMXJVSD'.split('').map((label, i) => {
    const day = addDays(monday, i);
    const state: WeekDayState =
      all[day]?.status === 'ok' ? 'ok'
      : day === today && all[day]?.status !== 'fail' ? 'today'
      : day > today ? 'future'
      : 'miss';
    return { day, label, state };
  });
}

// --- Mates perdidos ya resueltos ---------------------------------------------------

export function missedDone(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(MISSED_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function markMissedDone(id: string) {
  const s = missedDone();
  s.add(id);
  localStorage.setItem(MISSED_KEY, JSON.stringify([...s].slice(-500)));
}
