// Learned Vocabulary & Daily Progress Dashboard under Study → Vocab.

import { LESSONS } from '../data/lessons.js';
import { formatCardGloss } from '../schema/gloss.js';
import { computeProgressSummary } from '../schema/progressStats.js';
import { formatAuDate } from '../storage/persistence.js';
import { createMascotSvg } from './mascot.js';

const VOCAB_FILTERS = Object.freeze([
  { id: 'all', label: 'All learned' },
  { id: 'weak', label: 'Needs practice' },
  { id: 'strong', label: 'Strong' },
  { id: 'mastered', label: 'Mastered' },
]);

const GOAL_OPTIONS = Object.freeze([10, 20, 30, 50]);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountVocabView({ app, audio, onBlockedAudio, onStartPractice }) {
  const progressCard = document.getElementById('vocabProgressCard');
  const statsCard = document.getElementById('vocabStatsCard');
  const practiceBtn = document.getElementById('vocabPracticeBtn');
  const chipsWrap = document.getElementById('vocabFilterChips');
  const searchInput = document.getElementById('vocabSearchInput');
  const listEl = document.getElementById('vocabList');

  let activeFilter = 'all';
  let searchQuery = '';

  if (chipsWrap) {
    chipsWrap.replaceChildren();
    for (const f of VOCAB_FILTERS) {
      const btn = el('button', `chip${f.id === activeFilter ? ' active' : ''}`, f.label);
      btn.type = 'button';
      btn.dataset.vocabFilter = f.id;
      chipsWrap.append(btn);
    }
    chipsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-vocab-filter]');
      if (!btn) return;
      activeFilter = btn.dataset.vocabFilter;
      for (const node of chipsWrap.querySelectorAll('button[data-vocab-filter]')) {
        node.classList.toggle('active', node.dataset.vocabFilter === activeFilter);
      }
      render(app.getState());
    });
  }

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    render(app.getState());
  });

  practiceBtn?.addEventListener('click', () => {
    if (typeof onStartPractice === 'function') onStartPractice();
    else {
      app.setStudySubtab('lessons');
      app.setTab('quiz');
    }
  });

  listEl?.addEventListener('click', (e) => {
    const speakBtn = e.target.closest('button[data-vocab-speak]');
    if (speakBtn) {
      const card = app.getState().cards.find((c) => c.id === speakBtn.dataset.vocabSpeak);
      if (!card) return;
      const played = audio.speak(card.hanzi, card.audioRef?.rate);
      if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
      return;
    }
    const pracBtn = e.target.closest('button[data-vocab-practice]');
    if (pracBtn) {
      if (typeof onStartPractice === 'function') onStartPractice(pracBtn.dataset.vocabPractice);
      else app.setStudySubtab('lessons');
    }
  });

  function renderProgressDashboard(summary, state) {
    if (!progressCard) return;
    progressCard.replaceChildren();

    const head = el('div', 'row between wrap');
    head.style.alignItems = 'center';
    head.style.gap = '8px';

    const titleWrap = el('div', 'row');
    titleWrap.style.gap = '8px';
    titleWrap.style.alignItems = 'center';
    titleWrap.append(
      createMascotSvg({
        mascotId: state.prefs?.mascotId || 'lorikeet',
        mood: summary.today.metGoal ? 'cheer' : 'wave',
        size: 40,
        label: '',
        doc: document,
      }),
    );
    const titleText = el('div', 'col');
    titleText.style.gap = '1px';
    titleText.append(
      el('h2', '', 'Daily Progress'),
      el('span', 'text-xs muted tabular', `${summary.today.count} / ${summary.today.goal} today`),
    );
    titleWrap.append(titleText);

    const goalSelect = document.createElement('select');
    goalSelect.className = 'progress-goal-select';
    goalSelect.setAttribute('aria-label', 'Daily study goal');
    const goalValues = GOAL_OPTIONS.includes(summary.today.goal)
      ? GOAL_OPTIONS
      : [...GOAL_OPTIONS, summary.today.goal].sort((a, b) => a - b);
    for (const val of goalValues) {
      const opt = document.createElement('option');
      opt.value = String(val);
      opt.textContent = `${val} / day`;
      goalSelect.append(opt);
    }
    goalSelect.value = String(summary.today.goal);
    goalSelect.addEventListener('change', () => {
      app.setDailyGoal?.(Number(goalSelect.value));
    });

    head.append(titleWrap, goalSelect);
    progressCard.append(head);

    const goalTrack = el('div', 'mastery-bar');
    const goalFill = el('div', `mastery-fill ${summary.today.metGoal ? 'mastery-fill-mastered' : 'progress-fill-goal'}`);
    goalFill.style.width = `${summary.today.pct}%`;
    goalTrack.append(goalFill);
    progressCard.append(goalTrack);

    const remaining = Math.max(0, summary.today.goal - summary.today.count);
    let goalLine = summary.today.metGoal
      ? `Goal reached! · Streak: ${summary.streak.current}d (best ${summary.streak.longest}d)`
      : `${remaining} more to reach today's goal · Streak: ${summary.streak.current}d (best ${summary.streak.longest}d)`;
    if (summary.streak.atRisk && !summary.today.metGoal) {
      goalLine = `Practise today to keep your ${summary.streak.current}d streak! · ${remaining} more for goal`;
    }
    progressCard.append(el('p', summary.streak.atRisk ? 'lint-warn tabular' : 'text-xs muted tabular', goalLine));

    // 14-day activity heatmap (7 columns × 2 rows)
    const heatWrap = el('div', 'col');
    heatWrap.style.gap = '4px';
    const heatHead = el('div', 'row between wrap');
    heatHead.append(
      el('span', 'text-xs font-medium', 'Last 14 days'),
      el('span', 'text-xs muted tabular', `${summary.totals.activeDays14}/14 active · ${summary.totals.actions14} reviews & drills`),
    );
    const grid = el('div', 'heatmap-grid');
    grid.setAttribute('role', 'list');
    grid.setAttribute('aria-label', '14-day study activity heatmap');
    for (const day of summary.days) {
      const cell = el('div', `heat-cell heat-${day.level}${day.isToday ? ' heat-today' : ''}`, day.weekday);
      cell.setAttribute('role', 'listitem');
      const tipDate = formatAuDate(`${day.dateKey}T00:00:00.000Z`) || day.dateKey;
      const tip = `${tipDate}: ${day.reviews} review${day.reviews === 1 ? '' : 's'}, ${day.drills} drill${day.drills === 1 ? '' : 's'}, ${day.xp} XP`;
      cell.title = tip;
      cell.setAttribute('aria-label', tip);
      grid.append(cell);
    }
    heatWrap.append(heatHead, grid);
    progressCard.append(heatWrap);

    // Core 500 journey + mastery tier summary
    const coreWrap = el('div', 'col');
    coreWrap.style.gap = '5px';
    coreWrap.style.paddingTop = '6px';
    coreWrap.style.borderTop = '1px solid var(--border)';
    const coreHead = el('div', 'row between wrap');
    coreHead.append(
      el('span', 'text-xs font-medium', 'Core 500 journey'),
      el('span', 'text-xs muted tabular', `${summary.core500.learned} learned · ${summary.core500.mastered} mastered / ${summary.core500.target}`),
    );
    const coreBar = el('div', 'core500-bar');
    const learnedSeg = el('div', 'core500-fill-learned');
    learnedSeg.style.width = `${summary.core500.learnedPct}%`;
    const masteredSeg = el('div', 'core500-fill-mastered');
    masteredSeg.style.width = `${summary.core500.masteredPct}%`;
    coreBar.append(learnedSeg, masteredSeg);

    const tierRow = el('div', 'row wrap');
    tierRow.style.gap = '5px';
    for (const item of [
      { cls: 'mastery-tier-learning', text: `Learning ${summary.tiers.learning}` },
      { cls: 'mastery-tier-familiar', text: `Familiar ${summary.tiers.familiar}` },
      { cls: 'mastery-tier-strong', text: `Strong ${summary.tiers.strong}` },
      { cls: 'mastery-tier-mastered', text: `Mastered ${summary.tiers.mastered}` },
    ]) {
      tierRow.append(el('span', `tag-pill tabular ${item.cls}`, item.text));
    }
    coreWrap.append(coreHead, coreBar, tierRow);
    progressCard.append(coreWrap);
  }

  function renderStats(learnedItems, summary, state) {
    if (!statsCard) return;
    const masteredCount = learnedItems.filter((it) => it.mastery.mastered).length;
    const lp = state.lessonProgress || {};
    const stats = [
      { value: String(learnedItems.length), label: 'Learned' },
      { value: String(masteredCount), label: 'Mastered' },
      { value: `${summary.streak.current}d`, label: 'Streak' },
      { value: String(lp.totalXp || 0), label: 'Total XP' },
    ];
    statsCard.replaceChildren();
    for (const s of stats) {
      const box = el('div', 'vocab-stat-box');
      box.append(
        el('span', 'vocab-stat-value tabular', s.value),
        el('span', 'text-xs muted', s.label),
      );
      statsCard.append(box);
    }
    if (practiceBtn) {
      practiceBtn.disabled = learnedItems.length === 0;
    }
  }

  function render(state) {
    if (!listEl) return;
    const visible = app.getVisibleCards();
    const summary = computeProgressSummary({
      cards: visible,
      getWordMastery: (id) => app.getWordMastery(id),
      getCardFrequency: (card) => app.getCardFrequency?.(card) || { rank: null },
      lessonProgress: state.lessonProgress,
      dailyGoal: state.prefs?.dailyGoal || 20,
      totalLessons: LESSONS.length,
    });
    const learnedItems = visible
      .map((card) => ({ card, mastery: app.getWordMastery(card.id) }))
      .filter((it) => it.mastery.learned);

    renderProgressDashboard(summary, state);
    renderStats(learnedItems, summary, state);

    const filtered = learnedItems
      .filter(({ card, mastery }) => {
        if (activeFilter === 'weak' && mastery.score >= 70) return false;
        if (activeFilter === 'strong' && (mastery.score < 70 || mastery.mastered)) return false;
        if (activeFilter === 'mastered' && !mastery.mastered) return false;
        if (!searchQuery) return true;
        return [card.hanzi, card.jyutping, card.meaning, formatCardGloss(card).primary]
          .some((v) => String(v || '').toLowerCase().includes(searchQuery));
      })
      .sort((a, b) => a.mastery.score - b.mastery.score || a.card.hanzi.localeCompare(b.card.hanzi));

    listEl.replaceChildren();
    if (!learnedItems.length) {
      const empty = el('div', 'card text-xs muted');
      empty.style.textAlign = 'center';
      empty.style.padding = '22px';
      empty.textContent = 'No learned words yet. Complete a Lesson, rate a Flashcard, or tap + Add to vocab on any Phrase.';
      listEl.append(empty);
      return;
    }
    if (!filtered.length) {
      const empty = el('div', 'card text-xs muted');
      empty.style.textAlign = 'center';
      empty.style.padding = '20px';
      empty.textContent = 'No learned words match this filter.';
      listEl.append(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const { card, mastery } of filtered) {
      const row = el('div', 'card vocab-row col');

      const top = el('div', 'row between');
      top.style.alignItems = 'flex-start';

      const main = el('div', 'col');
      main.style.gap = '2px';
      main.style.minWidth = '0';
      main.style.flex = '1';

      const head = el('div', 'row wrap');
      head.style.gap = '6px';
      head.append(
        el('span', 'text-base font-semibold', card.hanzi),
        el('span', 'text-xs mono muted', card.jyutping),
        el('span', `tag-pill mastery-tier-${mastery.tier}`, mastery.label),
      );
      if (card.visibility === 'private') head.append(el('span', 'badge private', 'Private'));

      main.append(head, el('div', 'text-xs muted', formatCardGloss(card).primary));

      const speakBtn = el('button', 'speak-btn', state.hkAudioReady ? '🔊' : '🔇');
      speakBtn.type = 'button';
      speakBtn.title = 'Speak Cantonese (zh-HK only)';
      speakBtn.dataset.vocabSpeak = card.id;

      top.append(main, speakBtn);
      row.append(top);

      const barWrap = el('div', 'row');
      barWrap.style.gap = '8px';
      barWrap.style.alignItems = 'center';

      const track = el('div', 'mastery-bar');
      track.style.flex = '1';
      const fill = el('div', `mastery-fill mastery-fill-${mastery.tier}`);
      fill.style.width = `${mastery.score}%`;
      track.append(fill);

      const scoreText = el('span', 'text-xs mono tabular font-medium', `${mastery.score}/100`);
      barWrap.append(track, scoreText);
      row.append(barWrap);

      const meta = el('div', 'row between wrap');
      meta.style.gap = '6px';
      const statsText = `${mastery.distinctDaysCount}/3 days · ${mastery.reps}/5 recalls · ${mastery.streak} streak`;
      const metaLabel = mastery.gateHint ? `${statsText} · ${mastery.gateHint}` : statsText;
      meta.append(el('span', 'text-xs muted tabular', metaLabel));

      const pBtn = el('button', 'btn-sm', 'Practice');
      pBtn.type = 'button';
      pBtn.dataset.vocabPractice = card.id;
      meta.append(pBtn);
      row.append(meta);

      frag.append(row);
    }
    listEl.append(frag);
  }

  return { render };
}
