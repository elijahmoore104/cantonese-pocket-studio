import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeJournalWords,
  buildJournalAiPrompt,
  markJournalGrammar,
} from '../src/plugins/journalMarker.js';
import { createWordMasteryScheduler } from '../src/plugins/wordMastery.js';
import { createCard } from '../src/schema/card.js';
import {
  createDefaultJournalSnapshot,
  getJournalStreak,
  removeJournalEntry,
  upsertJournalEntry,
} from '../src/schema/journal.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { mountJournalView } from '../src/ui/journalView.js';
import { createAppState } from '../src/ui/state.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('getJournalStreak tracks empty, today, consecutive days, same-day multiples, atRisk, gaps, and deletions', () => {
  const empty = getJournalStreak([], '2026-12-30T10:00:00.000Z');
  assert.equal(empty.current, 0);
  assert.equal(empty.longest, 0);
  assert.equal(empty.wroteToday, false);
  assert.equal(empty.atRisk, false);
  assert.equal(empty.recentDays.length, 14);
  assert.equal(empty.recentDays[13].isToday, true);

  let snap = createDefaultJournalSnapshot();
  snap = upsertJournalEntry(snap, { text: '第一日', dateKey: '2026-12-28' }, '2026-12-28T09:00:00.000Z').snapshot;
  snap = upsertJournalEntry(snap, { text: '第二日', dateKey: '2026-12-29' }, '2026-12-29T09:00:00.000Z').snapshot;
  // Yesterday only -> streak at risk for today.
  const atRisk = getJournalStreak(snap, '2026-12-30T08:00:00.000Z');
  assert.equal(atRisk.current, 2);
  assert.equal(atRisk.longest, 2);
  assert.equal(atRisk.wroteToday, false);
  assert.equal(atRisk.atRisk, true);

  // Two entries on the same day still count as 1 day in streak (3 consecutive days total).
  const today1 = upsertJournalEntry(snap, { text: '今日早上', dateKey: '2026-12-30' }, '2026-12-30T09:00:00.000Z');
  snap = upsertJournalEntry(today1.snapshot, { text: '今日晚上', dateKey: '2026-12-30' }, '2026-12-30T20:00:00.000Z').snapshot;
  const active = getJournalStreak(snap, '2026-12-30T21:00:00.000Z');
  assert.equal(active.current, 3);
  assert.equal(active.longest, 3);
  assert.equal(active.totalDays, 3);
  assert.equal(active.totalEntries, 4);
  assert.equal(active.wroteToday, true);
  assert.equal(active.atRisk, false);

  // Two-day gap resets current to 0 while keeping longest = 3.
  const broken = getJournalStreak(snap, '2027-01-02T09:00:00.000Z');
  assert.equal(broken.current, 0);
  assert.equal(broken.longest, 3);
  assert.equal(broken.atRisk, false);

  // Deleting an earlier day recalculates streak cleanly.
  const midEntry = snap.entries.find((e) => e.dateKey === '2026-12-29');
  snap = removeJournalEntry(snap, midEntry.id, '2026-12-30T22:00:00.000Z');
  const afterDel = getJournalStreak(snap, '2026-12-30T22:00:00.000Z');
  assert.equal(afterDel.current, 1);
  assert.equal(afterDel.longest, 1);
});

test('markJournalGrammar catches HK fixes/tips/Jyutping, respects false-positive exclusions, and praises authentic HK markers', () => {
  const res = markJournalGrammar('我買了二個第兩次唔有東西不是沒有吃了飯的書是他neui2');
  const rules = new Set(res.issues.map((i) => i.ruleId));
  assert.ok(rules.has('two-before-classifier'));
  assert.ok(rules.has('ordinal-two'));
  assert.ok(rules.has('neg-have'));
  assert.ok(rules.has('written-thing'));
  assert.ok(rules.has('written-not-be'));
  assert.ok(rules.has('written-not-have'));
  assert.ok(rules.has('written-aspect-le'));
  assert.ok(rules.has('written-de'));
  assert.ok(rules.has('written-be'));
  assert.ok(rules.has('written-pronoun-3'));
  assert.ok(res.issues.some((i) => i.match === '二個' && i.applyReplacement === '兩個'));
  assert.ok(res.issues.some((i) => i.match === '第兩' && i.applyReplacement === '第二'));
  assert.ok(res.issues.some((i) => i.match === '唔有' && i.applyReplacement === '冇'));
  assert.ok(res.issues.some((i) => i.match === '沒有' && i.applyReplacement === '冇'));
  assert.ok(res.issues.some((i) => i.match === '不是' && i.applyReplacement === '唔係'));
  assert.ok(res.issues.some((i) => i.match === '吃了' && i.applyReplacement === '食咗' || i.match === '吃' && i.applyReplacement === '食'));
  assert.ok(res.issues.some((i) => i.severity === 'jyutping' && i.match === 'neui2'));

  // Verify non-LSHK "eu" spelling triggers Jyutping lint warning while standard LSHK "eo" passes.
  const badJp = markJournalGrammar('呢個字係 ceui1 seoi2 neoi2');
  assert.equal(badJp.jyutpingCount, 1);
  assert.equal(badJp.issues[0].match, 'ceui1');

  // Verify exclusions: 十二個, 二十二個, 的士, 目的, 是但, 但是, 他們 (not double-flagged as 他), 好吃 (not double-flagged as 吃).
  const safe = markJournalGrammar('我搭的士買十二個同二十二個，是但啦，但是目的好清楚，係呀，我哋買咗兩個好味嘅嘢！');
  assert.equal(safe.issues.length, 0, `unexpected issues: ${JSON.stringify(safe.issues)}`);
  assert.ok(safe.praises.includes('係'));
  assert.ok(safe.praises.includes('咗'));
  assert.ok(safe.praises.includes('兩個'));
  assert.ok(safe.praises.includes('呀'));

  const noDouble = markJournalGrammar('他們好吃');
  assert.deepEqual(noDouble.issues.map((i) => i.match), ['他們', '好吃']);
});

test('analyzeJournalWords classifies in-deck, lesson/dict/cifu known, and manual words cleanly', async () => {
  const deckCard = createCard({ id: 'c_red', hanzi: '紅色', jyutping: 'hung4 sik1', meaning: 'red' }, { now: '2026-12-30T10:00:00Z' });
  const dictionary = {
    async joinRankedWords(rows) {
      return {
        rows: rows.map((r) => {
          if (r.word === '波蘿包' || r.word === '菠蘿包') {
            return {
              rank: 0,
              word: r.word,
              matchedFrom: 'dictionary',
              entry: { id: 'cc-canto:菠蘿包', source: 'cc-canto', hanzi: r.word, jyutping: 'bo1 lo4 baau1', meaning: 'pineapple bun', unit: 'word' },
            };
          }
          return { rank: 0, word: r.word, matchedFrom: 'unmatched', entry: null };
        }),
      };
    },
  };
  const frequency = {
    getRankedEntries: () => [{ word: '菠蘿包', rank: 400 }],
    getEntry: (w) => (w === '飲茶' ? { rank: 180, word: '飲茶', jyutping: 'jam2 caa4', meaning: 'go for dim sum' } : null),
  };

  const result = await analyzeJournalWords('紅色圓形菠蘿包燶', {
    cards: [deckCard],
    frequency,
    dictionary,
    getWordMastery: () => ({ learned: true, score: 42 }),
  });

  const byHz = new Map(result.tokens.map((t) => [t.hanzi, t]));
  assert.equal(byHz.get('紅色').status, 'in-deck');
  assert.equal(byHz.get('紅色').mastery.score, 42);
  assert.equal(byHz.get('圓形').status, 'known');
  assert.equal(byHz.get('圓形').source, 'lesson');
  assert.equal(byHz.get('菠蘿包').status, 'known');
  assert.equal(byHz.get('菠蘿包').source, 'dictionary');
  assert.equal(byHz.get('燶').status, 'manual');
  assert.equal(result.inDeckCount, 1);
  assert.equal(result.knownNewCount, 2);
  assert.equal(result.manualCount, 1);
});

test('buildJournalAiPrompt includes entry text, English intent, and paste-ready format', () => {
  const prompt = buildJournalAiPrompt({ text: '今日我買咗兩個包', englishIntent: 'I bought two buns today' });
  assert.ok(prompt.includes('今日我買咗兩個包'));
  assert.ok(prompt.includes('I bought two buns today'));
  assert.ok(prompt.includes('Traditional | Jyutping | Meaning | Literal | Note'));
});

test('localStore and appState persist journal, log unified activity, capture words, and fail closed on public backup', () => {
  const rawStorage = makeMemoryStorage();
  const store = createLocalStore(rawStorage);
  const app = createAppState({
    store,
    starterCards: [createCard({ id: 'p_hi', hanzi: '你好', jyutping: 'nei5 hou2', meaning: 'hello', source: 'starter' })],
    plugins: { srs: createWordMasteryScheduler() },
  });

  const saved = app.saveJournalEntry(
    { text: '今日買咗紅色菠蘿包', englishIntent: 'Bought a red pineapple bun', markerSummary: { fixCount: 0, tipCount: 0, wordCount: 4 } },
    '2026-12-30T10:00:00.000Z',
  );
  assert.equal(saved.isNew, true);
  assert.equal(saved.streak.current, 1);
  assert.equal(app.getState().lessonProgress.todayXp, 15);
  assert.equal(app.getState().lessonProgress.dailyActivity['2026-12-30'].drills, 1);

  app.saveJournalAiFeedback(saved.entry.id, '好自然！', '2026-12-30T10:05:00.000Z');
  assert.equal(app.getState().journal.entries[0].aiFeedback, '好自然！');

  const added = app.addJournalWordCard(
    { hanzi: '菠蘿包', jyutping: 'bo1 lo4 baau1', meaning: 'pineapple bun', unit: 'word', source: 'user' },
    { nowIso: '2026-12-30T10:06:00.000Z' },
  );
  assert.equal(added.added, true);
  assert.ok(added.card.tags.includes('journal'));
  assert.equal(app.getLearnedCount(), 1);
  assert.equal(app.getState().journal.wordsAddedCount, 1);

  // Deduplication does not double-count wordsAddedCount.
  const dup = app.addJournalWordCard({ hanzi: '菠蘿包', jyutping: 'bo1 lo4 baau1', meaning: 'pineapple bun' });
  assert.equal(dup.added, false);
  assert.equal(app.getState().journal.wordsAddedCount, 1);

  // Public backup omits journal (fail-closed privacy boundary); private opt-in includes it.
  const pubBundle = store.exportBundle({ includePrivate: false });
  assert.equal('journal' in pubBundle, false);
  const privBundle = store.exportBundle({ includePrivate: true });
  assert.equal(privBundle.journal.entries.length, 1);
  assert.equal(privBundle.journal.entries[0].aiFeedback, '好自然！');

  // Reloading into a fresh store and importing private bundle restores journal state.
  const store2 = createLocalStore(makeMemoryStorage());
  const app2 = createAppState({ store: store2, starterCards: [] });
  assert.equal(app2.getState().journal.entries.length, 0);
  app2.importJson(JSON.stringify(privBundle));
  assert.equal(app2.getState().journal.entries.length, 1);
  assert.equal(app2.getState().journal.wordsAddedCount, 1);
});

test('mountJournalView renders streak card, marks draft safely, displays issues/words, and adds word', async () => {
  function makeMockNode(tag) {
    const classes = new Set();
    const listeners = new Map();
    return {
      tag,
      id: '',
      type: '',
      textContent: '',
      value: '',
      rows: 0,
      placeholder: '',
      title: '',
      disabled: false,
      style: {},
      attrs: {},
      children: [],
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, force) => {
          if (force === undefined) {
            if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          } else if (force) classes.add(c);
          else classes.delete(c);
        },
      },
      set className(val) {
        classes.clear();
        for (const c of String(val ?? '').split(/\s+/).filter(Boolean)) classes.add(c);
      },
      get className() {
        return Array.from(classes).join(' ');
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      emit(type) {
        for (const fn of listeners.get(type) || []) fn({ target: this });
      },
      append(...nodes) {
        for (const n of nodes) {
          if (n) this.children.push(n);
        }
      },
      replaceChildren(...nodes) {
        this.children = nodes.filter(Boolean);
      },
    };
  }

  function findNodes(root, pred, out = []) {
    if (!root) return out;
    if (pred(root)) out.push(root);
    for (const child of root.children || []) findNodes(child, pred, out);
    return out;
  }

  const panel = makeMockNode('div');
  const prevDoc = globalThis.document;
  globalThis.document = {
    getElementById: (id) => (id === 'studyPanel-journal' ? panel : null),
    createElement: makeMockNode,
    createTextNode: (text) => ({ tag: '#text', textContent: String(text), children: [] }),
  };

  try {
    const store = createLocalStore(makeMemoryStorage());
    const app = createAppState({
      store,
      starterCards: [],
      plugins: { srs: createWordMasteryScheduler() },
    });
    const view = mountJournalView({
      app,
      plugins: {
        frequency: {
          getRankedEntries: () => [{ word: '菠蘿包', rank: 400 }],
          getEntry: () => null,
        },
        dictionary: {
          async joinRankedWords(rows) {
            return {
              rows: rows.map((r) => (r.word === '菠蘿包'
                ? {
                    rank: 400,
                    word: '菠蘿包',
                    matchedFrom: 'dictionary',
                    entry: { id: 'cc:bun', source: 'cc-canto', hanzi: '菠蘿包', jyutping: 'bo1 lo4 baau1', meaning: 'pineapple bun', unit: 'word' },
                  }
                : { rank: 0, word: r.word, matchedFrom: 'unmatched', entry: null })),
            };
          },
        },
      },
      audio: { speak: () => false },
    });

    view.render(app.getState());
    assert.ok(findNodes(panel, (n) => n.textContent === 'Journal streak').length === 1);

    const textarea = findNodes(panel, (n) => n.id === 'journalTextInput')[0];
    assert.ok(textarea);
    textarea.value = '我買了二個紅色菠蘿包';
    textarea.emit('input');

    await view.runMarker(textarea.value);
    const fixRows = findNodes(panel, (n) => n.className.includes('journal-issue-fix'));
    const tipRows = findNodes(panel, (n) => n.className.includes('journal-issue-tip'));
    assert.ok(fixRows.length >= 1, 'should render Fix row for 二個');
    assert.ok(tipRows.length >= 1, 'should render HK Tip row for 買了');

    const redRow = findNodes(panel, (n) =>
      n.className.includes('journal-word-row')
      && findNodes(n, (c) => c.textContent === '紅色').length > 0,
    )[0];
    assert.ok(redRow, 'should display 紅色 word row');
    const addBtn = findNodes(redRow, (n) => n.tag === 'button' && n.textContent === '+ Add')[0];
    assert.ok(addBtn, 'should render + Add button for known lesson word 紅色');
    addBtn.emit('click');
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.ok(app.getState().cards.some((c) => c.hanzi === '紅色'));
    assert.equal(app.getState().journal.wordsAddedCount, 1);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
