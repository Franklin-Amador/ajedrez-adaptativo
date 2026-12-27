# Estado del proyecto y cómo seguir

Última actualización: 2026-12-23 (en línea la versión `f26401ec`: invitaciones y salas arregladas). Punto de partida para la próxima sesión de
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
| Logros | 38 (7 de ajedrez 960), calculados del historial, del reto diario y de los aciertos del entrenador de amenazas; algunos desbloquean temas, banners y avatares |
| Interfaz | Estilo «Pulido» (opción A de `docs/propuestas/estilo.html`): tarjetas con relieve, barra de pestañas flotante, tu avatar en el inicio; en la partida, una barra por jugador (avatar, nombre, reloj) encima y debajo del tablero, jugadas en una fila deslizable en el móvil y acciones con icono |
| Apariencia | 16 tableros (Salvia liso, Arce y Pizarra con textura y los demás pintados por código en `src/world-boards.ts`) y 16 juegos de piezas, cada uno con su dibujo |
| Vida | Piezas que se deslizan, captura que se desvanece, destello de jaque, sonidos Web Audio, confeti |
| Cuentas | Llave de acceso + código de recuperación; sincroniza partidas terminadas, logros vistos, apariencia y banner; borrar cuenta desde la app |
| Perfil | Avatar (12 emblemas: 5 libres, 7 por logro), banner (12: 4 libres, 8 por logro), estadísticas y logros; perfil público mínimo en D1 que solo ven los amigos |
| Amigos | Solicitud por nombre exacto, aceptar/rechazar/eliminar/bloquear, en línea, ver perfil de un amigo, invitar a una sala con aviso |
| Avisos | Notificación cuando un amigo te invita, con la app cerrada; se activa en Amigos (Web Push, `worker/push.js`) |
| Dos en un teléfono | Opción B de `docs/propuestas/dos-jugadores.html`, un panel por jugador y el de arriba girado; nombres, reloj, 960, tablas y deshacer con permiso del otro, revancha; no cuenta como partida tuya |
| Reto diario | Un mate al día igual para todos (1500 de Lichess, CC0, en `public/puzzles.json`), semana y racha, 3 logros, resultado en D1 que ven los amigos, y tus mates perdidos comprobados con Stockfish |
| Reloj y 960 | Ritmos bullet/blitz/rápida también contra la IA, que reparte su tiempo como una persona (R2 de `docs/propuestas/modos.html`); ajedrez 960 contra la IA y en salas, con el enroque en `shared/chess960.js` |
| Racha y práctica | Llama de racha junto al nombre (opción C de `docs/propuestas/racha.html`), que ven los amigos; práctica libre desde la tarjeta del reto (opción P1) con 2000 problemas aparte en `public/practice.json` |
| Entrenador de amenazas | Posiciones de tus partidas donde fallaste con piezas en peligro: primero las señalas y luego juegas, con Stockfish de juez (opción A con entrada 1 de `docs/propuestas/amenazas.html`). Se entra desde la tarjeta del reto y desde el resumen |
| Entrenador de remate | Posiciones de tus partidas donde soltaste una ventaja clara, jugadas hasta el mate contra Stockfish, y 16 finales básicos de reserva (opción A con entrada 2 de `docs/propuestas/remate.html`). Se entra desde la fila de tres botones de la tarjeta del reto y desde el resumen |
| Favoritas | Estrella en el historial, el resumen y las últimas partidas, y filtro «Favoritas». Se sincronizan con la cuenta dentro de los ajustes. |
| Versión de PC | Opción A, «La mesa», de `docs/propuestas/escritorio.html`: barra lateral, inicio con un tablero en el que se juega, historial en dos columnas y partida con el tablero a la altura de la pantalla. Desde 900 px de ancho y 501 de alto. |

Pruebas: `npm test` (274, incluidas las del entrenador de amenazas, las de 960 con perft publicados y las del reparto de tiempo de la IA, las del reto diario, la racha, la práctica y las de cuentas y amigos de punta a punta, reloj, revancha e IA que te conoce).

**Entrenador, colección y logros publicados el 2026-12-22** (versión
`0731a7cb`, sin migración ni recursos; la anterior era `c9f4ebe7`). Comprobado
en línea con Chrome y un perfil vacío: el service worker se instala, guarda los
13 archivos y la app abre sin conexión; sin sesión, la API responde 401. Falta
el teléfono. Ojo: el navegador integrado de Claude no registra el service
worker de la web publicada; para probarlo hace falta un Chrome normal.

**Avisos de invitación con la app cerrada publicados el 2026-12-20** (versión
`97526fb3`, migración `0006_avisos` aplicada en remoto y secreto nuevo
`VAPID_KEY`). En línea, `/api/push/key` da la llave pública y sin sesión las
demás rutas responden 401.

Probado en local con Chrome de verdad y dos cuentas: activar, cerrar la app,
invitar, recibir la notificación por el servicio de Google con el nombre de
quien invita, abrirla con la invitación puesta, invitación ya retirada y cerrar
sesión. Falta probarlo en el Pixel y, si se puede, en un iPhone.

Va también un arreglo: el service worker guardaba en caché las respuestas de
`/api/` (partidas de la nube, perfil de un amigo) hasta la siguiente versión.

**Dos en el mismo teléfono, publicado el 2026-12-20** (misma versión, sin
migración ni recursos). Probado en
Chrome con tamaño de móvil (412 y 360 px) y de escritorio: partida hasta el
mate, tablas rechazadas, deshacer, recargar y seguir, coronar desde arriba,
rendirse, revancha, 960 girando el tablero, resumen de los dos, repaso,
historial y sin conexión. Falta probarlo en la mesa con el Pixel.

Con él va otro arreglo: al ganar por mate, el resumen decía que el mate «se
escapó», y un mate distinto del que prefería el motor salía en «Tus mates
perdidos» (`src/review.ts`, `src/puzzle.ts`).

**Interfaz pulida y 3 logros nuevos publicados el 2026-12-14** (versión
`9ce8bfa5`, sin migración ni recursos nuevos). El usuario eligió el estilo A y los logros Caos ordenado
(gana una partida 960), Sangre fría (gana una bullet) y Golpe rápido (mate en
20 jugadas tuyas o menos); la lista de logros del Worker (`worker/social.js`)
también los conoce (por eso hizo falta publicar para que los amigos los vean). Probado en local con Vite en vista de móvil y de escritorio: inicio,
partida con reloj 5+3 (reloj que corre resaltado, tablero girado con las
barras siguiéndolo), rendirse, resumen, repaso, reto diario (sin barras) y
pestaña Tú (24 logros). Falta mirarla en el teléfono (punto 18).

**Reloj contra la IA y ajedrez 960 publicados el 2026-12-14** (versión `81a3bc9a`, sin migración). El
usuario eligió R2 (la IA gasta su tiempo como una persona), 960 completo (IA y
salas) y los ritmos bullet 1+0/2+1, blitz 3+2/5+3 y rápida 10+5/15+10 (en salas
siguen además 5+0, 10+0 y 30+0). Sin migración ni recursos nuevos. Probado en
local: 960 a 1+0 contra la IA (enroque largo tocando rey y torre, derrota por
tiempo, repaso desde la posición de salida); 5+3 normal (la IA tardó 3-4,5 s
en la apertura y 15,6 s en una jugada del medio juego); sala 960 a 2+1 entre
dos cuentas (enroque corto validado por el servidor, revancha en otra
posición). Probado en el teléfono el 2026-12-14 (punto 17).

**Llama de racha y práctica libre publicadas el 2026-12-14** (migración
`0005_racha` aplicada en remoto y versión `3d109462`). Probadas en local con
dos cuentas: la llama en la lista de amigos, en el perfil propio y del amigo y
en «Tus amigos hoy» (los tres niveles); la práctica con acierto, saltar y
cambio de longitud. Probadas en el teléfono el 2026-12-14. Hasta que un amigo vuelva a abrir la app con
la versión nueva, su racha guardada vale 0 y no se le ve la llama.

**Reto diario publicado el 2026-12-14** (migración `0004_reto` aplicada en
remoto y versión `8d83a817`; propuesta B de `docs/propuestas/reto.html`).
Probado en local con dos cuentas: resolver con fallo y pista, rendirse, la
marca de los amigos y los mates perdidos. Probado en el teléfono con dos
cuentas reales el 2026-12-14. El primer reto es el del 2026-12-15 (el
índice 0); el 14 ya sale uno, el último de la lista.

**Aviso de versión nueva publicado el 2026-12-14** (versión `0646cd9f`): `src/update.ts` pide
el `sw.js` al volver a la app y cada hora; cuando una versión nueva toma el
control, el inicio muestra "Hay una versión nueva · Actualizar". Probado con
Chrome sin ventana y dos compilaciones servidas en local.

**Inicio con pestañas publicado el 2026-12-14** (versión `de7eab0e`): el menú de 8 botones pasa
a una barra fija abajo con Jugar, Historial, Amigos y Tú (propuesta B de
`docs/propuestas/inicio.html`). Historial y perfil dejan de ser diálogos y son
pestañas; "‹ Inicio" vuelve desde la partida.

**Perfil y amigos publicados el 2026-12-13** (migración `0002` aplicada en
remoto y `npm run deploy`, versión `8acaa51d`). Sin recursos nuevos en
Cloudflare: el límite de intentos reutiliza `AUTH_LIMIT`. Falta probarlos en el
teléfono con dos cuentas reales.

## Pendiente, por orden

Lo hecho se queda tachado para tener la historia; lo pendiente va en negrita.

1. ~~Probar las cuentas en el teléfono~~: el usuario confirmó el 2026-12-13
   que crear cuenta y entrar con la llave funcionan en su Pixel 8 Pro.
2. ~~Confirmar el modo avión~~: confirmado por el usuario el 2026-12-13
   (sin red se juega contra la IA y "Jugar con una persona" se desactiva).
3. ~~Perfil~~: hecho y publicado el 2026-12-13. Banner y estadísticas; el
   perfil público mínimo vive en D1 y solo lo ven los amigos. Los avatares
   llegaron después (punto 9).
4. ~~Amigos~~: hecho y publicado el 2026-12-13. Solicitud por nombre exacto,
   bloqueo, en línea e invitar a una sala. Presencia por consulta periódica,
   sin Durable Object nuevo: decisión y costes en `docs/ARQUITECTURA.md`.
   Hoy la invitación solo avisa con la app abierta (ver punto 11).
5. **Decidir Workers Builds**: publicar solo al hacer push a `main`
   (compilación `npm test && npx vite build`, despliegue `npx wrangler deploy`).
   Lo configura el usuario en el panel de Cloudflare; aún sin decidir. Ojo: con
   esto cada push publica sin preguntar, y las migraciones de D1 siguen siendo
   a mano y **antes** del push que las necesita.
6. ~~IA que te conoce (fase 2b)~~: publicada el 2026-12-14. Perfil de tus
   errores en `src/exploit.ts` y, entre las 4 mejores líneas del motor, la
   jugada igual de sana (≤ 30 cp peor) que te deja donde fallas. Se ajusta
   con datos reales en el punto 13.
7. ~~Reloj y revancha~~: publicados el 2026-12-14. El servidor manda en el
   reloj (alarma del Durable Object); la revancha reutiliza la sala con los
   colores cambiados. Falta probarlos en el teléfono (punto 10).
8. ~~Límite de intentos en las salas~~: publicado el 2026-12-14. `/ws` admite
   20 conexiones por minuto e IP, con el mismo `AUTH_LIMIT` y clave `rooms:`.
9. ~~Avatares~~: publicados el 2026-12-14. El usuario eligió los emblemas
   (opción C de `docs/propuestas/avatares.html`): 4 libres y 4 por logro.
   Migración `0003_avatar` aplicada en remoto, versión `f61a0431`. El botón "Instalar la app" y los atajos del icono, en la versión `4bb0f662`.
10. ~~Probar en el teléfono con otra persona~~: el usuario confirmó el
    2026-12-14 que jugar entre dos teléfonos funciona (reloj, revancha e
    invitaciones incluidos en la versión `f61a0431`).
11. **Probar en el Pixel 8 Pro los avisos de invitación con la app cerrada**
    (publicados el 2026-12-20): activarlos en
    Amigos, cerrar la app y que otra persona invite. En iPhone solo funcionan
    con la app instalada (iOS 16.4+). Diseño en `docs/ARQUITECTURA.md`.
12. **Partidas por correspondencia (asíncronas).** Cada uno juega cuando
    puede; encaja con "jugar en cualquier momento" mejor que el reloj. Plan:
    - Al crear la partida (solo con amigos y con cuenta), un plazo por jugada
      en lugar de reloj: 1, 3 o 7 días. Si se acaba, pierde quien no movió
      (la misma alarma del Durable Object que ya usa el reloj).
    - Migración: tabla que une cuentas y salas (código, blancas, negras, a
      quién le toca, plazo, última jugada) para ver tus partidas desde
      cualquier dispositivo; hoy la sala solo se recuerda en el
      `localStorage` del dispositivo que la creó.
    - La sala no caduca a las 24 h mientras la partida siga viva (hoy la
      alarma la borra por inactividad).
    - Interfaz: "Mis partidas en curso" con varias a la vez (hoy la app solo
      tiene una partida actual), marcando en cuáles te toca.
    - Con el punto 11, notificación "te toca"; sin él, solo se ve al abrir
      la app. Por eso conviene hacer el 11 primero.
    - Sin marcas de calidad mientras dura (sería ayuda), igual que en red.
13. **IA ajustada con partidas reales** (publicada el 2026-12-21, versión
    `048a312d`):
    niveles 1-8 repartidos de nuevo con cuatro fáciles, la IA que te conoce ya
    no juega por encima de su nivel y mira las amenazas (ver
    `docs/ARQUITECTURA.md`, «Ajuste con datos reales»). Falta comprobar con
    unas 10 partidas nuevas de cada tipo, al mismo nivel, si «Contra la IA que
    te conoce» baja tu precisión frente a «Contra la IA normal».

22. **Repaso de seguridad** (publicado el 2026-12-22, versión `c9f4ebe7`): ver
    «Seguridad» en `docs/ARQUITECTURA.md`. Sin migración. Añadió el límite
    `API_LIMIT` en `wrangler.jsonc`. En Cuenta hay una sección nueva, «Mis llaves
    y otros dispositivos». Falta probarla en el teléfono.
23. **Entrenador de amenazas** (publicado el 2026-12-22, versión `0731a7cb`;
    sin migración ni recursos nuevos). El usuario eligió «Señala y juega» con la
    entrada en la tarjeta del reto y en el resumen. Probado en el navegador con
    partidas falsas (blancas y negras, 320×568, 412×892, tumbado y escritorio).
    Falta probarlo en el teléfono con sus partidas reales.
24. **Tablero Coral rehecho** (publicado, misma versión): el usuario eligió C2,
    «Pólipos», en `docs/propuestas/coral.html`. Falta mirarlo en el teléfono.
25. **Colección nueva** (publicada, misma versión; sin migración). El
    usuario aprobó `docs/propuestas/coleccion.html` entera: piezas Invierno,
    Dulces y Desierto; tableros Glaciar y Desierto; banners Iceberg, Pastelería,
    Caravana y Treinta faroles; avatares Narval, Fresa, Zorro fénec y Escalera de
    siete; y ocho logros. Los dos del entrenador de amenazas cuentan los aciertos
    de cada dispositivo (`hits` en `ajedrez.threats`). Hay que publicar el Worker a
    la vez que la app: sus listas de `worker/social.js` van juntas.
26. **Tablero de Dulces** (publicado, misma versión): el usuario
    eligió D1, «Tableta», en `docs/propuestas/dulces.html`. Es libre, como las
    piezas Dulces. Falta mirarlo en el teléfono.
27. **Entrenador de remate** (publicado el 2026-12-23, versión `c5ceb7a6`; sin
    migración ni recursos nuevos; la anterior era `0731a7cb`). El usuario eligió «Hasta el mate» y la fila de tres
    botones. Probado en Chrome con partidas falsas a 320×568, 412×892 y
    1280×800. Con un jugador torpe simulado en los finales básicos: 1097 jugadas,
    121 paradas, ninguna por una jugada que aún ganaba. En línea, 91 comprobaciones sin
    fallos y una jugada sin conexión. Falta el teléfono.
30. **Invitaciones y salas estancadas** (publicado el 2026-12-26, versión `f26401ec`;
    sin migración, pero sí cambia el Worker; la anterior era `c426e580`). El usuario vio filas «Sin terminar ·
    0 jugadas» e invitaciones que llegaban tarde. Siete causas, reproducidas con
    dos cuentas: ver «Salas sin empezar y conexión» en `docs/ARQUITECTURA.md`. La
    invitación pasa de tardar 27 s a 10 como mucho. Las partidas sin jugadas ni
    resultado se borran del historial al dejarlas y al arrancar. Falta probarlo en
    un móvil que se duerme de verdad.
29. **Favoritas y versión de PC** (publicadas el 2026-12-23, versión `c426e580`; sin
    migración ni cambios en el Worker; la anterior era `c5ceb7a6`). El usuario pidió poder destacar partidas y
    dijo que en PC la web se sentía vacía; eligió «La mesa». En móvil solo cambian
    el historial (filas con «Ganada», «Perdida» o «Tablas», estrella y filtro) y la
    estrella del resumen: el resto salió idéntico píxel a píxel. Sincronización
    entre dos perfiles probada con `wrangler dev`. Falta el teléfono y un PC de
    verdad. «Amigos» sin cuenta sigue casi vacía en PC.
28. ~~Invitación aceptada mientras entrenas~~: era cierto; arreglado en el punto 30.

14. ~~Recompensa por racha del reto~~: hecha el 2026-12-14. El usuario eligió
    la llama junto al nombre (C) entre avatar, banner y llama
    (`docs/propuestas/racha.html`); el avatar y el banner quedan dibujados ahí
    por si un día se quieren.
15. ~~Práctica libre~~: hecha el 2026-12-14, dentro de la tarjeta del reto
    (P1), con su propio lote de problemas.
16. ~~Reloj contra la IA y ajedrez 960~~: hechos el 2026-12-14. Los otros
    modos de `docs/propuestas/modos.html` (con ventaja, desde una apertura,
    finales, a ciegas) quedan dibujados por si un día se quieren.
17. ~~Probar en el teléfono lo publicado el 2026-12-14~~: el usuario
    confirmó el 2026-12-14 que funciona todo en la versión `81a3bc9a`: reto
    diario y llama de racha con dos cuentas reales, práctica libre, reloj
    contra la IA y sala 960 con otra persona (enroque y revancha).

18. **Mirar en el teléfono la interfaz pulida** (publicada el 2026-12-14,
    versión `9ce8bfa5`): sobre todo que la pantalla de partida quepa entera y
    la barra de pestañas flotante.
19. **Probar en la mesa las partidas de dos en el mismo teléfono**
    (publicadas el 2026-12-20): que el lado girado se lea y se toque bien,
    y que la pantalla no se apague mientras alguien piensa.

20. **Mirar en el teléfono los mundos, los rediseños y los logros de 960**
    (publicados el 2026-12-20, versión `a97912d3`): cinco mundos (Abismo,
    Cosmos, Jardín, Vitral y Volcán), seis juegos de piezas y cinco tableros
    rediseñados. Los puntos de jugada posible son ahora más visibles.
21. **Mirar la adaptación a pantallas** (publicada en la misma versión): la
    partida cabe entera, sin desplazarse, de 320×568 a 1920×1080 y con el
    teléfono tumbado; el inicio usa dos columnas en el ordenador.

**Siguiente paso sugerido:** mirar en el teléfono el 11, el 18, el 19, el 20 y el 21; después, el 12 (correspondencia, que ya puede avisar de «te toca») o el 5
(Workers Builds). El 13
espera a tener partidas reales con la IA que te conoce.

**Descartado por ahora** (y por qué):
- *Emparejar con desconocidos por nivel*: con pocos jugadores no habría
  rival, y exigiría calcular las estadísticas en el servidor para que nadie
  haga trampa (hoy el perfil público es autodeclarado).
- *Modelo de IA entrenado con tus partidas (fase 2c)*: no hay datos
  suficientes para que mejore a la 2b; se reconsidera con miles de jugadas.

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
- **App de verdad o acceso directo (Android):** si el icono lleva el logo
  de Chrome encima o la app no sale en Ajustes > Aplicaciones, es un acceso
  directo. Se arregla borrándolo y usando "Instalar la app" de la pestaña Jugar (o
  "Instalar app" del menú de Chrome). El manifiesto ya cumple todo (`id`,
  iconos 192/512 y maskable, `standalone`, service worker); el navegador
  integrado no registra service workers ni en HTTPS, así que eso no se puede
  probar ahí.
- **Probar el reloj sin esperar:** en la consola de la página, abrir dos
  WebSocket a `/ws` con `{t:'create', clock:{minutes:1,inc:0}}` y `join`; los
  sockets de prueba necesitan mandar `ping` cada pocos segundos o `wrangler dev`
  los corta. La bandera cae a los 60 s por la alarma del Durable Object.
- **Recompilar con `wrangler dev` en marcha lo reinicia** y corta las salas
  abiertas: las partidas en red ya terminadas no se reconectan (no pueden
  pedir revancha). Compilar antes de abrir la sala.
- **El enroque 960 en el tablero es rey sobre su torre.** Llevar el rey a g/c
  también vale, salvo cuando eso ya es una jugada normal del rey (entonces se
  juega esa).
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
- **Probar los avisos en local:** `node scripts/vapid.mjs --dev` crea la llave en
  `.dev.vars`. El navegador integrado no sirve (sin service worker): hace falta
  Chrome o Edge de verdad en `http://localhost:8788`; con `--headless=new`
  también se suscribe y recibe. Con dos cuentas, la otra en `a.localhost:8788`.
- **Migraciones D1:** archivo nuevo en `migrations/`, luego
  `npx wrangler d1 migrations apply ajedrez-cuentas --local` y, antes de
  publicar, lo mismo con `--remote`.
