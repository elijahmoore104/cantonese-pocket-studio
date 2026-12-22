// On-demand Traditional stroke provider backed by IndexedDB + SW CacheStorage.

import { extractHanziChars } from '../schema/tones.js';
import {
  clearStore,
  getRecord,
  openDb,
  putRecord,
} from '../storage/idb.js';
import { IDB_STORES } from '../storage/keys.js';

export const DEFAULT_STROKE_CDN = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1';
export const STROKE_CACHE_NAME = 'canto-studio-strokes-v1';

export class StrokeOfflineError extends Error {
  constructor(char) {
    super(`Offline — stroke data for "${char}" is not cached yet.`);
    this.name = 'StrokeOfflineError';
    this.char = char;
  }
}

export function isValidStrokePayload(data) {
  return Boolean(
    data &&
    Array.isArray(data.strokes) &&
    Array.isArray(data.medians) &&
    data.strokes.length > 0 &&
    data.strokes.length === data.medians.length,
  );
}

function singleChar(input) {
  const chars = Array.from(String(input ?? '').trim());
  return chars.length === 1 ? chars[0] : '';
}

export function createHanziStrokeProvider({
  baseUrl = DEFAULT_STROKE_CDN,
  openDatabase = openDb,
  fetchImpl = globalThis.fetch,
  cacheStorage = globalThis.caches,
} = {}) {
  // Keeps 404 glyphs in memory per session without polluting persistent IndexedDB.
  const memCache = new Map();
  const cleanBase = String(baseUrl || DEFAULT_STROKE_CDN).replace(/\/+$/, '');

  async function readFromIdb(char) {
    let db;
    try {
      db = await openDatabase();
      return await getRecord(db, IDB_STORES.STROKES, char);
    } catch {
      return null;
    } finally {
      if (db && typeof db.close === 'function') db.close();
    }
  }

  async function writeToIdb(record) {
    let db;
    try {
      db = await openDatabase();
      await putRecord(db, IDB_STORES.STROKES, record);
    } catch {
      // Best-effort cache write so private/incognito modes still animate.
    } finally {
      if (db && typeof db.close === 'function') db.close();
    }
  }

  async function getCharStrokes(rawChar) {
    const char = singleChar(rawChar);
    if (!char) return null;

    if (memCache.has(char)) {
      const hit = memCache.get(char);
      return hit ? { ...hit, fromCache: true } : null;
    }

    const stored = await readFromIdb(char);
    if (isValidStrokePayload(stored)) {
      memCache.set(char, stored);
      return { ...stored, fromCache: true };
    }

    if (typeof fetchImpl !== 'function') {
      throw new StrokeOfflineError(char);
    }

    const url = `${cleanBase}/${encodeURIComponent(char)}.json`;
    let res;
    try {
      res = await fetchImpl(url);
    } catch {
      throw new StrokeOfflineError(char);
    }

    if (res && res.status === 404) {
      memCache.set(char, null);
      return null;
    }
    if (!res || !res.ok) {
      throw new StrokeOfflineError(char);
    }

    let payload;
    try {
      const clone = typeof res.clone === 'function' ? res.clone() : null;
      payload = await res.json();
      if (isValidStrokePayload(payload) && clone && cacheStorage && typeof cacheStorage.open === 'function') {
        cacheStorage.open(STROKE_CACHE_NAME).then((cache) => cache.put(url, clone)).catch(() => {});
      }
    } catch {
      throw new StrokeOfflineError(char);
    }

    if (!isValidStrokePayload(payload)) return null;

    const record = {
      char,
      strokes: payload.strokes,
      medians: payload.medians,
      source: cleanBase,
      cachedAt: new Date().toISOString(),
    };
    memCache.set(char, record);
    await writeToIdb(record);
    return { ...record, fromCache: false };
  }

  async function isCached(rawChar) {
    const char = singleChar(rawChar);
    if (!char) return false;
    if (memCache.has(char)) return Boolean(memCache.get(char));
    const stored = await readFromIdb(char);
    return isValidStrokePayload(stored);
  }

  async function prefetchPhrase(hanzi) {
    const chars = extractHanziChars(hanzi);
    const summary = { cached: 0, alreadyCached: 0, missing: 0, failed: 0 };
    const queue = [...chars];

    async function worker() {
      while (queue.length) {
        const ch = queue.shift();
        try {
          const data = await getCharStrokes(ch);
          if (!data) summary.missing += 1;
          else if (data.fromCache) summary.alreadyCached += 1;
          else summary.cached += 1;
        } catch {
          summary.failed += 1;
        }
      }
    }

    const count = Math.min(4, queue.length);
    await Promise.all(Array.from({ length: count }, () => worker()));
    return summary;
  }

  async function clearCache() {
    memCache.clear();
    let db;
    try {
      db = await openDatabase();
      await clearStore(db, IDB_STORES.STROKES);
    } catch {
      // Ignore if IndexedDB is unavailable.
    } finally {
      if (db && typeof db.close === 'function') db.close();
    }
  }

  return {
    id: 'hanzi-writer-data',
    enabled: true,
    baseUrl: cleanBase,
    getCharStrokes,
    isCached,
    prefetchPhrase,
    clearCache,
  };
}
