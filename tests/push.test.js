// Avisos de invitación con la app cerrada (worker/push.js), de punta a punta
// con un servicio de avisos falso que comprueba la firma como uno de verdad.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicKey, validEndpoint } from '../worker/push.js';
import { FakeAuthenticator, client, fakeD1, login, register } from './api-helpers.js';

const VAPID_KEY = execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/vapid.mjs', import.meta.url))], { encoding: 'utf8' });
const FCM = 'https://fcm.googleapis.com/fcm/send/';

let env;
let t;
let rings;
let status;
beforeEach(() => {
  env = { DB: fakeD1(), VAPID_KEY };
  t = 1_800_000_000_000;
  rings = [];
  status = 201;
  vi.stubGlobal('fetch', async (url, init) => {
    rings.push({ url, init });
    return new Response(null, { status });
  });
});
afterEach(() => vi.unstubAllGlobals());

async function user(name) {
  const c = client(env, () => t);
  const auth = new FakeAuthenticator();
  expect((await register(c, auth, name)).status).toBe(200);
  return Object.assign(c, { auth });
}

/** ana y bea, amigas; bea con avisos en un navegador. */
async function friends() {
  const ana = await user('ana');
  const bea = await user('bea');
  await ana.call('POST', '/api/friends/request', { username: 'bea' });
  await bea.call('POST', '/api/friends/respond', { username: 'ana', accept: true });
  expect((await bea.call('POST', '/api/push/subscribe', { endpoint: `${FCM}bea` })).status).toBe(200);
  return { ana, bea };
}
const invite = (c, code = 'ABC234') => c.call('POST', '/api/invite', { username: 'bea', code });
const subs = () => env.DB.raw.prepare('SELECT endpoint FROM push_subs ORDER BY endpoint').all().map((r) => r.endpoint);

describe('avisos con la app cerrada', () => {
  it('invitar toca el timbre: vacío, firmado y solo a quien se invita', async () => {
    const { ana } = await friends();
    await ana.call('POST', '/api/push/subscribe', { endpoint: `${FCM}ana` });
    expect((await invite(ana)).status).toBe(200);
    expect(rings.map((r) => r.url)).toEqual([`${FCM}bea`]);
    const { init } = rings[0];
    expect(init.body).toBeUndefined();
    expect(init.redirect).toBe('manual');
    expect(init.headers).toMatchObject({ TTL: '600', Urgency: 'high' });
    // El servicio de avisos comprueba el JWT con la llave pública (RFC 8292).
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(init.headers.Authorization);
    expect(k).toBe(publicKey(env));
    const [h, p, s] = jwt.split('.');
    const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(s, 'base64url'), Buffer.from(`${h}.${p}`));
    expect(ok).toBe(true);
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.sub).toMatch(/^https:/);
    expect(claims.exp * 1000 - t).toBeGreaterThan(0);
    expect(claims.exp * 1000 - t).toBeLessThanOrEqual(24 * 3600 * 1000);
  });

  it('el service worker pregunta quién invita, sin ponerte en línea', async () => {
    const { ana, bea } = await friends();
    await invite(ana);
    expect((await bea.call('GET', '/api/push/pending')).data).toEqual({ invites: ['ana'] });
    expect((await ana.call('GET', '/api/profile?u=bea')).data.profile.online).toBe(false);
    t += 11 * 60_000;
    expect((await bea.call('GET', '/api/push/pending')).data).toEqual({ invites: [] });
    expect((await client(env, () => t).call('GET', '/api/push/pending')).status).toBe(401);
  });

  it('insistir enseguida no vuelve a sonar; más tarde sí', async () => {
    const { ana } = await friends();
    await invite(ana);
    t += 30_000;
    await invite(ana, 'XYZ234');
    expect(rings).toHaveLength(1);
    t += 61_000;
    await invite(ana);
    expect(rings).toHaveLength(2);
  });

  it('una invitación no permitida no suena', async () => {
    const { ana } = await friends();
    await user('caro').then((c) => invite(c));
    await ana.call('POST', '/api/friends/remove', { username: 'bea' });
    expect((await invite(ana)).status).toBe(403);
    expect(rings).toHaveLength(0);
  });

  it('cerrar sesión, caducar, desactivar o borrar la cuenta dejan de avisar', async () => {
    const { ana, bea } = await friends();
    await bea.call('POST', '/api/logout');
    expect(subs()).toEqual([]);
    await login(bea, bea.auth);
    await bea.call('POST', '/api/push/subscribe', { endpoint: `${FCM}bea` });
    await ana.call('POST', '/api/push/unsubscribe', { endpoint: `${FCM}bea` }); // no es suya
    expect(subs()).toEqual([`${FCM}bea`]);
    await bea.call('POST', '/api/push/unsubscribe', { endpoint: `${FCM}bea` });
    expect(subs()).toEqual([]);
    await bea.call('POST', '/api/push/subscribe', { endpoint: `${FCM}bea` });
    env.DB.raw.prepare('UPDATE sessions SET expires_at = ? WHERE user_id = (SELECT id FROM users WHERE username = ?)').run(t - 1, 'bea');
    await invite(ana);
    expect(rings).toHaveLength(0);
    await login(bea, bea.auth);
    await bea.call('POST', '/api/push/subscribe', { endpoint: `${FCM}bea` });
    expect((await bea.call('POST', '/api/account/delete', { username: 'bea' })).status).toBe(200);
    expect(subs()).toEqual([]);
  });

  it('borra las direcciones que ya no valen; un fallo pasajero no', async () => {
    const { ana } = await friends();
    status = 500;
    expect((await invite(ana)).status).toBe(200);
    expect(subs()).toHaveLength(1);
    status = 410;
    t += 61_000;
    await invite(ana);
    expect(subs()).toEqual([]);
  });

  it('si el servicio de avisos no responde, la invitación sale igual', async () => {
    const { ana, bea } = await friends();
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('red')));
    expect((await invite(ana)).status).toBe(200);
    expect((await bea.call('POST', '/api/friends/poll')).data.invites).toHaveLength(1);
  });

  it('el mismo navegador pasa a la cuenta que lo activa; máximo 10 por cuenta', async () => {
    const { ana, bea } = await friends();
    await ana.call('POST', '/api/push/subscribe', { endpoint: `${FCM}bea` });
    await invite(ana);
    expect(rings).toHaveLength(0);
    for (let i = 0; i < 12; i++) {
      t += 1000;
      await bea.call('POST', '/api/push/subscribe', { endpoint: `${FCM}n${String(i).padStart(2, '0')}` });
    }
    const mine = subs().filter((e) => e.includes('/n'));
    expect(mine).toHaveLength(10);
    expect(mine[0]).toBe(`${FCM}n02`);
  });

  it('solo direcciones de servicios de avisos conocidos', async () => {
    expect(validEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(validEndpoint('https://web.push.apple.com/x')).toBe(true);
    expect(validEndpoint('https://db5p.notify.windows.com/w/?token=x')).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x',
      'https://fcm.googleapis.com.malo.test/x', 'https://malopush.apple.com/x', 'https://127.0.0.1/x', 'nada', null, 7,
    ])
      expect(validEndpoint(bad), String(bad)).toBe(false);
    const { bea } = await friends();
    expect((await bea.call('POST', '/api/push/subscribe', { endpoint: 'https://malo.test/x' })).status).toBe(400);
  });

  it('sin el secreto no se ofrecen y todo lo demás funciona', async () => {
    const { ana } = await friends();
    delete env.VAPID_KEY;
    expect((await ana.call('GET', '/api/push/key')).data).toEqual({ key: null });
    expect((await ana.call('POST', '/api/push/subscribe', { endpoint: `${FCM}ana` })).status).toBe(503);
    expect((await invite(ana)).status).toBe(200);
    expect(rings).toHaveLength(0);
  });
});
