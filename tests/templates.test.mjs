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

test('expanded templates gate external links for sentence cards and render safe component-word links', () => {
  const sentenceCard = createCard(
    {
      id: 's1',
      hanzi: '你好幸福呀！',
      jyutping: 'nei5 hou2 hang6 fuk1 aa3!',
      meaning: 'You are so blessed!',
      unit: 'sentence',
      pos: ['adjective', 'particle'],
    },
    { now: NOW },
  );
  const phraseCard = createCard(
    {
      id: 'ph1',
      hanzi: '唔洗客氣',
      jyutping: 'm4 sai2 haak3 hei3',
      meaning: 'You are welcome',
      unit: 'phrase',
      pos: ['verb'],
    },
    { now: NOW },
  );
  const wordCard = createCard(
    {
      id: 'w1',
      hanzi: '靚女',
      jyutping: 'leng3 neoi2',
      meaning: 'Pretty girl',
      unit: 'word',
      pos: ['noun'],
    },
    { now: NOW },
  );

  const sentenceActions = evaluateSpecs(CARD_TEMPLATES.browseExpanded.actions, sentenceCard, {});
  assert.equal(sentenceActions.some((a) => a.action === 'wordsHk' || a.action === 'cantoDict'), false);

  const phraseActions = evaluateSpecs(CARD_TEMPLATES.browseExpanded.actions, phraseCard, {});
  assert.equal(phraseActions.filter((a) => a.action === 'wordsHk' || a.action === 'cantoDict').length, 2);

  const wordActions = evaluateSpecs(CARD_TEMPLATES.browseExpanded.actions, wordCard, {});
  assert.equal(wordActions.filter((a) => a.action === 'wordsHk' || a.action === 'cantoDict').length, 2);

  const expandedSentence = renderBrowseCard(
    sentenceCard,
    { isExpanded: true, dictReady: true, plugins: { strokes: { enabled: true } } },
    makeMockDoc(),
  );
  const wordLinks = findNodes(expandedSentence, (n) => n.dataset?.action === 'lookupWord');
  assert.deepEqual(wordLinks.map((n) => n.dataset.term), ['你好', '幸福', '呀']);
  assert.equal(wordLinks[0].href, `https://words.hk/zidin/${encodeURIComponent('你好')}`);

  const unitPills = findNodes(expandedSentence, (n) => n.className?.includes('pill-unit'));
  assert.equal(unitPills.length, 1);
  assert.equal(unitPills[0].textContent, 'Sentence');
});

test('nav helper maps primary tabs, Resources sub-tabs, More sub-tabs, and unknown values cleanly', async () => {
  const {
    MORE_SUBTABS,
    PRIMARY_TABS,
    RESOURCE_SUBTABS,
    STUDY_SUBTABS,
    resolveActiveNavTab,
    resolveResourceSubtab,
    resolveStudySubtab,
  } = await import('../src/ui/nav.js');
  assert.deepEqual(PRIMARY_TABS, ['browse', 'quiz', 'dict', 'resources', 'more']);
  assert.deepEqual(MORE_SUBTABS, ['prompt']);
  assert.deepEqual(RESOURCE_SUBTABS, ['tones', 'learn', 'credits']);
  assert.deepEqual(STUDY_SUBTABS, ['lessons', 'flashcards', 'vocab', 'journal']);
  assert.equal(resolveActiveNavTab('browse'), 'browse');
  assert.equal(resolveActiveNavTab('quiz'), 'quiz');
  assert.equal(resolveActiveNavTab('study'), 'quiz');
  assert.equal(resolveActiveNavTab('lessons'), 'quiz');
  assert.equal(resolveActiveNavTab('flashcards'), 'quiz');
  assert.equal(resolveActiveNavTab('vocab'), 'quiz');
  assert.equal(resolveActiveNavTab('journal'), 'quiz');
  assert.equal(resolveActiveNavTab('dict'), 'dict');
  assert.equal(resolveActiveNavTab('resources'), 'resources');
  assert.equal(resolveActiveNavTab('tones'), 'resources');
  assert.equal(resolveActiveNavTab('refs'), 'resources');
  assert.equal(resolveActiveNavTab('more'), 'more');
  assert.equal(resolveActiveNavTab('prompt'), 'more');
  assert.equal(resolveActiveNavTab('unknown-tab'), 'browse');
  assert.equal(resolveResourceSubtab('tones'), 'tones');
  assert.equal(resolveResourceSubtab('learn'), 'learn');
  assert.equal(resolveResourceSubtab('credits'), 'credits');
  assert.equal(resolveResourceSubtab('invalid'), 'tones');
  assert.equal(resolveStudySubtab('lessons'), 'lessons');
  assert.equal(resolveStudySubtab('flashcards'), 'flashcards');
  assert.equal(resolveStudySubtab('vocab'), 'vocab');
  assert.equal(resolveStudySubtab('journal'), 'journal');
  assert.equal(resolveStudySubtab('invalid'), 'lessons');
});

test('references data excludes devtools, verifies audited licences, and groups learning links', async () => {
  const {
    BUILD_DISCLOSURE,
    LEARNING_GROUPS,
    SOFTWARE_AND_DATA_CREDITS,
    TRAINING_AND_LEARNING_LINKS,
  } = await import('../src/data/references.js');

  assert.match(BUILD_DISCLOSURE.summary, /\bAI\b/i);
  assert.match(BUILD_DISCLOSURE.summary, /open-source/i);
  assert.ok(Array.isArray(BUILD_DISCLOSURE.points) && BUILD_DISCLOSURE.points.length === 3);
  for (const point of BUILD_DISCLOSURE.points) {
    assert.doesNotMatch(point, /privacy-check|gitleaks|verify-sw-assets/i);
  }

  assert.equal(SOFTWARE_AND_DATA_CREDITS.length, 12);
  const creditIds = new Set();
  const licences = new Set();
  for (const item of SOFTWARE_AND_DATA_CREDITS) {
    assert.ok(item.id && !creditIds.has(item.id), `duplicate/empty credit id: ${item.id}`);
    creditIds.add(item.id);
    assert.ok(item.name && item.category && item.licence && item.role);
    assert.match(item.url, /^https:\/\/.+/);
    licences.add(item.licence);
  }
  for (const removedId of ['gitleaks', 'web-platform', 'google-gemini']) {
    assert.ok(!creditIds.has(removedId), `devtools/work-env entry should be excluded: ${removedId}`);
  }
  for (const expectedLicence of [
    'Arphic Public License',
    'Non-Commercial Open Data 1.0',
    'CC BY-SA 3.0 / 4.0',
    'All Rights Reserved (Link only)',
    'CC BY 4.0 / MIT',
    'CC BY 4.0 (excl. maps)',
    'GPL-3.0',
  ]) {
    assert.ok(licences.has(expectedLicence), `missing audited licence: ${expectedLicence}`);
  }

  assert.deepEqual(LEARNING_GROUPS, ['Used in This App', 'Additional Resources']);
  assert.ok(TRAINING_AND_LEARNING_LINKS.length >= 6);
  const trainingIds = new Set();
  for (const item of TRAINING_AND_LEARNING_LINKS) {
    assert.ok(item.id && !trainingIds.has(item.id), `duplicate/empty training id: ${item.id}`);
    trainingIds.add(item.id);
    assert.ok(LEARNING_GROUPS.includes(item.group), `invalid group: ${item.group}`);
    assert.ok(item.name && item.topic && item.note);
    assert.match(item.url, /^https:\/\/.+/);
  }
});

test('createSwController registers immediately when complete, retries after error, and triggers SKIP_WAITING', async () => {
  const { createSwController } = await import('../src/storage/swUpdates.js');

  function makeEmitter() {
    const map = new Map();
    return {
      addEventListener(type, fn) {
        if (!map.has(type)) map.set(type, []);
        map.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        if (!map.has(type)) return;
        map.set(type, map.get(type).filter((f) => f !== fn));
      },
      emit(type) {
        for (const fn of [...(map.get(type) || [])]) fn();
      },
    };
  }

  // (a) readyState: 'complete' registers immediately without waiting for window.load.
  let registerCalls = 0;
  let updateCalls = 0;
  const posted = [];
  const waitingWorker = {
    state: 'installed',
    postMessage: (msg) => posted.push(msg),
  };
  const reg = {
    ...makeEmitter(),
    active: null,
    waiting: null,
    installing: null,
    update: async () => {
      updateCalls += 1;
      reg.waiting = waitingWorker;
    },
  };
  const swA = {
    ...makeEmitter(),
    controller: null,
    register: async () => {
      registerCalls += 1;
      return reg;
    },
  };
  const ctrlA = createSwController({
    serviceWorker: swA,
    doc: { ...makeEmitter(), readyState: 'complete', visibilityState: 'visible' },
    win: { ...makeEmitter(), location: { reload: () => {} } },
    appVersion: '2.11.0',
    appCacheName: 'canto-studio-shell-v2.11.0',
  });
  await ctrlA.ensureRegistration();
  assert.equal(registerCalls, 1);
  // (d) reg.waiting returns update-ready and applyUpdate posts SKIP_WAITING.
  assert.equal(await ctrlA.checkForUpdates(), 'update-ready');
  assert.equal(updateCalls, 1);
  ctrlA.applyUpdate();
  assert.deepEqual(posted, [{ type: 'SKIP_WAITING' }]);

  // (b) readyState: 'loading' defers until load, or registers on demand when checkForUpdates() is tapped.
  let loadRegCalls = 0;
  const winB = makeEmitter();
  winB.location = { reload: () => {} };
  const swB = {
    ...makeEmitter(),
    controller: null,
    register: async () => {
      loadRegCalls += 1;
      return { ...makeEmitter(), update: async () => {} };
    },
  };
  const ctrlB = createSwController({
    serviceWorker: swB,
    doc: { ...makeEmitter(), readyState: 'loading', visibilityState: 'visible' },
    win: winB,
    appVersion: '2.11.0',
    appCacheName: 'canto-studio-shell-v2.11.0',
  });
  assert.equal(loadRegCalls, 0);
  assert.equal(await ctrlB.checkForUpdates(), 'up-to-date');
  assert.equal(loadRegCalls, 1);

  // (c) failed registration clears cached promise so retry succeeds.
  let failAttempts = 0;
  const swC = {
    ...makeEmitter(),
    controller: null,
    register: async () => {
      failAttempts += 1;
      if (failAttempts === 1) throw new Error('offline');
      return { ...makeEmitter(), update: async () => {} };
    },
  };
  const ctrlC = createSwController({
    serviceWorker: swC,
    doc: { ...makeEmitter(), readyState: 'complete', visibilityState: 'visible' },
    win: { ...makeEmitter(), location: { reload: () => {} } },
    appVersion: '2.11.0',
    appCacheName: 'canto-studio-shell-v2.11.0',
  });
  assert.equal(await ctrlC.ensureRegistration(), null);
  assert.equal(await ctrlC.checkForUpdates(), 'up-to-date');
  assert.equal(failAttempts, 2);
});
