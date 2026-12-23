// Perfil público y amigos (requieren cuenta).
//
// - Lo que otra persona puede ver de ti es solo el perfil público (nombre,
//   banner, estadísticas resumidas y logros) y si estás en línea, y solo si
//   sois amigos. Las partidas nunca salen de tu cuenta.
// - Presencia e invitaciones por consulta periódica (POST /api/friends/poll)
//   mientras la app está abierta: ver docs/ARQUITECTURA.md para el porqué.
// - Un bloqueo corta la amistad, borra las invitaciones y no deja a esa
//   persona enviarte solicitudes ni invitarte.

import { CODE_RE } from '../server/rooms.js';
import { notifyUser } from './push.js';

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

/** Banners de perfil y el logro que desbloquea cada uno (igual que src/banners.ts). */
export const BANNER_UNLOCKS = {
  amanecer: null,
  fuga: null,
  oleaje: null,
  aurora: 'constancia',
  runas: 'limpia',
  mosaico: 'racha',
  corona: 'mate',
  constelacion: 'maestro',
  iceberg: 'imparable',
  pasteleria: null,
  caravana: 'cien',
  faroles: 'reto30',
};

/** Avatares (emblemas) y el logro que desbloquea cada uno (igual que src/avatars.ts). */
export const AVATAR_UNLOCKS = {
  brote: null,
  faro: null,
  cometa: null,
  luna: null,
  flor: 'limpia',
  cumbre: 'mate',
  arena: 'racha',
  escudo: 'maestro',
  narval: 'coz',
  fresa: null,
  fenec: 'gigante',
  escalera: 'reto7',
};

/** Ids de src/achievements.ts: lo demás se descarta al guardar el perfil. */
export const ACHIEVEMENT_IDS = new Set([
  'primera', 'victoria', 'aprendiz', 'veterano', 'maestro', 'mate', 'brillante', 'precision', 'limpia',
  'remontada', 'bicolor', 'racha', 'maraton', 'tablas', 'social', 'duelo', 'constancia', 'dedicacion',
  'reto', 'reto7', 'reto30', 'caos', 'bullet', 'golpe',
  'explorador', 'domador', 'enroque', 'gemelos', 'rincon', 'mundos',
  'ojo', 'vigia', 'firme', 'coronar', 'gigante', 'coz', 'imparable', 'cien',
]);

export const ONLINE_MS = 120_000; // la app consulta cada 10-30 s mientras está a la vista
// La presencia se reescribe como mucho cada 50 s: las consultas más seguidas
// solo leen (D1 gratis: 100 000 escrituras al día).
const PRESENCE_WRITE_MS = 50_000;
const INVITE_MS = 10 * 60 * 1000;
// Volver a invitar a la misma persona enseguida cambia la sala, pero no la vuelve a avisar.
const RING_AGAIN_MS = 60_000;
const MAX_FRIENDS = 200; // amigos + solicitudes, por cuenta
const MAX_OUTGOING = 50;
const MAX_INCOMING = 100;
const MAX_BLOCKS = 500;
const MAX_COUNT = 1_000_000;
const DAY_MS = 86_400_000;
/** Días de resultados del reto que se guardan y se devuelven. */
export const DAILY_KEEP_DAYS = 400;
const MAX_DAILY_BATCH = 60;
const MAX_ATTEMPTS = 999;

const randomId = () => {
  let s = '';
  for (const b of crypto.getRandomValues(new Uint8Array(16))) s += b.toString(16).padStart(2, '0');
  return s;
};

const pair = (a, b) => (a < b ? [a, b] : [b, a]);

/** Sentencias que borran todo lo social de una cuenta (al borrarla). */
export function deleteSocialStatements(env, userId) {
  return [
    env.DB.prepare('DELETE FROM profiles WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM presence WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM friendships WHERE user_a = ? OR user_b = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM invites WHERE from_id = ? OR to_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM daily WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM push_subs WHERE user_id = ?').bind(userId),
  ];
}

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Valida los resultados del reto que manda el dispositivo. El día es la fecha
 * local del teléfono: se admite hasta un día por delante o por detrás de la
 * fecha UTC del servidor (husos horarios), y nada más viejo que lo que se guarda.
 */
const nextDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

/**
 * Racha de cada fila (ordenadas por día): si está resuelto, los días seguidos
 * resueltos que acaban ese día; si se rindió, los que acababan el anterior.
 */
export function dailyStreaks(rows) {
  const out = [];
  let prevDay = null;
  let run = 0; // racha que acaba en prevDay (0 si ese día no se resolvió)
  for (const r of rows) {
    const before = prevDay && nextDay(prevDay) === r.day ? run : 0;
    run = r.solved ? before + 1 : 0;
    out.push(r.solved ? run : before);
    prevDay = r.day;
  }
  return out;
}

export function cleanDaily(body, now) {
  const list = body?.results;
  if (!Array.isArray(list) || list.length > MAX_DAILY_BATCH) return null;
  const newest = utcDay(now + DAY_MS);
  const oldest = utcDay(now - DAILY_KEEP_DAYS * DAY_MS);
  const out = new Map();
  for (const r of list) {
    const day = r?.day;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return null;
    if (day > newest || day < oldest) continue;
    if (!Number.isInteger(r.attempts) || r.attempts < 1 || r.attempts > MAX_ATTEMPTS) return null;
    if (typeof r.solved !== 'boolean') return null;
    out.set(day, { day, attempts: r.attempts, solved: r.solved });
  }
  return [...out.values()];
}

/** Valida el perfil que manda el dispositivo. Devuelve null si no es válido. */
export function cleanProfile(body) {
  const banner = body?.banner;
  if (typeof banner !== 'string' || !Object.hasOwn(BANNER_UNLOCKS, banner)) return null;
  const s = body.stats;
  if (!s || typeof s !== 'object') return null;
  const int = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_COUNT ? v : null);
  const stats = { games: int(s.games), wins: int(s.wins), draws: int(s.draws), losses: int(s.losses) };
  if (Object.values(stats).some((v) => v === null)) return null;
  if (stats.wins + stats.draws + stats.losses > stats.games) return null;
  const acc = s.accuracy;
  if (acc !== null && !(Number.isInteger(acc) && acc >= 0 && acc <= 100)) return null;
  stats.accuracy = acc;
  if (!Array.isArray(body.achievements) || body.achievements.length > 100) return null;
  const achievements = [...new Set(body.achievements.filter((a) => typeof a === 'string' && ACHIEVEMENT_IDS.has(a)))];
  // Un banner bloqueado solo vale si su logro está en la lista.
  const unlock = BANNER_UNLOCKS[banner];
  if (unlock && !achievements.includes(unlock)) return null;
  // El avatar es opcional: las versiones de la app sin avatares no lo mandan.
  const avatar = body.avatar ?? 'brote';
  if (typeof avatar !== 'string' || !Object.hasOwn(AVATAR_UNLOCKS, avatar)) return null;
  const avUnlock = AVATAR_UNLOCKS[avatar];
  if (avUnlock && !achievements.includes(avUnlock)) return null;
  return { banner, avatar, stats, achievements };
}

export function makeSocialRoutes({ ApiError, json, requireUser }) {
  async function findUser(env, raw) {
    const username = (typeof raw === 'string' ? raw : '').trim().toLowerCase();
    if (!USERNAME_RE.test(username)) throw new ApiError(400, 'Escribe el nombre de usuario exacto.');
    const user = await env.DB.prepare('SELECT id, username, created_at FROM users WHERE username = ?').bind(username).first();
    if (!user) throw new ApiError(404, 'No hay ninguna cuenta con ese nombre.');
    return user;
  }

  async function otherUser(env, me, raw) {
    const other = await findUser(env, raw);
    if (other.id === me.id) throw new ApiError(400, 'Ese nombre es el tuyo.');
    return other;
  }

  const friendship = (env, a, b) =>
    env.DB.prepare('SELECT * FROM friendships WHERE user_a = ? AND user_b = ?').bind(...pair(a, b)).first();

  /** 'me' si yo lo bloqueé, 'them' si me bloqueó, null si ninguno. */
  async function blockBetween(env, me, other) {
    const { results } = await env.DB.prepare(
      'SELECT blocker_id FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
    )
      .bind(me, other, other, me)
      .all();
    if (results.some((r) => r.blocker_id === me)) return 'me';
    return results.length ? 'them' : null;
  }

  const count = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).first()).n;

  const deleteInvitesBetween = (env, a, b) =>
    env.DB.prepare('DELETE FROM invites WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').bind(a, b, b, a);

  return {
    // --- Perfil ---

    /** El dispositivo publica su perfil (calculado de su historial). */
    'POST /api/profile': async ({ request, env, now, body }) => {
      const user = await requireUser(request, env, now);
      const p = cleanProfile(body);
      if (!p) throw new ApiError(400, 'Perfil no válido.');
      await env.DB.prepare(
        `INSERT INTO profiles (user_id, banner, avatar, stats, achievements, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET banner = excluded.banner, avatar = excluded.avatar, stats = excluded.stats,
           achievements = excluded.achievements, updated_at = excluded.updated_at`,
      )
        .bind(user.id, p.banner, p.avatar, JSON.stringify(p.stats), JSON.stringify(p.achievements), now)
        .run();
      return json({ ok: true });
    },

    /** Perfil público propio o de un amigo. A nadie más (mismo error si no existe). */
    'GET /api/profile': async ({ request, env, now, url }) => {
      const me = await requireUser(request, env, now);
      const hidden = new ApiError(404, 'No puedes ver ese perfil.');
      let other;
      try {
        other = await findUser(env, url.searchParams.get('u'));
      } catch {
        throw hidden;
      }
      if (other.id !== me.id) {
        const f = await friendship(env, me.id, other.id);
        if (f?.status !== 'accepted') throw hidden;
      }
      const p = await env.DB.prepare('SELECT banner, avatar, stats, achievements FROM profiles WHERE user_id = ?').bind(other.id).first();
      const seen = await env.DB.prepare('SELECT last_seen FROM presence WHERE user_id = ?').bind(other.id).first();
      return json({
        profile: {
          username: other.username,
          memberSince: other.created_at,
          banner: p?.banner ?? 'amanecer',
          avatar: p?.avatar ?? 'brote',
          stats: p ? JSON.parse(p.stats) : null,
          achievements: p ? JSON.parse(p.achievements) : [],
          online: !!seen && now - seen.last_seen < ONLINE_MS,
        },
      });
    },

    // --- Reto diario ---

    /**
     * Guarda tus resultados del reto y devuelve todos los tuyos (para la racha
     * en otro teléfono). Un día resuelto no se pisa con uno rendido.
     */
    'POST /api/daily': async ({ request, env, now, body }) => {
      const user = await requireUser(request, env, now);
      const results = cleanDaily(body, now);
      if (!results) throw new ApiError(400, 'Resultados no válidos.');
      if (results.length)
        await env.DB.batch(
          results.map((r) =>
            env.DB.prepare(
              `INSERT INTO daily (user_id, day, attempts, solved, updated_at) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT (user_id, day) DO UPDATE SET attempts = excluded.attempts, solved = excluded.solved,
                 updated_at = excluded.updated_at
               WHERE daily.solved = 0 AND excluded.solved = 1`,
            ).bind(user.id, r.day, r.attempts, r.solved ? 1 : 0, now),
          ),
        );
      const { results: rows } = await env.DB.prepare(
        'SELECT day, attempts, solved, streak FROM daily WHERE user_id = ? AND day >= ? ORDER BY day',
      )
        .bind(user.id, utcDay(now - DAILY_KEEP_DAYS * DAY_MS))
        .all();
      // Recalcula la racha guardada; solo se escriben las filas que cambian.
      const streaks = dailyStreaks(rows.map((r) => ({ day: r.day, solved: r.solved === 1 })));
      const changed = rows.flatMap((r, i) =>
        r.streak === streaks[i]
          ? []
          : [env.DB.prepare('UPDATE daily SET streak = ? WHERE user_id = ? AND day = ?').bind(streaks[i], user.id, r.day)],
      );
      if (changed.length) await env.DB.batch(changed);
      return json({ results: rows.map((r) => ({ day: r.day, attempts: r.attempts, solved: r.solved === 1 })) });
    },

    // --- Amigos ---

    /**
     * Latido + novedades: amigos (con quién está en línea), solicitudes,
     * bloqueados e invitaciones. La app lo llama mientras está a la vista.
     */
    'POST /api/friends/poll': async ({ request, env, now }) => {
      const me = await requireUser(request, env, now);
      await env.DB.prepare(
        `INSERT INTO presence (user_id, last_seen) VALUES (?, ?)
         ON CONFLICT (user_id) DO UPDATE SET last_seen = excluded.last_seen
         WHERE excluded.last_seen - presence.last_seen >= ${PRESENCE_WRITE_MS}`,
      )
        .bind(me.id, now)
        .run();
      const { results: rel } = await env.DB.prepare(
        `SELECT u.username, f.status, f.requested_by, p.last_seen, pr.banner, pr.avatar,
           d.day AS daily_day, d.attempts AS daily_attempts, d.solved AS daily_solved,
           d.streak AS daily_streak
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
         LEFT JOIN presence p ON p.user_id = u.id
         LEFT JOIN profiles pr ON pr.user_id = u.id
         LEFT JOIN daily d ON d.user_id = u.id AND f.status = 'accepted'
           AND d.day = (SELECT MAX(day) FROM daily WHERE user_id = u.id)
         WHERE f.user_a = ? OR f.user_b = ?
         ORDER BY u.username`,
      )
        .bind(me.id, me.id, me.id)
        .all();
      const { results: blocked } = await env.DB.prepare(
        'SELECT u.username FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY u.username',
      )
        .bind(me.id)
        .all();
      const { results: inv } = await env.DB.prepare(
        `SELECT i.id, i.from_id, i.room_code, i.status, i.created_at, uf.username AS from_name, ut.username AS to_name
         FROM invites i JOIN users uf ON uf.id = i.from_id JOIN users ut ON ut.id = i.to_id
         WHERE (i.to_id = ? OR i.from_id = ?) AND i.expires_at > ?
         ORDER BY i.created_at DESC`,
      )
        .bind(me.id, me.id, now)
        .all();
      // Una invitación rechazada se le cuenta una vez a quien la envió y se borra.
      const declined = inv.filter((i) => i.from_id === me.id && i.status === 'declined');
      if (declined.length)
        await env.DB.batch(declined.map((i) => env.DB.prepare('DELETE FROM invites WHERE id = ?').bind(i.id)));
      return json({
        friends: rel
          .filter((r) => r.status === 'accepted')
          .map((r) => ({
            username: r.username,
            banner: r.banner ?? 'amanecer',
            avatar: r.avatar ?? 'brote',
            online: r.last_seen != null && now - r.last_seen < ONLINE_MS,
            // Su último reto y su racha: la app los compara con su propia fecha.
            daily: r.daily_day
              ? { day: r.daily_day, attempts: r.daily_attempts, solved: r.daily_solved === 1, streak: r.daily_streak }
              : null,
          })),
        incoming: rel.filter((r) => r.status === 'pending' && r.requested_by !== me.id).map((r) => r.username),
        outgoing: rel.filter((r) => r.status === 'pending' && r.requested_by === me.id).map((r) => r.username),
        blocked: blocked.map((b) => b.username),
        invites: inv
          .filter((i) => i.from_id !== me.id && i.status === 'pending')
          .map((i) => ({ id: i.id, from: i.from_name, code: i.room_code, createdAt: i.created_at })),
        sent: inv.filter((i) => i.from_id === me.id && i.status !== 'cancelled').map((i) => ({ id: i.id, to: i.to_name, status: i.status })),
      });
    },

    /** Solicitud por nombre exacto. Si esa persona ya te la había enviado, quedáis como amigos. */
    'POST /api/friends/request': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const other = await otherUser(env, me, body.username);
      const block = await blockBetween(env, me.id, other.id);
      if (block === 'me') throw new ApiError(409, 'Tienes bloqueada a esa persona. Desbloquéala primero.');
      if (block) throw new ApiError(403, 'No puedes enviar una solicitud a esa persona.');
      const row = await friendship(env, me.id, other.id);
      if (row?.status === 'accepted') throw new ApiError(409, 'Ya sois amigos.');
      if (row && row.requested_by === me.id) throw new ApiError(409, 'Ya le enviaste una solicitud.');
      if (row) {
        await env.DB.prepare("UPDATE friendships SET status = 'accepted' WHERE user_a = ? AND user_b = ?")
          .bind(row.user_a, row.user_b)
          .run();
        return json({ status: 'accepted', username: other.username });
      }
      const mine = 'SELECT COUNT(*) AS n FROM friendships WHERE user_a = ? OR user_b = ?';
      if ((await count(env, mine, me.id, me.id)) >= MAX_FRIENDS) throw new ApiError(400, `Puedes tener como mucho ${MAX_FRIENDS} amigos y solicitudes.`);
      if ((await count(env, mine, other.id, other.id)) >= MAX_FRIENDS) throw new ApiError(400, 'Esa persona ya no puede añadir más amigos.');
      const pending = "SELECT COUNT(*) AS n FROM friendships WHERE status = 'pending' AND requested_by = ?";
      if ((await count(env, pending, me.id)) >= MAX_OUTGOING)
        throw new ApiError(400, 'Tienes demasiadas solicitudes sin responder. Espera a que contesten.');
      const incoming =
        "SELECT COUNT(*) AS n FROM friendships WHERE status = 'pending' AND requested_by != ? AND (user_a = ? OR user_b = ?)";
      if ((await count(env, incoming, other.id, other.id, other.id)) >= MAX_INCOMING) throw new ApiError(400, 'Esa persona tiene demasiadas solicitudes pendientes.');
      const [a, b] = pair(me.id, other.id);
      await env.DB.prepare("INSERT INTO friendships (user_a, user_b, status, requested_by, created_at) VALUES (?, ?, 'pending', ?, ?)")
        .bind(a, b, me.id, now)
        .run();
      return json({ status: 'pending', username: other.username });
    },

    'POST /api/friends/respond': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const other = await otherUser(env, me, body.username);
      const row = await friendship(env, me.id, other.id);
      if (!row || row.status !== 'pending' || row.requested_by === me.id)
        throw new ApiError(404, 'No hay ninguna solicitud de esa persona.');
      const [a, b] = pair(me.id, other.id);
      if (body.accept === true)
        await env.DB.prepare("UPDATE friendships SET status = 'accepted' WHERE user_a = ? AND user_b = ?").bind(a, b).run();
      else await env.DB.prepare('DELETE FROM friendships WHERE user_a = ? AND user_b = ?').bind(a, b).run();
      return json({ ok: true });
    },

    /** Deja de ser amigos, o retira una solicitud enviada. */
    'POST /api/friends/remove': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const other = await otherUser(env, me, body.username);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM friendships WHERE user_a = ? AND user_b = ?').bind(...pair(me.id, other.id)),
        deleteInvitesBetween(env, me.id, other.id),
      ]);
      return json({ ok: true });
    },

    'POST /api/friends/block': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const other = await otherUser(env, me, body.username);
      if ((await count(env, 'SELECT COUNT(*) AS n FROM blocks WHERE blocker_id = ?', me.id)) >= MAX_BLOCKS)
        throw new ApiError(400, 'Has bloqueado a demasiadas cuentas.');
      await env.DB.batch([
        env.DB.prepare('DELETE FROM friendships WHERE user_a = ? AND user_b = ?').bind(...pair(me.id, other.id)),
        deleteInvitesBetween(env, me.id, other.id),
        env.DB.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').bind(me.id, other.id, now),
      ]);
      return json({ ok: true });
    },

    'POST /api/friends/unblock': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const other = await otherUser(env, me, body.username);
      await env.DB.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').bind(me.id, other.id).run();
      return json({ ok: true });
    },

    // --- Invitaciones a una sala ---

    /** Quien invita ya creó la sala (WebSocket); aquí solo se avisa al amigo con el código. */
    'POST /api/invite': async ({ request, env, now, body, waitUntil }) => {
      const me = await requireUser(request, env, now);
      const other = await otherUser(env, me, body.username);
      const code = typeof body.code === 'string' ? body.code.toUpperCase() : '';
      if (!CODE_RE.test(code)) throw new ApiError(400, 'Código de sala no válido.');
      const row = await friendship(env, me.id, other.id);
      if (row?.status !== 'accepted' || (await blockBetween(env, me.id, other.id)))
        throw new ApiError(403, 'Solo puedes invitar a tus amigos.');
      const id = randomId();
      const recent = await env.DB.prepare('SELECT 1 AS n FROM invites WHERE from_id = ? AND to_id = ? AND created_at > ?')
        .bind(me.id, other.id, now - RING_AGAIN_MS)
        .first();
      await env.DB.batch([
        env.DB.prepare('DELETE FROM invites WHERE expires_at < ?').bind(now),
        env.DB.prepare('DELETE FROM invites WHERE from_id = ? AND to_id = ?').bind(me.id, other.id),
        env.DB.prepare(
          "INSERT INTO invites (id, from_id, to_id, room_code, status, created_at, expires_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)",
        ).bind(id, me.id, other.id, code, now, now + INVITE_MS),
      ]);
      // Aviso con la app cerrada, sin hacer esperar a quien invita.
      if (!recent) {
        const ringing = notifyUser(env, other.id, now, INVITE_MS / 1000);
        if (waitUntil) waitUntil(ringing);
        else await ringing;
      }
      return json({ id });
    },

    /** Aceptar devuelve el código de la sala; rechazar se le cuenta a quien invitó. */
    'POST /api/invite/answer': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      const id = typeof body.id === 'string' && /^[0-9a-f]{32}$/.test(body.id) ? body.id : null;
      const inv = id
        ? await env.DB.prepare("SELECT * FROM invites WHERE id = ? AND to_id = ? AND status = 'pending' AND expires_at > ?")
            .bind(id, me.id, now)
            .first()
        : null;
      if (!inv) throw new ApiError(404, 'La invitación ya no está disponible.');
      if (body.accept === true) {
        await env.DB.prepare('DELETE FROM invites WHERE id = ?').bind(id).run();
        return json({ code: inv.room_code });
      }
      await env.DB.prepare("UPDATE invites SET status = 'declined' WHERE id = ?").bind(id).run();
      return json({ ok: true });
    },

    'POST /api/invite/cancel': async ({ request, env, now, body }) => {
      const me = await requireUser(request, env, now);
      if (typeof body.id !== 'string' || body.id.length > 64) throw new ApiError(400, 'Petición no válida.');
      // No se borra hasta que caduque: así invitar y cancelar sin parar no hace
      // sonar el teléfono del otro cada vez (RING_AGAIN_MS).
      await env.DB.prepare("UPDATE invites SET status = 'cancelled' WHERE id = ? AND from_id = ? AND status = 'pending'").bind(body.id, me.id).run();
      return json({ ok: true });
    },
  };
}

/**
 * Rutas con límite de intentos por IP: todas las que buscan un nombre de
 * usuario (dicen si existe) y la de invitar.
 */
export const SOCIAL_LIMITED = new Set([
  'POST /api/friends/request',
  'POST /api/friends/respond',
  'POST /api/friends/remove',
  'POST /api/friends/block',
  'POST /api/friends/unblock',
  'POST /api/invite',
]);
