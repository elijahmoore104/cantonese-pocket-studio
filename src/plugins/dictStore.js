// Pluggable IndexedDB-backed raw dictionary loader boundary and CardV2 enricher.

import { createCard } from '../schema/card.js';
import { compareFreqRank } from '../schema/frequency.js';
import { buildDictionaryProvenance } from '../schema/provenance.js';
import { computeStudyGroupTags } from '../schema/studyGroups.js';
import {
  extractNonPosLabels,
  normalisePosList,
  normaliseUnit,
} from '../schema/taxonomy.js';
import {
  clearStore,
  getAllRecords,
  getRecord,
  isIndexedDbAvailable,
  openDb,
  putBatch,
  putRecord,
  queryBatchByIndex,
  queryByIndex,
} from '../storage/idb.js';
import { IDB_STORES } from '../storage/keys.js';

const HANZI_RE = /\p{Script=Han}/u;
const JYUTPING_TOKEN_RE = /[a-z]+[1-6]/i;

export const REMOTE_DICTIONARY_PACKS = Object.freeze({
  'cc-canto': Object.freeze({
    id: 'cc-canto',
    adapterId: 'cc-canto',
    label: 'CC-Canto (2017-02-02)',
    filename: 'cccanto-webdist.txt',
    licence: 'CC BY-SA 3.0',
    approxSizeLabel: '~1 MB',
    urls: Object.freeze([
      'https://cdn.jsdelivr.net/gh/amadeusine/cc-canto-data@a687e469f6d5ee6873283ad3ec6fc1b35f518465/cccanto-webdist.txt',
      'https://raw.githubusercontent.com/amadeusine/cc-canto-data/a687e469f6d5ee6873283ad3ec6fc1b35f518465/cccanto-webdist.txt',
    ]),
  }),
});

function mergeMeaningText(first, second) {
  const seen = new Set();
  const parts = [];
  for (const raw of [first, second]) {
    for (const seg of String(raw ?? '').split(/\s+\/\s+/)) {
      const clean = seg.trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      parts.push(clean);
    }
  }
  return parts.join(' / ');
}

export function mergeRawDictEntries(entries = []) {
  const byId = new Map();
  for (const entry of entries) {
    if (!entry || !entry.id) continue;
    const prev = byId.get(entry.id);
    if (!prev) {
      byId.set(entry.id, entry);
      continue;
    }
    const meaning = mergeMeaningText(prev.meaning, entry.meaning);
    const pos = normalisePosList([...(prev.pos || []), ...(entry.pos || [])]);
    byId.set(entry.id, {
      ...prev,
      meaning,
      meaningTokens: tokeniseMeaning(meaning),
      literal: prev.literal || entry.literal || '',
      notes: prev.notes || entry.notes || '',
      register: prev.register || entry.register || '',
      pos,
    });
  }
  return Array.from(byId.values());
}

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
  const register = String(raw.register ?? '').trim();
  const pos = normalisePosList(
    Array.isArray(raw.pos) && raw.pos.length ? raw.pos : [raw.pos || '', register],
  );
  const unit = normaliseUnit(raw.unit || register, hanzi);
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
    register,
    unit,
    pos,
  };
}

export function enrichRawEntryToCardDraft(
  entry = {},
  { category = 'Custom', visibility = 'public', now } = {},
) {
  const pos = normalisePosList(
    Array.isArray(entry.pos) && entry.pos.length ? entry.pos : [entry.pos || '', entry.register || ''],
  );
  const unit = normaliseUnit(entry.unit || entry.register, entry.hanzi);
  const tags = extractNonPosLabels(entry.register);
  const baseCard = createCard(
    {
      hanzi: entry.hanzi,
      jyutping: entry.jyutping,
      meaning: entry.meaning,
      literal: entry.literal,
      notes: entry.notes,
      unit,
      pos,
      tags,
      category,
      visibility,
      source: 'dictionary',
    },
    { now },
  );
  const provenance = buildDictionaryProvenance(entry, baseCard);
  return provenance ? { ...baseCard, provenance } : baseCard;
}

export function pickBestDictMatch(candidates = [], preferredJyutping = '') {
  const valid = (Array.isArray(candidates) ? candidates : []).filter(
    (c) => c && c.hanzi && c.jyutping,
  );
  if (!valid.length) return null;
  const withMeaning = valid.filter((c) => c.meaning);
  const pool = withMeaning.length ? withMeaning : valid;
  const targetJp = normaliseJyutpingKey(preferredJyutping);
  if (targetJp) {
    const exact = pool.find((c) => normaliseJyutpingKey(c.jyutpingNorm || c.jyutping) === targetJp);
    if (exact) return exact;
  }
  return pool[0];
}

export function buildSeedCardsFromJoin(
  joinResult,
  {
    existingCards = [],
    limit = 50,
    category = 'Core 500',
    visibility = 'public',
    now,
  } = {},
) {
  const rows = Array.isArray(joinResult?.rows) ? joinResult.rows : [];
  const existingHanzi = new Set(
    (Array.isArray(existingCards) ? existingCards : [])
      .map((c) => String(c?.hanzi ?? '').trim())
      .filter(Boolean),
  );
  const max = Number(limit);
  const cards = [];
  let skippedExistingCount = 0;
  let matchedTotal = 0;
  let remainingCount = 0;

  for (const row of rows) {
    const entry = row?.entry;
    if (!entry || !entry.hanzi || !entry.jyutping || !entry.meaning) continue;
    matchedTotal += 1;
    const key = String(entry.hanzi).trim();
    if (existingHanzi.has(key)) {
      skippedExistingCount += 1;
      continue;
    }
    remainingCount += 1;
    if (Number.isFinite(max) && max > 0 && cards.length >= max) continue;
    const baseCard = enrichRawEntryToCardDraft(entry, { category, visibility, now });
    const groupTags = computeStudyGroupTags(baseCard, row.rank);
    const mergedTags = Array.from(new Set([...(baseCard.tags || []), ...groupTags]));
    const card = mergedTags.length ? { ...baseCard, tags: mergedTags } : baseCard;
    existingHanzi.add(key);
    cards.push(card);
  }

  return { cards, skippedExistingCount, matchedTotal, remainingCount };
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
    listRemotePacks: () => Object.values(REMOTE_DICTIONARY_PACKS),
    isAvailable: () => openDatabase !== openDb || isIndexedDbAvailable(),

    async importFromText(
      adapterId,
      text,
      {
        filename = '',
        byteSize = String(text ?? '').length,
        batchSize = 500,
        replaceExisting = true,
        onProgress,
        now,
      } = {},
    ) {
      const adapter = registry.get(adapterId);
      if (!adapter) throw new Error(`Unknown dictionary adapter "${adapterId}".`);
      const importedAt = now || new Date().toISOString();
      const rawEntries = await adapter.parseText(String(text ?? ''));
      const normalised = mergeRawDictEntries(
        (Array.isArray(rawEntries) ? rawEntries : [])
          .map((e) => normaliseRawDictEntry(e, adapterId))
          .filter((e) => e.hanzi && (e.jyutping || e.meaning)),
      );

      if (normalised.length === 0) {
        return { adapterId, entryCount: 0, importedAt };
      }

      await withDb(async (db) => {
        if (replaceExisting) {
          await clearStore(db, IDB_STORES.DICT_ENTRIES);
        }
        const size = Math.max(1, Number(batchSize) || 500);
        for (let i = 0; i < normalised.length; i += size) {
          await putBatch(db, IDB_STORES.DICT_ENTRIES, normalised.slice(i, i + size));
          onProgress?.({
            processed: Math.min(i + size, normalised.length),
            total: normalised.length,
          });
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

    async importFromRemote(
      packId,
      {
        fetchImpl = globalThis.fetch,
        batchSize = 1000,
        replaceExisting = true,
        onStatus,
        onProgress,
        now,
      } = {},
    ) {
      const pack = REMOTE_DICTIONARY_PACKS[packId];
      if (!pack) throw new Error(`Unknown remote dictionary pack "${packId}".`);
      if (typeof fetchImpl !== 'function') {
        throw new Error('Fetch API is unavailable in this environment.');
      }

      let text = '';
      let sourceUrl = '';
      for (const url of pack.urls) {
        onStatus?.(`Downloading ${pack.label} (${pack.approxSizeLabel})…`);
        try {
          const res = await fetchImpl(url);
          if (!res || !res.ok) continue;
          const body = await res.text();
          if (body && body.trim()) {
            text = body;
            sourceUrl = url;
            break;
          }
        } catch {
          // Try next mirror.
        }
      }

      if (!text) {
        throw new Error(`Could not download ${pack.label} (offline or network error).`);
      }

      const result = await this.importFromText(pack.adapterId, text, {
        filename: pack.filename,
        byteSize: text.length,
        batchSize,
        replaceExisting,
        onProgress,
        now,
      });
      return {
        ...result,
        packId: pack.id,
        label: pack.label,
        licence: pack.licence,
        sourceUrl,
      };
    },

    async joinRankedWords(
      rankedEntries = [],
      { includeFallback = true, limit = 500 } = {},
    ) {
      const list = Array.isArray(rankedEntries) ? rankedEntries : [];
      const max = Number(limit);
      const slice = Number.isFinite(max) && max > 0 ? list.slice(0, max) : list;
      if (!slice.length) {
        return { rows: [], total: 0, dictMatchedCount: 0, fallbackMatchedCount: 0, unmatchedCount: 0 };
      }

      let byHanzi = new Map();
      if (openDatabase !== openDb || isIndexedDbAvailable()) {
        try {
          byHanzi = await withDb((db) =>
            queryBatchByIndex(
              db,
              IDB_STORES.DICT_ENTRIES,
              'by_hanzi',
              slice.map((item) => item?.word),
              8,
            ),
          );
        } catch {
          byHanzi = new Map();
        }
      }

      const rows = [];
      let dictMatchedCount = 0;
      let fallbackMatchedCount = 0;
      let unmatchedCount = 0;

      for (const item of slice) {
        const word = String(item?.word ?? '').trim();
        if (!word) continue;
        const rank = Number(item.rank);
        const jyutping = String(item.jyutping ?? '').trim();
        const meaning = String(item.meaning ?? '').trim();
        const match = pickBestDictMatch(byHanzi.get(word) || [], jyutping);

        if (match && match.jyutping && match.meaning) {
          dictMatchedCount += 1;
          rows.push({ rank, word, matchedFrom: 'dictionary', entry: match });
        } else if (includeFallback && jyutping && meaning) {
          fallbackMatchedCount += 1;
          rows.push({
            rank,
            word,
            matchedFrom: 'cifu',
            entry: normaliseRawDictEntry({ hanzi: word, jyutping, meaning, unit: 'word' }, 'cifu'),
          });
        } else {
          unmatchedCount += 1;
          rows.push({ rank, word, matchedFrom: 'unmatched', entry: null });
        }
      }

      return {
        rows,
        total: rows.length,
        dictMatchedCount,
        fallbackMatchedCount,
        unmatchedCount,
      };
    },

    async lookup(
      query,
      {
        limit = 25,
        unit = '',
        pos = '',
        freqTier = '',
        sortByFreq = false,
        getFreqInfo = null,
        rankedEntries = null,
        includeFreqFallback = true,
      } = {},
    ) {
      const q = String(query ?? '').trim();
      const unitFilter = unit && unit !== 'all' ? String(unit).trim() : '';
      const posFilter = pos && pos !== 'all' ? String(pos).trim() : '';
      const freqTierFilter = freqTier && freqTier !== 'all' ? String(freqTier).trim() : '';
      if (!q && !unitFilter && !posFilter && !freqTierFilter) return [];
      const max = Math.max(1, Number(limit) || 25);
      const hasFreq = Boolean(freqTierFilter || (sortByFreq && typeof getFreqInfo === 'function'));
      const hasFilter = Boolean(unitFilter || posFilter || freqTierFilter);
      const fetchLimit = hasFreq
        ? Math.max(max * 10, 300)
        : hasFilter
          ? Math.max(max * 6, 150)
          : max;

      const freqOf = (row) => (typeof getFreqInfo === 'function' ? getFreqInfo(row) : null);

      const matchesFilter = (row) => {
        if (!row) return false;
        if (unitFilter && row.unit !== unitFilter) return false;
        if (posFilter && (!Array.isArray(row.pos) || !row.pos.includes(posFilter))) return false;
        if (freqTierFilter && typeof getFreqInfo === 'function') {
          if (freqOf(row)?.tier !== freqTierFilter) return false;
        }
        return true;
      };

      if (!q && freqTierFilter && Array.isArray(rankedEntries) && rankedEntries.length > 0) {
        const join = await this.joinRankedWords(rankedEntries, {
          includeFallback: includeFreqFallback,
          limit: rankedEntries.length,
        });
        const out = [];
        for (const row of join.rows) {
          const entry = row.entry;
          if (!entry) continue;
          if (unitFilter && entry.unit !== unitFilter) continue;
          if (posFilter && (!Array.isArray(entry.pos) || !entry.pos.includes(posFilter))) continue;
          out.push(entry);
          if (out.length >= max) break;
        }
        return out;
      }

      return withDb(async (db) => {
        let rows = [];
        if (!q) {
          if (posFilter) {
            rows = await queryByIndex(db, IDB_STORES.DICT_ENTRIES, 'by_pos', posFilter, fetchLimit);
          } else if (unitFilter) {
            rows = await queryByIndex(db, IDB_STORES.DICT_ENTRIES, 'by_unit', unitFilter, fetchLimit);
          } else {
            rows = await getAllRecords(db, IDB_STORES.DICT_ENTRIES, fetchLimit);
          }
        } else if (HANZI_RE.test(q) || JYUTPING_TOKEN_RE.test(q)) {
          const isHanzi = HANZI_RE.test(q);
          const indexName = isHanzi ? 'by_hanzi' : 'by_jyutping';
          const key = isHanzi ? q : normaliseJyutpingKey(q);
          rows = await queryByIndex(db, IDB_STORES.DICT_ENTRIES, indexName, key, fetchLimit);
          if (rows.length < fetchLimit && typeof globalThis.IDBKeyRange?.bound === 'function') {
            const prefixRows = await queryByIndex(
              db,
              IDB_STORES.DICT_ENTRIES,
              indexName,
              globalThis.IDBKeyRange.bound(key, `${key}\uffff`),
              fetchLimit,
            );
            rows.push(...prefixRows);
          }
        } else {
          const tokens = tokeniseMeaning(q);
          if (tokens.length === 1) {
            rows = await queryByIndex(db, IDB_STORES.DICT_ENTRIES, 'by_meaning_token', tokens[0], fetchLimit);
          } else if (tokens.length > 1) {
            const perTokenLimit = Math.max(fetchLimit * 2, 100);
            const scores = new Map();
            for (const tok of tokens) {
              const hits = await queryByIndex(
                db,
                IDB_STORES.DICT_ENTRIES,
                'by_meaning_token',
                tok,
                perTokenLimit,
              );
              const seenInToken = new Set();
              for (const hit of hits) {
                if (!hit || seenInToken.has(hit.id)) continue;
                seenInToken.add(hit.id);
                if (!matchesFilter(hit)) continue;
                const prev = scores.get(hit.id);
                if (prev) prev.score += 1;
                else scores.set(hit.id, { row: hit, score: 1 });
              }
            }
            return Array.from(scores.values())
              .sort((a, b) => {
                if (b.score !== a.score) return b.score - a.score;
                if (sortByFreq && typeof getFreqInfo === 'function') {
                  const cmp = compareFreqRank(freqOf(a.row)?.rank, freqOf(b.row)?.rank);
                  if (cmp !== 0) return cmp;
                }
                return a.row.meaning.length - b.row.meaning.length;
              })
              .slice(0, max)
              .map((entry) => entry.row);
          }
        }

        const seen = new Set();
        const unique = [];
        for (const row of rows) {
          if (!row || seen.has(row.id) || !matchesFilter(row)) continue;
          seen.add(row.id);
          unique.push(row);
          if (!(sortByFreq && typeof getFreqInfo === 'function') && unique.length >= max) break;
        }
        if (sortByFreq && typeof getFreqInfo === 'function') {
          unique.sort((a, b) => compareFreqRank(freqOf(a)?.rank, freqOf(b)?.rank));
        }
        return unique.slice(0, max);
      });
    },

    async findCompoundsForChar(char, { limit = 16 } = {}) {
      const ch = String(char ?? '').trim();
      if (!ch || ch.length !== 1) return [];
      if (openDatabase !== openDb && !openDatabase) return [];
      if (openDatabase === openDb && !isIndexedDbAvailable()) return [];
      const affixes = [
        '嗰', '呢', '依', '邊', '一', '兩', '幾', '每', '好', '唔',
        '冇', '有', '去', '嚟', '返', '上', '落', '出', '入', '大',
        '細', '多', '少', '真', '即', '但', '難', '最', '差', '成',
      ];
      const probes = [];
      for (const a of affixes) {
        if (a === ch) continue;
        probes.push(`${a}${ch}`, `${ch}${a}`);
      }
      const max = Math.max(1, Number(limit) || 16);

      return withDb(async (db) => {
        const byProbe = await queryBatchByIndex(db, IDB_STORES.DICT_ENTRIES, 'by_hanzi', probes, 4);
        const rawRows = [];
        for (const list of byProbe.values()) rawRows.push(...list);

        if (typeof globalThis.IDBKeyRange?.bound === 'function') {
          try {
            const prefix = await queryByIndex(
              db,
              IDB_STORES.DICT_ENTRIES,
              'by_hanzi',
              globalThis.IDBKeyRange.bound(ch, `${ch}\uffff`),
              max * 2,
            );
            rawRows.push(...prefix);
          } catch {
            // Probe hits are enough if range scan is unsupported.
          }
        }

        const grouped = new Map();
        for (const row of rawRows) {
          const word = String(row?.hanzi ?? '').trim();
          if (!word || word === ch || !word.includes(ch)) continue;
          const hanChars = word.match(/\p{Script=Han}/gu) || [];
          if (hanChars.length < 2 || hanChars.length > 4 || hanChars.length !== word.length) continue;
          if (!row.jyutping || !row.meaning || String(row.jyutping).includes('*')) continue;
          if (!grouped.has(word)) grouped.set(word, []);
          grouped.get(word).push(row);
        }
        const out = [];
        for (const candidates of grouped.values()) {
          const best = pickBestDictMatch(candidates);
          if (best) out.push(best);
          if (out.length >= max) break;
        }
        return out;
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
