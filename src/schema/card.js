/**
 * Versioned Card v2 object model, defaults, and normalisation helpers.
 * Heavy assets (stroke vectors, raw dictionary entries) live in IndexedDB,
 * never inside Card JSON.
 */

import { normaliseProvenance } from './provenance.js';
import {
  CARD_POS_TAGS,
  CARD_UNITS,
  normalisePosList,
  normaliseUnit,
} from './taxonomy.js';
import { extractHanziChars } from './tones.js';

export { CARD_POS_TAGS, CARD_UNITS };
export const SCHEMA_VERSION = 2;
export const CARD_VISIBILITIES = Object.freeze(['public', 'private']);
export const CARD_SOURCES = Object.freeze(['starter', 'user', 'gemini', 'dictionary']);
export const AUDIO_MODES = Object.freeze(['tts-zh-hk', 'external', 'blob']);
export const DEFAULT_CATEGORIES = Object.freeze([
  'Core 500',
  'Affectionate',
  'Actions',
  'Gaming',
  'Food',
  'Custom',
]);
export const DEFAULT_AUDIO_REF = Object.freeze({ mode: 'tts-zh-hk', rate: 0.88 });

const MIN_RATE = 0.5;
const MAX_RATE = 1.5;

function clampRate(value, fallback = DEFAULT_AUDIO_REF.rate) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(MAX_RATE, Math.max(MIN_RATE, num));
}

function cleanString(value) {
  return String(value ?? '').trim();
}

export function createCardId(prefix = 'u') {
  const safePrefix = cleanString(prefix) || 'u';
  const rand = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  return `${safePrefix}_${Date.now()}_${rand}`;
}

export function normaliseExample(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const hanzi = cleanString(raw.hanzi);
  const jyutping = cleanString(raw.jyutping);
  const meaning = cleanString(raw.meaning);
  if (!hanzi && !meaning) return null;
  return { hanzi, jyutping, meaning };
}

export function normaliseTags(raw) {
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const tag = cleanString(item).toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

export function normaliseAudioRef(raw) {
  if (!raw || typeof raw !== 'object') {
    return { mode: DEFAULT_AUDIO_REF.mode, rate: DEFAULT_AUDIO_REF.rate };
  }
  const mode = AUDIO_MODES.includes(raw.mode) ? raw.mode : DEFAULT_AUDIO_REF.mode;
  const rate = clampRate(raw.rate, DEFAULT_AUDIO_REF.rate);
  const ref = { mode, rate };
  const url = cleanString(raw.url);
  const blobKey = cleanString(raw.blobKey);
  if (url) ref.url = url;
  if (blobKey) ref.blobKey = blobKey;
  return ref;
}

export function normaliseStrokes(raw, hanzi) {
  if (raw && Array.isArray(raw.chars)) {
    const cleaned = [];
    const seen = new Set();
    for (const ch of raw.chars) {
      const s = cleanString(ch);
      if (!s || seen.has(s)) continue;
      seen.add(s);
      cleaned.push(s);
    }
    if (cleaned.length > 0) {
      return { chars: cleaned };
    }
  }
  return { chars: extractHanziChars(hanzi) };
}

export function createCard(input = {}, options = {}) {
  const now = options.now || new Date().toISOString();
  const hanzi = cleanString(input.hanzi);
  const id = cleanString(input.id) || createCardId(options.idPrefix || 'u');
  const category = cleanString(input.category) || 'Custom';
  const visibility = CARD_VISIBILITIES.includes(input.visibility) ? input.visibility : 'public';
  const defaultSource = CARD_SOURCES.includes(options.defaultSource)
    ? options.defaultSource
    : 'user';
  const source = CARD_SOURCES.includes(input.source) ? input.source : defaultSource;
  const examples = Array.isArray(input.examples)
    ? input.examples.map(normaliseExample).filter(Boolean)
    : [];
  const createdAt = cleanString(input.createdAt) || now;
  const updatedAt = cleanString(input.updatedAt) || now;
  const provenance = normaliseProvenance(input.provenance);

  return {
    id,
    hanzi,
    jyutping: cleanString(input.jyutping),
    meaning: cleanString(input.meaning),
    category,
    unit: normaliseUnit(input.unit, hanzi),
    pos: normalisePosList(input.pos),
    visibility,
    phonetic: cleanString(input.phonetic),
    literal: cleanString(input.literal),
    notes: cleanString(input.notes),
    examples,
    tags: normaliseTags(input.tags),
    audioRef: normaliseAudioRef(input.audioRef),
    strokes: normaliseStrokes(input.strokes, hanzi),
    source,
    createdAt,
    updatedAt,
    ...(provenance ? { provenance } : {}),
  };
}

export function createCardsSnapshot(cards = [], options = {}) {
  const now = options.now || new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: cleanString(options.updatedAt) || now,
    cards: Array.isArray(cards) ? cards : [],
  };
}
