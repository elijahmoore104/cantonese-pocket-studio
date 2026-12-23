/**
 * Deterministic validators for Card v2 objects, card snapshots, and SRS snapshots.
 */

import {
  AUDIO_MODES,
  CARD_POS_TAGS,
  CARD_SOURCES,
  CARD_UNITS,
  CARD_VISIBILITIES,
  SCHEMA_VERSION,
} from './card.js';
import { TRACKED_PROVENANCE_FIELDS } from './provenance.js';
import {
  REVIEW_ENGINES,
  REVIEW_SCHEMA_VERSION,
  REVIEW_STATES,
} from './review.js';
import { lintJyutping } from './tones.js';

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Fail-closed check used by public exports and starter dataset guards.
 */
export function isPublicCard(card) {
  return Boolean(card && card.visibility === 'public');
}

export function validateCard(card) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(card)) {
    return { ok: false, errors: ['Card must be a plain object.'], warnings };
  }

  for (const field of ['id', 'hanzi', 'jyutping', 'meaning', 'category']) {
    if (!isNonEmptyString(card[field])) {
      errors.push(`Missing or empty required field "${field}".`);
    }
  }

  if (!CARD_VISIBILITIES.includes(card.visibility)) {
    errors.push(
      `Invalid visibility "${String(card.visibility)}" (expected one of: ${CARD_VISIBILITIES.join(', ')}).`,
    );
  }

  if (!CARD_SOURCES.includes(card.source)) {
    errors.push(
      `Invalid source "${String(card.source)}" (expected one of: ${CARD_SOURCES.join(', ')}).`,
    );
  }

  if (!isPlainObject(card.audioRef) || !AUDIO_MODES.includes(card.audioRef.mode)) {
    errors.push(
      `Invalid audioRef.mode (expected one of: ${AUDIO_MODES.join(', ')}).`,
    );
  }

  if (!Array.isArray(card.examples)) {
    errors.push('Field "examples" must be an array.');
  }

  if (!Array.isArray(card.tags)) {
    errors.push('Field "tags" must be an array.');
  }

  if (!isPlainObject(card.strokes) || !Array.isArray(card.strokes.chars)) {
    errors.push('Field "strokes.chars" must be an array.');
  }

  if (card.unit !== undefined && !CARD_UNITS.includes(card.unit)) {
    errors.push(
      `Invalid unit "${String(card.unit)}" (expected one of: ${CARD_UNITS.join(', ')}).`,
    );
  }

  if (card.pos !== undefined) {
    if (!Array.isArray(card.pos)) {
      errors.push('Field "pos" must be an array.');
    } else {
      const invalidPos = card.pos.filter((p) => !CARD_POS_TAGS.includes(p));
      if (invalidPos.length) {
        errors.push(
          `Invalid pos tag(s): ${invalidPos.join(', ')} (expected one of: ${CARD_POS_TAGS.join(', ')}).`,
        );
      }
    }
  }

  if (card.provenance !== undefined) {
    if (!isPlainObject(card.provenance)) {
      errors.push('Field "provenance" must be a plain object.');
    } else {
      if (!isNonEmptyString(card.provenance.upstream)) {
        errors.push('Field "provenance.upstream" must be a non-empty string.');
      }
      for (const listKey of ['importedFields', 'editedFields', 'addedFields']) {
        const list = card.provenance[listKey];
        if (!Array.isArray(list)) {
          errors.push(`Field "provenance.${listKey}" must be an array.`);
        } else {
          const invalidFields = list.filter((f) => !TRACKED_PROVENANCE_FIELDS.includes(f));
          if (invalidFields.length) {
            errors.push(
              `Invalid provenance.${listKey} field(s): ${invalidFields.join(', ')} (expected one of: ${TRACKED_PROVENANCE_FIELDS.join(', ')}).`,
            );
          }
        }
      }
    }
  }

  if (isNonEmptyString(card.jyutping)) {
    const lint = lintJyutping(card.jyutping);
    for (const msg of lint.warnings) {
      warnings.push(`[${card.id || 'unknown'}] ${msg}`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function validateCardsSnapshot(snapshot) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(snapshot)) {
    return { ok: false, errors: ['Cards snapshot must be a plain object.'], warnings };
  }

  if (snapshot.schemaVersion !== SCHEMA_VERSION) {
    errors.push(
      `Expected schemaVersion ${SCHEMA_VERSION}, found ${String(snapshot.schemaVersion)}.`,
    );
  }

  if (!Array.isArray(snapshot.cards)) {
    errors.push('Snapshot field "cards" must be an array.');
    return { ok: false, errors, warnings };
  }

  const seenIds = new Set();
  snapshot.cards.forEach((card, index) => {
    const res = validateCard(card);
    for (const err of res.errors) {
      errors.push(`cards[${index}]: ${err}`);
    }
    warnings.push(...res.warnings);

    if (isPlainObject(card) && isNonEmptyString(card.id)) {
      if (seenIds.has(card.id)) {
        errors.push(`cards[${index}]: duplicate card id "${card.id}".`);
      } else {
        seenIds.add(card.id);
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}

export function validateSrsSnapshot(snapshot) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(snapshot)) {
    return { ok: false, errors: ['SRS snapshot must be a plain object.'], warnings };
  }

  if (snapshot.schemaVersion !== REVIEW_SCHEMA_VERSION) {
    errors.push(
      `Expected SRS schemaVersion ${REVIEW_SCHEMA_VERSION}, found ${String(snapshot.schemaVersion)}.`,
    );
  }

  if (!REVIEW_ENGINES.includes(snapshot.engine)) {
    errors.push(
      `Invalid SRS engine "${String(snapshot.engine)}" (expected one of: ${REVIEW_ENGINES.join(', ')}).`,
    );
  }

  if (!isPlainObject(snapshot.records)) {
    errors.push('SRS snapshot field "records" must be a plain object.');
    return { ok: false, errors, warnings };
  }

  for (const [key, record] of Object.entries(snapshot.records)) {
    if (!isPlainObject(record)) {
      errors.push(`records["${key}"]: must be a plain object.`);
      continue;
    }
    if (!isNonEmptyString(record.cardId) || record.cardId !== key) {
      errors.push(`records["${key}"]: cardId must be a non-empty string matching key.`);
    }
    if (!REVIEW_STATES.includes(record.state)) {
      errors.push(
        `records["${key}"]: invalid state "${String(record.state)}" (expected one of: ${REVIEW_STATES.join(', ')}).`,
      );
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}
