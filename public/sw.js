// Service worker: permite jugar contra la IA sin conexión.
// - Al instalarse guarda TODA la app (lista generada en cada compilación por
//   vite.config.ts), así funciona sin conexión desde la primera visita.
// - Navegación (index.html): primero la red, para recibir actualizaciones;
//   si no hay conexión o tarda más de 4 s, la copia guardada.
// - Resto (JS/CSS con hash, motor WASM, iconos): primero la caché.
// - /api/ (cuenta, amigos, copia de partidas): siempre la red, nunca la caché.
// - Cada compilación tiene su propia caché; al activarse borra las viejas.
const CACHE = 'ajedrez-/*BUILD*/dev';
const PRECACHE = /*PRECACHE*/['./'];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(navigate(req));
    return;
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

/** index.html: de la red si responde a tiempo; si no, la copia guardada. */
async function navigate(req) {
  const network = fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put('./', copy));
    }
    return res;
  });
  const cached = await caches.match('./');
  if (!cached) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NAV_TIMEOUT_MS));
  return Promise.race([network.catch(() => cached), timeout]);
}

// --- Avisos de invitación con la app cerrada -----------------------------------
//
// El aviso llega vacío (worker/push.js): aquí se pregunta quién invita. Siempre
// se enseña algo, porque los navegadores retiran el permiso a quien no lo hace;
// con la app a la vista va sin sonido y la propia app lo quita al enterarse.

const INVITE_TAG = 'invitacion';

self.addEventListener('push', (e) => e.waitUntil(ring()));

async function ring() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const visible = windows.filter((w) => w.visibilityState === 'visible');
  let invites = null;
  try {
    const res = await fetch('/api/push/pending', { credentials: 'same-origin', cache: 'no-store' });
    if (res.ok) invites = (await res.json()).invites;
  } catch {
    // Sin red justo ahora: aviso genérico, y la app lo cuenta al abrirse.
  }
  const text = !invites
    ? 'Un amigo te invita a jugar.'
    : invites.length > 1
      ? `${invites[0]} y ${invites.length - 1} más te invitan a jugar.`
      : invites.length
        ? `${invites[0]} te invita a jugar.`
        : 'Te invitaron a jugar, pero la invitación ya no está disponible.';
  await self.registration.showNotification('Ajedrez Adaptativo', {
    body: text,
    tag: INVITE_TAG,
    renotify: !visible.length,
    silent: visible.length > 0,
    icon: './icons/icon-192.png',
    badge: './icons/badge-96.png',
    lang: 'es',
  });
  for (const w of visible) w.postMessage({ t: 'aviso' });
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(openApp());
});

/** Trae la app abierta al frente, o la abre; ella enseña la invitación. */
async function openApp() {
  const [win] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (!win) return self.clients.openWindow('./?abrir=invitacion');
  win.postMessage({ t: 'abrir' });
  return win.focus();
}
