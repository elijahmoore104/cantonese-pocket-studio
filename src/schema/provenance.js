// Field-level upstream dictionary provenance tracking for CardV2 records.

export const UPSTREAM_SOURCES = Object.freeze({
  'cc-canto': Object.freeze({
    label: 'CC-Canto',
    licence: 'CC BY-SA 3.0',
    url: 'https://cantonese.org/about.html',
  }),
  'words-hk': Object.freeze({
    label: 'Words.hk (粵典)',
    licence: 'Non-Commercial Open Data 1.0',
    url: 'https://words.hk/base/hoifong/',
  }),
  cifu: Object.freeze({
    label: 'Cifu Spoken',
    licence: 'GPL-3.0',
    url: 'https://github.com/gwinterstein/Cifu',
  }),
});

export const TRACKED_PROVENANCE_FIELDS = Object.freeze([
  'hanzi',
  'jyutping',
  'meaning',
  'phonetic',
  'literal',
  'notes',
  'unit',
  'pos',
  'tags',
  'examples',
]);

export const PROVENANCE_FIELD_LABELS = Object.freeze({
  hanzi: '漢字',
  jyutping: 'Jyutping',
  meaning: 'meaning',
  phonetic: 'phonetic',
  literal: 'literal',
  notes: 'notes',
  unit: 'unit',
  pos: 'POS',
  tags: 'tags',
  examples: 'examples',
});

const TRACKED_FIELD_SET = new Set(TRACKED_PROVENANCE_FIELDS);

function cleanString(value) {
  return String(value ?? '').trim();
}

function isSafeHttpUrl(url) {
  const cleaned = cleanString(url);
  return /^https?:\/\//i.test(cleaned) ? cleaned : '';
}

function resolveUpstreamMeta(upstream) {
  const key = cleanString(upstream).toLowerCase();
  if (UPSTREAM_SOURCES[key]) return UPSTREAM_SOURCES[key];
  return {
    label: key === 'custom' ? 'Local dictionary' : (cleanString(upstream) || 'Local dictionary'),
    licence: 'Local import',
    url: '',
  };
}

function normaliseFieldList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  for (const item of raw) {
    const field = cleanString(item);
    if (TRACKED_FIELD_SET.has(field)) seen.add(field);
  }
  return TRACKED_PROVENANCE_FIELDS.filter((field) => seen.has(field));
}

function isFieldPopulated(card, field) {
  const val = card?.[field];
  if (field === 'pos' || field === 'tags' || field === 'examples') {
    return Array.isArray(val) && val.length > 0;
  }
  return Boolean(cleanString(val));
}

function canonicalFieldValue(card, field) {
  const val = card?.[field];
  if (field === 'pos' || field === 'tags') {
    const list = Array.isArray(val) ? val : [];
    return JSON.stringify(list.map((s) => cleanString(s).toLowerCase()).filter(Boolean));
  }
  if (field === 'examples') {
    return JSON.stringify(Array.isArray(val) ? val : []);
  }
  return cleanString(val);
}

export function normaliseProvenance(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const upstream = cleanString(raw.upstream).toLowerCase();
  if (!upstream) return null;

  const meta = resolveUpstreamMeta(upstream);
  const importedFields = normaliseFieldList(raw.importedFields);
  const importedSet = new Set(importedFields);
  const editedFields = normaliseFieldList(raw.editedFields).filter((f) => importedSet.has(f));
  const addedFields = normaliseFieldList(raw.addedFields).filter((f) => !importedSet.has(f));
  const upstreamUrl = isSafeHttpUrl(raw.upstreamUrl) || meta.url;

  return {
    upstream,
    upstreamLabel: cleanString(raw.upstreamLabel) || meta.label,
    upstreamId: cleanString(raw.upstreamId),
    licence: cleanString(raw.licence) || meta.licence,
    upstreamUrl,
    importedFields,
    editedFields,
    addedFields,
  };
}

export function buildDictionaryProvenance(entry = {}, draftCard = {}) {
  const upstream = cleanString(entry.source).toLowerCase() || 'custom';
  const jyutpingKey = cleanString(draftCard.jyutping).toLowerCase();
  const upstreamId = cleanString(entry.id)
    || (cleanString(draftCard.hanzi) ? `${upstream}:${cleanString(draftCard.hanzi)}:${jyutpingKey}` : '');
  const importedFields = TRACKED_PROVENANCE_FIELDS.filter((field) => isFieldPopulated(draftCard, field));

  return normaliseProvenance({
    upstream,
    upstreamId,
    importedFields,
    editedFields: [],
    addedFields: [],
  });
}

export function reconcileProvenance(baseProvenance, previousCard, nextCard) {
  const base = normaliseProvenance(baseProvenance);
  if (!base) return null;

  const importedSet = new Set(base.importedFields);
  const editedSet = new Set(base.editedFields);
  const addedSet = new Set(base.addedFields);

  for (const field of TRACKED_PROVENANCE_FIELDS) {
    if (importedSet.has(field)) {
      if (previousCard && canonicalFieldValue(previousCard, field) !== canonicalFieldValue(nextCard, field)) {
        editedSet.add(field);
      }
    } else if (isFieldPopulated(nextCard, field)) {
      addedSet.add(field);
    } else {
      addedSet.delete(field);
    }
  }

  return normaliseProvenance({
    ...base,
    editedFields: TRACKED_PROVENANCE_FIELDS.filter((f) => editedSet.has(f)),
    addedFields: TRACKED_PROVENANCE_FIELDS.filter((f) => addedSet.has(f)),
  });
}

function formatFieldNames(fields) {
  return fields.map((f) => PROVENANCE_FIELD_LABELS[f] || f).join(', ');
}

export function formatProvenanceParts(provenance) {
  const norm = normaliseProvenance(provenance);
  if (!norm) return null;
  const sourceText = norm.licence ? `${norm.upstreamLabel} (${norm.licence})` : norm.upstreamLabel;
  return {
    upstream: norm.upstream,
    upstreamLabel: norm.upstreamLabel,
    licence: norm.licence,
    upstreamUrl: norm.upstreamUrl,
    sourceText,
    importedText: formatFieldNames(norm.importedFields),
    editedText: formatFieldNames(norm.editedFields),
    addedText: formatFieldNames(norm.addedFields),
  };
}

export function formatProvenanceSummary(provenance) {
  const parts = formatProvenanceParts(provenance);
  if (!parts) return '';
  const segments = [`Base: ${parts.sourceText}`];
  if (parts.editedText) segments.push(`Edited: ${parts.editedText}`);
  if (parts.addedText) segments.push(`Added: ${parts.addedText}`);
  return segments.join(' · ');
}
