// Cuenta opcional: llave de acceso (passkey) + copia de partidas y ajustes en
// la nube. Sin cuenta la app funciona igual; con cuenta, lo jugado se puede
// recuperar en otro dispositivo o tras borrar la app.

import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { sanitizeGame } from './importer';
import { allGames, importGames } from './storage';
import { seenIds, markSeen } from './achievements';
import { loadTheme, saveTheme, type ThemeChoice } from './themes';
import { cleanFavs, favsForSync, loadFavs, mergeFavs, sameFavs, saveFavs } from './favorites';
import { AVATARS, loadAvatar, saveAvatar } from './avatars';
import { BANNERS, loadBanner, saveBanner } from './banners';
import { addDays, dayKey, finishedResults, mergeRemote, type DailyResult } from './daily';
import { isOwnGame, type GameRecord } from './types';

const ACCOUNT_KEY = 'ajedrez.account';
const REVS_KEY = 'ajedrez.syncRevs';
const SETTINGS_TIME_KEY = 'ajedrez.settingsUpdatedAt';
const LAST_SYNC_KEY = 'ajedrez.lastSync';
const PROFILE_REV_KEY = 'ajedrez.profileRev';
const BATCH = 25;

export class AccountError extends Error {
  /** El servidor pide usar la llave otra vez antes de hacer algo delicado. */
  constructor(message: string, readonly confirm = false) {
    super(message);
  }
}

/** Las llaves solo funcionan en https (o localhost) y con un navegador que las soporte. */
export function accountsSupported(): boolean {
  return window.isSecureContext && !!crypto.subtle && browserSupportsWebAuthn();
}

/** Usuario recordado en este dispositivo (para mostrarlo también sin conexión). */
export function cachedUser(): string | null {
  return localStorage.getItem(ACCOUNT_KEY);
}

function remember(username: string | null) {
  if (username) localStorage.setItem(ACCOUNT_KEY, username);
  else {
    localStorage.removeItem(ACCOUNT_KEY);
    localStorage.removeItem(REVS_KEY);
    localStorage.removeItem(LAST_SYNC_KEY);
    localStorage.removeItem(PROFILE_REV_KEY);
  }
}

export function lastSync(): number | null {
  const n = Number(localStorage.getItem(LAST_SYNC_KEY));
  return n > 0 ? n : null;
}

export async function api<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch {
    throw new AccountError('No hay conexión con el servidor. Revisa internet.');
  }
  const data = await res.json().catch(() => null);
  // Sin servidor de cuentas (por ejemplo, en desarrollo con Vite) llega HTML.
  if (res.ok && !data) throw new AccountError('Las cuentas solo funcionan en la versión publicada del juego.');
  if (res.status === 401 && path !== '/api/recover') remember(null);
  if (!res.ok) {
    if (res.status === 404 && !data?.error) throw new AccountError('Las cuentas solo funcionan en la versión publicada del juego.');
    throw new AccountError(data?.error ?? `Error ${res.status}.`, data?.confirm === true);
  }
  return data as T;
}

/** Traduce los errores del navegador al usar una llave. */
function keyError(e: unknown): never {
  if (e instanceof AccountError) throw e;
  const name = (e as Error)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') throw new AccountError('Se canceló la llave de acceso o se agotó el tiempo.');
  if (name === 'InvalidStateError') throw new AccountError('Este dispositivo ya tiene una llave para esta cuenta.');
  if (name === 'SecurityError') throw new AccountError('Este sitio no puede usar llaves de acceso (hace falta https).');
  throw new AccountError('No se pudo usar la llave de acceso en este dispositivo.');
}

/** Pregunta al servidor quién es la sesión actual. */
export async function refreshUser(): Promise<string | null> {
  const { user } = await api<{ user: { username: string } | null }>('GET', '/api/me');
  remember(user?.username ?? null);
  return user?.username ?? null;
}

export async function register(username: string): Promise<{ username: string; recoveryCode: string }> {
  const { challengeId, options } = await api<{ challengeId: string; options: any }>('POST', '/api/register/options', { username });
  const response = await startRegistration({ optionsJSON: options }).catch(keyError);
  const out = await api<{ username: string; recoveryCode: string }>('POST', '/api/register/verify', { challengeId, response });
  remember(out.username);
  return out;
}

export async function login(): Promise<string> {
  const { challengeId, options } = await api<{ challengeId: string; options: any }>('POST', '/api/login/options');
  const response = await startAuthentication({ optionsJSON: options }).catch(keyError);
  const out = await api<{ username: string }>('POST', '/api/login/verify', { challengeId, response });
  remember(out.username);
  return out.username;
}

export async function recover(username: string, code: string): Promise<{ username: string; recoveryCode: string }> {
  const out = await api<{ username: string; recoveryCode: string }>('POST', '/api/recover', { username, code });
  remember(out.username);
  return out;
}

/** Como api(), y si el servidor lo pide, confirma antes con la llave de acceso. */
async function sensitive<T>(path: string, body?: unknown): Promise<T> {
  try {
    return await api<T>('POST', path, body);
  } catch (e) {
    if (!(e instanceof AccountError) || !e.confirm) throw e;
  }
  const { challengeId, options } = await api<{ challengeId: string; options: any }>('POST', '/api/login/options');
  const response = await startAuthentication({ optionsJSON: options }).catch((e) => {
    if ((e as Error)?.name === 'NotAllowedError')
      throw new AccountError('Hace falta tu llave de acceso. Si este dispositivo no la tiene, cierra sesión y entra con el código de recuperación.');
    return keyError(e);
  });
  await api('POST', '/api/confirm', { challengeId, response });
  return api<T>('POST', path, body);
}

export interface Passkey {
  id: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export async function listPasskeys(): Promise<Passkey[]> {
  return (await api<{ passkeys: Passkey[] }>('GET', '/api/passkeys')).passkeys;
}

/** Quita una llave de la cuenta; el servidor cierra también las demás sesiones. */
export async function removePasskey(id: string): Promise<void> {
  await sensitive('/api/passkey/delete', { id });
}

export async function closeOtherSessions(): Promise<void> {
  await api('POST', '/api/sessions/close-others');
}

export async function addPasskey(): Promise<void> {
  const { challengeId, options } = await sensitive<{ challengeId: string; options: any }>('/api/passkey/options');
  const response = await startRegistration({ optionsJSON: options }).catch(keyError);
  await api('POST', '/api/passkey/verify', { challengeId, response });
}

export async function rotateRecoveryCode(): Promise<string> {
  return (await sensitive<{ recoveryCode: string }>('/api/recovery-code')).recoveryCode;
}

export async function logout(): Promise<void> {
  await api('POST', '/api/logout').catch(() => undefined);
  remember(null);
}

export async function deleteAccount(username: string): Promise<void> {
  await sensitive('/api/account/delete', { username });
  remember(null);
}

// --- Sincronización -----------------------------------------------------------

/** El usuario cambió algo de los ajustes que se sincronizan. */
export function touchSettings() {
  localStorage.setItem(SETTINGS_TIME_KEY, String(Date.now()));
}

async function digest(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readRevs(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(REVS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

interface SyncState {
  games: { id: string; rev: string }[];
  settings: { data: { theme?: ThemeChoice; seen?: string[]; banner?: string; avatar?: string; favs?: unknown }; updatedAt: number } | null;
}

export interface SyncResult {
  uploaded: number;
  downloaded: number;
  themeChanged: boolean;
  /** Llegó de otro dispositivo un banner o un avatar distinto. */
  bannerChanged: boolean;
  /** Llegaron resultados del reto diario de otro dispositivo. */
  dailyChanged: boolean;
  /** Cambiaron las favoritas de este dispositivo. */
  favsChanged: boolean;
}

let running: Promise<SyncResult> | null = null;

/** Sube lo que falta en la nube y baja lo que falta aquí. Nunca borra nada. */
export function sync(): Promise<SyncResult> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync(): Promise<SyncResult> {
  const state = await api<SyncState>('GET', '/api/sync');
  const remote = new Set(state.games.map((g) => g.id));
  // Huella local de cada partida cuando se subió o bajó por última vez:
  // si cambia (por ejemplo, tras analizarla), se vuelve a subir.
  const revs = readRevs();
  // Las de dos en el mismo teléfono se quedan en él: no son del historial de la cuenta.
  const local = (await allGames()).filter((g) => g.result !== '*' && isOwnGame(g));
  const localIds = new Set(local.map((g) => g.id));

  const toUpload: GameRecord[] = [];
  for (const g of local) {
    const h = await digest(JSON.stringify(g));
    if (!remote.has(g.id) || (revs[g.id] && revs[g.id] !== h)) toUpload.push(g);
    revs[g.id] = h;
  }
  for (let i = 0; i < toUpload.length; i += BATCH)
    await api('POST', '/api/games', { games: toUpload.slice(i, i + BATCH) });

  const missing = state.games.map((g) => g.id).filter((id) => !localIds.has(id));
  let downloaded = 0;
  for (let i = 0; i < missing.length; i += BATCH) {
    const { games } = await api<{ games: { game: unknown }[] }>('POST', '/api/games/get', { ids: missing.slice(i, i + BATCH) });
    // Lo que llega de la red se valida igual que un archivo importado.
    const valid = games.map((g) => sanitizeGame(g.game)).filter((g): g is GameRecord => !!g);
    downloaded += (await importGames(valid)).added;
    for (const g of valid) revs[g.id] = await digest(JSON.stringify(g));
  }
  localStorage.setItem(REVS_KEY, JSON.stringify(revs));

  // Ajustes: gana el más reciente; los logros vistos se suman.
  const localTime = Number(localStorage.getItem(SETTINGS_TIME_KEY)) || 0;
  const remoteSettings = state.settings;
  let themeChanged = false;
  let bannerChanged = false;
  if (remoteSettings?.data.seen) markSeen(remoteSettings.data.seen.filter((s) => typeof s === 'string').slice(0, 200));
  if (remoteSettings && remoteSettings.updatedAt > localTime && remoteSettings.data.theme) {
    const t = remoteSettings.data.theme;
    const cur = loadTheme();
    if (typeof t.board === 'string' && typeof t.pieces === 'string' && (t.board !== cur.board || t.pieces !== cur.pieces)) {
      saveTheme({ board: t.board, pieces: t.pieces });
      themeChanged = true;
    }
    const banner = remoteSettings.data.banner;
    if (typeof banner === 'string' && BANNERS.some((b) => b.id === banner) && banner !== loadBanner()) {
      saveBanner(banner);
      bannerChanged = true;
    }
    const avatar = remoteSettings.data.avatar;
    if (typeof avatar === 'string' && AVATARS.some((a) => a.id === avatar) && avatar !== loadAvatar()) {
      saveAvatar(avatar);
      bannerChanged = true;
    }
    localStorage.setItem(SETTINGS_TIME_KEY, String(remoteSettings.updatedAt));
  }
  // Favoritas: se juntan partida a partida, sea cual sea el ajuste más reciente.
  // Un dispositivo con la versión anterior sube ajustes sin ellas: no se borran.
  const before = loadFavs();
  const favs = mergeFavs(before, cleanFavs(remoteSettings?.data.favs, Date.now()));
  const favsChanged = !sameFavs(before, favs);
  if (favsChanged) saveFavs(favs);
  const upFavs = favsForSync(favs);
  const favsDiffer = !sameFavs(upFavs, cleanFavs(remoteSettings?.data.favs));

  const seen = seenIds();
  const remoteSeen = new Set(remoteSettings?.data.seen ?? []);
  const newerHere = !remoteSettings || localTime > remoteSettings.updatedAt;
  if (newerHere || favsDiffer || seen.some((s) => !remoteSeen.has(s))) {
    await api('POST', '/api/settings', {
      settings: { theme: loadTheme(), seen, banner: loadBanner(), avatar: loadAvatar(), favs: upFavs },
      updatedAt: Math.max(localTime, remoteSettings?.updatedAt ?? 0) || Date.now(),
    });
  }

  const dailyChanged = await pushDaily();

  localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
  return { uploaded: toUpload.length, downloaded, themeChanged, bannerChanged, dailyChanged, favsChanged };
}

// --- Reto diario -------------------------------------------------------------------

/** Días recientes que se vuelven a mandar en cada sincronización. */
const DAILY_RESEND_DAYS = 14;

/**
 * Sube los resultados recientes del reto y junta los que guarda la cuenta
 * (racha en otro teléfono). Devuelve si cambió algo aquí.
 */
export async function pushDaily(): Promise<boolean> {
  const since = addDays(dayKey(), -DAILY_RESEND_DAYS);
  const results = finishedResults().filter((r) => r.day >= since);
  const res = await api<{ results: DailyResult[] }>('POST', '/api/daily', { results });
  return mergeRemote(res.results);
}

// --- Perfil público -------------------------------------------------------------

/** Lo que tus amigos ven de ti: nunca las partidas, solo este resumen. */
export interface PublicProfileInput {
  banner: string;
  avatar: string;
  stats: { games: number; wins: number; draws: number; losses: number; accuracy: number | null };
  achievements: string[];
}

/** Publica el perfil si cambió desde la última vez (huella en localStorage). */
export async function pushProfile(p: PublicProfileInput): Promise<void> {
  const rev = await digest(JSON.stringify(p));
  if (localStorage.getItem(PROFILE_REV_KEY) === rev) return;
  await api('POST', '/api/profile', p);
  localStorage.setItem(PROFILE_REV_KEY, rev);
}
