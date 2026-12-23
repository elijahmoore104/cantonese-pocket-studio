// Spoken HK Cantonese frequency manager (CC BY 4.0 bundled pack + optional local Cifu IDB override).

import { scoreTermFrequency } from '../schema/frequency.js';
import {
  clearStore,
  getAllRecords,
  getRecord,
  isIndexedDbAvailable,
  openDb,
  putBatch,
  putRecord,
} from '../storage/idb.js';
import { IDB_STORES } from '../storage/keys.js';

const HAN_ONLY_RE = /^[\p{Script=Han}]+$/u;

export function parseCifuSpokenText(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const counts = new Map();
  let wordIdx = 0;
  let countIdx = 1;
  let headerChecked = false;
  let delimiter = '\t';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (!headerChecked) {
      headerChecked = true;
      delimiter = line.includes('\t') ? '\t' : ',';
      const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase());
      const foundWord = cols.findIndex((c) => c === 'word' || c === 'hanzi' || c === 'term');
      const foundSpoken = cols.findIndex(
        (c) => c === 'spokenadult' || c === 'spoken_adult' || c === 'spoken' || c === 'count' || c === 'freq',
      );
      if (foundWord !== -1 && foundSpoken !== -1) {
        wordIdx = foundWord;
        countIdx = foundSpoken;
        continue;
      }
      // No recognised header row — fall through to parse first line as 2-column data.
    }

    const parts = line.split(delimiter);
    if (parts.length <= Math.max(wordIdx, countIdx)) continue;
    const word = parts[wordIdx].trim().replace(/^"|"$/g, '');
    if (!word || !HAN_ONLY_RE.test(word)) continue;
    const count = Number(parts[countIdx].trim().replace(/^"|"$/g, ''));
    if (!Number.isFinite(count) || count <= 0) continue;
    const prev = counts.get(word) || 0;
    if (count > prev) counts.set(word, count);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([word, count], idx) => ({ word, rank: idx + 1, count }));
}

function buildBundledMeta(wordCount) {
  return {
    source: 'bundled',
    label: 'HKCanCor + Rime Cantonese (CC BY 4.0)',
    wordCount,
    customLoaded: false,
    importedAt: null,
    filename: '',
  };
}

export function createFrequencyManager({ openDatabase = openDb } = {}) {
  let bundledMap = new Map();
  let activeMap = bundledMap;
  let meta = buildBundledMeta(0);

  async function withDb(fn) {
    const db = await openDatabase();
    try {
      return await fn(db);
    } finally {
      if (db && typeof db.close === 'function') db.close();
    }
  }

  function isAvailable() {
    return openDatabase !== openDb || isIndexedDbAvailable();
  }

  function loadBundled(pack) {
    const next = new Map();
    const words = Array.isArray(pack?.words) ? pack.words : [];
    for (let i = 0; i < words.length; i += 1) {
      const word = String(words[i] ?? '').trim();
      if (word && !next.has(word)) next.set(word, i + 1);
    }
    bundledMap = next;
    if (!meta.customLoaded) {
      activeMap = bundledMap;
      meta = buildBundledMeta(bundledMap.size);
    }
    return bundledMap.size;
  }

  async function init(bundledPack) {
    loadBundled(bundledPack);
    if (!isAvailable()) return getMeta();
    try {
      await withDb(async (db) => {
        const storedMeta = await getRecord(db, IDB_STORES.FREQ_META, 'active');
        if (!storedMeta || !(storedMeta.entryCount > 0)) return;
        const rows = await getAllRecords(db, IDB_STORES.FREQ_ENTRIES);
        if (!Array.isArray(rows) || !rows.length) return;
        const customMap = new Map();
        for (const row of rows) {
          if (row?.word && Number.isFinite(Number(row.rank)) && Number(row.rank) >= 1) {
            customMap.set(row.word, Number(row.rank));
          }
        }
        if (customMap.size === 0) return;
        activeMap = customMap;
        meta = {
          source: storedMeta.source || 'cifu',
          label: storedMeta.label || 'Cifu Spoken (local upload)',
          wordCount: customMap.size,
          customLoaded: true,
          importedAt: storedMeta.importedAt || null,
          filename: storedMeta.filename || '',
        };
      });
    } catch {
      // Degrade cleanly to bundled CC BY 4.0 pack if IndexedDB cannot be read.
      activeMap = bundledMap;
      meta = buildBundledMeta(bundledMap.size);
    }
    return getMeta();
  }

  function getRank(word) {
    const key = String(word ?? '').trim();
    if (!key) return null;
    const rank = activeMap.get(key);
    return Number.isFinite(rank) ? rank : null;
  }

  function getMeta() {
    return { ...meta };
  }

  return {
    loadBundled,
    init,
    getRank,
    getLexicon: () => activeMap,
    getMeta,
    isAvailable,
    scoreCard: (card) =>
      scoreTermFrequency(card?.hanzi, getRank, { unit: card?.unit, lexicon: activeMap }),
    scoreEntry: (entry) =>
      scoreTermFrequency(entry?.hanzi, getRank, { unit: entry?.unit, lexicon: activeMap }),

    async importCifuText(text, { filename = '', batchSize = 1000, onProgress, now } = {}) {
      const entries = parseCifuSpokenText(text);
      const importedAt = now || new Date().toISOString();
      if (!entries.length) {
        return { entryCount: 0, importedAt };
      }

      await withDb(async (db) => {
        await clearStore(db, IDB_STORES.FREQ_ENTRIES);
        const size = Math.max(1, Number(batchSize) || 1000);
        for (let i = 0; i < entries.length; i += size) {
          await putBatch(db, IDB_STORES.FREQ_ENTRIES, entries.slice(i, i + size));
          onProgress?.({
            processed: Math.min(i + size, entries.length),
            total: entries.length,
          });
        }
        await putRecord(db, IDB_STORES.FREQ_META, {
          id: 'active',
          source: 'cifu',
          label: 'Cifu Spoken (local upload)',
          filename,
          entryCount: entries.length,
          importedAt,
        });
      });

      const customMap = new Map();
      for (const entry of entries) customMap.set(entry.word, entry.rank);
      activeMap = customMap;
      meta = {
        source: 'cifu',
        label: 'Cifu Spoken (local upload)',
        wordCount: customMap.size,
        customLoaded: true,
        importedAt,
        filename,
      };
      return { entryCount: entries.length, importedAt };
    },

    async clearCustomPack() {
      await withDb(async (db) => {
        await clearStore(db, IDB_STORES.FREQ_ENTRIES);
        await clearStore(db, IDB_STORES.FREQ_META);
      });
      activeMap = bundledMap;
      meta = buildBundledMeta(bundledMap.size);
      return getMeta();
    },
  };
}
