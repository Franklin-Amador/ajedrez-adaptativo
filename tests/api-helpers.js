// Piezas comunes para probar las rutas /api de punta a punta: una base SQLite
// real con las mismas migraciones que D1 y un "autenticador" falso que crea y
// firma llaves igual que un teléfono (ES256, atestación "none").

import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { encodeCBOR } from '@levischuck/tiny-cbor';
import { expect } from 'vitest';
import { b64url, handleApi } from '../worker/accounts.js';

export const ORIGIN = 'https://ajedrez.test';
export const RP_ID = 'ajedrez.test';
const enc = new TextEncoder();

// --- D1 sobre node:sqlite -----------------------------------------------------

export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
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

export class FakeAuthenticator {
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

/** Cliente con su propia cookie. `clock` fija la hora del servidor (pruebas de caducidad). */
export function client(env, clock) {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const init = { method, headers: { Cookie: cookie, ...headers } };
    if (method !== 'GET') {
      init.headers = { Origin: ORIGIN, 'Content-Type': 'application/json', ...init.headers };
      init.body = JSON.stringify(body ?? {});
    }
    const res = await handleApi(new Request(ORIGIN + path, init), env, clock?.());
    const set = res.headers.get('Set-Cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json(), setCookie: set };
  };
  return { call, get cookie() { return cookie; }, set cookie(c) { cookie = c; } };
}

export async function register(c, auth, username) {
  const opts = await c.call('POST', '/api/register/options', { username });
  expect(opts.status).toBe(200);
  const response = await auth.create(opts.data.options);
  return c.call('POST', '/api/register/verify', { challengeId: opts.data.challengeId, response });
}

export async function login(c, auth, id) {
  const opts = await c.call('POST', '/api/login/options', {});
  const response = await auth.get(opts.data.options, id);
  return c.call('POST', '/api/login/verify', { challengeId: opts.data.challengeId, response });
}

