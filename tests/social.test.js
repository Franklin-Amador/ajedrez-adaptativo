// Perfil público y amigos, de punta a punta con la misma base y el mismo
// autenticador simulado que las cuentas.

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENT_IDS, AVATAR_UNLOCKS, BANNER_UNLOCKS, ONLINE_MS, cleanProfile, dailyStreaks } from '../worker/social.js';
import { FakeAuthenticator, client, fakeD1, register } from './api-helpers.js';

let env;
let t;
beforeEach(() => {
  env = { DB: fakeD1() };
  t = Date.UTC(2026, 11, 13, 12);
});

/** Cuenta nueva con su propia cookie; todas comparten el reloj `t`. */
async function user(name) {
  const c = client(env, () => t);
  expect((await register(c, new FakeAuthenticator(), name)).status).toBe(200);
  return c;
}

const poll = async (c) => (await c.call('POST', '/api/friends/poll', {})).data;

async function friends(a, b, bName, aName) {
  expect((await a.call('POST', '/api/friends/request', { username: bName })).data.status).toBe('pending');
  expect((await b.call('POST', '/api/friends/respond', { username: aName, accept: true })).status).toBe(200);
}

const PROFILE = {
  banner: 'aurora',
  stats: { games: 12, wins: 7, draws: 1, losses: 3, accuracy: 71 },
  achievements: ['primera', 'constancia'],
};

describe('perfil público', () => {
  it('valida banner, estadísticas y logros', () => {
    expect(cleanProfile(PROFILE)).toEqual({ ...PROFILE, avatar: 'brote' });
    // Banner bloqueado sin su logro, banner inventado, números raros.
    expect(cleanProfile({ ...PROFILE, achievements: ['primera'] })).toBeNull();
    expect(cleanProfile({ ...PROFILE, banner: 'hack' })).toBeNull();
    expect(cleanProfile({ ...PROFILE, banner: 'toString' })).toBeNull();
    // Avatar: opcional (versiones viejas), inventado no, bloqueado sin su logro no.
    expect(cleanProfile(PROFILE).avatar).toBe('brote');
    expect(cleanProfile({ ...PROFILE, avatar: 'faro' }).avatar).toBe('faro');
    expect(cleanProfile({ ...PROFILE, avatar: 'hack' })).toBeNull();
    expect(cleanProfile({ ...PROFILE, avatar: 'constructor' })).toBeNull();
    expect(cleanProfile({ ...PROFILE, avatar: 'escudo' })).toBeNull();
    expect(cleanProfile({ ...PROFILE, avatar: 'escudo', achievements: [...PROFILE.achievements, 'maestro'] }).avatar).toBe('escudo');
    expect(cleanProfile({ ...PROFILE, stats: { ...PROFILE.stats, wins: 20 } })).toBeNull();
    expect(cleanProfile({ ...PROFILE, stats: { ...PROFILE.stats, accuracy: 101 } })).toBeNull();
    expect(cleanProfile({ ...PROFILE, stats: { ...PROFILE.stats, games: 1.5 } })).toBeNull();
    // Logros desconocidos o repetidos se descartan.
    expect(cleanProfile({ ...PROFILE, achievements: ['constancia', 'constancia', '<b>'] }).achievements).toEqual(['constancia']);
  });

  it('coincide con los avatares de la app', () => {
    const avatars = readFileSync(new URL('../src/avatars.ts', import.meta.url), 'utf8');
    const ids = [...avatars.matchAll(/\{ id: '(\w+)', name: '[^']+', unlock: (null|'\w+')/g)].map((m) => [m[1], m[2] === 'null' ? null : m[2].slice(1, -1)]);
    expect(Object.fromEntries(ids)).toEqual(AVATAR_UNLOCKS);
    for (const unlock of Object.values(AVATAR_UNLOCKS)) if (unlock) expect(ACHIEVEMENT_IDS.has(unlock)).toBe(true);
  });

  it('coincide con los banners y logros de la app', () => {
    const banners = readFileSync(new URL('../src/banners.ts', import.meta.url), 'utf8');
    for (const [id, unlock] of Object.entries(BANNER_UNLOCKS)) {
      expect(banners).toMatch(new RegExp(`id: '${id}',[^\\n]*unlock: ${unlock ? `'${unlock}'` : 'null'}`));
    }
    const inApp = [...banners.matchAll(/\{ id: '(\w+)', name: '[^']+', unlock:/g)].map((m) => m[1]);
    expect(inApp.sort()).toEqual(Object.keys(BANNER_UNLOCKS).sort());
    const ach = readFileSync(new URL('../src/achievements.ts', import.meta.url), 'utf8');
    const ids = [...ach.matchAll(/\{ id: '([a-z0-9]+)', title/g)].map((m) => m[1]);
    expect(new Set(ids)).toEqual(ACHIEVEMENT_IDS);
    for (const unlock of Object.values(BANNER_UNLOCKS)) if (unlock) expect(ACHIEVEMENT_IDS.has(unlock)).toBe(true);
  });

  it('se ve el propio y el de un amigo, nunca el de otra persona', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    const caro = await user('caro');
    expect((await ana.call('POST', '/api/profile', PROFILE)).status).toBe(200);
    expect((await ana.call('POST', '/api/profile', { ...PROFILE, banner: 'corona' })).status).toBe(400);
    const mine = (await ana.call('GET', '/api/profile?u=ana')).data.profile;
    expect(mine).toMatchObject({ username: 'ana', banner: 'aurora', stats: PROFILE.stats, achievements: PROFILE.achievements });
    // El avatar se guarda y lo ve quien puede ver el perfil.
    expect((await ana.call('POST', '/api/profile', { ...PROFILE, avatar: 'cumbre' })).status).toBe(400); // sin el logro
    expect((await ana.call('POST', '/api/profile', { ...PROFILE, avatar: 'luna' })).status).toBe(200);
    expect((await ana.call('GET', '/api/profile?u=ana')).data.profile.avatar).toBe('luna');
    // Sin amistad: el mismo error exista o no la cuenta.
    const hidden = await caro.call('GET', '/api/profile?u=ana');
    expect(hidden.status).toBe(404);
    expect((await caro.call('GET', '/api/profile?u=nadie')).data.error).toBe(hidden.data.error);
    // Una solicitud pendiente tampoco basta.
    await ana.call('POST', '/api/friends/request', { username: 'bea' });
    expect((await bea.call('GET', '/api/profile?u=ana')).status).toBe(404);
    await bea.call('POST', '/api/friends/respond', { username: 'ana', accept: true });
    const seen = (await bea.call('GET', '/api/profile?u=ana')).data.profile;
    expect(seen.stats).toEqual(PROFILE.stats);
    // Nada de partidas, llaves ni ids internos.
    expect(Object.keys(seen).sort()).toEqual(['achievements', 'avatar', 'banner', 'memberSince', 'online', 'stats', 'username']);
    // Sin perfil publicado: banner de serie y sin estadísticas.
    expect((await ana.call('GET', '/api/profile?u=bea')).data.profile).toMatchObject({ banner: 'amanecer', avatar: 'brote', stats: null });
  });

  it('exige sesión', async () => {
    const anon = client(env, () => t);
    expect((await anon.call('POST', '/api/profile', PROFILE)).status).toBe(401);
    expect((await anon.call('GET', '/api/profile?u=ana')).status).toBe(401);
    expect((await anon.call('POST', '/api/friends/poll', {})).status).toBe(401);
  });
});

describe('amigos', () => {
  it('solicitud, aceptación y lista con quién está en línea', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    const r = await ana.call('POST', '/api/friends/request', { username: ' BEA ' });
    expect(r.data).toEqual({ status: 'pending', username: 'bea' });
    expect((await ana.call('POST', '/api/friends/request', { username: 'bea' })).status).toBe(409);
    expect(await poll(ana)).toMatchObject({ friends: [], outgoing: ['bea'], incoming: [] });
    expect(await poll(bea)).toMatchObject({ friends: [], incoming: ['ana'], outgoing: [] });
    await bea.call('POST', '/api/friends/respond', { username: 'ana', accept: true });
    // Los dos acaban de consultar: en línea.
    expect((await poll(ana)).friends).toEqual([{ username: 'bea', banner: 'amanecer', avatar: 'brote', online: true, daily: null }]);
    // Bea cierra la app: al rato aparece desconectada.
    t += ONLINE_MS + 1000;
    expect((await poll(ana)).friends[0].online).toBe(false);
    expect((await poll(bea)).friends[0].online).toBe(true);
  });

  it('si los dos se envían solicitud, quedan como amigos', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await ana.call('POST', '/api/friends/request', { username: 'bea' });
    expect((await bea.call('POST', '/api/friends/request', { username: 'ana' })).data.status).toBe('accepted');
    expect((await poll(ana)).friends.map((f) => f.username)).toEqual(['bea']);
  });

  it('rechazar y eliminar', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await ana.call('POST', '/api/friends/request', { username: 'bea' });
    // Solo quien la recibe puede responderla.
    expect((await ana.call('POST', '/api/friends/respond', { username: 'bea', accept: true })).status).toBe(404);
    await bea.call('POST', '/api/friends/respond', { username: 'ana', accept: false });
    expect(await poll(ana)).toMatchObject({ friends: [], outgoing: [] });
    await friends(ana, bea, 'bea', 'ana');
    await bea.call('POST', '/api/friends/remove', { username: 'ana' });
    expect((await poll(ana)).friends).toEqual([]);
  });

  it('nombres inexistentes, propios o mal escritos', async () => {
    const ana = await user('ana');
    expect((await ana.call('POST', '/api/friends/request', { username: 'nadie' })).status).toBe(404);
    expect((await ana.call('POST', '/api/friends/request', { username: 'ana' })).status).toBe(400);
    expect((await ana.call('POST', '/api/friends/request', { username: "a' OR 1=1 --" })).status).toBe(400);
    expect((await ana.call('POST', '/api/friends/request', { username: { $ne: 1 } })).status).toBe(400);
  });

  it('un bloqueado no puede enviar solicitudes ni invitar', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await friends(ana, bea, 'bea', 'ana');
    await bea.call('POST', '/api/invite', { username: 'ana', code: 'ABC234' });
    await ana.call('POST', '/api/friends/block', { username: 'bea' });
    // Bloquear corta la amistad y borra las invitaciones.
    expect(await poll(ana)).toMatchObject({ friends: [], blocked: ['bea'], invites: [] });
    expect((await poll(bea)).friends).toEqual([]);
    const again = await bea.call('POST', '/api/friends/request', { username: 'ana' });
    expect(again.status).toBe(403);
    expect(again.data.error).not.toMatch(/bloque/i); // no se le dice que está bloqueada
    expect((await bea.call('POST', '/api/invite', { username: 'ana', code: 'ABC234' })).status).toBe(403);
    expect((await bea.call('GET', '/api/profile?u=ana')).status).toBe(404);
    // Quien bloqueó tampoco puede enviar sin desbloquear antes.
    expect((await ana.call('POST', '/api/friends/request', { username: 'bea' })).status).toBe(409);
    await ana.call('POST', '/api/friends/unblock', { username: 'bea' });
    expect((await bea.call('POST', '/api/friends/request', { username: 'ana' })).status).toBe(200);
  });

  it('frena a quien busca nombres o invita demasiado', async () => {
    let calls = 0;
    const keys = [];
    const ana = await user('ana');
    env.AUTH_LIMIT = { limit: async ({ key }) => (keys.push(key), { success: ++calls <= 2 }) };
    expect((await ana.call('POST', '/api/friends/request', { username: 'nadie' })).status).toBe(404);
    expect((await ana.call('POST', '/api/friends/request', { username: 'nadie' })).status).toBe(404);
    expect((await ana.call('POST', '/api/friends/request', { username: 'nadie' })).status).toBe(429);
    // Contador propio, separado del de inicio de sesión.
    expect(keys[0]).toMatch(/^social:/);
    // Las demás rutas que buscan un nombre tampoco sirven para probar nombres sin freno.
    for (const path of ['/api/friends/respond', '/api/friends/remove', '/api/friends/block', '/api/friends/unblock'])
      expect((await ana.call('POST', path, { username: 'nadie' })).status).toBe(429);
    // El latido no cuenta.
    expect((await ana.call('POST', '/api/friends/poll', {})).status).toBe(200);
  });

  it('borrar la cuenta borra amistades, bloqueos, perfil e invitaciones', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    const caro = await user('caro');
    await friends(ana, bea, 'bea', 'ana');
    await ana.call('POST', '/api/friends/block', { username: 'caro' });
    await caro.call('POST', '/api/friends/block', { username: 'ana' });
    await ana.call('POST', '/api/profile', PROFILE);
    await ana.call('POST', '/api/invite', { username: 'bea', code: 'ABC234' });
    await ana.call('POST', '/api/daily', { results: [{ day: '2026-12-13', attempts: 1, solved: true }] });
    expect((await ana.call('POST', '/api/account/delete', { username: 'ana' })).status).toBe(200);
    for (const tb of ['profiles', 'friendships', 'invites', 'daily']) expect(env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${tb}`).get().n).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM blocks').get().n).toBe(0);
    expect((await poll(bea)).friends).toEqual([]);
  });
});

describe('reto diario', () => {
  const daily = async (c, results) => c.call('POST', '/api/daily', { results });

  it('guarda tus resultados y te devuelve todos (racha en otro teléfono)', async () => {
    const ana = await user('ana');
    let r = await daily(ana, [
      { day: '2026-12-12', attempts: 2, solved: true },
      { day: '2026-12-13', attempts: 4, solved: false },
    ]);
    expect(r.status).toBe(200);
    expect(r.data.results).toEqual([
      { day: '2026-12-12', attempts: 2, solved: true },
      { day: '2026-12-13', attempts: 4, solved: false },
    ]);
    // Un día rendido se arregla si se resolvió en otro teléfono; uno resuelto no se pisa.
    r = await daily(ana, [
      { day: '2026-12-13', attempts: 1, solved: true },
      { day: '2026-12-12', attempts: 9, solved: false },
    ]);
    expect(r.data.results).toEqual([
      { day: '2026-12-12', attempts: 2, solved: true },
      { day: '2026-12-13', attempts: 1, solved: true },
    ]);
    // Con la lista vacía solo lee.
    expect((await daily(ana, [])).data.results).toHaveLength(2);
  });

  it('rechaza datos raros e ignora fechas imposibles', async () => {
    const ana = await user('ana');
    for (const bad of [
      [{ day: '13/12/2026', attempts: 1, solved: true }],
      [{ day: '2026-12-13', attempts: 0, solved: true }],
      [{ day: '2026-12-13', attempts: 1.5, solved: true }],
      [{ day: '2026-12-13', attempts: 1, solved: 'sí' }],
      Array.from({ length: 61 }, () => ({ day: '2026-12-13', attempts: 1, solved: true })),
    ])
      expect((await daily(ana, bad)).status).toBe(400);
    expect((await ana.call('POST', '/api/daily', {})).status).toBe(400);
    // Mañana en otro huso sí; pasado mañana o hace dos años, no.
    const r = await daily(ana, [
      { day: '2026-12-14', attempts: 1, solved: true },
      { day: '2026-12-15', attempts: 1, solved: true },
      { day: '2024-12-01', attempts: 1, solved: true },
    ]);
    expect(r.data.results.map((x) => x.day)).toEqual(['2026-12-14']);
    expect((await client(env, () => t).call('POST', '/api/daily', { results: [] })).status).toBe(401);
  });

  it('calcula la racha de cada día', () => {
    const r = (day, solved) => ({ day, solved });
    expect(
      dailyStreaks([
        r('2026-11-29', true),
        r('2026-11-30', true),
        r('2026-12-01', true), // cambio de mes
        r('2026-12-02', false), // rendido: sigue contando la de ayer
        r('2026-12-03', true),
        r('2026-12-05', true), // un día sin hacer corta
        r('2026-12-06', true),
      ]),
    ).toEqual([1, 2, 3, 3, 1, 1, 2]);
    expect(dailyStreaks([])).toEqual([]);
  });

  it('tus amigos ven tu racha, y se recalcula al arreglar un día', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await friends(ana, bea, 'bea', 'ana');
    await daily(ana, [
      { day: '2026-12-11', attempts: 1, solved: true },
      { day: '2026-12-12', attempts: 2, solved: false },
      { day: '2026-12-13', attempts: 1, solved: true },
    ]);
    expect((await poll(bea)).friends[0].daily.streak).toBe(1);
    // El 12 se resolvió en otro teléfono: la racha del 13 pasa a 3.
    await daily(ana, [{ day: '2026-12-12', attempts: 4, solved: true }]);
    expect((await poll(bea)).friends[0].daily.streak).toBe(3);
  });

  it('tus amigos ven tu último reto; nadie más', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    const caro = await user('caro');
    await friends(ana, bea, 'bea', 'ana');
    expect((await poll(bea)).friends[0].daily).toBeNull();
    await daily(ana, [
      { day: '2026-12-12', attempts: 1, solved: true },
      { day: '2026-12-13', attempts: 3, solved: true },
    ]);
    expect((await poll(bea)).friends[0].daily).toEqual({ day: '2026-12-13', attempts: 3, solved: true, streak: 2 });
    // Una solicitud pendiente no enseña nada.
    await caro.call('POST', '/api/friends/request', { username: 'ana' });
    expect((await poll(caro)).friends).toEqual([]);
  });
});

describe('invitaciones a una partida', () => {
  it('el amigo recibe el código, lo acepta y la invitación desaparece', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await friends(ana, bea, 'bea', 'ana');
    const { data } = await ana.call('POST', '/api/invite', { username: 'bea', code: 'abc234' });
    const got = (await poll(bea)).invites;
    expect(got).toEqual([{ id: data.id, from: 'ana', code: 'ABC234', createdAt: t }]);
    expect((await poll(ana)).sent).toEqual([{ id: data.id, to: 'bea', status: 'pending' }]);
    // Ana no puede aceptar su propia invitación.
    expect((await ana.call('POST', '/api/invite/answer', { id: data.id, accept: true })).status).toBe(404);
    expect((await bea.call('POST', '/api/invite/answer', { id: data.id, accept: true })).data).toEqual({ code: 'ABC234' });
    expect((await poll(bea)).invites).toEqual([]);
    expect((await bea.call('POST', '/api/invite/answer', { id: data.id, accept: true })).status).toBe(404);
  });

  it('rechazar avisa una vez a quien invitó; caducan a los 10 minutos', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await friends(ana, bea, 'bea', 'ana');
    const first = (await ana.call('POST', '/api/invite', { username: 'bea', code: 'ABC234' })).data.id;
    await bea.call('POST', '/api/invite/answer', { id: first, accept: false });
    expect((await poll(ana)).sent).toEqual([{ id: first, to: 'bea', status: 'declined' }]);
    expect((await poll(ana)).sent).toEqual([]);
    // Una invitación nueva reemplaza a la anterior a la misma persona.
    await ana.call('POST', '/api/invite', { username: 'bea', code: 'ABC234' });
    const id = (await ana.call('POST', '/api/invite', { username: 'bea', code: 'XYZ789' })).data.id;
    expect((await poll(bea)).invites.map((i) => i.code)).toEqual(['XYZ789']);
    t += 10 * 60 * 1000 + 1;
    expect((await poll(bea)).invites).toEqual([]);
    expect((await bea.call('POST', '/api/invite/answer', { id, accept: true })).status).toBe(404);
  });

  it('solo a amigos y con un código de sala válido', async () => {
    const ana = await user('ana');
    await user('bea');
    expect((await ana.call('POST', '/api/invite', { username: 'bea', code: 'ABC234' })).status).toBe(403);
    const caro = await user('caro');
    await friends(ana, caro, 'caro', 'ana');
    for (const code of ['ABC23', 'ABC2340', 'ABC23O', '../../x']) {
      expect((await ana.call('POST', '/api/invite', { username: 'caro', code })).status).toBe(400);
    }
  });

  it('quien invita puede retirarla', async () => {
    const ana = await user('ana');
    const bea = await user('bea');
    await friends(ana, bea, 'bea', 'ana');
    const id = (await ana.call('POST', '/api/invite', { username: 'bea', code: 'ABC234' })).data.id;
    await bea.call('POST', '/api/invite/cancel', { id }); // no es suya: no hace nada
    expect((await poll(bea)).invites).toHaveLength(1);
    await ana.call('POST', '/api/invite/cancel', { id });
    expect((await poll(bea)).invites).toEqual([]);
    expect((await poll(ana)).sent).toEqual([]);
    expect((await bea.call('POST', '/api/invite/answer', { id, accept: true })).status).toBe(404);
  });

  it('bloquea peticiones desde otra web', async () => {
    const ana = await user('ana');
    const r = await ana.call('POST', '/api/friends/request', { username: 'bea' }, { Origin: 'https://otra.test' });
    expect(r.status).toBe(403);
  });
});
