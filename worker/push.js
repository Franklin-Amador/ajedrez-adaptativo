// Avisos con la app cerrada (Web Push estándar, RFC 8030 y 8292).
//
// - El aviso va vacío: solo "toca el timbre". El service worker pregunta a
//   GET /api/push/pending qué pasó, con la cookie de sesión. Así el servicio
//   de avisos (Google, Mozilla, Apple, Microsoft) no ve nombres ni salas y no
//   hace falta cifrar el mensaje, solo firmar quién lo manda (VAPID).
// - La llave está en el secreto VAPID_KEY: "pública.privada", las dos en
//   base64url (la crea scripts/vapid.mjs). Sin el secreto, la app no ofrece
//   los avisos y todo lo demás funciona igual.

const enc = new TextEncoder();
const MAX_SUBS = 10; // navegadores por cuenta
const MAX_ENDPOINT = 1024;
const JWT_SECONDS = 12 * 3600; // el máximo del estándar son 24 h
const SEND_TIMEOUT_MS = 10_000;
/** Contacto que pide el estándar: la web de la app. */
const CONTACT = 'https://ajedrez-adaptativo.joelamador55.workers.dev';

// Solo servicios de avisos conocidos: la dirección la manda el navegador y sin
// esta lista cualquiera podría hacer que el Worker llamara a otro servidor.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge en Android, Samsung Internet...
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function validEndpoint(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_ENDPOINT) return false;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
}

/** Parte pública de la llave, o null si los avisos no están configurados. */
export function publicKey(env) {
  const pub = String(env.VAPID_KEY ?? '').trim().split('.')[0];
  return /^[A-Za-z0-9_-]{87}$/.test(pub) ? pub : null;
}

/** Cabecera Authorization: un JWT (ES256) válido solo para ese servicio de avisos. */
export async function vapidHeader(env, endpoint, now) {
  const [pub, d] = env.VAPID_KEY.trim().split('.');
  const point = fromB64url(pub); // 0x04 + x (32) + y (32)
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: b64url(point.slice(1, 33)), y: b64url(point.slice(33, 65)), d },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const part = (o) => b64url(enc.encode(JSON.stringify(o)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + JWT_SECONDS, sub: CONTACT };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)));
  return `vapid t=${unsigned}.${b64url(sig)}, k=${pub}`;
}

/** Toca el timbre en los navegadores de esa cuenta. Nunca lanza: es un extra. */
export async function notifyUser(env, userId, now, ttlSeconds) {
  if (!publicKey(env)) return;
  try {
    const { results } = await env.DB.prepare(
      `SELECT p.endpoint FROM push_subs p JOIN sessions s ON s.token_hash = p.session_hash
       WHERE p.user_id = ? AND s.expires_at > ?`,
    )
      .bind(userId, now)
      .all();
    await Promise.all(results.map((r) => ring(env, r.endpoint, now, ttlSeconds)));
  } catch (e) {
    console.error('avisos', e);
  }
}

async function ring(env, endpoint, now, ttlSeconds) {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(env, endpoint, now),
        TTL: String(ttlSeconds),
        Urgency: 'high',
        Topic: 'invitacion', // con el teléfono apagado, solo se guarda la última
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    // El navegador ya no la usa (app desinstalada, permiso retirado...).
    if (res.status === 404 || res.status === 410)
      await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(endpoint).run();
    else if (!res.ok) console.error('avisos', new URL(endpoint).hostname, res.status);
  } catch (e) {
    console.error('avisos', new URL(endpoint).hostname, e);
  }
}

export function makePushRoutes({ ApiError, json, requireUser }) {
  const endpointOf = (body) => {
    if (!validEndpoint(body.endpoint)) throw new ApiError(400, 'Este navegador usa un servicio de avisos que la app no admite.');
    return body.endpoint;
  };

  return {
    'GET /api/push/key': async ({ env }) => json({ key: publicKey(env) }),

    /** Activa los avisos en este navegador, mientras dure esta sesión. */
    'POST /api/push/subscribe': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const endpoint = endpointOf(body);
      if (!publicKey(env)) throw new ApiError(503, 'Los avisos no están disponibles ahora.');
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO push_subs (endpoint, user_id, session_hash, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, session_hash = excluded.session_hash,
             created_at = excluded.created_at
           WHERE push_subs.session_hash != excluded.session_hash`,
        ).bind(endpoint, me.id, me.token_hash, now),
        env.DB.prepare(
          `DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN
             (SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ${MAX_SUBS})`,
        ).bind(me.id, me.id),
      ]);
      return json({ ok: true });
    },

    'POST /api/push/unsubscribe': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(endpointOf(body), me.id).run();
      return json({ ok: true });
    },

    /**
     * Lo que pregunta el service worker al sonar el timbre. No es un latido:
     * recibir un aviso con la app cerrada no te pone "en línea".
     */
    'GET /api/push/pending': async ({ request, env, now }) => {
      const me = await requireUser(request, env, now);
      const { results } = await env.DB.prepare(
        `SELECT u.username FROM invites i JOIN users u ON u.id = i.from_id
         WHERE i.to_id = ? AND i.status = 'pending' AND i.expires_at > ? ORDER BY i.created_at DESC`,
      )
        .bind(me.id, now)
        .all();
      return json({ invites: results.map((r) => r.username) });
    },
  };
}
