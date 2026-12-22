import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAnkiTsv } from '../src/exporters/ankiTsv.js';
import { buildGeminiVocabList, formatGeminiLine } from '../src/exporters/geminiSync.js';
import { buildJsonBackup } from '../src/exporters/jsonBackup.js';
import { createCard } from '../src/schema/card.js';
import { createReviewRecord } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';

const NOW = '2026-12-22T11:00:00Z';

const CARDS = [
  createCard(
    {
      id: 'p1',
      category: 'Affectionate',
      hanzi: '靚女',
      jyutping: 'leng3 neoi2',
      meaning: 'Pretty <babe>\t',
      literal: 'pretty\nwoman',
      phonetic: 'leng nui',
      notes: 'Tone shift note',
      pos: ['noun'],
      tags: ['colloquial', 'tone shift'],
      visibility: 'public',
    },
    { now: NOW },
  ),
  createCard(
    {
      id: 'priv1',
      category: 'Custom',
      hanzi: '秘密',
      jyutping: 'bei3 mat6',
      meaning: 'Private phrase',
      visibility: 'private',
    },
    { now: NOW },
  ),
];

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('buildAnkiTsv excludes private cards by default and sanitises HTML/tabs/tags', () => {
  const res = buildAnkiTsv(CARDS);
  assert.equal(res.exportedCount, 1);
  assert.equal(res.excludedPrivateCount, 1);

  const lines = res.tsv.split('\n');
  assert.deepEqual(lines.slice(0, 3), ['#separator:Tab', '#html:true', '#tags column:3']);
  assert.equal(lines.length, 4);
  assert.equal(res.tsv.includes('秘密'), false);

  const cols = lines[3].split('\t');
  assert.equal(cols.length, 3);
  assert.equal(cols[0], '靚女');
  assert.match(cols[1], /leng3 neoi2/);
  assert.match(cols[1], /25/);
  assert.match(cols[1], /Pretty &lt;babe&gt;/);
  assert.match(cols[1], /Literal: pretty woman/);
  assert.equal(cols[2], 'Affectionate word noun colloquial tone_shift');
});

test('formatGeminiLine and buildGeminiVocabList match contract and exclude private cards', () => {
  assert.equal(
    formatGeminiLine(CARDS[0]),
    '靚女 | leng3 neoi2 | Pretty <babe> | pretty\nwoman | Tone shift note'.replace('\n', ' '),
  );

  const res = buildGeminiVocabList(CARDS);
  assert.equal(res.exportedCount, 1);
  assert.equal(res.excludedPrivateCount, 1);
  assert.equal(res.text.includes('靚女'), true);
  assert.equal(res.text.includes('秘密'), false);
});

test('buildJsonBackup fails closed by default and includes private cards only on explicit opt-in', () => {
  const store = createLocalStore(makeMemoryStorage());
  store.saveCards(CARDS, { now: NOW });
  store.saveSrs(
    {
      p1: createReviewRecord('p1', { state: 'mastered', legacyMastered: true, reps: 2 }),
      priv1: createReviewRecord('priv1', { state: 'mastered', legacyMastered: true, reps: 4 }),
    },
    { now: NOW },
  );

  const pub = buildJsonBackup(store, { now: NOW });
  assert.equal(pub.includesPrivate, false);
  assert.equal(pub.exportedCount, 1);
  assert.equal(pub.excludedPrivateCount, 1);
  assert.equal(pub.json.includes('priv1'), false);

  const full = buildJsonBackup(store, { includePrivate: true, now: NOW });
  assert.equal(full.includesPrivate, true);
  assert.equal(full.exportedCount, 2);
  assert.equal(full.excludedPrivateCount, 0);
  assert.equal(full.json.includes('priv1'), true);
});
