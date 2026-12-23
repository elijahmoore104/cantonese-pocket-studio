import assert from 'node:assert/strict';
import test from 'node:test';
import { createCard } from '../src/schema/card.js';
import {
  CORE_GLOSS_OVERRIDES,
  cleanDictionaryGloss,
  formatCardGloss,
} from '../src/schema/gloss.js';
import { CARD_TEMPLATES } from '../src/templates/registry.js';
import { renderBrowseCard, renderFlashcardFace, renderTextSpecs } from '../src/templates/renderer.js';

const NOW = '2026-12-23T00:00:00Z';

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

test('CORE_GLOSS_OVERRIDES simplifies noisy Top 100 CC-Canto and Cifu glosses while preserving raw text', () => {
  assert.ok(Object.keys(CORE_GLOSS_OVERRIDES).length >= 50);

  const cases = [
    ['係', 'hai6', 'to be / to connect / to relate to / to tie up', 'to be; yes'],
    ['都', 'dou1', '(noun) 1. city; 2. capital / all / both / also', 'also; too; all; both'],
    ['去', 'heoi3', '(adjective) passed away / to go', 'to go'],
    ['啲', 'di1', "one's belonging / some / a few / a disco", 'some; a bit (plural classifier)'],
    ['唔', 'm4', "oh (expression of agreement) / not / don't", "not; don't"],
    ['冇', 'mou5', '(adverb) 1. no; 2. nothing / Mandarin equivalent: 没有méiyǒu [没有]', 'not have; there is no; none'],
    ['嘢', 'je5', 'thing / stuff / heroin', 'thing; stuff'],
    ['話', 'waa6', '(verb) in charge / to say / to speak', 'to say; to speak; words'],
    ['喇', 'laa3', "(phonetic), such as in 'lama' / final particle", 'final particle (now / change of state)'],
    ['就', 'zou6', 'at once / right away / only / just / then / even if / to approach', 'then; right away; simply'],
    ['個', 'go3', 'CL:個[go] / individual / general classifier', 'general measure word (e.g. one, this one)'],
    ['嘅', 'ge3', "possessive particle / (of) / Mandarin equivalent: 的de [的]", 'possessive / descriptive particle (’s / of)'],
    ['呢', 'ni1', '(determiner) 1. this; 2. these; (slang) level', 'this'],
    ['呢', 'ne1', '(particle) used at the end of a question', 'what about…?; question particle'],
  ];

  for (const [hanzi, jyutping, rawMeaning, expected] of cases) {
    const card = createCard({
      id: `d_${hanzi}_${jyutping}`,
      hanzi,
      jyutping,
      meaning: rawMeaning,
      source: 'dictionary',
    }, { now: NOW });
    const gloss = formatCardGloss(card);
    assert.equal(gloss.primary, expected, `${hanzi} (${jyutping})`);
    assert.equal(gloss.full, rawMeaning);
    assert.equal(gloss.isSimplified, true);
  }

  // Reading override key 咁 falls through cleanly for unknown reading.
  assert.equal(cleanDictionaryGloss('(Cantonese) very / so', { hanzi: '咁', jyutping: 'gam1' }), 'very; so');
  assert.equal(cleanDictionaryGloss('(Cantonese) very / so', { hanzi: '咁', jyutping: 'gam3' }), 'so; such (degree)');
});

test('cleanDictionaryGloss strips Mandarin, CL/M, surnames, archaic/off-topic noise, and caps cleanly', () => {
  assert.equal(
    cleanDictionaryGloss(
      'Mandarin equivalent: 他tā [他] / (Cantonese) a person / CL:個[go] / M: 种zhǒng [种] / see also 乜嘢miēyě [乜嘢] / a surname',
    ),
    'a person',
  );
  assert.equal(
    cleanDictionaryGloss(
      '(verb) 1. to borrow; 2. to lend / courtesy or style name traditionally given to males aged 20 in dynastic China / variant of 借 / (phonetic) lama / heroin / a disco',
    ),
    'to borrow; to lend',
  );
  const longText = cleanDictionaryGloss(
    'a very long everyday expression describing something delightfully unexpected / another completely distinct meaning that goes on and on / third meaning / fourth meaning',
    { maxLen: 60 },
  );
  assert.ok(longText.length <= 60);
  assert.ok(longText.endsWith('…'));
  assert.ok(!longText.endsWith(' …'));

  // Preserves plain English words before bracketed text when not Hanzi/Pinyin.
  assert.equal(cleanDictionaryGloss('word [measure word] / phrase'), 'word; phrase');
});

test('formatCardGloss leaves user, starter, gemini, and meaning-edited dictionary cards untouched', () => {
  const raw = 'Mandarin equivalent: 他tā [他] / custom personal note';
  for (const source of ['user', 'starter', 'gemini']) {
    const card = createCard({ id: `s_${source}`, hanzi: '去', jyutping: 'heoi3', meaning: raw, source }, { now: NOW });
    assert.deepEqual(formatCardGloss(card), { primary: raw, full: raw, isSimplified: false });
  }

  const editedDict = createCard({
    id: 'd_edit',
    hanzi: '去',
    jyutping: 'heoi3',
    meaning: 'my own go gloss',
    source: 'dictionary',
    provenance: {
      upstream: 'cc-canto',
      importedFields: ['hanzi', 'jyutping', 'meaning'],
      editedFields: ['meaning'],
      addedFields: [],
    },
  }, { now: NOW });
  assert.deepEqual(formatCardGloss(editedDict), {
    primary: 'my own go gloss',
    full: 'my own go gloss',
    isSimplified: false,
  });
});

test('renderBrowseCard and renderFlashcardFace show primary gloss and XSS-safe full-gloss details only when simplified', () => {
  const raw = '(adjective) passed away / to go / <script>alert(1)</script>';
  const dictCard = createCard({
    id: 'c_go',
    hanzi: '去',
    jyutping: 'heoi3',
    meaning: raw,
    source: 'dictionary',
  }, { now: NOW });

  const doc = makeMockDoc();
  const collapsed = renderBrowseCard(dictCard, { isExpanded: false }, doc);
  assert.ok(findNodes(collapsed, (n) => n.textContent === 'to go').length === 1);
  assert.equal(findNodes(collapsed, (n) => n.tag === 'details' && n.className === 'full-gloss').length, 0);

  const expanded = renderBrowseCard(dictCard, { isExpanded: true }, doc);
  const details = findNodes(expanded, (n) => n.tag === 'details' && n.className === 'full-gloss');
  assert.equal(details.length, 1);
  assert.equal(findNodes(details[0], (n) => n.tag === 'summary')[0].textContent, 'Full dictionary gloss');
  assert.equal(findNodes(details[0], (n) => n.className?.includes('full-gloss-body'))[0].textContent, raw);

  const backFace = renderFlashcardFace(
    [...CARD_TEMPLATES.flashcardBack.revealForHanziFront, ...CARD_TEMPLATES.flashcardBack.meta],
    dictCard,
    {},
    doc,
  );
  assert.equal(findNodes(backFace, (n) => n.className === 'text-base font-semibold')[0].textContent, 'to go');
  assert.equal(findNodes(backFace, (n) => n.tag === 'details' && n.className === 'full-gloss').length, 1);

  const anki = renderTextSpecs(CARD_TEMPLATES.ankiTsv.back, dictCard);
  assert.ok(anki.includes('<b>to go</b>'));
  assert.ok(!anki.includes('<script>'));

  const plainCard = createCard({
    id: 'c_plain',
    hanzi: '去',
    jyutping: 'heoi3',
    meaning: 'head over there',
    source: 'user',
  }, { now: NOW });
  const plainExpanded = renderBrowseCard(plainCard, { isExpanded: true }, doc);
  assert.equal(findNodes(plainExpanded, (n) => n.tag === 'details' && n.className === 'full-gloss').length, 0);
});
