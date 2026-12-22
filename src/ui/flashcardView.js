// Flashcards tab view driven by CARD_TEMPLATES and FSRS-lite due scheduling.

import { formatInterval } from '../plugins/srsFsrs.js';
import { REVIEW_RATINGS } from '../schema/review.js';
import { CARD_TEMPLATES } from '../templates/registry.js';
import { renderFlashcardFace } from '../templates/renderer.js';
import { renderVisibilityButton } from './visibilityToggle.js';

const LEARN_AHEAD_MINUTES = 20;

export function mountFlashcardView({ app, audio, onBlockedAudio, onOpenStrokes }) {
  const categorySelect = document.getElementById('quizCategory');
  const toggleFrontBtn = document.getElementById('toggleFrontMode');
  const privacyBtn = document.getElementById('quizPrivacyToggle');
  const progressEl = document.getElementById('quizProgress');
  const summaryEl = document.getElementById('quizSrsSummary');
  const cardEl = document.getElementById('flashcard');
  const catBadge = document.getElementById('fcCategory');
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

  function getDeck(state) {
    const visible = app.getVisibleCards();
    if (state.quizCategory === 'Due') {
      return app.getDueQueue(visible, { learnAheadMinutes: LEARN_AHEAD_MINUTES });
    }
    if (state.quizCategory === 'All') return visible;
    if (state.quizCategory === 'Review') return visible.filter((c) => !app.isMastered(c.id));
    return visible.filter((c) => c.category === state.quizCategory);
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
  toggleFrontBtn.addEventListener('click', () => app.toggleFrontMode());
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
      const visible = app.getVisibleCards();
      const stats = app.getDueStats(visible);

      categorySelect.value = state.quizCategory;
      toggleFrontBtn.textContent = frontMode === 'hanzi' ? 'Front: 漢字' : 'Front: English';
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
        privateBadge.classList.add('hidden');
        strokeBtn.classList.add('hidden');
        preFlipWrap.classList.add('hidden');
        ratingWrap.classList.add('hidden');

        const main = document.createElement('div');
        main.className = 'fc-main';
        main.textContent = state.quizCategory === 'Due'
          ? 'All caught up for today 🎉'
          : 'All caught up 🎉';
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
