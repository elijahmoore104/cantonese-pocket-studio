import assert from 'node:assert/strict';
import test from 'node:test';
import { createCard } from '../src/schema/card.js';
import { validateCardsSnapshot, validateSrsSnapshot } from '../src/schema/validate.js';
import {
  CARDS_STORAGE_KEY,
  LEGACY_V1_BACKUP_KEY,
  LEGACY_V1_KEY,
  SRS_STORAGE_KEY,
} from '../src/storage/keys.js';
import {
  UnsupportedSchemaVersionError,
  detectSnapshotVersion,
  migrateLocalStorageIfNeeded,
  migrateSnapshot,
  syncStarterCards,
} from '../src/storage/migrate.js';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const FIXED_NOW = '2026-12-22T09:00:00Z';

test('migrateLocalStorageIfNeeded migrates v1 phrases + mastered with backup and idempotency', () => {
  const v1Payload = {
    phrases: [
      {
        id: 'p1',
        category: 'Affectionate',
        hanzi: '你好幸福呀！',
        jyutping: 'nei5 hou2 hang6 fuk1 aa3!',
        phonetic: 'lay ho hahng fook ah',
        meaning: 'You are so blessed!',
        literal: 'you very fortunate (particle)',
        notes: 'Lazy sound note',
      },
      {
        id: 'u_1700000000000',
        category: 'Custom',
        hanzi: '食飯未呀？',
        jyutping: 'sik6 faan6 mei6 aa3?',
        meaning: 'Have you eaten yet?',
      },
    ],
    mastered: {
      p1: true,
      u_1700000000000: false,
    },
  };
  const rawV1 = JSON.stringify(v1Payload);
  const storage = makeMemoryStorage({ [LEGACY_V1_KEY]: rawV1 });

  const first = migrateLocalStorageIfNeeded(storage, {
    starterIds: new Set(['p1']),
    now: FIXED_NOW,
  });
  assert.equal(first.migrated, true);
  assert.equal(first.fromVersion, 1);
  assert.equal(first.toVersion, 2);
  assert.equal(first.cardCount, 2);
  assert.equal(first.reviewCount, 2);

  // Raw v1 key and backup copy remain intact verbatim.
  assert.equal(storage.getItem(LEGACY_V1_KEY), rawV1);
  assert.equal(storage.getItem(LEGACY_V1_BACKUP_KEY), rawV1);

  const cardsSnap = JSON.parse(storage.getItem(CARDS_STORAGE_KEY));
  const srsSnap = JSON.parse(storage.getItem(SRS_STORAGE_KEY));
  assert.equal(validateCardsSnapshot(cardsSnap).ok, true);
  assert.equal(validateSrsSnapshot(srsSnap).ok, true);

  assert.equal(cardsSnap.cards[0].source, 'starter');
  assert.equal(cardsSnap.cards[0].visibility, 'public');
  assert.equal(cardsSnap.cards[1].source, 'user');
  assert.equal(cardsSnap.cards[1].visibility, 'public');

  assert.equal(srsSnap.records.p1.state, 'mastered');
  assert.equal(srsSnap.records.p1.legacyMastered, true);
  assert.equal(srsSnap.records.p1.reps, 1);
  assert.equal(srsSnap.records.u_1700000000000.state, 'new');
  assert.equal(srsSnap.records.u_1700000000000.legacyMastered, false);

  // Second run is a safe no-op.
  const second = migrateLocalStorageIfNeeded(storage, { now: FIXED_NOW });
  assert.deepEqual(second, { migrated: false, reason: 'already-v2' });
});

test('migrateSnapshot handles v1 bare array, duplicate ids, v2 private bundle, and future versions', () => {
  const bare = [
    { id: 'dup', hanzi: '早晨', jyutping: 'zou2 san4', meaning: 'Good morning' },
    { id: 'dup', hanzi: '晚安', jyutping: 'maan5 on1', meaning: 'Good night' },
  ];
  assert.equal(detectSnapshotVersion(bare), 1);
  const fromBare = migrateSnapshot(bare, { now: FIXED_NOW });
  assert.equal(fromBare.cardsSnapshot.cards.length, 2);
  assert.equal(fromBare.cardsSnapshot.cards[0].id, 'dup');
  assert.equal(fromBare.cardsSnapshot.cards[1].id, 'dup_dup2');
  assert.equal(fromBare.warnings.length, 1);

  const v2Bundle = {
    schemaVersion: 2,
    exportedAt: FIXED_NOW,
    cards: [
      createCard(
        {
          id: 'priv1',
          hanzi: '秘密',
          jyutping: 'bei3 mat6',
          meaning: 'Secret',
          visibility: 'private',
        },
        { now: FIXED_NOW },
      ),
    ],
    srs: {
      schemaVersion: 2,
      engine: 'legacy-mastery',
      updatedAt: FIXED_NOW,
      records: {
        priv1: { cardId: 'priv1', state: 'mastered', legacyMastered: true, reps: 2 },
      },
    },
  };
  const fromV2 = migrateSnapshot(v2Bundle, { now: FIXED_NOW });
  assert.equal(fromV2.cardsSnapshot.cards[0].visibility, 'private');
  assert.equal(fromV2.srsSnapshot.records.priv1.reps, 2);

  assert.throws(
    () => migrateSnapshot({ schemaVersion: 99, cards: [] }),
    (err) => err instanceof UnsupportedSchemaVersionError && err.foundVersion === 99,
  );
  assert.throws(() => migrateSnapshot({ foo: 'bar' }));
});

test('syncStarterCards adds only missing starter ids without overwriting edits or private cards', () => {
  const existing = [
    createCard(
      { id: 'p1', hanzi: '你好幸福呀！', jyutping: 'nei5 hou2 hang6 fuk1 aa3!', meaning: 'Edited meaning', source: 'starter' },
      { now: FIXED_NOW },
    ),
    createCard(
      { id: 'u_1', hanzi: '私房話', jyutping: 'si1 fong4 waa6', meaning: 'Private phrase', visibility: 'private', source: 'user' },
      { now: FIXED_NOW },
    ),
  ];
  const starters = [
    createCard(
      { id: 'p1', hanzi: '你好幸福呀！', jyutping: 'nei5 hou2 hang6 fuk1 aa3!', meaning: 'Original starter meaning', source: 'starter' },
      { now: FIXED_NOW },
    ),
    createCard(
      { id: 'p2', hanzi: '靚女', jyutping: 'leng3 neoi2', meaning: 'Pretty girl', source: 'starter' },
      { now: FIXED_NOW },
    ),
  ];

  const synced = syncStarterCards(existing, starters, { now: FIXED_NOW });
  assert.equal(synced.addedCount, 1);
  assert.deepEqual(synced.addedIds, ['p2']);
  assert.equal(synced.cards.length, 3);
  assert.equal(synced.cards[0].meaning, 'Edited meaning');
  assert.equal(synced.cards[1].visibility, 'private');
  assert.equal(synced.cards[2].id, 'p2');
  assert.equal(synced.cards[2].visibility, 'public');
});
