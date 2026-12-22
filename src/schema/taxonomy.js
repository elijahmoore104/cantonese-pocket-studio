/**
 * Canonical card/dictionary taxonomy: unit granularity, Part of Speech (POS)
 * tags, Chinese/English alias normalisation, and deterministic unit inference.
 */

export const CARD_UNITS = Object.freeze(['word', 'phrase', 'sentence']);

export const CARD_POS_TAGS = Object.freeze([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'particle',
  'classifier',
  'pronoun',
  'interjection',
]);

export const UNIT_LABELS = Object.freeze({
  word: 'Word',
  phrase: 'Phrase',
  sentence: 'Sentence',
});

export const POS_LABELS = Object.freeze({
  noun: 'Noun',
  verb: 'Verb',
  adjective: 'Adj',
  adverb: 'Adv',
  particle: 'Particle',
  classifier: 'Classifier',
  pronoun: 'Pronoun',
  interjection: 'Interj',
});

export const POS_ALIASES = Object.freeze({
  n: 'noun',
  'n.': 'noun',
  noun: 'noun',
  名詞: 'noun',
  名: 'noun',

  v: 'verb',
  'v.': 'verb',
  verb: 'verb',
  動詞: 'verb',
  動: 'verb',

  adj: 'adjective',
  'adj.': 'adjective',
  adjective: 'adjective',
  形容詞: 'adjective',
  形: 'adjective',

  adv: 'adverb',
  'adv.': 'adverb',
  adverb: 'adverb',
  副詞: 'adverb',
  副: 'adverb',

  part: 'particle',
  'part.': 'particle',
  particle: 'particle',
  sfp: 'particle',
  語氣詞: 'particle',
  助詞: 'particle',
  語助詞: 'particle',

  cl: 'classifier',
  'cl.': 'classifier',
  clf: 'classifier',
  mw: 'classifier',
  classifier: 'classifier',
  'measure word': 'classifier',
  量詞: 'classifier',
  量: 'classifier',

  pron: 'pronoun',
  'pron.': 'pronoun',
  pronoun: 'pronoun',
  代詞: 'pronoun',
  代: 'pronoun',

  interj: 'interjection',
  'interj.': 'interjection',
  intj: 'interjection',
  interjection: 'interjection',
  感嘆詞: 'interjection',
  嘆詞: 'interjection',
  歎詞: 'interjection',
});

export const UNIT_ALIASES = Object.freeze({
  word: 'word',
  詞: 'word',
  字: 'word',
  詞語: 'word',

  phrase: 'phrase',
  idiom: 'phrase',
  短語: 'phrase',
  詞組: 'phrase',
  成語: 'phrase',
  熟語: 'phrase',
  慣用語: 'phrase',

  sentence: 'sentence',
  clause: 'sentence',
  句子: 'sentence',
  句: 'sentence',
});

const SENTENCE_PUNCT_RE = /[！!？?。…]/;
const HANZI_CHAR_RE = /\p{Script=Han}/gu;
const LATIN_WORD_RE = /[A-Za-z]/;
const SPLIT_RE = /[,/;，；、\n]+/;

function splitTaxonomyTokens(raw) {
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(SPLIT_RE)
      : [];
  const tokens = [];
  for (const item of items) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    tokens.push(clean);
  }
  return tokens;
}

function lookupAlias(token, aliasMap) {
  const lower = token.toLowerCase();
  if (Object.hasOwn(aliasMap, lower)) return aliasMap[lower];
  if (Object.hasOwn(aliasMap, token)) return aliasMap[token];
  return null;
}

export function normalisePosList(raw) {
  const seen = new Set();
  const out = [];
  for (const token of splitTaxonomyTokens(raw)) {
    const direct = lookupAlias(token, POS_ALIASES);
    if (direct) {
      if (!seen.has(direct)) {
        seen.add(direct);
        out.push(direct);
      }
      continue;
    }
    // Support whitespace-separated shorthand like "noun verb" without losing "measure word".
    const words = token.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      for (const word of words) {
        const mapped = lookupAlias(word, POS_ALIASES);
        if (mapped && !seen.has(mapped)) {
          seen.add(mapped);
          out.push(mapped);
        }
      }
    }
  }
  return out;
}

export function extractNonPosLabels(raw) {
  const seen = new Set();
  const out = [];
  for (const token of splitTaxonomyTokens(raw)) {
    if (lookupAlias(token, POS_ALIASES) || lookupAlias(token, UNIT_ALIASES)) continue;
    const tag = token.toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

export function resolveUnitAlias(raw) {
  for (const token of splitTaxonomyTokens(raw)) {
    const mapped = lookupAlias(token, UNIT_ALIASES);
    if (mapped) return mapped;
  }
  return null;
}

export function inferCardUnit(hanzi, { explicitHint } = {}) {
  const hinted = resolveUnitAlias(explicitHint);
  if (hinted) return hinted;

  const clean = String(hanzi ?? '').trim();
  if (!clean) return 'word';
  const hasSlash = clean.includes('/');
  if (SENTENCE_PUNCT_RE.test(clean)) return 'sentence';

  const hanziCount = (clean.match(HANZI_CHAR_RE) || []).length;
  if (!hasSlash && hanziCount >= 5) return 'sentence';
  if (hasSlash || /\s+/.test(clean) || LATIN_WORD_RE.test(clean) || hanziCount === 4) {
    return 'phrase';
  }
  return 'word';
}

export function normaliseUnit(raw, hanzi) {
  const resolved = resolveUnitAlias(raw);
  if (resolved) return resolved;
  return inferCardUnit(hanzi);
}
