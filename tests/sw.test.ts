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

  it('las respuestas de /api/ nunca salen de la caché', async () => {
    const files: Record<string, string> = { '/api/sync': 'lista-1' };
    const sw = setup('up', files);
    await sw.install();
    // Sin respondWith, la petición sigue su curso normal por la red.
    expect(await sw.get('/api/sync')).toBeUndefined();
    expect([...sw.stores.values()].some((m) => [...m.keys()].some((k) => k.includes('/api/')))).toBe(false);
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

describe('avisos de invitación', () => {
  type Win = { visibilityState: string; postMessage: (m: unknown) => void; focus: () => Promise<void> };
  function push(reply: () => Promise<unknown>, windows: Win[] = []) {
    const shown: { title: string; body: string; silent: boolean }[] = [];
    const opened: string[] = [];
    const listeners: Record<string, (e: unknown) => void> = {};
    const self = {
      addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] = fn),
      clients: { matchAll: async () => windows, openWindow: async (u: string) => void opened.push(u) },
      registration: { showNotification: async (title: string, o: { body: string; silent: boolean }) => void shown.push({ title, ...o }) },
    };
    runInNewContext(SRC, { self, caches: {}, URL, Promise, setTimeout, location: { origin: ORIGIN }, fetch: reply });
    const fire = async (t: string) => {
      let p: Promise<unknown> = Promise.resolve();
      listeners[t]({ waitUntil: (x: Promise<unknown>) => (p = x), notification: { close: () => undefined } });
      await p;
    };
    return { shown, opened, fire };
  }
  const invites = (...names: string[]) => async () => ({ ok: true, json: async () => ({ invites: names }) });
  const win = (visibilityState: string) => {
    const got: unknown[] = [];
    return { got, visibilityState, postMessage: (m: unknown) => void got.push(m), focus: async () => undefined };
  };

  it('dice quién invita, y siempre enseña algo', async () => {
    const texts = [];
    for (const reply of [invites('ana'), invites('ana', 'bea', 'caro'), invites(), () => Promise.reject(new TypeError('red')), async () => ({ ok: false })]) {
      const p = push(reply);
      await p.fire('push');
      expect(p.shown).toHaveLength(1);
      expect(p.shown[0].silent).toBe(false);
      texts.push(p.shown[0].body);
    }
    expect(texts).toEqual([
      'ana te invita a jugar.',
      'ana y 2 más te invitan a jugar.',
      'Te invitaron a jugar, pero la invitación ya no está disponible.',
      'Un amigo te invita a jugar.',
      'Un amigo te invita a jugar.',
    ]);
  });

  it('con la app a la vista va en silencio y se lo cuenta a la app', async () => {
    const w = win('visible');
    const p = push(invites('ana'), [w]);
    await p.fire('push');
    expect(p.shown[0].silent).toBe(true);
    expect(w.got).toEqual([{ t: 'aviso' }]);
  });

  it('al tocarlo trae la app abierta, o la abre', async () => {
    const w = win('hidden');
    await push(invites('ana'), [w]).fire('notificationclick');
    expect(w.got).toEqual([{ t: 'abrir' }]);
    const closed = push(invites('ana'));
    await closed.fire('notificationclick');
    expect(closed.opened).toEqual(['./?abrir=invitacion']);
  });
});
