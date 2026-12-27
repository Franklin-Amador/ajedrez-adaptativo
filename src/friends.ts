// Amigos: solicitudes, bloqueos, invitaciones a partidas y presencia.
//
// Presencia y avisos por consulta periódica mientras la app está a la vista
// (cada 10 s; cada 5 s con la lista de amigos abierta o esperando a un
// invitado). Con la app oculta no consulta: a los 2 min sales "desconectado".
// Por qué así y no un Durable Object con WebSocket: docs/ARQUITECTURA.md.

import { api } from './account';
import type { DailyResult } from './daily';

export interface FriendState {
  friends: {
    username: string;
    banner: string;
    avatar?: string;
    online: boolean;
    /** Su último reto diario (falta si el servidor aún no tiene retos). */
    daily?: DailyResult | null;
  }[];
  incoming: string[];
  outgoing: string[];
  blocked: string[];
  invites: { id: string; from: string; code: string; createdAt: number }[];
  sent: { id: string; to: string; status: 'pending' | 'declined' }[];
}

export interface PublicProfile {
  username: string;
  memberSince: number;
  banner: string;
  /** Falta si el servidor aún no tiene avatares. */
  avatar?: string;
  stats: { games: number; wins: number; draws: number; losses: number; accuracy: number | null } | null;
  achievements: string[];
  online: boolean;
}

export const pollFriends = () => api<FriendState>('POST', '/api/friends/poll');
export const sendRequest = (username: string) =>
  api<{ status: 'pending' | 'accepted'; username: string }>('POST', '/api/friends/request', { username });
export const respondRequest = (username: string, accept: boolean) => api('POST', '/api/friends/respond', { username, accept });
export const removeFriend = (username: string) => api('POST', '/api/friends/remove', { username });
export const blockUser = (username: string) => api('POST', '/api/friends/block', { username });
export const unblockUser = (username: string) => api('POST', '/api/friends/unblock', { username });
export const sendInvite = (username: string, code: string) => api<{ id: string }>('POST', '/api/invite', { username, code });
export const answerInvite = (id: string, accept: boolean) => api<{ code?: string }>('POST', '/api/invite/answer', { id, accept });
export const cancelInvite = (id: string) => api('POST', '/api/invite/cancel', { id });
export const getProfile = async (username: string) =>
  (await api<{ profile: PublicProfile }>('GET', `/api/profile?u=${encodeURIComponent(username)}`)).profile;

const SLOW_MS = 10_000;
const FAST_MS = 5_000;
/** Una consulta que no contesta se da por perdida: si no, no habría más. */
const TIMEOUT_MS = 12_000;

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('El servidor no responde.')), TIMEOUT_MS);
    p.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

/** Consulta periódica: solo con sesión, conexión y la app a la vista. */
export class FriendPoller {
  state: FriendState | null = null;
  private timer = 0;
  private fast = false;
  private busy = false;
  /** Pidieron consultar mientras había otra en vuelo. */
  private again = false;

  constructor(
    private canRun: () => boolean,
    private onState: (s: FriendState) => void,
    private onError: (e: unknown) => void,
  ) {
    document.addEventListener('visibilitychange', () => this.kick());
    window.addEventListener('online', () => this.kick());
    window.addEventListener('offline', () => this.stop());
  }

  /** Más a menudo mientras se mira la lista o se espera a un invitado. */
  setFast(fast: boolean) {
    if (fast === this.fast) return;
    this.fast = fast;
    if (fast) this.kick();
  }

  /** Consulta ya y reprograma. */
  kick() {
    this.stop();
    if (this.canRun() && document.visibilityState === 'visible' && navigator.onLine) void this.tick();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = 0;
  }

  private async tick() {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    this.again = false;
    try {
      this.state = await withTimeout(pollFriends());
      this.onState(this.state);
    } catch (e) {
      this.onError(e);
    } finally {
      this.busy = false;
      clearTimeout(this.timer);
      if (this.canRun() && document.visibilityState === 'visible' && navigator.onLine)
        this.timer = window.setTimeout(() => void this.tick(), this.again ? 0 : this.fast ? FAST_MS : SLOW_MS);
    }
  }
}
