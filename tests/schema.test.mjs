import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  AUDIO_MODES,
  CARD_POS_TAGS,
  CARD_UNITS,
  SCHEMA_VERSION,
  createCard,
  normaliseAudioRef,
  normaliseTags,
} from '../src/schema/card.js';
import {
  extractNonPosLabels,
  inferCardUnit,
  normalisePosList,
  normaliseUnit,
} from '../src/schema/taxonomy.js';
import {
  TONE_MAP,
  extractContours,
  extractHanziChars,
  lintJyutping,
} from '../src/schema/tones.js';
import {
  isPublicCard,
  validateCard,
  validateCardsSnapshot,
} from '../src/schema/validate.js';

test('TONE_MAP encodes all six Chao pitch contours', () => {
  assert.deepEqual(
    Object.values(TONE_MAP).map((t) => t.code),
    ['55', '25', '33', '21', '23', '22'],
  );
  assert.equal(Object.isFrozen(TONE_MAP), true);
});

test('extractContours parses syllables and entering tones', () => {
  const result = extractContours('nei5 hou2 hang6 fuk1 / kick zyu6!');
  assert.deepEqual(
    result.map((r) => [r.syl, r.code, r.entering]),
    [
      ['nei5', '23', false],
      ['hou2', '25', false],
      ['hang6', '22', false],
      ['fuk1', '55', true],
      ['zyu6', '22', false],
    ],
  );
});

test('lintJyutping enforces LSHK oe/eo and tones 1–6 while allowing Konglish', () => {
  assert.equal(lintJyutping('geoi2 sau2! / m4 hou2 juk1!').valid, true);
  assert.equal(lintJyutping('kick zyu6').valid, true);
  assert.deepEqual(lintJyutping('kick zyu6').warnings, []);

  const euCheck = lintJyutping('nei5 ceui1 seui2!');
  assert.equal(euCheck.valid, false);
  assert.equal(euCheck.warnings.length, 2);

  const badTone = lintJyutping('nei5 si7');
  assert.equal(badTone.valid, false);
  assert.equal(badTone.warnings.length, 1);
  assert.match(badTone.warnings[0], /si7/);

  const noTone = lintJyutping('hello world');
  assert.equal(noTone.valid, false);
  assert.equal(noTone.warnings.length, 1);

  const empty = lintJyutping('   ');
  assert.equal(empty.valid, false);
  assert.deepEqual(empty.warnings, []);
});

test('extractHanziChars returns unique Traditional Hanzi in order', () => {
  assert.deepEqual(extractHanziChars('一碗 / 一杯 / 一份！'), ['一', '碗', '杯', '份']);
  assert.deepEqual(extractHanziChars('kick 住'), ['住']);
});

test('taxonomy helpers normalise English/Chinese POS aliases and infer unit granularity', () => {
  assert.deepEqual(CARD_UNITS, ['word', 'phrase', 'sentence']);
  assert.deepEqual(CARD_POS_TAGS, [
    'noun',
    'verb',
    'adjective',
    'adverb',
    'particle',
    'classifier',
    'pronoun',
    'interjection',
  ]);
  assert.deepEqual(
    normalisePosList('動詞, adj. / 量詞; measure word, 語氣詞, colloquial, verb'),
    ['verb', 'adjective', 'classifier', 'particle'],
  );
  assert.deepEqual(
    extractNonPosLabels('colloquial, adj, texting, 短語'),
    ['colloquial', 'texting'],
  );
  assert.equal(inferCardUnit('靚女'), 'word');
  assert.equal(inferCardUnit('滷肉飯'), 'word');
  assert.equal(inferCardUnit('冇問題'), 'word');
  assert.equal(inferCardUnit('唔洗客氣'), 'phrase');
  assert.equal(inferCardUnit('一碗 / 一杯'), 'phrase');
  assert.equal(inferCardUnit('你好幸福呀！'), 'sentence');
  assert.equal(inferCardUnit('我覺得實好玩'), 'sentence');
  assert.equal(inferCardUnit('好', { explicitHint: '短語' }), 'phrase');
  assert.equal(normaliseUnit('invalid', '靚女'), 'word');
  assert.equal(normaliseUnit('sentence', '靚女'), 'sentence');
});

test('createCard normalises defaults, taxonomy, tags, audioRef, and strokes', () => {
  const card = createCard(
    {
      hanzi: '食飯未呀？',
      jyutping: 'sik6 faan6 mei6 aa3?',
      meaning: 'Have you eaten yet?',
      pos: ['動詞', 'part', 'unknown'],
      tags: 'Everyday, Colloquial, everyday',
      audioRef: { mode: 'invalid-mode', rate: 9.0 },
    },
    { now: '2026-12-22T00:00:00Z' },
  );

  assert.equal(card.visibility, 'public');
  assert.equal(card.category, 'Custom');
  assert.equal(card.source, 'user');
  assert.equal(card.unit, 'sentence');
  assert.deepEqual(card.pos, ['verb', 'particle']);
  assert.deepEqual(card.tags, ['everyday', 'colloquial']);
  assert.deepEqual(card.audioRef, { mode: 'tts-zh-hk', rate: 1.5 });
  assert.deepEqual(card.strokes, { chars: ['食', '飯', '未', '呀'] });
  assert.equal(validateCard(card).ok, true);

  assert.equal(validateCard({ ...card, unit: 'chapter' }).ok, false);
  assert.equal(validateCard({ ...card, pos: ['verb', 'gerund'] }).ok, false);
  assert.equal(validateCard({ ...card, pos: 'verb' }).ok, false);

  assert.deepEqual(normaliseTags(['A', 'a', '  b  ']), ['a', 'b']);
  assert.deepEqual(normaliseAudioRef({ mode: AUDIO_MODES[1], rate: 0.2, url: ' https://x.test/a.mp3 ' }), {
    mode: 'external',
    rate: 0.5,
    url: 'https://x.test/a.mp3',
  });
});

test('isPublicCard fails closed on private, missing, or unknown visibility', () => {
  assert.equal(isPublicCard({ visibility: 'public' }), true);
  assert.equal(isPublicCard({ visibility: 'private' }), false);
  assert.equal(isPublicCard({ visibility: 'unlisted' }), false);
  assert.equal(isPublicCard({}), false);
  assert.equal(isPublicCard(null), false);
});

test('data/vocab-starter.json conforms strictly to schemaVersion 2 with explicit taxonomy', () => {
  const starterUrl = new URL('../data/vocab-starter.json', import.meta.url);
  const snapshot = JSON.parse(fs.readFileSync(starterUrl, 'utf8'));

  assert.equal(snapshot.schemaVersion, SCHEMA_VERSION);
  assert.equal(snapshot.cards.length, 24);
  assert.deepEqual(
    snapshot.cards.map((c) => c.id),
    Array.from({ length: 24 }, (_, i) => `p${i + 1}`),
  );

  const result = validateCardsSnapshot(snapshot);
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.deepEqual(result.warnings, []);

  for (const card of snapshot.cards) {
    assert.equal(card.visibility, 'public', `${card.id} must be public`);
    assert.equal(card.source, 'starter', `${card.id} must be starter`);
    assert.ok(CARD_UNITS.includes(card.unit), `${card.id} missing valid unit`);
    assert.ok(Array.isArray(card.pos) && card.pos.length > 0, `${card.id} missing pos`);
    assert.deepEqual(card.strokes.chars, extractHanziChars(card.hanzi), `${card.id} strokes mismatch`);
  }
});
