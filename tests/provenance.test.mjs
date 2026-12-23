import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAnkiTsv } from '../src/exporters/ankiTsv.js';
import { enrichRawEntryToCardDraft } from '../src/plugins/dictStore.js';
import { createCard } from '../src/schema/card.js';
import {
  buildDictionaryProvenance,
  formatProvenanceSummary,
  normaliseProvenance,
  reconcileProvenance,
} from '../src/schema/provenance.js';
import { validateCard } from '../src/schema/validate.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { renderBrowseCard } from '../src/templates/renderer.js';
import { createAppState } from '../src/ui/state.js';

const NOW = '2026-12-23T07:30:00Z';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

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

function collectText(node) {
  if (!node) return '';
  if (node.tag === '#text') return node.textContent;
  return (node.children || []).length
    ? node.children.map(collectText).join('')
    : node.textContent || '';
}

test('normaliseProvenance resolves audited upstream defaults, strips unsafe URLs, and partitions fields', () => {
  assert.equal(normaliseProvenance(null), null);
  assert.equal(normaliseProvenance([]), null);
  assert.equal(normaliseProvenance({ upstream: '   ' }), null);

  const cc = normaliseProvenance({
    upstream: 'CC-Canto',
    upstreamId: 'cc-canto:食飯:sik6 faan6',
    upstreamUrl: 'javascript:alert(1)',
    importedFields: ['hanzi', 'jyutping', 'meaning', 'bogus'],
    editedFields: ['meaning', 'notes'],
    addedFields: ['notes', 'hanzi', 'phonetic'],
  });
  assert.deepEqual(cc, {
    upstream: 'cc-canto',
    upstreamLabel: 'CC-Canto',
    upstreamId: 'cc-canto:食飯:sik6 faan6',
    licence: 'CC BY-SA 3.0',
    upstreamUrl: 'https://cantonese.org/about.html',
    importedFields: ['hanzi', 'jyutping', 'meaning'],
    editedFields: ['meaning'],
    addedFields: ['phonetic', 'notes'],
  });
  assert.equal(
    formatProvenanceSummary(cc),
    'Base: CC-Canto (CC BY-SA 3.0) · Edited: meaning · Added: phonetic, notes',
  );

  const whk = normaliseProvenance({
    upstream: 'words-hk',
    importedFields: ['hanzi', 'jyutping', 'meaning', 'unit', 'pos'],
  });
  assert.equal(whk.upstreamLabel, 'Words.hk (粵典)');
  assert.equal(whk.licence, 'Non-Commercial Open Data 1.0');
  assert.equal(whk.upstreamUrl, 'https://words.hk/base/hoifong/');

  const custom = buildDictionaryProvenance(
    { hanzi: '好味', jyutping: 'hou2 mei6' },
    { hanzi: '好味', jyutping: 'hou2 mei6', meaning: '', unit: 'word', pos: [] },
  );
  assert.equal(custom.upstream, 'custom');
  assert.equal(custom.upstreamLabel, 'Local dictionary');
  assert.equal(custom.licence, 'Local import');
  assert.equal(custom.upstreamUrl, '');
  assert.equal(custom.upstreamId, 'custom:好味:hou2 mei6');
  assert.deepEqual(custom.importedFields, ['hanzi', 'jyutping', 'unit']);
});

test('createCard omits provenance on plain cards and validateCard checks provenance shape', () => {
  const plain = createCard(
    { id: 'c1', hanzi: '靚女', jyutping: 'leng3 neoi2', meaning: 'Pretty girl' },
    { now: NOW },
  );
  assert.equal('provenance' in plain, false);
  assert.equal(validateCard(plain).ok, true);

  const valid = createCard(
    {
      id: 'c2',
      hanzi: '食飯',
      jyutping: 'sik6 faan6',
      meaning: 'eat a meal',
      source: 'dictionary',
      provenance: {
        upstream: 'cc-canto',
        importedFields: ['hanzi', 'jyutping', 'meaning'],
        editedFields: [],
        addedFields: ['phonetic'],
      },
    },
    { now: NOW },
  );
  assert.equal(validateCard(valid).ok, true);
  assert.equal(validateCard({ ...plain, provenance: 'cc-canto' }).ok, false);
  assert.equal(validateCard({ ...plain, provenance: { upstream: '', importedFields: [], editedFields: [], addedFields: [] } }).ok, false);
  assert.equal(
    validateCard({
      ...plain,
      provenance: { upstream: 'cc-canto', importedFields: ['unknownField'], editedFields: [], addedFields: [] },
    }).ok,
    false,
  );
});

test('enrich -> save -> edit lifecycle reconciles imported, edited, and added fields accurately', () => {
  const store = createLocalStore(makeMemoryStorage());
  const app = createAppState({ store, starterCards: [] });

  const draft = enrichRawEntryToCardDraft(
    {
      id: 'cc-canto:凍檸茶:dung3 ning4 caa4',
      source: 'cc-canto',
      hanzi: '凍檸茶',
      jyutping: 'dung3 ning4 caa4',
      meaning: 'iced lemon tea',
      unit: 'word',
      pos: ['noun'],
    },
    { now: NOW },
  );
  assert.deepEqual(draft.provenance.importedFields, ['hanzi', 'jyutping', 'meaning', 'unit', 'pos']);
  assert.deepEqual(draft.provenance.editedFields, []);
  assert.deepEqual(draft.provenance.addedFields, []);

  app.startAddFromDraft(draft);
  const saved = app.saveCard({
    hanzi: '  凍檸茶  ',
    jyutping: 'dung3 ning4 caa4',
    meaning: 'iced lemon tea (cha chaan teng)',
    phonetic: 'doong ling chah',
    literal: 'cold lemon tea',
    notes: 'Order siu2 tim4 for less sweet',
    category: 'Food',
    unit: 'word',
    pos: ['noun'],
    visibility: 'public',
    tags: '',
  });
  assert.deepEqual(saved.provenance.importedFields, ['hanzi', 'jyutping', 'meaning', 'unit', 'pos']);
  assert.deepEqual(saved.provenance.editedFields, ['meaning']);
  assert.deepEqual(saved.provenance.addedFields, ['phonetic', 'literal', 'notes']);

  app.startEdit(saved.id);
  const edited = app.saveCard({
    hanzi: '凍檸茶',
    jyutping: 'dung3 ning2 caa4',
    meaning: 'iced lemon tea (cha chaan teng)',
    phonetic: 'doong ling chah',
    literal: '',
    notes: 'Order siu2 tim4 for less sweet',
    category: 'Food',
    unit: 'word',
    pos: ['noun'],
    visibility: 'public',
    tags: 'hk, drinks',
  });
  assert.deepEqual(edited.provenance.editedFields, ['jyutping', 'meaning']);
  assert.deepEqual(edited.provenance.addedFields, ['phonetic', 'notes', 'tags']);

  // Pure helper keeps editedFields sticky even if value is unchanged on a later edit.
  const unchanged = reconcileProvenance(edited.provenance, edited, edited);
  assert.deepEqual(unchanged.editedFields, ['jyutping', 'meaning']);
  assert.deepEqual(unchanged.addedFields, ['phonetic', 'notes', 'tags']);
});

test('localStore JSON backup round-trips provenance and still excludes private dictionary cards by default', () => {
  const sourceStore = createLocalStore(makeMemoryStorage());
  const pubCard = createCard(
    {
      id: 'd1',
      hanzi: '茶餐廳',
      jyutping: 'caa4 caan1 teng1',
      meaning: 'Hong Kong cafe',
      source: 'dictionary',
      visibility: 'public',
      provenance: {
        upstream: 'words-hk',
        upstreamId: 'whk:茶餐廳',
        importedFields: ['hanzi', 'jyutping', 'meaning'],
        editedFields: ['meaning'],
        addedFields: ['phonetic'],
      },
    },
    { now: NOW },
  );
  const privCard = createCard(
    {
      id: 'd2',
      hanzi: '秘密',
      jyutping: 'bei3 mat6',
      meaning: 'secret',
      source: 'dictionary',
      visibility: 'private',
      provenance: {
        upstream: 'cc-canto',
        importedFields: ['hanzi', 'jyutping', 'meaning'],
        editedFields: [],
        addedFields: ['notes'],
      },
    },
    { now: NOW },
  );
  sourceStore.saveCards([pubCard, privCard], { now: NOW });

  const pubBundle = sourceStore.exportBundle({ now: NOW });
  assert.deepEqual(pubBundle.cards.map((c) => c.id), ['d1']);
  assert.deepEqual(pubBundle.cards[0].provenance, pubCard.provenance);

  const fullBundle = sourceStore.exportBundle({ includePrivate: true, now: NOW });
  const targetStore = createLocalStore(makeMemoryStorage());
  targetStore.importBundle(JSON.stringify(fullBundle), { now: NOW });
  const restored = targetStore.loadCards().cards;
  assert.deepEqual(restored[0].provenance, pubCard.provenance);
  assert.deepEqual(restored[1].provenance, privCard.provenance);
});

test('renderBrowseCard renders XSS-safe provenanceNote and Anki TSV emits src: tag', () => {
  const enriched = createCard(
    {
      id: 'e1',
      hanzi: '食飯',
      jyutping: 'sik6 faan6',
      meaning: 'eat a meal',
      category: 'Food',
      unit: 'word',
      pos: ['verb'],
      tags: ['daily'],
      source: 'dictionary',
      provenance: {
        upstream: 'cc-canto',
        upstreamLabel: 'CC-Canto <script>',
        upstreamUrl: 'https://cantonese.org/about.html',
        importedFields: ['hanzi', 'jyutping', 'meaning', 'unit', 'pos'],
        editedFields: ['meaning'],
        addedFields: ['phonetic', 'literal'],
      },
    },
    { now: NOW },
  );
  const plain = createCard(
    {
      id: 'p1',
      hanzi: '靚女',
      jyutping: 'leng3 neoi2',
      meaning: 'Pretty girl',
      category: 'Custom',
      unit: 'word',
      pos: ['noun'],
    },
    { now: NOW },
  );

  const expandedEnriched = renderBrowseCard(enriched, { isExpanded: true }, makeMockDoc());
  const provNodes = findNodes(expandedEnriched, (n) => n.className?.includes('provenance-note'));
  assert.equal(provNodes.length, 1);
  assert.equal(
    collectText(provNodes[0]),
    'Base: CC-Canto <script> (CC BY-SA 3.0) · Edited: meaning · Added: phonetic, literal',
  );
  const links = findNodes(provNodes[0], (n) => n.tag === 'a');
  assert.equal(links.length, 1);
  assert.equal(links[0].href, 'https://cantonese.org/about.html');
  assert.equal(links[0].rel, 'noopener');

  const expandedPlain = renderBrowseCard(plain, { isExpanded: true }, makeMockDoc());
  assert.equal(findNodes(expandedPlain, (n) => n.className?.includes('provenance-note')).length, 0);

  const exported = buildAnkiTsv([enriched, plain]);
  const lines = exported.tsv.split('\n');
  assert.equal(lines[3].endsWith('\tFood word verb daily src:cc-canto'), true);
  assert.equal(lines[4].endsWith('\tCustom word noun'), true);
});
