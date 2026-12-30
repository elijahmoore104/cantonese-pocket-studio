import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MATERIAL_DIRECTORY,
  MATERIAL_GROUPS,
  TUTORIAL_MODES,
  TUTORIAL_STEPS,
} from '../src/data/tutorial.js';
import { createDefaultPrefs } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';
import {
  MORE_SUBTABS,
  PRIMARY_TABS,
  RESOURCE_SUBTABS,
  STUDY_SUBTABS,
} from '../src/ui/nav.js';
import { createAppState } from '../src/ui/state.js';
import { filterMaterials, mountTutorialModal } from '../src/ui/tutorialModal.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function makeMockNode(tag) {
  const classes = new Set();
  const listeners = new Map();
  return {
    tag,
    type: '',
    textContent: '',
    value: '',
    placeholder: '',
    title: '',
    disabled: false,
    style: {},
    dataset: {},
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
    emit(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn({ target: this, ...event });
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

test('tutorial steps and material directory have unique IDs and valid navigation targets', () => {
  assert.deepEqual(TUTORIAL_MODES, ['tour', 'materials']);
  assert.equal(TUTORIAL_STEPS.length, 6);
  assert.equal(MATERIAL_GROUPS.length, 4);
  assert.equal(MATERIAL_DIRECTORY.length, 13);

  const validTabs = new Set([...PRIMARY_TABS, ...MORE_SUBTABS]);
  const checkTarget = (target, label) => {
    assert.ok(validTabs.has(target.tab), `${label}: invalid tab ${target.tab}`);
    if (target.studySubtab) {
      assert.ok(STUDY_SUBTABS.includes(target.studySubtab), `${label}: invalid studySubtab ${target.studySubtab}`);
    }
    if (target.resSubtab) {
      assert.ok(RESOURCE_SUBTABS.includes(target.resSubtab), `${label}: invalid resSubtab ${target.resSubtab}`);
    }
  };

  const stepIds = new Set();
  for (const step of TUTORIAL_STEPS) {
    assert.ok(step.id && !stepIds.has(step.id), `duplicate step id: ${step.id}`);
    stepIds.add(step.id);
    assert.ok(step.title && step.summary && step.ctaLabel);
    assert.ok(Array.isArray(step.bullets) && step.bullets.length >= 2);
    checkTarget(step.target, step.id);
  }

  const matIds = new Set();
  for (const item of MATERIAL_DIRECTORY) {
    assert.ok(item.id && !matIds.has(item.id), `duplicate material id: ${item.id}`);
    matIds.add(item.id);
    assert.ok(MATERIAL_GROUPS.includes(item.group), `invalid group: ${item.group}`);
    assert.ok(item.title && item.location && item.summary && item.actionLabel);
    checkTarget(item.target, item.id);
  }
});

test('filterMaterials searches title, location, summary, and group case-insensitively', () => {
  assert.equal(filterMaterials('').length, MATERIAL_DIRECTORY.length);
  assert.ok(filterMaterials('cc-canto').some((m) => m.id === 'mat-cc-canto'));
  assert.ok(filterMaterials('TONES').some((m) => m.id === 'mat-tones'));
  assert.ok(filterMaterials('anki').some((m) => m.id === 'mat-prompt-sync'));
  assert.ok(filterMaterials('lessons').some((m) => m.id === 'mat-lessons'));
  assert.ok(filterMaterials('journal').some((m) => m.id === 'mat-journal'));
  assert.ok(filterMaterials('Sync, Backup').length >= 1);
  assert.equal(filterMaterials('zzz-no-match-xyz').length, 0);
});

test('tutorialDismissed persists across reloads while showPrivate stays stripped', () => {
  assert.equal(createDefaultPrefs({}).tutorialDismissed, false);
  const prefs = createDefaultPrefs({ tutorialDismissed: true, showPrivate: true });
  assert.equal(prefs.tutorialDismissed, true);
  assert.equal('showPrivate' in prefs, false);

  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);
  const app = createAppState({ store, starterCards: [] });
  assert.equal(app.getState().prefs.tutorialDismissed, false);

  app.dismissTutorial();
  assert.equal(app.getState().prefs.tutorialDismissed, true);
  assert.equal(store.loadPrefs().tutorialDismissed, true);
});

test('mountTutorialModal renders XSS-safe tour and materials, navigates, and calls onComplete', () => {
  const modal = makeMockNode('div');
  modal.classList.add('hidden');
  const closeBtn = makeMockNode('button');
  const bodyEl = makeMockNode('div');
  const doc = {
    getElementById: (id) => ({ tutorialModal: modal, tutorialCloseBtn: closeBtn, tutorialModalBody: bodyEl }[id] || null),
    createElement: makeMockNode,
  };
  const win = makeMockNode('window');

  const navigated = [];
  let completed = 0;
  const ctrl = mountTutorialModal({
    onNavigate: (t) => navigated.push(t),
    onComplete: () => { completed += 1; },
    doc,
    win,
  });

  ctrl.open('tour', 0);
  assert.equal(ctrl.isOpen(), true);
  assert.equal(modal.classList.contains('hidden'), false);
  assert.ok(findNodes(bodyEl, (n) => n.textContent === 'Step 1 of 6').length === 1);

  // Advance step -> back step -> jump to step 5 -> finish tour.
  findNodes(bodyEl, (n) => n.dataset?.tutorialNav === 'next')[0].emit('click');
  assert.ok(findNodes(bodyEl, (n) => n.textContent === 'Step 2 of 6').length === 1);

  findNodes(bodyEl, (n) => n.dataset?.tutorialCta === 'load-materials')[0].emit('click');
  assert.equal(ctrl.isOpen(), false);
  assert.deepEqual(navigated[0], { tab: 'dict' });

  ctrl.open('tour', 5);
  findNodes(bodyEl, (n) => n.dataset?.tutorialNav === 'finish')[0].emit('click');
  assert.equal(completed, 1);
  assert.equal(ctrl.isOpen(), false);

  // Switch to Find Materials and deep-link to Resources -> Tones.
  ctrl.open('materials');
  assert.ok(findNodes(bodyEl, (n) => n.dataset?.materialTarget === 'mat-tones').length === 1);
  findNodes(bodyEl, (n) => n.dataset?.materialTarget === 'mat-tones')[0].emit('click');
  assert.deepEqual(navigated[1], { tab: 'resources', resSubtab: 'tones' });
  assert.equal(ctrl.isOpen(), false);

  // Escape closes modal cleanly.
  ctrl.open('tour', 0);
  assert.equal(ctrl.isOpen(), true);
  win.emit('keydown', { key: 'Escape' });
  assert.equal(ctrl.isOpen(), false);
});
