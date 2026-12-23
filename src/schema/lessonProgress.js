// Pure schema and unified streak/activity/XP update helpers for study progress.

export const LESSON_PROGRESS_VERSION = 1;
export const MAX_ACTIVITY_DAYS = 90;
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

function normaliseDailyActivity(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = [];
  for (const [key, val] of Object.entries(raw)) {
    if (!DATE_KEY_RE.test(key) || !val || typeof val !== 'object') continue;
    const reviews = nonNegInt(val.reviews);
    const drills = nonNegInt(val.drills);
    const xp = nonNegInt(val.xp);
    if (reviews + drills + xp === 0) continue;
    entries.push([key, { reviews, drills, xp }]);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const trimmed = entries.slice(-MAX_ACTIVITY_DAYS);
  const out = {};
  for (const [key, val] of trimmed) out[key] = val;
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

function advanceStreak(current, todayKey) {
  if (current.lastPracticeDate === todayKey) {
    return Math.max(1, current.dailyStreak);
  }
  if (current.lastPracticeDate && dateKeyDiffDays(current.lastPracticeDate, todayKey) === 1) {
    return current.dailyStreak + 1;
  }
  return 1;
}

export function createDefaultLessonProgress(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const dailyStreak = nonNegInt(src.dailyStreak);
  return {
    schemaVersion: LESSON_PROGRESS_VERSION,
    totalXp: nonNegInt(src.totalXp),
    todayXp: nonNegInt(src.todayXp),
    todayDate: nullableDateKey(src.todayDate),
    dailyStreak,
    longestStreak: Math.max(nonNegInt(src.longestStreak), dailyStreak),
    lastPracticeDate: nullableDateKey(src.lastPracticeDate),
    dailyActivity: normaliseDailyActivity(src.dailyActivity),
    completedLessons: normaliseCompletedLessons(src.completedLessons),
    recentCardIds: normaliseRecentIds(src.recentCardIds),
    jyutpingHints: typeof src.jyutpingHints === 'boolean' ? src.jyutpingHints : true,
  };
}

export function recordStudyActivity(
  progress,
  { reviews = 0, drills = 0, xp = 0 } = {},
  nowIso = new Date().toISOString(),
) {
  const current = createDefaultLessonProgress(progress);
  const addReviews = nonNegInt(reviews);
  const addDrills = nonNegInt(drills);
  const addXp = nonNegInt(xp);
  if (addReviews + addDrills + addXp === 0) return current;

  const todayKey = toLocalDateKey(nowIso);
  const prevDay = current.dailyActivity[todayKey] || { reviews: 0, drills: 0, xp: 0 };
  const dailyActivity = normaliseDailyActivity({
    ...current.dailyActivity,
    [todayKey]: {
      reviews: prevDay.reviews + addReviews,
      drills: prevDay.drills + addDrills,
      xp: prevDay.xp + addXp,
    },
  });

  const dailyStreak = advanceStreak(current, todayKey);
  const longestStreak = Math.max(current.longestStreak, dailyStreak);
  const todayXp = addXp > 0
    ? (current.todayDate === todayKey ? current.todayXp + addXp : addXp)
    : current.todayXp;
  const totalXp = current.totalXp + addXp;
  const todayDate = addXp > 0 ? todayKey : current.todayDate;

  return {
    ...current,
    totalXp,
    todayXp,
    todayDate,
    dailyStreak,
    longestStreak,
    lastPracticeDate: todayKey,
    dailyActivity,
  };
}

export function getEffectiveStreak(progress, nowIso = new Date().toISOString()) {
  const current = createDefaultLessonProgress(progress);
  const todayKey = toLocalDateKey(nowIso);
  const studiedToday = Boolean(current.lastPracticeDate && current.lastPracticeDate === todayKey);
  const diff = current.lastPracticeDate ? dateKeyDiffDays(current.lastPracticeDate, todayKey) : NaN;

  let currentStreak = 0;
  let atRisk = false;
  if (studiedToday) {
    currentStreak = Math.max(1, current.dailyStreak);
  } else if (diff === 1 && current.dailyStreak > 0) {
    currentStreak = current.dailyStreak;
    atRisk = true;
  }

  return {
    current: currentStreak,
    longest: Math.max(current.longestStreak, currentStreak),
    studiedToday,
    atRisk,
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
  const dailyStreak = advanceStreak(current, todayKey);
  const longestStreak = Math.max(current.longestStreak, dailyStreak);

  const prevDay = current.dailyActivity[todayKey] || { reviews: 0, drills: 0, xp: 0 };
  const dailyActivity = normaliseDailyActivity({
    ...current.dailyActivity,
    [todayKey]: {
      reviews: prevDay.reviews,
      drills: prevDay.drills,
      xp: prevDay.xp + gain,
    },
  });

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
    longestStreak,
    lastPracticeDate: todayKey,
    dailyActivity,
    completedLessons,
    recentCardIds: mergedRecent,
  };
}
