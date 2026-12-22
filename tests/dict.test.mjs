import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCcCantoAdapter,
  createWordsHkAdapter,
  detectDictionaryAdapterId,
  parseCsvRows,
} from '../src/plugins/dictAdapters.js';
import { createDictionaryManager, enrichRawEntryToCardDraft } from '../src/plugins/dictStore.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { createAppState } from '../src/ui/state.js';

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

test('createCcCantoAdapter parses CEDICT lines, variants, readings-only, and TSV fallback', () => {
  const adapter = createCcCantoAdapter();
  const sample = [
    '\uFEFF# CC-Canto sample comment',
    '',
    '凍檸茶 冻柠茶 [dong4 ning2 cha2] {dung3 ning4 caa4} /iced lemon tea/HK cafe drink/',
    '茶餐廳 茶餐厅 {caa4 caan1 teng1} /Hong Kong-style cafe/',
    '奶茶 奶茶 [nai3 cha2] {naai5 caa4} /milk tea/',
    '食飯 {sik6 faan6} /to eat a meal/',
    '好味 {hou2 mei6}',
    'Traditional\tJyutping\tMeaning\tNote',
    '唔該\tm4 goi1\tPlease / excuse me\tPolite request',
    'malformed line with no reading',
  ].join('\n');

  const parsed = adapter.parseText(sample);
  assert.equal(parsed.length, 6);

  assert.deepEqual(parsed[0], {
    hanzi: '凍檸茶',
    jyutping: 'dung3 ning4 caa4',
    meaning: 'iced lemon tea / HK cafe drink',
    notes: 'Simplified: 冻柠茶',
  });
  assert.equal(parsed[1].hanzi, '茶餐廳');
  assert.equal(parsed[1].jyutping, 'caa4 caan1 teng1');
  assert.equal(parsed[1].notes, 'Simplified: 茶餐厅');
  assert.equal(parsed[2].notes, '');
  assert.equal(parsed[3].meaning, 'to eat a meal');
  assert.equal(parsed[4].jyutping, 'hou2 mei6');
  assert.equal(parsed[4].meaning, '');
  assert.deepEqual(parsed[5], {
    hanzi: '唔該',
    jyutping: 'm4 goi1',
    meaning: 'Please / excuse me',
    notes: 'Polite request',
  });
});

test('parseCsvRows and createWordsHkAdapter handle JSON, RFC-4180 CSV, variants, and headerless rows', () => {
  const rows = parseCsvRows('\uFEFFa,"b, c","say ""hi"""\r\n"line1\nline2",d,e\n\n');
  assert.deepEqual(rows, [
    ['a', 'b, c', 'say "hi"'],
    ['line1\nline2', 'd', 'e'],
  ]);

  const adapter = createWordsHkAdapter();

  const jsonArray = adapter.parseText(
    JSON.stringify([
      {
        variants: [{ w: '茶餐廳', p: 'caa4 caan1 teng1' }],
        eng: ['Hong Kong cafe', 'cha chaan teng'],
        register: 'noun',
      },
      {
        traditional: '埋單:maai4 daan1',
        english: 'ask for the bill',
        yue: '食完飯叫結帳',
      },
      { invalid: true },
    ]),
  );
  assert.equal(jsonArray.length, 2);
  assert.equal(jsonArray[0].hanzi, '茶餐廳');
  assert.equal(jsonArray[0].jyutping, 'caa4 caan1 teng1');
  assert.equal(jsonArray[0].meaning, 'Hong Kong cafe / cha chaan teng');
  assert.equal(jsonArray[0].register, 'noun');
  assert.equal(jsonArray[1].hanzi, '埋單');
  assert.equal(jsonArray[1].jyutping, 'maai4 daan1');

  const jsonWrapped = adapter.parseText(
    JSON.stringify({
      entries: [{ hanzi: '好味', jyutping: 'hou2 mei6', meaning: 'delicious' }],
    }),
  );
  assert.equal(jsonWrapped.length, 1);
  assert.equal(jsonWrapped[0].hanzi, '好味');

  assert.deepEqual(adapter.parseText('{bad json'), []);

  const csvSample = [
    '詞頭,粵拼,英文,literal,粵語解釋,詞性',
    '"凍檸茶:dung3 ning4 caa4","","iced lemon tea, HK style","iced lemon tea","茶餐廳常見飲品","noun"',
    '"奶茶","naai5 caa4","milk tea","milk tea","港式""絲襪""奶茶","noun"',
  ].join('\n');
  const csvParsed = adapter.parseText(csvSample);
  assert.equal(csvParsed.length, 2);
  assert.equal(csvParsed[0].hanzi, '凍檸茶');
  assert.equal(csvParsed[0].jyutping, 'dung3 ning4 caa4');
  assert.equal(csvParsed[0].meaning, 'iced lemon tea, HK style');
  assert.equal(csvParsed[1].notes, '港式"絲襪"奶茶');

  const contentFallback = adapter.parseText(
    'headword,content\n"落單:lok6 daan1","(pos:動詞)(label:口語)\neng: place an order\nyue: 同侍應講要咩嘢食"\n"個:go3","(pos:量詞)\neng: general classifier"\n"唔洗客氣:m4 sai2 haak3 hei3","(pos:短語)\neng: you are welcome"',
  );
  assert.equal(contentFallback.length, 3);
  assert.equal(contentFallback[0].meaning, 'place an order');
  assert.equal(contentFallback[0].notes, '同侍應講要咩嘢食');
  assert.deepEqual(contentFallback[0].pos, ['verb']);
  assert.equal(contentFallback[0].register, '口語');
  assert.deepEqual(contentFallback[1].pos, ['classifier']);
  assert.equal(contentFallback[2].unit, 'phrase');

  const headerless = adapter.parseText('食飯,sik6 faan6,"eat a meal, dine"');
  assert.equal(headerless.length, 1);
  assert.equal(headerless[0].hanzi, '食飯');
  assert.equal(headerless[0].meaning, 'eat a meal, dine');
});

test('detectDictionaryAdapterId checks extensions and content signatures', () => {
  assert.equal(detectDictionaryAdapterId('dict.json', ''), 'words-hk');
  assert.equal(detectDictionaryAdapterId('dict.csv', ''), 'words-hk');
  assert.equal(detectDictionaryAdapterId('cc.u8', ''), 'cc-canto');
  assert.equal(detectDictionaryAdapterId('cc.cedict', ''), 'cc-canto');
  assert.equal(detectDictionaryAdapterId('raw.txt', '[{"hanzi":"好"}]'), 'words-hk');
  assert.equal(detectDictionaryAdapterId('raw.txt', '凍檸茶 {dung3 ning4 caa4} /iced lemon tea/'), 'cc-canto');
  assert.equal(detectDictionaryAdapterId('raw.txt', 'traditional,jyutping,english\n'), 'words-hk');
  assert.equal(detectDictionaryAdapterId('unknown.txt', 'plain text'), 'cc-canto');
});

test('createDictionaryManager replaces cleanly, guards empty imports, and ranks multi-token lookups', async () => {
  const db = makeMockDb();
  const manager = createDictionaryManager({
    adapters: [createCcCantoAdapter(), createWordsHkAdapter()],
    openDatabase: async () => db,
  });

  const progress = [];
  const firstImport = await manager.importFromText(
    'cc-canto',
    [
      '奶茶 奶茶 {naai5 caa4} /milk tea/',
      '凍檸茶 冻柠茶 {dung3 ning4 caa4} /iced lemon tea/',
      '檸檬水 柠檬水 {ling4 mung1 seoi2} /fresh lemon water/',
      '茶餐廳 茶餐厅 {caa4 caan1 teng1} /Hong Kong cafe/',
    ].join('\n'),
    {
      filename: 'sample-cccanto.txt',
      batchSize: 2,
      replaceExisting: true,
      onProgress: (p) => progress.push(p),
      now: NOW,
    },
  );
  assert.equal(firstImport.entryCount, 4);
  assert.deepEqual(progress, [
    { processed: 2, total: 4 },
    { processed: 4, total: 4 },
  ]);

  const multiToken = await manager.lookup('lemon tea');
  assert.equal(multiToken[0].hanzi, '凍檸茶');
  assert.equal(multiToken.length, 3);

  assert.equal((await manager.lookup('caa4 caan1 teng1'))[0].hanzi, '茶餐廳');
  assert.equal((await manager.lookup('茶餐廳'))[0].jyutping, 'caa4 caan1 teng1');

  const emptyImport = await manager.importFromText('cc-canto', '# only comment\n', {
    filename: 'empty.txt',
    now: NOW,
  });
  assert.equal(emptyImport.entryCount, 0);
  assert.equal((await manager.getMeta()).entryCount, 4);

  const replaced = await manager.importFromText(
    'words-hk',
    JSON.stringify([
      { hanzi: '好味', jyutping: 'hou2 mei6', meaning: 'delicious', register: 'adj' },
      { hanzi: '飲茶', jyutping: 'jam2 caa4', meaning: 'dim sum tea', pos: ['verb'], unit: 'word' },
      { hanzi: '唔洗客氣', jyutping: 'm4 sai2 haak3 hei3', meaning: 'you are welcome', pos: ['verb'], unit: 'phrase' },
    ]),
    { filename: 'whk.json', replaceExisting: true, now: NOW },
  );
  assert.equal(replaced.entryCount, 3);
  assert.equal((await manager.getMeta()).entryCount, 3);
  assert.deepEqual(await manager.lookup('凍檸茶'), []);

  // Empty-query browse by POS and unit via IndexedDB indexes.
  assert.deepEqual((await manager.lookup('', { pos: 'adjective' })).map((e) => e.hanzi), ['好味']);
  assert.deepEqual((await manager.lookup('', { unit: 'phrase' })).map((e) => e.hanzi), ['唔洗客氣']);
  assert.deepEqual((await manager.lookup('', { pos: 'verb', unit: 'word' })).map((e) => e.hanzi), ['飲茶']);

  const enriched = enrichRawEntryToCardDraft(
    { hanzi: '好味', jyutping: 'hou2 mei6', meaning: 'delicious', register: 'colloquial, adj' },
    { now: NOW },
  );
  assert.equal(enriched.source, 'dictionary');
  assert.equal(enriched.unit, 'word');
  assert.deepEqual(enriched.pos, ['adjective']);
  assert.deepEqual(enriched.tags, ['colloquial']);
});

test('createAppState.startAddFromDraft preserves dictionary source and clears draftCard on save', () => {
  const mem = new Map();
  const store = createLocalStore({
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
  });
  const app = createAppState({ store, starterCards: [] });
  app.setTab('dict');

  const draft = enrichRawEntryToCardDraft(
    { hanzi: '茶餐廳', jyutping: 'caa4 caan1 teng1', meaning: 'Hong Kong cafe', register: 'noun' },
    { visibility: 'public', now: NOW },
  );
  app.startAddFromDraft(draft);
  assert.equal(app.getState().activeTab, 'browse');
  assert.equal(app.getState().formOpen, true);
  assert.equal(app.getState().draftCard.hanzi, '茶餐廳');

  const saved = app.saveCard({
    hanzi: '茶餐廳',
    jyutping: 'caa4 caan1 teng1',
    meaning: 'Hong Kong-style cafe',
    category: 'Food',
    visibility: 'public',
    tags: 'noun, hk',
  });
  assert.equal(saved.source, 'dictionary');
  assert.equal(app.getState().draftCard, null);
  assert.equal(app.getState().formOpen, false);
  assert.equal(app.getState().browseNotice, 'Dictionary phrase saved.');

  const privateDraft = enrichRawEntryToCardDraft(
    { hanzi: '秘密', jyutping: 'bei3 mat6', meaning: 'secret' },
    { visibility: 'private', now: NOW },
  );
  app.startAddFromDraft(privateDraft);
  const savedPriv = app.saveCard({
    hanzi: '秘密',
    jyutping: 'bei3 mat6',
    meaning: 'secret',
    visibility: 'private',
  });
  assert.equal(savedPriv.source, 'dictionary');
  assert.equal(savedPriv.visibility, 'private');
  assert.equal(app.getVisibleCards().length, 1);
  assert.match(app.getState().browseNotice, /Saved privately/);
});
