import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addFavs, cleanFavs, favsForSync, isFav, loadFavs, mergeFavs, sameFavs, saveFavs, toggleFav,
  SYNC_MAX_BYTES, SYNC_MAX_ENTRIES, type Favs,
} from '../src/favorites';
import { parseImport } from '../src/importer';
import { exportData } from '../src/storage';
import type { GameRecord } from '../src/types';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
});

describe('favoritas guardadas', () => {
  it('aguanta un guardado roto o con cosas raras', () => {
    for (const bad of ['no es json', 'null', '[1,2]', '"hola"', '7']) {
      store.set('ajedrez.favs', bad);
      expect(loadFavs()).toEqual({});
    }
    store.set('ajedrez.favs', '{"a":5,"b":"5","c":0,"d":1.5,"e":-3,"":4,"__proto__":9,"f":null}');
    expect(loadFavs()).toEqual({ a: 5, e: -3 });
  });

  it('marca y quita, y la marca nueva siempre gana', () => {
    expect(toggleFav('g1', 1000)).toBe(true);
    expect(isFav('g1')).toBe(true);
    expect(toggleFav('g1', 1000)).toBe(false); // en el mismo milisegundo
    expect(isFav('g1')).toBe(false);
    expect(loadFavs().g1).toBe(-1001);
    expect(toggleFav('g1', 5000)).toBe(true);
    expect(loadFavs().g1).toBe(5000);
  });

  it('mezcla en los dos sentidos: manda lo último y, si empatan, favorita', () => {
    const a: Favs = { x: 10, y: -30, z: 5, solo: 1 };
    const b: Favs = { x: -20, y: 25, z: -5, otra: -2 };
    const want = { x: -20, y: -30, z: 5, solo: 1, otra: -2 };
    expect(mergeFavs(a, b)).toEqual(want);
    expect(mergeFavs(b, a)).toEqual(want);
  });

  it('recorta las marcas del futuro', () => {
    expect(cleanFavs({ a: 9999, b: -9999, c: 5 }, 100)).toEqual({ a: 100, b: -100, c: 5 });
  });

  it('sube como mucho 150 entradas, las favoritas antes que las quitadas y las recientes primero', () => {
    const many: Favs = {};
    for (let i = 1; i <= 100; i++) many[`fav-${i}`] = i;
    for (let i = 1; i <= 100; i++) many[`no-${i}`] = -(1000 + i);
    const out = favsForSync(many);
    const ids = Object.keys(out);
    expect(ids).toHaveLength(SYNC_MAX_ENTRIES);
    expect(ids.filter((i) => i.startsWith('fav-'))).toHaveLength(100);
    expect(out['no-100']).toBeDefined();
    expect(out['no-50']).toBeUndefined();
  });

  it('no pasa de 10 KB aunque los ids sean largos', () => {
    const many: Favs = {};
    for (let i = 0; i < 150; i++) many[`${i}`.padStart(64, 'ñ')] = 1_700_000_000_000 + i;
    const out = favsForSync(many);
    expect(new TextEncoder().encode(JSON.stringify(out)).length).toBeLessThanOrEqual(SYNC_MAX_BYTES);
    expect(Object.keys(out).length).toBeGreaterThan(50);
    expect(out[`${149}`.padStart(64, 'ñ')]).toBeDefined();
  });

  it('compara dos guardados', () => {
    expect(sameFavs({ a: 1 }, { a: 1 })).toBe(true);
    expect(sameFavs({ a: 1 }, { a: -1 })).toBe(false);
    expect(sameFavs({ a: 1 }, {})).toBe(false);
  });

  it('añadir al importar no toca las que ya lo eran y recupera las quitadas', () => {
    saveFavs({ a: 50, b: -60 });
    addFavs(['a', 'b', 'c'], 100);
    expect(loadFavs()).toEqual({ a: 50, b: 100, c: 100 });
  });
});

describe('exportar e importar favoritas', () => {
  const game = (id: string): GameRecord => ({
    id, schema: 1, startedAt: '2026-12-01T10:00:00.000Z', mode: 'vs-ai', playerColor: 'w', aiLevel: 2,
    result: '0-1', termination: 'resign', pgn: '', moves: [],
  });

  it('el archivo dice cuáles son favoritas y al leerlo se recuperan', () => {
    saveFavs({ g2: 5, g3: -6, 'no-existe': 7 });
    const text = exportData([game('g1'), game('g2'), game('g3')]);
    expect(JSON.parse(text).favorites).toEqual(['g2']);
    const read = parseImport(text);
    expect(read.games).toHaveLength(3);
    expect(read.favorites).toEqual(['g2']);
  });

  it('un archivo sin ese campo se lee como antes, y solo valen ids de sus partidas', () => {
    expect(parseImport(JSON.stringify({ games: [game('g1')] })).favorites).toEqual([]);
    expect(parseImport(JSON.stringify([game('g1')])).favorites).toEqual([]);
    expect(parseImport(JSON.stringify({ games: [game('g1')], favorites: 'g1' })).favorites).toEqual([]);
    expect(parseImport(JSON.stringify({ games: [game('g1')], favorites: ['otra', 3, 'g1'] })).favorites).toEqual(['g1']);
  });
});
