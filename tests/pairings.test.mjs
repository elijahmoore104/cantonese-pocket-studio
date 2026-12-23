import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractSingleHanzi,
  findCommonPairings,
  formatPairingCue,
  isCleanJyutping,
  renderPairingsShelf,
} from '../src/plugins/pairings.js';
import { createDefaultPrefs } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { createAppState } from '../src/ui/state.js';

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
      style: {},
      dataset: {},
      children: [],
      append(...nodes) {
        for (const n of nodes) {
          if (n) this.children.push(n);
        }
      },
    };
  }
  return {
    createElement: createNode,
    createTextNode: (text) => ({ tag: '#text', textContent: String(text), children: [] }),
  };
}

function findNodes(root, pred, out = []) {
  if (!root) return out;
  if (pred(root)) out.push(root);
  for (const child of root.children || []) findNodes(child, pred, out);
  return out;
}

test('extractSingleHanzi and isCleanJyutping filter multi-char and unvalidated readings', () => {
  assert.equal(extractSingleHanzi('唔'), '唔');
  assert.equal(extractSingleHanzi('個 (cl.)'), '個');
  assert.equal(extractSingleHanzi('唔好'), '');
  assert.equal(extractSingleHanzi('hello'), '');
  assert.equal(isCleanJyutping('m4 hou2'), true);
  assert.equal(isCleanJyutping('*lei5'), false);
  assert.equal(isCleanJyutping(''), false);
});

test('findCommonPairings combines deck, frequency, and dictionary compounds, skipping * readings', async () => {
  const ranked = [
    { word: '唔係', rank: 29, jyutping: 'm4 hai6', meaning: 'is not' },
    { word: '唔好', rank: 102, jyutping: 'm4 hou2', meaning: "don't" },
    { word: '唔使', rank: 186, jyutping: 'm4 sai2', meaning: 'no need' },
    { word: '哩個', rank: 150, jyutping: '*lei5', meaning: 'this one' },
    { word: '一個', rank: 38, jyutping: 'jat1 go3', meaning: 'one' },
    { word: '邊個', rank: 163, jyutping: 'bin1 go3', meaning: 'who' },
  ];
  const rankMap = new Map(ranked.map((r) => [r.word, r.rank]));
  const frequency = {
    getRankedEntries: () => ranked,
    getRank: (w) => rankMap.get(w) ?? null,
    scoreEntry: (e) => ({ rank: rankMap.get(e.hanzi) ?? null }),
  };
  const dictionary = {
    joinRankedWords: async (rows) => ({
      rows: rows.map((r) => ({
        rank: r.rank,
        word: r.word,
        entry: { id: `cifu:${r.word}`, source: 'cifu', hanzi: r.word, jyutping: r.jyutping, meaning: r.meaning, unit: 'word' },
      })),
    }),
    findCompoundsForChar: async (ch) => (ch === '個'
      ? [
          { id: 'cc-canto:嗰個:go2 go3', source: 'cc-canto', hanzi: '嗰個', jyutping: 'go2 go3', meaning: 'that one', unit: 'word' },
          { id: 'cc-canto:呢個:ni1 go3', source: 'cc-canto', hanzi: '呢個', jyutping: 'ni1 go3', meaning: 'this one', unit: 'word' },
        ]
      : []),
  };

  const deckCards = [{ id: 'c_m4hai6', hanzi: '唔係', jyutping: 'm4 hai6', meaning: 'is not' }];
  const m4Pairings = await findCommonPairings('唔', { frequency, dictionary, deckCards, limit: 5 });
  assert.deepEqual(m4Pairings.map((p) => p.hanzi), ['唔係', '唔好', '唔使']);
  assert.equal(m4Pairings[0].inDeck, true);
  assert.equal(m4Pairings[0].deckCardId, 'c_m4hai6');
  assert.equal(m4Pairings[1].inDeck, false);
  assert.equal(formatPairingCue(m4Pairings), 'e.g. 唔係 · 唔好 · 唔使');

  const go3Pairings = await findCommonPairings('個', { frequency, dictionary, deckCards: [], limit: 5 });
  assert.deepEqual(go3Pairings.map((p) => p.hanzi), ['一個', '邊個', '呢個', '嗰個']);
  assert.equal(go3Pairings.some((p) => p.hanzi === '哩個'), false);
});

test('renderPairingsShelf renders XSS-safe nodes with speak and + Add attributes', () => {
  const doc = makeMockDoc();
  const shelf = renderPairingsShelf(
    [
      { hanzi: '唔係', jyutping: 'm4 hai6', meaning: 'is not <script>', rank: 29, inDeck: true },
      { hanzi: '唔好', jyutping: 'm4 hou2', meaning: "don't", rank: 102, inDeck: false },
    ],
    { rootChar: '唔', hkAudioReady: true, doc },
  );
  const speakBtns = findNodes(shelf, (n) => n.dataset?.pairingAction === 'speak');
  const addBtns = findNodes(shelf, (n) => n.dataset?.pairingAction === 'add');
  const badges = findNodes(shelf, (n) => n.className === 'badge ok');
  assert.equal(speakBtns.length, 2);
  assert.equal(addBtns.length, 1);
  assert.equal(badges.length, 1);
  assert.equal(badges[0].textContent, 'In deck');
});

test('state manages pairingsNext pref, queuePairings, consume on rate/skip, and addPairingCard deduplication', () => {
  assert.equal(createDefaultPrefs({}).pairingsNext, true);
  assert.equal(createDefaultPrefs({ pairingsNext: false }).pairingsNext, false);

  const store = createLocalStore(makeMemoryStorage());
  const app = createAppState({
    store,
    starterCards: [
      { id: 'c_m4', hanzi: '唔', jyutping: 'm4', meaning: 'not', category: 'Core 500', visibility: 'public', source: 'dictionary', examples: [], tags: [], audioRef: { mode: 'tts-zh-hk', rate: 0.88 }, strokes: { chars: ['唔'] }, createdAt: '2026-12-23T00:00:00Z', updatedAt: '2026-12-23T00:00:00Z' },
    ],
    plugins: {
      frequency: { scoreCard: () => ({ rank: 102 }) },
    },
  });

  assert.equal(app.getState().prefs.pairingsNext, true);
  app.togglePairingsNext();
  assert.equal(app.getState().prefs.pairingsNext, false);
  assert.equal(store.loadPrefs().pairingsNext, false);
  app.togglePairingsNext();
  assert.equal(app.getState().prefs.pairingsNext, true);

  const added = app.addPairingCard(
    { id: 'cc-canto:唔好:m4 hou2', source: 'cc-canto', hanzi: '唔好', jyutping: 'm4 hou2', meaning: "don't", unit: 'word' },
    { category: 'Core 500' },
  );
  assert.equal(added.hanzi, '唔好');
  assert.ok(added.tags.includes('core-101-150'));
  assert.ok(added.tags.includes('compound'));
  assert.equal(added.provenance.upstream, 'cc-canto');

  // Re-adding existing pairing returns same card without duplicating.
  const dup = app.addPairingCard({ hanzi: '唔好', jyutping: 'm4 hou2', meaning: "don't" });
  assert.equal(dup.id, added.id);
  assert.equal(app.getState().cards.length, 2);

  app.queuePairings([
    { cardId: added.id, fromHanzi: '唔' },
    { cardId: added.id, fromHanzi: '唔' },
  ]);
  assert.equal(app.getState().queuedPairingIds.length, 1);
  app.rateQuiz(added.id, 3, 2);
  assert.equal(app.getState().queuedPairingIds.length, 0);

  app.queuePairings([{ cardId: added.id, fromHanzi: '唔' }]);
  app.skipQuiz(2, added.id);
  assert.equal(app.getState().queuedPairingIds.length, 0);
});
