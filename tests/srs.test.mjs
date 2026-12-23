import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFsrsLiteScheduler,
  formatInterval,
  retrievability,
  seedLegacyRecord,
} from '../src/plugins/srsFsrs.js';
import { createCard } from '../src/schema/card.js';
import { REVIEW_RATINGS, createReviewRecord } from '../src/schema/review.js';
import { CARDS_STORAGE_KEY, SRS_STORAGE_KEY } from '../src/storage/keys.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { createAppState } from '../src/ui/state.js';

const DAY_MS = 86400000;
const T0 = '2026-12-22T12:00:00.000Z';
const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY_MS).toISOString();

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('formatInterval and retrievability match expected FSRS values', () => {
  assert.equal(formatInterval(10 / 1440), '10m');
  assert.equal(formatInterval(3 / 24), '3h');
  assert.equal(formatInterval(3), '3d');
  assert.equal(formatInterval(45), '1.5mo');
  assert.equal(formatInterval(60), '2mo');
  assert.equal(formatInterval(730), '2y');

  assert.equal(retrievability(0, 10), 1);
  assert.ok(Math.abs(retrievability(10, 10) - 0.9) < 1e-9);
});

test('new card previews and multi-review progression stay monotonic', () => {
  const sched = createFsrsLiteScheduler();
  const fresh = sched.createRecord('c1');
  assert.deepEqual(sched.previewIntervals(fresh, T0), {
    again: '10m',
    hard: '1d',
    good: '3d',
    easy: '15d',
  });

  const firstGood = sched.review(fresh, REVIEW_RATINGS.GOOD, T0);
  assert.equal(firstGood.state, 'review');
  assert.equal(firstGood.intervalDays, 3);
  assert.equal(firstGood.reps, 1);
  assert.equal(firstGood.dueAt, addDays(T0, 3));

  const t1 = addDays(T0, 3);
  const hard = sched.review(firstGood, REVIEW_RATINGS.HARD, t1);
  const good = sched.review(firstGood, REVIEW_RATINGS.GOOD, t1);
  const easy = sched.review(firstGood, REVIEW_RATINGS.EASY, t1);

  assert.ok(hard.intervalDays <= good.intervalDays);
  assert.ok(good.intervalDays < easy.intervalDays);
  assert.ok(good.stability > firstGood.stability);
  assert.ok(hard.difficulty > good.difficulty);
  assert.equal(good.reps, 2);

  // Lapse drops stability, increments lapses, and schedules 10m relearning.
  const lapsed = sched.review(good, REVIEW_RATINGS.AGAIN, addDays(t1, good.intervalDays));
  assert.equal(lapsed.state, 'relearning');
  assert.equal(lapsed.lapses, 1);
  assert.ok(lapsed.stability <= good.stability);
  assert.equal(formatInterval(lapsed.intervalDays), '10m');
});

test('legacy mastered cards seed to a 7-day check-in without flooding day 0', () => {
  const sched = createFsrsLiteScheduler();
  const legacy = createReviewRecord('p1', {
    state: 'mastered',
    legacyMastered: true,
    reps: 1,
    lastReviewedAt: T0,
  });

  const seeded = seedLegacyRecord(legacy, T0);
  assert.equal(seeded.state, 'review');
  assert.equal(seeded.stability, 7);
  assert.equal(seeded.intervalDays, 7);
  assert.equal(seeded.dueAt, addDays(T0, 7));
  assert.equal(sched.isCardDue(legacy, T0), false);
  assert.equal(sched.isCardDue(legacy, addDays(T0, 7)), true);
  assert.equal(sched.isCardMastered(legacy), true);
});

test('getDueQueue orders learning -> overdue review -> new and honours learnAheadMinutes', () => {
  const sched = createFsrsLiteScheduler();
  const cards = [
    createCard({ id: 'new1', hanzi: '新', jyutping: 'san1', meaning: 'new' }, { now: T0 }),
    createCard({ id: 'rev_future', hanzi: '未', jyutping: 'mei6', meaning: 'future' }, { now: T0 }),
    createCard({ id: 'rev_due', hanzi: '到', jyutping: 'dou3', meaning: 'due' }, { now: T0 }),
    createCard({ id: 'learn_soon', hanzi: '學', jyutping: 'hok6', meaning: 'learning' }, { now: T0 }),
  ];
  const records = {
    rev_future: createReviewRecord('rev_future', {
      state: 'review', stability: 5, difficulty: 5, intervalDays: 5, dueAt: addDays(T0, 3),
    }),
    rev_due: createReviewRecord('rev_due', {
      state: 'review', stability: 3, difficulty: 5, intervalDays: 3, dueAt: addDays(T0, -1),
    }),
    learn_soon: createReviewRecord('learn_soon', {
      state: 'learning',
      stability: 0.4,
      difficulty: 6,
      intervalDays: 10 / 1440,
      dueAt: new Date(Date.parse(T0) + 10 * 60000).toISOString(),
    }),
  };

  assert.deepEqual(
    sched.getDueQueue(cards, records, T0, { learnAheadMinutes: 0 }).map((c) => c.id),
    ['rev_due', 'new1'],
  );
  assert.deepEqual(
    sched.getDueQueue(cards, records, T0, { learnAheadMinutes: 20 }).map((c) => c.id),
    ['learn_soon', 'rev_due', 'new1'],
  );

  const stats = sched.getDueStats(cards, records, T0);
  assert.equal(stats.dueCount, 3);
  assert.equal(stats.newCount, 1);
  assert.equal(stats.learningCount, 1);
  assert.equal(stats.reviewDueCount, 1);
  assert.equal(stats.scheduledCount, 1);
  assert.equal(Math.round(stats.nextDueInDays), 3);
});

test('createAppState persists fsrs-lite engine without mutating card JSON', () => {
  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);
  const starter = [
    createCard({ id: 'p1', hanzi: '冇問題', jyutping: 'mou5 man6 tai4', meaning: 'No problem', source: 'starter' }, { now: T0 }),
  ];
  const app = createAppState({
    store,
    starterCards: starter,
    plugins: { srs: createFsrsLiteScheduler() },
  });

  const beforeCardsRaw = storage.getItem(CARDS_STORAGE_KEY);
  app.rateQuiz('p1', REVIEW_RATINGS.GOOD, 1);
  assert.equal(storage.getItem(CARDS_STORAGE_KEY), beforeCardsRaw);

  const savedSrs = JSON.parse(storage.getItem(SRS_STORAGE_KEY));
  assert.equal(savedSrs.engine, 'fsrs-lite');
  assert.equal(savedSrs.records.p1.state, 'review');
  assert.equal(savedSrs.records.p1.intervalDays, 3);
  assert.equal(app.isMastered('p1'), true);
});

test('getDueQueue deferLearnAhead puts future learning cards last while overdue learning stays first', () => {
  const sched = createFsrsLiteScheduler();
  const cards = [
    createCard({ id: 'new1', hanzi: '新', jyutping: 'san1', meaning: 'new' }, { now: T0 }),
    createCard({ id: 'rev_due', hanzi: '到', jyutping: 'dou3', meaning: 'due' }, { now: T0 }),
    createCard({ id: 'learn_soon', hanzi: '學', jyutping: 'hok6', meaning: 'soon' }, { now: T0 }),
    createCard({ id: 'learn_now', hanzi: '做', jyutping: 'zou6', meaning: 'now' }, { now: T0 }),
  ];
  const records = {
    rev_due: createReviewRecord('rev_due', {
      state: 'review', stability: 3, difficulty: 5, intervalDays: 3, dueAt: addDays(T0, -1),
    }),
    learn_soon: createReviewRecord('learn_soon', {
      state: 'learning',
      stability: 0.4,
      difficulty: 6,
      intervalDays: 10 / 1440,
      dueAt: new Date(Date.parse(T0) + 10 * 60000).toISOString(),
    }),
    learn_now: createReviewRecord('learn_now', {
      state: 'learning',
      stability: 0.4,
      difficulty: 6,
      intervalDays: 10 / 1440,
      dueAt: new Date(Date.parse(T0) - 60000).toISOString(),
    }),
  };

  assert.deepEqual(
    sched.getDueQueue(cards, records, T0, { learnAheadMinutes: 20, deferLearnAhead: true }).map((c) => c.id),
    ['learn_now', 'rev_due', 'new1', 'learn_soon'],
  );

  // Once 10 minutes elapse, learn_soon moves to the front ahead of due reviews and new cards.
  const tPlus10 = new Date(Date.parse(T0) + 10 * 60000).toISOString();
  assert.deepEqual(
    sched.getDueQueue(cards, records, tPlus10, { learnAheadMinutes: 20, deferLearnAhead: true }).map((c) => c.id),
    ['learn_now', 'learn_soon', 'rev_due', 'new1'],
  );
});

test('rateQuiz preserves current slot in Due/Review modes and wraps cleanly at end of queue', () => {
  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);
  const starter = ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) =>
    createCard({ id, hanzi: id, jyutping: 'hou2', meaning: id, category: 'Core 500', source: 'starter' }, { now: T0 }),
  );
  const app = createAppState({
    store,
    starterCards: starter,
    plugins: { srs: createFsrsLiteScheduler() },
  });

  // Due mode: skip to index 2 (of 5), Good leaves slot at 2 (next card shifts into index 2).
  app.setQuizCategory('Due');
  app.skipQuiz(5);
  app.skipQuiz(5);
  assert.equal(app.getState().quizIndex, 2);
  app.rateQuiz('c3', REVIEW_RATINGS.GOOD, 5);
  assert.equal(app.getState().quizIndex, 2);

  // Again in Due mode (len 4, idx 2) keeps slot at 2 as deferred card moves to end.
  app.rateQuiz('c4', REVIEW_RATINGS.AGAIN, 4);
  assert.equal(app.getState().quizIndex, 2);

  // Rating at the end of Due queue wraps to 0.
  app.skipQuiz(4);
  assert.equal(app.getState().quizIndex, 3);
  app.rateQuiz('c5', REVIEW_RATINGS.GOOD, 4);
  assert.equal(app.getState().quizIndex, 0);

  // Review mode: Good removes card (keeps idx), Again advances.
  app.setQuizCategory('Review');
  app.skipQuiz(3);
  assert.equal(app.getState().quizIndex, 1);
  app.rateQuiz('c2', REVIEW_RATINGS.AGAIN, 3);
  assert.equal(app.getState().quizIndex, 2);
  app.rateQuiz('c4', REVIEW_RATINGS.GOOD, 3);
  assert.equal(app.getState().quizIndex, 0);

  // Fixed category mode: always advances mod len.
  app.setQuizCategory('Core 500');
  app.skipQuiz(5);
  assert.equal(app.getState().quizIndex, 1);
  app.rateQuiz('c2', REVIEW_RATINGS.EASY, 5);
  assert.equal(app.getState().quizIndex, 2);
});

