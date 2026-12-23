import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPrefs } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';
import {
  MASCOT_CATALOG,
  MASCOT_IDS,
  MASCOT_MOODS,
  MASCOT_PALETTE,
  createMascotCallout,
  createMascotSvg,
  normaliseMascotId,
  normaliseMascotMood,
} from '../src/ui/mascot.js';
import { createAppState } from '../src/ui/state.js';
import {
  THEME_COLORS,
  THEME_MODES,
  applyThemeToDocument,
  normaliseThemeMode,
  resolveEffectiveTheme,
} from '../src/ui/theme.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function makeMockNode(tag, ns = null) {
  const attrs = {};
  const node = {
    tag,
    ns,
    className: '',
    textContent: '',
    attrs,
    children: [],
    setAttribute(k, v) {
      attrs[k] = String(v);
      if (k === 'class') this.className = String(v);
    },
    getAttribute(k) {
      return attrs[k];
    },
    append(...nodes) {
      for (const n of nodes) {
        if (n) this.children.push(n);
      }
    },
  };
  return node;
}

function walk(root, out = []) {
  if (!root) return out;
  out.push(root);
  for (const child of root.children || []) walk(child, out);
  return out;
}

test('theme helpers normalise modes, resolve effective theme, and sync document metadata', () => {
  assert.deepEqual(THEME_MODES, ['system', 'light', 'dark']);
  assert.equal(normaliseThemeMode('light'), 'light');
  assert.equal(normaliseThemeMode('dark'), 'dark');
  assert.equal(normaliseThemeMode('sepia'), 'system');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');

  const meta = { content: '' };
  const doc = {
    documentElement: { dataset: {} },
    querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? meta : null),
  };
  const win = { matchMedia: () => ({ matches: true }) };

  assert.deepEqual(applyThemeToDocument('system', { doc, win }), { mode: 'system', effective: 'dark' });
  assert.equal(doc.documentElement.dataset.theme, 'system');
  assert.equal(meta.content, THEME_COLORS.dark);

  assert.deepEqual(applyThemeToDocument('light', { doc, win }), { mode: 'light', effective: 'light' });
  assert.equal(doc.documentElement.dataset.theme, 'light');
  assert.equal(meta.content, THEME_COLORS.light);
});

test('themeMode and mascotId persist in prefs while showPrivate remains stripped', () => {
  const defaults = createDefaultPrefs({});
  assert.equal(defaults.themeMode, 'system');
  assert.equal(defaults.mascotId, 'lorikeet');

  const cleaned = createDefaultPrefs({ themeMode: 'invalid', mascotId: 'dragon', showPrivate: true });
  assert.equal(cleaned.themeMode, 'system');
  assert.equal(cleaned.mascotId, 'lorikeet');
  assert.equal('showPrivate' in cleaned, false);

  const storage = makeMemoryStorage();
  const store = createLocalStore(storage);
  const app = createAppState({ store, starterCards: [] });

  app.setThemeMode('dark');
  assert.equal(app.getState().prefs.themeMode, 'dark');
  assert.equal(store.loadPrefs().themeMode, 'dark');

  app.setThemeMode('light');
  assert.equal(store.loadPrefs().themeMode, 'light');

  app.setMascot('lorikeet');
  assert.equal(store.loadPrefs().mascotId, 'lorikeet');
});

test('mascot catalog exposes modular slots and deep-indigo lorikeet face palette', () => {
  assert.deepEqual(MASCOT_IDS, ['lorikeet']);
  assert.deepEqual(MASCOT_MOODS, ['wave', 'listen', 'cheer', 'encourage']);
  assert.equal(normaliseMascotId('cat'), 'lorikeet');
  assert.equal(normaliseMascotMood('sleepy'), 'wave');

  const byId = Object.fromEntries(MASCOT_CATALOG.map((item) => [item.id, item]));
  assert.equal(byId.lorikeet.available, true);
  assert.equal(byId.cat.available, false);
  assert.equal(byId.collie.available, false);

  // Rich indigo head replaces light Milk Tea tan for high face contrast.
  assert.equal(MASCOT_PALETTE.headTop, '#1e3a8a');
  assert.equal(MASCOT_PALETTE.headBottom, '#2b4cb8');
  assert.notEqual(MASCOT_PALETTE.headTop.toLowerCase(), '#d9a066');
  assert.notEqual(MASCOT_PALETTE.headBottom.toLowerCase(), '#d9a066');
});

test('createMascotSvg works with createElementNS and fallback createElement with unique defs IDs', () => {
  const nsDoc = {
    createElementNS: (ns, tag) => makeMockNode(tag, ns),
    createElement: (tag) => makeMockNode(tag, null),
  };
  const plainDoc = {
    createElement: (tag) => makeMockNode(tag, null),
  };

  for (const mood of MASCOT_MOODS) {
    const svgA = createMascotSvg({ mascotId: 'lorikeet', mood, size: 64, doc: nsDoc });
    const svgB = createMascotSvg({ mascotId: 'lorikeet', mood, size: 42, doc: plainDoc });
    assert.equal(svgA.ns, 'http://www.w3.org/2000/svg');
    assert.equal(svgA.attrs.viewBox, '0 0 120 120');
    assert.equal(svgA.attrs.width, '64');
    assert.equal(svgB.attrs.width, '42');

    const idsA = new Set(walk(svgA).map((n) => n.attrs?.id).filter(Boolean));
    const idsB = new Set(walk(svgB).map((n) => n.attrs?.id).filter(Boolean));
    assert.ok(idsA.size >= 4);
    for (const id of idsA) {
      assert.equal(idsB.has(id), false, `duplicate SVG def id ${id}`);
    }

    const headStops = walk(svgA)
      .filter((n) => n.tag === 'stop')
      .map((n) => n.attrs['stop-color']);
    assert.ok(headStops.includes('#1e3a8a'));
    assert.ok(headStops.includes('#2b4cb8'));
    assert.equal(headStops.includes('#d9a066'), false);
  }

  const callout = createMascotCallout({ mascotId: 'lorikeet', mood: 'cheer', text: '好叻!', size: 52, doc: nsDoc });
  assert.equal(callout.className, 'mascot-reaction-row');
  assert.equal(callout.children.length, 2);
  assert.equal(callout.children[1].textContent, '好叻!');
});
