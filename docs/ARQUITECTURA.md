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

**2b. IA que explota el perfil (la parte interesante)**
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
dispositivo, pero sin marcas en vivo (serían una ayuda injusta). Falta: reloj,
revancha y emparejamiento.

**Estado (3b publicada el 2026-12-10 en https://ajedrez-adaptativo.joelamador55.workers.dev):** `worker/index.js` enruta
`/ws?room=CÓDIGO` al Durable Object de esa sala (`idFromName`), que usa la
API de hibernación de WebSockets (no cuesta mientras nadie juega) y guarda la
sala en su almacenamiento SQLite tras cada cambio. Ambos servidores comparten
`applyMessage` de `server/rooms.js`. Códigos de 6 caracteres (≈10⁹
combinaciones) y cada conexión solo puede tocar la sala de su URL. Latido
`ping`/`pong` de texto, respondido por Cloudflare sin despertar la sala.
Pendiente: límite de intentos por IP, reloj, revancha y emparejamiento.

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

## Perfil y amigos (2026-12-13, aún sin publicar)

**Perfil público.** El dispositivo calcula su resumen (partidas terminadas,
G/T/P, precisión, logros conseguidos y banner) y lo publica en `profiles` al
sincronizar, solo si cambió (`ajedrez.profileRev`). El servidor valida tipos,
rangos, ids de logros conocidos y que un banner bloqueado venga con su logro.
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
salir de la sala antes la retira.

**Presencia y avisos: consulta periódica, no WebSocket.** `POST
/api/friends/poll` hace de latido y devuelve amigos (con en línea), solicitudes,
bloqueados e invitaciones. La app lo llama cada 30 s mientras está a la vista
(10 s con la lista abierta o esperando a un invitado) y deja de llamar en
segundo plano; "en línea" = consulta en los últimos 2 min. La presencia se
escribe como mucho cada 50 s (`ON CONFLICT ... WHERE`), así una app abierta
cuesta ~120 peticiones y ~70 escrituras D1 por hora. Con el plan gratuito
(100 000 peticiones y 100 000 escrituras al día) da para cientos de horas de
app abierta al día, de sobra para este juego.

Alternativa descartada por ahora: un Durable Object de presencia con
WebSockets hibernados. Avisos instantáneos, pero es otro servicio que mantener
(reconexión, reparto a los amigos de cada uno, un objeto global o por usuario)
y cada mensaje cuenta como petición. Si las invitaciones lentas molestan, el
siguiente paso barato es acortar el intervalo mientras se espera; el DO vale la
pena si algún día hay chat o emparejamiento en vivo.

## Riesgos y compensaciones

- El motor *lite* es más débil que Stockfish completo, pero sigue siendo muy
  superior a cualquier humano aficionado; para analizar y para jugar sobra.
- El análisis por jugada (≈0,7 s) consume batería en el teléfono. Si molesta,
  se puede bajar la profundidad o analizar al terminar la partida.
- El modo sin conexión (service worker) solo funciona servido por HTTPS o en
  `localhost`. Para instalarla en el teléfono hay que publicarla en un hosting
  estático con HTTPS (GitHub Pages, Cloudflare Pages: gratis). Por `http://IP-del-PC`
  en la red local se puede **jugar**, pero no instalar.
