/**
 * Decoupled study scheduling state (SRS-ready) and persistent UI preferences.
 * Kept strictly separate from Card content so editing notes or syncing starter
 * cards never resets study progress.
 *
 * Decision 2A: `showPrivate` is ephemeral in-memory UI state and is explicitly
 * stripped from persistent preferences so private cards reset to hidden on cold launch.
 */

export const REVIEW_SCHEMA_VERSION = 2;
export const PREFS_SCHEMA_VERSION = 2;

export const REVIEW_STATES = Object.freeze([
  'new',
  'learning',
  'review',
  'relearning',
  'mastered',
]);

export const REVIEW_ENGINES = Object.freeze(['legacy-mastery', 'fsrs-lite', 'sm2']);

export const REVIEW_RATINGS = Object.freeze({
  AGAIN: 1,
  HARD: 2,
  GOOD: 3,
  EASY: 4,
});

const FRONT_MODES = Object.freeze(['hanzi', 'meaning']);

function nonNegNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function positiveNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function nullableIsoString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function clampSpeechRate(value, fallback = 0.88) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(1.5, Math.max(0.5, num));
}

export function createReviewRecord(cardId, overrides = {}) {
  const src = overrides && typeof overrides === 'object' ? overrides : {};
  const state = REVIEW_STATES.includes(src.state) ? src.state : 'new';

  return {
    cardId: String(cardId),
    state,
    legacyMastered: Boolean(src.legacyMastered),
    dueAt: nullableIsoString(src.dueAt),
    intervalDays: nonNegNumber(src.intervalDays, 0),
    stability: nonNegNumber(src.stability, 0),
    difficulty: nonNegNumber(src.difficulty, 0),
    ease: positiveNumber(src.ease, 2.5),
    reps: Math.floor(nonNegNumber(src.reps, 0)),
    lapses: Math.floor(nonNegNumber(src.lapses, 0)),
    lastReviewedAt: nullableIsoString(src.lastReviewedAt),
  };
}

export function normaliseReviewRecord(cardId, raw) {
  return createReviewRecord(cardId, raw && typeof raw === 'object' ? raw : {});
}

export function createSrsSnapshot(records = {}, options = {}) {
  const now = options.now || new Date().toISOString();
  const engine = REVIEW_ENGINES.includes(options.engine) ? options.engine : 'legacy-mastery';
  const normalisedRecords = {};

  if (records && typeof records === 'object' && !Array.isArray(records)) {
    for (const [key, value] of Object.entries(records)) {
      if (!key) continue;
      normalisedRecords[key] = normaliseReviewRecord(key, value);
    }
  }

  return {
    schemaVersion: REVIEW_SCHEMA_VERSION,
    engine,
    updatedAt: typeof options.updatedAt === 'string' && options.updatedAt.trim()
      ? options.updatedAt.trim()
      : now,
    records: normalisedRecords,
  };
}

export function createDefaultPrefs(overrides = {}) {
  const src = overrides && typeof overrides === 'object' ? overrides : {};
  const frontMode = FRONT_MODES.includes(src.frontMode) ? src.frontMode : 'hanzi';
  const speechRate = clampSpeechRate(src.speechRate, 0.88);
  const preset =
    typeof src.activeTemplatePreset === 'string' && src.activeTemplatePreset.trim()
      ? src.activeTemplatePreset.trim()
      : 'default';

  const highFreqFirst = typeof src.highFreqFirst === 'boolean' ? src.highFreqFirst : true;
  const pairingsNext = typeof src.pairingsNext === 'boolean' ? src.pairingsNext : true;

  // Intentionally omit `showPrivate` and any unknown fields (Decision 2A).
  return {
    schemaVersion: PREFS_SCHEMA_VERSION,
    frontMode,
    speechRate,
    activeTemplatePreset: preset,
    highFreqFirst,
    pairingsNext,
  };
}
