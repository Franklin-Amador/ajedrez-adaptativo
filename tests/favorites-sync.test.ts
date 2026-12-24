// Sincronización de favoritas entre dos dispositivos, contra el Worker de
// prueba: cada dispositivo tiene su localStorage y su cookie de sesión.

import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error ayudas de prueba en JavaScript
import { FakeAuthenticator, client, fakeD1, login, register } from './api-helpers.js';
import { sync, touchSettings } from '../src/account';
import { loadFavs, toggleFav } from '../src/favorites';
import { saveTheme } from '../src/themes';

vi.mock('../src/storage', () => ({ allGames: async () => [], importGames: async () => ({ added: 0, duplicates: 0 }) }));

let env: { DB: any };
let now: { store: Map<string, string>; http: any };

function device() {
  return { store: new Map<string, string>(), http: client(env) };
}

beforeEach(() => {
  env = { DB: fakeD1() };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => now.store.get(k) ?? null,
    setItem: (k: string, v: string) => now.store.set(k, v),
    removeItem: (k: string) => now.store.delete(k),
  });
  vi.stubGlobal('fetch', async (path: string, init: { method: string; body?: string }) => {
    const r = await now.http.call(init.method, path, init.body ? JSON.parse(init.body) : undefined);
    return new Response(JSON.stringify(r.data), { status: r.status });
  });
});

const settings = async () => JSON.parse(env.DB.raw.prepare('SELECT data FROM settings').get().data);

async function twoDevices() {
  const auth = new FakeAuthenticator();
  const a = device();
  const b = device();
  now = a;
  expect((await register(a.http, auth, 'ana')).status).toBe(200);
  now = b;
  expect((await login(b.http, auth)).status).toBe(200);
  return { a, b };
}

describe('favoritas entre dos dispositivos', () => {
  it('marcar y quitar llega al otro, y marcar no hace ganar al tema de este', async () => {
    const { a, b } = await twoDevices();
    now = a;
    toggleFav('g1', 1000);
    await sync();
    now = b;
    expect((await sync()).favsChanged).toBe(true);
    expect(loadFavs()).toEqual({ g1: 1000 });
    toggleFav('g2', 2000);
    toggleFav('g1', 3000); // la quita
    await sync();
    now = a;
    // A cambió el tema antes; B solo marcó favoritas después: el de A se mantiene.
    saveTheme({ board: 'madera', pieces: 'clasicas' });
    touchSettings();
    await sync();
    expect(loadFavs()).toEqual({ g1: -3000, g2: 2000 });
    now = b;
    await sync();
    expect((await settings()).theme.board).toBe('madera');
    expect((await sync()).favsChanged).toBe(false);
  });

  it('una versión antigua que sube ajustes sin favoritas no las borra', async () => {
    const { a, b } = await twoDevices();
    now = a;
    toggleFav('g1', 1000);
    await sync();
    now = b;
    await b.http.call('POST', '/api/settings', { settings: { theme: { board: 'x', pieces: 'y' }, seen: [] }, updatedAt: Date.now() });
    now = a;
    await sync();
    expect(loadFavs()).toEqual({ g1: 1000 });
    expect((await settings()).favs).toEqual({ g1: 1000 });
  });
});
