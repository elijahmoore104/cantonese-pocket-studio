// Symmetrical 1-line Gemini paste-to-card parser driven by CARD_TEMPLATES.geminiLine.

import { createCard } from '../schema/card.js';
import { lintJyutping } from '../schema/tones.js';
import { CARD_TEMPLATES } from '../templates/registry.js';

const REQUIRED_FIELDS = ['hanzi', 'jyutping', 'meaning'];

function stripDecorators(line) {
  let clean = String(line ?? '').trim().replace(/^[-*•]\s+/, '');
  if (clean.startsWith('`') && clean.endsWith('`') && clean.length >= 2) {
    clean = clean.slice(1, -1).trim();
  }
  return clean;
}

export function parseGeminiLine(
  rawLine,
  {
    template = CARD_TEMPLATES.geminiLine,
    visibility = 'public',
    category = 'Custom',
    now,
  } = {},
) {
  const cleaned = stripDecorators(rawLine);
  const sep = String(template.delimiter || ' | ').trim();
  const fields = Array.isArray(template.fields) ? template.fields : [];
  const parts = cleaned.split(sep).map((p) => p.trim());
  const values = {};
  fields.forEach((field, idx) => {
    values[field] = parts[idx] || '';
  });

  const errors = [];
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]) errors.push(`Missing required field "${field}".`);
  }

  const warnings = values.jyutping ? lintJyutping(values.jyutping).warnings : [];
  const draft = errors.length
    ? null
    : createCard({ ...values, category, visibility, source: 'gemini' }, { now });

  return { ok: errors.length === 0, draft, warnings, errors };
}

export function parseGeminiBatch(
  rawText,
  { existingHanzi = new Set(), ...options } = {},
) {
  const lines = String(rawText ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  const results = [];
  const validDrafts = [];
  let errorCount = 0;
  let duplicateCount = 0;

  for (const line of lines) {
    const parsed = parseGeminiLine(line, options);
    let duplicate = false;
    if (parsed.ok && existingHanzi.has(parsed.draft.hanzi)) {
      duplicate = true;
      duplicateCount += 1;
      parsed.warnings.push(`Duplicate phrase "${parsed.draft.hanzi}" already exists.`);
    }
    if (parsed.ok) validDrafts.push(parsed.draft);
    else errorCount += 1;
    results.push({ ...parsed, duplicate, rawLine: line });
  }

  return { results, validDrafts, errorCount, duplicateCount };
}

export function createGeminiLineImporter(defaults = {}) {
  return {
    id: 'gemini-line',
    template: defaults.template || CARD_TEMPLATES.geminiLine,
    parseLine: (line, overrides = {}) => parseGeminiLine(line, { ...defaults, ...overrides }),
    parseBatch: (text, overrides = {}) => parseGeminiBatch(text, { ...defaults, ...overrides }),
  };
}
