import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildSeedCardsFromJoin,
  createDictionaryManager,
} from '../src/plugins/dictStore.js';
import {
  REMOTE_FREQUENCY_PACKS,
  createFrequencyManager,
  normaliseCifuDefinition,
  normaliseCifuJyutping,
  parseCifuSpokenText,
} from '../src/plugins/frequencyStore.js';
import { createFsrsLiteScheduler } from '../src/plugins/srsFsrs.js';
import {
  FREQ_TIER_LABELS,
  compareFreqRank,
  rankToTier,
  scoreTermFrequency,
} from '../src/schema/frequency.js';
import { createReviewRecord } from '../src/schema/review.js';
import { validateCard } from '../src/schema/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACK_PATH = path.join(ROOT, 'data', 'freq-hk-spoken.json');

function makeKeyedMockDb() {
  const stores = new Map([
    ['dict_entries', new Map()],
    ['dict_meta', new Map()],
    ['freq_entries', new Map()],
    ['freq_meta', new Map()],
  ]);
  const keyPaths = {
    dict_entries: 'id',
    dict_meta: 'id',
    freq_entries: 'word',
    freq_meta: 'id',
  };

  function makeReq(result) {
    const req = { result, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  }

  return {
    close() {},
    transaction(storeName) {
      const store = stores.get(storeName);
      const kp = keyPaths[storeName] || 'id';
      const tx = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore() {
          return {
            get: (key) => makeReq(store.get(key)),
            getAll: () => makeReq(Array.from(store.values())),
            put: (value) => {
              store.set(value[kp], value);
              const req = makeReq(value[kp]);
              queueMicrotask(() => tx.oncomplete?.());
              return req;
            },
            clear: () => {
              store.clear();
              return makeReq(undefined);
            },
            openCursor() {
              const items = Array.from(store.values());
              let idx = 0;
              const req = { result: null, onsuccess: null, onerror: null };
              const advance = () => {
                if (idx < items.length) {
                  req.result = { value: items[idx++], continue: () => queueMicrotask(advance) };
                } else {
                  req.result = null;
                }
                req.onsuccess?.();
              };
              queueMicrotask(advance);
              return req;
            },
            index(indexName) {
              return {
                openCursor(query) {
                  const matches = Array.from(store.values()).filter((row) => {
                    if (indexName === 'by_hanzi') return row.hanzi === query;
                    if (indexName === 'by_jyutping') return row.jyutpingNorm === query;
                    if (indexName === 'by_meaning_token') {
                      return Array.isArray(row.meaningTokens) && row.meaningTokens.includes(query);
                    }
                    if (indexName === 'by_unit') return row.unit === query;
                    if (indexName === 'by_pos') {
                      return Array.isArray(row.pos) && row.pos.includes(query);
                    }
                    return false;
                  });
                  let idx = 0;
                  const req = { result: null, onsuccess: null, onerror: null };
                  const advance = () => {
                    if (idx < matches.length) {
                      req.result = { value: matches[idx++], continue: () => queueMicrotask(advance) };
                    } else {
                      req.result = null;
                    }
                    req.onsuccess?.();
                  };
                  queueMicrotask(advance);
                  return req;
                },
              };
            },
          };
        },
      };
      return tx;
    },
  };
}

test('data/freq-hk-spoken.json is compact, CC BY 4.0 attributed, and ranks colloquial staples in Top 500', () => {
  assert.ok(fs.existsSync(PACK_PATH), 'freq-hk-spoken.json must exist');
  const size = fs.statSync(PACK_PATH).size;
  assert.ok(size > 10_000 && size < 100_000, `unexpected pack size: ${size} bytes`);

  const pack = JSON.parse(fs.readFileSync(PACK_PATH, 'utf8'));
  assert.equal(pack.version, 1);
  assert.equal(pack.words.length, 6000);
  assert.equal(new Set(pack.words).size, 6000, 'words must be unique');
  const srcText = pack.sources.join(' ');
  assert.match(srcText, /HKCanCor.*CC BY 4\.0/);
  assert.match(srcText, /Rime Cantonese.*CC BY 4\.0/);

  const rankMap = new Map(pack.words.map((w, i) => [w, i + 1]));
  for (const staple of ['係', '我', '你', '佢', '嘅', '冇', '嘢', '返工', '食飯']) {
    const r = rankMap.get(staple);
    assert.ok(r && r <= 500, `expected "${staple}" in Top 500, got rank ${r}`);
  }
});

test('rankToTier, compareFreqRank, and scoreTermFrequency handle boundaries, sentences, and alternatives', () => {
  assert.equal(rankToTier(1), 'core500');
  assert.equal(rankToTier(500), 'core500');
  assert.equal(rankToTier(501), 'top1000');
  assert.equal(rankToTier(1000), 'top1000');
  assert.equal(rankToTier(1001), 'top3000');
  assert.equal(rankToTier(3000), 'top3000');
  assert.equal(rankToTier(3001), 'rare');
  assert.equal(rankToTier(null), 'rare');
  assert.equal(FREQ_TIER_LABELS.core500, 'Top 500');

  assert.ok(compareFreqRank(10, 50) < 0);
  assert.ok(compareFreqRank(50, null) < 0);
  assert.equal(compareFreqRank(null, undefined), 0);

  const mockMap = new Map([
    ['我', 2],
    ['要', 29],
    ['想', 80],
    ['食飯', 445],
    ['搞掂', 1236],
  ]);
  const lookup = (w) => mockMap.get(w) ?? null;

  assert.deepEqual(scoreTermFrequency('食飯', lookup, { unit: 'word', lexicon: mockMap }), {
    rank: 445,
    tier: 'core500',
    matchedTerm: '食飯',
    strategy: 'exact',
  });

  // Sentence scores by rarest component word.
  const sent = scoreTermFrequency('我要食飯！', lookup, { unit: 'sentence', lexicon: mockMap });
  assert.equal(sent.rank, 445);
  assert.equal(sent.tier, 'core500');
  assert.equal(sent.matchedTerm, '食飯');
  assert.equal(sent.strategy, 'rarest-word');

  // Alternative picks most common valid match.
  const alt = scoreTermFrequency('未知詞 / 我想搞掂', lookup, { unit: 'phrase', lexicon: mockMap });
  assert.equal(alt.rank, 1236);
  assert.equal(alt.tier, 'top3000');
  assert.equal(alt.matchedTerm, '搞掂');

  // Unranked token yields null rank.
  const rare = scoreTermFrequency('滷肉飯', lookup, { unit: 'word', lexicon: mockMap });
  assert.equal(rare.rank, null);
  assert.equal(rare.tier, 'rare');
  assert.equal(rare.strategy, 'unranked');
});

test('parseCifuSpokenText parses Cifu-v1 headers and 2-column TSV/CSV fallback', () => {
  const cifuSample = [
    'Word\tJyutPing\tAdultToChild\tAdultToChild (per million tokens)\tSpokenAdult\tSpokenAdult (per million tokens)',
    '係\thai6\t20948\t35687\t15318\t49407',
    '嘅\tge3\t2133\t3633\t7809\t25187',
    '我\tngo5\t10999\t18738\t7173\t23135',
    'OK\tok1\t10\t5\t50\t20',
  ].join('\n');
  const parsed = parseCifuSpokenText(cifuSample);
  assert.deepEqual(
    parsed.map((e) => ({ word: e.word, rank: e.rank, count: e.count })),
    [
      { word: '係', rank: 1, count: 15318 },
      { word: '嘅', rank: 2, count: 7809 },
      { word: '我', rank: 3, count: 7173 },
    ],
  );

  const simple = parseCifuSpokenText('食飯,400\n返工,900\n');
  assert.deepEqual(
    simple.map((e) => e.word),
    ['返工', '食飯'],
  );
});

test('createFrequencyManager loads bundled pack, persists Cifu upload in IDB, reloads, and resets cleanly', async () => {
  const db = makeKeyedMockDb();
  const mgr = createFrequencyManager({ openDatabase: async () => db });
  const bundled = { words: ['係', '我', '你', '返工'] };

  const meta0 = await mgr.init(bundled);
  assert.equal(meta0.source, 'bundled');
  assert.equal(meta0.customLoaded, false);
  assert.equal(mgr.getRank('係'), 1);
  assert.equal(mgr.getRank('搞掂'), null);

  const imported = await mgr.importCifuText(
    'Word\tSpokenAdult\n搞掂\t500\n返工\t120\n',
    { filename: 'Cifu-v1.txt', now: '2026-12-23T00:00:00Z' },
  );
  assert.equal(imported.entryCount, 2);
  assert.equal(mgr.getRank('搞掂'), 1);
  assert.equal(mgr.getRank('係'), null);
  assert.equal(mgr.getMeta().customLoaded, true);

  // Reloading in a fresh manager picks up persisted Cifu data from IDB.
  const mgr2 = createFrequencyManager({ openDatabase: async () => db });
  const meta2 = await mgr2.init(bundled);
  assert.equal(meta2.customLoaded, true);
  assert.equal(meta2.source, 'cifu');
  assert.equal(mgr2.getRank('搞掂'), 1);

  const cleared = await mgr2.clearCustomPack();
  assert.equal(cleared.customLoaded, false);
  assert.equal(cleared.source, 'bundled');
  assert.equal(mgr2.getRank('係'), 1);
  assert.equal(mgr2.getRank('搞掂'), null);
});

test('srsFsrs.getDueQueue keeps learning/overdue reviews first and sorts ONLY new cards by freq-asc', () => {
  const scheduler = createFsrsLiteScheduler();
  const nowIso = '2026-12-23T06:00:00Z';
  const cards = [
    { id: 'new_rare', hanzi: '滷肉飯' },
    { id: 'rev_due', hanzi: '返工' },
    { id: 'new_core', hanzi: '係' },
    { id: 'learn_now', hanzi: '好' },
    { id: 'new_mid', hanzi: '搞掂' },
  ];
  const records = {
    rev_due: createReviewRecord('rev_due', {
      state: 'review',
      stability: 3,
      difficulty: 5,
      intervalDays: 3,
      dueAt: '2026-12-22T06:00:00Z',
    }),
    learn_now: createReviewRecord('learn_now', {
      state: 'learning',
      stability: 0.4,
      difficulty: 5,
      intervalDays: 0.01,
      dueAt: '2026-12-23T05:50:00Z',
    }),
  };
  const ranks = { new_rare: null, rev_due: 400, new_core: 1, learn_now: 900, new_mid: 1200 };
  const ordered = scheduler.getDueQueue(cards, records, nowIso, {
    newCardOrder: 'freq-asc',
    getCardFreqRank: (c) => ranks[c.id],
  });
  assert.deepEqual(
    ordered.map((c) => c.id),
    ['learn_now', 'rev_due', 'new_core', 'new_mid', 'new_rare'],
  );
});

test('dictStore.lookup supports freqTier filter and sortByFreq ordering', async () => {
  const db = makeKeyedMockDb();
  const dict = createDictionaryManager({
    openDatabase: async () => db,
    adapters: [{
      id: 'stub',
      label: 'Stub',
      extensions: ['.txt'],
      parseText: () => [
        { hanzi: '滷肉飯', jyutping: 'lou5 juk6 faan6', meaning: 'braised pork rice', unit: 'word' },
        { hanzi: '食飯', jyutping: 'sik6 faan6', meaning: 'eat rice meal', unit: 'word' },
        { hanzi: '搞掂', jyutping: 'gaau2 dim6', meaning: 'finish rice task', unit: 'word' },
      ],
    }],
  });
  await dict.importFromText('stub', 'ignored');
  const ranks = new Map([['食飯', 445], ['搞掂', 1236]]);
  const getFreqInfo = (entry) => {
    const r = ranks.get(entry.hanzi) ?? null;
    return { rank: r, tier: rankToTier(r) };
  };

  const sorted = await dict.lookup('rice', { sortByFreq: true, getFreqInfo });
  assert.deepEqual(
    sorted.map((r) => r.hanzi),
    ['食飯', '搞掂', '滷肉飯'],
  );

  const coreOnly = await dict.lookup('', { freqTier: 'core500', sortByFreq: true, getFreqInfo });
  assert.deepEqual(coreOnly.map((r) => r.hanzi), ['食飯']);
});

test('taxonomyPills renders frequency tier pill first when frequency plugin has loaded words', async () => {
  const { DOM_FIELD_RENDERERS } = await import('../src/templates/fields.js');
  const makeNode = (tag) => {
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      title: '',
      style: {},
      children: [],
      append(...items) { this.children.push(...items); },
    };
    return node;
  };
  const doc = { createElement: makeNode, createTextNode: (t) => ({ textContent: t }) };
  const pillWrap = DOM_FIELD_RENDERERS.taxonomyPills(
    ['noun'],
    { hanzi: '返工', unit: 'word', pos: ['verb'] },
    {},
    {
      plugins: {
        frequency: {
          getMeta: () => ({ wordCount: 6000 }),
          scoreCard: () => ({ rank: 423, tier: 'core500', matchedTerm: '返工', strategy: 'exact' }),
        },
      },
    },
    doc,
  );
  assert.equal(pillWrap.children[0].className, 'tag-pill pill-freq-core500');
  assert.equal(pillWrap.children[0].textContent, 'Top 500');
  assert.match(pillWrap.children[0].title, /#423/);
  assert.equal(pillWrap.children[1].className, 'tag-pill pill-unit');
});

test('createDefaultPrefs persists highFreqFirst while stripping showPrivate, and createAppState tracks freq UI flags', async () => {
  const { createDefaultPrefs } = await import('../src/schema/review.js');
  const { createLocalStore } = await import('../src/storage/localStore.js');
  const { createAppState } = await import('../src/ui/state.js');

  const prefs = createDefaultPrefs({ highFreqFirst: false, showPrivate: true });
  assert.equal(prefs.highFreqFirst, false);
  assert.equal('showPrivate' in prefs, false);
  assert.equal(createDefaultPrefs({}).highFreqFirst, true);

  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const store = createLocalStore(storage);
  const app = createAppState({
    store,
    starterCards: [],
    plugins: {
      frequency: {
        scoreCard: () => ({ rank: 10, tier: 'core500', matchedTerm: '嘅', strategy: 'exact' }),
      },
    },
  });
  app.setFreqTierFilter('core500');
  assert.equal(app.getState().activeFreqTier, 'core500');
  app.setFreqTierFilter('invalid');
  assert.equal(app.getState().activeFreqTier, 'all');
  app.toggleBrowseGroupByFreq();
  assert.equal(app.getState().browseGroupByFreq, true);
  assert.equal(app.getState().prefs.highFreqFirst, true);
  app.toggleHighFreqFirst();
  assert.equal(app.getState().prefs.highFreqFirst, false);
  assert.equal(store.loadPrefs().highFreqFirst, false);
  app.notifyFrequencyChanged();
  assert.equal(app.getState().freqVersion, 1);
  assert.equal(app.getCardFrequency({ hanzi: '嘅' }).tier, 'core500');
});

test('normaliseCifuJyutping, normaliseCifuDefinition, and remote Cifu fetch persist readings and glosses', async () => {
  assert.equal(normaliseCifuJyutping('zik1hai6'), 'zik1 hai6');
  assert.equal(normaliseCifuJyutping('gam3|gam2'), 'gam3');
  assert.equal(normaliseCifuJyutping('dai6jat1'), 'dai6 jat1');
  assert.equal(normaliseCifuJyutping('NA'), '');
  assert.equal(normaliseCifuDefinition('good/well/Good|to be fond of'), 'good / well');
  assert.equal(normaliseCifuDefinition('null'), '');

  const cifuTsv = [
    'Word\tJyutPing\tSpokenAdult\tDefinition',
    '係\thai6\t15318\tto be/to connect',
    '嘅\tge3\t7809\tpossessive marker',
    '喺\thai2\t3704\tlocated at/in',
    '即係\tzik1hai6\t2930\tthat is/namely',
  ].join('\n');

  const parsed = parseCifuSpokenText(cifuTsv);
  assert.equal(parsed[3].word, '即係');
  assert.equal(parsed[3].jyutping, 'zik1 hai6');
  assert.equal(parsed[3].meaning, 'that is / namely');

  const db = makeKeyedMockDb();
  const freq = createFrequencyManager({ openDatabase: async () => db });
  const pack = REMOTE_FREQUENCY_PACKS.cifu;
  assert.equal(freq.listRemotePacks().length, 1);

  const seenUrls = [];
  const res = await freq.importFromRemote('cifu', {
    now: '2026-12-23T08:00:00Z',
    fetchImpl: async (url) => {
      seenUrls.push(url);
      if (url === pack.urls[0]) return { ok: false, status: 503, text: async () => '' };
      return { ok: true, text: async () => cifuTsv };
    },
  });
  assert.deepEqual(seenUrls, pack.urls);
  assert.equal(res.entryCount, 4);
  assert.equal(res.licence, 'GPL-3.0');
  assert.equal(freq.getEntry('即係').jyutping, 'zik1 hai6');

  // Fresh manager restores ranked entries + glosses from IndexedDB.
  const freqReloaded = createFrequencyManager({ openDatabase: async () => db });
  await freqReloaded.init({ words: [] });
  const core = freqReloaded.getRankedEntries({ tier: 'core500', limit: 10 });
  assert.deepEqual(core.map((r) => r.word), ['係', '嘅', '喺', '即係']);
  assert.equal(core[2].meaning, 'located at / in');
});

test('joinRankedWords left-joins dictionary readings, falls back to Cifu, fixes tier browse, and seeds Core 500 cards', async () => {
  const { createCcCantoAdapter } = await import('../src/plugins/dictAdapters.js');
  const { createLocalStore } = await import('../src/storage/localStore.js');
  const { createAppState } = await import('../src/ui/state.js');

  const db = makeKeyedMockDb();
  const dict = createDictionaryManager({
    openDatabase: async () => db,
    adapters: [createCcCantoAdapter()],
  });
  // Insert >300 dummy alphabetical entries before target ranked words to prove lookup uses by_hanzi.
  const fillers = Array.from({ length: 320 }, (_, i) => `一丁${i} 一丁${i} {jat1 ding1} /filler ${i}/`);
  const ccSample = [
    ...fillers,
    '係 系 [xi4] {hai6} /(verb) to be/',
    '嘅 慨 [kai3] {koi3} /indignant/',
    '嘅 嘅 [kai3] {ge3} /(final particle) possessive marker/',
    '即係 即系 [ji2 xi4] {zik1 hai6} /meaning; that is to say/',
  ].join('\n');
  await dict.importFromText('cc-canto', ccSample, { filename: 'cccanto-webdist.txt', now: '2026-12-23T08:00:00Z' });

  const ranked = [
    { word: '係', rank: 1, jyutping: 'hai6', meaning: 'to be' },
    { word: '嘅', rank: 2, jyutping: 'ge3', meaning: 'possessive marker' },
    { word: '喺', rank: 3, jyutping: 'hai2', meaning: 'located at / in' },
    { word: '即係', rank: 4, jyutping: 'zik1 hai6', meaning: 'namely' },
    { word: '冇字', rank: 5, jyutping: '', meaning: '' },
  ];

  const join = await dict.joinRankedWords(ranked, { includeFallback: true, limit: 500 });
  assert.equal(join.dictMatchedCount, 3);
  assert.equal(join.fallbackMatchedCount, 1);
  assert.equal(join.unmatchedCount, 1);
  // Picks CC-Canto ge3 reading matching Cifu rather than earlier koi3 reading.
  assert.equal(join.rows[1].entry.jyutping, 'ge3');
  assert.equal(join.rows[1].matchedFrom, 'dictionary');
  // Falls back cleanly to Cifu for missing words.
  assert.equal(join.rows[2].matchedFrom, 'cifu');
  assert.equal(join.rows[2].entry.source, 'cifu');

  // Empty-query Top 500 browse returns strict spoken-rank order despite 320 earlier alphabetical rows.
  const browsed = await dict.lookup('', { freqTier: 'core500', rankedEntries: ranked, limit: 10 });
  assert.deepEqual(browsed.map((e) => e.hanzi), ['係', '嘅', '喺', '即係']);

  // Seed Core 500 skipping duplicates and preserving honest field-level provenance.
  const batch = buildSeedCardsFromJoin(join, {
    existingCards: [{ hanzi: '係' }],
    limit: 50,
    category: 'Core 500',
    now: '2026-12-23T08:00:00Z',
  });
  assert.equal(batch.skippedExistingCount, 1);
  assert.equal(batch.remainingCount, 3);
  assert.deepEqual(batch.cards.map((c) => c.hanzi), ['嘅', '喺', '即係']);
  assert.equal(batch.cards[0].provenance.upstream, 'cc-canto');
  assert.equal(batch.cards[0].provenance.licence, 'CC BY-SA 3.0');
  assert.equal(batch.cards[1].provenance.upstream, 'cifu');
  assert.equal(batch.cards[1].provenance.licence, 'GPL-3.0');
  for (const card of batch.cards) {
    assert.equal(card.category, 'Core 500');
    assert.deepEqual(card.provenance.editedFields, []);
    assert.deepEqual(card.provenance.addedFields, []);
    assert.equal(validateCard(card).ok, true);
  }

  const mem = new Map();
  const store = createLocalStore({
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  });
  const app = createAppState({ store, starterCards: [] });
  app.addCards(batch.cards, {
    activeCategory: 'Core 500',
    expandFirst: false,
    notice: 'Added 3 Core 500 words.',
  });
  assert.equal(app.getState().activeCategory, 'Core 500');
  assert.equal(app.getState().expandedId, null);
  assert.equal(app.getState().browseNotice, 'Added 3 Core 500 words.');
  assert.equal(app.getState().cards.length, 3);
});

