// Pure schema and streak/XP update helpers for Duolingo-style lesson progress.

export const LESSON_PROGRESS_VERSION = 1;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86400000;

function nonNegInt(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
}

function nullableDateKey(value) {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return DATE_KEY_RE.test(clean) ? clean : null;
}

export function toLocalDateKey(isoOrDate = new Date()) {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function dateKeyDiffDays(earlierKey, laterKey) {
  const a = Date.parse(`${earlierKey}T00:00:00.000Z`);
  const b = Date.parse(`${laterKey}T00:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  return Math.round((b - a) / MS_PER_DAY);
}

function normaliseCompletedLessons(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [lessonId, info] of Object.entries(raw)) {
    if (!lessonId || !info || typeof info !== 'object') continue;
    out[lessonId] = {
      completions: nonNegInt(info.completions),
      bestAccuracy: Math.min(100, nonNegInt(info.bestAccuracy)),
      bestStars: Math.min(3, nonNegInt(info.bestStars)),
      lastCompletedAt: typeof info.lastCompletedAt === 'string' && info.lastCompletedAt.trim()
        ? info.lastCompletedAt.trim()
        : null,
    };
  }
  return out;
}

function normaliseRecentIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 12) break;
  }
  return out;
}

export function createDefaultLessonProgress(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    schemaVersion: LESSON_PROGRESS_VERSION,
    totalXp: nonNegInt(src.totalXp),
    todayXp: nonNegInt(src.todayXp),
    todayDate: nullableDateKey(src.todayDate),
    dailyStreak: nonNegInt(src.dailyStreak),
    lastPracticeDate: nullableDateKey(src.lastPracticeDate),
    completedLessons: normaliseCompletedLessons(src.completedLessons),
    recentCardIds: normaliseRecentIds(src.recentCardIds),
    jyutpingHints: typeof src.jyutpingHints === 'boolean' ? src.jyutpingHints : true,
  };
}

export function recordLessonCompletion(
  progress,
  { lessonId = '', xpEarned = 0, accuracy = 0, stars = 1, drilledCardIds = [] } = {},
  nowIso = new Date().toISOString(),
) {
  const current = createDefaultLessonProgress(progress);
  const todayKey = toLocalDateKey(nowIso);
  const gain = nonNegInt(xpEarned);
  const acc = Math.min(100, Math.round(nonNegInt(accuracy)));
  const starCount = Math.min(3, Math.max(1, Math.round(Number(stars) || 1)));

  const todayXp = current.todayDate === todayKey ? current.todayXp + gain : gain;
  const totalXp = current.totalXp + gain;

  let dailyStreak = current.dailyStreak;
  if (current.lastPracticeDate === todayKey) {
    dailyStreak = Math.max(1, dailyStreak);
  } else if (current.lastPracticeDate && dateKeyDiffDays(current.lastPracticeDate, todayKey) === 1) {
    dailyStreak += 1;
  } else {
    dailyStreak = 1;
  }

  const completedLessons = { ...current.completedLessons };
  const cleanLessonId = String(lessonId ?? '').trim();
  if (cleanLessonId) {
    const prev = completedLessons[cleanLessonId] || {
      completions: 0,
      bestAccuracy: 0,
      bestStars: 0,
      lastCompletedAt: null,
    };
    completedLessons[cleanLessonId] = {
      completions: prev.completions + 1,
      bestAccuracy: Math.max(prev.bestAccuracy, acc),
      bestStars: Math.max(prev.bestStars, starCount),
      lastCompletedAt: nowIso,
    };
  }

  const mergedRecent = normaliseRecentIds([
    ...(Array.isArray(drilledCardIds) ? drilledCardIds : []),
    ...current.recentCardIds,
  ]);

  return {
    ...current,
    totalXp,
    todayXp,
    todayDate: todayKey,
    dailyStreak,
    lastPracticeDate: todayKey,
    completedLessons,
    recentCardIds: mergedRecent,
  };
}
