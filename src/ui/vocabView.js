// Learned Vocabulary view under Study → Vocab with mastery bars, filters, and practice jump.

import { formatCardGloss } from '../schema/gloss.js';

const VOCAB_FILTERS = Object.freeze([
  { id: 'all', label: 'All learned' },
  { id: 'weak', label: 'Needs practice' },
  { id: 'strong', label: 'Strong' },
  { id: 'mastered', label: 'Mastered' },
]);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountVocabView({ app, audio, onBlockedAudio, onStartPractice }) {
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

  function renderStats(learnedItems, state) {
    if (!statsCard) return;
    const masteredCount = learnedItems.filter((it) => it.mastery.mastered).length;
    const lp = state.lessonProgress || {};
    const stats = [
      { value: String(learnedItems.length), label: 'Learned' },
      { value: String(masteredCount), label: 'Mastered' },
      { value: `${lp.dailyStreak || 0}d`, label: 'Streak' },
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
    const learnedItems = visible
      .map((card) => ({ card, mastery: app.getWordMastery(card.id) }))
      .filter((it) => it.mastery.learned);

    renderStats(learnedItems, state);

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
