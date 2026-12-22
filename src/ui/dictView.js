// Client-side raw dictionary loader and lookup/enrichment view (IndexedDB only).

import { detectDictionaryAdapterId } from '../plugins/dictAdapters.js';
import { enrichRawEntryToCardDraft } from '../plugins/dictStore.js';
import { DOM_FIELDS } from '../templates/fields.js';
import { getPrimaryTerm } from '../templates/registry.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDateAu(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function mountDictView({ app, plugins, audio, onBlockedAudio }) {
  const statusBadge = document.getElementById('dictStatusBadge');
  const metaBox = document.getElementById('dictMetaBox');
  const adapterSelect = document.getElementById('dictAdapterSelect');
  const fileInput = document.getElementById('dictFileInput');
  const importStatus = document.getElementById('dictImportStatus');
  const clearBtn = document.getElementById('dictClearBtn');
  const searchInput = document.getElementById('dictSearchInput');
  const resultSummary = document.getElementById('dictResultSummary');
  const resultsWrap = document.getElementById('dictResults');

  const dictionary = plugins.dictionary;
  const adapters = dictionary.listAdapters();
  const adapterLabels = new Map(adapters.map((a) => [a.id, a.label]));

  for (const adapter of adapters) {
    const opt = el('option', '', adapter.label);
    opt.value = adapter.id;
    adapterSelect.append(opt);
  }

  let metaLoaded = false;
  let searchTimer = null;
  let searchSeq = 0;
  let lastResults = [];
  let lastAudioReady = null;
  let lastCardCount = -1;

  function setImportStatus(msg, tone = 'muted') {
    importStatus.textContent = msg;
    importStatus.className =
      tone === 'warn'
        ? 'lint-warn'
        : tone === 'ok'
          ? 'text-xs dict-status-ok'
          : 'text-xs muted';
  }

  function renderResults(entries, state) {
    resultsWrap.replaceChildren();
    if (!entries.length) return;

    const existingHanzi = new Set(state.cards.map((c) => c.hanzi));
    const frag = document.createDocumentFragment();

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const box = el('div', 'dict-result col');

      const head = el('div', 'row between');
      head.style.alignItems = 'flex-start';

      const titleWrap = el('div', 'row wrap');
      titleWrap.style.gap = '6px';
      titleWrap.append(el('span', 'text-base font-semibold', entry.hanzi));
      if (entry.register) titleWrap.append(el('span', 'tag-pill', entry.register));
      if (existingHanzi.has(entry.hanzi)) {
        const badge = el('span', 'badge ok', 'In deck');
        badge.style.padding = '1px 7px';
        titleWrap.append(badge);
      }

      const speakBtn = el('button', 'speak-btn', state.hkAudioReady ? '🔊' : '🔇');
      speakBtn.type = 'button';
      speakBtn.title = 'Speak Cantonese (zh-HK only)';
      speakBtn.dataset.action = 'speak';
      speakBtn.dataset.index = String(i);

      head.append(titleWrap, speakBtn);
      box.append(head);

      if (entry.jyutping) {
        box.append(el('div', 'text-xs mono muted', entry.jyutping));
        const pills = DOM_FIELDS.contourPills(entry.jyutping, entry, { limit: 12 }, {}, document);
        if (pills) box.append(pills);
      }

      if (entry.meaning) box.append(el('div', 'text-sm', entry.meaning));
      if (entry.literal) box.append(el('div', 'text-xs muted', `Literal: ${entry.literal}`));
      if (entry.notes) box.append(el('div', 'text-xs muted', entry.notes));

      const actions = el('div', 'row wrap');
      actions.style.gap = '6px';

      const enrichBtn = el('button', 'btn-sm btn-primary', 'Enrich to Card →');
      enrichBtn.type = 'button';
      enrichBtn.dataset.action = 'enrich';
      enrichBtn.dataset.index = String(i);

      const wordsLink = el('a', 'btn-sm btn-link', 'Words.hk ↗');
      wordsLink.href = `https://words.hk/zidin/${encodeURIComponent(getPrimaryTerm(entry.hanzi))}`;
      wordsLink.target = '_blank';
      wordsLink.rel = 'noopener';

      actions.append(enrichBtn, wordsLink);
      box.append(actions);
      frag.append(box);
    }

    resultsWrap.append(frag);
  }

  async function refreshMeta() {
    if (!dictionary.isAvailable()) {
      statusBadge.textContent = 'IndexedDB unavailable';
      statusBadge.className = 'badge warn';
      metaBox.classList.add('hidden');
      clearBtn.classList.add('hidden');
      fileInput.disabled = true;
      searchInput.disabled = true;
      setImportStatus('Offline dictionary storage requires IndexedDB.', 'warn');
      return;
    }

    try {
      const meta = await dictionary.getMeta();
      if (meta && meta.entryCount > 0) {
        statusBadge.textContent = `${meta.entryCount.toLocaleString('en-AU')} entries`;
        statusBadge.className = 'badge ok';
        const sourceLabel = adapterLabels.get(meta.adapterId) || meta.adapterId;
        const dateStr = formatDateAu(meta.importedAt);
        const parts = [
          sourceLabel,
          meta.filename || 'Uploaded file',
          `${meta.entryCount.toLocaleString('en-AU')} entries`,
        ];
        if (dateStr) parts.push(`Loaded ${dateStr}`);
        metaBox.textContent = parts.join(' · ');
        metaBox.classList.remove('hidden');
        clearBtn.classList.remove('hidden');
      } else {
        statusBadge.textContent = 'No file loaded';
        statusBadge.className = 'badge';
        metaBox.classList.add('hidden');
        clearBtn.classList.add('hidden');
      }
    } catch {
      statusBadge.textContent = 'Storage error';
      statusBadge.className = 'badge warn';
      setImportStatus('Could not read local dictionary cache.', 'warn');
    }
  }

  async function runLookup() {
    const query = searchInput.value.trim();
    const seq = ++searchSeq;

    if (!query) {
      lastResults = [];
      resultSummary.textContent = '';
      resultsWrap.replaceChildren();
      return;
    }

    if (!dictionary.isAvailable()) return;

    try {
      const entries = await dictionary.lookup(query, { limit: 30 });
      if (seq !== searchSeq) return;
      lastResults = entries;
      resultSummary.textContent = entries.length
        ? `${entries.length} result${entries.length === 1 ? '' : 's'} for "${query}"`
        : `No matches for "${query}".`;
      renderResults(entries, app.getState());
    } catch {
      if (seq !== searchSeq) return;
      lastResults = [];
      resultsWrap.replaceChildren();
      resultSummary.textContent = 'Lookup failed. Check that a dictionary file is loaded.';
    }
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    fileInput.disabled = true;
    setImportStatus(`Reading ${file.name}…`);

    try {
      const text = await file.text();
      const adapterId =
        adapterSelect.value === 'auto'
          ? detectDictionaryAdapterId(file.name, text.slice(0, 2048))
          : adapterSelect.value;

      setImportStatus(`Importing ${file.name}…`);
      const res = await dictionary.importFromText(adapterId, text, {
        filename: file.name,
        byteSize: file.size || text.length,
        replaceExisting: true,
        onProgress: ({ processed, total }) => {
          setImportStatus(
            `Imported ${processed.toLocaleString('en-AU')} / ${total.toLocaleString('en-AU')} entries…`,
          );
        },
      });

      if (res.entryCount === 0) {
        setImportStatus(
          `No valid entries found in ${file.name}. Check the selected format.`,
          'warn',
        );
      } else {
        setImportStatus(
          `Loaded ${res.entryCount.toLocaleString('en-AU')} entries from ${file.name} (client-side only).`,
          'ok',
        );
        await refreshMeta();
        if (searchInput.value.trim()) await runLookup();
      }
    } catch (err) {
      setImportStatus(`Import failed: ${err?.message || 'Check file format.'}`, 'warn');
    } finally {
      fileInput.value = '';
      fileInput.disabled = !dictionary.isAvailable();
    }
  });

  searchInput.addEventListener('input', () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(runLookup, 120);
  });

  clearBtn.addEventListener('click', async () => {
    try {
      await dictionary.clearDictionary();
      lastResults = [];
      searchInput.value = '';
      resultSummary.textContent = '';
      resultsWrap.replaceChildren();
      await refreshMeta();
      setImportStatus('Local dictionary cache cleared.');
    } catch {
      setImportStatus('Could not clear local dictionary cache.', 'warn');
    }
  });

  resultsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const entry = lastResults[Number(btn.dataset.index)];
    if (!entry) return;

    if (btn.dataset.action === 'speak') {
      const played = audio.speak(entry.hanzi);
      if (!played) onBlockedAudio?.();
    } else if (btn.dataset.action === 'enrich') {
      app.startAddFromDraft(enrichRawEntryToCardDraft(entry));
    }
  });

  return {
    render(state) {
      if (!metaLoaded) {
        metaLoaded = true;
        refreshMeta();
      }
      if (
        lastResults.length &&
        (state.hkAudioReady !== lastAudioReady || state.cards.length !== lastCardCount)
      ) {
        renderResults(lastResults, state);
      }
      lastAudioReady = state.hkAudioReady;
      lastCardCount = state.cards.length;
    },
  };
}
