import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getLessonPatterns,
  hasLessonPatterns,
  listAllLessonPatterns,
} from '../src/plugins/lessonPatterns.js';
import {
  extractPairingTarget,
  extractSingleHanzi,
  findCommonPairings,
  formatPairingCue,
  isCleanJyutping,
  renderPairingsShelf,
} from '../src/plugins/pairings.js';
import { createDefaultPrefs } from '../src/schema/review.js';
import { lintJyutping } from '../src/schema/tones.js';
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

test('extractSingleHanzi, extractPairingTarget, and isCleanJyutping filter targets cleanly', () => {
  assert.equal(extractSingleHanzi('唔'), '唔');
  assert.equal(extractSingleHanzi('個 (cl.)'), '個');
  assert.equal(extractSingleHanzi('唔好'), '');
  assert.equal(extractSingleHanzi('hello'), '');
  assert.equal(extractPairingTarget('需要'), '需要');
  assert.equal(extractPairingTarget('可以'), '可以');
  assert.equal(extractPairingTarget('茶餐廳'), '');
  assert.equal(hasLessonPatterns('需要'), true);
  assert.equal(isCleanJyutping('m4 hou2'), true);
  assert.equal(isCleanJyutping('*lei5'), false);
  assert.equal(isCleanJyutping(''), false);
});

test('every synthesized lesson pattern passes strict LSHK Jyutping lint and has glosses', () => {
  const all = listAllLessonPatterns();
  assert.ok(all.length >= 120);
  for (const pat of all) {
    assert.ok(pat.hanzi.length >= 2, `short pattern hanzi: ${pat.hanzi}`);
    assert.ok(pat.meaning.trim().length > 0, `empty meaning for ${pat.hanzi}`);
    assert.equal(pat.unit, 'phrase');
    assert.equal(pat.isLessonPattern, true);
    const lint = lintJyutping(pat.jyutping);
    assert.deepEqual(lint.warnings, [], `Jyutping lint failed for ${pat.hanzi} (${pat.jyutping}): ${lint.warnings.join('; ')}`);
  }
  assert.ok(getLessonPatterns('呢', { rootJyutping: 'ne1' })[0].jyutping.includes('ne1'));

  for (const ch of ['一', '二', '兩', '第']) {
    assert.equal(hasLessonPatterns(ch), true, `expected lesson patterns for ${ch}`);
  }
  assert.ok(getLessonPatterns('兩').some((p) => p.hanzi === '兩個'));
  assert.ok(getLessonPatterns('二').some((p) => p.hanzi === '第二'));
  const ordinalHanzi = getLessonPatterns('第').map((p) => p.hanzi);
  assert.ok(ordinalHanzi.includes('第一'));
  assert.ok(ordinalHanzi.includes('第二'));
  assert.ok(ordinalHanzi.includes('第三'));
  assert.equal(hasLessonPatterns('色'), true);
  assert.equal(hasLessonPatterns('形'), true);
  assert.ok(getLessonPatterns('色').some((p) => p.hanzi === '紅色'));
  assert.ok(getLessonPatterns('形').some((p) => p.hanzi === '圓形'));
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
  const m4Pairings = await findCommonPairings('唔', {
    rootJyutping: 'm4',
    frequency,
    dictionary,
    deckCards,
    limit: 5,
    includeLessonPatterns: false,
  });
  assert.deepEqual(m4Pairings.map((p) => p.hanzi), ['唔係', '唔好', '唔使']);
  assert.equal(m4Pairings[0].inDeck, true);
  assert.equal(m4Pairings[0].deckCardId, 'c_m4hai6');
  assert.equal(m4Pairings[1].inDeck, false);
  assert.equal(formatPairingCue(m4Pairings), 'e.g. 唔係 · 唔好 · 唔使');

  const go3Pairings = await findCommonPairings('個', {
    rootJyutping: 'go3',
    frequency,
    dictionary,
    deckCards: [],
    limit: 5,
    includeLessonPatterns: false,
  });
  assert.deepEqual(go3Pairings.map((p) => p.hanzi), ['一個', '邊個', '呢個', '嗰個']);
  assert.equal(go3Pairings.some((p) => p.hanzi === '哩個'), false);
});

test('findCommonPairings surfaces reading-matched any-position hits and lesson patterns', async () => {
  const seenPreferred = [];
  const dictionary = {
    findCompoundsForChar: async (ch, opts = {}) => {
      seenPreferred.push({ ch, preferred: opts.preferredCharJyutping });
      if (ch === '嘅') {
        return [
          { id: 'cc-canto:你嘅:nei5 ge3', source: 'cc-canto', hanzi: '你嘅', jyutping: 'nei5 ge3', meaning: 'your', unit: 'word' },
          { id: 'cc-canto:我嘅:ngo5 ge3', source: 'cc-canto', hanzi: '我嘅', jyutping: 'ngo5 ge3', meaning: 'my', unit: 'word' },
          { id: 'cc-canto:咁啱嘅:gam2 ngaam1 koi3', source: 'cc-canto', hanzi: '咁啱嘅', jyutping: 'gam2 ngaam1 koi3', meaning: 'coincidence', unit: 'phrase' },
          { id: 'cc-canto:嘅話:ge3 waa6', source: 'cc-canto', hanzi: '嘅話', jyutping: 'ge3 waa6', meaning: 'if', unit: 'word' },
        ];
      }
      return [];
    },
  };

  const ge3 = await findCommonPairings('嘅', { rootJyutping: 'ge3', dictionary, limit: 6 });
  assert.deepEqual(seenPreferred[0], { ch: '嘅', preferred: 'ge3' });
  assert.deepEqual(ge3.slice(0, 3).map((p) => p.hanzi), ['我嘅', '你嘅', '佢嘅']);
  assert.equal(ge3[0].isLesson, false); // matched dictionary entry
  assert.equal(ge3[0].lessonRole, 'Possessive');
  assert.equal(ge3[2].isLesson, true); // synthesized when missing from dict
  assert.equal(ge3.some((p) => p.hanzi === '嘅話'), true);
  assert.equal(ge3.some((p) => p.hanzi === '咁啱嘅'), false);

  const ge3DictOnly = await findCommonPairings('嘅', {
    rootJyutping: 'ge3',
    dictionary,
    limit: 6,
    includeLessonPatterns: false,
  });
  assert.equal(ge3DictOnly[ge3DictOnly.length - 1].hanzi, '咁啱嘅');

  const jau5 = await findCommonPairings('有', { rootJyutping: 'jau5', limit: 6 });
  assert.deepEqual(jau5.map((p) => p.hanzi), ['我有', '你有', '佢哋有', '有冇']);
  assert.equal(jau5[0].meaning, 'I have');
  assert.equal(jau5[2].meaning, 'they have');
  assert.equal(jau5[3].lessonRole, 'Question');

  const jiu3 = await findCommonPairings('要', { rootJyutping: 'jiu3', limit: 6 });
  assert.ok(jiu3.some((p) => p.hanzi === '我要'));
  assert.ok(jiu3.some((p) => p.hanzi === '你要'));
  assert.ok(jiu3.some((p) => p.hanzi === '唔要'));
  assert.ok(jiu3.some((p) => p.hanzi === '要唔要'));

  const ngo5 = await findCommonPairings('我', { rootJyutping: 'ngo5', limit: 7 });
  assert.ok(ngo5.some((p) => p.hanzi === '我有'));
  assert.ok(ngo5.some((p) => p.hanzi === '我要'));
  assert.ok(ngo5.some((p) => p.hanzi === '我係'));
  assert.ok(ngo5.some((p) => p.hanzi === '我嘅'));

  const seoi1Jiu3 = await findCommonPairings('需要', { rootJyutping: 'seoi1 jiu3', limit: 4 });
  assert.deepEqual(seoi1Jiu3.map((p) => p.hanzi), ['我需要', '你需要', '佢哋需要', '唔需要']);
});

test('renderPairingsShelf renders XSS-safe nodes with lessonRole pills, speak, and + Add', () => {
  const doc = makeMockDoc();
  const shelf = renderPairingsShelf(
    [
      { hanzi: '唔係', jyutping: 'm4 hai6', meaning: 'is not <script>', rank: 29, inDeck: true, lessonRole: 'Negative', isLesson: false },
      { hanzi: '我有', jyutping: 'ngo5 jau5', meaning: 'I have', rank: null, inDeck: false, lessonRole: 'Statement', isLesson: true },
    ],
    { rootChar: '唔', hkAudioReady: true, doc },
  );
  const head = findNodes(shelf, (n) => n.className?.includes('pairing-cue'));
  assert.equal(head[0].textContent, 'Common pairings & patterns for 唔');
  const lessonPills = findNodes(shelf, (n) => n.className === 'tag-pill pill-lesson');
  assert.deepEqual(lessonPills.map((n) => n.textContent), ['Negative', 'Statement']);
  const speakBtns = findNodes(shelf, (n) => n.dataset?.pairingAction === 'speak');
  const addBtns = findNodes(shelf, (n) => n.dataset?.pairingAction === 'add');
  const badges = findNodes(shelf, (n) => n.className === 'badge ok');
  assert.equal(speakBtns.length, 2);
  assert.equal(addBtns.length, 1);
  assert.equal(badges.length, 1);
  assert.equal(badges[0].textContent, 'In deck');
});

test('state manages pairingsNext pref, queuePairings, and honest provenance on addPairingCard', () => {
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
  assert.equal(added.source, 'dictionary');
  assert.ok(added.tags.includes('core-101-150'));
  assert.ok(added.tags.includes('compound'));
  assert.equal(added.provenance.upstream, 'cc-canto');

  const lessonAdded = app.addPairingCard(
    { hanzi: '我有', jyutping: 'ngo5 jau5', meaning: 'I have', unit: 'phrase', notes: 'Lesson pattern', source: 'user', isLessonPattern: true },
    { category: 'Core 500' },
  );
  assert.equal(lessonAdded.source, 'user');
  assert.equal(lessonAdded.provenance, undefined);
  assert.ok(lessonAdded.tags.includes('lesson-pattern'));
  assert.ok(lessonAdded.tags.includes('compound'));

  // Re-adding existing pairing returns same card without duplicating.
  const dup = app.addPairingCard({ hanzi: '唔好', jyutping: 'm4 hou2', meaning: "don't" });
  assert.equal(dup.id, added.id);
  assert.equal(app.getState().cards.length, 3);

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
