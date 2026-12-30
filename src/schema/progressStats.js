// Pure analytics helpers for the 14-day activity heatmap, tier counts, and Core 500 progress.

import {
  createDefaultLessonProgress,
  getEffectiveStreak,
  toLocalDateKey,
} from './lessonProgress.js';

const MS_PER_DAY = 86400000;
const SHORT_WEEKDAYS = Object.freeze(['S', 'M', 'T', 'W', 'T', 'F', 'S']);

function clampGoal(goal) {
  const num = Number(goal);
  return Number.isFinite(num) ? Math.min(100, Math.max(5, Math.round(num))) : 20;
}

export function buildRecentActivityDays(
  lessonProgress,
  { days = 14, dailyGoal = 20, nowIso = new Date().toISOString() } = {},
) {
  const lp = createDefaultLessonProgress(lessonProgress);
  const goal = clampGoal(dailyGoal);
  const totalDays = Math.max(1, Math.min(90, Math.floor(Number(days) || 14)));
  const todayKey = toLocalDateKey(nowIso);
  const todayTs = Date.parse(`${todayKey}T00:00:00.000Z`);

  const out = [];
  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(todayTs - offset * MS_PER_DAY);
    const dateKey = d.toISOString().slice(0, 10);
    const entry = lp.dailyActivity[dateKey] || { reviews: 0, drills: 0, xp: 0 };
    const count = entry.reviews + entry.drills;
    let level = 0;
    if (count >= goal) level = 3;
    else if (count >= Math.ceil(goal * 0.5)) level = 2;
    else if (count > 0) level = 1;

    out.push({
      dateKey,
      weekday: SHORT_WEEKDAYS[d.getUTCDay()],
      dayNum: d.getUTCDate(),
      reviews: entry.reviews,
      drills: entry.drills,
      xp: entry.xp,
      count,
      level,
      metGoal: count >= goal,
      isToday: offset === 0,
    });
  }
  return out;
}

export function computeProgressSummary({
  cards = [],
  getWordMastery = () => ({ tier: 'new', learned: false, mastered: false }),
  getCardFrequency = () => ({ rank: null }),
  lessonProgress = {},
  dailyGoal = 20,
  totalLessons = 13,
  nowIso = new Date().toISOString(),
} = {}) {
  const lp = createDefaultLessonProgress(lessonProgress);
  const goal = clampGoal(dailyGoal);
  const streak = getEffectiveStreak(lp, nowIso);
  const days = buildRecentActivityDays(lp, { days: 14, dailyGoal: goal, nowIso });
  const todayEntry = days[days.length - 1] || { reviews: 0, drills: 0, xp: 0, count: 0, metGoal: false };
  const todayKey = toLocalDateKey(nowIso);
  const todayXp = Math.max(todayEntry.xp, lp.todayDate === todayKey ? lp.todayXp : 0);

  const tiers = { new: 0, learning: 0, familiar: 0, strong: 0, mastered: 0 };
  const seenCore = new Set();
  let learned = 0;
  let mastered = 0;
  let coreLearned = 0;
  let coreMastered = 0;

  for (const card of Array.isArray(cards) ? cards : []) {
    if (!card?.id) continue;
    const m = getWordMastery(card.id) || {};
    const tier = Object.prototype.hasOwnProperty.call(tiers, m.tier) ? m.tier : 'new';
    tiers[tier] += 1;
    if (m.learned) learned += 1;
    if (m.mastered) mastered += 1;

    const rank = getCardFrequency(card)?.rank;
    const inCore500 = card.category === 'Core 500' || (Number.isFinite(rank) && rank > 0 && rank <= 500);
    if (inCore500 && !seenCore.has(card.id)) {
      seenCore.add(card.id);
      if (m.learned) coreLearned += 1;
      if (m.mastered) coreMastered += 1;
    }
  }

  const activeDays14 = days.filter((d) => d.count > 0 || d.xp > 0).length;
  const actions14 = days.reduce((sum, d) => sum + d.count, 0);
  const lessonsCompleted = Object.keys(lp.completedLessons || {}).length;
  const target = 500;

  return {
    streak,
    days,
    today: {
      count: todayEntry.count,
      reviews: todayEntry.reviews,
      drills: todayEntry.drills,
      xp: todayXp,
      goal,
      pct: Math.min(100, Math.round((todayEntry.count / goal) * 100)),
      metGoal: todayEntry.count >= goal,
    },
    tiers,
    totals: {
      totalCards: Array.isArray(cards) ? cards.length : 0,
      learned,
      mastered,
      activeDays14,
      actions14,
      lessonsCompleted,
      totalLessons: Math.max(lessonsCompleted, Number(totalLessons) || 0),
    },
    core500: {
      inDeck: seenCore.size,
      learned: coreLearned,
      mastered: coreMastered,
      target,
      learnedPct: Math.min(100, Math.round((coreLearned / target) * 100)),
      masteredPct: Math.min(100, Math.round((coreMastered / target) * 100)),
    },
  };
}
