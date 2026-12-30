// Central in-memory app state with pub/sub; showPrivate stays ephemeral (Decision 2A).

import { enrichRawEntryToCardDraft } from '../plugins/dictStore.js';
import { createLegacyMasteryScheduler } from '../plugins/srsLegacy.js';
import { getWordMasteryInfo, isCardLearned as defaultIsCardLearned } from '../plugins/wordMastery.js';
import { createCard } from '../schema/card.js';
import { FREQ_TIERS } from '../schema/frequency.js';
import {
  createDefaultJournalSnapshot,
  getJournalStreak as computeJournalStreak,
  incrementJournalWordsAdded,
  removeJournalEntry,
  setJournalAiFeedback,
  upsertJournalEntry,
} from '../schema/journal.js';
import {
  createDefaultLessonProgress,
  recordLessonCompletion,
  recordStudyActivity,
} from '../schema/lessonProgress.js';
import { reconcileProvenance } from '../schema/provenance.js';
import { applyStudyGroupTagsToCard, computeStudyGroupTags } from '../schema/studyGroups.js';
import { REVIEW_RATINGS, createReviewRecord } from '../schema/review.js';
import { isPublicCard } from '../schema/validate.js';
import { resolveStudySubtab } from './nav.js';

export function createAppState({ store, starterCards = [], plugins = {} }) {
  const listeners = new Set();
  const boot = store.bootstrapStore(starterCards);
  const scheduler = plugins.srs || createLegacyMasteryScheduler();

  const state = {
    cards: boot.cardsSnapshot.cards,
    srs: boot.srsSnapshot,
    prefs: boot.prefs,
    lessonProgress: boot.lessonProgress || createDefaultLessonProgress(),
    journal: boot.journal || createDefaultJournalSnapshot(),
    plugins,
    activeTab: 'browse',
    studySubtab: 'lessons',
    activeCategory: 'All',
    activeUnit: 'all',
    activePos: 'all',
    activeFreqTier: 'all',
    activeTag: 'all',
    browseGroupByFreq: false,
    freqVersion: 0,
    searchQuery: '',
    expandedId: null,
    formOpen: false,
    pasteOpen: false,
    editingId: null,
    draftCard: null,
    // Ephemeral: always resets to hidden on cold launch and is never persisted.
    showPrivate: false,
    dictReady: false,
    pendingDictQuery: null,
    quizCategory: 'Due',
    quizTag: 'all',
    quizIndex: 0,
    quizFlipped: false,
    queuedPairingIds: [],
    hkAudioReady: false,
    browseNotice: '',
    syncStatus: '',
  };

  function emit() {
    for (const listener of listeners) listener(state);
  }

  function persistCards(nextCards) {
    state.cards = store.saveCards(nextCards).cards;
  }

  function persistSrs(nextRecords, engine = scheduler.engine || state.srs.engine) {
    state.srs = store.saveSrs(nextRecords, { engine });
  }

  function persistLessonProgress(nextProgress) {
    if (typeof store.saveLessonProgress === 'function') {
      state.lessonProgress = store.saveLessonProgress(nextProgress);
    } else {
      state.lessonProgress = createDefaultLessonProgress(nextProgress);
    }
  }

  function persistJournal(nextSnapshot) {
    if (typeof store.saveJournal === 'function') {
      state.journal = store.saveJournal(nextSnapshot);
    } else {
      state.journal = createDefaultJournalSnapshot(nextSnapshot);
    }
  }

  function getVisibleCards() {
    return state.showPrivate ? state.cards : state.cards.filter(isPublicCard);
  }

  function getPrivateCount() {
    return state.cards.filter((c) => c.visibility === 'private').length;
  }

  function isMastered(cardId) {
    const rec = state.srs.records[cardId];
    if (typeof scheduler.isCardMastered === 'function') {
      return scheduler.isCardMastered(rec);
    }
    return Boolean(rec && (rec.state === 'mastered' || rec.legacyMastered));
  }

  function isLearned(cardId) {
    const rec = state.srs.records[cardId];
    if (typeof scheduler.isCardLearned === 'function') {
      return scheduler.isCardLearned(rec);
    }
    return defaultIsCardLearned(rec);
  }

  function getWordMastery(cardId, nowIso = new Date().toISOString()) {
    const rec = state.srs.records[cardId] || null;
    if (typeof scheduler.getWordMasteryInfo === 'function') {
      return scheduler.getWordMasteryInfo(rec, nowIso);
    }
    return getWordMasteryInfo(rec, nowIso);
  }

  function getMasteredCount() {
    return getVisibleCards().filter((c) => isMastered(c.id)).length;
  }

  function getLearnedCount() {
    return getVisibleCards().filter((c) => isLearned(c.id)).length;
  }

  function applyRating(cardId, rating) {
    const current =
      state.srs.records[cardId] ||
      scheduler.createRecord?.(cardId) ||
      createReviewRecord(cardId);
    const nextRecord = scheduler.review(current, rating, new Date().toISOString());
    persistSrs({ ...state.srs.records, [cardId]: nextRecord });
    return nextRecord;
  }

  function setMastered(cardId, mastered) {
    return applyRating(cardId, mastered ? REVIEW_RATINGS.GOOD : REVIEW_RATINGS.AGAIN);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    getScheduler: () => scheduler,
    getReviewRecord: (cardId) => state.srs.records[cardId] || null,
    getWordMastery,
    isLearned,
    getLearnedCount,
    previewCardIntervals: (cardId) => {
      const record = state.srs.records[cardId] || scheduler.createRecord?.(cardId) || createReviewRecord(cardId);
      return scheduler.previewIntervals(record, new Date().toISOString());
    },
    previewScoreChange: (cardId, opts = {}) => {
      const record = state.srs.records[cardId] || scheduler.createRecord?.(cardId) || createReviewRecord(cardId);
      if (typeof scheduler.previewScoreChange === 'function') {
        return scheduler.previewScoreChange(record, new Date().toISOString(), opts);
      }
      const p = scheduler.previewIntervals(record, new Date().toISOString());
      return { missDelta: 0, passDelta: 0, missNext: p.again, passNext: p.good, missScore: 0, passScore: 0 };
    },
    getDueQueue: (cards, options = {}) =>
      scheduler.getDueQueue(cards, state.srs.records, new Date().toISOString(), options),
    getDueStats: (cards) => {
      const list = Array.isArray(cards) ? cards : [];
      if (typeof scheduler.getDueStats === 'function') {
        return scheduler.getDueStats(list, state.srs.records, new Date().toISOString());
      }
      const dueCount = scheduler.getDueQueue(list, state.srs.records, new Date().toISOString()).length;
      return { dueCount, newCount: 0, learningCount: 0, reviewDueCount: dueCount, scheduledCount: list.length - dueCount, nextDueInDays: null };
    },
    getVisibleCards,
    getPrivateCount,
    isMastered,
    getMasteredCount,

    setHkAudioReady(ready) {
      if (state.hkAudioReady === Boolean(ready)) return;
      state.hkAudioReady = Boolean(ready);
      emit();
    },

    setTab(tab) {
      state.activeTab = tab;
      emit();
    },

    setStudySubtab(subtab) {
      state.studySubtab = resolveStudySubtab(subtab);
      emit();
    },

    dismissTutorial() {
      if (state.prefs.tutorialDismissed) return;
      state.prefs = store.savePrefs({ ...state.prefs, tutorialDismissed: true });
      emit();
    },

    setThemeMode(mode) {
      const nextPrefs = store.savePrefs({ ...state.prefs, themeMode: mode });
      if (nextPrefs.themeMode === state.prefs.themeMode) return nextPrefs.themeMode;
      state.prefs = nextPrefs;
      emit();
      return nextPrefs.themeMode;
    },

    setMascot(mascotId) {
      const nextPrefs = store.savePrefs({ ...state.prefs, mascotId });
      if (nextPrefs.mascotId === state.prefs.mascotId) return nextPrefs.mascotId;
      state.prefs = nextPrefs;
      emit();
      return nextPrefs.mascotId;
    },

    markCardLearned(cardId, nowIso = new Date().toISOString()) {
      if (!cardId) return null;
      const current = state.srs.records[cardId] || scheduler.createRecord?.(cardId) || createReviewRecord(cardId);
      const nextRecord = typeof scheduler.markLearned === 'function'
        ? scheduler.markLearned(current, nowIso)
        : createReviewRecord(cardId, { ...current, learnedAt: current.learnedAt || nowIso, score: Math.max(current.score || 0, 10), state: current.score >= 40 ? current.state : 'learning', dueAt: current.dueAt || nowIso });
      persistSrs({ ...state.srs.records, [cardId]: nextRecord });
      emit();
      return nextRecord;
    },

    resetCardMastery(cardId) {
      if (!cardId) return null;
      const nextRecord = scheduler.createRecord?.(cardId) || createReviewRecord(cardId);
      persistSrs({ ...state.srs.records, [cardId]: nextRecord });
      emit();
      return nextRecord;
    },

    setDailyGoal(goal) {
      const nextPrefs = store.savePrefs({ ...state.prefs, dailyGoal: goal });
      if (nextPrefs.dailyGoal === state.prefs.dailyGoal) return nextPrefs.dailyGoal;
      state.prefs = nextPrefs;
      emit();
      return nextPrefs.dailyGoal;
    },

    recordBackupExport(nowIso = new Date().toISOString()) {
      const nextPrefs = store.savePrefs({ ...state.prefs, lastBackupAt: nowIso });
      state.prefs = nextPrefs;
      emit();
      return nextPrefs.lastBackupAt;
    },

    getStorageWriteError: () => store.getLastWriteError?.() || null,

    recordLessonAttempt(cardId, outcome, nowIso = new Date().toISOString()) {
      if (!cardId) return null;
      const before = getWordMastery(cardId, nowIso);
      const current = state.srs.records[cardId] || scheduler.createRecord?.(cardId) || createReviewRecord(cardId);
      const nextRecord = scheduler.review(current, outcome, nowIso);
      persistSrs({ ...state.srs.records, [cardId]: nextRecord });
      persistLessonProgress(recordStudyActivity(state.lessonProgress, { drills: 1 }, nowIso));
      const after = getWordMasteryInfo(nextRecord, nowIso);
      emit();
      return { before, after, delta: after.score - before.score, record: nextRecord };
    },

    ensureLessonWordsInDeck(words = [], { lessonTag = '', category = 'Core 500', nowIso = new Date().toISOString() } = {}) {
      const list = Array.isArray(words) ? words : [];
      if (!list.length) return { cards: [], addedCount: 0 };

      const byHanzi = new Map();
      for (const c of state.cards) {
        const key = String(c?.hanzi ?? '').trim();
        if (key && !byHanzi.has(key)) byHanzi.set(key, c);
      }

      const newCards = [];
      const resolvedCards = [];
      const nextSrs = { ...state.srs.records };
      let srsChanged = false;
      let cardsChanged = false;
      let updatedCards = state.cards;

      for (const w of list) {
        const hanzi = String(w?.hanzi ?? '').trim();
        if (!hanzi) continue;
        let card = byHanzi.get(hanzi);
        if (!card) {
          const baseCard = createCard({
            hanzi,
            jyutping: w.jyutping || '',
            meaning: w.meaning || '',
            notes: w.notes || '',
            unit: w.unit || 'word',
            pos: Array.isArray(w.pos) ? w.pos : [],
            tags: lessonTag ? [lessonTag] : [],
            category,
            visibility: 'public',
            source: 'user',
            createdAt: nowIso,
            updatedAt: nowIso,
          }, { now: nowIso });
          const rank = plugins.frequency?.scoreCard?.(baseCard)?.rank ?? null;
          const groupTags = computeStudyGroupTags(baseCard, rank);
          const mergedTags = Array.from(new Set([...(baseCard.tags || []), ...groupTags]));
          card = mergedTags.length ? { ...baseCard, tags: mergedTags } : baseCard;
          byHanzi.set(hanzi, card);
          newCards.push(card);
        } else if (lessonTag && (!Array.isArray(card.tags) || !card.tags.includes(lessonTag))) {
          const mergedTags = Array.from(new Set([...(card.tags || []), lessonTag]));
          card = { ...card, tags: mergedTags };
          byHanzi.set(hanzi, card);
          updatedCards = updatedCards.map((c) => (c.id === card.id ? card : c));
          cardsChanged = true;
        }
        resolvedCards.push(card);

        const existingRec = nextSrs[card.id];
        if (!existingRec || !defaultIsCardLearned(existingRec)) {
          const baseRec = existingRec || scheduler.createRecord?.(card.id) || createReviewRecord(card.id);
          nextSrs[card.id] = typeof scheduler.markLearned === 'function'
            ? scheduler.markLearned(baseRec, nowIso)
            : createReviewRecord(card.id, { ...baseRec, learnedAt: nowIso, score: Math.max(baseRec.score || 0, 10), state: 'learning', dueAt: baseRec.dueAt || nowIso });
          srsChanged = true;
        }
      }

      if (newCards.length || cardsChanged) {
        persistCards([...newCards, ...updatedCards]);
      }
      if (srsChanged) persistSrs(nextSrs);
      if (newCards.length || cardsChanged || srsChanged) emit();
      return { cards: resolvedCards, addedCount: newCards.length };
    },

    completeLessonSession(payload, nowIso = new Date().toISOString()) {
      const next = recordLessonCompletion(state.lessonProgress, payload, nowIso);
      persistLessonProgress(next);
      emit();
      return state.lessonProgress;
    },

    toggleLessonJyutpingHints() {
      const next = {
        ...createDefaultLessonProgress(state.lessonProgress),
        jyutpingHints: !Boolean(state.lessonProgress?.jyutpingHints),
      };
      persistLessonProgress(next);
      emit();
      return state.lessonProgress.jyutpingHints;
    },

    getJournalStreak(nowIso = new Date().toISOString()) {
      return computeJournalStreak(state.journal, nowIso);
    },

    saveJournalEntry(payload, nowIso = new Date().toISOString()) {
      const { snapshot, entry, isNew } = upsertJournalEntry(state.journal, payload, nowIso);
      if (!entry) return { entry: null, isNew: false, streak: computeJournalStreak(state.journal, nowIso) };
      persistJournal(snapshot);
      if (isNew) {
        persistLessonProgress(recordStudyActivity(state.lessonProgress, { drills: 1, xp: 15 }, nowIso));
      }
      const streak = computeJournalStreak(state.journal, nowIso);
      emit();
      return { entry, isNew, streak };
    },

    deleteJournalEntry(entryId, nowIso = new Date().toISOString()) {
      const next = removeJournalEntry(state.journal, entryId, nowIso);
      persistJournal(next);
      emit();
      return state.journal;
    },

    saveJournalAiFeedback(entryId, aiFeedback, nowIso = new Date().toISOString()) {
      const next = setJournalAiFeedback(state.journal, entryId, aiFeedback, nowIso);
      persistJournal(next);
      emit();
      return state.journal;
    },

    addJournalWordCard(wordSpec = {}, { category = 'Custom', nowIso = new Date().toISOString() } = {}) {
      const hanzi = String(wordSpec?.hanzi ?? '').trim();
      if (!hanzi) return { card: null, added: false };
      const existing = state.cards.find((c) => c.hanzi === hanzi);
      if (existing) {
        if (!Array.isArray(existing.tags) || !existing.tags.includes('journal')) {
          const updated = { ...existing, tags: Array.from(new Set([...(existing.tags || []), 'journal'])) };
          persistCards(state.cards.map((c) => (c.id === existing.id ? updated : c)));
          emit();
          return { card: updated, added: false };
        }
        return { card: existing, added: false };
      }

      const rawTags = Array.isArray(wordSpec.tags) ? wordSpec.tags : [];
      const baseCard = createCard({
        hanzi,
        jyutping: wordSpec.jyutping || '',
        meaning: wordSpec.meaning || '',
        literal: wordSpec.literal || '',
        notes: wordSpec.notes || 'Added from daily journal',
        unit: wordSpec.unit || 'word',
        pos: Array.isArray(wordSpec.pos) ? wordSpec.pos : [],
        tags: Array.from(new Set(['journal', ...rawTags])),
        category: wordSpec.category || category,
        visibility: 'public',
        source: wordSpec.source === 'dictionary' ? 'dictionary' : wordSpec.source === 'gemini' ? 'gemini' : 'user',
        provenance: wordSpec.provenance,
        createdAt: nowIso,
        updatedAt: nowIso,
      }, { now: nowIso });
      const rank = plugins.frequency?.scoreCard?.(baseCard)?.rank ?? null;
      const groupTags = computeStudyGroupTags(baseCard, rank);
      const mergedTags = Array.from(new Set([...(baseCard.tags || []), ...groupTags]));
      const card = mergedTags.length ? { ...baseCard, tags: mergedTags } : baseCard;

      persistCards([card, ...state.cards]);
      const baseRec = state.srs.records[card.id] || scheduler.createRecord?.(card.id) || createReviewRecord(card.id);
      const learnedRec = typeof scheduler.markLearned === 'function'
        ? scheduler.markLearned(baseRec, nowIso)
        : createReviewRecord(card.id, { ...baseRec, learnedAt: nowIso, score: Math.max(baseRec.score || 0, 10), state: 'learning', dueAt: baseRec.dueAt || nowIso });
      persistSrs({ ...state.srs.records, [card.id]: learnedRec });
      persistJournal(incrementJournalWordsAdded(state.journal, 1, nowIso));
      emit();
      return { card, added: true };
    },

    setCategory(category) {
      state.activeCategory = category;
      emit();
    },

    setUnitFilter(unit) {
      state.activeUnit = unit || 'all';
      emit();
    },

    setPosFilter(pos) {
      state.activePos = pos || 'all';
      emit();
    },

    setFreqTierFilter(tier) {
      state.activeFreqTier = tier === 'all' || FREQ_TIERS.includes(tier) ? tier : 'all';
      emit();
    },

    setTagFilter(tag) {
      state.activeTag = String(tag ?? '').trim().toLowerCase() || 'all';
      emit();
    },

    setQuizTag(tag) {
      state.quizTag = String(tag ?? '').trim().toLowerCase() || 'all';
      state.quizIndex = 0;
      state.quizFlipped = false;
      emit();
    },

    organiseCardsByTagGroups() {
      let updatedCount = 0;
      const nextCards = state.cards.map((card) => {
        const rank = plugins.frequency?.scoreCard?.(card)?.rank ?? null;
        const { card: next, changed } = applyStudyGroupTagsToCard(card, rank);
        if (changed) updatedCount += 1;
        return next;
      });
      if (updatedCount > 0) {
        persistCards(nextCards);
      }
      state.browseNotice = updatedCount
        ? `Organised ${updatedCount} card(s) into rank bands & study-role tags.`
        : 'All cards are already organised into tag groups.';
      emit();
      return { updatedCount, totalCount: state.cards.length };
    },

    toggleBrowseGroupByFreq() {
      state.browseGroupByFreq = !state.browseGroupByFreq;
      emit();
    },

    toggleHighFreqFirst() {
      const next = !Boolean(state.prefs.highFreqFirst);
      state.prefs = store.savePrefs({ ...state.prefs, highFreqFirst: next });
      state.quizIndex = 0;
      state.quizFlipped = false;
      emit();
    },

    togglePairingsNext() {
      const next = state.prefs.pairingsNext === false;
      state.prefs = store.savePrefs({ ...state.prefs, pairingsNext: next });
      if (!next) state.queuedPairingIds = [];
      emit();
    },

    queuePairings(items = []) {
      if (state.prefs.pairingsNext === false) return;
      const seen = new Set(state.queuedPairingIds.map((q) => q.cardId));
      const additions = [];
      for (const item of Array.isArray(items) ? items : []) {
        if (!item?.cardId || seen.has(item.cardId)) continue;
        seen.add(item.cardId);
        additions.push({ cardId: item.cardId, fromHanzi: String(item.fromHanzi || '') });
        if (additions.length >= 2) break;
      }
      if (!additions.length) return;
      state.queuedPairingIds = [...additions, ...state.queuedPairingIds].slice(0, 6);
      emit();
    },

    consumeQueuedPairing(cardId) {
      if (!cardId || !state.queuedPairingIds.length) return;
      state.queuedPairingIds = state.queuedPairingIds.filter((q) => q.cardId !== cardId);
    },

    addPairingCard(entry, { category = 'Core 500' } = {}) {
      const hanzi = String(entry?.hanzi ?? '').trim();
      if (!hanzi) return null;
      const existing = state.cards.find((c) => c.hanzi === hanzi);
      if (existing) return existing;
      const isUserLesson = Boolean(entry?.isLessonPattern || entry?.source === 'user');
      const baseCard = isUserLesson
        ? createCard({
            hanzi,
            jyutping: entry.jyutping,
            meaning: entry.meaning,
            literal: entry.literal || '',
            notes: entry.notes || 'Lesson pattern',
            unit: entry.unit || 'phrase',
            pos: Array.isArray(entry.pos) ? entry.pos : [],
            tags: ['lesson-pattern'],
            category,
            visibility: 'public',
            source: 'user',
          })
        : enrichRawEntryToCardDraft(entry, { category, visibility: 'public' });
      const rank = plugins.frequency?.scoreCard?.(baseCard)?.rank ?? null;
      const groupTags = computeStudyGroupTags(baseCard, rank);
      const mergedTags = Array.from(new Set([...(baseCard.tags || []), ...groupTags]));
      const card = mergedTags.length ? { ...baseCard, tags: mergedTags } : baseCard;
      persistCards([card, ...state.cards]);
      state.browseNotice = `Added pairing ${card.hanzi} to ${card.category}.`;
      emit();
      return card;
    },

    getCardFrequency(card) {
      return (
        plugins.frequency?.scoreCard?.(card) || {
          rank: null,
          tier: 'rare',
          matchedTerm: '',
          strategy: 'unranked',
        }
      );
    },

    notifyFrequencyChanged() {
      state.freqVersion += 1;
      emit();
    },

    setDictReady(ready) {
      const next = Boolean(ready);
      if (state.dictReady === next) return;
      state.dictReady = next;
      emit();
    },

    openDictLookup(term) {
      const q = String(term ?? '').trim();
      if (!q) return;
      state.pendingDictQuery = q;
      state.activeTab = 'dict';
      emit();
    },

    consumePendingDictQuery() {
      const q = state.pendingDictQuery;
      state.pendingDictQuery = null;
      return q;
    },

    setSearch(query) {
      state.searchQuery = String(query ?? '');
      emit();
    },

    setExpanded(cardId) {
      state.expandedId = state.expandedId === cardId ? null : cardId;
      emit();
    },

    startAdd() {
      state.formOpen = true;
      state.pasteOpen = false;
      state.editingId = null;
      state.draftCard = null;
      state.browseNotice = '';
      emit();
    },

    startAddFromDraft(draft) {
      if (!draft) return;
      state.activeTab = 'browse';
      state.formOpen = true;
      state.pasteOpen = false;
      state.editingId = null;
      state.draftCard = { ...draft };
      state.browseNotice = '';
      emit();
    },

    startEdit(cardId) {
      const target = state.cards.find((c) => c.id === cardId);
      if (!target) return;
      state.formOpen = true;
      state.pasteOpen = false;
      state.editingId = target.id;
      state.draftCard = null;
      state.browseNotice = '';
      emit();
    },

    closeForm() {
      state.formOpen = false;
      state.editingId = null;
      state.draftCard = null;
      emit();
    },

    openPaste() {
      state.activeTab = 'browse';
      state.pasteOpen = true;
      state.formOpen = false;
      state.editingId = null;
      state.draftCard = null;
      state.browseNotice = '';
      emit();
    },

    closePaste() {
      state.pasteOpen = false;
      emit();
    },

    togglePaste() {
      if (state.pasteOpen) {
        state.pasteOpen = false;
      } else {
        state.pasteOpen = true;
        state.formOpen = false;
        state.editingId = null;
        state.draftCard = null;
        state.browseNotice = '';
      }
      emit();
    },

    setShowPrivate(show) {
      state.showPrivate = Boolean(show);
      if (!state.showPrivate && state.expandedId) {
        const expanded = state.cards.find((c) => c.id === state.expandedId);
        if (expanded && expanded.visibility === 'private') state.expandedId = null;
      }
      state.quizFlipped = false;
      emit();
    },

    toggleShowPrivate() {
      this.setShowPrivate(!state.showPrivate);
    },

    setBrowseNotice(msg) {
      state.browseNotice = msg;
      emit();
    },

    setSyncStatus(msg) {
      state.syncStatus = msg;
      emit();
    },

    addCards(inputs = [], options = {}) {
      const list = Array.isArray(inputs) ? inputs.filter(Boolean) : [];
      if (!list.length) return [];
      const now = new Date().toISOString();
      const created = list.map((input) =>
        createCard(
          { ...input, source: input.source || 'gemini', createdAt: now, updatedAt: now },
          { now },
        ),
      );

      persistCards([...created, ...state.cards]);
      state.pasteOpen = false;
      state.activeCategory = options.activeCategory || 'All';

      const privateCount = created.filter((c) => c.visibility === 'private').length;
      const firstPublic = created.find((c) => isPublicCard(c));
      const expandFirst = options.expandFirst !== false;
      if (!state.showPrivate && privateCount === created.length) {
        state.expandedId = null;
        state.browseNotice =
          options.notice ||
          `Imported ${created.length} private phrase(s) (hidden — tap Private: Hidden to view).`;
      } else if (!state.showPrivate && privateCount > 0) {
        state.expandedId = expandFirst ? (firstPublic?.id || null) : null;
        state.browseNotice =
          options.notice ||
          `Imported ${created.length} phrase(s) (${privateCount} private hidden).`;
      } else {
        state.expandedId = expandFirst ? created[0].id : null;
        state.browseNotice = options.notice || `Imported ${created.length} phrase(s).`;
      }

      emit();
      return created;
    },

    saveCard(input) {
      const now = new Date().toISOString();
      const existing = state.editingId
        ? state.cards.find((c) => c.id === state.editingId)
        : null;

      const baseRecord = existing || state.draftCard || null;
      const candidate = createCard(
        existing
          ? {
              ...existing,
              ...input,
              id: existing.id,
              source: existing.source,
              examples: existing.examples,
              provenance: existing.provenance,
              createdAt: existing.createdAt,
              updatedAt: now,
            }
          : {
              ...input,
              unit: input.unit ?? state.draftCard?.unit,
              pos: input.pos ?? state.draftCard?.pos,
              source: state.draftCard?.source || 'user',
              provenance: state.draftCard?.provenance,
              createdAt: now,
              updatedAt: now,
            },
        { now },
      );
      const reconciled = baseRecord?.provenance
        ? reconcileProvenance(baseRecord.provenance, baseRecord, candidate)
        : null;
      const card = reconciled ? { ...candidate, provenance: reconciled } : candidate;

      const nextCards = existing
        ? state.cards.map((c) => (c.id === existing.id ? card : c))
        : [card, ...state.cards];

      persistCards(nextCards);
      const fromJournal = Boolean(!existing && state.draftCard?.fromJournal);
      if (fromJournal) {
        const baseRec = state.srs.records[card.id] || scheduler.createRecord?.(card.id) || createReviewRecord(card.id);
        const learnedRec = typeof scheduler.markLearned === 'function'
          ? scheduler.markLearned(baseRec, now)
          : createReviewRecord(card.id, { ...baseRec, learnedAt: now, score: Math.max(baseRec.score || 0, 10), state: 'learning', dueAt: baseRec.dueAt || now });
        persistSrs({ ...state.srs.records, [card.id]: learnedRec });
        persistJournal(incrementJournalWordsAdded(state.journal, 1, now));
      }
      state.formOpen = false;
      state.editingId = null;
      state.draftCard = null;
      state.activeCategory = 'All';

      if (card.visibility === 'private' && !state.showPrivate) {
        state.expandedId = null;
        state.browseNotice = 'Saved privately (hidden — tap Private: Hidden to view).';
      } else {
        state.expandedId = card.id;
        state.browseNotice = existing
          ? 'Phrase updated.'
          : fromJournal
            ? 'Journal word saved to Learned Vocab.'
            : card.source === 'dictionary'
              ? 'Dictionary phrase saved.'
              : 'Phrase saved.';
      }
      emit();
      return card;
    },

    deleteCard(cardId) {
      persistCards(state.cards.filter((c) => c.id !== cardId));
      if (state.srs.records[cardId]) {
        const nextRecords = { ...state.srs.records };
        delete nextRecords[cardId];
        persistSrs(nextRecords);
      }
      if (state.expandedId === cardId) state.expandedId = null;
      emit();
    },

    toggleMastered(cardId) {
      if (scheduler.engine === 'mastery-v1') {
        if (!isLearned(cardId)) {
          this.markCardLearned(cardId);
          return;
        }
        if (isMastered(cardId)) {
          applyRating(cardId, REVIEW_RATINGS.AGAIN);
          emit();
          return;
        }
        this.resetCardMastery(cardId);
        return;
      }
      setMastered(cardId, !isMastered(cardId));
      emit();
    },

    toggleCardVisibility(cardId) {
      const target = state.cards.find((c) => c.id === cardId);
      if (!target) return;
      const nextVis = target.visibility === 'private' ? 'public' : 'private';
      const now = new Date().toISOString();
      persistCards(
        state.cards.map((c) =>
          c.id === cardId ? { ...c, visibility: nextVis, updatedAt: now } : c,
        ),
      );
      if (nextVis === 'private' && !state.showPrivate) {
        state.expandedId = null;
        state.browseNotice = 'Moved to Private (hidden until revealed).';
      } else {
        state.browseNotice = nextVis === 'private' ? 'Marked as Private.' : 'Marked as Public.';
      }
      emit();
    },

    setQuizCategory(category) {
      state.quizCategory = category;
      state.quizIndex = 0;
      state.quizFlipped = false;
      emit();
    },

    toggleFrontMode() {
      const frontMode = state.prefs.frontMode === 'hanzi' ? 'meaning' : 'hanzi';
      state.prefs = store.savePrefs({ ...state.prefs, frontMode });
      state.quizFlipped = false;
      emit();
    },

    flipQuiz() {
      state.quizFlipped = !state.quizFlipped;
      emit();
    },

    rateQuiz(cardId, rating, deckLength) {
      if (!cardId) return;
      const numericRating = typeof rating === 'boolean'
        ? (rating ? REVIEW_RATINGS.GOOD : REVIEW_RATINGS.AGAIN)
        : rating;
      applyRating(cardId, numericRating);
      persistLessonProgress(recordStudyActivity(state.lessonProgress, { reviews: 1 }));
      if (state.queuedPairingIds.length) {
        state.queuedPairingIds = state.queuedPairingIds.filter((q) => q.cardId !== cardId);
      }
      const len = Math.max(0, Number(deckLength) || 0);
      const currentIdx = len > 0 ? state.quizIndex % len : 0;
      if (state.quizCategory === 'Due') {
        if (numericRating === REVIEW_RATINGS.AGAIN) {
          state.quizIndex = len > 1 ? (currentIdx >= len - 1 ? 0 : currentIdx) : 0;
        } else {
          const nextLen = Math.max(0, len - 1);
          state.quizIndex = nextLen > 0 && currentIdx < nextLen ? currentIdx : 0;
        }
      } else if (state.quizCategory === 'Review') {
        if (numericRating !== REVIEW_RATINGS.AGAIN) {
          const nextLen = Math.max(0, len - 1);
          state.quizIndex = nextLen > 0 && currentIdx < nextLen ? currentIdx : 0;
        } else {
          state.quizIndex = len ? (currentIdx + 1) % len : 0;
        }
      } else {
        state.quizIndex = len ? (currentIdx + 1) % len : 0;
      }
      state.quizFlipped = false;
      emit();
    },

    skipQuiz(deckLength, cardId = null) {
      if (cardId && state.queuedPairingIds.length) {
        state.queuedPairingIds = state.queuedPairingIds.filter((q) => q.cardId !== cardId);
      }
      if (deckLength) state.quizIndex = (state.quizIndex + 1) % deckLength;
      state.quizFlipped = false;
      emit();
    },

    syncStarter() {
      const res = store.syncStarter(starterCards);
      state.cards = res.cardsSnapshot.cards;
      state.syncStatus = res.addedCount
        ? `Added ${res.addedCount} new starter phrase(s). Existing edits and private cards untouched.`
        : 'Starter pack is already up to date.';
      emit();
      return res;
    },

    resetStarter({ preservePrivate = true, preserveCustom = false, resetSrs = true } = {}) {
      state.cards = store.resetCards(starterCards, {
        preservePrivate,
        preserveCustom,
        resetSrs,
      }).cards;
      state.srs = store.loadSrs();
      state.expandedId = null;
      state.quizIndex = 0;
      state.quizFlipped = false;
      state.syncStatus = preservePrivate
        ? `Reset public starter pack (${starterCards.length} phrases). Private cards kept.`
        : `Reset to starter pack (${starterCards.length} phrases).`;
      emit();
    },

    importJson(rawText) {
      const res = store.importBundle(rawText);
      state.cards = res.cardsSnapshot.cards;
      state.srs = res.srsSnapshot;
      state.lessonProgress = res.lessonProgress || store.loadLessonProgress();
      state.journal = res.journal || (typeof store.loadJournal === 'function' ? store.loadJournal() : createDefaultJournalSnapshot());
      state.expandedId = null;
      state.quizIndex = 0;
      state.quizFlipped = false;
      const note = res.migratedFrom === 1 ? ' (migrated from v1)' : '';
      state.syncStatus = `Imported ${state.cards.length} phrase(s)${note}.`;
      emit();
      return res;
    },
  };
}
