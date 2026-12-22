/**
 * Pure step-wise schema migration pipeline (v1 -> v2, extensible to vN)
 * and non-destructive starter card synchronisation.
 */

import {
  SCHEMA_VERSION,
  createCard,
  createCardId,
  createCardsSnapshot,
} from '../schema/card.js';
import {
  REVIEW_SCHEMA_VERSION,
  createReviewRecord,
  createSrsSnapshot,
} from '../schema/review.js';
import {
  CARDS_STORAGE_KEY,
  LEGACY_V1_BACKUP_KEY,
  LEGACY_V1_KEY,
  SRS_STORAGE_KEY,
} from './keys.js';

const STARTER_ID_RE = /^p\d+$/;

export class UnsupportedSchemaVersionError extends Error {
  constructor(foundVersion, supportedVersion = SCHEMA_VERSION) {
    super(
      `Unsupported schemaVersion ${String(foundVersion)} (max supported: ${supportedVersion}).`,
    );
    this.name = 'UnsupportedSchemaVersionError';
    this.foundVersion = foundVersion;
    this.supportedVersion = supportedVersion;
  }
}

export function detectSnapshotVersion(raw) {
  if (Array.isArray(raw)) return 1;
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.schemaVersion === 'number' && Number.isFinite(raw.schemaVersion)) {
    return raw.schemaVersion;
  }
  if (Array.isArray(raw.phrases)) return 1;
  return null;
}

function makeUniqueId(baseId, seenIds, warnings) {
  if (!seenIds.has(baseId)) {
    seenIds.add(baseId);
    return baseId;
  }
  let suffix = 2;
  let candidate = `${baseId}_dup${suffix}`;
  while (seenIds.has(candidate)) {
    suffix += 1;
    candidate = `${baseId}_dup${suffix}`;
  }
  seenIds.add(candidate);
  warnings.push(`Duplicate card id "${baseId}" renamed to "${candidate}" during migration.`);
  return candidate;
}

function isUsablePhrase(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const hanzi = String(entry.hanzi ?? '').trim();
  const meaning = String(entry.meaning ?? '').trim();
  return hanzi.length > 0 || meaning.length > 0;
}

export function migrateV1ToV2(v1Data, options = {}) {
  const now = options.now || new Date().toISOString();
  const starterIds = options.starterIds instanceof Set ? options.starterIds : null;
  const rawPhrases = Array.isArray(v1Data)
    ? v1Data
    : v1Data && Array.isArray(v1Data.phrases)
      ? v1Data.phrases
      : [];
  const rawMastered =
    v1Data && !Array.isArray(v1Data) && v1Data.mastered && typeof v1Data.mastered === 'object'
      ? v1Data.mastered
      : {};

  const warnings = [];
  const seenIds = new Set();
  const idMap = new Map();
  const cards = [];

  rawPhrases.forEach((phrase, index) => {
    if (!isUsablePhrase(phrase)) {
      warnings.push(`Skipped unusable v1 phrase at index ${index}.`);
      return;
    }
    const rawId = String(phrase.id ?? '').trim() || createCardId('u');
    const uniqueId = makeUniqueId(rawId, seenIds, warnings);
    if (!idMap.has(rawId)) idMap.set(rawId, uniqueId);

    const isStarter = starterIds ? starterIds.has(rawId) : STARTER_ID_RE.test(rawId);
    cards.push(
      createCard(
        {
          id: uniqueId,
          hanzi: phrase.hanzi,
          jyutping: phrase.jyutping,
          meaning: phrase.meaning,
          category: phrase.category || 'Custom',
          visibility: 'public',
          phonetic: phrase.phonetic,
          literal: phrase.literal,
          notes: phrase.notes,
          examples: [],
          tags: [],
          source: isStarter ? 'starter' : 'user',
          createdAt: now,
          updatedAt: now,
        },
        { now },
      ),
    );
  });

  const records = {};
  for (const [legacyId, value] of Object.entries(rawMastered)) {
    if (!legacyId) continue;
    const targetId = idMap.get(legacyId) || legacyId;
    if (value) {
      records[targetId] = createReviewRecord(targetId, {
        state: 'mastered',
        legacyMastered: true,
        reps: 1,
      });
    } else if (value === false) {
      records[targetId] = createReviewRecord(targetId, {
        state: 'new',
        legacyMastered: false,
        reps: 0,
      });
    }
  }

  return {
    cardsSnapshot: createCardsSnapshot(cards, { now }),
    srsSnapshot: createSrsSnapshot(records, { engine: 'legacy-mastery', now }),
    warnings,
    migratedFrom: 1,
    migratedTo: 2,
  };
}

export const MIGRATIONS = Object.freeze({
  1: migrateV1ToV2,
});

function normaliseV2Input(raw, options = {}) {
  const now = options.now || new Date().toISOString();
  const warnings = [];
  const rawCardsContainer = raw.cardsSnapshot && typeof raw.cardsSnapshot === 'object'
    ? raw.cardsSnapshot
    : raw;
  const rawCards = Array.isArray(rawCardsContainer.cards) ? rawCardsContainer.cards : [];
  const seenIds = new Set();
  const cards = [];

  rawCards.forEach((entry, index) => {
    if (!isUsablePhrase(entry)) {
      warnings.push(`Skipped unusable v2 card at index ${index}.`);
      return;
    }
    const rawId = String(entry.id ?? '').trim() || createCardId('u');
    const uniqueId = makeUniqueId(rawId, seenIds, warnings);
    cards.push(createCard({ ...entry, id: uniqueId }, { now }));
  });

  const rawSrs = raw.srsSnapshot && typeof raw.srsSnapshot === 'object'
    ? raw.srsSnapshot
    : raw.srs && typeof raw.srs === 'object'
      ? raw.srs
      : null;

  const srsSnapshot = rawSrs
    ? createSrsSnapshot(rawSrs.records || {}, {
        engine: rawSrs.engine || 'legacy-mastery',
        updatedAt: rawSrs.updatedAt || now,
        now,
      })
    : createSrsSnapshot({}, { engine: 'legacy-mastery', now });

  return {
    cardsSnapshot: createCardsSnapshot(cards, {
      updatedAt: rawCardsContainer.updatedAt || now,
      now,
    }),
    srsSnapshot,
    warnings,
    migratedFrom: SCHEMA_VERSION,
    migratedTo: SCHEMA_VERSION,
  };
}

export function migrateSnapshot(raw, options = {}) {
  const version = detectSnapshotVersion(raw);
  if (version === null) {
    throw new Error('Unrecognised data format — unable to detect schemaVersion.');
  }
  if (version > SCHEMA_VERSION) {
    throw new UnsupportedSchemaVersionError(version, SCHEMA_VERSION);
  }
  if (version < 1) {
    throw new Error(`Unsupported legacy schemaVersion ${String(version)}.`);
  }

  if (version === SCHEMA_VERSION) {
    return normaliseV2Input(raw, options);
  }

  let currentVersion = version;
  let currentData = raw;
  const allWarnings = [];
  let result = null;

  while (currentVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[currentVersion];
    if (typeof step !== 'function') {
      throw new Error(`Missing migration step from schemaVersion ${currentVersion}.`);
    }
    result = step(currentData, options);
    allWarnings.push(...(result.warnings || []));
    currentVersion = result.migratedTo;
    currentData = {
      schemaVersion: result.migratedTo,
      cardsSnapshot: result.cardsSnapshot,
      srsSnapshot: result.srsSnapshot,
    };
  }

  return {
    cardsSnapshot: result.cardsSnapshot,
    srsSnapshot: result.srsSnapshot,
    warnings: allWarnings,
    migratedFrom: version,
    migratedTo: SCHEMA_VERSION,
  };
}

export function migrateLocalStorageIfNeeded(storage = globalThis.localStorage, options = {}) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return { migrated: false, reason: 'no-storage' };
  }

  const existingV2Raw = storage.getItem(CARDS_STORAGE_KEY);
  if (existingV2Raw) {
    try {
      const parsedV2 = JSON.parse(existingV2Raw);
      if (
        parsedV2 &&
        parsedV2.schemaVersion === SCHEMA_VERSION &&
        Array.isArray(parsedV2.cards)
      ) {
        return { migrated: false, reason: 'already-v2' };
      }
    } catch {
      // Fall through and allow recovery from legacy v1 if present.
    }
  }

  const legacyRaw = storage.getItem(LEGACY_V1_KEY);
  if (!legacyRaw) {
    return { migrated: false, reason: 'fresh-install' };
  }

  // Always preserve raw v1 data verbatim before writing v2.
  if (storage.getItem(LEGACY_V1_BACKUP_KEY) === null) {
    storage.setItem(LEGACY_V1_BACKUP_KEY, legacyRaw);
  }

  const parsedLegacy = JSON.parse(legacyRaw);
  const migrated = migrateSnapshot(parsedLegacy, options);

  // Pre-serialise both payloads so a serialisation failure writes neither key.
  const cardsJson = JSON.stringify(migrated.cardsSnapshot);
  const srsJson = JSON.stringify(migrated.srsSnapshot);

  storage.setItem(CARDS_STORAGE_KEY, cardsJson);
  storage.setItem(SRS_STORAGE_KEY, srsJson);

  return {
    migrated: true,
    fromVersion: migrated.migratedFrom,
    toVersion: REVIEW_SCHEMA_VERSION,
    cardCount: migrated.cardsSnapshot.cards.length,
    reviewCount: Object.keys(migrated.srsSnapshot.records).length,
    warnings: migrated.warnings,
  };
}

/**
 * Non-destructively append starter cards whose IDs are not yet present.
 * Never overwrites edited starter cards, custom cards, or private cards.
 */
export function syncStarterCards(existingCards = [], starterCards = [], options = {}) {
  const now = options.now || new Date().toISOString();
  const base = Array.isArray(existingCards) ? [...existingCards] : [];
  const existingIds = new Set(base.map((c) => c && c.id).filter(Boolean));
  const addedIds = [];

  for (const starter of Array.isArray(starterCards) ? starterCards : []) {
    if (!starter || !starter.id || existingIds.has(starter.id)) continue;
    existingIds.add(starter.id);
    addedIds.push(starter.id);
    base.push(
      createCard(
        {
          ...starter,
          visibility: 'public',
          source: 'starter',
        },
        { now },
      ),
    );
  }

  return {
    cards: base,
    addedCount: addedIds.length,
    addedIds,
  };
}
