// Quick-paste drawer for importing Gemini 1-line entries with live contour previews.

import { DOM_FIELDS } from '../templates/fields.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountGeminiPastePanel({ app, plugins }) {
  const panel = document.getElementById('pastePanel');
  const input = document.getElementById('geminiPasteInput');
  const clipBtn = document.getElementById('geminiPasteClipboardBtn');
  const clearBtn = document.getElementById('geminiClearPasteBtn');
  const closeBtn = document.getElementById('closePasteBtn');
  const categorySelect = document.getElementById('geminiCategory');
  const visibilitySelect = document.getElementById('geminiVisibility');
  const skipDupesChk = document.getElementById('geminiSkipDupes');
  const hintEl = document.getElementById('geminiPasteHint');
  const previewWrap = document.getElementById('geminiPreview');
  const importBtn = document.getElementById('geminiImportBtn');

  const importer = plugins.geminiImporter;
  let importableDrafts = [];
  let lastOpen = false;
  let lastCardCount = -1;

  if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
    clipBtn?.classList.add('hidden');
  }

  function setHint(msg, isWarn = false) {
    if (!msg) {
      hintEl.textContent = '';
      hintEl.classList.add('hidden');
      return;
    }
    hintEl.textContent = msg;
    hintEl.className = isWarn ? 'lint-warn' : 'text-xs muted';
  }

  function refreshPreview() {
    const raw = input.value;
    previewWrap.replaceChildren();
    importableDrafts = [];

    if (!raw.trim()) {
      importBtn.textContent = 'Import';
      importBtn.disabled = true;
      return;
    }

    const existingHanzi = new Set(app.getState().cards.map((c) => c.hanzi));
    const category = categorySelect.value || 'Custom';
    const visibility = visibilitySelect.value === 'private' ? 'private' : 'public';
    const skipDupes = Boolean(skipDupesChk.checked);
    const batch = importer.parseBatch(raw, { existingHanzi, category, visibility });

    if (!batch.results.length) {
      previewWrap.append(el('div', 'text-xs muted', 'No phrase lines found yet.'));
      importBtn.textContent = 'Import';
      importBtn.disabled = true;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of batch.results) {
      if (!item.ok) {
        const box = el('div', 'preview-item preview-error col');
        box.style.gap = '3px';
        box.append(
          el('div', 'text-xs font-semibold', 'Needs fixing'),
          el('div', 'text-xs mono muted', item.rawLine),
          el('div', 'lint-warn', item.errors.join(' ')),
        );
        frag.append(box);
        continue;
      }

      const skipped = skipDupes && item.duplicate;
      if (!skipped) importableDrafts.push(item.draft);

      const box = el('div', `preview-item col${skipped ? ' preview-dup' : ''}`);
      box.style.gap = '5px';

      const head = el('div', 'row wrap');
      head.style.gap = '6px';
      head.append(el('span', 'text-sm font-semibold', item.draft.hanzi));
      if (item.draft.visibility === 'private') {
        head.append(el('span', 'badge private', 'Private'));
      }
      if (item.duplicate) {
        head.append(el('span', 'badge warn', skipped ? 'Duplicate (skipped)' : 'Duplicate'));
      }
      box.append(head);

      box.append(el('div', 'text-xs mono muted', item.draft.jyutping));
      const pills = DOM_FIELDS.contourPills(item.draft.jyutping, item.draft, { limit: 14 }, {}, document);
      if (pills) box.append(pills);
      box.append(el('div', 'text-xs', item.draft.meaning));
      if (item.draft.literal) {
        box.append(el('div', 'text-xs muted', `Literal: ${item.draft.literal}`));
      }
      if (item.draft.notes) {
        box.append(el('div', 'text-xs muted', item.draft.notes));
      }

      const lintWarnings = item.warnings.filter((w) => !w.startsWith('Duplicate phrase'));
      if (lintWarnings.length) {
        box.append(el('div', 'lint-warn', lintWarnings.join(' ')));
      }

      frag.append(box);
    }

    previewWrap.append(frag);
    const n = importableDrafts.length;
    importBtn.textContent = n === 1 ? 'Import 1 card' : n > 1 ? `Import ${n} cards` : 'Import';
    importBtn.disabled = n === 0;
  }

  input.addEventListener('input', () => {
    setHint('');
    refreshPreview();
  });
  categorySelect.addEventListener('change', refreshPreview);
  visibilitySelect.addEventListener('change', refreshPreview);
  skipDupesChk.addEventListener('change', refreshPreview);

  clipBtn?.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        setHint('Clipboard is empty.');
        return;
      }
      input.value = input.value.trim() ? `${input.value.trim()}\n${text}` : text;
      setHint('');
      refreshPreview();
    } catch {
      setHint('Clipboard read blocked — long-press the box to paste manually.', true);
    }
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    setHint('');
    refreshPreview();
  });

  closeBtn.addEventListener('click', () => app.closePaste());

  importBtn.addEventListener('click', () => {
    if (!importableDrafts.length) return;
    app.addCards(importableDrafts);
    input.value = '';
    visibilitySelect.value = 'public';
    setHint('');
    refreshPreview();
  });

  return {
    focusInput() {
      input.focus();
    },
    render(state) {
      panel.classList.toggle('hidden', !state.pasteOpen);
      const count = state.cards.length;
      if (state.pasteOpen && (!lastOpen || count !== lastCardCount)) {
        refreshPreview();
      }
      lastOpen = state.pasteOpen;
      lastCardCount = count;
    },
  };
}
