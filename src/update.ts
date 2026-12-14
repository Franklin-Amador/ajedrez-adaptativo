// Actualizaciones de la app instalada.
//
// Cada compilación trae un sw.js distinto. El navegador lo descarga al abrir
// la app, pero una app que vuelve de segundo plano no recarga y no lo pide:
// aquí se pide también al volver a primer plano y cada hora. El sw.js nuevo
// se activa solo (skipWaiting + clients.claim) y toma el control de la página
// abierta: ese cambio de control es la señal de que hay una versión nueva.

/** Como mucho una comprobación cada media hora al volver a la app. */
const CHECK_EVERY_MS = 30 * 60 * 1000;

/** Registra el service worker y avisa cuando una versión nueva toma el control. */
export function watchUpdates(onReady: () => void): void {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // La primera vez que se instala también "toma el control": eso no es una
  // versión nueva, solo lo es cuando ya había una controlando.
  let controlled = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (controlled) onReady();
    controlled = true;
  });
  window.addEventListener('load', async () => {
    let reg: ServiceWorkerRegistration;
    try {
      reg = await sw.register('./sw.js');
    } catch {
      return; // sin service worker la app funciona igual, solo sin conexión no
    }
    let last = Date.now();
    const check = (force = false) => {
      if (!force && Date.now() - last < CHECK_EVERY_MS) return;
      last = Date.now();
      reg.update().catch(() => undefined); // sin conexión: ya se probará
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    setInterval(() => check(true), 2 * CHECK_EVERY_MS);
  });
}
