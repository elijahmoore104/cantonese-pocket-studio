// Spoken HK Cantonese frequency manager (CC BY 4.0 bundled pack + optional Cifu IDB override).

import { FREQ_TIER_CUTOFFS, scoreTermFrequency } from '../schema/frequency.js';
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
const NULLISH_TOKENS = new Set(['na', 'n/a', 'null', 'none', '-']);

export const REMOTE_FREQUENCY_PACKS = Object.freeze({
  cifu: Object.freeze({
    id: 'cifu',
    label: 'Cifu Spoken (v1)',
    filename: 'Cifu-v1.txt',
    licence: 'GPL-3.0',
    approxSizeLabel: '~1.5 MB',
    urls: Object.freeze([
      'https://cdn.jsdelivr.net/gh/gwinterstein/Cifu@896ba8c84dddc43071cf3060ad05251b414a867e/Lexicon/Cifu-v1.txt',
      'https://raw.githubusercontent.com/gwinterstein/Cifu/896ba8c84dddc43071cf3060ad05251b414a867e/Lexicon/Cifu-v1.txt',
    ]),
  }),
});

export function normaliseCifuJyutping(raw) {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned || NULLISH_TOKENS.has(cleaned.toLowerCase())) return '';
  const first = cleaned.split('|').map((s) => s.trim()).find(Boolean) || '';
  if (!first || NULLISH_TOKENS.has(first.toLowerCase())) return '';
  return first
    .replace(/([1-6])([a-zA-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normaliseCifuDefinition(raw) {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned || NULLISH_TOKENS.has(cleaned.toLowerCase())) return '';
  const firstBlock = cleaned.split('|').map((s) => s.trim()).find(Boolean) || '';
  if (!firstBlock || NULLISH_TOKENS.has(firstBlock.toLowerCase())) return '';
  const seen = new Set();
  const out = [];
  for (const part of firstBlock.split('/')) {
    const seg = part.trim();
    const key = seg.toLowerCase();
    if (!seg || seen.has(key)) continue;
    seen.add(key);
    out.push(seg);
  }
  return out.join(' / ');
}

export function parseCifuSpokenText(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const byWord = new Map();
  let wordIdx = 0;
  let countIdx = 1;
  let jyutpingIdx = -1;
  let defIdx = -1;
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
        jyutpingIdx = cols.findIndex((c) => c === 'jyutping');
        defIdx = cols.findIndex((c) => c === 'definition' || c === 'meaning' || c === 'english');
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

    const rawJp = jyutpingIdx >= 0 && jyutpingIdx < parts.length
      ? parts[jyutpingIdx].trim().replace(/^"|"$/g, '')
      : '';
    const rawDef = defIdx >= 0 && defIdx < parts.length
      ? parts[defIdx].trim().replace(/^"|"$/g, '')
      : '';
    const jyutping = normaliseCifuJyutping(rawJp);
    const meaning = normaliseCifuDefinition(rawDef);

    const prev = byWord.get(word);
    if (!prev) {
      byWord.set(word, { count, jyutping, meaning });
    } else if (count > prev.count) {
      byWord.set(word, {
        count,
        jyutping: jyutping || prev.jyutping,
        meaning: meaning || prev.meaning,
      });
    } else if (!prev.jyutping && jyutping) {
      prev.jyutping = jyutping;
    } else if (!prev.meaning && meaning) {
      prev.meaning = meaning;
    }
  }

  return Array.from(byWord.entries())
    .sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([word, info], idx) => ({
      word,
      rank: idx + 1,
      count: info.count,
      ...(info.jyutping ? { jyutping: info.jyutping } : {}),
      ...(info.meaning ? { meaning: info.meaning } : {}),
    }));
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

function buildEntryState(entries) {
  const rankMap = new Map();
  const entryMap = new Map();
  const sorted = [...entries].sort((a, b) => a.rank - b.rank);
  for (const row of sorted) {
    rankMap.set(row.word, row.rank);
    entryMap.set(row.word, row);
  }
  return { sorted, rankMap, entryMap };
}

function matchesTierRange(rank, tier) {
  if (!tier || tier === 'all') return true;
  if (tier === 'core500') return rank >= 1 && rank <= FREQ_TIER_CUTOFFS.core500;
  if (tier === 'top1000') return rank > FREQ_TIER_CUTOFFS.core500 && rank <= FREQ_TIER_CUTOFFS.top1000;
  if (tier === 'top3000') return rank > FREQ_TIER_CUTOFFS.top1000 && rank <= FREQ_TIER_CUTOFFS.top3000;
  if (tier === 'rare') return rank > FREQ_TIER_CUTOFFS.top3000;
  return true;
}

export function createFrequencyManager({ openDatabase = openDb } = {}) {
  let bundledState = buildEntryState([]);
  let activeState = bundledState;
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
    const entries = [];
    const seen = new Set();
    const words = Array.isArray(pack?.words) ? pack.words : [];
    for (let i = 0; i < words.length; i += 1) {
      const word = String(words[i] ?? '').trim();
      if (!word || seen.has(word)) continue;
      seen.add(word);
      entries.push({ word, rank: entries.length + 1 });
    }
    bundledState = buildEntryState(entries);
    if (!meta.customLoaded) {
      activeState = bundledState;
      meta = buildBundledMeta(bundledState.rankMap.size);
    }
    return bundledState.rankMap.size;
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
        const entries = [];
        for (const row of rows) {
          const rank = Number(row?.rank);
          if (!row?.word || !Number.isFinite(rank) || rank < 1) continue;
          entries.push({
            word: String(row.word).trim(),
            rank,
            ...(row.count !== undefined ? { count: Number(row.count) } : {}),
            ...(row.jyutping ? { jyutping: String(row.jyutping).trim() } : {}),
            ...(row.meaning ? { meaning: String(row.meaning).trim() } : {}),
          });
        }
        if (!entries.length) return;
        activeState = buildEntryState(entries);
        meta = {
          source: storedMeta.source || 'cifu',
          label: storedMeta.label || 'Cifu Spoken (local upload)',
          wordCount: activeState.rankMap.size,
          customLoaded: true,
          importedAt: storedMeta.importedAt || null,
          filename: storedMeta.filename || '',
        };
      });
    } catch {
      // Degrade cleanly to bundled CC BY 4.0 pack if IndexedDB cannot be read.
      activeState = bundledState;
      meta = buildBundledMeta(bundledState.rankMap.size);
    }
    return getMeta();
  }

  function getRank(word) {
    const key = String(word ?? '').trim();
    if (!key) return null;
    const rank = activeState.rankMap.get(key);
    return Number.isFinite(rank) ? rank : null;
  }

  function getEntry(word) {
    const key = String(word ?? '').trim();
    return key ? (activeState.entryMap.get(key) || null) : null;
  }

  function getRankedEntries({ tier = '', limit = 500 } = {}) {
    const filtered = activeState.sorted.filter((row) => matchesTierRange(row.rank, tier));
    const max = Number(limit);
    return Number.isFinite(max) && max > 0 ? filtered.slice(0, max) : filtered;
  }

  function getMeta() {
    return { ...meta };
  }

  return {
    loadBundled,
    init,
    getRank,
    getEntry,
    getRankedEntries,
    getLexicon: () => activeState.rankMap,
    listRemotePacks: () => Object.values(REMOTE_FREQUENCY_PACKS),
    getMeta,
    isAvailable,
    scoreCard: (card) =>
      scoreTermFrequency(card?.hanzi, getRank, { unit: card?.unit, lexicon: activeState.rankMap }),
    scoreEntry: (entry) =>
      scoreTermFrequency(entry?.hanzi, getRank, { unit: entry?.unit, lexicon: activeState.rankMap }),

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

      activeState = buildEntryState(entries);
      meta = {
        source: 'cifu',
        label: 'Cifu Spoken (local upload)',
        wordCount: activeState.rankMap.size,
        customLoaded: true,
        importedAt,
        filename,
      };
      return { entryCount: entries.length, importedAt };
    },

    async importFromRemote(
      packId = 'cifu',
      {
        fetchImpl = globalThis.fetch,
        batchSize = 1000,
        onStatus,
        onProgress,
        now,
      } = {},
    ) {
      const pack = REMOTE_FREQUENCY_PACKS[packId];
      if (!pack) throw new Error(`Unknown remote frequency pack "${packId}".`);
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

      const result = await this.importCifuText(text, {
        filename: pack.filename,
        batchSize,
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

    async clearCustomPack() {
      await withDb(async (db) => {
        await clearStore(db, IDB_STORES.FREQ_ENTRIES);
        await clearStore(db, IDB_STORES.FREQ_META);
      });
      activeState = bundledState;
      meta = buildBundledMeta(bundledState.rankMap.size);
      return getMeta();
    },
  };
}
