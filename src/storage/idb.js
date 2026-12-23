/**
 * Zero-dependency Promise wrapper around IndexedDB for heavy offline client-side
 * stores (dictionary entries, metadata, Traditional stroke data, audio blobs).
 */

import { IDB_NAME, IDB_STORES, IDB_VERSION } from './keys.js';

export function isIndexedDbAvailable(idbFactory = globalThis.indexedDB) {
  return Boolean(idbFactory && typeof idbFactory.open === 'function');
}

function ensureIndex(store, name, keyPath, options) {
  if (store.indexNames && typeof store.indexNames.contains === 'function' && store.indexNames.contains(name)) {
    return;
  }
  store.createIndex(name, keyPath, options);
}

/**
 * Pure schema initialiser extracted for deterministic unit testing in Node.
 */
export function initIdbSchema(db, tx = null) {
  let dictStore;
  if (!db.objectStoreNames.contains(IDB_STORES.DICT_ENTRIES)) {
    dictStore = db.createObjectStore(IDB_STORES.DICT_ENTRIES, { keyPath: 'id' });
  } else if (tx && typeof tx.objectStore === 'function') {
    dictStore = tx.objectStore(IDB_STORES.DICT_ENTRIES);
  }

  if (dictStore) {
    ensureIndex(dictStore, 'by_hanzi', 'hanzi', { unique: false });
    ensureIndex(dictStore, 'by_jyutping', 'jyutpingNorm', { unique: false });
    ensureIndex(dictStore, 'by_meaning_token', 'meaningTokens', {
      unique: false,
      multiEntry: true,
    });
    ensureIndex(dictStore, 'by_source', 'source', { unique: false });
    ensureIndex(dictStore, 'by_unit', 'unit', { unique: false });
    ensureIndex(dictStore, 'by_pos', 'pos', { unique: false, multiEntry: true });
    ensureIndex(dictStore, 'by_char', 'chars', { unique: false, multiEntry: true });
  }

  if (!db.objectStoreNames.contains(IDB_STORES.DICT_META)) {
    db.createObjectStore(IDB_STORES.DICT_META, { keyPath: 'id' });
  }

  let freqStore;
  if (!db.objectStoreNames.contains(IDB_STORES.FREQ_ENTRIES)) {
    freqStore = db.createObjectStore(IDB_STORES.FREQ_ENTRIES, { keyPath: 'word' });
  } else if (tx && typeof tx.objectStore === 'function') {
    freqStore = tx.objectStore(IDB_STORES.FREQ_ENTRIES);
  }
  if (freqStore) {
    ensureIndex(freqStore, 'by_rank', 'rank', { unique: false });
  }

  if (!db.objectStoreNames.contains(IDB_STORES.FREQ_META)) {
    db.createObjectStore(IDB_STORES.FREQ_META, { keyPath: 'id' });
  }

  if (!db.objectStoreNames.contains(IDB_STORES.STROKES)) {
    db.createObjectStore(IDB_STORES.STROKES, { keyPath: 'char' });
  }

  if (!db.objectStoreNames.contains(IDB_STORES.AUDIO_BLOBS)) {
    db.createObjectStore(IDB_STORES.AUDIO_BLOBS, { keyPath: 'key' });
  }
}

export function openDb({
  name = IDB_NAME,
  version = IDB_VERSION,
  idbFactory = globalThis.indexedDB,
} = {}) {
  if (!isIndexedDbAvailable(idbFactory)) {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }

  return new Promise((resolve, reject) => {
    const req = idbFactory.open(name, version);
    req.onupgradeneeded = () => {
      initIdbSchema(req.result, req.transaction || null);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
    req.onblocked = () => reject(new Error('IndexedDB open request was blocked.'));
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
  });
}

export function getRecord(db, storeName, key) {
  const tx = db.transaction(storeName, 'readonly');
  return requestToPromise(tx.objectStore(storeName).get(key));
}

export function putRecord(db, storeName, value) {
  const tx = db.transaction(storeName, 'readwrite');
  return requestToPromise(tx.objectStore(storeName).put(value));
}

export function putBatch(db, storeName, values) {
  const items = Array.isArray(values) ? values : [];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const value of items) {
      store.put(value);
    }
    tx.oncomplete = () => resolve(items.length);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB batch write failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB batch write aborted.'));
  });
}

export function deleteRecord(db, storeName, key) {
  const tx = db.transaction(storeName, 'readwrite');
  return requestToPromise(tx.objectStore(storeName).delete(key));
}

export function clearStore(db, storeName) {
  const tx = db.transaction(storeName, 'readwrite');
  return requestToPromise(tx.objectStore(storeName).clear());
}

export function countStore(db, storeName) {
  const tx = db.transaction(storeName, 'readonly');
  return requestToPromise(tx.objectStore(storeName).count());
}

export function queryByIndex(db, storeName, indexName, query, limit = 50) {
  const max = Math.max(0, Number(limit) || 50);
  if (max === 0) return Promise.resolve([]);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const index = tx.objectStore(storeName).index(indexName);
    const req = index.openCursor(query);
    const results = [];

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor || results.length >= max) {
        resolve(results);
        return;
      }
      results.push(cursor.value);
      cursor.continue();
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB index query failed.'));
  });
}

export function queryBatchByIndex(db, storeName, indexName, keys = [], perKeyLimit = 8) {
  const uniqueKeys = [];
  const seen = new Set();
  for (const raw of keys) {
    const key = String(raw ?? '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueKeys.push(key);
  }
  const out = new Map();
  if (!uniqueKeys.length) return Promise.resolve(out);
  const maxPerKey = Math.max(1, Number(perKeyLimit) || 8);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const index = tx.objectStore(storeName).index(indexName);
    let pending = uniqueKeys.length;
    let failed = false;

    const fail = (err) => {
      if (failed) return;
      failed = true;
      reject(err || new Error('IndexedDB batch index query failed.'));
    };

    for (const key of uniqueKeys) {
      const bucket = [];
      out.set(key, bucket);
      const req = index.openCursor(key);
      req.onsuccess = () => {
        if (failed) return;
        const cursor = req.result;
        if (!cursor || bucket.length >= maxPerKey) {
          pending -= 1;
          if (pending === 0) resolve(out);
          return;
        }
        bucket.push(cursor.value);
        cursor.continue();
      };
      req.onerror = () => fail(req.error);
    }
  });
}

export function getAllRecords(db, storeName, limit = 0) {
  const max = Math.max(0, Number(limit) || 0);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    if (typeof store.getAll === 'function' && max === 0) {
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error || new Error('IndexedDB getAll failed.'));
      return;
    }
    const req = store.openCursor();
    const results = [];
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor || (max > 0 && results.length >= max)) {
        resolve(results);
        return;
      }
      results.push(cursor.value);
      cursor.continue();
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB cursor scan failed.'));
  });
}
