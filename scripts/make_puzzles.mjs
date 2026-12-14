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
//
// Lote de práctica libre, sin ningún problema del reto (para no adelantar retos):
//
//   zstd -dc lichess_db_puzzle.csv.zst | node scripts/make_puzzles.mjs --practica > public/practice.json
//
// Sigue la misma muestra saltándose los de public/puzzles.json, y ordena por
// longitud y dificultad: la práctica avanza de más fácil a más difícil.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';

/** Cuántos de cada: sobre todo mates en 2 y 3; pocos en 1 (muy fáciles) y en 4 (largos). */
const PRACTICE = process.argv.includes('--practica');
const QUOTA = PRACTICE ? { 1: 300, 2: 700, 3: 600, 4: 400 } : { 1: 150, 2: 675, 3: 450, 4: 225 };
/** En la práctica, nunca un problema del reto. */
const SKIP = new Set(
  PRACTICE ? JSON.parse(readFileSync(new URL('../public/puzzles.json', import.meta.url), 'utf8')).map((r) => r[0]) : [],
);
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
    if (SKIP.has(p.id)) continue;
    const row = build(p, Number(mate));
    if (!row) continue;
    chosen.push(row);
    taken++;
  }
  console.error(`mate en ${mate}: ${pool.length} candidatos, ${taken} elegidos`);
}

if (PRACTICE) {
  // Por longitud (las jugadas de la solución) y de más fácil a más difícil.
  const len = (r) => r[3].split(' ').length;
  chosen.sort((a, b) => len(a) - len(b) || a[4] - b[4] || a[0].localeCompare(b[0]));
} else {
  // Orden fijo y mezclado: así se alternan longitudes y dificultades.
  chosen.sort((a, b) => hash(`orden:${a[0]}`).localeCompare(hash(`orden:${b[0]}`)));
}
process.stdout.write(`[\n${chosen.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
console.error(`${read} problemas leídos, ${chosen.length} escritos`);
