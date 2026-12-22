// Pluggable IndexedDB-backed raw dictionary loader boundary and CardV2 enricher.

import { createCard } from '../schema/card.js';
import {
  clearStore,
  getRecord,
  isIndexedDbAvailable,
  openDb,
  putBatch,
  putRecord,
  queryByIndex,
} from '../storage/idb.js';
import { IDB_STORES } from '../storage/keys.js';

const HANZI_RE = /\p{Script=Han}/u;
const JYUTPING_TOKEN_RE = /[a-z]+[1-6]/i;

export function normaliseJyutpingKey(jyutping) {
  return String(jyutping ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function tokeniseMeaning(text) {
  const tokens = String(text ?? '').toLowerCase().match(/[a-z0-9]+/g) || [];
  const seen = new Set();
  const out = [];
  for (const tok of tokens) {
    if (tok.length < 2 || seen.has(tok)) continue;
    seen.add(tok);
    out.push(tok);
  }
  return out;
}

export function normaliseRawDictEntry(raw = {}, sourceId = 'custom') {
  const hanzi = String(raw.hanzi ?? '').trim();
  const jyutping = String(raw.jyutping ?? '').trim();
  const jyutpingNorm = normaliseJyutpingKey(jyutping);
  const meaning = String(raw.meaning ?? '').trim();
  const id = String(raw.id ?? '').trim() || `${sourceId}:${hanzi}:${jyutpingNorm}`;
  return {
    id,
    source: sourceId,
    hanzi,
    jyutping,
    jyutpingNorm,
    meaning,
    meaningTokens: tokeniseMeaning(meaning),
    literal: String(raw.literal ?? '').trim(),
    notes: String(raw.notes ?? '').trim(),
    register: String(raw.register ?? '').trim(),
  };
}

export function enrichRawEntryToCardDraft(
  entry = {},
  { category = 'Custom', visibility = 'public', now } = {},
) {
  return createCard(
    {
      hanzi: entry.hanzi,
      jyutping: entry.jyutping,
      meaning: entry.meaning,
      literal: entry.literal,
      notes: entry.notes,
      category,
      visibility,
      source: 'dictionary',
    },
    { now },
  );
}

export function createDictionaryManager({ openDatabase = openDb, adapters = [] } = {}) {
  const registry = new Map();

  function registerAdapter(adapter) {
    if (
      !adapter ||
      typeof adapter.id !== 'string' ||
      !adapter.id.trim() ||
      typeof adapter.label !== 'string' ||
      !Array.isArray(adapter.extensions) ||
      typeof adapter.parseText !== 'function'
    ) {
      throw new Error('Dictionary adapter requires id, label, extensions[], and parseText().');
    }
    registry.set(adapter.id, adapter);
    return adapter;
  }

  for (const adapter of adapters) registerAdapter(adapter);

  async function withDb(fn) {
    const db = await openDatabase();
    try {
      return await fn(db);
    } finally {
      if (db && typeof db.close === 'function') db.close();
    }
  }

  return {
    registerAdapter,
    listAdapters: () =>
      Array.from(registry.values(), ({ id, label, extensions }) => ({
        id,
        label,
        extensions: [...extensions],
      })),
    isAvailable: () => openDatabase !== openDb || isIndexedDbAvailable(),

    async importFromText(
      adapterId,
      text,
      { filename = '', byteSize = String(text ?? '').length, batchSize = 500, now } = {},
    ) {
      const adapter = registry.get(adapterId);
      if (!adapter) throw new Error(`Unknown dictionary adapter "${adapterId}".`);
      const importedAt = now || new Date().toISOString();
      const rawEntries = await adapter.parseText(String(text ?? ''));
      const normalised = (Array.isArray(rawEntries) ? rawEntries : [])
        .map((e) => normaliseRawDictEntry(e, adapterId))
        .filter((e) => e.hanzi && (e.jyutping || e.meaning));

      await withDb(async (db) => {
        const size = Math.max(1, Number(batchSize) || 500);
        for (let i = 0; i < normalised.length; i += size) {
          await putBatch(db, IDB_STORES.DICT_ENTRIES, normalised.slice(i, i + size));
        }
        await putRecord(db, IDB_STORES.DICT_META, {
          id: 'active',
          adapterId,
          filename,
          byteSize,
          entryCount: normalised.length,
          importedAt,
        });
      });

      return { adapterId, entryCount: normalised.length, importedAt };
    },

    async lookup(query, { limit = 25 } = {}) {
      const q = String(query ?? '').trim();
      if (!q) return [];
      const max = Math.max(1, Number(limit) || 25);

      return withDb(async (db) => {
        let rows = [];
        if (HANZI_RE.test(q)) {
          rows = await queryByIndex(db, IDB_STORES.DICT_ENTRIES, 'by_hanzi', q, max);
        } else if (JYUTPING_TOKEN_RE.test(q)) {
          rows = await queryByIndex(
            db,
            IDB_STORES.DICT_ENTRIES,
            'by_jyutping',
            normaliseJyutpingKey(q),
            max,
          );
        } else {
          const tokens = tokeniseMeaning(q);
          for (const tok of tokens) {
            const hits = await queryByIndex(
              db,
              IDB_STORES.DICT_ENTRIES,
              'by_meaning_token',
              tok,
              max,
            );
            rows.push(...hits);
          }
        }

        const seen = new Set();
        const unique = [];
        for (const row of rows) {
          if (!row || seen.has(row.id)) continue;
          seen.add(row.id);
          unique.push(row);
          if (unique.length >= max) break;
        }
        return unique;
      });
    },

    getMeta: () => withDb((db) => getRecord(db, IDB_STORES.DICT_META, 'active')),

    clearDictionary: () =>
      withDb(async (db) => {
        await clearStore(db, IDB_STORES.DICT_ENTRIES);
        await clearStore(db, IDB_STORES.DICT_META);
      }),
  };
}
