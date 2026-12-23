import assert from 'node:assert/strict';
import test from 'node:test';
import { createCard } from '../src/schema/card.js';
import {
  MAX_ACTIVITY_DAYS,
  createDefaultLessonProgress,
  getEffectiveStreak,
  recordLessonCompletion,
  recordStudyActivity,
} from '../src/schema/lessonProgress.js';
import { buildRecentActivityDays, computeProgressSummary } from '../src/schema/progressStats.js';
import { REVIEW_RATINGS, createDefaultPrefs } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';
import {
  computeLocalStorageBytes,
  formatAuDate,
  formatBytes,
  getBackupHealth,
  getStorageEstimate,
  requestPersistentStorage,
} from '../src/storage/persistence.js';
import { createAppState } from '../src/ui/state.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('formatBytes and formatAuDate format sizes and DD Mon YYYY deterministically', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(1024 * 120), '120 KB');
  assert.equal(formatBytes(1024 * 1024 * 2.4), '2.4 MB');
  assert.equal(formatBytes(1024 * 1024 * 1024 * 1.2), '1.2 GB');
  assert.equal(formatAuDate('2026-12-23T18:59:00.000Z'), '23 Dec 2026');
  assert.equal(formatAuDate('2026-01-05T00:00:00.000Z'), '05 Jan 2026');
  assert.equal(formatAuDate('not-a-date'), '');
});

test('requestPersistentStorage and getStorageEstimate degrade cleanly and report states', async () => {
  assert.deepEqual(await requestPersistentStorage({}), {
    supported: false,
    persisted: false,
    newlyGranted: false,
  });

  assert.deepEqual(
    await requestPersistentStorage({
      storage: { persisted: async () => true, persist: async () => { throw new Error('should not call'); } },
    }),
    { supported: true, persisted: true, newlyGranted: false },
  );

  assert.deepEqual(
    await requestPersistentStorage({
      storage: { persisted: async () => false, persist: async () => true },
    }),
    { supported: true, persisted: true, newlyGranted: true },
  );

  assert.deepEqual(
    await requestPersistentStorage({
      storage: { persisted: async () => false, persist: async () => false },
    }),
    { supported: true, persisted: false, newlyGranted: false },
  );

  assert.deepEqual(await getStorageEstimate({}), {
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
  });

  assert.deepEqual(
    await getStorageEstimate({
      storage: { estimate: async () => ({ usage: 2500, quota: 10000 }) },
    }),
    { supported: true, usageBytes: 2500, quotaBytes: 10000, percentUsed: 25 },
  );
});

test('getBackupHealth flags missing or stale backups once progress exists', () => {
  const now = '2026-12-23T12:00:00.000Z';
  const freshNoProgress = getBackupHealth({ lastBackupAt: null, hasUserProgress: false, nowIso: now });
  assert.equal(freshNoProgress.status, 'never');
  assert.equal(freshNoProgress.needsReminder, false);

  const neverWithProgress = getBackupHealth({ lastBackupAt: null, hasUserProgress: true, nowIso: now });
  assert.equal(neverWithProgress.status, 'never');
  assert.equal(neverWithProgress.needsReminder, true);

  const recent = getBackupHealth({
    lastBackupAt: '2026-12-20T12:00:00.000Z',
    hasUserProgress: true,
    nowIso: now,
  });
  assert.equal(recent.status, 'ok');
  assert.equal(recent.daysSinceBackup, 3);
  assert.equal(recent.needsReminder, false);
  assert.match(recent.message, /20 Dec 2026/);

  const stale = getBackupHealth({
    lastBackupAt: '2026-12-08T12:00:00.000Z',
    hasUserProgress: true,
    nowIso: now,
  });
  assert.equal(stale.status, 'due');
  assert.equal(stale.daysSinceBackup, 15);
  assert.equal(stale.needsReminder, true);
});

test('localStore catches QuotaExceededError safely and clears error after next successful write', () => {
  const base = makeMemoryStorage();
  let failWrites = true;
  const flakyStorage = {
    get length() { return base.length; },
    key: (i) => base.key(i),
    getItem: (k) => base.getItem(k),
    removeItem: (k) => base.removeItem(k),
    setItem: (k, v) => {
      if (failWrites) throw new Error('QuotaExceededError');
      base.setItem(k, v);
    },
  };

  const store = createLocalStore(flakyStorage);
  assert.equal(store.getLastWriteError(), null);
  store.savePrefs({ dailyGoal: 30 });
  assert.ok(store.getLastWriteError());
  assert.match(store.getLastWriteError(), /storage/i);

  failWrites = false;
  store.savePrefs({ dailyGoal: 30 });
  assert.equal(store.getLastWriteError(), null);
  assert.equal(store.loadPrefs().dailyGoal, 30);
  assert.ok(computeLocalStorageBytes(flakyStorage) > 0);
});

test('recordStudyActivity, getEffectiveStreak, and 90-day trimming stay consistent', () => {
  let lp = createDefaultLessonProgress();
  lp = recordStudyActivity(lp, { reviews: 3 }, '2026-12-21T09:00:00.000Z');
  lp = recordStudyActivity(lp, { drills: 2, xp: 15 }, '2026-12-22T09:00:00.000Z');
  lp = recordLessonCompletion(lp, { lessonId: 'u1-l1', xpEarned: 40, accuracy: 90, stars: 3 }, '2026-12-22T10:00:00.000Z');

  assert.equal(lp.dailyStreak, 2);
  assert.equal(lp.longestStreak, 2);
  assert.deepEqual(lp.dailyActivity['2026-12-22'], { reviews: 0, drills: 2, xp: 55 });

  // Next day: streak is still active but atRisk until today is practised.
  assert.deepEqual(getEffectiveStreak(lp, '2026-12-23T08:00:00.000Z'), {
    current: 2,
    longest: 2,
    studiedToday: false,
    atRisk: true,
  });

  // Two days later: streak expired to 0 while longestStreak remains 2.
  assert.deepEqual(getEffectiveStreak(lp, '2026-12-24T08:00:00.000Z'), {
    current: 0,
    longest: 2,
    studiedToday: false,
    atRisk: false,
  });

  // Trim to MAX_ACTIVITY_DAYS (90).
  const many = {};
  const start = Date.parse('2026-08-01T00:00:00.000Z');
  for (let i = 0; i < 110; i += 1) {
    const key = new Date(start + i * 86400000).toISOString().slice(0, 10);
    many[key] = { reviews: 1, drills: 0, xp: 0 };
  }
  const trimmed = createDefaultLessonProgress({ dailyActivity: many });
  assert.equal(Object.keys(trimmed.dailyActivity).length, MAX_ACTIVITY_DAYS);
});

test('buildRecentActivityDays and computeProgressSummary compute goal levels and Core 500 counts', () => {
  const lp = {
    dailyStreak: 3,
    longestStreak: 5,
    lastPracticeDate: '2026-12-23',
    todayDate: '2026-12-23',
    todayXp: 35,
    completedLessons: { 'u1-l1': { completions: 1, bestAccuracy: 100, bestStars: 3 } },
    dailyActivity: {
      '2026-12-21': { reviews: 4, drills: 0, xp: 0 },   // level 1 (<10)
      '2026-12-22': { reviews: 6, drills: 5, xp: 10 },  // level 2 (>=10)
      '2026-12-23': { reviews: 12, drills: 10, xp: 35 }, // level 3 (>=20)
    },
  };
  const days = buildRecentActivityDays(lp, {
    days: 14,
    dailyGoal: 20,
    nowIso: '2026-12-23T12:00:00.000Z',
  });
  assert.equal(days.length, 14);
  assert.equal(days[11].level, 1);
  assert.equal(days[12].level, 2);
  assert.equal(days[13].level, 3);
  assert.equal(days[13].isToday, true);

  const cards = [
    createCard({ id: 'c1', hanzi: '我', jyutping: 'ngo5', meaning: 'I', category: 'Core 500' }),
    createCard({ id: 'c2', hanzi: '你', jyutping: 'nei5', meaning: 'you', category: 'Custom' }),
    createCard({ id: 'c3', hanzi: '茶', jyutping: 'caa4', meaning: 'tea', category: 'Food' }),
  ];
  const masteryMap = {
    c1: { tier: 'mastered', learned: true, mastered: true },
    c2: { tier: 'familiar', learned: true, mastered: false },
    c3: { tier: 'new', learned: false, mastered: false },
  };
  const freqMap = { c1: { rank: 1 }, c2: { rank: 3 }, c3: { rank: 900 } };

  const summary = computeProgressSummary({
    cards,
    getWordMastery: (id) => masteryMap[id],
    getCardFrequency: (c) => freqMap[c.id],
    lessonProgress: lp,
    dailyGoal: 20,
    totalLessons: 6,
    nowIso: '2026-12-23T12:00:00.000Z',
  });
  assert.equal(summary.today.metGoal, true);
  assert.equal(summary.today.count, 22);
  assert.equal(summary.totals.activeDays14, 3);
  assert.equal(summary.totals.actions14, 37);
  assert.equal(summary.totals.lessonsCompleted, 1);
  assert.deepEqual(summary.core500, {
    inDeck: 2,
    learned: 2,
    mastered: 1,
    target: 500,
    learnedPct: 0,
    masteredPct: 0,
  });
});

test('app state logs Flashcard reviews & lesson drills, persists dailyGoal/lastBackupAt, and syncs lessonProgress on importJson', () => {
  const defaults = createDefaultPrefs({ dailyGoal: 999, showPrivate: true });
  assert.equal(defaults.dailyGoal, 100);
  assert.equal('showPrivate' in defaults, false);

  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);
  const starters = [
    createCard({ id: 'p1', hanzi: '你好', jyutping: 'nei5 hou2', meaning: 'Hello', source: 'starter' }),
  ];
  const app = createAppState({ store, starterCards: starters });

  app.setDailyGoal(30);
  assert.equal(store.loadPrefs().dailyGoal, 30);

  app.recordBackupExport('2026-12-23T09:00:00.000Z');
  assert.equal(store.loadPrefs().lastBackupAt, '2026-12-23T09:00:00.000Z');

  app.rateQuiz('p1', REVIEW_RATINGS.GOOD, 1);
  app.recordLessonAttempt('p1', { correct: true, mode: 'audio-blank' }, '2026-12-23T10:00:00.000Z');
  const todayKey = new Date().toISOString().slice(0, 10);
  const lpAfter = store.loadLessonProgress();
  assert.equal(lpAfter.dailyActivity[todayKey].reviews, 1);
  assert.equal(lpAfter.dailyActivity['2026-12-23'].drills, 1);
  assert.ok(lpAfter.dailyStreak >= 1);

  // Import bundle restores lessonProgress directly into in-memory state.
  const bundle = store.exportBundle({ now: '2026-12-23T11:00:00.000Z' });
  bundle.lessonProgress = {
    ...bundle.lessonProgress,
    totalXp: 420,
    dailyStreak: 9,
    longestStreak: 12,
    lastPracticeDate: '2026-12-23',
  };
  app.importJson(JSON.stringify(bundle));
  assert.equal(app.getState().lessonProgress.totalXp, 420);
  assert.equal(app.getState().lessonProgress.dailyStreak, 9);
  assert.equal(app.getState().lessonProgress.longestStreak, 12);
});
