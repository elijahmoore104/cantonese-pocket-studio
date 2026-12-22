// Phase 1 mastery scheduler implementing the 4-rating SrsScheduler contract.

import { REVIEW_RATINGS, createReviewRecord } from '../schema/review.js';

export function createLegacyMasteryScheduler() {
  return {
    id: 'legacy-mastery',
    engine: 'legacy-mastery',

    createRecord(cardId) {
      return createReviewRecord(cardId);
    },

    review(record, rating, now = new Date().toISOString()) {
      const base = createReviewRecord(record?.cardId || '', record);
      const passed = Number(rating) >= REVIEW_RATINGS.GOOD;
      // Preserve stability, difficulty, ease, and intervalDays for Phase 2 FSRS-lite carry-over.
      return createReviewRecord(base.cardId, {
        ...base,
        state: passed ? 'mastered' : 'learning',
        legacyMastered: passed,
        reps: passed ? base.reps + 1 : base.reps,
        lapses: passed ? base.lapses : base.lapses + 1,
        lastReviewedAt: now,
      });
    },

    previewIntervals() {
      return {
        again: 'Review',
        hard: 'Review',
        good: 'Mastered',
        easy: 'Mastered',
      };
    },

    getDueQueue(cards = [], records = {}) {
      return cards.filter((card) => {
        const rec = records?.[card.id];
        return !(rec && (rec.state === 'mastered' || rec.legacyMastered));
      });
    },
  };
}
