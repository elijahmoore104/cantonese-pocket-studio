// Vanilla JS FSRS-lite spaced repetition scheduler behind the SrsScheduler contract.

import { REVIEW_RATINGS, createReviewRecord } from '../schema/review.js';

export const FSRS_DEFAULT_WEIGHTS = Object.freeze([
  0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234,
  1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407, 2.9466,
]);

const DECAY = -0.5;
// Ensures R(S, S) === 0.9 at the default 90% target retention.
const FACTOR = 19 / 81;
const MS_PER_MIN = 60000;
const MS_PER_DAY = 86400000;
const AGAIN_DELAY_MIN = 10;
const LEGACY_SEED_DAYS = 7;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseMs(iso, fallbackMs) {
  const ms = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : fallbackMs;
}

export function formatInterval(intervalDays) {
  const days = Math.max(0, Number(intervalDays) || 0);
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 1440))}m`;
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${(days / 30).toFixed(1).replace(/\.0$/, '')}mo`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')}y`;
}

export function retrievability(elapsedDays, stability) {
  if (!(stability > 0)) return 0;
  return Math.pow(1 + FACTOR * (Math.max(0, elapsedDays) / stability), DECAY);
}

// Seeds Phase 1 mastered cards to a 7-day check-in so upgrades do not flood day 0.
export function seedLegacyRecord(record, nowIso = new Date().toISOString()) {
  if (!record) return null;
  const isLegacy = record.state === 'mastered' || record.legacyMastered;
  if (!isLegacy || record.stability > 0) return record;
  const anchorMs = parseMs(record.lastReviewedAt || nowIso, Date.now());
  return createReviewRecord(record.cardId, {
    ...record,
    state: 'review',
    stability: LEGACY_SEED_DAYS,
    difficulty: 5.0,
    intervalDays: LEGACY_SEED_DAYS,
    dueAt: new Date(anchorMs + LEGACY_SEED_DAYS * MS_PER_DAY).toISOString(),
    reps: Math.max(1, record.reps || 0),
  });
}

export function createFsrsLiteScheduler({
  weights = FSRS_DEFAULT_WEIGHTS,
  requestRetention = 0.9,
  maxIntervalDays = 3650,
} = {}) {
  const w = weights;
  const retention = clamp(Number(requestRetention) || 0.9, 0.7, 0.98);
  const maxDays = Math.max(1, Number(maxIntervalDays) || 3650);

  function nextIntervalDays(stability) {
    const raw = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
    return clamp(raw, 1, maxDays);
  }

  function initialDifficulty(grade) {
    return clamp(w[4] - Math.exp(w[5] * (grade - 1)) + 1, 1, 10);
  }

  function recallStability(prevS, nextD, r, grade) {
    const modifier =
      grade === REVIEW_RATINGS.HARD
        ? w[15]
        : grade === REVIEW_RATINGS.EASY
          ? w[16]
          : 1;
    const growth =
      Math.exp(w[8]) *
      (11 - nextD) *
      Math.pow(prevS, -w[9]) *
      (Math.exp(w[10] * (1 - r)) - 1) *
      modifier;
    return Math.max(0.1, prevS * (1 + growth));
  }

  function forgetStability(prevS, nextD, r) {
    const sf =
      w[11] *
      Math.pow(nextD, -w[12]) *
      (Math.pow(prevS + 1, w[13]) - 1) *
      Math.exp(w[14] * (1 - r));
    return Math.max(0.1, Math.min(prevS, sf));
  }

  function review(record, rating, nowIso = new Date().toISOString()) {
    const raw = createReviewRecord(record?.cardId || '', record);
    const base = seedLegacyRecord(raw, nowIso);
    const nowMs = parseMs(nowIso, Date.now());
    const g = clamp(Math.round(Number(rating) || REVIEW_RATINGS.GOOD), 1, 4);

    if (base.stability <= 0 || base.difficulty <= 0) {
      const nextD = initialDifficulty(g);
      const nextS = Math.max(0.1, w[g - 1]);
      if (g === REVIEW_RATINGS.AGAIN) {
        return createReviewRecord(base.cardId, {
          ...base,
          state: 'learning',
          legacyMastered: false,
          stability: nextS,
          difficulty: nextD,
          intervalDays: AGAIN_DELAY_MIN / 1440,
          dueAt: new Date(nowMs + AGAIN_DELAY_MIN * MS_PER_MIN).toISOString(),
          lapses: base.lapses + 1,
          lastReviewedAt: nowIso,
        });
      }
      const nextDays = Math.max(1, Math.round(nextIntervalDays(nextS)));
      return createReviewRecord(base.cardId, {
        ...base,
        state: 'review',
        legacyMastered: false,
        stability: nextS,
        difficulty: nextD,
        intervalDays: nextDays,
        dueAt: new Date(nowMs + nextDays * MS_PER_DAY).toISOString(),
        reps: base.reps + 1,
        lastReviewedAt: nowIso,
      });
    }

    const elapsedDays = base.lastReviewedAt
      ? Math.max(0, (nowMs - parseMs(base.lastReviewedAt, nowMs)) / MS_PER_DAY)
      : 0;
    const r = retrievability(elapsedDays, base.stability);
    const d0Easy = initialDifficulty(REVIEW_RATINGS.EASY);
    const nextD = clamp(
      w[7] * d0Easy + (1 - w[7]) * (base.difficulty - w[6] * (g - 3)),
      1,
      10,
    );

    if (g === REVIEW_RATINGS.AGAIN) {
      const nextS = forgetStability(base.stability, nextD, r);
      return createReviewRecord(base.cardId, {
        ...base,
        state: 'relearning',
        legacyMastered: false,
        stability: nextS,
        difficulty: nextD,
        intervalDays: AGAIN_DELAY_MIN / 1440,
        dueAt: new Date(nowMs + AGAIN_DELAY_MIN * MS_PER_MIN).toISOString(),
        lapses: base.lapses + 1,
        lastReviewedAt: nowIso,
      });
    }

    const sHard = recallStability(base.stability, nextD, r, REVIEW_RATINGS.HARD);
    const sGood = recallStability(base.stability, nextD, r, REVIEW_RATINGS.GOOD);
    const sEasy = recallStability(base.stability, nextD, r, REVIEW_RATINGS.EASY);
    const hardDays = Math.max(1, Math.round(nextIntervalDays(sHard)));
    const goodDays = Math.max(hardDays, Math.round(nextIntervalDays(sGood)));
    const easyDays = Math.max(goodDays + 1, Math.round(nextIntervalDays(sEasy)));

    const nextS =
      g === REVIEW_RATINGS.HARD ? sHard : g === REVIEW_RATINGS.EASY ? sEasy : sGood;
    const nextDays =
      g === REVIEW_RATINGS.HARD ? hardDays : g === REVIEW_RATINGS.EASY ? easyDays : goodDays;

    return createReviewRecord(base.cardId, {
      ...base,
      state: 'review',
      legacyMastered: false,
      stability: nextS,
      difficulty: nextD,
      intervalDays: nextDays,
      dueAt: new Date(nowMs + nextDays * MS_PER_DAY).toISOString(),
      reps: base.reps + 1,
      lastReviewedAt: nowIso,
    });
  }

  function previewIntervals(record, nowIso = new Date().toISOString()) {
    return {
      again: formatInterval(review(record, REVIEW_RATINGS.AGAIN, nowIso).intervalDays),
      hard: formatInterval(review(record, REVIEW_RATINGS.HARD, nowIso).intervalDays),
      good: formatInterval(review(record, REVIEW_RATINGS.GOOD, nowIso).intervalDays),
      easy: formatInterval(review(record, REVIEW_RATINGS.EASY, nowIso).intervalDays),
    };
  }

  function isCardDue(record, nowIso = new Date().toISOString(), { learnAheadMinutes = 0 } = {}) {
    if (!record) return true;
    const rec = seedLegacyRecord(record, nowIso);
    if (rec.state === 'new' || !rec.dueAt) return true;
    const nowMs = parseMs(nowIso, Date.now());
    const isLearning = rec.state === 'learning' || rec.state === 'relearning';
    const cutoff = nowMs + (isLearning ? Math.max(0, Number(learnAheadMinutes) || 0) * MS_PER_MIN : 0);
    return parseMs(rec.dueAt, 0) <= cutoff;
  }

  function isCardMastered(record) {
    return Boolean(
      record &&
      (record.state === 'mastered' ||
        (record.state === 'review' && record.intervalDays >= 1) ||
        (record.legacyMastered && record.state !== 'learning' && record.state !== 'relearning')),
    );
  }

  function getDueQueue(
    cards = [],
    records = {},
    nowIso = new Date().toISOString(),
    options = {},
  ) {
    const nowMs = parseMs(nowIso, Date.now());
    const learningDueNow = [];
    const learningAhead = [];
    const dueReview = [];
    const fresh = [];

    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      const raw = records?.[card.id];
      const rec = raw ? seedLegacyRecord(raw, nowIso) : null;
      if (!rec || rec.state === 'new') {
        fresh.push({ card, idx: i });
        continue;
      }
      if (!isCardDue(rec, nowIso, options)) continue;
      const dueMs = parseMs(rec.dueAt, 0);
      if (rec.state === 'learning' || rec.state === 'relearning') {
        if (dueMs <= nowMs) learningDueNow.push({ card, dueMs });
        else learningAhead.push({ card, dueMs });
      } else {
        dueReview.push({ card, dueMs });
      }
    }

    learningDueNow.sort((a, b) => a.dueMs - b.dueMs);
    learningAhead.sort((a, b) => a.dueMs - b.dueMs);
    dueReview.sort((a, b) => a.dueMs - b.dueMs);
    if (options.newCardOrder === 'freq-asc' && typeof options.getCardFreqRank === 'function') {
      fresh.sort((a, b) => {
        const raRaw = Number(options.getCardFreqRank(a.card));
        const rbRaw = Number(options.getCardFreqRank(b.card));
        const ra = Number.isFinite(raRaw) && raRaw >= 1 ? raRaw : Infinity;
        const rb = Number.isFinite(rbRaw) && rbRaw >= 1 ? rbRaw : Infinity;
        return ra - rb || a.idx - b.idx;
      });
    }
    const nowCards = learningDueNow.map((x) => x.card);
    const aheadCards = learningAhead.map((x) => x.card);
    if (options.deferLearnAhead) {
      return [
        ...nowCards,
        ...dueReview.map((x) => x.card),
        ...fresh.map((x) => x.card),
        ...aheadCards,
      ];
    }
    return [
      ...nowCards,
      ...aheadCards,
      ...dueReview.map((x) => x.card),
      ...fresh.map((x) => x.card),
    ];
  }

  function getDueStats(cards = [], records = {}, nowIso = new Date().toISOString()) {
    const nowMs = parseMs(nowIso, Date.now());
    let newCount = 0;
    let learningCount = 0;
    let reviewDueCount = 0;
    let scheduledCount = 0;
    let soonestMs = Infinity;

    for (const card of cards) {
      const raw = records?.[card.id];
      const rec = raw ? seedLegacyRecord(raw, nowIso) : null;
      if (!rec || rec.state === 'new') {
        newCount += 1;
        continue;
      }
      const isLearning = rec.state === 'learning' || rec.state === 'relearning';
      const dueMs = rec.dueAt ? parseMs(rec.dueAt, nowMs) : nowMs;
      if (isLearning) {
        learningCount += 1;
      } else if (dueMs <= nowMs) {
        reviewDueCount += 1;
      } else {
        scheduledCount += 1;
        if (dueMs < soonestMs) soonestMs = dueMs;
      }
    }

    return {
      dueCount: newCount + learningCount + reviewDueCount,
      newCount,
      learningCount,
      reviewDueCount,
      scheduledCount,
      nextDueInDays: Number.isFinite(soonestMs) ? Math.max(0, (soonestMs - nowMs) / MS_PER_DAY) : null,
    };
  }

  return {
    id: 'fsrs-lite',
    engine: 'fsrs-lite',
    createRecord: (cardId) => createReviewRecord(cardId),
    review,
    previewIntervals,
    isCardDue,
    isCardMastered,
    getDueQueue,
    getDueStats,
    formatInterval,
  };
}
