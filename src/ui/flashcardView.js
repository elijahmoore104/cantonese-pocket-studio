// Flashcards tab view with tag groups, FSRS-lite due queue, and Word → Common Pairings reinforcement.

import {
  extractPairingTarget,
  findCommonPairings,
  renderPairingsShelf,
} from '../plugins/pairings.js';
import { formatInterval } from '../plugins/srsFsrs.js';
import { FREQ_TIER_LABELS, compareFreqRank } from '../schema/frequency.js';
import { REVIEW_RATINGS } from '../schema/review.js';
import { listDeckTagGroups } from '../schema/studyGroups.js';
import { CARD_TEMPLATES } from '../templates/registry.js';
import { renderFlashcardFace } from '../templates/renderer.js';
import { createMascotSvg } from './mascot.js';
import { renderVisibilityButton } from './visibilityToggle.js';

const LEARN_AHEAD_MINUTES = 20;

export function mountFlashcardView({ app, audio, onBlockedAudio, onOpenStrokes }) {
  const categorySelect = document.getElementById('quizCategory');
  const tagSelect = document.getElementById('quizTagFilter');
  const toggleFrontBtn = document.getElementById('toggleFrontMode');
  const toggleHighFreqBtn = document.getElementById('toggleHighFreqFirst');
  const togglePairingsBtn = document.getElementById('togglePairingsNext');
  const privacyBtn = document.getElementById('quizPrivacyToggle');
  const progressEl = document.getElementById('quizProgress');
  const summaryEl = document.getElementById('quizSrsSummary');
  const mascotStripEl = document.getElementById('fcMascotStrip');
  const cardEl = document.getElementById('flashcard');
  const catBadge = document.getElementById('fcCategory');
  const freqBadge = document.getElementById('fcFreqBadge');
  const pairSourceBadge = document.getElementById('fcPairSourceBadge');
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
  const scoreBarEl = document.getElementById('fcScoreBar');
  const studyAllBtn = document.getElementById('fcStudyAllBtn');

  const rateButtons = {
    miss: document.getElementById('fcRateMiss'),
    got: document.getElementById('fcRateGot'),
  };

  let pairingSeq = 0;
  let cachedPairingsCardId = null;
  let cachedPairings = [];
  let lastReaction = null;

  function renderMascotStrip(state) {
    if (!mascotStripEl) return;
    if (!lastReaction) {
      mascotStripEl.classList.add('hidden');
      mascotStripEl.replaceChildren();
      return;
    }
    mascotStripEl.replaceChildren(
      createMascotSvg({
        mascotId: state.prefs?.mascotId,
        mood: lastReaction.mood,
        size: 42,
        doc: document,
      }),
    );
    const msg = document.createElement('span');
    msg.className = 'text-xs font-medium';
    msg.textContent = lastReaction.text;
    mascotStripEl.append(msg);
    mascotStripEl.classList.remove('hidden');
  }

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

  function applyQueuedPairings(deck, state) {
    if (state.prefs.pairingsNext === false) return deck;
    const queued = Array.isArray(state.queuedPairingIds) ? state.queuedPairingIds : [];
    if (!queued.length || deck.length <= 1) return deck;
    const byId = new Map(deck.map((card) => [card.id, card]));
    const promoted = [];
    const promotedIds = new Set();
    for (const item of queued) {
      const hit = byId.get(item.cardId);
      if (hit && !promotedIds.has(hit.id)) {
        promoted.push(hit);
        promotedIds.add(hit.id);
      }
    }
    if (!promoted.length) return deck;
    const insertAt = Math.min(state.quizIndex % deck.length, deck.length - promoted.length);
    const rest = deck.filter((c) => !promotedIds.has(c.id));
    return [...rest.slice(0, insertAt), ...promoted, ...rest.slice(insertAt)];
  }

  function getDeck(state) {
    const visible = filterByQuizTag(app.getVisibleCards(), state.quizTag);
    const highFreqFirst = state.prefs.highFreqFirst !== false;
    let base;
    if (state.quizCategory === 'Due') {
      base = app.getDueQueue(visible, {
        learnAheadMinutes: LEARN_AHEAD_MINUTES,
        deferLearnAhead: true,
        newCardOrder: highFreqFirst ? 'freq-asc' : 'default',
        getCardFreqRank: (c) => app.getCardFrequency(c)?.rank ?? null,
      });
    } else if (state.quizCategory === 'All') {
      base = highFreqFirst ? sortByFreq(visible) : visible;
    } else if (state.quizCategory === 'Review') {
      const needs = visible.filter((c) => !app.isMastered(c.id));
      base = highFreqFirst ? sortByFreq(needs) : needs;
    } else {
      const inCat = visible.filter((c) => c.category === state.quizCategory);
      base = highFreqFirst ? sortByFreq(inCat) : inCat;
    }
    return applyQueuedPairings(base, state);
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

  async function queueNextPairingsFor(card, rating, state) {
    if (
      state.prefs.pairingsNext === false ||
      (rating !== REVIEW_RATINGS.GOOD && rating !== REVIEW_RATINGS.EASY)
    ) {
      return;
    }
    const rootChar = extractPairingTarget(card?.hanzi);
    if (!rootChar) return;
    const pairings = cachedPairingsCardId === card.id
      ? cachedPairings
      : await findCommonPairings(card.hanzi, {
          rootJyutping: card.jyutping,
          frequency: state.plugins?.frequency,
          dictionary: state.plugins?.dictionary,
          deckCards: state.cards,
          limit: 6,
        });
    const visibleIds = new Set(app.getVisibleCards().map((c) => c.id));
    const toQueue = pairings
      .filter((p) => p.inDeck && p.deckCardId && p.deckCardId !== card.id && visibleIds.has(p.deckCardId))
      .filter((p) => !app.isMastered(p.deckCardId))
      .slice(0, 2)
      .map((p) => ({ cardId: p.deckCardId, fromHanzi: rootChar }));
    if (toQueue.length) app.queuePairings(toQueue);
  }

  categorySelect.addEventListener('change', () => {
    lastReaction = null;
    app.setQuizCategory(categorySelect.value);
  });
  tagSelect?.addEventListener('change', () => {
    lastReaction = null;
    app.setQuizTag(tagSelect.value);
  });
  toggleFrontBtn.addEventListener('click', () => app.toggleFrontMode());
  toggleHighFreqBtn?.addEventListener('click', () => app.toggleHighFreqFirst());
  togglePairingsBtn?.addEventListener('click', () => app.togglePairingsNext());
  privacyBtn.addEventListener('click', () => app.toggleShowPrivate());
  studyAllBtn.addEventListener('click', () => app.setQuizCategory('All'));

  cardEl.addEventListener('click', (e) => {
    const pairBtn = e.target.closest('button[data-pairing-action]');
    if (pairBtn) {
      e.stopPropagation();
      const item = cachedPairings[Number(pairBtn.dataset.pairingIndex)];
      if (!item) return;
      if (pairBtn.dataset.pairingAction === 'speak') {
        const played = audio.speak(item.hanzi);
        if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
      } else if (pairBtn.dataset.pairingAction === 'add') {
        const { card } = currentCard(app.getState());
        app.addPairingCard(item.entry, { category: card?.category || 'Core 500' });
      }
      return;
    }
    if (e.target.closest('#fcSpeakBtn, #fcStrokeBtn, .pairings-box, .full-gloss')) return;
    app.flipQuiz();
  });

  strokeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const { card } = currentCard(app.getState());
    if (card && typeof onOpenStrokes === 'function') onOpenStrokes(card);
  });

  speakBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const state = app.getState();
    const { card } = currentCard(state);
    if (!card) return;
    const played = audio.speak(card.hanzi, card.audioRef?.rate);
    if (played) {
      lastReaction = { mood: 'listen', text: '留心聽呀!' };
      renderMascotStrip(state);
    } else if (typeof onBlockedAudio === 'function') {
      onBlockedAudio();
    }
  });

  revealBtn.addEventListener('click', () => {
    if (!app.getState().quizFlipped) app.flipQuiz();
  });

  skipBtn.addEventListener('click', () => {
    const { deck, card } = currentCard(app.getState());
    app.skipQuiz(deck.length, card?.id);
  });

  const ratingEntries = [
    ['miss', REVIEW_RATINGS.AGAIN],
    ['got', REVIEW_RATINGS.GOOD],
  ];
  for (const [key, rating] of ratingEntries) {
    rateButtons[key]?.addEventListener('click', () => {
      const snapState = app.getState();
      const { deck, card } = currentCard(snapState);
      if (!card) return;
      lastReaction = rating === REVIEW_RATINGS.GOOD
        ? { mood: 'cheer', text: '好叻! 加油!' }
        : { mood: 'encourage', text: '唔緊要，下次一定記得!' };
      const rootPromise = queueNextPairingsFor(card, rating, snapState);
      app.rateQuiz(card.id, rating, deck.length);
      void rootPromise;
    });
  }

  return {
    render(state) {
      const frontMode = state.prefs.frontMode === 'meaning' ? 'meaning' : 'hanzi';
      const highFreqFirst = state.prefs.highFreqFirst !== false;
      const pairingsOn = state.prefs.pairingsNext !== false;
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
      if (togglePairingsBtn) {
        togglePairingsBtn.textContent = pairingsOn ? 'Pairings: On' : 'Pairings: Off';
        togglePairingsBtn.classList.toggle('active', pairingsOn);
        togglePairingsBtn.setAttribute('aria-pressed', String(pairingsOn));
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
        pairSourceBadge?.classList.add('hidden');
        privateBadge.classList.add('hidden');
        strokeBtn.classList.add('hidden');
        preFlipWrap.classList.add('hidden');
        ratingWrap.classList.add('hidden');
        scoreBarEl?.classList.add('hidden');
        mascotStripEl?.classList.add('hidden');

        const doneWrap = document.createElement('div');
        doneWrap.className = 'col';
        doneWrap.style.alignItems = 'center';
        doneWrap.style.gap = '8px';
        doneWrap.append(
          createMascotSvg({ mascotId: state.prefs?.mascotId, mood: 'cheer', size: 68, doc: document }),
        );
        const main = document.createElement('div');
        main.className = 'fc-main';
        main.textContent = 'All caught up 🎉';
        doneWrap.append(main);
        frontEl.append(doneWrap);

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

      renderMascotStrip(state);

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
      if (pairSourceBadge) {
        const queuedMatch = pairingsOn
          ? (state.queuedPairingIds || []).find((item) => item.cardId === card.id)
          : null;
        if (queuedMatch) {
          pairSourceBadge.textContent = `Paired from ${queuedMatch.fromHanzi}`;
          pairSourceBadge.classList.remove('hidden');
        } else {
          pairSourceBadge.classList.add('hidden');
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

      if (state.quizFlipped && extractPairingTarget(card.hanzi)) {
        const pairSlot = document.createElement('div');
        pairSlot.className = 'pairings-slot';
        backEl.append(pairSlot);
        const seq = ++pairingSeq;
        const rootChar = extractPairingTarget(card.hanzi);
        findCommonPairings(card.hanzi, {
          rootJyutping: card.jyutping,
          frequency: state.plugins?.frequency,
          dictionary: state.plugins?.dictionary,
          deckCards: state.cards,
          limit: 6,
        }).then((pairings) => {
          if (seq !== pairingSeq) return;
          cachedPairingsCardId = card.id;
          cachedPairings = pairings;
          pairSlot.replaceChildren();
          const shelf = renderPairingsShelf(pairings, {
            rootChar,
            hkAudioReady: state.hkAudioReady,
            doc: document,
          });
          if (shelf) pairSlot.append(shelf);
        });
      } else {
        pairingSeq += 1;
      }

      backEl.classList.toggle('hidden', !state.quizFlipped);
      flipLabel.textContent = state.quizFlipped
        ? 'Tap card to hide'
        : 'Tap anywhere on card to flip';

      const mastery = app.getWordMastery(card.id);
      const preview = app.previewScoreChange(card.id, { mode: 'flashcard', assisted: false });
      const missDeltaText = preview.missDelta < 0 ? `${preview.missDelta} pts` : '0 pts';
      const passDeltaText = preview.passDelta > 0 ? `+${preview.passDelta} pts` : 'Daily cap';
      setRatePreview('miss', `${missDeltaText} · ${preview.missNext}`);
      setRatePreview('got', `${passDeltaText} · ${preview.passNext}`);

      if (scoreBarEl) {
        scoreBarEl.replaceChildren();
        const head = document.createElement('div');
        head.className = 'row between wrap';
        head.style.gap = '6px';
        const left = document.createElement('span');
        left.className = 'text-xs font-medium tabular';
        left.textContent = `Word mastery: ${mastery.score} / 100`;
        const pill = document.createElement('span');
        pill.className = `tag-pill mastery-tier-${mastery.tier}`;
        pill.textContent = mastery.label;
        head.append(left, pill);

        const track = document.createElement('div');
        track.className = 'mastery-bar';
        const fill = document.createElement('div');
        fill.className = `mastery-fill mastery-fill-${mastery.tier}`;
        fill.style.width = `${mastery.score}%`;
        track.append(fill);

        const sub = document.createElement('span');
        sub.className = 'text-xs muted tabular';
        const baseMeta = `${mastery.distinctDaysCount}/3 days · ${mastery.reps}/5 recalls · ${mastery.streak} streak`;
        sub.textContent = mastery.gateHint ? `${baseMeta} · ${mastery.gateHint}` : baseMeta;
        scoreBarEl.append(head, track, sub);
        scoreBarEl.classList.toggle('hidden', !state.quizFlipped);
      }

      preFlipWrap.classList.toggle('hidden', state.quizFlipped);
      ratingWrap.classList.toggle('hidden', !state.quizFlipped);
    },
  };
}
