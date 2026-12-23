// Cuentas con llaves de acceso, de punta a punta: una base SQLite real con la
// misma migración que D1 y un "autenticador" falso que crea y firma llaves
// igual que un teléfono (ES256, atestación "none").

import { beforeEach, describe, expect, it } from 'vitest';
import { handleApi, ipKey, newRecoveryCode } from '../worker/accounts.js';
import { FakeAuthenticator, ORIGIN, client, fakeD1, login, register } from './api-helpers.js';

const game = (id, extra = {}) => ({ id, startedAt: '2026-12-01T10:00:00.000Z', moves: [], ...extra });

// --- Pruebas ------------------------------------------------------------------

let env;
beforeEach(() => {
  env = { DB: fakeD1() };
});

describe('registro e inicio de sesión con llave', () => {
  it('crea la cuenta, da un código de recuperación y deja la sesión abierta', async () => {
    const c = client(env);
    const auth = new FakeAuthenticator();
    const r = await register(c, auth, 'Franklin_1');
    expect(r.status).toBe(200);
    expect(r.data.username).toBe('franklin_1');
    expect(r.data.recoveryCode).toMatch(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
    expect(r.setCookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    expect((await c.call('GET', '/api/me')).data.user.username).toBe('franklin_1');
    // En la base no hay ni el token ni el código en claro.
    const row = env.DB.raw.prepare('SELECT recovery_hash FROM users').get();
    expect(row.recovery_hash).not.toContain(r.data.recoveryCode);
    const token = c.cookie.split('=')[1];
    expect(env.DB.raw.prepare('SELECT 1 FROM sessions WHERE token_hash = ?').get(token)).toBeUndefined();
  });

  it('inicia sesión en otro dispositivo con la misma llave', async () => {
    const auth = new FakeAuthenticator();
    await register(client(env), auth, 'ana');
    const otro = client(env);
    expect((await otro.call('GET', '/api/me')).data.user).toBeNull();
    const r = await login(otro, auth);
    expect(r.status).toBe(200);
    expect(r.data.username).toBe('ana');
    expect((await otro.call('GET', '/api/me')).data.user.username).toBe('ana');
  });

  it('rechaza nombres repetidos, reservados o con caracteres raros', async () => {
    const auth = new FakeAuthenticator();
    await register(client(env), auth, 'ana');
    const c = client(env);
    expect((await c.call('POST', '/api/register/options', { username: 'ANA' })).status).toBe(409);
    expect((await c.call('POST', '/api/register/options', { username: 'admin' })).status).toBe(409);
    for (const bad of ['ab', 'josé', 'con espacio', 'a'.repeat(21), '<b>'])
      expect((await c.call('POST', '/api/register/options', { username: bad })).status).toBe(400);
  });

  it('si dos personas piden el mismo nombre a la vez, solo una lo consigue', async () => {
    const a = client(env);
    const b = client(env);
    const oa = await a.call('POST', '/api/register/options', { username: 'duelo' });
    const ob = await b.call('POST', '/api/register/options', { username: 'duelo' });
    const ra = await a.call('POST', '/api/register/verify', { challengeId: oa.data.challengeId, response: await new FakeAuthenticator().create(oa.data.options) });
    const rb = await b.call('POST', '/api/register/verify', { challengeId: ob.data.challengeId, response: await new FakeAuthenticator().create(ob.data.options) });
    expect(ra.status).toBe(200);
    expect(rb.status).toBe(409);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM credentials').get().n).toBe(1);
  });

  it('no acepta un reto reutilizado, caducado, de otro origen o mal firmado', async () => {
    const auth = new FakeAuthenticator();
    const c = client(env);
    await register(c, auth, 'ana');
    // Reutilizar el mismo reto.
    const opts = await c.call('POST', '/api/login/options', {});
    const resp = await auth.get(opts.data.options);
    expect((await c.call('POST', '/api/login/verify', { challengeId: opts.data.challengeId, response: resp })).status).toBe(200);
    expect((await c.call('POST', '/api/login/verify', { challengeId: opts.data.challengeId, response: resp })).status).toBe(400);
    // Firmado para otra web (phishing).
    const o2 = await c.call('POST', '/api/login/options', {});
    const evil = await auth.get(o2.data.options, undefined, 'https://ajedrez-falso.test');
    expect((await c.call('POST', '/api/login/verify', { challengeId: o2.data.challengeId, response: evil })).status).toBe(400);
    // Firma manipulada.
    const o3 = await c.call('POST', '/api/login/options', {});
    const r3 = await auth.get(o3.data.options);
    r3.response.signature = r3.response.signature.slice(0, -4) + 'AAAA';
    expect((await c.call('POST', '/api/login/verify', { challengeId: o3.data.challengeId, response: r3 })).status).toBe(400);
    // Caducado.
    const o4 = await c.call('POST', '/api/login/options', {});
    const r4 = await auth.get(o4.data.options);
    const later = new Request(ORIGIN + '/api/login/verify', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId: o4.data.challengeId, response: r4 }),
    });
    expect((await handleApi(later, env, Date.now() + 6 * 60 * 1000)).status).toBe(400);
  });

  it('bloquea peticiones desde otra web y sin JSON', async () => {
    const c = client(env);
    expect((await c.call('POST', '/api/login/options', {}, { Origin: 'https://otra.test' })).status).toBe(403);
    expect((await c.call('POST', '/api/login/options', {}, { 'Content-Type': 'text/plain' })).status).toBe(415);
  });

  it('frena a quien insiste demasiado', async () => {
    let calls = 0;
    env.AUTH_LIMIT = { limit: async () => ({ success: ++calls <= 2 }) };
    const c = client(env);
    expect((await c.call('POST', '/api/login/options', {})).status).toBe(200);
    expect((await c.call('POST', '/api/login/options', {})).status).toBe(200);
    expect((await c.call('POST', '/api/login/options', {})).status).toBe(429);
  });
});

describe('recuperación y gestión de la cuenta', () => {
  it('entra con el código de recuperación, lo cambia y permite añadir una llave nueva', async () => {
    const c = client(env);
    const first = await register(c, new FakeAuthenticator(), 'ana');
    const nuevo = client(env);
    // El código vale con minúsculas y sin guiones.
    const code = first.data.recoveryCode.toLowerCase().replace(/-/g, ' ');
    const r = await nuevo.call('POST', '/api/recover', { username: 'Ana', code });
    expect(r.status).toBe(200);
    expect(r.data.recoveryCode).not.toBe(first.data.recoveryCode);
    // El código viejo ya no sirve.
    expect((await client(env).call('POST', '/api/recover', { username: 'ana', code })).status).toBe(401);
    // Añade una llave en el dispositivo nuevo y entra con ella.
    const auth2 = new FakeAuthenticator();
    const o = await nuevo.call('POST', '/api/passkey/options', {});
    expect((await nuevo.call('POST', '/api/passkey/verify', { challengeId: o.data.challengeId, response: await auth2.create(o.data.options) })).status).toBe(200);
    expect((await login(client(env), auth2)).data.username).toBe('ana');
  });

  it('un código o usuario incorrecto da el mismo error', async () => {
    await register(client(env), new FakeAuthenticator(), 'ana');
    const a = await client(env).call('POST', '/api/recover', { username: 'ana', code: newRecoveryCode() });
    const b = await client(env).call('POST', '/api/recover', { username: 'nadie', code: newRecoveryCode() });
    expect(a.status).toBe(401);
    expect(b.data.error).toBe(a.data.error);
  });

  it('cerrar sesión invalida la cookie en el servidor', async () => {
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    const old = c.cookie;
    await c.call('POST', '/api/logout', {});
    c.cookie = old;
    expect((await c.call('GET', '/api/me')).data.user).toBeNull();
  });

  it('borrar la cuenta exige escribir el nombre y elimina todo', async () => {
    const c = client(env);
    const auth = new FakeAuthenticator();
    await register(c, auth, 'ana');
    await c.call('POST', '/api/games', { games: [game('g1')] });
    expect((await c.call('POST', '/api/account/delete', { username: 'otra' })).status).toBe(400);
    expect((await c.call('POST', '/api/account/delete', { username: 'ana' })).status).toBe(200);
    for (const t of ['users', 'credentials', 'sessions', 'games']) expect(env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n).toBe(0);
    // La llave que quedó en el teléfono ya no abre nada, y el nombre queda libre.
    expect((await login(client(env), auth)).status).toBe(404);
    expect((await register(client(env), new FakeAuthenticator(), 'ana')).status).toBe(200);
  });
});

describe('sincronización', () => {
  it('sube, lista y descarga partidas solo de la propia cuenta', async () => {
    const ana = client(env);
    await register(ana, new FakeAuthenticator(), 'ana');
    const bea = client(env);
    await register(bea, new FakeAuthenticator(), 'bea');
    const up = await ana.call('POST', '/api/games', { games: [game('g1'), game('g2')] });
    expect(up.data.saved).toHaveLength(2);
    const list = await ana.call('GET', '/api/sync');
    expect(list.data.games.map((g) => g.id).sort()).toEqual(['g1', 'g2']);
    const got = await ana.call('POST', '/api/games/get', { ids: ['g1'] });
    expect(got.data.games[0].game).toEqual(game('g1'));
    // Otra cuenta no ve ni descarga las partidas de ana.
    expect((await bea.call('GET', '/api/sync')).data.games).toEqual([]);
    expect((await bea.call('POST', '/api/games/get', { ids: ['g1'] })).data.games).toEqual([]);
    // Volver a subir una partida cambiada actualiza su huella.
    const rev1 = list.data.games.find((g) => g.id === 'g1').rev;
    await ana.call('POST', '/api/games', { games: [game('g1', { analizada: true })] });
    const rev2 = (await ana.call('GET', '/api/sync')).data.games.find((g) => g.id === 'g1').rev;
    expect(rev2).not.toBe(rev1);
  });

  it('exige sesión y valida tamaños e ids', async () => {
    const anon = client(env);
    expect((await anon.call('GET', '/api/sync')).status).toBe(401);
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    expect((await c.call('POST', '/api/games', { games: [{ id: '../x' }] })).status).toBe(400);
    expect((await c.call('POST', '/api/games', { games: [game('g', { pad: 'x'.repeat(300 * 1024) })] })).status).toBe(413);
    expect((await c.call('POST', '/api/games', { games: Array.from({ length: 26 }, (_, i) => game('g' + i)) })).status).toBe(400);
  });

  it('guarda los ajustes con su fecha', async () => {
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    await c.call('POST', '/api/settings', { settings: { theme: { board: 'arce', pieces: 'runas' } }, updatedAt: 1000 });
    const s = (await c.call('GET', '/api/sync')).data.settings;
    expect(s).toEqual({ data: { theme: { board: 'arce', pieces: 'runas' } }, updatedAt: 1000 });
  });
});

describe('protecciones', () => {
  const MIN = 60 * 1000;

  it('recuperar la cuenta cierra las sesiones abiertas', async () => {
    const perdido = client(env);
    const r = await register(perdido, new FakeAuthenticator(), 'ana');
    const nuevo = client(env);
    await nuevo.call('POST', '/api/recover', { username: 'ana', code: r.data.recoveryCode });
    expect((await perdido.call('GET', '/api/me')).data.user).toBeNull();
    expect((await nuevo.call('GET', '/api/me')).data.user.username).toBe('ana');
  });

  it('quitar una llave: deja de entrar, cierra las demás sesiones y no toca las ajenas', async () => {
    const vieja = new FakeAuthenticator();
    const perdido = client(env);
    const r = await register(perdido, vieja, 'ana');
    const nuevo = client(env);
    await nuevo.call('POST', '/api/recover', { username: 'ana', code: r.data.recoveryCode });
    await login(perdido, vieja); // la llave perdida aún vale
    const { passkeys } = (await nuevo.call('GET', '/api/passkeys')).data;
    expect(passkeys).toHaveLength(1);
    expect(Object.keys(passkeys[0]).sort()).toEqual(['createdAt', 'id', 'lastUsedAt']);
    const bea = client(env);
    await register(bea, new FakeAuthenticator(), 'bea');
    expect((await bea.call('POST', '/api/passkey/delete', { id: passkeys[0].id })).status).toBe(404);
    expect((await nuevo.call('POST', '/api/passkey/delete', { id: passkeys[0].id })).status).toBe(200);
    expect((await perdido.call('GET', '/api/me')).data.user).toBeNull();
    expect((await login(client(env), vieja)).status).toBe(404);
    expect((await nuevo.call('GET', '/api/me')).data.user.username).toBe('ana');
    expect((await bea.call('GET', '/api/me')).data.user.username).toBe('bea');
  });

  it('lo delicado pide la llave si la sesión no es reciente', async () => {
    let t = Date.now();
    const c = client(env, () => t);
    const auth = new FakeAuthenticator();
    await register(c, auth, 'ana');
    t += 11 * MIN;
    for (const [path, body] of [
      ['/api/recovery-code', {}],
      ['/api/passkey/options', {}],
      ['/api/passkey/delete', { id: 'x' }],
      ['/api/account/delete', { username: 'ana' }],
    ]) {
      const r = await c.call('POST', path, body);
      expect([path, r.status, r.data.confirm]).toEqual([path, 403, true]);
    }
    // La llave de otra cuenta no sirve para confirmar.
    const beaKey = new FakeAuthenticator();
    await register(client(env, () => t), beaKey, 'bea');
    const confirm = async (key) => {
      const o = await c.call('POST', '/api/login/options', {});
      return c.call('POST', '/api/confirm', { challengeId: o.data.challengeId, response: await key.get(o.data.options) });
    };
    expect((await confirm(beaKey)).status).toBe(403);
    expect((await c.call('POST', '/api/recovery-code', {})).status).toBe(403);
    expect((await confirm(auth)).status).toBe(200);
    expect((await c.call('POST', '/api/recovery-code', {})).status).toBe(200);
    // Lo de todos los días no lo pide.
    t += 60 * MIN;
    expect((await c.call('GET', '/api/sync')).status).toBe(200);
  });

  it('un reto no vale para dos inicios de sesión a la vez', async () => {
    const auth = new FakeAuthenticator();
    await register(client(env), auth, 'ana');
    const o = await client(env).call('POST', '/api/login/options', {});
    const body = { challengeId: o.data.challengeId, response: await auth.get(o.data.options) };
    const out = await Promise.all([1, 2].map(() => client(env).call('POST', '/api/login/verify', body)));
    expect(out.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('la copia solo admite partidas y tiene tope por cuenta y para toda la base', async () => {
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    expect((await c.call('POST', '/api/games', { games: [{ id: 'foto', datos: 'x' }] })).status).toBe(400);
    const pad = 'x'.repeat(255 * 1024);
    let status = 200;
    let saved = 0;
    for (let i = 0; status === 200 && i < 20; i++) {
      status = (await c.call('POST', '/api/games', { games: Array.from({ length: 10 }, (_, k) => game(`g${i}-${k}`, { pad })) })).status;
      if (status === 200) saved += 10;
    }
    expect(status).toBe(413);
    expect(saved).toBe(120); // 30 MB
    // Sustituir una que ya está no cuenta dos veces.
    expect((await c.call('POST', '/api/games', { games: [game('g0-0', { pad: 'y' })] })).status).toBe(200);
    // Base casi llena: no admite copias, pero la cuenta sigue funcionando.
    const { prepare } = env.DB;
    env.DB.prepare = (sql) => {
      const s = prepare(sql);
      if (!sql.includes('octet_length')) return s;
      return { bind: (...a) => ({ all: async () => ({ ...(await s.bind(...a).all()), meta: { size_after: 450 * 1024 * 1024 } }) }) };
    };
    expect((await c.call('POST', '/api/games', { games: [game('otra')] })).status).toBe(507);
    expect((await c.call('GET', '/api/sync')).status).toBe(200);
  });

  it('subidas a la vez no se saltan el tope: se vuelve a mirar al guardar', async () => {
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    // Cada subida cree que la cuenta está vacía, como si todas llegaran juntas.
    const { prepare } = env.DB;
    env.DB.prepare = (sql) =>
      sql.includes('COALESCE(SUM(octet_length')
        ? { bind: () => ({ all: async () => ({ results: [{ n: 0, bytes: 0 }] }) }) }
        : prepare(sql);
    const pad = 'x'.repeat(255 * 1024);
    const status = [];
    for (let i = 0; i < 14; i++)
      status.push((await c.call('POST', '/api/games', { games: Array.from({ length: 10 }, (_, k) => game(`g${i}-${k}`, { pad })) })).status);
    expect(status).toEqual([...Array(12).fill(200), 413, 413]);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM games').get().n).toBe(120);
  });

  it('tope general por IP, contando el bloque entero en IPv6', async () => {
    const key = (ip) => ipKey(new Request(ORIGIN, { headers: { 'CF-Connecting-IP': ip } }));
    expect(key('203.0.113.7')).toBe('203.0.113.7');
    expect(key('2001:db8:1:2:aaaa::1')).toBe(key('2001:0db8:0001:0002:ffff:1:2:3'));
    expect(key('2001:db8::1')).toBe('2001:db8:0:0');
    expect(key('2001:db8:1:3::1')).not.toBe(key('2001:db8:1:2::1'));
    env.API_LIMIT = { limit: async () => ({ success: false }) };
    expect((await client(env).call('GET', '/api/me')).status).toBe(429);
  });
});
