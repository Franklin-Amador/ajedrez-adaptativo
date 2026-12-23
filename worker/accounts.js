// Cuentas con llaves de acceso (passkeys) y copia de las partidas en la nube.
//
// - Sin contraseñas: el servidor solo guarda la parte pública de cada llave.
// - Sesión en una cookie HttpOnly; en la base solo está el hash del token.
// - Código de recuperación por si se pierde la llave (se guarda su hash).
// - Las partidas se guardan tal cual; el cliente las valida (sanitizeGame)
//   al descargarlas, así un dato manipulado no puede romper la app.

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { makePushRoutes } from './push.js';
import { SOCIAL_LIMITED, USERNAME_RE, deleteSocialStatements, makeSocialRoutes } from './social.js';

export { USERNAME_RE };

const RP_NAME = 'Ajedrez Adaptativo';
const SESSION_COOKIE = 'ajedrez_sesion';
const SESSION_MS = 180 * 24 * 3600 * 1000;
const CHALLENGE_MS = 5 * 60 * 1000;
/** Lo delicado (llaves, código, borrar la cuenta) exige haber usado la llave hace poco. */
const FRESH_MS = 10 * 60 * 1000;
const RESERVED = new Set(['admin', 'administrador', 'soporte', 'sistema', 'moderador', 'root', 'ajedrez', 'anonimo']);
const MAX_BODY = 3 * 1024 * 1024;
const MAX_GAME_BYTES = 256 * 1024;
const MAX_GAMES = 5000;
// Una partida ocupa unos 12 KB: caben más de 2000 por cuenta.
const MAX_ACCOUNT_BYTES = 30 * 1024 * 1024;
// La base gratis llega a 500 MB para todos: antes de llenarla se dejan de
// admitir copias, para que crear cuentas, entrar y jugar sigan funcionando.
const MAX_DB_BYTES = 400 * 1024 * 1024;
const MAX_BATCH = 25;
const MAX_SETTINGS_BYTES = 16 * 1024;
const MAX_PASSKEYS = 10;
const GAME_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// Sin letras ni números que se confundan (0/O, 1/I/L).
const RECOVERY_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// --- Utilidades ---------------------------------------------------------------

const enc = new TextEncoder();

export function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function sha256(text) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 20 caracteres (unos 99 bits) en grupos de 5: XXXXX-XXXXX-XXXXX-XXXXX. */
export function newRecoveryCode() {
  const chars = [];
  while (chars.length < 20) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      // Rechazo para no sesgar: 248 es el mayor múltiplo de 31 que cabe en un byte.
      if (b < 248 && chars.length < 20) chars.push(RECOVERY_CHARS[b % RECOVERY_CHARS.length]);
    }
  }
  return [0, 5, 10, 15].map((i) => chars.slice(i, i + 5).join('')).join('-');
}

/** Texto de la petición, o vacío si llega otra cosa. */
const text = (v) => (typeof v === 'string' ? v : '');

const normalizeRecovery = (code) => text(code).toUpperCase().replace(/[^A-Z0-9]/g, '');

class ApiError extends Error {
  /** `extra` viaja en la respuesta junto al mensaje. */
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });

function sessionCookie(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

/**
 * Clave del límite de intentos. En IPv6 cada casa tiene un bloque /64 entero:
 * se cuenta el bloque, o bastaría cambiar de dirección para saltárselo.
 */
export function ipKey(request) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : [];
    while (groups.length + end.length < 8) groups.push('0');
    groups.push(...end);
  }
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

// --- Sesiones -----------------------------------------------------------------

async function createSession(env, userId, now) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, now + SESSION_MS)
    .run();
  return sessionCookie(token, Math.floor(SESSION_MS / 1000));
}

async function currentUser(request, env, now) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || token.length > 100) return null;
  return env.DB.prepare(
    `SELECT u.id, u.username, u.created_at, s.token_hash, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256(token), now)
    .first();
}

async function requireUser(request, env, now) {
  const user = await currentUser(request, env, now);
  if (!user) throw new ApiError(401, 'Tu sesión ha caducado. Vuelve a iniciar sesión.');
  return user;
}

/**
 * Como requireUser, pero la sesión tiene que acabar de abrirse o confirmarse
 * con la llave (POST /api/confirm). Así un teléfono prestado o perdido con la
 * app abierta no basta para quedarse con la cuenta.
 */
async function requireFresh(request, env, now) {
  const user = await requireUser(request, env, now);
  if (user.expires_at - SESSION_MS < now - FRESH_MS)
    throw new ApiError(403, 'Confirma que eres tú con tu llave de acceso.', { confirm: true });
  return user;
}

/** Cierra las demás sesiones de la cuenta (y con ellas, sus avisos). */
const closeOtherSessions = (env, user) => [
  env.DB.prepare('DELETE FROM push_subs WHERE user_id = ? AND session_hash != ?').bind(user.id, user.token_hash),
  env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, user.token_hash),
];

// --- Retos de un solo uso ----------------------------------------------------

async function saveChallenge(env, now, row) {
  await env.DB.prepare('DELETE FROM challenges WHERE expires_at < ?').bind(now).run();
  const id = randomToken(16);
  await env.DB.prepare(
    'INSERT INTO challenges (id, kind, challenge, user_id, username, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, row.kind, row.challenge, row.userId ?? null, row.username ?? null, now + CHALLENGE_MS)
    .run();
  return id;
}

/** Lee y borra el reto (así no se puede reutilizar). */
async function takeChallenge(env, now, id, kind) {
  if (typeof id !== 'string' || id.length > 64) throw new ApiError(400, 'Petición no válida.');
  // En una sola sentencia: dos peticiones a la vez no pueden usar el mismo.
  const row = await env.DB.prepare('DELETE FROM challenges WHERE id = ? AND kind = ? RETURNING *').bind(id, kind).first();
  if (!row || row.expires_at < now) throw new ApiError(400, 'La solicitud caducó. Inténtalo de nuevo.');
  return row;
}

// --- Llaves -------------------------------------------------------------------

function checkUsername(raw) {
  const username = text(raw).trim().toLowerCase();
  if (!USERNAME_RE.test(username))
    throw new ApiError(400, 'El nombre debe tener de 3 a 20 letras, números o guiones bajos (sin espacios ni tildes).');
  if (RESERVED.has(username)) throw new ApiError(409, 'Ese nombre no está disponible.');
  return username;
}

async function verifyNewPasskey(ctx, row, response) {
  let result;
  try {
    result = await verifyRegistrationResponse({
      response,
      expectedChallenge: row.challenge,
      expectedOrigin: ctx.origin,
      expectedRPID: ctx.rpID,
    });
  } catch {
    throw new ApiError(400, 'No se pudo verificar la llave de acceso.');
  }
  if (!result.verified) throw new ApiError(400, 'No se pudo verificar la llave de acceso.');
  return result.registrationInfo.credential;
}

function insertCredential(env, cred, userId, now) {
  return env.DB.prepare(
    'INSERT INTO credentials (id, user_id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).bind(cred.id, userId, b64url(cred.publicKey), cred.counter, JSON.stringify(cred.transports ?? []), now);
}

/** Comprueba la firma de una llave ya registrada. Devuelve su fila (con el nombre de la cuenta). */
async function verifyPasskey({ env, now, body, origin, rpID }) {
  const row = await takeChallenge(env, now, body.challengeId, 'login');
  const credId = body.response?.id;
  if (typeof credId !== 'string' || credId.length > 1024) throw new ApiError(400, 'Petición no válida.');
  const cred = await env.DB.prepare(
    'SELECT c.*, u.username FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.id = ?',
  )
    .bind(credId)
    .first();
  if (!cred) throw new ApiError(404, 'Esa llave ya no está asociada a ninguna cuenta. Quizá la cuenta se borró.');
  let result;
  try {
    result = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: row.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: cred.id,
        publicKey: fromB64url(cred.public_key),
        counter: cred.counter,
        transports: JSON.parse(cred.transports ?? '[]'),
      },
    });
  } catch {
    throw new ApiError(400, 'No se pudo verificar la llave de acceso.');
  }
  if (!result.verified) throw new ApiError(400, 'No se pudo verificar la llave de acceso.');
  await env.DB.prepare('UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?')
    .bind(result.authenticationInfo.newCounter, now, cred.id)
    .run();
  return cred;
}

// --- Rutas --------------------------------------------------------------------

const routes = {
  'GET /api/me': async ({ request, env, now }) => {
    const user = await currentUser(request, env, now);
    return json({ user: user ? { username: user.username, createdAt: user.created_at } : null });
  },

  'POST /api/register/options': async ({ env, now, body, rpID }) => {
    const username = checkUsername(body.username);
    const taken = await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
    if (taken) throw new ApiError(409, 'Ese nombre ya está en uso.');
    const userId = randomToken(16);
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userName: username,
      userID: enc.encode(userId),
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const challengeId = await saveChallenge(env, now, { kind: 'register', challenge: options.challenge, userId, username });
    return json({ challengeId, options });
  },

  'POST /api/register/verify': async (ctx) => {
    const { env, now, body } = ctx;
    const row = await takeChallenge(env, now, body.challengeId, 'register');
    const cred = await verifyNewPasskey(ctx, row, body.response);
    const recoveryCode = newRecoveryCode();
    try {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO users (id, username, created_at, recovery_hash) VALUES (?, ?, ?, ?)').bind(
          row.user_id,
          row.username,
          now,
          await sha256(normalizeRecovery(recoveryCode)),
        ),
        insertCredential(env, cred, row.user_id, now),
      ]);
    } catch (e) {
      if (/UNIQUE/i.test(String(e))) throw new ApiError(409, 'Ese nombre ya está en uso.');
      throw e;
    }
    const cookie = await createSession(env, row.user_id, now);
    return json({ username: row.username, recoveryCode }, 200, { 'Set-Cookie': cookie });
  },

  'POST /api/login/options': async ({ env, now, rpID }) => {
    // Sin lista de llaves: el teléfono ofrece las que tenga para este sitio.
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] });
    const challengeId = await saveChallenge(env, now, { kind: 'login', challenge: options.challenge });
    return json({ challengeId, options });
  },

  'POST /api/login/verify': async (ctx) => {
    const { env, now } = ctx;
    const cred = await verifyPasskey(ctx);
    await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
    const cookie = await createSession(env, cred.user_id, now);
    return json({ username: cred.username }, 200, { 'Set-Cookie': cookie });
  },

  /** Entrar con el código de recuperación; se cambia por uno nuevo al usarlo. */
  'POST /api/recover': async ({ env, now, body }) => {
    const username = text(body.username).trim().toLowerCase();
    const code = normalizeRecovery(body.code);
    const user = USERNAME_RE.test(username)
      ? await env.DB.prepare('SELECT id, recovery_hash FROM users WHERE username = ?').bind(username).first()
      : null;
    // Mismo mensaje si no existe el usuario o el código no coincide.
    if (!user || code.length !== 20 || (await sha256(code)) !== user.recovery_hash)
      throw new ApiError(401, 'El nombre o el código de recuperación no coinciden.');
    const recoveryCode = newRecoveryCode();
    // Quien recupera la cuenta suele haber perdido un teléfono: se cierran
    // todas las sesiones. Las llaves se quitan una a una desde la app.
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').bind(await sha256(normalizeRecovery(recoveryCode)), user.id),
      env.DB.prepare('DELETE FROM push_subs WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    ]);
    const cookie = await createSession(env, user.id, now);
    return json({ username, recoveryCode }, 200, { 'Set-Cookie': cookie });
  },

  /** Vuelve a usar la llave con la sesión abierta, para lo que exige requireFresh. */
  'POST /api/confirm': async (ctx) => {
    const { request, env, now } = ctx;
    const user = await requireUser(request, env, now);
    const cred = await verifyPasskey(ctx);
    if (cred.user_id !== user.id) throw new ApiError(403, 'Esa llave es de otra cuenta.');
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(now + SESSION_MS, user.token_hash).run();
    return json({ ok: true }, 200, {
      'Set-Cookie': sessionCookie(readCookie(request, SESSION_COOKIE), Math.floor(SESSION_MS / 1000)),
    });
  },

  /** Tus llaves, para reconocer y quitar la de un teléfono perdido. */
  'GET /api/passkeys': async ({ request, env, now }) => {
    const user = await requireUser(request, env, now);
    const { results } = await env.DB.prepare(
      'SELECT id, created_at, last_used_at FROM credentials WHERE user_id = ? ORDER BY created_at',
    )
      .bind(user.id)
      .all();
    return json({ passkeys: results.map((c) => ({ id: c.id, createdAt: c.created_at, lastUsedAt: c.last_used_at })) });
  },

  /** Quita una llave y cierra las demás sesiones (no se sabe cuál abrió esa llave). */
  'POST /api/passkey/delete': async ({ request, env, now, body }) => {
    const user = await requireFresh(request, env, now);
    const id = text(body.id);
    const own = await env.DB.prepare('SELECT 1 AS n FROM credentials WHERE id = ? AND user_id = ?').bind(id, user.id).first();
    if (!own) throw new ApiError(404, 'Esa llave ya no está en tu cuenta.');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM credentials WHERE id = ? AND user_id = ?').bind(id, user.id),
      ...closeOtherSessions(env, user),
    ]);
    return json({ ok: true });
  },

  'POST /api/sessions/close-others': async ({ request, env, now }) => {
    const user = await requireUser(request, env, now);
    await env.DB.batch(closeOtherSessions(env, user));
    return json({ ok: true });
  },

  /** Añadir otra llave a la cuenta (otro dispositivo o tras recuperarla). */
  'POST /api/passkey/options': async ({ request, env, now, rpID }) => {
    const user = await requireFresh(request, env, now);
    const { results } = await env.DB.prepare('SELECT id, transports FROM credentials WHERE user_id = ?').bind(user.id).all();
    if (results.length >= MAX_PASSKEYS) throw new ApiError(400, `Una cuenta puede tener como mucho ${MAX_PASSKEYS} llaves.`);
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userName: user.username,
      userID: enc.encode(user.id),
      attestationType: 'none',
      excludeCredentials: results.map((c) => ({ id: c.id, transports: JSON.parse(c.transports ?? '[]') })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const challengeId = await saveChallenge(env, now, { kind: 'add', challenge: options.challenge, userId: user.id });
    return json({ challengeId, options });
  },

  'POST /api/passkey/verify': async (ctx) => {
    const { request, env, now, body } = ctx;
    const user = await requireUser(request, env, now);
    const row = await takeChallenge(env, now, body.challengeId, 'add');
    if (row.user_id !== user.id) throw new ApiError(400, 'Petición no válida.');
    const cred = await verifyNewPasskey(ctx, row, body.response);
    try {
      await insertCredential(env, cred, user.id, now).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e))) throw new ApiError(409, 'Esa llave ya está en tu cuenta.');
      throw e;
    }
    return json({ ok: true });
  },

  'POST /api/recovery-code': async ({ request, env, now }) => {
    const user = await requireFresh(request, env, now);
    const recoveryCode = newRecoveryCode();
    await env.DB.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?')
      .bind(await sha256(normalizeRecovery(recoveryCode)), user.id)
      .run();
    return json({ recoveryCode });
  },

  'POST /api/logout': async ({ request, env }) => {
    const token = readCookie(request, SESSION_COOKIE);
    if (token && token.length <= 100) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  },

  /** Borra la cuenta y todo lo suyo. Hay que escribir el nombre para confirmar. */
  'POST /api/account/delete': async ({ request, env, now, body }) => {
    const user = await requireFresh(request, env, now);
    if (text(body.username).trim().toLowerCase() !== user.username)
      throw new ApiError(400, 'Escribe tu nombre de usuario exactamente para confirmar.');
    await env.DB.batch(
      ['games', 'settings', 'credentials', 'sessions', 'challenges']
        .map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(user.id))
        .concat(deleteSocialStatements(env, user.id))
        .concat(env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id)),
    );
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  },

  // --- Sincronización ---

  /** Qué partidas tiene la nube (id + huella) y los ajustes guardados. */
  'GET /api/sync': async ({ request, env, now }) => {
    const user = await requireUser(request, env, now);
    const { results } = await env.DB.prepare('SELECT game_id, rev FROM games WHERE user_id = ?').bind(user.id).all();
    const settings = await env.DB.prepare('SELECT data, updated_at FROM settings WHERE user_id = ?').bind(user.id).first();
    return json({
      games: results.map((r) => ({ id: r.game_id, rev: r.rev })),
      settings: settings ? { data: JSON.parse(settings.data), updatedAt: settings.updated_at } : null,
    });
  },

  'POST /api/games': async ({ request, env, now, body }) => {
    const user = await requireUser(request, env, now);
    const games = Array.isArray(body.games) ? body.games : null;
    if (!games || games.length > MAX_BATCH) throw new ApiError(400, 'Petición no válida.');
    const rows = [];
    for (const g of games) {
      const id = g?.id;
      if (typeof id !== 'string' || !GAME_ID_RE.test(id)) throw new ApiError(400, 'Partida no válida.');
      if (!Array.isArray(g.moves) || typeof g.startedAt !== 'string') throw new ApiError(400, 'Partida no válida.');
      const data = JSON.stringify(g);
      if (enc.encode(data).length > MAX_GAME_BYTES) throw new ApiError(413, 'Una partida es demasiado grande para guardarla.');
      rows.push({ id, data, rev: (await sha256(data)).slice(0, 16) });
    }
    if (rows.length) {
      // Lo que ya hay, sin contar las que se van a sustituir.
      const { results, meta } = await env.DB.prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(octet_length(data)), 0) AS bytes FROM games
         WHERE user_id = ? AND game_id NOT IN (${rows.map(() => '?').join(',')})`,
      )
        .bind(user.id, ...rows.map((r) => r.id))
        .all();
      const { n, bytes } = results[0];
      if (n + rows.length > MAX_GAMES) throw new ApiError(413, `La copia en la nube admite hasta ${MAX_GAMES} partidas.`);
      if (bytes + rows.reduce((t, r) => t + enc.encode(r.data).length, 0) > MAX_ACCOUNT_BYTES)
        throw new ApiError(413, 'Tu copia en la nube está llena. Las partidas siguen en este dispositivo.');
      if ((meta?.size_after ?? 0) > MAX_DB_BYTES) {
        console.error('base de datos casi llena', meta.size_after);
        throw new ApiError(507, 'La copia en la nube no admite más partidas ahora. Siguen en este dispositivo.');
      }
      const inserts = rows.map((r) =>
        env.DB.prepare(
          `INSERT INTO games (user_id, game_id, rev, data, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id, game_id) DO UPDATE SET rev = excluded.rev, data = excluded.data, updated_at = excluded.updated_at
           WHERE games.rev != excluded.rev`,
        ).bind(user.id, r.id, r.rev, r.data, now),
      );
      // Varias subidas a la vez pasarían todas la comprobación de arriba, así que
      // el tope se vuelve a mirar dentro de la transacción: json('lleno') no es
      // JSON, da error y el lote entero se deshace.
      const guard = env.DB.prepare(
        `SELECT CASE WHEN COUNT(*) > ${MAX_GAMES} OR SUM(octet_length(data)) > ${MAX_ACCOUNT_BYTES} THEN json('lleno') END AS ok
         FROM games WHERE user_id = ?`,
      ).bind(user.id);
      try {
        await env.DB.batch([...inserts, guard]);
      } catch (e) {
        if (/malformed JSON/i.test(String(e)))
          throw new ApiError(413, 'Tu copia en la nube está llena. Las partidas siguen en este dispositivo.');
        throw e;
      }
    }
    return json({ saved: rows.map((r) => ({ id: r.id, rev: r.rev })) });
  },

  'POST /api/games/get': async ({ request, env, now, body }) => {
    const user = await requireUser(request, env, now);
    const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string' && GAME_ID_RE.test(id)) : [];
    if (ids.length > MAX_BATCH) throw new ApiError(400, 'Petición no válida.');
    if (!ids.length) return json({ games: [] });
    const { results } = await env.DB.prepare(
      `SELECT data, rev FROM games WHERE user_id = ? AND game_id IN (${ids.map(() => '?').join(',')})`,
    )
      .bind(user.id, ...ids)
      .all();
    return json({ games: results.map((r) => ({ rev: r.rev, game: JSON.parse(r.data) })) });
  },

  'POST /api/settings': async ({ request, env, now, body }) => {
    const user = await requireUser(request, env, now);
    const data = JSON.stringify(body.settings ?? null);
    if (!body.settings || typeof body.settings !== 'object' || data.length > MAX_SETTINGS_BYTES)
      throw new ApiError(400, 'Ajustes no válidos.');
    const updatedAt = Number.isFinite(body.updatedAt) ? Math.min(Number(body.updatedAt), now) : now;
    await env.DB.prepare(
      `INSERT INTO settings (user_id, data, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    )
      .bind(user.id, data, updatedAt)
      .run();
    return json({ ok: true });
  },

  // --- Perfil y amigos (worker/social.js) ---
  ...makeSocialRoutes({ ApiError, json, requireUser }),

  // --- Avisos con la app cerrada (worker/push.js) ---
  ...makePushRoutes({ ApiError, json, requireUser }),
};

const LIMITED = new Set([
  'POST /api/register/options',
  'POST /api/register/verify',
  'POST /api/login/options',
  'POST /api/login/verify',
  'POST /api/recover',
  'POST /api/confirm',
]);

/**
 * Atiende /api/*. `now` se puede fijar en las pruebas. `waitUntil` deja
 * trabajo para después de responder; sin él, la ruta lo espera.
 */
export async function handleApi(request, env, now = Date.now(), waitUntil = undefined) {
  const url = new URL(request.url);
  const key = `${request.method} ${url.pathname}`;
  const route = routes[key];
  if (!route) return json({ error: 'No encontrado.' }, 404);
  try {
    // Tope general por IP, muy por encima de lo que pide la app en uso normal.
    if (env.API_LIMIT && !(await env.API_LIMIT.limit({ key: ipKey(request) })).success)
      throw new ApiError(429, 'Demasiadas peticiones. Espera un minuto.');
    let body = {};
    if (request.method !== 'GET') {
      // Contra peticiones forzadas desde otras webs: mismo origen y JSON.
      if (request.headers.get('Origin') !== url.origin) throw new ApiError(403, 'Origen no permitido.');
      if (!(request.headers.get('Content-Type') ?? '').includes('application/json')) throw new ApiError(415, 'Se esperaba JSON.');
      if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) throw new ApiError(413, 'Petición demasiado grande.');
      const text = await request.text();
      if (text.length > MAX_BODY) throw new ApiError(413, 'Petición demasiado grande.');
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        throw new ApiError(400, 'JSON no válido.');
      }
      if (!body || typeof body !== 'object') throw new ApiError(400, 'Petición no válida.');
    }
    if (LIMITED.has(key) && env.AUTH_LIMIT) {
      const { success } = await env.AUTH_LIMIT.limit({ key: ipKey(request) });
      if (!success) throw new ApiError(429, 'Demasiados intentos. Espera un minuto.');
    }
    // Buscar nombres e invitar: mismo límite, con su propio contador.
    if (SOCIAL_LIMITED.has(key) && env.AUTH_LIMIT) {
      const { success } = await env.AUTH_LIMIT.limit({ key: `social:${ipKey(request)}` });
      if (!success) throw new ApiError(429, 'Demasiados intentos. Espera un minuto.');
    }
    return await route({ request, env, now, body, url, origin: url.origin, rpID: url.hostname, waitUntil });
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message, ...e.extra }, e.status);
    console.error('api', key, e);
    return json({ error: 'Error del servidor. Inténtalo más tarde.' }, 500);
  }
}
