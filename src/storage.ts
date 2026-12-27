// Registro de partidas en IndexedDB (queda en el dispositivo, funciona sin
// conexión). Cada jugada se guarda al momento, así una partida no se pierde
// si el sistema cierra la PWA en el teléfono.

import { isFav, loadFavs } from './favorites';
import type { GameRecord } from './types';

const DB_NAME = 'ajedrez-adaptativo';
const STORE = 'games';

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
      store.createIndex('startedAt', 'startedAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(d.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export function saveGame(g: GameRecord): Promise<IDBValidKey> {
  // structuredClone evita guardar referencias vivas que luego mutamos.
  return tx('readwrite', (s) => s.put(structuredClone(g)));
}

export function getGame(id: string): Promise<GameRecord | undefined> {
  return tx('readonly', (s) => s.get(id));
}

export async function allGames(): Promise<GameRecord[]> {
  const games = await tx<GameRecord[]>('readonly', (s) => s.getAll());
  return games.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function deleteGame(id: string): Promise<undefined> {
  return tx('readwrite', (s) => s.delete(id));
}

/**
 * Partidas que no llegaron a empezar (sin jugadas ni resultado) y se pueden
 * borrar. `keep`: las que siguen en uso.
 */
export function emptyGames(games: GameRecord[], keep: (string | null | undefined)[]): string[] {
  return games.filter((g) => g.moves.length === 0 && g.result === '*' && !keep.includes(g.id)).map((g) => g.id);
}

/** Descarga un archivo generado en el navegador. */
export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** El contenido del archivo exportado: las partidas y cuáles son favoritas. */
export function exportData(games: GameRecord[]): string {
  const favs = loadFavs();
  const favorites = games.filter((g) => isFav(g.id, favs)).map((g) => g.id);
  return JSON.stringify({ exportedAt: new Date().toISOString(), favorites, games }, null, 2);
}

export async function exportJson() {
  const games = await allGames();
  const stamp = new Date().toISOString().slice(0, 10);
  download(`partidas-${stamp}.json`, exportData(games), 'application/json');
}

export async function exportPgn() {
  const games = await allGames();
  const stamp = new Date().toISOString().slice(0, 10);
  download(`partidas-${stamp}.pgn`, games.map((g) => g.pgn).join('\n\n') + '\n', 'application/x-chess-pgn');
}

/** Guarda partidas importadas; las que ya existen (mismo id) no se tocan. */
export async function importGames(games: GameRecord[]): Promise<{ added: number; duplicates: number }> {
  const existing = new Set((await allGames()).map((g) => g.id));
  let added = 0;
  for (const g of games) {
    if (existing.has(g.id)) continue;
    await saveGame(g);
    existing.add(g.id);
    added++;
  }
  return { added, duplicates: games.length - added };
}
