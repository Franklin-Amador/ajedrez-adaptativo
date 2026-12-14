// Saca los problemas del reto diario de la colección de Lichess (CC0):
//
//   zstd -dc lichess_db_puzzle.csv.zst | node scripts/make_puzzles.mjs > public/puzzles.json
//
// Descarga: https://database.lichess.org/#puzzles (unos 300 MB; no va al repositorio).
// Elige mates en 1 a 4 bien valorados y muy jugados, los comprueba con
// chess.js y los mezcla en un orden fijo. El orden importa: el reto del día N
// es la fila N (src/daily.ts), así que al regenerar con más problemas hay que
// AÑADIR por el final, nunca reordenar los que ya se publicaron.
//
// Cada fila: [id, FEN que se enseña, última jugada del rival, solución UCI, dificultad].

import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';

/** Cuántos de cada: sobre todo mates en 2 y 3; pocos en 1 (muy fáciles) y en 4 (largos). */
const QUOTA = { 1: 150, 2: 675, 3: 450, 4: 225 };
const MIN_POPULARITY = 90; // de -100 a 100
const MIN_PLAYS = 1000;
const MAX_DEVIATION = 80;
const RATING = { min: 600, max: 2300 };

const hash = (s) => createHash('sha1').update(s).digest('hex');
const buckets = { 1: [], 2: [], 3: [], 4: [] };
let header = null;
let read = 0;

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (!header) {
    header = line.split(',');
    continue;
  }
  read++;
  const f = line.split(',');
  const row = Object.fromEntries(header.map((h, i) => [h, f[i]]));
  const mate = /\bmateIn([1-4])\b/.exec(row.Themes)?.[1];
  if (!mate) continue;
  const rating = Number(row.Rating);
  if (Number(row.Popularity) < MIN_POPULARITY || Number(row.NbPlays) < MIN_PLAYS) continue;
  if (Number(row.RatingDeviation) > MAX_DEVIATION || rating < RATING.min || rating > RATING.max) continue;
  buckets[mate].push({ id: row.PuzzleId, fen: row.FEN, moves: row.Moves, rating, key: hash(row.PuzzleId) });
}

/** La posición que se enseña y la solución; null si algo no cuadra. */
function build(p, mate) {
  const moves = p.moves.split(' ');
  if (moves.length !== mate * 2) return null; // jugada del rival + 2N-1
  const c = new Chess(p.fen);
  const play = (u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  try {
    play(moves[0]);
    const fen = c.fen();
    for (const u of moves.slice(1)) play(u);
    if (!c.isCheckmate()) return null;
    return [p.id, fen, moves[0], moves.slice(1).join(' '), p.rating];
  } catch {
    return null;
  }
}

const chosen = [];
for (const [mate, quota] of Object.entries(QUOTA)) {
  // Muestra fija (por huella del id), repartida por toda la dificultad.
  const pool = buckets[mate].sort((a, b) => a.key.localeCompare(b.key));
  let taken = 0;
  for (const p of pool) {
    if (taken === quota) break;
    const row = build(p, Number(mate));
    if (!row) continue;
    chosen.push(row);
    taken++;
  }
  console.error(`mate en ${mate}: ${pool.length} candidatos, ${taken} elegidos`);
}

// Orden fijo y mezclado: así se alternan longitudes y dificultades.
chosen.sort((a, b) => hash(`orden:${a[0]}`).localeCompare(hash(`orden:${b[0]}`)));
process.stdout.write(`[\n${chosen.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
console.error(`${read} problemas leídos, ${chosen.length} escritos`);
