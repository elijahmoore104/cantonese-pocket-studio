// Digestible study-group tagging for Core 500 rank bands and grammatical/study roles.

import { getPrimaryTerm } from '../templates/registry.js';

export const RANK_BAND_SIZE = 50;

export const RANK_BAND_TAGS = Object.freeze(
  Array.from({ length: 10 }, (_, idx) => {
    const start = idx * RANK_BAND_SIZE + 1;
    const end = (idx + 1) * RANK_BAND_SIZE;
    return `core-${start}-${end}`;
  }),
);

export const STUDY_ROLE_TAGS = Object.freeze(['glue', 'single-char', 'compound']);

export const STUDY_ROLE_LABELS = Object.freeze({
  glue: 'Glue & grammar',
  'single-char': 'Single chars',
  compound: 'Compounds & phrases',
});

export const GLUE_WORDS = Object.freeze(
  new Set([
    '係', '呢', '嘅', '我', '你', '就', '唔', '個', '佢', '咁',
    '嗰', '啲', '啊', '呀', '都', '喺', '噉', '咗', '冇', '哋',
    '喇', '啦', '喎', '嘛', '咩', '囉', '啩', '啫', '㗎', '埋',
    '住', '緊', '過', '晒', '同', '但', '而', '因為', '所以', '如果',
    '即係', '但係', '係咪',
  ]),
);

const BAND_TAG_RE = /^core-(\d+)-(\d+)$/;
const HANZI_CHAR_RE = /\p{Script=Han}/gu;
const MANAGED_ROLE_SET = new Set(STUDY_ROLE_TAGS);
const GLUE_POS_SET = new Set(['particle', 'classifier', 'pronoun']);

function isManagedGroupTag(tag) {
  return BAND_TAG_RE.test(tag) || MANAGED_ROLE_SET.has(tag);
}

export function rankToBandTag(rank) {
  const num = Number(rank);
  if (!Number.isInteger(num) || num < 1 || num > 500) return '';
  const bandIdx = Math.floor((num - 1) / RANK_BAND_SIZE);
  return RANK_BAND_TAGS[bandIdx] || '';
}

export function formatGroupTagLabel(tag) {
  const clean = String(tag ?? '').trim().toLowerCase();
  const match = clean.match(BAND_TAG_RE);
  if (match) return `Top ${match[1]}–${match[2]}`;
  if (Object.hasOwn(STUDY_ROLE_LABELS, clean)) return STUDY_ROLE_LABELS[clean];
  return clean ? `#${clean}` : '';
}

export function computeStudyGroupTags(card = {}, rank = null) {
  const tags = [];
  const band = rankToBandTag(rank);
  if (band) tags.push(band);

  const primary = getPrimaryTerm(card?.hanzi || '');
  const hanziChars = primary.match(HANZI_CHAR_RE) || [];
  if (hanziChars.length === 1) tags.push('single-char');
  else if (hanziChars.length >= 2) tags.push('compound');

  const posList = Array.isArray(card?.pos) ? card.pos : [];
  if (GLUE_WORDS.has(primary) || posList.some((p) => GLUE_POS_SET.has(p))) {
    tags.push('glue');
  }

  return tags;
}

export function applyStudyGroupTagsToCard(card, rank = null) {
  if (!card || typeof card !== 'object') return { card, changed: false };
  const prevTags = Array.isArray(card.tags)
    ? card.tags.map((t) => String(t ?? '').trim().toLowerCase()).filter(Boolean)
    : [];
  const preserved = prevTags.filter((tag) => !isManagedGroupTag(tag));
  const computed = computeStudyGroupTags(card, rank);
  const seen = new Set();
  const nextTags = [];
  for (const tag of [...preserved, ...computed]) {
    const clean = String(tag ?? '').trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    nextTags.push(clean);
  }
  const changed =
    nextTags.length !== prevTags.length || nextTags.some((tag, idx) => tag !== prevTags[idx]);
  return {
    card: changed ? { ...card, tags: nextTags } : card,
    changed,
  };
}

export function listDeckTagGroups(cards = []) {
  const counts = new Map();
  for (const card of Array.isArray(cards) ? cards : []) {
    const seenOnCard = new Set();
    for (const raw of Array.isArray(card?.tags) ? card.tags : []) {
      const tag = String(raw ?? '').trim().toLowerCase();
      if (!tag || seenOnCard.has(tag)) continue;
      seenOnCard.add(tag);
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }

  const ordered = [];
  const added = new Set();

  for (const band of RANK_BAND_TAGS) {
    const count = counts.get(band);
    if (!count) continue;
    added.add(band);
    ordered.push({ tag: band, label: formatGroupTagLabel(band), count, kind: 'band' });
  }
  for (const role of ['glue', 'compound', 'single-char']) {
    const count = counts.get(role);
    if (!count) continue;
    added.add(role);
    ordered.push({ tag: role, label: formatGroupTagLabel(role), count, kind: 'role' });
  }

  const custom = Array.from(counts.entries())
    .filter(([tag]) => !added.has(tag))
    .sort((a, b) => a[0].localeCompare(b[0]));
  for (const [tag, count] of custom) {
    ordered.push({ tag, label: formatGroupTagLabel(tag), count, kind: 'tag' });
  }

  return ordered;
}
