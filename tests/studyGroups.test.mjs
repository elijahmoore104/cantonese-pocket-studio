import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSeedCardsFromJoin } from '../src/plugins/dictStore.js';
import { createCard } from '../src/schema/card.js';
import {
  RANK_BAND_TAGS,
  applyStudyGroupTagsToCard,
  computeStudyGroupTags,
  formatGroupTagLabel,
  listDeckTagGroups,
  rankToBandTag,
} from '../src/schema/studyGroups.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { createAppState } from '../src/ui/state.js';

const NOW = '2026-12-23T08:30:00Z';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('rankToBandTag, formatGroupTagLabel, and computeStudyGroupTags handle bands and study roles', () => {
  assert.equal(RANK_BAND_TAGS.length, 10);
  assert.equal(rankToBandTag(1), 'core-1-50');
  assert.equal(rankToBandTag(50), 'core-1-50');
  assert.equal(rankToBandTag(51), 'core-51-100');
  assert.equal(rankToBandTag(500), 'core-451-500');
  assert.equal(rankToBandTag(501), '');
  assert.equal(rankToBandTag(null), '');

  assert.equal(formatGroupTagLabel('core-1-50'), 'Top 1–50');
  assert.equal(formatGroupTagLabel('core-451-500'), 'Top 451–500');
  assert.equal(formatGroupTagLabel('glue'), 'Glue & grammar');
  assert.equal(formatGroupTagLabel('single-char'), 'Single chars');
  assert.equal(formatGroupTagLabel('compound'), 'Compounds & phrases');
  assert.equal(formatGroupTagLabel('drinks'), '#drinks');

  assert.deepEqual(computeStudyGroupTags({ hanzi: '唔', pos: [] }, 7), ['core-1-50', 'single-char', 'glue']);
  assert.deepEqual(computeStudyGroupTags({ hanzi: '即係', pos: [] }, 19), ['core-1-50', 'compound', 'glue']);
  assert.deepEqual(computeStudyGroupTags({ hanzi: '食飯', pos: ['verb'] }, 250), ['core-201-250', 'compound']);
  assert.deepEqual(computeStudyGroupTags({ hanzi: '碗', pos: ['classifier'] }, null), ['single-char', 'glue']);
});

test('applyStudyGroupTagsToCard replaces stale managed tags while preserving custom user tags', () => {
  const card = createCard(
    {
      id: 'c1',
      hanzi: '食飯',
      jyutping: 'sik6 faan6',
      meaning: 'eat a meal',
      tags: ['food', 'core-1-50', 'single-char', 'hk'],
    },
    { now: NOW },
  );
  const first = applyStudyGroupTagsToCard(card, 220);
  assert.equal(first.changed, true);
  assert.deepEqual(first.card.tags, ['food', 'hk', 'core-201-250', 'compound']);

  const second = applyStudyGroupTagsToCard(first.card, 220);
  assert.equal(second.changed, false);
});

test('listDeckTagGroups orders rank bands, then study roles, then custom tags alphabetically', () => {
  const cards = [
    { tags: ['zebra', 'core-51-100', 'compound'] },
    { tags: ['alpha', 'core-1-50', 'single-char', 'glue'] },
    { tags: ['core-1-50', 'compound', 'alpha'] },
  ];
  assert.deepEqual(
    listDeckTagGroups(cards).map((g) => [g.tag, g.count, g.kind]),
    [
      ['core-1-50', 2, 'band'],
      ['core-51-100', 1, 'band'],
      ['glue', 1, 'role'],
      ['compound', 2, 'role'],
      ['single-char', 1, 'role'],
      ['alpha', 2, 'tag'],
      ['zebra', 1, 'tag'],
    ],
  );
});

test('buildSeedCardsFromJoin auto-tags without polluting provenance.addedFields, and state organises existing cards', () => {
  const join = {
    rows: [
      {
        rank: 7,
        word: '唔',
        matchedFrom: 'dictionary',
        entry: { id: 'cc-canto:唔:m4', source: 'cc-canto', hanzi: '唔', jyutping: 'm4', meaning: 'not', unit: 'word', pos: [] },
      },
      {
        rank: 102,
        word: '唔好',
        matchedFrom: 'dictionary',
        entry: { id: 'cc-canto:唔好:m4 hou2', source: 'cc-canto', hanzi: '唔好', jyutping: 'm4 hou2', meaning: "don't", unit: 'word', pos: [] },
      },
    ],
  };

  const seeded = buildSeedCardsFromJoin(join, { existingCards: [], limit: 50, category: 'Core 500', now: NOW });
  assert.deepEqual(seeded.cards[0].tags, ['core-1-50', 'single-char', 'glue']);
  assert.deepEqual(seeded.cards[1].tags, ['core-101-150', 'compound']);
  assert.deepEqual(seeded.cards[0].provenance.addedFields, []);
  assert.deepEqual(seeded.cards[0].provenance.editedFields, []);

  // Retro-organise pre-existing un-tagged cards via state action.
  const store = createLocalStore(makeMemoryStorage());
  const ranks = new Map([['唔', 7], ['食飯', 310]]);
  const app = createAppState({
    store,
    starterCards: [
      createCard({ id: 'p1', hanzi: '唔', jyutping: 'm4', meaning: 'not', tags: ['custom'] }, { now: NOW }),
      createCard({ id: 'p2', hanzi: '食飯', jyutping: 'sik6 faan6', meaning: 'eat rice' }, { now: NOW }),
    ],
    plugins: {
      frequency: {
        scoreCard: (c) => ({ rank: ranks.get(c.hanzi) ?? null }),
      },
    },
  });

  const res = app.organiseCardsByTagGroups();
  assert.equal(res.updatedCount, 2);
  assert.deepEqual(app.getState().cards[0].tags, ['custom', 'core-1-50', 'single-char', 'glue']);
  assert.deepEqual(app.getState().cards[1].tags, ['core-301-350', 'compound']);
  assert.equal(app.organiseCardsByTagGroups().updatedCount, 0);

  app.setTagFilter('core-1-50');
  assert.equal(app.getState().activeTag, 'core-1-50');
  app.setQuizTag('glue');
  assert.equal(app.getState().quizTag, 'glue');
  assert.equal(app.getState().quizIndex, 0);
});
