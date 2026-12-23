// Template-driven AnkiDroid TSV exporter (excludes private cards by default).

import { isPublicCard } from '../schema/validate.js';
import { CARD_TEMPLATES } from '../templates/registry.js';
import { renderTextSpecs } from '../templates/renderer.js';

function cleanCell(value) {
  return String(value ?? '').replace(/\t|\r?\n/g, ' ').trim();
}

function buildTagString(card, tagFields = []) {
  const tags = [];
  const seen = new Set();
  for (const field of tagFields) {
    const raw = card?.[field];
    const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const item of items) {
      const token = cleanCell(item).replace(/\s+/g, '_');
      if (!token || seen.has(token)) continue;
      seen.add(token);
      tags.push(token);
    }
  }
  const upstream = cleanCell(card?.provenance?.upstream).toLowerCase().replace(/\s+/g, '_');
  if (upstream) {
    const srcTag = `src:${upstream}`;
    if (!seen.has(srcTag)) {
      seen.add(srcTag);
      tags.push(srcTag);
    }
  }
  return tags.join(' ');
}

export function buildAnkiTsv(
  cards = [],
  { includePrivate = false, template = CARD_TEMPLATES.ankiTsv } = {},
) {
  const list = Array.isArray(cards) ? cards : [];
  const allowPrivate = Boolean(includePrivate);
  const included = allowPrivate ? list : list.filter(isPublicCard);
  const excludedPrivateCount = list.length - included.length;

  const lines = included.map((card) => {
    const front = cleanCell(renderTextSpecs(template.front, card, {}));
    const back = cleanCell(renderTextSpecs(template.back, card, {}));
    const tags = buildTagString(card, template.tagFields);
    return `${front}\t${back}\t${tags}`;
  });

  const headers = Array.isArray(template.headers) ? template.headers : [];
  return {
    tsv: [...headers, ...lines].join('\n'),
    exportedCount: included.length,
    excludedPrivateCount,
  };
}
