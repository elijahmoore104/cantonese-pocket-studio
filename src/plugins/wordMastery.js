// Hard-to-master per-word scoring engine (0–100) with anti-cramming caps and balanced scheduling.

import { compareFreqRank } from '../schema/frequency.js';
import { toLocalDateKey } from '../schema/lessonProgress.js';
import { REVIEW_RATINGS, createReviewRecord } from '../schema/review.js';
import { formatInterval } from './srsFsrs.js';

export const MASTERY_ENGINE = 'mastery-v1';
export const MASTERED_MIN_SCORE = 90;
export const MASTERED_MIN_REPS = 5;
export const MASTERED_MIN_DAYS = 3;
export const MASTERED_MIN_STREAK = 3;
export const MAX_DAILY_WORD_GAIN = 24;
export const SAME_SESSION_COOLDOWN_HOURS = 4;

export const MASTERY_TIERS = Object.freeze(['new', 'learning', 'familiar', 'strong', 'mastered']);
export const MASTERY_TIER_LABELS = Object.freeze({
  new: 'New',
  learning: 'Learning',
  familiar: 'Familiar',
  strong: 'Strong',
  mastered: 'Mastered',
});

const MS_PER_MIN = 60000;
const MS_PER_HOUR = 3600000;
const MS_PER_DAY = 86400000;

function parseMs(iso, fallbackMs) {
  const ms = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : fallbackMs;
}

export function getEffectiveScore(record, nowIso = new Date().toISOString()) {
  if (!record) return 0;
  const raw = Math.min(100, Math.max(0, Math.round(Number(record.score) || 0)));
  if (raw === 0 || !record.dueAt) return raw;
  const nowMs = parseMs(nowIso, Date.now());
  const dueMs = parseMs(record.dueAt, NaN);
  if (!Number.isFinite(dueMs) || nowMs <= dueMs) return raw;
  const overdueDays = (nowMs - dueMs) / MS_PER_DAY;
  const baseInterval = Math.max(3, Number(record.intervalDays) || 3);
  const decay = Math.min(18, Math.floor((overdueDays / baseInterval) * 5));
  return Math.max(Math.min(raw, 20), raw - decay);
}

export function meetsMasteryGates(record) {
  if (!record) return false;
  const reps = Number(record.reps) || 0;
  const days = Array.isArray(record.distinctDays) ? record.distinctDays.length : 0;
  const streak = Number(record.streak) || 0;
  return reps >= MASTERED_MIN_REPS && days >= MASTERED_MIN_DAYS && streak >= MASTERED_MIN_STREAK;
}

export function getMasteryTier(score, record) {
  const s = Math.max(0, Number(score) || 0);
  if (s >= MASTERED_MIN_SCORE && meetsMasteryGates(record)) return 'mastered';
  if (s >= 70) return 'strong';
  if (s >= 40) return 'familiar';
  if (s >= 1) return 'learning';
  return 'new';
}

export function isCardLearned(record) {
  return Boolean(record && (record.learnedAt || record.score > 0 || record.reps > 0 || record.legacyMastered));
}

function buildGateHint(score, record) {
  if (score < 70 || (score >= MASTERED_MIN_SCORE && meetsMasteryGates(record))) return '';
  const days = Array.isArray(record?.distinctDays) ? record.distinctDays.length : 0;
  const reps = Number(record?.reps) || 0;
  const streak = Number(record?.streak) || 0;
  if (days < MASTERED_MIN_DAYS) {
    const need = MASTERED_MIN_DAYS - days;
    return `Needs ${need} more day${need === 1 ? '' : 's'}`;
  }
  if (reps < MASTERED_MIN_REPS) {
    const need = MASTERED_MIN_REPS - reps;
    return `Needs ${need} more recall${need === 1 ? '' : 's'}`;
  }
  if (streak < MASTERED_MIN_STREAK) {
    return `Build a ${MASTERED_MIN_STREAK}-in-a-row streak`;
  }
  return '';
}

export function getWordMasteryInfo(record, nowIso = new Date().toISOString()) {
  const rec = record || createReviewRecord('_');
  const rawScore = Math.min(100, Math.max(0, Math.round(Number(rec.score) || 0)));
  const score = getEffectiveScore(rec, nowIso);
  const tier = getMasteryTier(score, rec);
  const distinctDaysCount = Array.isArray(rec.distinctDays) ? rec.distinctDays.length : 0;
  const meetsGates = meetsMasteryGates(rec);
  return {
    score,
    rawScore,
    tier,
    label: MASTERY_TIER_LABELS[tier],
    reps: Number(rec.reps) || 0,
    streak: Number(rec.streak) || 0,
    distinctDaysCount,
    meetsGates,
    mastered: tier === 'mastered',
    learned: isCardLearned(rec),
    gateHint: buildGateHint(score, rec),
    dueAt: rec.dueAt || null,
    intervalDays: Number(rec.intervalDays) || 0,
  };
}

export function scoreToIntervalDays(score, streak, correct) {
  if (!correct) return SAME_SESSION_COOLDOWN_HOURS / 24;
  if (score < 20) return 0.5;
  if (score < 40) return 1.5;
  if (score < 70) return 4;
  if (score < 90) return 9;
  return 21 + Math.min(24, Math.max(0, (Number(streak) || 0) - MASTERED_MIN_STREAK) * 5);
}

function normaliseOutcome(outcome) {
  if (outcome && typeof outcome === 'object') {
    return {
      correct: Boolean(outcome.correct),
      mode: typeof outcome.mode === 'string' && outcome.mode ? outcome.mode : 'flashcard',
      assisted: Boolean(outcome.assisted),
      retry: Boolean(outcome.retry),
    };
  }
  if (typeof outcome === 'boolean') {
    return { correct: outcome, mode: 'flashcard', assisted: false, retry: false };
  }
  if (outcome === REVIEW_RATINGS.AGAIN) {
    return { correct: false, mode: 'flashcard', assisted: false, retry: false };
  }
  if (outcome === REVIEW_RATINGS.HARD) {
    return { correct: true, mode: 'flashcard', assisted: true, retry: false };
  }
  return { correct: true, mode: 'flashcard', assisted: false, retry: false };
}

function basePointGain(mode, assisted, retry) {
  if (mode === 'audio-build') return assisted ? (retry ? 5 : 11) : (retry ? 8 : 16);
  if (mode === 'audio-blank') return assisted ? (retry ? 5 : 11) : (retry ? 7 : 15);
  return assisted ? 7 : 10;
}

export function recordAttempt(record, outcome, nowIso = new Date().toISOString()) {
  const prev = record ? createReviewRecord(record.cardId, record) : createReviewRecord('_');
  const norm = normaliseOutcome(outcome);
  const nowMs = parseMs(nowIso, Date.now());
  const todayKey = toLocalDateKey(nowIso);
  const prevScore = getEffectiveScore(prev, nowIso);
  const learnedAt = prev.learnedAt || nowIso;

  if (!norm.correct) {
    const nextScore = Math.max(0, prevScore - 14);
    const intervalDays = scoreToIntervalDays(nextScore, 0, false);
    const dueAt = new Date(nowMs + intervalDays * MS_PER_DAY).toISOString();
    return createReviewRecord(prev.cardId, {
      ...prev,
      score: nextScore,
      streak: 0,
      lapses: prev.lapses + 1,
      legacyMastered: false,
      state: prevScore > 0 ? 'relearning' : 'learning',
      intervalDays,
      stability: Math.max(0.2, intervalDays),
      difficulty: Math.min(10, Math.max(1, prev.difficulty ? prev.difficulty + 0.4 : 6)),
      dueAt,
      lastReviewedAt: nowIso,
      learnedAt,
    });
  }

  let gain = basePointGain(norm.mode, norm.assisted, norm.retry);
  if (prev.lastReviewedAt) {
    const elapsedHours = (nowMs - parseMs(prev.lastReviewedAt, nowMs)) / MS_PER_HOUR;
    if (elapsedHours >= 0 && elapsedHours < SAME_SESSION_COOLDOWN_HOURS) {
      gain = Math.max(2, Math.round(gain * 0.35));
    }
  }

  const usedToday = prev.dayGainDate === todayKey ? prev.dayGain : 0;
  const remainingCap = Math.max(0, MAX_DAILY_WORD_GAIN - usedToday);
  const appliedGain = Math.min(gain, remainingCap);

  const nextReps = prev.reps + 1;
  const nextStreak = prev.streak + 1;
  const nextActiveCorrect = prev.activeCorrect + (norm.mode !== 'flashcard' ? 1 : 0);
  const nextDays = Array.from(new Set([...(prev.distinctDays || []), todayKey])).sort().slice(-10);

  let nextScore = Math.min(100, prevScore + appliedGain);
  const nextStats = { reps: nextReps, distinctDays: nextDays, streak: nextStreak };
  const meets = meetsMasteryGates(nextStats);
  if (!meets && nextScore >= MASTERED_MIN_SCORE) {
    nextScore = MASTERED_MIN_SCORE - 1;
  }

  const intervalDays = scoreToIntervalDays(nextScore, nextStreak, true);
  const dueAt = new Date(nowMs + intervalDays * MS_PER_DAY).toISOString();
  const state = nextScore >= MASTERED_MIN_SCORE && meets
    ? 'mastered'
    : nextScore >= 40
      ? 'review'
      : 'learning';

  return createReviewRecord(prev.cardId, {
    ...prev,
    score: nextScore,
    streak: nextStreak,
    reps: nextReps,
    activeCorrect: nextActiveCorrect,
    distinctDays: nextDays,
    dayGainDate: todayKey,
    dayGain: usedToday + appliedGain,
    legacyMastered: state === 'mastered' ? prev.legacyMastered : false,
    state,
    intervalDays,
    stability: Math.max(0.5, intervalDays),
    difficulty: Math.min(10, Math.max(1, prev.difficulty ? prev.difficulty - 0.15 : 5)),
    dueAt,
    lastReviewedAt: nowIso,
    learnedAt,
  });
}

function sortByDueOldest(a, b) {
  const dueA = parseMs(a.dueAt, 0);
  const dueB = parseMs(b.dueAt, 0);
  return dueA - dueB;
}

export function createWordMasteryScheduler() {
  return {
    engine: MASTERY_ENGINE,

    createRecord(cardId) {
      return createReviewRecord(cardId, { state: 'new', score: 0 });
    },

    review(record, ratingOrOutcome, nowIso = new Date().toISOString()) {
      return recordAttempt(record, ratingOrOutcome, nowIso);
    },

    markLearned(record, nowIso = new Date().toISOString()) {
      const prev = record ? createReviewRecord(record.cardId, record) : createReviewRecord('_');
      const nextScore = Math.max(prev.score, 10);
      return createReviewRecord(prev.cardId, {
        ...prev,
        score: nextScore,
        state: nextScore >= 40 ? prev.state : 'learning',
        learnedAt: prev.learnedAt || nowIso,
        dueAt: prev.dueAt || nowIso,
      });
    },

    previewScoreChange(record, nowIso = new Date().toISOString(), { mode = 'flashcard', assisted = false } = {}) {
      const current = record ? createReviewRecord(record.cardId, record) : createReviewRecord('_');
      const before = getEffectiveScore(current, nowIso);
      const missRec = recordAttempt(current, { correct: false, mode, assisted }, nowIso);
      const passRec = recordAttempt(current, { correct: true, mode, assisted }, nowIso);
      return {
        missDelta: missRec.score - before,
        passDelta: passRec.score - before,
        missNext: formatInterval(missRec.intervalDays),
        passNext: formatInterval(passRec.intervalDays),
        missScore: missRec.score,
        passScore: passRec.score,
      };
    },

    previewIntervals(record, nowIso = new Date().toISOString()) {
      const p = this.previewScoreChange(record, nowIso, { mode: 'flashcard', assisted: false });
      const h = this.previewScoreChange(record, nowIso, { mode: 'flashcard', assisted: true });
      return { again: p.missNext, hard: h.passNext, good: p.passNext, easy: p.passNext };
    },

    isCardDue(record, nowIso = new Date().toISOString(), { learnAheadMinutes = 0 } = {}) {
      if (!record || (!isCardLearned(record) && record.state === 'new')) return true;
      if (!record.dueAt) return true;
      const nowMs = parseMs(nowIso, Date.now());
      const dueMs = parseMs(record.dueAt, 0);
      return dueMs <= nowMs + Math.max(0, Number(learnAheadMinutes) || 0) * MS_PER_MIN;
    },

    isCardMastered(record, nowIso = new Date().toISOString()) {
      if (!record) return false;
      return getMasteryTier(getEffectiveScore(record, nowIso), record) === 'mastered';
    },

    isCardLearned,
    getWordMasteryInfo,

    getDueQueue(
      cards = [],
      records = {},
      nowIso = new Date().toISOString(),
      { learnAheadMinutes = 20, deferLearnAhead = false, newCardOrder = 'default', getCardFreqRank = null } = {},
    ) {
      const nowMs = parseMs(nowIso, Date.now());
      const horizonMs = nowMs + Math.max(0, Number(learnAheadMinutes) || 0) * MS_PER_MIN;

      const overdueWeak = [];
      const overdueStrong = [];
      const learnAhead = [];
      const newCards = [];

      for (const card of Array.isArray(cards) ? cards : []) {
        const rec = records[card.id];
        if (!rec || (!isCardLearned(rec) && rec.reps === 0 && rec.score === 0)) {
          newCards.push(card);
          continue;
        }
        const dueMs = rec.dueAt ? parseMs(rec.dueAt, 0) : 0;
        const effScore = getEffectiveScore(rec, nowIso);
        if (dueMs <= nowMs) {
          const item = { card, dueAt: rec.dueAt, score: effScore };
          if (effScore < 70) overdueWeak.push(item);
          else overdueStrong.push(item);
        } else if (dueMs <= horizonMs) {
          learnAhead.push({ card, dueAt: rec.dueAt, score: effScore });
        }
      }

      overdueWeak.sort((a, b) => a.score - b.score || sortByDueOldest(a, b));
      overdueStrong.sort(sortByDueOldest);
      learnAhead.sort(sortByDueOldest);

      // Interleave 2 weak : 1 strong to keep reviews challenging yet balanced.
      const interleavedDue = [];
      let wIdx = 0;
      let sIdx = 0;
      while (wIdx < overdueWeak.length || sIdx < overdueStrong.length) {
        if (wIdx < overdueWeak.length) interleavedDue.push(overdueWeak[wIdx++].card);
        if (wIdx < overdueWeak.length) interleavedDue.push(overdueWeak[wIdx++].card);
        if (sIdx < overdueStrong.length) interleavedDue.push(overdueStrong[sIdx++].card);
      }

      if (newCardOrder === 'freq-asc' && typeof getCardFreqRank === 'function') {
        newCards.sort((a, b) => compareFreqRank(getCardFreqRank(a), getCardFreqRank(b)));
      }

      const aheadCards = learnAhead.map((item) => item.card);
      return deferLearnAhead
        ? [...interleavedDue, ...newCards, ...aheadCards]
        : [...aheadCards, ...interleavedDue, ...newCards];
    },

    getDueStats(cards = [], records = {}, nowIso = new Date().toISOString()) {
      const nowMs = parseMs(nowIso, Date.now());
      let newCount = 0;
      let learningCount = 0;
      let reviewDueCount = 0;
      let scheduledCount = 0;
      let learnedCount = 0;
      let masteredCount = 0;
      let nextDueMs = Infinity;

      for (const card of Array.isArray(cards) ? cards : []) {
        const rec = records[card.id];
        if (!rec || (!isCardLearned(rec) && rec.reps === 0 && rec.score === 0)) {
          newCount += 1;
          continue;
        }
        learnedCount += 1;
        const effScore = getEffectiveScore(rec, nowIso);
        if (getMasteryTier(effScore, rec) === 'mastered') masteredCount += 1;
        const dueMs = rec.dueAt ? parseMs(rec.dueAt, 0) : 0;
        if (dueMs <= nowMs) {
          if (effScore < 40 || rec.state === 'learning' || rec.state === 'relearning') learningCount += 1;
          else reviewDueCount += 1;
        } else {
          scheduledCount += 1;
          if (dueMs < nextDueMs) nextDueMs = dueMs;
        }
      }

      const dueCount = newCount + learningCount + reviewDueCount;
      const nextDueInDays = Number.isFinite(nextDueMs)
        ? Math.max(0, (nextDueMs - nowMs) / MS_PER_DAY)
        : null;
      return {
        dueCount,
        newCount,
        learningCount,
        reviewDueCount,
        scheduledCount,
        nextDueInDays,
        learnedCount,
        masteredCount,
      };
    },

    selectBalancedDrillCards(
      cards = [],
      records = {},
      nowIso = new Date().toISOString(),
      { count = 8, recentIds = [] } = {},
    ) {
      const targetCount = Math.max(1, Number(count) || 8);
      const list = Array.isArray(cards) ? cards.filter((c) => c && c.id) : [];
      if (!list.length) return [];

      const recentSet = new Set(Array.isArray(recentIds) ? recentIds : []);
      const nonRecent = list.filter((c) => !recentSet.has(c.id));
      const pool = nonRecent.length >= Math.min(targetCount, list.length) ? nonRecent : list;
      const nowMs = parseMs(nowIso, Date.now());

      const decorate = (card) => {
        const rec = records[card.id];
        const score = getEffectiveScore(rec, nowIso);
        const dueMs = rec?.dueAt ? parseMs(rec.dueAt, 0) : 0;
        const isDue = !rec?.dueAt || dueMs <= nowMs;
        return { card, score, dueMs, isDue, isRecent: recentSet.has(card.id) };
      };

      const sortBucket = (a, b) => {
        if (a.isRecent !== b.isRecent) return a.isRecent ? 1 : -1;
        if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
        if (a.score !== b.score) return a.score - b.score;
        return a.dueMs - b.dueMs;
      };

      const weak = [];
      const mid = [];
      const strong = [];
      for (const item of pool.map(decorate)) {
        if (item.score < 60) weak.push(item);
        else if (item.score < 90) mid.push(item);
        else strong.push(item);
      }
      weak.sort(sortBucket);
      mid.sort(sortBucket);
      strong.sort(sortBucket);

      const used = new Set();
      const picked = [];
      const take = (bucket, maxTake) => {
        let taken = 0;
        for (const item of bucket) {
          if (picked.length >= targetCount || taken >= maxTake) break;
          if (used.has(item.card.id)) continue;
          used.add(item.card.id);
          picked.push(item.card);
          taken += 1;
        }
      };

      const weakQuota = Math.max(1, Math.round(targetCount * 0.5));
      const midQuota = Math.max(1, Math.round(targetCount * 0.3));
      const strongQuota = Math.max(0, targetCount - weakQuota - midQuota);

      take(weak, weakQuota);
      take(mid, midQuota);
      take(strong, strongQuota);

      // Backfill remaining slots cleanly across buckets so sessions hit targetCount when possible.
      for (const bucket of [weak, mid, strong]) {
        if (picked.length >= targetCount) break;
        take(bucket, targetCount - picked.length);
      }

      // If non-recent pool ran short, top up from recent items.
      if (picked.length < targetCount && pool !== list) {
        const rest = list.filter((c) => !used.has(c.id)).map(decorate).sort(sortBucket);
        take(rest, targetCount - picked.length);
      }

      return picked;
    },
  };
}
