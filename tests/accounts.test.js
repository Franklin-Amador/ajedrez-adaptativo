// Cuentas con llaves de acceso, de punta a punta: una base SQLite real con la
// misma migración que D1 y un "autenticador" falso que crea y firma llaves
// igual que un teléfono (ES256, atestación "none").

import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { encodeCBOR } from '@levischuck/tiny-cbor';
import { beforeEach, describe, expect, it } from 'vitest';
import { b64url, handleApi, newRecoveryCode } from '../worker/accounts.js';

const ORIGIN = 'https://ajedrez.test';
const RP_ID = 'ajedrez.test';
const enc = new TextEncoder();

// --- D1 sobre node:sqlite -----------------------------------------------------

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_cuentas.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

// --- Autenticador falso -------------------------------------------------------

const sha = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) (out.set(p, i), (i += p.length));
  return out;
};
const u32 = (n) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

/** Firma ECDSA en bruto (r||s) a DER, como la entrega un autenticador. */
function derSignature(raw) {
  const int = (b) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    b = b.slice(i);
    if (b[0] & 0x80) b = concat(new Uint8Array([0]), b);
    return concat(new Uint8Array([0x02, b.length]), b);
  };
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

class FakeAuthenticator {
  constructor() {
    this.keys = new Map(); // credId -> { key, userHandle, counter }
  }

  async create(options, origin = ORIGIN) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const credId = crypto.getRandomValues(new Uint8Array(16));
    const id = b64url(credId);
    this.keys.set(id, { key: pair.privateKey, userHandle: options.user.id, counter: 0 });
    const cose = encodeCBOR(
      new Map([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x, 'base64url')],
        [-3, Buffer.from(jwk.y, 'base64url')],
      ]),
    );
    const authData = concat(
      await sha(enc.encode(options.rp.id)),
      new Uint8Array([0x45]), // presencia + verificación + datos de la llave
      u32(0),
      new Uint8Array(16), // aaguid
      new Uint8Array([0, credId.length]),
      credId,
      new Uint8Array(cose),
    );
    const attestationObject = encodeCBOR(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
    const clientData = enc.encode(JSON.stringify({ type: 'webauthn.create', challenge: options.challenge, origin }));
    return {
      id,
      rawId: id,
      type: 'public-key',
      clientExtensionResults: {},
      response: { clientDataJSON: b64url(clientData), attestationObject: b64url(new Uint8Array(attestationObject)), transports: ['internal'] },
    };
  }

  async get(options, id = [...this.keys.keys()][0], origin = ORIGIN) {
    const k = this.keys.get(id);
    k.counter++;
    const authData = concat(await sha(enc.encode(options.rpId)), new Uint8Array([0x05]), u32(k.counter));
    const clientData = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge: options.challenge, origin }));
    const signed = concat(authData, await sha(clientData));
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.key, signed));
    return {
      id,
      rawId: id,
      type: 'public-key',
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64url(clientData),
        authenticatorData: b64url(authData),
        signature: b64url(derSignature(raw)),
        userHandle: k.userHandle,
      },
    };
  }
}

// --- Cliente de prueba --------------------------------------------------------

function client(env) {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const init = { method, headers: { Cookie: cookie, ...headers } };
    if (method !== 'GET') {
      init.headers = { Origin: ORIGIN, 'Content-Type': 'application/json', ...init.headers };
      init.body = JSON.stringify(body ?? {});
    }
    const res = await handleApi(new Request(ORIGIN + path, init), env);
    const set = res.headers.get('Set-Cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json(), setCookie: set };
  };
  return { call, get cookie() { return cookie; }, set cookie(c) { cookie = c; } };
}

async function register(c, auth, username) {
  const opts = await c.call('POST', '/api/register/options', { username });
  expect(opts.status).toBe(200);
  const response = await auth.create(opts.data.options);
  return c.call('POST', '/api/register/verify', { challengeId: opts.data.challengeId, response });
}

async function login(c, auth, id) {
  const opts = await c.call('POST', '/api/login/options', {});
  const response = await auth.get(opts.data.options, id);
  return c.call('POST', '/api/login/verify', { challengeId: opts.data.challengeId, response });
}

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
    await c.call('POST', '/api/games', { games: [{ id: 'g1', moves: [] }] });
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
    const up = await ana.call('POST', '/api/games', { games: [{ id: 'g1', result: '1-0' }, { id: 'g2', result: '0-1' }] });
    expect(up.data.saved).toHaveLength(2);
    const list = await ana.call('GET', '/api/sync');
    expect(list.data.games.map((g) => g.id).sort()).toEqual(['g1', 'g2']);
    const got = await ana.call('POST', '/api/games/get', { ids: ['g1'] });
    expect(got.data.games[0].game).toEqual({ id: 'g1', result: '1-0' });
    // Otra cuenta no ve ni descarga las partidas de ana.
    expect((await bea.call('GET', '/api/sync')).data.games).toEqual([]);
    expect((await bea.call('POST', '/api/games/get', { ids: ['g1'] })).data.games).toEqual([]);
    // Volver a subir una partida cambiada actualiza su huella.
    const rev1 = list.data.games.find((g) => g.id === 'g1').rev;
    await ana.call('POST', '/api/games', { games: [{ id: 'g1', result: '1-0', analizada: true }] });
    const rev2 = (await ana.call('GET', '/api/sync')).data.games.find((g) => g.id === 'g1').rev;
    expect(rev2).not.toBe(rev1);
  });

  it('exige sesión y valida tamaños e ids', async () => {
    const anon = client(env);
    expect((await anon.call('GET', '/api/sync')).status).toBe(401);
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    expect((await c.call('POST', '/api/games', { games: [{ id: '../x' }] })).status).toBe(400);
    expect((await c.call('POST', '/api/games', { games: [{ id: 'g', pad: 'x'.repeat(300 * 1024) }] })).status).toBe(413);
    expect((await c.call('POST', '/api/games', { games: Array.from({ length: 26 }, (_, i) => ({ id: 'g' + i })) })).status).toBe(400);
  });

  it('guarda los ajustes con su fecha', async () => {
    const c = client(env);
    await register(c, new FakeAuthenticator(), 'ana');
    await c.call('POST', '/api/settings', { settings: { theme: { board: 'arce', pieces: 'runas' } }, updatedAt: 1000 });
    const s = (await c.call('GET', '/api/sync')).data.settings;
    expect(s).toEqual({ data: { theme: { board: 'arce', pieces: 'runas' } }, updatedAt: 1000 });
  });
});
