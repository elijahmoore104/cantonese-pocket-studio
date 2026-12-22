// Flashcards tab view driven by CARD_TEMPLATES and decoupled SRS state.

import { CARD_TEMPLATES } from '../templates/registry.js';
import { renderFlashcardFace } from '../templates/renderer.js';
import { renderVisibilityButton } from './visibilityToggle.js';

export function mountFlashcardView({ app, audio, onBlockedAudio, onOpenStrokes }) {
  const categorySelect = document.getElementById('quizCategory');
  const toggleFrontBtn = document.getElementById('toggleFrontMode');
  const privacyBtn = document.getElementById('quizPrivacyToggle');
  const progressEl = document.getElementById('quizProgress');
  const cardEl = document.getElementById('flashcard');
  const catBadge = document.getElementById('fcCategory');
  const privateBadge = document.getElementById('fcPrivateBadge');
  const strokeBtn = document.getElementById('fcStrokeBtn');
  const speakBtn = document.getElementById('fcSpeakBtn');
  const frontEl = document.getElementById('fcFront');
  const frontHint = document.getElementById('fcFrontHint');
  const backEl = document.getElementById('fcBack');
  const flipLabel = document.getElementById('fcFlipLabel');
  const againBtn = document.getElementById('fcAgainBtn');
  const nextBtn = document.getElementById('fcNextBtn');
  const knowBtn = document.getElementById('fcKnowBtn');

  function getDeck(state) {
    const visible = app.getVisibleCards();
    if (state.quizCategory === 'All') return visible;
    if (state.quizCategory === 'Review') return visible.filter((c) => !app.isMastered(c.id));
    return visible.filter((c) => c.category === state.quizCategory);
  }

  function currentCard(state) {
    const deck = getDeck(state);
    if (!deck.length) return { deck, card: null };
    const idx = state.quizIndex % deck.length;
    return { deck, card: deck[idx], idx };
  }

  categorySelect.addEventListener('change', () => app.setQuizCategory(categorySelect.value));
  toggleFrontBtn.addEventListener('click', () => app.toggleFrontMode());
  privacyBtn.addEventListener('click', () => app.toggleShowPrivate());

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

  againBtn.addEventListener('click', () => {
    const { deck, card } = currentCard(app.getState());
    if (card) app.rateQuiz(card.id, false, deck.length);
  });

  nextBtn.addEventListener('click', () => {
    const { deck } = currentCard(app.getState());
    app.skipQuiz(deck.length);
  });

  knowBtn.addEventListener('click', () => {
    const { deck, card } = currentCard(app.getState());
    if (card) app.rateQuiz(card.id, true, deck.length);
  });

  return {
    render(state) {
      const frontMode = state.prefs.frontMode === 'meaning' ? 'meaning' : 'hanzi';
      categorySelect.value = state.quizCategory;
      toggleFrontBtn.textContent = frontMode === 'hanzi' ? 'Front: 漢字' : 'Front: English';
      renderVisibilityButton(privacyBtn, {
        showPrivate: state.showPrivate,
        privateCount: app.getPrivateCount(),
      });

      const { deck, card, idx } = currentCard(state);
      frontEl.replaceChildren();
      backEl.replaceChildren();

      if (!card) {
        progressEl.textContent = '0 / 0';
        catBadge.textContent = 'Done!';
        privateBadge.classList.add('hidden');
        strokeBtn.classList.add('hidden');
        const main = document.createElement('div');
        main.className = 'fc-main';
        main.textContent = 'All caught up 🎉';
        frontEl.append(main);
        frontHint.textContent = 'Pick another category or reset mastered flags.';
        backEl.classList.add('hidden');
        flipLabel.textContent = '';
        return;
      }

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
    },
  };
}
