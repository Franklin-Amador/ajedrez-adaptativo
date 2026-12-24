// Partidas favoritas. En localStorage se guarda id -> marca de tiempo:
// positiva es favorita; negativa, quitada en ese momento (así, al juntar dos
// dispositivos, una quitada no vuelve a aparecer). Sin DOM.

/** id de partida -> cuándo se marcó (+) o se quitó (−). */
export type Favs = Record<string, number>;

const KEY = 'ajedrez.favs';
/** Lo que se sube a la nube: los ajustes tienen 16 KB en total. */
export const SYNC_MAX_ENTRIES = 150;
export const SYNC_MAX_BYTES = 10 * 1024;

/**
 * Lo que haya de válido en un guardado (o en lo que llega de la nube). Con
 * `now`, las marcas del futuro (un reloj mal puesto) se recortan a esa hora.
 */
export function cleanFavs(raw: unknown, now?: number): Favs {
  const out: Favs = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw)) {
    if (!id || id.length > 64 || id === '__proto__' || typeof v !== 'number' || !Number.isSafeInteger(v) || v === 0) continue;
    out[id] = now === undefined ? v : Math.sign(v) * Math.min(Math.abs(v), now);
  }
  return out;
}

export function loadFavs(): Favs {
  try {
    return cleanFavs(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

export function saveFavs(favs: Favs) {
  localStorage.setItem(KEY, JSON.stringify(favs));
}

export const isFav = (id: string, favs: Favs = loadFavs()) => (favs[id] ?? 0) > 0;

/** La marca nueva siempre gana a la anterior, aunque sea del mismo milisegundo. */
const stamp = (prev: number | undefined, now: number) => Math.max(now, Math.abs(prev ?? 0) + 1);

/** Marca o quita; devuelve si ha quedado como favorita. */
export function toggleFav(id: string, now = Date.now()): boolean {
  const favs = loadFavs();
  const on = !isFav(id, favs);
  favs[id] = (on ? 1 : -1) * stamp(favs[id], now);
  saveFavs(favs);
  return on;
}

/** Marca varias (al importar un archivo); las que ya lo eran no se tocan. */
export function addFavs(ids: string[], now = Date.now()) {
  const favs = loadFavs();
  for (const id of ids) if (!isFav(id, favs)) favs[id] = stamp(favs[id], now);
  saveFavs(favs);
}

/** Junta dos guardados: por cada partida manda lo último; si empatan, favorita. */
export function mergeFavs(a: Favs, b: Favs): Favs {
  const out: Favs = { ...a };
  for (const [id, v] of Object.entries(b)) {
    const cur = out[id];
    if (cur === undefined || Math.abs(v) > Math.abs(cur) || (Math.abs(v) === Math.abs(cur) && v > 0)) out[id] = v;
  }
  return out;
}

/** Lo que cabe subir: primero las favoritas y luego las quitadas, de la más reciente a la más antigua. */
export function favsForSync(favs: Favs): Favs {
  const sorted = Object.entries(favs).sort(
    ([i, a], [j, b]) => Number(b > 0) - Number(a > 0) || Math.abs(b) - Math.abs(a) || i.localeCompare(j),
  );
  const out: Favs = {};
  let bytes = 2; // las llaves del objeto
  for (const [id, v] of sorted.slice(0, SYNC_MAX_ENTRIES)) {
    bytes += new TextEncoder().encode(JSON.stringify(id)).length + String(v).length + 2; // ':' y ','
    if (bytes > SYNC_MAX_BYTES) break;
    out[id] = v;
  }
  return out;
}

export const sameFavs = (a: Favs, b: Favs) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, v]) => b[id] === v);
