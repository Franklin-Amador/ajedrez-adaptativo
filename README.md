# Ajedrez Adaptativo

Ajedrez para PC y teléfono (PWA) contra una IA basada en Stockfish que guarda
cada partida con tiempos y evaluaciones, como base para que la IA aprenda tu
forma de jugar. Diseño y piezas originales.

Plan completo y fases siguientes: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Uso

```powershell
npm install
npm run dev        # http://localhost:5173 (y en la red local por tu IP)
npm test           # pruebas unitarias
npm run build      # genera dist/ para publicar
npm run preview    # sirve dist/ localmente
```

En el teléfono, en el mismo Wi-Fi, abre `http://<IP-del-PC>:5173`. Para
**instalarla** como app hace falta HTTPS: publica `dist/` en un hosting estático
(ver la arquitectura).

## Jugar contra otra persona (red local)

```powershell
npm run build
npm run serve      # muestra las direcciones: http://<IP-del-PC>:8787
```

1. Los dos abren `http://<IP-del-PC>:8787`, conectados al mismo Wi-Fi.
2. Uno elige **Nueva partida → Una persona → Crear sala** y pasa el código de
   6 caracteres; el otro lo escribe y pulsa **Unirse**.
3. La primera vez, Windows puede preguntar si Node.js puede usar redes
   privadas: hay que permitirlo para que el teléfono llegue al PC.

El PC tiene que estar encendido con el servidor arrancado. Las salas viven en
memoria: si se reinicia el servidor, las partidas en curso quedan como
abandonadas. Para desarrollar con recarga en caliente, deja `npm run serve`
corriendo y usa `npm run dev` (Vite redirige `/ws` al servidor).

## Jugar por internet (Cloudflare)

La misma app y las mismas salas, en Cloudflare Workers con un Durable Object
por sala (plan gratuito). Las salas se guardan en disco: sobreviven a
reinicios y se borran tras 24 h sin actividad.

```powershell
npm run cf:dev     # simula la nube en este PC: http://127.0.0.1:8788
npx wrangler login # una vez: autoriza a wrangler en tu cuenta de Cloudflare
npm run deploy     # compila y publica en https://ajedrez-adaptativo.<tu-subdominio>.workers.dev
```

Con HTTPS la app ya se puede **instalar** en el teléfono. En Android, usa
**Instalar la app** de la pestaña Jugar (sale cuando Chrome la da por
instalable) o, en el menú de Chrome, **Instalar app**: así queda como app de
verdad (en el cajón de apps y en Ajustes > Aplicaciones). "Añadir a pantalla
de inicio → Crear acceso directo" solo deja un acceso directo con el logo de
Chrome. Al mantener pulsado el icono hay atajos a "Contra la IA" y "Amigos".

**Actualizaciones:** basta con publicar. La app instalada carga la versión
nueva cada vez que se abre con conexión. Si se queda abierta en segundo plano,
al volver a ella (como mucho cada media hora) y cada hora pregunta si hay
versión nueva; si la hay, en el inicio sale "Hay una versión nueva ·
Actualizar" (nunca en mitad de una partida, que además se conserva al
recargar). Código en `src/update.ts`.
En iPhone se instala desde Safari: Compartir → Añadir a pantalla de inicio. Para invitar a
alguien, crea una sala y pulsa **Compartir enlace**: al abrirlo, entra directo
al diálogo con el código puesto.

**Reloj y revancha** (en red local y por internet): quien crea la sala elige
el reloj (sin reloj, bullet 1+0 y 2+1, blitz 3+2 a 5+3, o rápida 10+0 a 30+0). Manda el servidor: el reloj arranca con
la primera jugada de las blancas, suma el incremento al jugar y, si se te acaba
el tiempo, pierdes aunque no muevas (tablas si a tu rival solo le queda el rey,
o rey y una pieza menor). Al terminar, **Pedir revancha**: si los dos la
piden, la misma sala vuelve a empezar con los colores cambiados.

## Reloj contra la IA

En «Contra la IA» se elige un ritmo: bullet (1+0, 2+1), blitz (3+2, 5+3) o
rápida (10+5, 15+10), o sin reloj. Como en las salas, el reloj arranca tras la
primera jugada de las blancas, y se para con la app cerrada. La IA reparte su
tiempo como una persona: rápido en la apertura, en las jugadas forzadas y con
la partida decidida, más cuanto más opciones hay, y se apura cuando le queda
poco (`src/clock.ts`). La jugada la sigue marcando el nivel; solo cambia cuándo
la hace. A cualquiera de los dos se le puede acabar el tiempo.

## Dos en el mismo teléfono

En «Contra una persona» → «En este teléfono». Con el móvil en la mesa, las
piezas negras y el panel de arriba van girados para quien está enfrente. Si uno
ofrece tablas o quiere deshacer, la pregunta le sale al otro en su lado. Hay
una casilla para girar el tablero en cada turno, si preferís pasaros el
teléfono. Con nombres, reloj, 960, revancha y resumen de los dos; no cuenta
para tus estadísticas, logros ni la IA que te conoce, y no se sube a la nube.

## Ajedrez 960

Contra la IA y en salas con amigos: las piezas de atrás empiezan en una de
960 posiciones al azar (en salas la elige el servidor; la revancha empieza en
otra). Para enrocar se lleva el rey sobre su torre. Como chess.js no sabe
enrocar en 960, `shared/chess960.js` lleva los derechos de enroque aparte y
hace el enroque él mismo; lo usan la app y el servidor, y se comprueba con
recuentos de jugadas (perft) publicados. Stockfish juega 960 con
`UCI_Chess960`.

Abrir conexiones con las salas tiene un límite de 20 por minuto e IP en
Cloudflare, para que nadie pueda probar códigos de sala a lo bruto.

## Cuentas (opcionales)

Con una cuenta, las partidas terminadas, los logros vistos y la apariencia se
copian en la nube (Cloudflare D1) y se recuperan al iniciar sesión en otro
dispositivo o tras borrar la app. Sin cuenta todo funciona igual, en local.

- Sin contraseñas: se entra con una **llave de acceso** (passkey), que guarda
  el gestor de contraseñas del teléfono. El servidor solo tiene la parte
  pública de la llave.
- Al crear la cuenta se muestra un **código de recuperación** de un solo uso
  (se guarda solo su hash); al usarlo se cambia por uno nuevo.
- Sesión en una cookie `HttpOnly`/`Secure`/`SameSite=Lax`; en la base solo
  está el hash del token. Las peticiones que cambian algo exigen mismo origen
  y JSON, y las de acceso tienen un límite de intentos por IP.
- Las partidas que llegan de la nube se validan igual que un archivo importado.
- Desde la app se puede borrar la cuenta con todos sus datos.

Las llaves quedan ligadas al dominio: si el juego cambia de dirección, cada
persona entra una vez con su código de recuperación y crea una llave nueva.

Para probarlo en local (las llaves funcionan en `localhost`):

```powershell
npx wrangler d1 migrations apply ajedrez-cuentas --local
npm run cf:dev
```

La base `ajedrez-cuentas` ya existe en Cloudflare (su id está en
`wrangler.jsonc`; no es un secreto). Un cambio de esquema es un archivo nuevo en
`migrations/` que se aplica en local y, antes de publicar, en remoto:

```powershell
npx wrangler d1 migrations apply ajedrez-cuentas --remote
```

## IA que te conoce

En **Contra la IA** hay una casilla: **IA que te conoce**. Con tus partidas
analizadas calcula dónde sueles perder centipeones (por fase, por las amenazas
que tienes encima, por tipo de posición y por las aperturas que ya jugaste) y
cambia la jugada del nivel por otra que **vale lo mismo** (20 centipeones arriba
o abajo) y te deja donde sueles fallar. No juega más fuerte que el nivel: juega
más incómodo. Mira tus 1500 jugadas más recientes. Necesita 60 jugadas tuyas analizadas;
hasta entonces juega como la normal. En el historial se compara tu precisión
contra una y otra, para ver si de verdad te cuesta más.

## Pantalla de inicio

Barra de pestañas abajo, como una app: **Jugar** (continuar partida, contra la
IA, contra una persona), **Historial** (partidas, estadísticas detalladas
plegadas, importar y exportar), **Amigos** y **Tú** (tu perfil, logros,
apariencia y cuenta). Durante una partida la barra se oculta y se vuelve con
"‹ Inicio".

## Reto diario

Un mate al día, **el mismo para todos**, en la pestaña Jugar: una tira con la
semana (lunes a domingo), la racha y "Resolver: mate en N". Si algún amigo ya
lo resolvió, la tarjeta lo dice.

- **Los problemas** son 1500 mates en 1-4 de la
  [colección pública de Lichess](https://database.lichess.org/#puzzles)
  (dominio público, CC0), elegidos por popularidad y comprobados con chess.js.
  Están en `public/puzzles.json` (152 KB, 67 KB comprimidos) y funcionan sin
  conexión. El del día sale de la fecha local: días desde el 2026-12-15, módulo
  el número de problemas. Por eso el archivo **solo puede crecer añadiendo al
  final**; reordenarlo cambiaría el reto de todos.
- **Al resolver**: una jugada mala avisa y cuenta un intento; la pista marca la
  pieza que hay que mover y también cuenta. Vale cualquier mate en la última
  jugada, aunque no sea el de la solución. Rendirse enseña la solución animada.
- **Racha y logros**: la racha cuenta días resueltos seguidos (hoy, si ya está;
  si no, hasta ayer). Logros *Primer reto*, *Semana redonda* (7 seguidos) y
  *Un mes sin fallar* (30).
- **Con cuenta**: el resultado del día se guarda en el servidor (migración
  `0004_reto.sql`), así la racha se recupera en otro teléfono, y tus amigos
  ven si lo resolviste y en cuántos intentos. Solo eso: no la jugada.
- **Mates perdidos**: debajo del reto, las posiciones de tus partidas donde
  tenías mate y jugaste otra cosa. Aquí cada jugada la comprueba Stockfish
  (hay muchas formas de dar mate).
- **Llama de racha**: con 2 días seguidos o más, una llamita con el número sale
  junto a tu nombre en tu perfil, en la lista de amigos de los demás y en «Tus
  amigos hoy». Gris hasta 6 días, dorada desde 7, encendida desde 30. Se apaga
  si pasa un día entero sin resolverlo. El servidor guarda la racha de cada
  resultado (migración `0005_racha.sql`) para no recorrer el historial en cada
  consulta de amigos.
- **Práctica libre**: con el reto de hoy hecho, el botón de la tarjeta pasa a
  «Practicar más mates». Eliges mate en 1, 2, 3 o 4 y vas de más fácil a más
  difícil; cuenta los resueltos y los aciertos seguidos a la primera (sin fallo
  ni pista). Usa un lote aparte, `public/practice.json` (2000 problemas, 86 KB
  comprimidos), **sin ningún problema del reto**: si no, estarías resolviendo
  por adelantado los retos de los próximos años. El progreso se queda en el
  teléfono.

Para regenerar los problemas (el archivo de Lichess pesa 311 MB y no va en el
repositorio):

```
zstd -dc lichess_db_puzzle.csv.zst | node scripts/make_puzzles.mjs > public/puzzles.json
zstd -dc lichess_db_puzzle.csv.zst | node scripts/make_puzzles.mjs --practica > public/practice.json
```

## Perfil y amigos

En las pestañas **Tú** y **Amigos**:

- **Perfil**: avatar, banner, nombre, estadísticas y logros. Hay 8 avatares
  (emblemas que mezclan una pieza con otra cosa, `src/avatars.ts`: 4 libres y
  4 por logro) y 8 banners (`src/banners.ts`: 3 libres y 5 por logro), todos
  dibujados por código. La elección viaja con la apariencia en la cuenta.
- **Amigos** (con cuenta): añadir por nombre de usuario exacto, aceptar,
  rechazar, eliminar y bloquear; ver quién está en línea y el perfil público de
  cada amigo; **invitar a una partida**: se crea una sala y el amigo recibe un
  aviso con el que entra directamente.
- Lo que un amigo ve de ti es solo el perfil público: nombre, avatar, banner, resumen
  de resultados (partidas, G/T/P, precisión) y logros. Nunca tus partidas.
  Quien no es tu amigo no ve nada. Un bloqueado no puede enviarte solicitudes
  ni invitarte, y no se le dice que está bloqueado.
- En línea e invitaciones funcionan por consulta periódica mientras la app está
  abierta (cada 30 s, o 10 s con la lista abierta); por eso un aviso puede
  tardar unos segundos. El porqué, en `docs/ARQUITECTURA.md`.

- **Avisos de invitación con la app cerrada**: se activan en Amigos, por
  dispositivo. El aviso viaja vacío y el teléfono pregunta quién invita, así el
  servicio de avisos no ve nombres. En iPhone hace falta la app instalada.
  Necesitan el secreto `VAPID_KEY` (`node scripts/vapid.mjs --dev` lo crea para
  las pruebas en local); sin él, la app no los ofrece.

Las tablas nuevas están en `migrations/0002_perfiles_amigos.sql` (y el avatar,
en `0003_avatar.sql`).

## Estado

- Partida contra la IA, 8 niveles, juegas con blancas, negras o al azar.
- Tablero táctil: tocar-tocar o arrastrar; coronación con elección de pieza.
- Registro por jugada en IndexedDB: tiempo, evaluación antes/después y mejor
  jugada. La partida se reanuda si se cierra la app.
- Historial con estadísticas y exportación a JSON/PGN.
- Análisis: marcas de calidad, resumen final con explicación de errores y repaso.
- Partidas contra personas en red local o por internet, con reconexión, tablas,
  enlaces de invitación, reloj opcional y revancha.
- Dos personas en el mismo teléfono, cada una con su panel, sin conexión ni cuenta.
- IA que te conoce: elige jugadas igual de buenas que te llevan a tus puntos débiles.
- Funciona sin conexión contra la IA (PWA instalable) e importa historiales.
- 38 logros (7 de ajedrez 960); 16 tableros y 16 juegos de piezas, algunos desbloqueables.
- Animaciones, sonidos sintetizados (se pueden silenciar) y confeti.
- Cuentas opcionales con llave de acceso y copia en la nube.
- Perfil con avatares y banners desbloqueables, y amigos: en línea, invitar a jugar y bloquear.
- Reto diario: un mate al día igual para todos, racha, amigos y tus mates perdidos.
- Reloj también contra la IA (bullet, blitz y rápida) y ajedrez 960 contra la IA y en salas.

Qué falta y cómo seguir: [`docs/ESTADO.md`](docs/ESTADO.md).

## Estructura

```
src/
  main.ts      interfaz y flujo de pantallas
  game.ts      partida: turnos, reloj, análisis y guardado
  clock.ts     ritmos, tiempo restante y cuánto tarda la IA
  engine.ts    Stockfish WASM en un Web Worker (UCI)
  board.ts     tablero SVG con entrada táctil
  pieces.ts    piezas originales en SVG
  storage.ts   IndexedDB y exportación
  stats.ts     resumen del jugador
  score.ts     evaluaciones y clasificación de jugadas
  review.ts    resumen de la partida y consejos
  tactics.ts   por qué una jugada fue un error (patrones tácticos)
  local.ts     partida de dos en el mismo teléfono
  local-view.ts  sus dos paneles, uno a cada lado del tablero
  online.ts    partida contra una persona (cliente WebSocket, reloj y revancha)
  exploit.ts   IA que te conoce: perfil de tus errores y elección de jugada
  importer.ts  validación de partidas importadas (y de las que bajan de la nube)
  achievements.ts  logros calculados a partir del historial
  themes.ts    tableros y juegos de piezas
  textures.ts  texturas de madera y piedra dibujadas por código
  sound.ts     sonidos con Web Audio
  celebrate.ts confeti
  account.ts   cuenta (llaves de acceso) y sincronización
  banners.ts   banners del perfil (SVG por código)
  avatars.ts   avatares del perfil: emblemas (SVG por código)
  push.ts      activar los avisos de invitación en este dispositivo
  friends.ts   amigos: API y consulta periódica (presencia e invitaciones)
  puzzle.ts    problemas de mate: comprobar jugadas, pista y mates perdidos
  daily.ts     reto diario: fecha, resultados guardados, racha y semana
  practice.ts  práctica libre: orden, progreso y aciertos seguidos
  update.ts    aviso de versión nueva
server/
  rooms.js     salas: lógica pura, valida jugadas con chess.js (y 960)
shared/
  chess960.js  ajedrez 960: posiciones de salida y enroque (app y servidor)
  server.js    HTTP + WebSocket para la red local
worker/
  index.js     Worker + Durable Object para jugar por internet
  accounts.js  API de cuentas y sincronización (/api/*)
  push.js      avisos de invitación con la app cerrada (Web Push con VAPID)
  social.js    API de perfil público, amigos, bloqueos, invitaciones y reto diario
migrations/    esquema de la base D1 (cuentas; perfiles y amigos; reto diario)
tests/api-helpers.js  D1 sobre node:sqlite y autenticador simulado para las pruebas de /api
wrangler.jsonc configuración de Cloudflare
public/
  engine/      Stockfish 19 lite single-thread (GPLv3)
  sw.js        service worker (sin conexión)
  puzzles.json problemas del reto diario (Lichess, CC0)
  practice.json problemas de la práctica libre, ninguno del reto
scripts/make_icons.py   genera los iconos PNG
scripts/make_puzzles.mjs  elige los problemas del reto desde el CSV de Lichess
```

## Licencia

GPL-3.0-or-later (texto completo en [LICENSE](LICENSE)), por incluir Stockfish.

`public/engine/` contiene una compilación sin modificar de
[Stockfish.js 19](https://github.com/nmrugg/stockfish.js) (GPLv3), basada en
[Stockfish](https://github.com/official-stockfish/Stockfish) de T. Romstad,
M. Costalba, J. Kiiski, G. Linscott y colaboradores. Su código fuente está en
esos repositorios. El diseño, las piezas y el resto del código son propios.

`public/puzzles.json` y `public/practice.json` son problemas de la
[base de datos de problemas de Lichess](https://database.lichess.org/#puzzles),
publicada como dominio público (CC0); la app lo indica bajo cada problema.
