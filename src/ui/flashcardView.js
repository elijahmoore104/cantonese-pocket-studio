// Flashcards tab view driven by CARD_TEMPLATES, FSRS-lite due scheduling, and high-freq-first new-card ordering.

import { formatInterval } from '../plugins/srsFsrs.js';
import { FREQ_TIER_LABELS, compareFreqRank } from '../schema/frequency.js';
import { REVIEW_RATINGS } from '../schema/review.js';
import { listDeckTagGroups } from '../schema/studyGroups.js';
import { CARD_TEMPLATES } from '../templates/registry.js';
import { renderFlashcardFace } from '../templates/renderer.js';
import { renderVisibilityButton } from './visibilityToggle.js';

const LEARN_AHEAD_MINUTES = 20;

export function mountFlashcardView({ app, audio, onBlockedAudio, onOpenStrokes }) {
  const categorySelect = document.getElementById('quizCategory');
  const tagSelect = document.getElementById('quizTagFilter');
  const toggleFrontBtn = document.getElementById('toggleFrontMode');
  const toggleHighFreqBtn = document.getElementById('toggleHighFreqFirst');
  const privacyBtn = document.getElementById('quizPrivacyToggle');
  const progressEl = document.getElementById('quizProgress');
  const summaryEl = document.getElementById('quizSrsSummary');
  const cardEl = document.getElementById('flashcard');
  const catBadge = document.getElementById('fcCategory');
  const freqBadge = document.getElementById('fcFreqBadge');
  const privateBadge = document.getElementById('fcPrivateBadge');
  const strokeBtn = document.getElementById('fcStrokeBtn');
  const speakBtn = document.getElementById('fcSpeakBtn');
  const frontEl = document.getElementById('fcFront');
  const frontHint = document.getElementById('fcFrontHint');
  const backEl = document.getElementById('fcBack');
  const flipLabel = document.getElementById('fcFlipLabel');
  const preFlipWrap = document.getElementById('fcPreFlipActions');
  const revealBtn = document.getElementById('fcRevealBtn');
  const skipBtn = document.getElementById('fcSkipBtn');
  const ratingWrap = document.getElementById('fcRatingActions');
  const studyAllBtn = document.getElementById('fcStudyAllBtn');

  const rateButtons = {
    again: document.getElementById('fcRateAgain'),
    hard: document.getElementById('fcRateHard'),
    good: document.getElementById('fcRateGood'),
    easy: document.getElementById('fcRateEasy'),
  };

  function sortByFreq(cards) {
    return cards
      .map((card, idx) => ({ card, idx, rank: app.getCardFrequency(card).rank }))
      .sort((a, b) => compareFreqRank(a.rank, b.rank) || a.idx - b.idx)
      .map((item) => item.card);
  }

  function filterByQuizTag(cards, quizTag) {
    if (!quizTag || quizTag === 'all') return cards;
    return cards.filter((c) => Array.isArray(c.tags) && c.tags.includes(quizTag));
  }

  function syncTagOptions(select, cards, selectedTag) {
    if (!select) return 'all';
    const groups = listDeckTagGroups(cards);
    const active = selectedTag && groups.some((g) => g.tag === selectedTag) ? selectedTag : 'all';
    select.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All groups';
    select.append(allOpt);
    for (const group of groups) {
      const opt = document.createElement('option');
      opt.value = group.tag;
      opt.textContent = `${group.label} (${group.count})`;
      select.append(opt);
    }
    select.value = active;
    return active;
  }

  function getDeck(state) {
    const visible = filterByQuizTag(app.getVisibleCards(), state.quizTag);
    const highFreqFirst = state.prefs.highFreqFirst !== false;
    if (state.quizCategory === 'Due') {
      return app.getDueQueue(visible, {
        learnAheadMinutes: LEARN_AHEAD_MINUTES,
        deferLearnAhead: true,
        newCardOrder: highFreqFirst ? 'freq-asc' : 'default',
        getCardFreqRank: (c) => app.getCardFrequency(c)?.rank ?? null,
      });
    }
    let filtered;
    if (state.quizCategory === 'All') filtered = visible;
    else if (state.quizCategory === 'Review') filtered = visible.filter((c) => !app.isMastered(c.id));
    else filtered = visible.filter((c) => c.category === state.quizCategory);
    return highFreqFirst ? sortByFreq(filtered) : filtered;
  }

  function currentCard(state) {
    const deck = getDeck(state);
    if (!deck.length) return { deck, card: null, idx: 0 };
    const idx = state.quizIndex % deck.length;
    return { deck, card: deck[idx], idx };
  }

  function setRatePreview(key, label) {
    const span = rateButtons[key]?.querySelector('.rate-interval');
    if (span) span.textContent = label || '';
  }

  categorySelect.addEventListener('change', () => app.setQuizCategory(categorySelect.value));
  tagSelect?.addEventListener('change', () => app.setQuizTag(tagSelect.value));
  toggleFrontBtn.addEventListener('click', () => app.toggleFrontMode());
  toggleHighFreqBtn?.addEventListener('click', () => app.toggleHighFreqFirst());
  privacyBtn.addEventListener('click', () => app.toggleShowPrivate());
  studyAllBtn.addEventListener('click', () => app.setQuizCategory('All'));

  cardEl.addEventListener('click', (e) => {
    if (e.target.closest('#fcSpeakBtn, #fcStrokeBtn')) return;
    app.flipQuiz();
  });

  strokeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const { card } = currentCard(app.getState());
    if (card && typeof onOpenStrokes === 'function') onOpenStrokes(card);
  });

  speakBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const { card } = currentCard(app.getState());
    if (!card) return;
    const played = audio.speak(card.hanzi, card.audioRef?.rate);
    if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
  });

  revealBtn.addEventListener('click', () => {
    if (!app.getState().quizFlipped) app.flipQuiz();
  });

  skipBtn.addEventListener('click', () => {
    const { deck } = currentCard(app.getState());
    app.skipQuiz(deck.length);
  });

  const ratingEntries = [
    ['again', REVIEW_RATINGS.AGAIN],
    ['hard', REVIEW_RATINGS.HARD],
    ['good', REVIEW_RATINGS.GOOD],
    ['easy', REVIEW_RATINGS.EASY],
  ];
  for (const [key, rating] of ratingEntries) {
    rateButtons[key]?.addEventListener('click', () => {
      const { deck, card } = currentCard(app.getState());
      if (card) app.rateQuiz(card.id, rating, deck.length);
    });
  }

  return {
    render(state) {
      const frontMode = state.prefs.frontMode === 'meaning' ? 'meaning' : 'hanzi';
      const highFreqFirst = state.prefs.highFreqFirst !== false;
      const allVisible = app.getVisibleCards();
      const activeQuizTag = syncTagOptions(tagSelect, allVisible, state.quizTag);
      const visible = filterByQuizTag(allVisible, activeQuizTag);
      const stats = app.getDueStats(visible);

      categorySelect.value = state.quizCategory;
      toggleFrontBtn.textContent = frontMode === 'hanzi' ? 'Front: 漢字' : 'Front: English';
      if (toggleHighFreqBtn) {
        toggleHighFreqBtn.textContent = highFreqFirst ? 'New: Common first' : 'New: Default order';
        toggleHighFreqBtn.classList.toggle('active', highFreqFirst);
        toggleHighFreqBtn.setAttribute('aria-pressed', String(highFreqFirst));
      }
      renderVisibilityButton(privacyBtn, {
        showPrivate: state.showPrivate,
        privateCount: app.getPrivateCount(),
      });

      const reviewPart = stats.learningCount + stats.reviewDueCount;
      summaryEl.textContent =
        `Due: ${stats.dueCount} (${stats.newCount} new · ${reviewPart} review) · Scheduled: ${stats.scheduledCount}`;

      const { deck, card, idx } = currentCard(state);
      frontEl.replaceChildren();
      backEl.replaceChildren();

      if (!card) {
        progressEl.textContent = '0 / 0';
        catBadge.textContent = 'Done!';
        freqBadge?.classList.add('hidden');
        privateBadge.classList.add('hidden');
        strokeBtn.classList.add('hidden');
        preFlipWrap.classList.add('hidden');
        ratingWrap.classList.add('hidden');

        const main = document.createElement('div');
        main.className = 'fc-main';
        main.textContent = 'All caught up 🎉';
        frontEl.append(main);

        if (state.quizCategory === 'Due' && stats.nextDueInDays !== null) {
          frontHint.textContent = `Next review in ${formatInterval(stats.nextDueInDays)}.`;
        } else {
          frontHint.textContent = 'Pick another category or study all cards.';
        }

        studyAllBtn.classList.toggle('hidden', !(state.quizCategory === 'Due' && visible.length > 0));
        backEl.classList.add('hidden');
        flipLabel.textContent = '';
        return;
      }

      studyAllBtn.classList.add('hidden');
      progressEl.textContent = `${idx + 1} / ${deck.length}`;
      catBadge.textContent = card.category;
      if (freqBadge) {
        const freqReady = Boolean(
          state.plugins?.frequency && state.plugins.frequency.getMeta?.().wordCount > 0,
        );
        if (freqReady) {
          const freq = app.getCardFrequency(card);
          freqBadge.textContent = FREQ_TIER_LABELS[freq.tier];
          freqBadge.className = `tag-pill pill-freq-${freq.tier}`;
          freqBadge.title = freq.rank
            ? `Spoken HK rank #${freq.rank} · ${FREQ_TIER_LABELS[freq.tier]}`
            : 'Outside Top 3k spoken HK words';
        } else {
          freqBadge.classList.add('hidden');
        }
      }
      privateBadge.classList.toggle('hidden', card.visibility !== 'private');
      const hasStrokes = Boolean(state.plugins?.strokes?.enabled && card.strokes?.chars?.length);
      strokeBtn.classList.toggle('hidden', !hasStrokes);

      const frontSpecs = CARD_TEMPLATES.flashcardFront[frontMode];
      frontEl.append(renderFlashcardFace(frontSpecs, card, state));
      frontHint.textContent = state.quizFlipped ? '' : 'Tap card to reveal';

      const revealSpecs = frontMode === 'hanzi'
        ? CARD_TEMPLATES.flashcardBack.revealForHanziFront
        : CARD_TEMPLATES.flashcardBack.revealForMeaningFront;
      backEl.append(
        renderFlashcardFace(CARD_TEMPLATES.flashcardBack.common, card, state),
        renderFlashcardFace(revealSpecs, card, state),
      );

      const metaWrap = document.createElement('div');
      metaWrap.className = 'text-xs muted col';
      metaWrap.style.gap = '4px';
      metaWrap.append(renderFlashcardFace(CARD_TEMPLATES.flashcardBack.meta, card, state));
      backEl.append(metaWrap);

      backEl.classList.toggle('hidden', !state.quizFlipped);
      flipLabel.textContent = state.quizFlipped
        ? 'Tap card to hide'
        : 'Tap anywhere on card to flip';

      const previews = app.previewCardIntervals(card.id);
      setRatePreview('again', previews.again);
      setRatePreview('hard', previews.hard);
      setRatePreview('good', previews.good);
      setRatePreview('easy', previews.easy);

      preFlipWrap.classList.toggle('hidden', state.quizFlipped);
      ratingWrap.classList.toggle('hidden', !state.quizFlipped);
    },
  };
}
