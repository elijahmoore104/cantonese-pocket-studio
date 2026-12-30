/**
 * Injectable synchronous storage facade for cards, decoupled SRS state, and
 * persistent preferences. Uses fail-closed public filtering for exports and
 * strips ephemeral `showPrivate` state from preferences (Decision 2A).
 */

import {
  SCHEMA_VERSION,
  createCard,
  createCardsSnapshot,
} from '../schema/card.js';
import { createDefaultJournalSnapshot } from '../schema/journal.js';
import { createDefaultLessonProgress } from '../schema/lessonProgress.js';
import {
  createDefaultPrefs,
  createSrsSnapshot,
} from '../schema/review.js';
import { isPublicCard } from '../schema/validate.js';
import {
  CARDS_STORAGE_KEY,
  JOURNAL_STORAGE_KEY,
  LESSONS_STORAGE_KEY,
  PREFS_STORAGE_KEY,
  SRS_STORAGE_KEY,
} from './keys.js';
import {
  migrateLocalStorageIfNeeded,
  migrateSnapshot,
  syncStarterCards,
} from './migrate.js';

function safeParseJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function createLocalStore(storage = globalThis.localStorage) {
  const hasStorage =
    Boolean(storage) &&
    typeof storage.getItem === 'function' &&
    typeof storage.setItem === 'function';
  let lastWriteError = null;

  function safeSetItem(key, jsonText) {
    if (!hasStorage) return false;
    try {
      storage.setItem(key, jsonText);
      lastWriteError = null;
      return true;
    } catch {
      lastWriteError = 'Device storage is full or blocked — export a JSON backup now.';
      return false;
    }
  }

  function loadCards() {
    if (!hasStorage) return null;
    const parsed = safeParseJson(storage.getItem(CARDS_STORAGE_KEY));
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.cards)) {
      return null;
    }
    const cards = parsed.cards.map((c) => createCard(c, { now: parsed.updatedAt }));
    return createCardsSnapshot(cards, { updatedAt: parsed.updatedAt });
  }

  function saveCards(cards, options = {}) {
    const now = options.now || new Date().toISOString();
    const normalised = (Array.isArray(cards) ? cards : []).map((c) => createCard(c, { now }));
    const snapshot = createCardsSnapshot(normalised, { now, updatedAt: options.updatedAt || now });
    safeSetItem(CARDS_STORAGE_KEY, JSON.stringify(snapshot));
    return snapshot;
  }

  function loadSrs() {
    if (!hasStorage) return createSrsSnapshot({});
    const parsed = safeParseJson(storage.getItem(SRS_STORAGE_KEY));
    if (!parsed || typeof parsed !== 'object' || !parsed.records) {
      return createSrsSnapshot({});
    }
    return createSrsSnapshot(parsed.records, {
      engine: parsed.engine || 'legacy-mastery',
      updatedAt: parsed.updatedAt,
    });
  }

  function saveSrs(records, options = {}) {
    const now = options.now || new Date().toISOString();
    const snapshot = createSrsSnapshot(records, {
      engine: options.engine || 'legacy-mastery',
      updatedAt: options.updatedAt || now,
      now,
    });
    safeSetItem(SRS_STORAGE_KEY, JSON.stringify(snapshot));
    return snapshot;
  }

  function loadPrefs() {
    if (!hasStorage) return createDefaultPrefs();
    const parsed = safeParseJson(storage.getItem(PREFS_STORAGE_KEY));
    return createDefaultPrefs(parsed || {});
  }

  function savePrefs(prefs = {}) {
    const clean = createDefaultPrefs(prefs);
    safeSetItem(PREFS_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function loadLessonProgress() {
    if (!hasStorage) return createDefaultLessonProgress();
    const parsed = safeParseJson(storage.getItem(LESSONS_STORAGE_KEY));
    return createDefaultLessonProgress(parsed || {});
  }

  function saveLessonProgress(progress = {}) {
    const clean = createDefaultLessonProgress(progress);
    safeSetItem(LESSONS_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function loadJournal() {
    if (!hasStorage) return createDefaultJournalSnapshot();
    const parsed = safeParseJson(storage.getItem(JOURNAL_STORAGE_KEY));
    return createDefaultJournalSnapshot(parsed || {});
  }

  function saveJournal(snapshot = {}) {
    const clean = createDefaultJournalSnapshot(snapshot);
    safeSetItem(JOURNAL_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function bootstrapStore(starterCards = [], options = {}) {
    const now = options.now || new Date().toISOString();
    const starterIds = new Set(starterCards.map((c) => c && c.id).filter(Boolean));
    const migration = migrateLocalStorageIfNeeded(storage, { starterIds, now });

    let cardsSnapshot = loadCards();
    if (!cardsSnapshot) {
      cardsSnapshot = saveCards(
        starterCards.map((c) => createCard({ ...c, visibility: 'public', source: 'starter' }, { now })),
        { now },
      );
    }

    const srsSnapshot = loadSrs();
    const prefs = loadPrefs();
    const lessonProgress = loadLessonProgress();
    const journal = loadJournal();
    return { cardsSnapshot, srsSnapshot, prefs, lessonProgress, journal, migration };
  }

  function syncStarter(starterCards = [], options = {}) {
    const now = options.now || new Date().toISOString();
    const current = loadCards() || createCardsSnapshot([], { now });
    const synced = syncStarterCards(current.cards, starterCards, { now });
    const cardsSnapshot = synced.addedCount > 0 ? saveCards(synced.cards, { now }) : current;
    return {
      cardsSnapshot,
      addedCount: synced.addedCount,
      addedIds: synced.addedIds,
    };
  }

  function resetCards(
    starterCards = [],
    { preservePrivate = false, preserveCustom = false, resetSrs = false, now } = {},
  ) {
    const timestamp = now || new Date().toISOString();
    const existing = loadCards()?.cards || [];
    const nextCards = starterCards.map((c) =>
      createCard({ ...c, visibility: 'public', source: 'starter' }, { now: timestamp }),
    );
    const seenIds = new Set(nextCards.map((c) => c.id));

    for (const card of existing) {
      if (!card || seenIds.has(card.id)) continue;
      const keepPrivate = preservePrivate && card.visibility === 'private';
      const keepCustom = preserveCustom && card.source !== 'starter';
      if (keepPrivate || keepCustom) {
        seenIds.add(card.id);
        nextCards.push(card);
      }
    }

    const cardsSnapshot = saveCards(nextCards, { now: timestamp });
    if (resetSrs) {
      saveSrs({}, { now: timestamp });
    } else {
      const currentSrs = loadSrs();
      const retainedRecords = {};
      for (const [id, record] of Object.entries(currentSrs.records)) {
        if (seenIds.has(id)) retainedRecords[id] = record;
      }
      saveSrs(retainedRecords, { engine: currentSrs.engine, now: timestamp });
    }

    return cardsSnapshot;
  }

  function exportBundle({ includePrivate = false, includeSrs = true, now } = {}) {
    const exportedAt = now || new Date().toISOString();
    const allowPrivate = Boolean(includePrivate);
    const cardsSnapshot = loadCards() || createCardsSnapshot([], { now: exportedAt });
    const exportedCards = allowPrivate
      ? cardsSnapshot.cards
      : cardsSnapshot.cards.filter(isPublicCard);
    const publicIds = new Set(exportedCards.map((c) => c.id));

    const bundle = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt,
      includesPrivate: allowPrivate,
      cards: exportedCards,
    };

    if (includeSrs) {
      const srsSnapshot = loadSrs();
      if (allowPrivate) {
        bundle.srs = srsSnapshot;
      } else {
        const filteredRecords = {};
        for (const [id, record] of Object.entries(srsSnapshot.records)) {
          if (publicIds.has(id)) filteredRecords[id] = record;
        }
        bundle.srs = createSrsSnapshot(filteredRecords, {
          engine: srsSnapshot.engine,
          updatedAt: srsSnapshot.updatedAt,
          now: exportedAt,
        });
      }
    }

    const lp = loadLessonProgress();
    bundle.lessonProgress = allowPrivate
      ? lp
      : {
          ...lp,
          recentCardIds: lp.recentCardIds.filter((id) => publicIds.has(id)),
        };

    // Personal journal entries stay strictly local unless explicitly opting into private backup.
    if (allowPrivate) {
      bundle.journal = loadJournal();
    }

    return bundle;
  }

  function importBundle(rawJson, options = {}) {
    const now = options.now || new Date().toISOString();
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    const migrated = migrateSnapshot(parsed, { ...options, now });
    const cardsSnapshot = saveCards(migrated.cardsSnapshot.cards, {
      now,
      updatedAt: migrated.cardsSnapshot.updatedAt,
    });
    const srsSnapshot = saveSrs(migrated.srsSnapshot.records, {
      engine: migrated.srsSnapshot.engine,
      now,
      updatedAt: migrated.srsSnapshot.updatedAt,
    });
    const lessonProgress = parsed && typeof parsed === 'object' && parsed.lessonProgress
      ? saveLessonProgress(parsed.lessonProgress)
      : loadLessonProgress();
    const journal = parsed && typeof parsed === 'object' && parsed.journal
      ? saveJournal(parsed.journal)
      : loadJournal();
    return {
      cardsSnapshot,
      srsSnapshot,
      lessonProgress,
      journal,
      warnings: migrated.warnings,
      migratedFrom: migrated.migratedFrom,
    };
  }

  return {
    loadCards,
    saveCards,
    loadSrs,
    saveSrs,
    loadPrefs,
    savePrefs,
    loadLessonProgress,
    saveLessonProgress,
    loadJournal,
    saveJournal,
    bootstrapStore,
    syncStarter,
    resetCards,
    exportBundle,
    importBundle,
    getLastWriteError: () => lastWriteError,
  };
}
