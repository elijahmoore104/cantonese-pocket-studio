import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoopStrokeProvider, createPluginRegistry } from '../src/plugins/contracts.js';
import {
  createDictionaryManager,
  enrichRawEntryToCardDraft,
  normaliseRawDictEntry,
  tokeniseMeaning,
} from '../src/plugins/dictStore.js';
import { parseGeminiBatch, parseGeminiLine } from '../src/plugins/geminiImporter.js';
import { createLegacyMasteryScheduler } from '../src/plugins/srsLegacy.js';
import { createCard } from '../src/schema/card.js';
import { REVIEW_RATINGS } from '../src/schema/review.js';

const NOW = '2026-12-22T14:00:00Z';

function makeMockDb() {
  const stores = new Map([
    ['dict_entries', new Map()],
    ['dict_meta', new Map()],
  ]);

  function getStore(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  }

  function makeReq(result) {
    const req = { result, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  }

  return {
    close() {},
    transaction(storeName) {
      const store = getStore(storeName);
      const tx = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore() {
          return {
            get: (key) => makeReq(store.get(key)),
            put: (value) => {
              store.set(value.id, value);
              const req = makeReq(value.id);
              queueMicrotask(() => tx.oncomplete?.());
              return req;
            },
            clear: () => {
              store.clear();
              return makeReq(undefined);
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

test('createPluginRegistry wires live stroke provider while noop stub remains disabled', async () => {
  const plugins = createPluginRegistry();
  assert.equal(plugins.strokes.enabled, true);
  assert.equal(plugins.strokes.id, 'hanzi-writer-data');
  assert.equal(plugins.srs.engine, 'mastery-v1');
  assert.equal(plugins.geminiImporter.id, 'gemini-line');
  assert.deepEqual(
    plugins.dictionary.listAdapters().map((a) => a.id),
    ['cc-canto', 'words-hk'],
  );

  const noop = createNoopStrokeProvider();
  assert.equal(noop.enabled, false);
  assert.equal(await noop.getCharStrokes('粵'), null);
  assert.equal(await noop.isCached('粵'), false);
  assert.deepEqual(await noop.prefetchPhrase('粵語'), { cached: 0, skipped: 0 });
});

test('createLegacyMasteryScheduler handles all 4 ratings and preserves FSRS fields', () => {
  const sched = createLegacyMasteryScheduler();
  const initial = {
    ...sched.createRecord('p1'),
    stability: 4.5,
    difficulty: 5.2,
    ease: 2.3,
    intervalDays: 6,
  };

  const afterGood = sched.review(initial, REVIEW_RATINGS.GOOD, NOW);
  assert.equal(afterGood.state, 'mastered');
  assert.equal(afterGood.legacyMastered, true);
  assert.equal(afterGood.reps, 1);
  assert.equal(afterGood.stability, 4.5);
  assert.equal(afterGood.difficulty, 5.2);
  assert.equal(afterGood.ease, 2.3);
  assert.equal(afterGood.intervalDays, 6);

  const afterHard = sched.review(afterGood, REVIEW_RATINGS.HARD, NOW);
  assert.equal(afterHard.state, 'learning');
  assert.equal(afterHard.legacyMastered, false);
  assert.equal(afterHard.lapses, 1);

  const afterEasy = sched.review(afterHard, REVIEW_RATINGS.EASY, NOW);
  assert.equal(afterEasy.state, 'mastered');
  assert.equal(afterEasy.reps, 2);

  const afterAgain = sched.review(afterEasy, REVIEW_RATINGS.AGAIN, NOW);
  assert.equal(afterAgain.state, 'learning');
  assert.equal(afterAgain.lapses, 2);

  assert.deepEqual(sched.previewIntervals(), {
    again: 'Review',
    hard: 'Review',
    good: 'Mastered',
    easy: 'Mastered',
  });

  const due = sched.getDueQueue(
    [
      createCard({ id: 'p1', hanzi: '甲', jyutping: 'gaap3', meaning: 'A' }, { now: NOW }),
      createCard({ id: 'p2', hanzi: '乙', jyutping: 'jyut3', meaning: 'B' }, { now: NOW }),
    ],
    { p1: afterEasy, p2: afterAgain },
  );
  assert.deepEqual(due.map((c) => c.id), ['p2']);
});

test('parseGeminiLine and parseGeminiBatch parse, lint, detect duplicates, and honour visibility', () => {
  const full = parseGeminiLine(
    '- `靚女 | leng3 neoi2 | Pretty girl | pretty woman | Tone shift note`',
    { visibility: 'private', category: 'Affectionate', now: NOW },
  );
  assert.equal(full.ok, true);
  assert.equal(full.draft.source, 'gemini');
  assert.equal(full.draft.visibility, 'private');
  assert.equal(full.draft.category, 'Affectionate');
  assert.equal(full.draft.notes, 'Tone shift note');
  assert.deepEqual(full.warnings, []);

  const shortLine = parseGeminiLine('冇問題 | mou5 man6 tai4 | No problem', { now: NOW });
  assert.equal(shortLine.ok, true);
  assert.equal(shortLine.draft.literal, '');
  assert.equal(shortLine.draft.visibility, 'public');

  const euWarn = parseGeminiLine('吹水 | ceui1 seui2 | Bluffing', { now: NOW });
  assert.equal(euWarn.ok, true);
  assert.equal(euWarn.warnings.length, 2);

  const missing = parseGeminiLine('食飯未', { now: NOW });
  assert.equal(missing.ok, false);
  assert.equal(missing.draft, null);
  assert.equal(missing.errors.length, 2);

  const batch = parseGeminiBatch(
    '# heading\n\n冇問題 | mou5 man6 tai4 | No problem\n早晨 | zou2 san4 | Good morning\ninvalid-line',
    { existingHanzi: new Set(['冇問題']), now: NOW },
  );
  assert.equal(batch.validDrafts.length, 2);
  assert.equal(batch.errorCount, 1);
  assert.equal(batch.duplicateCount, 1);
  assert.equal(batch.results[0].duplicate, true);

  // Markdown bold/code cells, table border pipes, header/divider rows, and extra pipes in notes.
  const mdTable = [
    '| Traditional | Jyutping | Meaning | Literal | Note |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **食飯未呀？** | `sik6 faan6 mei6 aa3?` | *Have you eaten?* | eat-rice not-yet? | Casual | alt: 食咗未 |',
  ].join('\n');
  const mdBatch = parseGeminiBatch(mdTable, { now: NOW });
  assert.equal(mdBatch.errorCount, 0);
  assert.equal(mdBatch.validDrafts.length, 1);
  assert.equal(mdBatch.validDrafts[0].hanzi, '食飯未呀？');
  assert.equal(mdBatch.validDrafts[0].jyutping, 'sik6 faan6 mei6 aa3?');
  assert.equal(mdBatch.validDrafts[0].meaning, 'Have you eaten?');
  assert.equal(mdBatch.validDrafts[0].notes, 'Casual | alt: 食咗未');
});

test('createAppState.addCards imports bulk drafts while keeping private cards hidden', async () => {
  const { createLocalStore } = await import('../src/storage/localStore.js');
  const { createAppState } = await import('../src/ui/state.js');
  const mem = new Map();
  const store = createLocalStore({
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
  });
  const app = createAppState({ store, starterCards: [] });

  app.addCards([
    { hanzi: '早晨', jyutping: 'zou2 san4', meaning: 'Good morning', visibility: 'private' },
    { hanzi: '唔該', jyutping: 'm4 goi1', meaning: 'Please / thanks', visibility: 'private' },
  ]);
  assert.equal(app.getState().cards.length, 2);
  assert.equal(app.getVisibleCards().length, 0);
  assert.equal(app.getPrivateCount(), 2);
  assert.match(app.getState().browseNotice, /2 private phrase\(s\)/);

  app.addCards([{ hanzi: '好呀', jyutping: 'hou2 aa3', meaning: 'Okay!', visibility: 'public' }]);
  assert.equal(app.getVisibleCards().length, 1);
  assert.equal(app.getState().pasteOpen, false);
});

test('dictStore normalises, enriches, validates adapters, and round-trips through IndexedDB mock', async () => {
  assert.deepEqual(tokeniseMeaning('A nice, NICE iced lemon tea!'), ['nice', 'iced', 'lemon', 'tea']);
  const entry = normaliseRawDictEntry(
    { hanzi: '凍檸茶', jyutping: 'dung3  ning4  caa4', meaning: 'Iced lemon tea', notes: 'Cha chaan teng classic' },
    'cc-canto',
  );
  assert.equal(entry.jyutpingNorm, 'dung3 ning4 caa4');
  assert.equal(entry.id, 'cc-canto:凍檸茶:dung3 ning4 caa4');

  const draft = enrichRawEntryToCardDraft(entry, { category: 'Food', visibility: 'private', now: NOW });
  assert.equal(draft.source, 'dictionary');
  assert.equal(draft.category, 'Food');
  assert.equal(draft.visibility, 'private');

  const db = makeMockDb();
  const manager = createDictionaryManager({ openDatabase: async () => db });
  assert.throws(() => manager.registerAdapter({ id: 'bad' }), /Dictionary adapter requires/);

  manager.registerAdapter({
    id: 'mock-tsv',
    label: 'Mock Dictionary',
    extensions: ['.txt'],
    parseText: (text) => text.split('\n').filter(Boolean).map((line) => {
      const [hanzi, jyutping, meaning] = line.split('|');
      return { hanzi, jyutping, meaning };
    }),
  });

  const imported = await manager.importFromText(
    'mock-tsv',
    '凍檸茶|dung3 ning4 caa4|Iced lemon tea\n奶茶|naai5 caa4|Milk tea',
    { filename: 'sample.txt', now: NOW },
  );
  assert.equal(imported.entryCount, 2);
  assert.equal((await manager.getMeta()).entryCount, 2);
  assert.equal((await manager.lookup('凍檸茶')).length, 1);
  assert.equal((await manager.lookup('naai5 caa4')).length, 1);
  assert.equal((await manager.lookup('tea')).length, 2);

  await manager.clearDictionary();
  assert.equal(await manager.getMeta(), undefined);
  assert.deepEqual(await manager.lookup('tea'), []);
});

test('segmenter splits spoken phrases/sentences, honours custom lexicon, and skips single words', async () => {
  const { createCantoneseSegmenter, extractBreakdownTerms, segmentCantonese } =
    await import('../src/plugins/segmenter.js');
  const plugins = createPluginRegistry();
  assert.equal(plugins.segmenter.id, 'cantonese-segmenter');

  assert.deepEqual(segmentCantonese('你好幸福呀！'), ['你好', '幸福', '呀']);
  assert.deepEqual(segmentCantonese('阻住個地球轉！'), ['阻住', '個', '地球', '轉']);
  assert.deepEqual(
    segmentCantonese('我好想飲港式奶茶', { lexicon: new Set(['港式奶茶']) }),
    ['我', '好', '想', '飲', '港式奶茶'],
  );

  const seg = createCantoneseSegmenter();
  assert.deepEqual(seg.getCardTerms({ unit: 'word', hanzi: '靚女' }), []);
  assert.deepEqual(extractBreakdownTerms({ unit: 'phrase', hanzi: '唔洗客氣' }), ['唔洗', '客氣']);
  assert.deepEqual(extractBreakdownTerms({ unit: 'sentence', hanzi: '唔該！' }), []);
});

test('createAppState manages unit/POS filters and pending dictionary lookup hand-off', async () => {
  const { createLocalStore } = await import('../src/storage/localStore.js');
  const { createAppState } = await import('../src/ui/state.js');
  const mem = new Map();
  const store = createLocalStore({
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
  });
  const app = createAppState({ store, starterCards: [] });

  assert.equal(app.getState().activeUnit, 'all');
  assert.equal(app.getState().activePos, 'all');
  assert.equal(app.getState().dictReady, false);

  app.setUnitFilter('sentence');
  app.setPosFilter('particle');
  app.setDictReady(true);
  assert.equal(app.getState().activeUnit, 'sentence');
  assert.equal(app.getState().activePos, 'particle');
  assert.equal(app.getState().dictReady, true);

  app.openDictLookup('幸福');
  assert.equal(app.getState().activeTab, 'dict');
  assert.equal(app.consumePendingDictQuery(), '幸福');
  assert.equal(app.consumePendingDictQuery(), null);
});
