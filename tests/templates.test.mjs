import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanSpeechText, selectHkVoice } from '../src/audio/ttsHk.js';
import { createCard } from '../src/schema/card.js';
import { CARD_TEMPLATES, escapeHtml, getPrimaryTerm } from '../src/templates/registry.js';
import { evaluateSpecs, renderTextSpecs } from '../src/templates/renderer.js';

const NOW = '2026-12-22T11:00:00Z';

test('escapeHtml and getPrimaryTerm handle special characters and separators', () => {
  assert.equal(escapeHtml('<script>"x" & \'y\'</script>'), '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;');
  assert.equal(getPrimaryTerm('舉手！ / 唔好郁！'), '舉手');
  assert.equal(getPrimaryTerm('我等緊呀…'), '我等緊呀');
  assert.equal(getPrimaryTerm('靚女'), '靚女');
});

test('renderTextSpecs respects template reordering, hiding, and HTML escaping', () => {
  const card = createCard(
    {
      id: 't1',
      hanzi: '靚女',
      jyutping: 'leng3 neoi2',
      meaning: 'Pretty <girl>',
      literal: '',
      notes: 'Keep "safe" & clear',
    },
    { now: NOW },
  );

  const reordered = renderTextSpecs(
    [
      { field: 'meaning', as: 'ankiBold' },
      { field: 'literal', as: 'ankiSmallLabeled', label: 'Literal' },
      { field: 'notes', as: 'ankiSmallNote' },
    ],
    card,
  );
  assert.equal(
    reordered,
    '<div style="margin-top:6px"><b>Pretty &lt;girl&gt;</b></div><div style="font-size:0.85em;margin-top:4px">Keep &quot;safe&quot; &amp; clear</div>',
  );

  const specs = evaluateSpecs(CARD_TEMPLATES.browseCompact.header, { ...card, visibility: 'private' }, { isMastered: true });
  assert.deepEqual(
    specs.map((s) => s.as),
    ['heading', 'privateBadge', 'masteredBadge'],
  );
  const publicSpecs = evaluateSpecs(CARD_TEMPLATES.browseCompact.header, card, { isMastered: false });
  assert.deepEqual(
    publicSpecs.map((s) => s.as),
    ['heading'],
  );
});

test('selectHkVoice enforces strict zh-HK lock and never picks Mandarin', () => {
  assert.equal(
    selectHkVoice([
      { lang: 'en-AU', name: 'English Australia' },
      { lang: 'zh-CN', name: 'Mandarin China' },
      { lang: 'zh-TW', name: 'Chinese Taiwan' },
      { lang: 'cmn-Hans-CN', name: 'Putonghua' },
    ]),
    null,
  );

  const hk = selectHkVoice([
    { lang: 'zh-CN', name: 'Chinese (Hong Kong) Fake Mandarin' },
    { lang: 'yue-Hant-HK', name: 'Cantonese' },
    { lang: 'zh-HK', name: 'HK Voice' },
  ]);
  assert.equal(hk.name, 'HK Voice');

  const yueOnly = selectHkVoice([{ lang: 'yue-HK', name: 'Yue Voice' }]);
  assert.equal(yueOnly.name, 'Yue Voice');

  const nameMatch = selectHkVoice([{ lang: 'zh', name: 'Hong Kong Cantonese' }]);
  assert.equal(nameMatch.name, 'Hong Kong Cantonese');
});

test('cleanSpeechText strips parentheticals and normalises separators', () => {
  assert.equal(cleanSpeechText('你好 (casual) / 唔該…'), '你好， 唔該，');
});
