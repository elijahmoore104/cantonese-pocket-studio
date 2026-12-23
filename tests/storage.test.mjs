import assert from 'node:assert/strict';
import test from 'node:test';
import { createCard } from '../src/schema/card.js';
import { createReviewRecord } from '../src/schema/review.js';
import { initIdbSchema, isIndexedDbAvailable, openDb } from '../src/storage/idb.js';
import { IDB_STORES, LEGACY_V1_KEY, PREFS_STORAGE_KEY } from '../src/storage/keys.js';
import { createLocalStore } from '../src/storage/localStore.js';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

const NOW = '2026-12-22T09:00:00Z';

const SAMPLE_STARTERS = [
  createCard({ id: 'p1', hanzi: '冇問題', jyutping: 'mou5 man6 tai4', meaning: 'No problem', source: 'starter' }, { now: NOW }),
  createCard({ id: 'p2', hanzi: '靚女', jyutping: 'leng3 neoi2', meaning: 'Pretty girl', source: 'starter' }, { now: NOW }),
];

test('localStore bootstraps fresh install and reloads persisted v2 state', () => {
  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);

  const boot = store.bootstrapStore(SAMPLE_STARTERS, { now: NOW });
  assert.equal(boot.migration.migrated, false);
  assert.equal(boot.migration.reason, 'fresh-install');
  assert.equal(boot.cardsSnapshot.cards.length, 2);
  assert.equal(boot.prefs.frontMode, 'hanzi');

  const secondBoot = store.bootstrapStore(SAMPLE_STARTERS, { now: NOW });
  assert.equal(secondBoot.migration.migrated, false);
  assert.equal(secondBoot.migration.reason, 'already-v2');
  assert.equal(secondBoot.cardsSnapshot.cards.length, 2);
});

test('savePrefs strips ephemeral showPrivate so private cards reset to hidden (Decision 2A)', () => {
  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);

  const saved = store.savePrefs({ frontMode: 'meaning', speechRate: 1.0, showPrivate: true });
  assert.equal(saved.frontMode, 'meaning');
  assert.equal(saved.speechRate, 1.0);
  assert.equal('showPrivate' in saved, false);

  const raw = JSON.parse(storage.getItem(PREFS_STORAGE_KEY));
  assert.equal('showPrivate' in raw, false);
  assert.equal('showPrivate' in store.loadPrefs(), false);
});

test('exportBundle fails closed on private cards and strips private SRS keys by default', () => {
  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);

  store.saveCards([
    SAMPLE_STARTERS[0],
    createCard(
      { id: 'priv_1', hanzi: '私語', jyutping: 'si1 jyu5', meaning: 'Private note', visibility: 'private' },
      { now: NOW },
    ),
  ], { now: NOW });
  store.saveSrs({
    p1: createReviewRecord('p1', { state: 'mastered', legacyMastered: true, reps: 3 }),
    priv_1: createReviewRecord('priv_1', { state: 'mastered', legacyMastered: true, reps: 5 }),
  }, { now: NOW });

  const pub = store.exportBundle({ now: NOW });
  assert.equal(pub.includesPrivate, false);
  assert.deepEqual(pub.cards.map((c) => c.id), ['p1']);
  assert.deepEqual(Object.keys(pub.srs.records), ['p1']);

  const full = store.exportBundle({ includePrivate: true, now: NOW });
  assert.equal(full.includesPrivate, true);
  assert.deepEqual(full.cards.map((c) => c.id), ['p1', 'priv_1']);
  assert.deepEqual(Object.keys(full.srs.records), ['p1', 'priv_1']);

  // Round-trip import into a clean store preserves private card & SRS.
  const otherStore = createLocalStore(makeMemoryStorage());
  otherStore.importBundle(JSON.stringify(full), { now: NOW });
  assert.deepEqual(otherStore.loadCards().cards.map((c) => c.id), ['p1', 'priv_1']);
  assert.equal(otherStore.loadSrs().records.priv_1.reps, 5);
});

test('importBundle migrates legacy v1 JSON and resetCards respects preserve flags', () => {
  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);

  const legacy = {
    phrases: [
      { id: 'p1', hanzi: '冇問題', jyutping: 'mou5 man6 tai4', meaning: 'No problem' },
      { id: 'u_9', hanzi: '唔該晒', jyutping: 'm4 goi1 saai3', meaning: 'Thanks a lot' },
    ],
    mastered: { p1: true },
  };
  const imported = store.importBundle(JSON.stringify(legacy), {
    starterIds: new Set(['p1']),
    now: NOW,
  });
  assert.equal(imported.migratedFrom, 1);
  assert.equal(imported.cardsSnapshot.cards.length, 2);

  // Add a private card then test preservePrivate.
  store.saveCards([
    ...imported.cardsSnapshot.cards,
    createCard({ id: 'priv_2', hanzi: '秘密', jyutping: 'bei3 mat6', meaning: 'Secret', visibility: 'private' }, { now: NOW }),
  ], { now: NOW });

  const afterResetKeepPrivate = store.resetCards(SAMPLE_STARTERS, { preservePrivate: true, now: NOW });
  assert.deepEqual(afterResetKeepPrivate.cards.map((c) => c.id), ['p1', 'p2', 'priv_2']);
  assert.equal(store.loadSrs().records.p1.state, 'mastered');

  const afterFullReset = store.resetCards(SAMPLE_STARTERS, { resetSrs: true, now: NOW });
  assert.deepEqual(afterFullReset.cards.map((c) => c.id), ['p1', 'p2']);
  assert.deepEqual(store.loadSrs().records, {});

  // Ensure LEGACY_V1_KEY is untouched.
  assert.equal(storage.getItem(LEGACY_V1_KEY), null);
});

test('idb wrapper degrades cleanly in Node and initIdbSchema defines expected stores & indexes', async () => {
  assert.equal(isIndexedDbAvailable(undefined), false);
  await assert.rejects(() => openDb({ idbFactory: undefined }), /IndexedDB is unavailable/);

  const created = new Map();
  const mockDb = {
    objectStoreNames: {
      contains: (name) => created.has(name),
    },
    createObjectStore(name, opts) {
      const storeMeta = { name, opts, indexes: [] };
      created.set(name, storeMeta);
      return {
        createIndex(indexName, keyPath, indexOpts) {
          storeMeta.indexes.push({ indexName, keyPath, indexOpts });
        },
      };
    },
  };

  initIdbSchema(mockDb);

  assert.deepEqual(
    Array.from(created.keys()).sort(),
    [
      IDB_STORES.AUDIO_BLOBS,
      IDB_STORES.DICT_ENTRIES,
      IDB_STORES.DICT_META,
      IDB_STORES.FREQ_ENTRIES,
      IDB_STORES.FREQ_META,
      IDB_STORES.STROKES,
    ].sort(),
  );

  assert.equal(created.get(IDB_STORES.DICT_ENTRIES).opts.keyPath, 'id');
  assert.equal(created.get(IDB_STORES.DICT_META).opts.keyPath, 'id');
  assert.equal(created.get(IDB_STORES.FREQ_ENTRIES).opts.keyPath, 'word');
  assert.equal(created.get(IDB_STORES.FREQ_META).opts.keyPath, 'id');
  assert.deepEqual(created.get(IDB_STORES.FREQ_ENTRIES).indexes, [
    { indexName: 'by_rank', keyPath: 'rank', indexOpts: { unique: false } },
  ]);
  assert.equal(created.get(IDB_STORES.STROKES).opts.keyPath, 'char');
  assert.equal(created.get(IDB_STORES.AUDIO_BLOBS).opts.keyPath, 'key');

  assert.deepEqual(created.get(IDB_STORES.DICT_ENTRIES).indexes, [
    { indexName: 'by_hanzi', keyPath: 'hanzi', indexOpts: { unique: false } },
    { indexName: 'by_jyutping', keyPath: 'jyutpingNorm', indexOpts: { unique: false } },
    { indexName: 'by_meaning_token', keyPath: 'meaningTokens', indexOpts: { unique: false, multiEntry: true } },
    { indexName: 'by_source', keyPath: 'source', indexOpts: { unique: false } },
    { indexName: 'by_unit', keyPath: 'unit', indexOpts: { unique: false } },
    { indexName: 'by_pos', keyPath: 'pos', indexOpts: { unique: false, multiEntry: true } },
    { indexName: 'by_char', keyPath: 'chars', indexOpts: { unique: false, multiEntry: true } },
  ]);

  // Simulate upgrading an existing v1 database that already has dict_entries and 4 indexes.
  const existingIndexes = new Set(['by_hanzi', 'by_jyutping', 'by_meaning_token', 'by_source']);
  const addedOnUpgrade = [];
  const upgradeStore = {
    indexNames: { contains: (name) => existingIndexes.has(name) },
    createIndex(indexName, keyPath, indexOpts) {
      existingIndexes.add(indexName);
      addedOnUpgrade.push({ indexName, keyPath, indexOpts });
    },
  };
  const v1Db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() { throw new Error('Should not recreate existing store'); },
  };
  const upgradeTx = {
    objectStore: (name) => (name === IDB_STORES.DICT_ENTRIES ? upgradeStore : null),
  };

  initIdbSchema(v1Db, upgradeTx);
  assert.deepEqual(addedOnUpgrade, [
    { indexName: 'by_unit', keyPath: 'unit', indexOpts: { unique: false } },
    { indexName: 'by_pos', keyPath: 'pos', indexOpts: { unique: false, multiEntry: true } },
    { indexName: 'by_char', keyPath: 'chars', indexOpts: { unique: false, multiEntry: true } },
  ]);
});
