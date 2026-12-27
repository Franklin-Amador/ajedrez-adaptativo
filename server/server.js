// Servidor para jugar entre personas en la red local.
//   npm run build && npm run serve
// Sirve la app compilada (dist/) y los WebSockets (/ws) en el mismo puerto,
// así en el teléfono basta con abrir http://<IP-del-PC>:8787.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { MessageLimiter, RoomManager, applyMessage } from './rooms.js';

const PORT = Number(process.env.PORT ?? 8787);
const DIST = resolve(fileURLToPath(new URL('../dist', import.meta.url)));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

// --- Archivos estáticos -------------------------------------------------------

async function serveStatic(req, res) {
  const url = new URL(req.url ?? '/', 'http://x');
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(DIST, path));
  // Nada fuera de dist/ (evita "../../" en la ruta).
  if (file !== DIST && !file.startsWith(DIST + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('no es un archivo');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      // Los recursos con hash no cambian; index.html y sw.js sí.
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(body);
  } catch {
    if (path === '/index.html') {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Falta compilar la app: ejecuta "npm run build" y vuelve a arrancar el servidor.');
    } else {
      res.writeHead(404).end();
    }
  }
}

const http = createServer((req, res) => {
  serveStatic(req, res).catch(() => res.writeHead(500).end());
});

// --- WebSockets ---------------------------------------------------------------

const rooms = new RoomManager();
/** Conexiones por sala: código -> { w?: WebSocket, b?: WebSocket } */
const sockets = new Map();
const wss = new WebSocketServer({ noServer: true, path: '/ws', maxPayload: 4096 });

/** Solo páginas servidas desde aquí: otra web abierta en el navegador no puede crear salas. */
function sameOrigin(req) {
  try {
    return new URL(req.headers.origin ?? '').host === req.headers.host;
  } catch {
    return false;
  }
}

http.on('upgrade', (req, socket, head) => {
  if (!wss.shouldHandle(req) || !sameOrigin(req)) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

function send(ws, msg) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(room) {
  const state = rooms.publicState(room);
  const conns = sockets.get(room.code) ?? {};
  send(conns.w, { t: 'state', state });
  send(conns.b, { t: 'state', state });
}

function attach(ws, room, color) {
  const conns = sockets.get(room.code) ?? {};
  // Si ese jugador ya tenía otra conexión abierta (otra pestaña), se cierra.
  if (conns[color] && conns[color] !== ws) {
    conns[color].seat = null; // ya no habla por ese jugador
    conns[color].close(4000, 'Conectado desde otro sitio');
  }
  conns[color] = ws;
  sockets.set(room.code, conns);
  ws.seat = { room, color };
}

function detach(ws) {
  const seat = ws.seat;
  if (!seat) return;
  ws.seat = null;
  const conns = sockets.get(seat.room.code);
  if (conns?.[seat.color] === ws) {
    delete conns[seat.color];
    rooms.disconnect(seat.room, seat.color);
    broadcast(seat.room);
  }
}

/** Sala cerrada antes de empezar: se avisa al otro jugador y se cortan las conexiones. */
function closeRoom(leaver, room, notice) {
  for (const ws of Object.values(sockets.get(room.code) ?? {})) {
    ws.seat = null;
    if (ws === leaver) continue;
    send(ws, notice);
    ws.close(1000, 'Sala cerrada');
  }
  sockets.delete(room.code);
}

/** Revancha: las conexiones cambian de color y se les avisa. */
function swapColors(room) {
  const conns = sockets.get(room.code) ?? {};
  const swapped = { w: conns.b, b: conns.w };
  for (const color of ['w', 'b']) {
    const ws = swapped[color];
    if (!ws) continue;
    ws.seat = { room, color };
    send(ws, { t: 'rematch', color, gameNo: room.gameNo });
  }
  sockets.set(room.code, Object.fromEntries(Object.entries(swapped).filter(([, ws]) => ws)));
}

// Relojes: cada medio segundo se mira si a alguien se le acabó el tiempo.
const clocks = setInterval(() => {
  for (const room of rooms.rooms.values()) if (rooms.checkTime(room)) broadcast(room);
}, 500);

wss.on('connection', (ws) => {
  ws.isAlive = true;
  const limiter = new MessageLimiter();
  ws.on('pong', () => (ws.isAlive = true));
  ws.on('error', () => undefined);
  ws.on('close', () => detach(ws));

  ws.on('message', (data) => {
    try {
      onMessage(ws, String(data), limiter);
    } catch (e) {
      // Un mensaje raro no puede tumbar las partidas de los demás.
      console.error('mensaje', e);
      ws.close(1011, 'Error del servidor');
    }
  });
});

function onMessage(ws, text, limiter) {
  if (!limiter.allow()) return ws.close(1008, 'Demasiados mensajes');
  if (text === 'ping') return ws.send('pong'); // latido del cliente
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return send(ws, { t: 'error', msg: 'Mensaje no válido.' });
  }
  if (msg?.t === 'create' || msg?.t === 'join' || msg?.t === 'rejoin') detach(ws);
  const r = applyMessage(rooms, ws.seat, msg);
  if (r.closed) return closeRoom(ws, r.closed, r.notice);
  if (r.leave) return detach(ws);
  if (r.error) send(ws, { t: 'error', msg: r.error, fatal: r.fatal });
  if (r.seat) {
    attach(ws, r.seat.room, r.seat.color);
    send(ws, r.joined);
  }
  if (r.restarted) swapColors(ws.seat.room);
  if (r.changed) broadcast(r.changed);
  else if (r.resync) send(ws, { t: 'state', state: rooms.publicState(r.resync) });
}

// Latido: cierra conexiones muertas (Wi-Fi caído, teléfono bloqueado...).
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  for (const code of [...sockets.keys()]) if (!rooms.rooms.has(code)) sockets.delete(code);
  rooms.sweep();
}, 30_000);
wss.on('close', () => {
  clearInterval(heartbeat);
  clearInterval(clocks);
});

http.listen(PORT, () => {
  console.log(`Servidor de ajedrez en el puerto ${PORT}`);
  console.log(`  En este PC:        http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  En tu red local:   http://${a.address}:${PORT}`);
    }
  }
});
