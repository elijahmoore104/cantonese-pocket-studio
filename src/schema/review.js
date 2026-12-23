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

export const REVIEW_ENGINES = Object.freeze(['legacy-mastery', 'fsrs-lite', 'mastery-v1', 'sm2']);

export const REVIEW_RATINGS = Object.freeze({
  AGAIN: 1,
  HARD: 2,
  GOOD: 3,
  EASY: 4,
});

const FRONT_MODES = Object.freeze(['hanzi', 'meaning']);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const THEME_MODES = Object.freeze(['system', 'light', 'dark']);
export const MASCOT_IDS = Object.freeze(['lorikeet', 'cat', 'collie']);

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

function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(100, Math.max(0, Math.round(num)));
}

function normaliseDistinctDays(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = typeof item === 'string' ? item.trim() : '';
    if (!DATE_KEY_RE.test(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  out.sort();
  return out.slice(-10);
}

function inferSeedScore(state, legacyMastered, reps) {
  if (state === 'mastered' || legacyMastered) return 60;
  if (state === 'review' && reps > 0) return Math.min(75, Math.round(20 + reps * 12));
  if ((state === 'learning' || state === 'relearning') && reps > 0) return 15;
  return 0;
}

function clampSpeechRate(value, fallback = 0.88) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(1.5, Math.max(0.5, num));
}

export function createReviewRecord(cardId, overrides = {}) {
  const src = overrides && typeof overrides === 'object' ? overrides : {};
  const state = REVIEW_STATES.includes(src.state) ? src.state : 'new';
  const legacyMastered = Boolean(src.legacyMastered);
  const reps = Math.floor(nonNegNumber(src.reps, 0));
  const lastReviewedAt = nullableIsoString(src.lastReviewedAt);
  const score = src.score !== undefined
    ? clampScore(src.score)
    : inferSeedScore(state, legacyMastered, reps);
  const dayGainDate = typeof src.dayGainDate === 'string' && DATE_KEY_RE.test(src.dayGainDate.trim())
    ? src.dayGainDate.trim()
    : null;
  const learnedAt = src.learnedAt !== undefined
    ? nullableIsoString(src.learnedAt)
    : score > 0
      ? lastReviewedAt
      : null;

  return {
    cardId: String(cardId),
    state,
    legacyMastered,
    dueAt: nullableIsoString(src.dueAt),
    intervalDays: nonNegNumber(src.intervalDays, 0),
    stability: nonNegNumber(src.stability, 0),
    difficulty: nonNegNumber(src.difficulty, 0),
    ease: positiveNumber(src.ease, 2.5),
    reps,
    lapses: Math.floor(nonNegNumber(src.lapses, 0)),
    lastReviewedAt,
    score,
    streak: Math.floor(nonNegNumber(src.streak, 0)),
    activeCorrect: Math.floor(nonNegNumber(src.activeCorrect, 0)),
    distinctDays: normaliseDistinctDays(src.distinctDays),
    dayGainDate,
    dayGain: Math.floor(nonNegNumber(src.dayGain, 0)),
    learnedAt,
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
  const tutorialDismissed = Boolean(src.tutorialDismissed);
  const themeMode = THEME_MODES.includes(src.themeMode) ? src.themeMode : 'system';
  const mascotId = MASCOT_IDS.includes(src.mascotId) ? src.mascotId : 'lorikeet';
  const rawGoal = Number(src.dailyGoal);
  const dailyGoal = Number.isFinite(rawGoal)
    ? Math.min(100, Math.max(5, Math.round(rawGoal)))
    : 20;
  const lastBackupAt = nullableIsoString(src.lastBackupAt);

  // Intentionally omit `showPrivate` and any unknown fields (Decision 2A).
  return {
    schemaVersion: PREFS_SCHEMA_VERSION,
    frontMode,
    speechRate,
    activeTemplatePreset: preset,
    highFreqFirst,
    pairingsNext,
    tutorialDismissed,
    themeMode,
    mascotId,
    dailyGoal,
    lastBackupAt,
  };
}
