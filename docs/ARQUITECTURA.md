# Ajedrez Adaptativo — arquitectura y plan

Objetivo: un ajedrez propio, instalable en el teléfono, con una IA que aprende
**tu** forma de jugar y la explota, y con partidas entre personas.

## Decisiones tomadas (fase 1)

| Tema | Decisión | Por qué |
|---|---|---|
| Plataforma | **PWA** (web instalable), responsiva | Un solo código para PC y el Pixel; se instala desde Chrome sin Play Store. |
| Dónde corre la IA | **En el dispositivo** (Stockfish 19 *lite* compilado a WASM, 1,8 MB) | Quieres jugar con el PC apagado: la IA no puede depender de un servidor tuyo. |
| Reglas | **chess.js** (librería, no motor propio) | Escribir reglas (enroque, al paso, tablas) es trabajo sin valor diferencial y fuente de errores. |
| Motor | **Stockfish** (GPLv3) con *Skill Level*, en 8 niveles | Juego regulable y, sobre todo, un **análisis fiable** de tus errores, que es la base del ML. |
| Registro | **IndexedDB** en el dispositivo, guardado jugada a jugada, exportable a JSON/PGN | Sin servidor y sin pérdida si Android cierra la app. |
| Frontend | Vite + TypeScript sin framework; tablero y piezas SVG propios | Ligero (≈20 KB gzip de JS propio) y sin dependencias que mantener. |

Consecuencia de licencia: Stockfish es GPLv3. Si algún día distribuyes la app,
el proyecto entero debe ser GPL (ya está declarado así en `package.json`).

## Qué se registra por jugada (`src/types.ts`)

`san`, `uci`, FEN previa, **tiempo de decisión** (descontando la app en segundo
plano), **evaluación antes y después** (motor a fuerza completa, profundidad
11) y **mejor jugada según el motor**. De ahí salen la pérdida en centipeones
y la clasificación de cada jugada (mejor / buena / imprecisión / error / error
grave). Las partidas dejadas a medias quedan como `abandoned`, porque también
dicen algo del jugador.

## Cómo se analiza una partida (sin ML todavía)

1. **Evaluación:** Stockfish 19 lite (búsqueda alfa-beta + red NNUE pequeña,
   ya entrenada) analiza cada posición a fuerza completa, hasta profundidad 11
   o 0,7 s, lo que llegue antes.
2. **Probabilidad de ganar:** la evaluación se convierte con una curva
   logística (`src/score.ts`). Se usa una pendiente más plana que la de lichess
   (0,002 frente a 0,0037), porque contra aficionados una desventaja de 4 peones
   todavía se puede salvar.
3. **Clasificación** según los puntos de probabilidad que pierde la jugada:
   <3 buena, <6 imprecisión, <12 error, ≥12 error grave; "mejor" si coincide
   con el motor; "brillante" si además entrega la pieza movida sin empeorar
   (heurística: no ve sacrificios indirectos).
4. **Precisión:** la fórmula de lichess sobre su propia curva, pero contando solo
   las jugadas con la partida abierta (10-90 %): jugar bien una posición ya
   perdida no la infla.
5. **Por qué fue un error** (`src/tactics.ts`, sin motor, con las reglas y lo
   que pasó en la partida): cambio mal contado (ya pierdes material tras la
   primera recaptura), pieza que dejaste de tapar (moviste la que bloqueaba el
   ataque que el rival ejecutó) y pieza sin defensa (o atacada por otra de
   menos valor). No ve amenazas que el rival no llegó a ejecutar ni clavadas.
6. **Consejos:** reglas sobre tus datos (errores en menos de 5 s, material
   regalado, mates que se escaparon, fase más floja). Solo salen si los datos
   los respaldan.

Límites: a profundidad 11 se le pueden escapar tácticas profundas, y la
diferencia entre "mejor" y "buena" es ruidosa cuando hay varias jugadas casi
iguales.

## Fase 2 — aprendizaje (lo realista primero)

Sé honesto con el volumen de datos: una persona juega quizá 5-20 partidas por
semana, es decir unas 300-600 jugadas tuyas al mes. Eso **no** alcanza para
entrenar una red neuronal de estilo propia (Maia, el referente académico, usó
millones de partidas por nivel de ELO). Sí alcanza para modelos estadísticos.

**2a. Perfil del jugador (sin entrenamiento, se calcula en el dispositivo)**
- Árbol de aperturas: qué juegas y cómo respondes, con frecuencias.
- Debilidades por tipo de posición: pérdida media según fase (apertura, medio
  juego, final), material sobre el tablero, si hay jaques o capturas
  disponibles, rey enrocado o no, etc.
- Tiempo: jugadas rápidas con mucha pérdida = impulsividad; dónde te atascas.

**2b. IA que explota el perfil (hecha el 2026-12-14, `src/exploit.ts`)**

Lo que se hizo, más modesto que la idea de abajo y a propósito:
- *Perfil*: lo que pierdes por jugada (cp, acotado a 400) por rasgo de la
  posición (fase, cuántas jugadas legales, jaque, 3+ capturas, damas en el
  tablero y, desde el 2026-12-21, las amenazas: piezas atacadas, piezas en
  peligro, si puedes ganar algo y cuánto acosan a tu rey) y por posición de apertura ya jugada (hasta la jugada 24). Medias
  suavizadas hacia tu media general (k = 15 por rasgo, 3 por posición), porque
  con cientos de jugadas no hay datos para más.
- *Elección*: el motor ya pide al nivel su jugada con `MultiPV 4` (Stockfish
  con Skill Level bajo usa al menos 4 líneas por dentro, así que no cuesta
  más; en los niveles fáciles se valoran todas). Entre esas líneas, solo las
  que valen lo mismo que la jugada normal del nivel (±20 cp); de ellas, la que
  maximiza tu pérdida esperada en la posición siguiente. Si el nivel eligió una jugada fuera
  de la lista (un error a propósito), se respeta: no se vuelve más fuerte.
- *Medida*: el historial compara tu precisión contra la IA normal y contra
  esta, solo con partidas de la IA actual (`aiRev` 2).

**Ajuste con datos reales (2026-12-21)**, con 15 partidas del usuario (412
jugadas suyas) y unas 1700 partidas del motor contra sí mismo, imitando el orden
de la app (análisis y luego jugada). Lo que se encontró:
- *La que te conoce hacía trampa.* Sumaba la evaluación al elegir, así que
  cambiaba los errores a propósito del nivel por la mejor jugada: +313 Elo en
  el nivel 3 y +398 en el 1 (60 partidas cada uno). Ahora solo cambia entre
  jugadas que valen lo mismo: +20 en el nivel 3 (70 partidas, IC 95 % de -58 a
  100), y sin diferencia clara en el 2, 5 y 6 (unas 35 cada uno).
- *La memoria del motor soplaba.* El análisis a fondo de cada posición quedaba
  en la tabla hash y la jugada del nivel lo aprovechaba: +140 Elo en el nivel 1
  y +95 en el 3. `Engine.play` la borra antes (`ucinewgame`).
- *El nivel 1 era demasiado fuerte* para un principiante, y los saltos,
  desiguales. Skill Level no baja más, así que los niveles 1-4 valoran todas las
  jugadas a profundidad 4 y eligen al azar según lo que pierde cada una
  (`spread`). Diferencias medidas entre niveles seguidos: 446, 345, 382, 487,
  446, 492 y 552 Elo (de 25 a 70 partidas cada una: ± 150-200). Son Elo de
  motor contra motor: sirven para comparar niveles, no como Elo de persona.
- *El perfil casi no acertaba.* Prediciendo cada partida sin haberla visto, la
  correlación con tus fallos era 0,12. Con las amenazas sube a 0,32 (IC 95 % de
  0,23 a 0,39). Con dos o más piezas en peligro el usuario pierde 222 cp por
  jugada; con ninguna, 90. En puntos de probabilidad de ganar la mejora es
  menor y no concluyente (0,24 a 0,26).
- *Pendiente de saber*: si contra una persona incomoda de verdad. Eso solo lo
  dirán partidas nuevas.
- Se descartó por ahora el árbol "minimax con modelo del oponente" a varias
  jugadas: con este volumen de datos el modelo de tu respuesta es ruido.

La idea original:
- *Libro anti-jugador*: en la apertura la IA elige las líneas donde
  históricamente pierdes más centipeones o te desvías antes.
- *Búsqueda con modelo del oponente*: en lugar de minimax puro (asume que
  respondes perfecto), la IA pide a Stockfish sus N mejores jugadas (MultiPV) y
  para cada una estima tu respuesta probable con el perfil. Prefiere jugadas
  objetivamente sanas que te lleven a tus posiciones débiles. Esto es lo que
  convierte "jugar fuerte" en "jugar contra ti".
- Se puede medir: tu pérdida media contra la IA explotadora frente a la
  normal, al mismo nivel.

**2c. Opcional, con más datos: modelo de predicción de jugadas**
- Ajustar (fine-tuning) un modelo pequeño ya entrenado, del estilo de Maia, a
  tus partidas, o entrenar un clasificador ligero (scikit-learn/LightGBM) sobre
  rasgos de la posición. Se entrena en Python en el PC con el JSON exportado y
  se exporta a ONNX o a JSON para que lo use la PWA. No hace falta GPU ni
  datasets enormes; sin embargo, antes de descargar cualquier modelo o dataset
  grande hay que avisar (disco).

## Fase 3 — multijugador

**Estado (3a hecha):** servidor Node (`server/`) con salas por código,
validación de jugadas en el servidor, reconexión con un token secreto,
abandono y tablas de mutuo acuerdo. La lógica de salas (`server/rooms.js`) no
sabe nada de la red, para poder llevarla a un servidor en la nube sin
reescribirla. Las partidas contra personas se registran y se analizan en el
dispositivo, pero sin marcas en vivo (serían una ayuda injusta). Falta:
emparejamiento.

**Estado (3b publicada el 2026-12-10 en https://ajedrez-adaptativo.joelamador55.workers.dev):** `worker/index.js` enruta
`/ws?room=CÓDIGO` al Durable Object de esa sala (`idFromName`), que usa la
API de hibernación de WebSockets (no cuesta mientras nadie juega) y guarda la
sala en su almacenamiento SQLite tras cada cambio. Ambos servidores comparten
`applyMessage` de `server/rooms.js`. Códigos de 6 caracteres (≈10⁹
combinaciones) y cada conexión solo puede tocar la sala de su URL. Latido
`ping`/`pong` de texto, respondido por Cloudflare sin despertar la sala.
Pendiente: emparejamiento.

**Reloj, revancha y límite (2026-12-14):** el reloj vive en `server/rooms.js`
(`remaining`, `turnStartedAt`): arranca tras la primera jugada de las blancas,
descuenta al jugar, suma el incremento y una jugada que llega tarde pierde por
tiempo. Para que la bandera caiga aunque nadie mueva, el Durable Object pone
su alarma en el momento en que se acaba el tiempo (la misma alarma que limpia
salas viejas, con la fecha más cercana); en red local, un temporizador de
500 ms. El cliente cuenta hacia atrás desde el último estado y, si llega a 0
antes que la alarma, manda `claim-time` (el servidor lo comprueba con su
propio reloj). Perder por tiempo es tablas si al rival solo le queda el rey, o
rey y una pieza menor (aproximación de "no puede dar mate"). La revancha
reutiliza la sala: con las dos peticiones, cambia los colores (los tokens
siguen valiendo) y avisa a cada conexión de su color nuevo; cada partida se
guarda aparte en el historial. `/ws` tiene límite de 20 conexiones por minuto
e IP (`AUTH_LIMIT` con clave `rooms:`), para que no se puedan probar códigos.

- **3a. Red local (para probar):** un servidor pequeño de WebSockets (Node o
  Python) en el PC; los dispositivos del mismo Wi-Fi se conectan, crean una
  sala con código y juegan. El servidor valida cada jugada con chess.js.
- **3b. En línea "siempre disponible":** el PC no sirve como servidor
  permanente. Opciones baratas: Cloudflare Workers + Durable Objects (una sala =
  un objeto; capa gratuita generosa), o un VPS pequeño. Hace falta: cuentas o al
  menos identificadores anónimos, reconexión, relojes en el servidor y
  emparejamiento por ELO. Es el doble de trabajo que la red local; conviene
  hacerlo después de validar 3a.
- Asíncrono (por correspondencia) es una alternativa más simple que encaja con
  "jugar en cualquier momento" sin necesitar que ambos estéis conectados.

## Cuentas y nube (publicadas el 2026-12-13)

Opcionales. Llave de acceso (WebAuthn con SimpleWebAuthn) y código de
recuperación; sesión en cookie `HttpOnly` con el token hasheado en D1. La
sincronización solo suma (nunca borra): sube las partidas terminadas que faltan
o que cambiaron desde la última subida (huella local en `ajedrez.syncRevs`),
baja las que faltan y las valida con `sanitizeGame`, y para los ajustes gana el
más reciente (los logros vistos se suman). Detalles en `worker/accounts.js` y
`src/account.ts`; pruebas de punta a punta con un autenticador simulado en
`tests/accounts.test.js`.

## Perfil y amigos (publicados el 2026-12-13)

**Perfil público.** El dispositivo calcula su resumen (partidas terminadas,
G/T/P, precisión, logros conseguidos, banner y avatar) y lo publica en
`profiles` al sincronizar, solo si cambió (`ajedrez.profileRev`). El servidor
valida tipos, rangos, ids de logros conocidos y que un banner o avatar
bloqueado venga con su logro. El avatar (migración `0003`, 2026-12-14) es
opcional en la petición: una versión vieja de la app en caché que no lo manda
sigue funcionando y se queda con el de serie.
Es **autodeclarado**: alguien que manipule su cliente puede inflar sus números.
Para un juego entre amigos es aceptable; si un día hay clasificaciones, habrá
que calcularlo en el servidor desde las partidas guardadas. Solo lo ven la
propia cuenta y sus amigos (`GET /api/profile?u=`); para el resto, el mismo 404
exista o no la cuenta.

**Amigos.** `friendships` guarda una fila por pareja (`user_a < user_b`) con
estado `pending`/`accepted`; si los dos se envían solicitud, quedan como amigos.
`blocks` corta la amistad y las invitaciones; el bloqueado recibe un error
genérico. Límites: 200 amigos y solicitudes por cuenta, 50 enviadas sin
responder, 100 recibidas, 500 bloqueos. Buscar nombres e invitar comparten el
límite de intentos `AUTH_LIMIT` con un contador propio (`social:IP`).

**Invitar reutiliza las salas.** Quien invita crea una sala normal por
WebSocket (`ChessRoom` no cambia) y manda el código a `POST /api/invite`; el
amigo lo recibe en su siguiente consulta, y al aceptar recibe el código y entra
como en un enlace de invitación. Caduca a los 10 min; una nueva a la misma
persona reemplaza a la anterior; rechazar se le cuenta una vez a quien invitó;
salir de la sala antes la retira (también si se sale mientras se envía).

- Al aceptar se entra primero en la sala, con el código que ya trae la consulta,
  y se contesta después: si falla la red, la invitación sigue. Si la sala no
  existe o está llena, se retira y se dice.
- Quien invita guarda la invitación en `ajedrez.invite` (id, nombre, código,
  hora) y la recupera al reanudar esa sala. A los 10 min sin que entre se avisa
  y se puede «Volver a invitar» a la misma sala.

**Salas sin empezar y conexión (2026-12-26).** Sin migración.

- `leave` de alguien sentado, sin jugadas ni resultado, cierra y borra la sala
  (`RoomManager.abandon`): al otro le llega `error` con `fatal` y
  «X salió antes de empezar.», que los clientes anteriores ya entendían. Con
  jugadas o terminada, `leave` solo desconecta.
- El cliente manda `leave` al dejar una sala sin jugadas, y las partidas sin
  jugadas (de cualquier modalidad) se borran del historial al dejarlas y al
  arrancar. Nunca una con jugadas o con resultado.
- No se espera al `onclose` del navegador: al volver a primer plano, con
  `online` o `pageshow`, y en el latido de 25 s, un `ping` sin respuesta da la
  conexión por muerta y se abre otra. Un intento que no contesta en 10 s cuenta
  como fallido. Una partida terminada no se reconecta.
- Cierre 4000 (la partida se abrió en otro sitio): no se reintenta hasta que esa
  pestaña vuelve a primer plano.
- Reanudar sin red no abandona la partida: queda en pantalla reintentando y solo
  se da por perdida si el servidor dice que la sala no existe.
- La partida anterior se deja solo cuando la conexión nueva sale bien.

**Presencia y avisos: consulta periódica, no WebSocket.** `POST
/api/friends/poll` hace de latido y devuelve amigos (con en línea), solicitudes,
bloqueados e invitaciones. La app lo llama cada 10 s mientras está a la vista
(5 s con la lista abierta o esperando a un invitado) y deja de llamar en
segundo plano; "en línea" = consulta en los últimos 2 min. Una consulta que no
contesta en 12 s se abandona. La presencia se escribe como mucho cada 50 s
(`ON CONFLICT ... WHERE`), así una app abierta cuesta ~360 peticiones (720
esperando) y ~70 escrituras D1 por hora. Con el plan gratuito (100 000
peticiones y 100 000 escrituras al día) da para unas 270 horas de app abierta
al día, de sobra para este juego.

Alternativa descartada por ahora: un Durable Object de presencia con
WebSockets hibernados. Avisos instantáneos, pero es otro servicio que mantener
(reconexión, reparto a los amigos de cada uno, un objeto global o por usuario)
y cada mensaje cuenta como petición. Si las invitaciones lentas molestan, el
siguiente paso barato es acortar el intervalo mientras se espera; el DO vale la
pena si algún día hay chat o emparejamiento en vivo.

**Avisos con la app cerrada: Web Push vacío (migración `0006`).** Al invitar,
el Worker "toca el timbre" (`worker/push.js`) en los navegadores que el amigo
activó, después de responder (`ctx.waitUntil`), y el service worker pregunta a
`GET /api/push/pending` quién invita. Sin contenido no hay que cifrar, solo
firmar un JWT ES256 (VAPID) con WebCrypto, y Google, Mozilla, Apple o Microsoft
no ven nombres ni salas. Esa consulta no toca la presencia: recibir un aviso no
te pone en línea.

- `push_subs` cuelga de la **sesión** (`ON DELETE CASCADE`): cerrar sesión,
  que caduque o borrar la cuenta dejan de avisar sin más código. Un 404/410 del
  servicio borra la fila. Máximo 10 navegadores por cuenta.
- La dirección la manda el navegador, así que solo se admiten servicios de
  avisos conocidos (`PUSH_HOSTS`): sin eso el Worker llamaría a cualquier web.
- El aviso caduca a los 10 min, como la invitación, e insistir a la misma
  persona en menos de 1 min no vuelve a sonar.
- Siempre se enseña una notificación, aunque la invitación ya no valga: los
  navegadores retiran el permiso a quien recibe avisos en silencio. Con la app
  a la vista va sin sonido y la app la quita al enterarse.
- Un secreto, `VAPID_KEY` ("pública.privada"). La app pide la pública a
  `GET /api/push/key`; si se cambia la llave, cada navegador se vuelve a
  apuntar solo al abrir la app.

**El service worker no toca `/api/`** (corregido el 2026-12-20): antes guardaba
en caché las respuestas GET, y la lista de partidas de la nube o el perfil de
un amigo se quedaban como la primera vez hasta la siguiente versión.

## Reto diario (2026-12-14)

**Mismo problema para todos, sin servidor.** El reto del día es
`puzzles[díasDesde(2026-12-15) mod N]`, con la fecha local del dispositivo.
No hace falta red ni que el servidor reparta nada, y dos amigos ven el mismo
problema. Consecuencia: `public/puzzles.json` solo puede crecer por el final.
Quien cambie de huso horario puede ver el reto un poco antes o después; el
servidor acepta días hasta UTC+1 por eso.

**Comprobar jugadas.** Los problemas de Lichess tienen una solución única por
jugada ("only moves") hasta la última, donde vale cualquier mate: modo `line`.
Los mates perdidos salen de tus partidas y no tienen solución escrita: modo
`engine`, donde la primera jugada conocida siempre vale, la respuesta del
rival es la mejor de Stockfish y cualquier otra jugada vale si el motor
confirma mate en las jugadas que quedan.

**Resultados.** En el dispositivo (`localStorage` `ajedrez.daily`, 400 días);
un día terminado no se sobrescribe. Con cuenta, `POST /api/daily` sube los
resultados de los últimos 14 días y devuelve los propios; resuelto gana a
fallado. La consulta de amigos devuelve el último resultado de cada uno.
Como el perfil, es **autodeclarado**: basta para un juego entre amigos.

**Llama de racha (migración `0005`).** La racha se guarda en cada fila de
`daily` al subir resultados: resuelto, los días seguidos que acaban ese día;
rendido, los que acababan el anterior. `POST /api/daily` ya lee las filas de
los últimos 400 días para responder, así que la recalcula ahí y solo escribe
las que cambian (resolver un día atrasado en otro teléfono alarga las
siguientes). La consulta de amigos solo lee la última fila de cada uno, igual
que antes; calcularla allí costaría leer el historial cada 5-10 s por amigo.
Si un amigo no ha abierto la app desde esta versión, su racha guardada es 0.
La app decide si sigue viva con su propia fecha (`liveStreak`).

**Práctica libre.** Lote aparte (`public/practice.json`) generado con la misma
muestra del CSV saltándose los ids del reto, y ordenado por longitud y
dificultad. Si usara los del reto, quien practica vería por adelantado los
retos de sus amigos. Progreso solo en el teléfono (`ajedrez.practice`).

## Reloj contra la IA y ajedrez 960 (2026-12-14)

**Reloj.** El tiempo que queda no se guarda: sale de las jugadas
(`remainingMs`: inicial + incremento − `timeMs` de cada jugada, sin contar la
primera de las blancas, como en las salas). Así reanudar una partida no
necesita nada nuevo y el reloj se para con la app cerrada, porque `timeMs` ya
excluía el tiempo en segundo plano. El análisis para el registro (unos 0,7 s
antes de cada jugada de la IA) no gasta reloj de la IA: su reloj arranca
después. La IA decide su tiempo con `aiThinkMs` (lo que le queda / 40 + ¾ del
incremento, ajustado por apertura, jugadas legales, jaque, partida decidida y
un poco de azar; nunca más del 12 % de lo que le queda, 5 % por debajo de 15 s)
y espera hasta ese momento; la jugada es la misma que sin reloj.

**960.** chess.js 1.4 acepta una FEN 960 pero enroca como si las torres
estuvieran en a/h. `shared/chess960.js` envuelve chess.js con el enroque
desactivado y guarda aparte la columna de cada torre: genera los enroques
(casillas libres y rey sin pasar por casillas atacadas) y los ejecuta
recargando la posición. Al cambiar los derechos de enroque recarga también
para que las repeticiones no cuenten posiciones anteriores, que ya no pueden
repetirse. La UCI de un enroque es «rey a su torre», como la de Stockfish con
`UCI_Chess960` (el motor lo activa solo cuando la FEN trae letras de columna).
El ajedrez normal no pasa por el módulo (`createChess()` devuelve chess.js).
`fenBefore` del registro sigue siendo una FEN de chess.js (sin enroques) para
que el análisis por posición funcione igual; la variante y la posición de
salida van en `GameRecord.variant` y `startFen`, y en el PGN (`Variant`,
`SetUp`, `FEN`). En salas, la posición la elige el servidor con
`crypto.getRandomValues` y la manda en el estado; nunca la 518 (la normal).

## Dos en el mismo teléfono (2026-12-20)

`src/local.ts` es una tercera `PlayableGame` (junto a la IA y las salas), sin
servidor. Se guarda con `mode: 'local'` y sus jugadas con `by: 'local'`.

- **No es una partida tuya.** Podrías llevar tú los dos colores, así que
  `isOwnGame` (`src/types.ts`) la deja fuera de estadísticas, logros y nube. La
  IA que te conoce y los mates perdidos ya la ignoran porque solo miran
  `by: 'player'`. `playerColor` vale 'w' por el formato, pero no significa nada.
- **Deshacer** vuelve al turno de quien lo pide (una jugada, o dos si ya le
  contestaron) y devuelve el tiempo de lo deshecho.
- **Acuerdos.** Tablas y deshacer se preguntan en el panel del otro; si alguien
  mueve, la pregunta caduca (`src/local-view.ts`).
- El resumen y el repaso valen para los dos: `reviewGame(partida, bando)`.
- Mientras se juega se pide que no se apague la pantalla (Wake Lock).

## Entrenador de amenazas (2026-12-22)

`src/threats.ts` (lógica) y la sección del mismo nombre en `src/main.ts`. Todo en
el dispositivo y sin conexión.

- **Qué está en peligro.** Una pieza tuya (peones aparte) que el rival puede
  capturar ganando material, contando la serie de capturas entera con jugadas
  legales. Por eso una pieza clavada no amenaza. Es más fino que `threatsOf` de
  `src/exploit.ts`, que mira solo defensas y valores porque se calcula mucho.
- **Qué posiciones salen.** Las de tus 60 partidas más recientes en las que
  perdiste 5 puntos o más de probabilidad de ganar, con la partida abierta, sin
  estar en jaque y con al menos 2 puntos de material en juego. Si la misma pieza
  sigue colgada en jugadas seguidas, sale una vez. Fuera el 960 (el enroque
  lleva otra notación) y las partidas de dos en un teléfono.
- **Una de cada cuatro no tiene nada en peligro** (algo atacado, pero bien
  defendido), para que la respuesta no sea siempre «algo hay».
- **Corrección de la jugada.** Stockfish evalúa la posición que dejas: menos de 3
  puntos perdidos es buena, menos de 8 regular. No se exige que no quede nada
  atacado, porque a veces lo mejor es ganar algo a cambio.
- **Repetición.** Dominada si señalas todo y juegas bien a la primera; si no,
  vuelve a los 3 días. Progreso en `localStorage` (`ajedrez.threats`), sin
  sincronizar, como la práctica. `hits` cuenta las veces que señalaste bien todo:
  de ahí salen los logros «Ojo avizor» y «Vigía», que por eso van por dispositivo.
- **Coste.** Unos 10 ms por partida en el PC la primera vez; se reparte entre
  fotogramas y queda en memoria.
- *Límite conocido*: que aciertes más aquí no prueba que falles menos en tus
  partidas. Para saberlo, comparar la pérdida con piezas en peligro (222 cp el
  2026-12-21) en partidas nuevas.

## Entrenador de remate (2026-12-23)

`src/finish.ts` (lógica) y la sección del mismo nombre en `src/main.ts`. Todo en
el dispositivo y sin conexión. Se juega la posición hasta el mate contra
Stockfish.

- **Qué posiciones salen.** De tus 60 partidas más recientes (sin 960 ni las de
  dos en un teléfono), como mucho una por partida: la última jugada tuya en la que
  tenías 80 % o más (curva de lichess, `lichessPct`; `winPct` es demasiado plana)
  y bajaste 15 puntos, o era la última y acabó en tablas o la perdiste por tiempo.
  El contador de 50 jugadas de la FEN se pone a cero.
- **Finales básicos.** `BASICS`, 16 de reserva porque tus partidas dan pocas
  posiciones. Comprobados con Stockfish como ganados y sin mate en 1; jugados
  motor contra motor con el análisis de la app, todos acaban en mate sin bajar
  del 65 %.
- **Juicio.** Se para si haces tablas o si quedas por debajo de 65 %; se vuelve a
  antes de esa jugada. Perder un mate forzado y seguir ganando no es fallo. El
  juicio y la respuesta del rival salen de la misma llamada `engine.analyse`.
  Hay una sola instancia de `Chess` por posición: la repetición necesita la historia.
- **Sin callejón sin salida.** Como el juicio es sobre la posición, puede que desde un
  punto ninguna jugada pase el 65 %: a la segunda parada seguida ahí se ofrece
  «Volver más atrás» (deshace también tu jugada anterior), nunca más allá del inicio.
- **Posiciones largas.** Con más de 10 piezas al empezar, tras 10 jugadas
  seguidas sin fallo se puede dar por buena.
- **Repetición.** Dominada si acabas sin volver atrás ni pedir pista; si no,
  vuelve a los 3 días. Con todos los básicos dominados, vuelven a empezar. Si hoy
  no toca ninguna, el botón adelanta el básico que antes iba a volver. Progreso
  en `localStorage` (`ajedrez.finish`), sin sincronizar.
- *Límite conocido*: el juicio es con profundidad 11; en finales muy largos puede
  no ver a tiempo que una jugada es mala.

## Favoritas

`src/favorites.ts` (sin DOM). En `localStorage` `ajedrez.favs`: id de partida ->
marca de tiempo, positiva si es favorita y negativa si se quitó en ese momento.
Al juntar dos dispositivos manda la marca de mayor valor absoluto (empate:
favorita) y las del futuro que llegan de la nube se recortan a la hora actual.

Van en los ajustes de la cuenta (`settings.favs`), sin cambios en el Worker. La
mezcla es por partida, como la de los logros vistos, y no depende de qué ajuste
es más reciente; marcar una no toca la fecha de los ajustes (si no, ganaría
también el tema de ese dispositivo). Se suben como mucho 150 entradas y 10 KB,
primero las favoritas. Una versión anterior de la app puede subir ajustes sin
`favs`: el dispositivo que las tenga las vuelve a subir.

El JSON exportado lleva `favorites: [ids]` y al importarlo se suman.

## Versión de PC

«PC» es `(min-width: 900px) and (min-height: 501px)` (`src/wide.ts`, la misma
consulta que en `style.css`). Fuera de ella no se crea nada de lo que sigue.

- La barra de pestañas se coloca a la izquierda con CSS. `body.side-full` (JS)
  dice si caben los nombres: desde 1200 px en el inicio y 1600 en una partida.
  Pulsar una sección durante una partida es como «‹ Inicio» y abrir la pestaña.
- Inicio (`src/mesa.ts`): un segundo `Board` con la partida a medias, el reto de
  hoy o el problema de práctica que toca. Mover ahí abre la pantalla de siempre
  y entrega la jugada a `onBoardMove`: el inicio no tiene reglas propias.
- Historial y «Últimas partidas» (`src/game-list.ts`): la lista a la izquierda y
  la partida elegida a la derecha.
- La partida de dos en un dispositivo se queda como en el móvil.

## Seguridad (repaso del 2026-12-22)

- **Salas**: una acción solo se guarda si cambió la sala (`changed`); si no, se
  reenvía el estado a quien la mandó (`resync`). Cada conexión tiene un freno
  (`MessageLimiter`: 30 mensajes seguidos y luego 3 por segundo) y hay una oferta
  de tablas por jugada. La alarma solo se reprograma para adelantarla. `/ws`
  exige que el origen sea la propia app, también en red local.
- **Cuentas**: lo delicado (añadir o quitar una llave, cambiar el código, borrar
  la cuenta) exige haber usado la llave en los últimos 10 minutos; si no, el
  servidor responde `confirm` y la app la pide (`POST /api/confirm`). Recuperar la
  cuenta cierra todas las sesiones. Quitar una llave cierra las demás, porque no
  se sabe cuál abrió esa llave.
- **Copia de partidas**: 256 KB por partida, 30 MB por cuenta, y no se admiten
  más copias si la base pasa de 400 MB (el plan gratis llega a 500), para que
  entrar y jugar sigan funcionando.
- **Límites**: `API_LIMIT` (200 por minuto e IP) para todo `/api/`, además de
  `AUTH_LIMIT`. En IPv6 se cuenta el bloque /64 (`ipKey`).
- **Cabeceras**: `public/_headers` (política de contenido, sin marcos). Un
  recurso externo nuevo (fuente, imagen, API) hay que añadirlo ahí. No entra en
  la lista del service worker porque Cloudflare no lo sirve.
- **Lo que queda**: en el plan gratis, quien insista puede agotar las
  peticiones diarias; frenarlo exige dominio propio (reglas de Cloudflare) o el
  plan de pago.

## Riesgos y compensaciones

- El motor *lite* es más débil que Stockfish completo, pero sigue siendo muy
  superior a cualquier humano aficionado; para analizar y para jugar sobra.
- El análisis por jugada (≈0,7 s) consume batería en el teléfono. Si molesta,
  se puede bajar la profundidad o analizar al terminar la partida.
- El modo sin conexión (service worker) solo funciona servido por HTTPS o en
  `localhost`. Para instalarla en el teléfono hay que publicarla en un hosting
  estático con HTTPS (GitHub Pages, Cloudflare Pages: gratis). Por `http://IP-del-PC`
  en la red local se puede **jugar**, pero no instalar.
