import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { cleanSpeechText, selectHkVoice } from '../src/audio/ttsHk.js';
import { createCard } from '../src/schema/card.js';
import { CARD_TEMPLATES, escapeHtml, getPrimaryTerm } from '../src/templates/registry.js';
import { evaluateSpecs, renderBrowseCard, renderTextSpecs } from '../src/templates/renderer.js';
import { APP_CACHE_NAME, APP_VERSION } from '../src/version.js';

const NOW = '2026-12-22T11:00:00Z';

function makeMockDoc() {
  function createNode(tag) {
    return {
      tag,
      className: '',
      type: '',
      textContent: '',
      title: '',
      href: '',
      target: '',
      rel: '',
      style: {},
      dataset: {},
      children: [],
      append(...nodes) {
        for (const n of nodes) {
          if (!n) continue;
          if (n.isFragment) this.children.push(...n.children);
          else this.children.push(n);
        }
      },
    };
  }
  return {
    createElement: createNode,
    createTextNode: (text) => ({ tag: '#text', textContent: String(text), children: [] }),
    createDocumentFragment: () => ({
      isFragment: true,
      children: [],
      append(...nodes) {
        for (const n of nodes) {
          if (!n) continue;
          if (n.isFragment) this.children.push(...n.children);
          else this.children.push(n);
        }
      },
    }),
  };
}

function findNodes(root, pred, out = []) {
  if (!root) return out;
  if (pred(root)) out.push(root);
  for (const child of root.children || []) findNodes(child, pred, out);
  return out;
}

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

test('renderBrowseCard collapsed footer shows updated hint and gates compact Strokes button', () => {
  const card = createCard(
    { id: 'c1', hanzi: '靚女', jyutping: 'leng3 neoi2', meaning: 'Pretty girl' },
    { now: NOW },
  );

  const withStrokes = renderBrowseCard(
    card,
    { isExpanded: false, plugins: { strokes: { enabled: true } } },
    makeMockDoc(),
  );
  const hintBtns = findNodes(withStrokes, (n) => n.dataset?.action === 'expand' && n.textContent.includes('strokes'));
  const strokeBtns = findNodes(withStrokes, (n) => n.dataset?.action === 'strokePad');
  assert.equal(hintBtns.length, 1);
  assert.equal(hintBtns[0].textContent, 'Tap for strokes, notes & links ▾');
  assert.equal(strokeBtns.length, 1);
  assert.equal(strokeBtns[0].textContent, 'Strokes');

  const withoutStrokes = renderBrowseCard(
    card,
    { isExpanded: false, plugins: { strokes: { enabled: false } } },
    makeMockDoc(),
  );
  assert.equal(findNodes(withoutStrokes, (n) => n.dataset?.action === 'strokePad').length, 0);
});

test('src/version.js matches sw.js APP_CACHE', () => {
  const swText = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const match = swText.match(/const\s+APP_CACHE\s*=\s*['"]([^'"]+)['"]/);
  assert.ok(match, 'APP_CACHE constant missing in sw.js');
  assert.equal(match[1], APP_CACHE_NAME);
  assert.equal(APP_CACHE_NAME, `canto-studio-shell-v${APP_VERSION}`);
});
