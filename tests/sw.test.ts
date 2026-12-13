// Lógica del service worker (public/sw.js) con caché y red simuladas.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SRC = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8').replace(
  "/*PRECACHE*/['./']",
  "['./', './assets/app.js', './engine/sf.wasm']",
);
const ORIGIN = 'https://ajedrez.test';

type Res = { ok: boolean; body: string; clone(): Res };
const res = (body: string, ok = true): Res => ({ ok, body, clone: () => res(body, ok) });

function setup(net: 'up' | 'down' | 'slow', files: Record<string, string> = {}) {
  const stores = new Map<string, Map<string, Res>>();
  const key = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, ORIGIN + '/').href;
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      put: async (r: string | { url: string }, v: Res) => void m.set(key(r), v),
      match: async (r: string | { url: string }) => m.get(key(r)),
      addAll: async (list: string[]) => {
        for (const u of list) m.set(key(u), await fetchFn(key(u)));
      },
    };
  };
  const fetchFn = (r: string | { url: string }): Promise<Res> => {
    const url = key(r);
    if (net === 'down') return Promise.reject(new TypeError('Failed to fetch'));
    const body = files[new URL(url).pathname] ?? `red:${new URL(url).pathname}`;
    return net === 'slow' ? new Promise(() => undefined) : Promise.resolve(res(body));
  };
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] = fn),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const caches = {
    open: async (n: string) => open(n),
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
    match: async (r: string | { url: string }) => {
      for (const m of stores.values()) if (m.has(key(r))) return m.get(key(r));
      return undefined;
    },
  };
  const ctx = { self, caches, URL, Promise, setTimeout: (f: () => void) => setTimeout(f, 20), location: self.location, fetch: (r: never) => fetchFn(r) };
  runInNewContext(SRC, ctx);
  const event = async (t: string, extra: object = {}) => {
    let p: Promise<unknown> = Promise.resolve();
    const e = { ...extra, waitUntil: (x: Promise<unknown>) => (p = x), respondWith: (x: Promise<unknown>) => (p = x) };
    listeners[t](e);
    return p;
  };
  return {
    stores,
    setNet: (n: typeof net) => (net = n),
    install: () => event('install'),
    activate: () => event('activate'),
    get: (path: string, mode = 'no-cors') => event('fetch', { request: { method: 'GET', url: ORIGIN + path, mode } }) as Promise<Res>,
  };
}

describe('service worker sin conexión', () => {
  it('al instalarse guarda toda la app', async () => {
    const sw = setup('up');
    await sw.install();
    const [name, store] = [...sw.stores][0];
    expect(name).toMatch(/^ajedrez-/);
    expect([...store.keys()].map((k) => new URL(k).pathname)).toEqual(['/', '/assets/app.js', '/engine/sf.wasm']);
  });

  it('sin red: sirve la app y el motor desde la caché', async () => {
    const sw = setup('up', { '/': 'index-v1', '/engine/sf.wasm': 'motor' });
    await sw.install();
    sw.setNet('down');
    expect((await sw.get('/', 'navigate')).body).toBe('index-v1');
    expect((await sw.get('/engine/sf.wasm')).body).toBe('motor');
  });

  it('red lenta: no se queda colgada, usa la copia guardada', async () => {
    const sw = setup('up', { '/': 'index-v1' });
    await sw.install();
    sw.setNet('slow');
    expect((await sw.get('/', 'navigate')).body).toBe('index-v1');
  });

  it('con red: recibe la versión nueva de la página', async () => {
    const sw = setup('up', { '/': 'index-v1' });
    await sw.install();
    const fresh = setup('up', { '/': 'index-v2' });
    expect((await fresh.get('/', 'navigate')).body).toBe('index-v2');
  });

  it('al activarse borra las cachés de versiones anteriores', async () => {
    const sw = setup('up');
    sw.stores.set('ajedrez-viejo', new Map());
    await sw.install();
    await sw.activate();
    const names = [...sw.stores.keys()];
    expect(names).toHaveLength(1);
    expect(names[0]).not.toBe('ajedrez-viejo');
  });
});
