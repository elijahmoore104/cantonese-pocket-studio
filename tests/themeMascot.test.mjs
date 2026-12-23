import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPrefs } from '../src/schema/review.js';
import { createLocalStore } from '../src/storage/localStore.js';
import {
  CAT_PALETTE,
  COLLIE_PALETTE,
  MASCOT_CATALOG,
  MASCOT_IDS,
  MASCOT_MOODS,
  MASCOT_PALETTE,
  createMascotCallout,
  createMascotSvg,
  getMascotMeta,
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

test('themeMode and all three mascotId choices persist in prefs while showPrivate remains stripped', () => {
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

  for (const id of ['cat', 'collie', 'lorikeet']) {
    app.setMascot(id);
    assert.equal(app.getState().prefs.mascotId, id);
    assert.equal(store.loadPrefs().mascotId, id);
  }
});

test('mascot catalog enables Rainbow Lorikeet, Café Cat, and Border Collie with distinct palettes', () => {
  assert.deepEqual(MASCOT_IDS, ['lorikeet', 'cat', 'collie']);
  assert.deepEqual(MASCOT_MOODS, ['wave', 'listen', 'cheer', 'encourage']);
  assert.equal(normaliseMascotId('lorikeet'), 'lorikeet');
  assert.equal(normaliseMascotId('cat'), 'cat');
  assert.equal(normaliseMascotId('collie'), 'collie');
  assert.equal(normaliseMascotId('dragon'), 'lorikeet');
  assert.equal(normaliseMascotMood('sleepy'), 'wave');

  const byId = Object.fromEntries(MASCOT_CATALOG.map((item) => [item.id, item]));
  assert.equal(byId.lorikeet.available, true);
  assert.equal(byId.cat.available, true);
  assert.equal(byId.collie.available, true);
  assert.equal(getMascotMeta('cat').name, 'Café Cat');
  assert.equal(getMascotMeta('collie').name, 'Border Collie');
  assert.equal(getMascotMeta('unknown').name, 'Rainbow Lorikeet');

  // Rich indigo head replaces light Milk Tea tan for high face contrast.
  assert.equal(MASCOT_PALETTE.headTop, '#1e3a8a');
  assert.equal(MASCOT_PALETTE.headBottom, '#2b4cb8');
  assert.notEqual(MASCOT_PALETTE.headTop.toLowerCase(), '#d9a066');
  assert.equal(CAT_PALETTE.gingerTop, '#ea580c');
  assert.equal(CAT_PALETTE.furTop, '#f6e2c6');
  assert.equal(COLLIE_PALETTE.coatTop, '#3b4a62');
  assert.equal(COLLIE_PALETTE.collar, '#0d9488');
});

test('createMascotSvg renders all 3 pals across all 4 moods with unique defs IDs and distinct structure', () => {
  const nsDoc = {
    createElementNS: (ns, tag) => makeMockNode(tag, ns),
    createElement: (tag) => makeMockNode(tag, null),
  };
  const plainDoc = {
    createElement: (tag) => makeMockNode(tag, null),
  };

  for (const mascotId of MASCOT_IDS) {
    const meta = getMascotMeta(mascotId);
    for (const mood of MASCOT_MOODS) {
      const svgA = createMascotSvg({ mascotId, mood, size: 64, doc: nsDoc });
      const svgB = createMascotSvg({ mascotId, mood, size: 42, doc: plainDoc });
      assert.equal(svgA.ns, 'http://www.w3.org/2000/svg');
      assert.equal(svgA.attrs.viewBox, '0 0 120 120');
      assert.equal(svgA.attrs.width, '64');
      assert.equal(svgB.attrs.width, '42');
      assert.ok(svgA.attrs['aria-label'].includes(meta.name));

      const nodesA = walk(svgA);
      const idsA = new Set(nodesA.map((n) => n.attrs?.id).filter(Boolean));
      const idsB = new Set(walk(svgB).map((n) => n.attrs?.id).filter(Boolean));
      assert.ok(idsA.size >= 3, `${mascotId}/${mood} expected >= 3 defs IDs`);
      for (const id of idsA) {
        assert.equal(idsB.has(id), false, `duplicate SVG def id ${id}`);
      }

      const stopColors = nodesA.filter((n) => n.tag === 'stop').map((n) => n.attrs['stop-color']);
      const fills = nodesA.map((n) => n.attrs?.fill).filter(Boolean);
      if (mascotId === 'lorikeet') {
        assert.ok(stopColors.includes('#1e3a8a'));
        assert.ok(stopColors.includes('#2b4cb8'));
        assert.equal(stopColors.includes('#d9a066'), false);
      } else if (mascotId === 'cat') {
        assert.ok(stopColors.includes('#ea580c'));
        assert.ok(stopColors.includes('#f6e2c6'));
      } else if (mascotId === 'collie') {
        assert.ok(stopColors.includes('#3b4a62'));
        assert.ok(fills.includes('#0d9488'));
      }
    }
  }

  const callout = createMascotCallout({ mascotId: 'collie', mood: 'cheer', text: '好叻!', size: 52, doc: nsDoc });
  assert.equal(callout.className, 'mascot-reaction-row');
  assert.equal(callout.children.length, 2);
  assert.equal(callout.children[1].textContent, '好叻!');
});
