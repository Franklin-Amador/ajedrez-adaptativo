// Avisos de invitación con la app cerrada (Web Push), en este navegador.
//
// Se activan a mano desde Amigos, nunca al abrir la app. Aquí solo se guarda
// quién los activó: si entra otra cuenta en el mismo navegador, no los hereda.
// El envío está en worker/push.js y lo que se enseña, en public/sw.js.

import { AccountError, api, cachedUser } from './account';

const PUSH_KEY = 'ajedrez.push';

/** null: este navegador (o el servidor) no los tiene y no se ofrecen. */
export type PushStatus = 'on' | 'off' | 'denied' | null;

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let serverKey: string | null = null;

async function getKey(): Promise<string | null> {
  serverKey ??= (await api<{ key: string | null }>('GET', '/api/push/key')).key;
  return serverKey;
}

const keyText = (buf: ArrayBuffer | null | undefined) =>
  buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';

/** Apunta este navegador (o lo vuelve a apuntar si cambió la sesión o la llave). */
async function subscribe(reg: ServiceWorkerRegistration, key: string) {
  let sub = await reg.pushManager.getSubscription();
  if (sub && keyText(sub.options.applicationServerKey) !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('POST', '/api/push/subscribe', { endpoint: sub.endpoint });
}

/**
 * Estado de los avisos aquí. Si esta cuenta los tenía activados, se asegura de
 * que el servidor lo sepa (sesión nueva, suscripción renovada...).
 */
export async function checkPush(): Promise<PushStatus> {
  const user = cachedUser();
  if (!user || !supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg?.pushManager) return null;
  const mine = localStorage.getItem(PUSH_KEY) === user;
  try {
    const key = await getKey();
    if (!key) return null;
    if (Notification.permission === 'denied') return 'denied';
    if (!mine || Notification.permission !== 'granted') {
      // La activó otra cuenta en este navegador: no se hereda.
      if (!mine) await (await reg.pushManager.getSubscription())?.unsubscribe();
      return 'off';
    }
    await subscribe(reg, key);
    return 'on';
  } catch {
    return mine && Notification.permission === 'granted' ? 'on' : null; // sin conexión: ya se probará
  }
}

/** Pide el permiso (debe llamarse desde un toque del usuario) y los activa. */
export async function enablePush(): Promise<PushStatus> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const user = cachedUser();
  const reg = await navigator.serviceWorker.getRegistration();
  const key = await getKey();
  if (!user || !reg || !key) throw new AccountError('Los avisos no están disponibles ahora.');
  try {
    await subscribe(reg, key);
  } catch (e) {
    if (e instanceof AccountError) throw e;
    throw new AccountError('Este navegador no pudo activar los avisos.');
  }
  localStorage.setItem(PUSH_KEY, user);
  return 'on';
}

/** Los quita de este navegador. Antes de cerrar sesión, o a mano. */
export async function disablePush(): Promise<void> {
  localStorage.removeItem(PUSH_KEY);
  if (!supported()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
  if (!sub) return;
  await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
  // Aunque el servidor no se entere, la dirección deja de valer.
  await sub.unsubscribe().catch(() => undefined);
}

/** Quita del teléfono el aviso de una invitación que la app ya enseña. */
export async function clearNotifications(): Promise<void> {
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  for (const n of (await reg?.getNotifications({ tag: 'invitacion' })) ?? []) n.close();
}

/** Mensajes del service worker: llegó un aviso, o se tocó. */
export function onPushMessage(fn: (opened: boolean) => void) {
  if (!supported()) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.t === 'aviso' || e.data?.t === 'abrir') fn(e.data.t === 'abrir');
  });
}
