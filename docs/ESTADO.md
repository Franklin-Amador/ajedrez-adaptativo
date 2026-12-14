# Estado del proyecto y cómo seguir

Última actualización: 2026-12-14 (reloj, revancha, límite de salas, IA que te conoce y avatares). Punto de partida para la próxima sesión de
trabajo.

## Dónde está

- **En línea:** https://ajedrez-adaptativo.joelamador55.workers.dev
  (Cloudflare Workers; la dirección se queda así).
- **Código:** https://github.com/Franklin-Amador/ajedrez-adaptativo (público,
  rama `main`).
- **Cloudflare:** Worker `ajedrez-adaptativo`, Durable Object `ChessRoom`
  (salas), base D1 `ajedrez-cuentas` (cuentas y copia de partidas) y un límite
  de intentos `AUTH_LIMIT` (20 por minuto e IP en registro e inicio de sesión;
  con contadores propios, también en amigos y al abrir conexiones con salas).

## Hecho

| Área | Qué hay |
|---|---|
| Juego | IA de 8 niveles (Stockfish 19 lite en el dispositivo), análisis por jugada, resumen con consejos, repaso |
| IA que te conoce | Fase 2b: perfil de tus errores (medias suavizadas por rasgo y por posición de apertura) y, entre las 4 mejores líneas, la jugada igual de sana (≤ 30 cp peor) que te deja donde fallas; comparación de precisión en el historial |
| Multijugador | Red local (`npm run serve`) e internet (Durable Objects): salas de 6 caracteres, reconexión, tablas, enlaces de invitación, reloj con el servidor como autoridad (alarma del DO), revancha con colores cambiados, límite de 20 conexiones por minuto e IP |
| Sin conexión | PWA instalable; el service worker precachea todo el build |
| Historial | Estadísticas, exportar JSON/PGN, importar JSON validado |
| Logros | 18, calculados del historial; algunos desbloquean temas |
| Apariencia | 8 tableros (Arce y Pizarra con textura) y 10 juegos de piezas: Geométricas, Fichas, Pincel, Origami, Ecuestre, Runas y recoloreos |
| Vida | Piezas que se deslizan, captura que se desvanece, destello de jaque, sonidos Web Audio, confeti |
| Cuentas | Llave de acceso + código de recuperación; sincroniza partidas terminadas, logros vistos, apariencia y banner; borrar cuenta desde la app |
| Perfil | Avatar (8 emblemas: 4 libres, 4 por logro), banner (8: 3 libres, 5 por logro), estadísticas y logros; perfil público mínimo en D1 que solo ven los amigos |
| Amigos | Solicitud por nombre exacto, aceptar/rechazar/eliminar/bloquear, en línea, ver perfil de un amigo, invitar a una sala con aviso |

Pruebas: `npm test` (102, incluidas las de cuentas y amigos de punta a punta, reloj, revancha e IA que te conoce).

**Perfil y amigos publicados el 2026-12-13** (migración `0002` aplicada en
remoto y `npm run deploy`, versión `8acaa51d`). Sin recursos nuevos en
Cloudflare: el límite de intentos reutiliza `AUTH_LIMIT`. Falta probarlos en el
teléfono con dos cuentas reales.

## Pendiente, por orden

1. ~~Probar las cuentas en el teléfono~~: el usuario confirmó el 2026-12-13
   que crear cuenta y entrar con la llave funcionan en su Pixel 8 Pro.
2. ~~Confirmar el modo avión~~: confirmado por el usuario el 2026-12-13
   (sin red se juega contra la IA y "Jugar con una persona" se desactiva).
3. ~~Perfil~~ y 4. ~~Amigos~~: hechos y publicados el 2026-12-13. Falta
   probarlos en el teléfono con dos cuentas reales. Presencia por consulta periódica, sin
   Durable Object nuevo: decisión y costes en `docs/ARQUITECTURA.md`.
   Ideas para después: elegir avatar (enseñar propuestas antes), notificación
   push de invitaciones con la app cerrada (hoy solo avisa con la app abierta).
5. **Decidir Workers Builds**: publicar solo al hacer push a `main`
   (compilación `npm test && npx vite build`, despliegue `npx wrangler deploy`).
   Lo configura el usuario en el panel de Cloudflare; aún sin decidir.
6. ~~IA que explota el perfil (2b), reloj y revancha, límite en las salas~~ y
   7. ~~avatares~~ (el usuario eligió los emblemas, opción C de
   `docs/propuestas/avatares.html`): hechos el 2026-12-14 en local, commits sin
   publicar todavía. Para publicar: **primero** la migración
   `npx wrangler d1 migrations apply ajedrez-cuentas --remote` (`0003_avatar`,
   añade una columna) y **después** `npm run deploy`. Falta probar el reloj en
   el teléfono. La 2b hay que medirla con partidas reales: si tras unas cuantas
   la precisión contra ella no baja frente a la normal, subir el margen o
   el peso del perfil en `src/exploit.ts`.

## Reglas de trabajo con el usuario

- Respuestas en español, con opinión honesta (no complaciente).
- **Pedir permiso antes de cada `npm run deploy` y de cada `git push`.**
  Crear recursos en Cloudflare también se consulta.
- Los inicios de sesión y autorizaciones (wrangler, GitHub, panel de
  Cloudflare) los hace el usuario.
- Commits con el correo noreply de GitHub (ya configurado en el git local).
  Nunca subir `.env`, `.dev.vars` ni `.wrangler/` (están en `.gitignore`).
- Diseño 100 % original: nada de recrear juegos existentes. Para diseños
  nuevos (piezas, banners), enseñar una vista previa y dejar elegir antes de
  integrarlos; no quiere simples recoloreos.

## Trucos y trampas conocidos

- **Probar con Cloudflare en local:** `npm run cf:dev` (compila y arranca
  `wrangler dev` en el puerto 8788). Si la página da 404 o se cuelga, suele
  haber un `wrangler`/`workerd` viejo ocupando el puerto: cerrarlo o usar otro
  puerto (`npx wrangler dev --port 8790`).
- **Vite (`npm run dev`, puerto 5173) no tiene `/api`**: las cuentas allí dicen
  "solo funcionan en la versión publicada". Para cuentas, usar `cf:dev`.
- **Probar el reloj sin esperar:** en la consola de la página, abrir dos
  WebSocket a `/ws` con `{t:'create', clock:{minutes:1,inc:0}}` y `join`; los
  sockets de prueba necesitan mandar `ping` cada pocos segundos o `wrangler dev`
  los corta. La bandera cae a los 60 s por la alarma del Durable Object.
- **Probar la IA que te conoce:** necesita 60 jugadas analizadas. Se pueden
  meter partidas falsas en IndexedDB (`ajedrez-adaptativo`/`games`) desde la
  consola y borrarlas después (ids `fake-*`).
- **El navegador integrado** no registra service workers en http local, no
  muestra `confirm()` (responde Cancelar) ni la ventana de llaves de acceso.
  Para probar cuentas ahí se inyectó un autenticador falso en la página
  (crea y firma llaves ES256 como un teléfono); el mismo enfoque está en
  `tests/accounts.test.js`.
- **Las llaves quedan atadas al dominio.** Si algún día cambia la dirección,
  cada persona entra una vez con su código de recuperación y crea una llave
  nueva; los datos locales (IndexedDB) también son por dirección.
- **Varias cuentas a la vez en local:** abrir `http://a.localhost:8788` y
  `http://b.localhost:8788` (cada host tiene sus propias cookies) e inyectar en
  cada pestaña el autenticador falso antes de crear la cuenta
  (`navigator.credentials.create` que genera una llave ES256 y devuelve la
  atestación "none", como `FakeAuthenticator` en `tests/api-helpers.js`).
- **El navegador integrado no oculta las pestañas de fondo**: no salta
  `visibilitychange` al cambiar de pestaña, así que un aviso de invitación tarda
  lo que el intervalo de consulta (hasta 30 s).
- **Un diálogo modal deja inerte todo lo demás**, también un `popover`: el
  aviso de invitación se mete dentro del diálogo abierto (`placeToast` en
  `main.ts`).
- **SQL con `?1`/`?2`:** D1 los acepta, pero `node:sqlite` (pruebas) no con
  argumentos posicionales. Usar `?` simples y repetir los valores.
- **Migraciones D1:** archivo nuevo en `migrations/`, luego
  `npx wrangler d1 migrations apply ajedrez-cuentas --local` y, antes de
  publicar, lo mismo con `--remote`.
