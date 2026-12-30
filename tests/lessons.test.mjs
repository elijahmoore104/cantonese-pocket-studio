import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LESSONS,
  LESSON_UNITS,
  getLessonById,
  listAllLessonSentences,
} from '../src/data/lessons.js';
import {
  buildGuidedLessonSession,
  buildPracticeLessonSession,
  computeLessonSummary,
  evaluateExerciseAnswer,
} from '../src/plugins/lessonEngine.js';
import { createWordMasteryScheduler } from '../src/plugins/wordMastery.js';
import { createCard } from '../src/schema/card.js';
import { lintJyutping } from '../src/schema/tones.js';
import { createLocalStore } from '../src/storage/localStore.js';
import { mountLessonsView } from '../src/ui/lessonsView.js';
import { createAppState } from '../src/ui/state.js';

const T0 = '2026-12-23T10:00:00.000Z';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function makeSeededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test('every lesson vocab item, sentence, and token passes strict LSHK Jyutping lint and aligns cleanly', () => {
  assert.equal(LESSON_UNITS.length, 4);
  assert.equal(LESSONS.length, 13);
  const allSents = listAllLessonSentences();
  assert.equal(allSents.length, 78);

  for (const unit of LESSON_UNITS) {
    for (const lessonId of unit.lessonIds) {
      const lesson = getLessonById(lessonId);
      assert.ok(lesson, `missing lesson ${lessonId} referenced by ${unit.id}`);
      assert.equal(lesson.unitId, unit.id, `${lessonId} unitId mismatch`);
    }
  }

  for (const lesson of LESSONS) {
    assert.equal(lesson.vocab.length, 5, `${lesson.id} should have 5 vocab words`);
    assert.equal(lesson.sentences.length, 6, `${lesson.id} should have 6 sentences`);
    for (const w of lesson.vocab) {
      const lint = lintJyutping(w.jyutping);
      assert.deepEqual(lint.warnings, [], `vocab ${w.hanzi} (${w.jyutping}): ${lint.warnings.join('; ')}`);
    }
    for (const s of lesson.sentences) {
      const sLint = lintJyutping(s.jyutping);
      assert.deepEqual(sLint.warnings, [], `sent ${s.id} (${s.jyutping}): ${sLint.warnings.join('; ')}`);
      assert.ok(s.blankIndex >= 0 && s.blankIndex < s.tokens.length, `bad blankIndex in ${s.id}`);
      const joined = s.tokens.map((t) => t.hanzi).join('');
      const cleanHanzi = (s.hanzi.match(/\p{Script=Han}/gu) || []).join('');
      assert.equal(joined, cleanHanzi, `token mismatch in ${s.id}: ${joined} !== ${cleanHanzi}`);
      for (const t of s.tokens) {
        const tLint = lintJyutping(t.jyutping);
        assert.deepEqual(tLint.warnings, [], `token ${t.hanzi} (${t.jyutping}) in ${s.id}: ${tLint.warnings.join('; ')}`);
      }
    }
  }
});

test('buildGuidedLessonSession generates valid audio-blank and audio-build drills for all lessons', () => {
  for (const lesson of LESSONS) {
    const session = buildGuidedLessonSession(lesson, { rng: makeSeededRng(7) });
    assert.equal(session.totalUnique, 8, `${lesson.id} should build 8 exercises`);
    const blanks = session.exercises.filter((e) => e.type === 'audio-blank');
    const builds = session.exercises.filter((e) => e.type === 'audio-build');
    assert.equal(blanks.length, 5, `${lesson.id} blanks`);
    assert.equal(builds.length, 3, `${lesson.id} builds`);

    for (const ex of blanks) {
      assert.equal(ex.choices.length, 4);
      assert.equal(new Set(ex.choices.map((c) => c.hanzi)).size, 4);
      assert.ok(ex.choices.some((c) => c.hanzi === ex.answer.hanzi));
      assert.equal(evaluateExerciseAnswer(ex, ex.answer).correct, true);
      assert.equal(evaluateExerciseAnswer(ex, { hanzi: '__wrong__' }).correct, false);
    }
    for (const ex of builds) {
      assert.ok(ex.bank.length >= ex.tokens.length + 2);
      assert.equal(evaluateExerciseAnswer(ex, ex.tokens).correct, true);
      assert.equal(evaluateExerciseAnswer(ex, [...ex.tokens].reverse()).correct, false);
    }
  }
});

test('buildPracticeLessonSession uses curriculum, lessonPatterns, deck phrases, and universal fallback cleanly', () => {
  const scheduler = createWordMasteryScheduler();
  const cards = [
    createCard({ id: 'c1', hanzi: '要', jyutping: 'jiu3', meaning: 'to want' }, { now: T0 }),
    createCard({ id: 'c2', hanzi: '需要', jyutping: 'seoi1 jiu3', meaning: 'to need' }, { now: T0 }),
    createCard({ id: 'c3', hanzi: '茶餐廳', jyutping: 'caa4 caan1 teng1', meaning: 'HK cafe' }, { now: T0 }),
    createCard({ id: 'c4', hanzi: '凍檸茶', jyutping: 'dung3 ling4 caa4', meaning: 'iced lemon tea' }, { now: T0 }),
    createCard({ id: 'c5', hanzi: '我去茶餐廳食飯', jyutping: 'ngo5 heoi3 caa4 caan1 teng1 sik6 faan6', meaning: 'I go to the HK cafe to eat', unit: 'sentence' }, { now: T0 }),
  ];
  const srsRecords = {};
  for (const c of cards.slice(0, 4)) {
    srsRecords[c.id] = scheduler.markLearned(scheduler.createRecord(c.id), T0);
  }

  const session = buildPracticeLessonSession({
    cards,
    srsRecords,
    recentCardIds: [],
    scheduler,
    now: T0,
    count: 4,
    rng: makeSeededRng(11),
  });
  assert.equal(session.exercises.length, 4);
  const targets = session.exercises.map((e) => e.targetHanzi);
  assert.ok(targets.includes('要'));
  assert.ok(targets.includes('需要'));
  assert.ok(targets.includes('茶餐廳'));
  assert.ok(targets.includes('凍檸茶'));

  // Per-word cap never repeats a target more than twice in one session.
  for (const t of new Set(targets)) {
    assert.ok(targets.filter((x) => x === t).length <= 2);
  }
  const fallback = session.exercises.find((e) => e.targetHanzi === '凍檸茶');
  assert.ok(fallback.choices.length === 4);
});

test('computeLessonSummary scores accuracy, perfect bonus, and stars accurately', () => {
  const perfect = computeLessonSummary({ totalUnique: 8, firstTryCorrect: 8, maxCombo: 8, totalXpEarned: 80 });
  assert.equal(perfect.accuracy, 100);
  assert.equal(perfect.perfectBonus, 20);
  assert.equal(perfect.xpTotal, 100);
  assert.equal(perfect.stars, 3);

  const mid = computeLessonSummary({ totalUnique: 8, firstTryCorrect: 6, maxCombo: 3, totalXpEarned: 60 });
  assert.equal(mid.accuracy, 75);
  assert.equal(mid.perfectBonus, 0);
  assert.equal(mid.stars, 2);

  const low = computeLessonSummary({ totalUnique: 8, firstTryCorrect: 4, maxCombo: 2, totalXpEarned: 40 });
  assert.equal(low.accuracy, 50);
  assert.equal(low.stars, 1);
});

test('end-to-end state syncs lesson words to deck + Vocab, scores attempts, and persists XP/streak', () => {
  const store = createLocalStore(makeMemoryStorage());
  const existing = createCard({ id: 'p_ngoh', hanzi: '我', jyutping: 'ngo5', meaning: 'I; me', source: 'starter' }, { now: T0 });
  const app = createAppState({
    store,
    starterCards: [existing],
    plugins: { srs: createWordMasteryScheduler() },
  });

  const lesson = getLessonById('u1-l1');
  const ensured = app.ensureLessonWordsInDeck(lesson.vocab, { lessonTag: lesson.tag, category: 'Core 500', nowIso: T0 });
  assert.equal(ensured.addedCount, 4); // 我 already existed
  assert.equal(app.getState().cards.length, 5);
  assert.equal(app.getLearnedCount(), 5);
  const ngoh = app.getState().cards.find((c) => c.hanzi === '我');
  assert.ok(ngoh.tags.includes('lesson-1-1'));

  // Re-running does not duplicate existing cards.
  const secondEnsure = app.ensureLessonWordsInDeck(lesson.vocab, { lessonTag: lesson.tag, category: 'Core 500', nowIso: T0 });
  assert.equal(secondEnsure.addedCount, 0);
  assert.equal(app.getState().cards.length, 5);

  // Unassisted vs assisted vs miss scoring.
  const haai = app.getState().cards.find((c) => c.hanzi === '係');
  const unassisted = app.recordLessonAttempt(haai.id, { correct: true, mode: 'audio-blank', assisted: false }, '2026-12-24T10:00:00.000Z');
  assert.equal(unassisted.delta, 15);
  const missed = app.recordLessonAttempt(haai.id, { correct: false, mode: 'audio-blank', assisted: false }, '2026-12-25T10:00:00.000Z');
  assert.equal(missed.delta, -14);

  const nei = app.getState().cards.find((c) => c.hanzi === '你');
  const assisted = app.recordLessonAttempt(nei.id, { correct: true, mode: 'audio-blank', assisted: true }, '2026-12-24T10:00:00.000Z');
  assert.equal(assisted.delta, 11);

  const lp = app.completeLessonSession({
    lessonId: 'u1-l1',
    xpEarned: 100,
    accuracy: 100,
    stars: 3,
    drilledCardIds: [ngoh.id, haai.id],
  }, T0);
  assert.equal(lp.totalXp, 100);
  assert.equal(lp.todayXp, 100);
  assert.equal(lp.dailyStreak, 1);
  assert.equal(lp.completedLessons['u1-l1'].bestStars, 3);
  assert.deepEqual(lp.recentCardIds, [ngoh.id, haai.id]);
});

test('Unit 3 and Unit 4 lessons include tips/notes, sync notes only to new cards, and render warm-up rules safely', () => {
  const tipsLessonIds = ['u3-l1', 'u3-l2', 'u3-l3', 'u3-l4', 'u4-l1', 'u4-l2', 'u4-l3'];
  for (const id of tipsLessonIds) {
    const lesson = getLessonById(id);
    assert.ok(lesson, `missing ${id}`);
    assert.ok(Array.isArray(lesson.tips) && lesson.tips.length >= 3, `${id} should have >= 3 tips`);
    const targetSet = new Set(lesson.sentences.map((s) => s.targetHanzi));
    for (const w of lesson.vocab) {
      assert.ok(typeof w.notes === 'string' && w.notes.trim().length > 0, `${id} vocab ${w.hanzi} missing notes`);
      assert.ok(targetSet.has(w.hanzi), `${id} vocab ${w.hanzi} not targeted by any sentence`);
    }
  }

  const store = createLocalStore(makeMemoryStorage());
  const existingThree = createCard({
    id: 'c_three',
    hanzi: '三個',
    jyutping: 'saam1 go3',
    meaning: 'three items',
    notes: 'My custom note',
    source: 'user',
  }, { now: T0 });
  const app = createAppState({
    store,
    starterCards: [existingThree],
    plugins: { srs: createWordMasteryScheduler() },
  });

  const l3 = getLessonById('u3-l3');
  const ensured = app.ensureLessonWordsInDeck(l3.vocab, { lessonTag: l3.tag, category: 'Core 500', nowIso: T0 });
  assert.equal(ensured.addedCount, 4);

  const oneCard = app.getState().cards.find((c) => c.hanzi === '一個');
  const twoCard = app.getState().cards.find((c) => c.hanzi === '兩個');
  const threeCard = app.getState().cards.find((c) => c.hanzi === '三個');
  assert.ok(oneCard.notes.includes('呢個'));
  assert.ok(twoCard.notes.includes('兩 loeng5'));
  assert.equal(threeCard.notes, 'My custom note');

  function makeMockNode(tag) {
    const listeners = new Map();
    return {
      tag,
      className: '',
      type: '',
      textContent: '',
      title: '',
      disabled: false,
      style: {},
      children: [],
      append(...nodes) {
        for (const n of nodes) {
          if (n) this.children.push(n);
        }
      },
      replaceChildren(...nodes) {
        this.children = nodes.filter(Boolean);
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      click() {
        for (const fn of listeners.get('click') || []) fn({ target: this });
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
    getElementById: (id) => (id === 'studyPanel-lessons' ? panel : null),
    createElement: makeMockNode,
    createTextNode: (text) => ({ tag: '#text', textContent: String(text), children: [] }),
  };

  try {
    const view = mountLessonsView({
      app,
      plugins: {},
      audio: { speak: () => false },
    });
    view.render(app.getState());

    const l3Card = findNodes(panel, (n) =>
      n.className.includes('lesson-path-card')
      && findNodes(n, (c) => c.textContent === 'Counting Things & Ordering').length > 0,
    )[0];
    assert.ok(l3Card, 'should render Counting Things & Ordering card in path');
    const startBtn = findNodes(l3Card, (n) => n.tag === 'button')[0];
    assert.ok(startBtn);
    startBtn.click();

    const tipsBox = findNodes(panel, (n) => n.className.includes('lesson-tips-box'))[0];
    assert.ok(tipsBox, 'warm-up should render .lesson-tips-box');
    const tipItems = findNodes(tipsBox, (n) => n.tag === 'li');
    assert.equal(tipItems.length, 3);

    const noteEls = findNodes(panel, (n) => n.className.includes('lesson-vocab-note'));
    assert.equal(noteEls.length, 5);
    assert.ok(noteEls.some((el) => el.textContent.includes('兩 loeng5')));
    assert.ok(noteEls.some((el) => el.textContent.includes('呢個')));
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
