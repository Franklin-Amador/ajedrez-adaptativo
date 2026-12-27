import { describe, expect, it, vi, afterEach } from 'vitest';
import { emptyGames } from '../src/storage';
import type { GameRecord } from '../src/types';

const g = (id: string, moves: number, result: GameRecord['result'] = '*') =>
  ({ id, result, moves: Array.from({ length: moves }, () => ({})) }) as unknown as GameRecord;

describe('partidas vacías que se limpian', () => {
  const games = [g('vacia', 0), g('jugada', 3), g('terminada', 0, '1-0'), g('actual', 0), g('asiento', 0)];

  it('solo las de 0 jugadas y sin resultado, salvo las que siguen en uso', () => {
    expect(emptyGames(games, ['actual', 'asiento', null, undefined])).toEqual(['vacia']);
  });

  it('nunca una con jugadas o terminada', () => {
    expect(emptyGames(games, [])).toEqual(['vacia', 'actual', 'asiento']);
  });
});

const pollFriends = vi.hoisted(() => vi.fn());
vi.mock('../src/account', () => ({ api: pollFriends }));

describe('consulta de amigos', () => {
  const state = { friends: [], incoming: [], outgoing: [], blocked: [], invites: [], sent: [] };

  async function setup() {
    vi.useFakeTimers();
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => undefined });
    vi.stubGlobal('window', { setTimeout, addEventListener: () => undefined });
    vi.stubGlobal('navigator', { onLine: true });
    const { FriendPoller } = await import('../src/friends');
    const onState = vi.fn();
    const onError = vi.fn();
    return { poller: new FriendPoller(() => true, onState, onError), onState, onError };
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    pollFriends.mockReset();
  });

  it('cada 10 s, y cada 5 s si se espera a alguien', async () => {
    const { poller } = await setup();
    pollFriends.mockResolvedValue(state);
    poller.kick();
    await vi.advanceTimersByTimeAsync(9_900);
    expect(pollFriends).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(pollFriends).toHaveBeenCalledTimes(2);
    poller.setFast(true); // consulta ya y sigue cada 5 s
    await vi.advanceTimersByTimeAsync(5_100);
    expect(pollFriends).toHaveBeenCalledTimes(4);
    poller.stop();
  });

  it('pedir una consulta con otra en vuelo la repite al acabar', async () => {
    const { poller } = await setup();
    let answer!: (s: typeof state) => void;
    pollFriends.mockImplementationOnce(() => new Promise((r) => (answer = r))).mockResolvedValue(state);
    poller.kick();
    poller.kick();
    expect(pollFriends).toHaveBeenCalledTimes(1);
    answer(state);
    await vi.advanceTimersByTimeAsync(10);
    expect(pollFriends).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('una consulta colgada se abandona a los 12 s y sigue', async () => {
    const { poller, onError, onState } = await setup();
    pollFriends.mockImplementationOnce(() => new Promise(() => undefined)).mockResolvedValue(state);
    poller.kick();
    await vi.advanceTimersByTimeAsync(12_100);
    expect(onError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onState).toHaveBeenCalledTimes(1);
    poller.stop();
  });
});
