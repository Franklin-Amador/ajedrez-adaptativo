// Service worker: permite jugar contra la IA sin conexión.
// - Al instalarse guarda TODA la app (lista generada en cada compilación por
//   vite.config.ts), así funciona sin conexión desde la primera visita.
// - Navegación (index.html): primero la red, para recibir actualizaciones;
//   si no hay conexión o tarda más de 4 s, la copia guardada.
// - Resto (JS/CSS con hash, motor WASM, iconos): primero la caché.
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
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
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
