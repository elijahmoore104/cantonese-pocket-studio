import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MASTERY_ENGINE,
  MAX_DAILY_WORD_GAIN,
  createWordMasteryScheduler,
  getEffectiveScore,
  getWordMasteryInfo,
  recordAttempt,
} from '../src/plugins/wordMastery.js';
import { createCard } from '../src/schema/card.js';
import {
  createDefaultLessonProgress,
  recordLessonCompletion,
} from '../src/schema/lessonProgress.js';
import { REVIEW_RATINGS, createReviewRecord } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { createAppState } from '../src/ui/state.js';

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
const T0 = '2026-12-23T09:00:00.000Z';
const addHours = (iso, h) => new Date(Date.parse(iso) + h * HOUR_MS).toISOString();
const addDays = (iso, d) => new Date(Date.parse(iso) + d * DAY_MS).toISOString();

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('hard-to-master daily cap and multi-day gates prevent Day-1 mastery cramming', () => {
  const sched = createWordMasteryScheduler();
  assert.equal(sched.engine, MASTERY_ENGINE);

  let rec = sched.createRecord('w1');
  for (let i = 0; i < 10; i += 1) {
    rec = recordAttempt(rec, { correct: true, mode: 'audio-build', assisted: false }, addHours(T0, i * 0.2));
  }
  assert.equal(rec.score <= MAX_DAILY_WORD_GAIN, true);
  assert.equal(rec.dayGain, MAX_DAILY_WORD_GAIN);
  assert.equal(sched.isCardMastered(rec, T0), false);
  assert.equal(rec.distinctDays.length, 1);

  // Even a pre-seeded score of 85 stays capped at 89 until >= 3 distinct days, >= 5 recalls, and streak >= 3.
  const almost = createReviewRecord('w2', {
    score: 85,
    reps: 4,
    streak: 2,
    distinctDays: ['2026-12-21', '2026-12-22'],
    lastReviewedAt: '2026-12-22T09:00:00.000Z',
  });
  // Day 3, rep 5, streak 3 -> now reaches Mastered (90+)!
  const unassisted = recordAttempt(almost, { correct: true, mode: 'audio-blank', assisted: false }, T0);
  assert.equal(unassisted.score, 100);
  assert.equal(sched.isCardMastered(unassisted, T0), true);

  // Compare unassisted audio vs assisted vs flashcard gain on fresh record.
  const freshBuild = recordAttempt(sched.createRecord('a'), { correct: true, mode: 'audio-build', assisted: false }, T0);
  const freshAssisted = recordAttempt(sched.createRecord('b'), { correct: true, mode: 'audio-blank', assisted: true }, T0);
  const freshCard = recordAttempt(sched.createRecord('c'), { correct: true, mode: 'flashcard', assisted: false }, T0);
  assert.equal(freshBuild.score, 16);
  assert.equal(freshAssisted.score, 11);
  assert.equal(freshCard.score, 10);
});

test('wrong answer drops score, resets streak, sets 4h cooldown, and overdue scores decay gently', () => {
  const sched = createWordMasteryScheduler();
  const mastered = createReviewRecord('m1', {
    score: 96,
    reps: 6,
    streak: 4,
    distinctDays: ['2026-12-10', '2026-12-14', '2026-12-18'],
    intervalDays: 21,
    dueAt: addDays(T0, 20),
    state: 'mastered',
    lastReviewedAt: '2026-12-18T09:00:00.000Z',
  });
  assert.equal(sched.isCardMastered(mastered, T0), true);

  const missed = recordAttempt(mastered, { correct: false, mode: 'audio-blank' }, T0);
  assert.equal(missed.score, 82);
  assert.equal(missed.streak, 0);
  assert.equal(missed.lapses, 1);
  assert.equal(missed.state, 'relearning');
  assert.equal(missed.dueAt, addHours(T0, 4));
  assert.equal(sched.isCardMastered(missed, T0), false);
  const info = getWordMasteryInfo(missed, T0);
  assert.equal(info.tier, 'strong');
  assert.equal(info.gateHint, 'Build a 3-in-a-row streak');

  // Overdue gentle decay never drops below min(raw, 20).
  const overdue = createReviewRecord('o1', {
    score: 80,
    reps: 5,
    streak: 3,
    distinctDays: ['2026-12-01', '2026-12-02', '2026-12-03'],
    intervalDays: 5,
    dueAt: addDays(T0, -10),
  });
  assert.equal(getEffectiveScore(overdue, T0), 70);
  const wayOverdue = createReviewRecord('o2', {
    score: 80,
    intervalDays: 5,
    dueAt: addDays(T0, -90),
  });
  assert.equal(getEffectiveScore(wayOverdue, T0), 62);
});

test('multi-day progression reaches Mastered naturally across 5 spaced days', () => {
  const sched = createWordMasteryScheduler();
  let rec = sched.createRecord('s1');
  const days = [0, 1, 3, 7, 14, 21];
  for (const d of days) {
    rec = recordAttempt(rec, { correct: true, mode: 'audio-build', assisted: false }, addDays(T0, d));
  }
  assert.equal(rec.reps, 6);
  assert.equal(rec.distinctDays.length, 6);
  assert.equal(rec.streak, 6);
  assert.equal(rec.score >= 90, true);
  assert.equal(sched.isCardMastered(rec, addDays(T0, 21)), true);
  assert.ok(rec.intervalDays >= 21);
});

test('balanced scheduling interleaves weak/strong and avoids recentIds in drill selection', () => {
  const sched = createWordMasteryScheduler();
  const mk = (id) => createCard({ id, hanzi: id, jyutping: 'hou2', meaning: id }, { now: T0 });
  const cards = ['w1', 'w2', 'w3', 'w4', 'm1', 'm2', 's1', 's2'].map(mk);
  const records = {
    w1: createReviewRecord('w1', { score: 20, learnedAt: T0, dueAt: addDays(T0, -1) }),
    w2: createReviewRecord('w2', { score: 30, learnedAt: T0, dueAt: addDays(T0, -1) }),
    w3: createReviewRecord('w3', { score: 45, learnedAt: T0, dueAt: addDays(T0, -1) }),
    w4: createReviewRecord('w4', { score: 50, learnedAt: T0, dueAt: addDays(T0, 2) }),
    m1: createReviewRecord('m1', { score: 75, learnedAt: T0, dueAt: addDays(T0, -1) }),
    m2: createReviewRecord('m2', { score: 80, learnedAt: T0, dueAt: addDays(T0, 3) }),
    s1: createReviewRecord('s1', { score: 95, reps: 6, streak: 4, distinctDays: ['2026-12-01', '2026-12-05', '2026-12-10'], learnedAt: T0, dueAt: addDays(T0, -1) }),
    s2: createReviewRecord('s2', { score: 96, reps: 6, streak: 4, distinctDays: ['2026-12-01', '2026-12-05', '2026-12-10'], learnedAt: T0, dueAt: addDays(T0, 5) }),
  };

  // Due queue interleaves 2 weak : 1 strong.
  const queueIds = sched.getDueQueue(cards, records, T0, { learnAheadMinutes: 0 }).map((c) => c.id);
  assert.deepEqual(queueIds, ['w1', 'w2', 'm1', 'w3', 's1']);

  // Balanced drill excludes recentIds when enough alternatives exist and avoids duplicates.
  const selected = sched.selectBalancedDrillCards(cards, records, T0, {
    count: 4,
    recentIds: ['w1', 'w2'],
  });
  const ids = selected.map((c) => c.id);
  assert.equal(new Set(ids).size, 4);
  assert.equal(ids.includes('w1'), false);
  assert.equal(ids.includes('w2'), false);
  assert.ok(ids.includes('w3'));
});

test('legacy record seed score migrates safely and lessonProgress strips private IDs on public export', () => {
  const legacyMastered = createReviewRecord('leg', { state: 'mastered', legacyMastered: true, reps: 1, lastReviewedAt: T0 });
  assert.equal(legacyMastered.score, 60);
  assert.equal(legacyMastered.learnedAt, T0);

  let lp = createDefaultLessonProgress();
  lp = recordLessonCompletion(lp, { lessonId: 'u1-l1', xpEarned: 45, accuracy: 88, stars: 2, drilledCardIds: ['pub1', 'priv1'] }, '2026-12-22T10:00:00.000Z');
  lp = recordLessonCompletion(lp, { lessonId: 'u1-l1', xpEarned: 60, accuracy: 100, stars: 3, drilledCardIds: ['pub1'] }, '2026-12-23T10:00:00.000Z');
  assert.equal(lp.totalXp, 105);
  assert.equal(lp.todayXp, 60);
  assert.equal(lp.dailyStreak, 2);
  assert.equal(lp.completedLessons['u1-l1'].completions, 2);
  assert.equal(lp.completedLessons['u1-l1'].bestAccuracy, 100);
  assert.equal(lp.completedLessons['u1-l1'].bestStars, 3);

  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);
  store.saveCards([
    createCard({ id: 'pub1', hanzi: '我', jyutping: 'ngo5', meaning: 'I', visibility: 'public' }, { now: T0 }),
    createCard({ id: 'priv1', hanzi: '密', jyutping: 'mat6', meaning: 'secret', visibility: 'private' }, { now: T0 }),
  ], { now: T0 });
  store.saveLessonProgress(lp);

  const pubExport = store.exportBundle({ includePrivate: false, now: T0 });
  assert.deepEqual(pubExport.lessonProgress.recentCardIds, ['pub1']);
  assert.equal(pubExport.lessonProgress.totalXp, 105);

  const fullExport = store.exportBundle({ includePrivate: true, now: T0 });
  assert.deepEqual(fullExport.lessonProgress.recentCardIds, ['pub1', 'priv1']);

  const app = createAppState({
    store: createLocalStore(makeMemoryStorage()),
    starterCards: [createCard({ id: 'p1', hanzi: '我', jyutping: 'ngo5', meaning: 'I', source: 'starter' }, { now: T0 })],
    plugins: { srs: createWordMasteryScheduler() },
  });
  app.toggleMastered('p1');
  assert.equal(app.isLearned('p1'), true);
  assert.equal(app.isMastered('p1'), false);
  assert.equal(app.getWordMastery('p1').score, 10);
  app.rateQuiz('p1', REVIEW_RATINGS.GOOD, 1);
  assert.ok(app.getWordMastery('p1').score >= 12);
});
