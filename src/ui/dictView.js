// Client-side raw dictionary loader, Cifu frequency pack fetcher, Top 500 left-join seeder, and lookup view.

import { detectDictionaryAdapterId } from '../plugins/dictAdapters.js';
import { buildSeedCardsFromJoin, enrichRawEntryToCardDraft } from '../plugins/dictStore.js';
import { FREQ_TIERS, FREQ_TIER_LABELS } from '../schema/frequency.js';
import { cleanDictionaryGloss } from '../schema/gloss.js';
import {
  CARD_POS_TAGS,
  CARD_UNITS,
  POS_LABELS,
  UNIT_LABELS,
  extractNonPosLabels,
  normalisePosList,
  normaliseUnit,
} from '../schema/taxonomy.js';
import { DOM_FIELDS } from '../templates/fields.js';
import { getPrimaryTerm } from '../templates/registry.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function populateSelect(select, values, labels, allLabel) {
  if (!select) return;
  select.replaceChildren();
  const allOpt = el('option', '', allLabel);
  allOpt.value = 'all';
  select.append(allOpt);
  for (const val of values) {
    const opt = el('option', '', labels[val] || val);
    opt.value = val;
    select.append(opt);
  }
}

function formatDateAu(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function mountDictView({ app, plugins, audio, onBlockedAudio }) {
  const statusBadge = document.getElementById('dictStatusBadge');
  const metaBox = document.getElementById('dictMetaBox');
  const fetchCcCantoBtn = document.getElementById('dictFetchCcCantoBtn');
  const adapterSelect = document.getElementById('dictAdapterSelect');
  const fileInput = document.getElementById('dictFileInput');
  const importStatus = document.getElementById('dictImportStatus');
  const clearBtn = document.getElementById('dictClearBtn');
  const freqPackBadge = document.getElementById('freqPackBadge');
  const freqPackMeta = document.getElementById('freqPackMeta');
  const cifuFetchBtn = document.getElementById('cifuFetchBtn');
  const cifuFileInput = document.getElementById('cifuFileInput');
  const cifuImportStatus = document.getElementById('cifuImportStatus');
  const cifuResetBtn = document.getElementById('cifuResetBtn');
  const top500ProgressBadge = document.getElementById('top500ProgressBadge');
  const top500JoinSummary = document.getElementById('top500JoinSummary');
  const top500BatchSelect = document.getElementById('top500BatchSelect');
  const top500SeedBtn = document.getElementById('top500SeedBtn');
  const top500OrganiseBtn = document.getElementById('top500OrganiseBtn');
  const top500SeedStatus = document.getElementById('top500SeedStatus');
  const top500StudyNowBtn = document.getElementById('top500StudyNowBtn');
  const searchInput = document.getElementById('dictSearchInput');
  const unitFilter = document.getElementById('dictUnitFilter');
  const posFilter = document.getElementById('dictPosFilter');
  const freqFilter = document.getElementById('dictFreqFilter');
  const sortFreqBtn = document.getElementById('dictSortFreqToggle');
  const resultSummary = document.getElementById('dictResultSummary');
  const resultsWrap = document.getElementById('dictResults');

  const dictionary = plugins.dictionary;
  const frequency = plugins.frequency;
  const adapters = dictionary.listAdapters();
  const adapterLabels = new Map(adapters.map((a) => [a.id, a.label]));

  for (const adapter of adapters) {
    const opt = el('option', '', adapter.label);
    opt.value = adapter.id;
    adapterSelect.append(opt);
  }
  populateSelect(unitFilter, CARD_UNITS, UNIT_LABELS, 'All units');
  populateSelect(posFilter, CARD_POS_TAGS, POS_LABELS, 'All POS');
  populateSelect(freqFilter, FREQ_TIERS, FREQ_TIER_LABELS, 'All tiers');

  let metaLoaded = false;
  let searchTimer = null;
  let searchSeq = 0;
  let joinSeq = 0;
  let lastResults = [];
  let lastTop500Join = null;
  let activeDictAdapterId = '';
  let lastAudioReady = null;
  let lastCardCount = -1;
  let lastFreqVersion = -1;
  let sortByFreq = true;

  function setImportStatus(msg, tone = 'muted') {
    importStatus.textContent = msg;
    importStatus.className =
      tone === 'warn'
        ? 'lint-warn'
        : tone === 'ok'
          ? 'text-xs dict-status-ok'
          : 'text-xs muted';
  }

  function setCifuStatus(msg, tone = 'muted') {
    if (!cifuImportStatus) return;
    cifuImportStatus.textContent = msg;
    cifuImportStatus.className =
      tone === 'warn'
        ? 'lint-warn'
        : tone === 'ok'
          ? 'text-xs dict-status-ok'
          : 'text-xs muted';
  }

  function setSeedStatus(msg, tone = 'muted') {
    if (!top500SeedStatus) return;
    top500SeedStatus.textContent = msg;
    top500SeedStatus.className =
      tone === 'warn'
        ? 'lint-warn'
        : tone === 'ok'
          ? 'text-xs dict-status-ok'
          : 'text-xs muted';
  }

  function setBusy(busy) {
    const unavailable = !dictionary.isAvailable();
    if (fetchCcCantoBtn) fetchCcCantoBtn.disabled = busy || unavailable;
    fileInput.disabled = busy || unavailable;
    clearBtn.disabled = busy;
    if (cifuFetchBtn) cifuFetchBtn.disabled = busy || Boolean(frequency && !frequency.isAvailable());
    if (cifuFileInput) cifuFileInput.disabled = busy || Boolean(frequency && !frequency.isAvailable());
    if (top500SeedBtn && busy) top500SeedBtn.disabled = true;
  }

  function refreshFreqMeta() {
    if (!frequency || !freqPackBadge || !freqPackMeta) return;
    const meta = frequency.getMeta();
    const count = meta.wordCount || 0;
    freqPackBadge.textContent = count ? `${count.toLocaleString('en-AU')} words` : 'Not loaded';
    freqPackBadge.className = count ? 'badge ok' : 'badge';
    const parts = [meta.label];
    if (meta.customLoaded && meta.filename) parts.push(meta.filename);
    const dateStr = meta.importedAt ? formatDateAu(meta.importedAt) : '';
    if (dateStr) parts.push(`Loaded ${dateStr}`);
    freqPackMeta.textContent = parts.filter(Boolean).join(' · ');
    if (cifuFetchBtn) {
      cifuFetchBtn.disabled = !frequency.isAvailable();
      cifuFetchBtn.textContent = meta.customLoaded
        ? 'Re-fetch Cifu Spoken (~1.5 MB)'
        : 'Fetch Cifu Spoken (~1.5 MB)';
    }
    cifuResetBtn?.classList.toggle('hidden', !meta.customLoaded);
  }

  function getFreqInfo(entry) {
    if (!frequency || typeof frequency.scoreEntry !== 'function') {
      return { rank: null, tier: 'rare', matchedTerm: '', strategy: 'unranked' };
    }
    return frequency.scoreEntry(entry);
  }

  function updateTop500Ui(join, cards) {
    if (!top500ProgressBadge || !top500JoinSummary) return;
    const ranked = frequency?.getRankedEntries?.({ tier: 'core500', limit: 500 }) || [];
    if (!ranked.length) {
      top500ProgressBadge.textContent = '0 / 500 in deck';
      top500ProgressBadge.className = 'badge tabular';
      top500JoinSummary.textContent = 'Load a spoken frequency list above to enable Top 500 deck building.';
      if (top500SeedBtn) top500SeedBtn.disabled = true;
      return;
    }

    const existingHanzi = new Set(cards.map((c) => String(c?.hanzi ?? '').trim()).filter(Boolean));
    const inDeckCount = ranked.filter((row) => existingHanzi.has(row.word)).length;
    const seedPreview = buildSeedCardsFromJoin(join, {
      existingCards: cards,
      limit: 500,
      category: 'Core 500',
    });

    top500ProgressBadge.textContent = `${inDeckCount} / ${ranked.length} in deck`;
    top500ProgressBadge.className = inDeckCount >= ranked.length ? 'badge ok tabular' : 'badge tabular';

    const matched = (join?.dictMatchedCount || 0) + (join?.fallbackMatchedCount || 0);
    const dictLabel = activeDictAdapterId === 'cc-canto'
      ? 'CC-Canto'
      : activeDictAdapterId === 'words-hk'
        ? 'Words.hk'
        : 'dictionary';
    const pieces = [];
    if (join?.dictMatchedCount && join?.fallbackMatchedCount) {
      pieces.push(
        `${matched} / ${ranked.length} matched (${join.dictMatchedCount} ${dictLabel} + ${join.fallbackMatchedCount} Cifu Spoken)`,
      );
    } else if (join?.dictMatchedCount) {
      pieces.push(`${join.dictMatchedCount} / ${ranked.length} matched (${dictLabel})`);
    } else if (join?.fallbackMatchedCount) {
      pieces.push(`${join.fallbackMatchedCount} / ${ranked.length} matched (Cifu Spoken)`);
    } else {
      pieces.push(`0 / ${ranked.length} matched`);
    }
    if (join?.unmatchedCount) {
      pieces.push(`${join.unmatchedCount} missing — fetch Cifu Spoken above for 500/500 coverage`);
    }
    pieces.push(`${seedPreview.remainingCount} ready to add`);
    top500JoinSummary.textContent = `${pieces.join(' · ')}.`;

    if (top500SeedBtn) {
      top500SeedBtn.disabled = seedPreview.remainingCount === 0;
      top500SeedBtn.textContent = seedPreview.remainingCount === 0
        ? 'Core 500 complete'
        : 'Add to Core 500';
    }
    top500StudyNowBtn?.classList.toggle('hidden', inDeckCount === 0);
  }

  async function refreshTop500Join() {
    if (!top500JoinSummary || !frequency) return;
    const seq = ++joinSeq;
    const ranked = frequency.getRankedEntries?.({ tier: 'core500', limit: 500 }) || [];
    if (!ranked.length) {
      lastTop500Join = null;
      updateTop500Ui(null, app.getState().cards);
      return;
    }

    try {
      const join = await dictionary.joinRankedWords(ranked, {
        includeFallback: true,
        limit: 500,
      });
      if (seq !== joinSeq) return;
      lastTop500Join = join;
      updateTop500Ui(join, app.getState().cards);
    } catch {
      if (seq !== joinSeq) return;
      lastTop500Join = null;
      top500JoinSummary.textContent = 'Could not compute Top 500 join right now.';
      if (top500SeedBtn) top500SeedBtn.disabled = true;
    }
  }

  function renderResults(entries, state) {
    resultsWrap.replaceChildren();
    if (!entries.length) return;

    const existingHanzi = new Set(state.cards.map((c) => c.hanzi));
    const freqReady = Boolean(frequency && frequency.getMeta().wordCount > 0);
    const frag = document.createDocumentFragment();

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const box = el('div', 'dict-result col');

      const head = el('div', 'row between');
      head.style.alignItems = 'flex-start';

      const titleWrap = el('div', 'row wrap');
      titleWrap.style.gap = '6px';
      titleWrap.append(el('span', 'text-base font-semibold', entry.hanzi));

      if (freqReady) {
        const freq = getFreqInfo(entry);
        const freqPill = el('span', `tag-pill pill-freq-${freq.tier}`, FREQ_TIER_LABELS[freq.tier]);
        freqPill.title = freq.rank
          ? `Spoken HK rank #${freq.rank} · ${FREQ_TIER_LABELS[freq.tier]}`
          : 'Outside Top 3k spoken HK words';
        titleWrap.append(freqPill);
      }

      const unit = normaliseUnit(entry.unit || entry.register, entry.hanzi);
      const posList = normalisePosList(
        Array.isArray(entry.pos) && entry.pos.length ? entry.pos : [entry.pos || '', entry.register || ''],
      );
      if (UNIT_LABELS[unit]) titleWrap.append(el('span', 'tag-pill pill-unit', UNIT_LABELS[unit]));
      for (const pos of posList) {
        if (POS_LABELS[pos]) titleWrap.append(el('span', 'tag-pill', POS_LABELS[pos]));
      }
      for (const label of extractNonPosLabels(entry.register)) {
        titleWrap.append(el('span', 'tag-pill', label));
      }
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

      if (entry.meaning) {
        const rawMeaning = String(entry.meaning).trim();
        const primary = cleanDictionaryGloss(rawMeaning, {
          hanzi: entry.hanzi,
          jyutping: entry.jyutping,
        });
        box.append(el('div', 'text-sm', primary));
        if (primary !== rawMeaning) {
          const details = el('details', 'full-gloss');
          details.append(
            el('summary', 'full-gloss-summary text-xs muted', 'Full dictionary gloss'),
            el('div', 'full-gloss-body text-xs muted', rawMeaning),
          );
          box.append(details);
        }
      }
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
    refreshFreqMeta();
    if (!dictionary.isAvailable()) {
      activeDictAdapterId = '';
      statusBadge.textContent = 'IndexedDB unavailable';
      statusBadge.className = 'badge warn';
      metaBox.classList.add('hidden');
      clearBtn.classList.add('hidden');
      if (fetchCcCantoBtn) fetchCcCantoBtn.disabled = true;
      fileInput.disabled = true;
      searchInput.disabled = true;
      app.setDictReady(false);
      setImportStatus('Offline dictionary storage requires IndexedDB.', 'warn');
      updateTop500Ui(null, app.getState().cards);
      return;
    }

    try {
      const meta = await dictionary.getMeta();
      const ready = Boolean(meta && meta.entryCount > 0);
      activeDictAdapterId = ready ? String(meta.adapterId || '') : '';
      app.setDictReady(ready);
      if (fetchCcCantoBtn) {
        fetchCcCantoBtn.disabled = false;
        fetchCcCantoBtn.textContent = ready && meta.adapterId === 'cc-canto'
          ? 'Re-fetch CC-Canto (~1 MB)'
          : 'Fetch CC-Canto (~1 MB)';
      }
      if (ready) {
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
      activeDictAdapterId = '';
      app.setDictReady(false);
      statusBadge.textContent = 'Storage error';
      statusBadge.className = 'badge warn';
      setImportStatus('Could not read local dictionary cache.', 'warn');
    }
    await refreshTop500Join();
  }

  async function runLookup() {
    const query = searchInput.value.trim();
    const unit = unitFilter?.value || 'all';
    const pos = posFilter?.value || 'all';
    const freqTier = freqFilter?.value || 'all';
    const hasFilter = unit !== 'all' || pos !== 'all' || freqTier !== 'all';
    const seq = ++searchSeq;

    if (!query && !hasFilter) {
      lastResults = [];
      resultSummary.textContent = '';
      resultsWrap.replaceChildren();
      return;
    }

    if (!dictionary.isAvailable()) return;

    try {
      const rankedEntries = !query && freqTier !== 'all' && freqTier !== 'rare'
        ? frequency?.getRankedEntries?.({ tier: freqTier, limit: 500 })
        : null;
      const entries = await dictionary.lookup(query, {
        limit: 30,
        unit,
        pos,
        freqTier,
        sortByFreq,
        getFreqInfo,
        rankedEntries,
      });
      if (seq !== searchSeq) return;
      lastResults = entries;
      const scope = query
        ? `for "${query}"`
        : [
            unit !== 'all' ? UNIT_LABELS[unit] : '',
            pos !== 'all' ? POS_LABELS[pos] : '',
            freqTier !== 'all' ? FREQ_TIER_LABELS[freqTier] : '',
          ].filter(Boolean).join(' · ');
      resultSummary.textContent = entries.length
        ? `${entries.length} result${entries.length === 1 ? '' : 's'} ${scope}`
        : `No matches ${scope}.`;
      renderResults(entries, app.getState());
    } catch {
      if (seq !== searchSeq) return;
      lastResults = [];
      resultsWrap.replaceChildren();
      resultSummary.textContent = 'Lookup failed. Check that a dictionary file is loaded.';
    }
  }

  fetchCcCantoBtn?.addEventListener('click', async () => {
    if (!dictionary.isAvailable()) return;
    setBusy(true);
    try {
      const res = await dictionary.importFromRemote('cc-canto', {
        batchSize: 1000,
        replaceExisting: true,
        onStatus: (msg) => setImportStatus(msg),
        onProgress: ({ processed, total }) => {
          setImportStatus(
            `Importing ${processed.toLocaleString('en-AU')} / ${total.toLocaleString('en-AU')} entries…`,
          );
        },
      });
      if (res.entryCount === 0) {
        setImportStatus('No valid CC-Canto entries were returned.', 'warn');
      } else {
        setImportStatus(
          `Loaded ${res.entryCount.toLocaleString('en-AU')} entries from ${res.label} (${res.licence}, stored locally).`,
          'ok',
        );
        await refreshMeta();
        if (
          searchInput.value.trim() ||
          unitFilter?.value !== 'all' ||
          posFilter?.value !== 'all' ||
          freqFilter?.value !== 'all'
        ) {
          await runLookup();
        }
      }
    } catch (err) {
      setImportStatus(
        `${err?.message || 'Could not download CC-Canto.'} Check your connection or upload a local file.`,
        'warn',
      );
    } finally {
      setBusy(false);
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    setBusy(true);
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
        if (
          searchInput.value.trim() ||
          unitFilter?.value !== 'all' ||
          posFilter?.value !== 'all' ||
          freqFilter?.value !== 'all'
        ) {
          await runLookup();
        }
      }
    } catch (err) {
      setImportStatus(`Import failed: ${err?.message || 'Check file format.'}`, 'warn');
    } finally {
      fileInput.value = '';
      setBusy(false);
    }
  });

  cifuFetchBtn?.addEventListener('click', async () => {
    if (!frequency) return;
    if (!frequency.isAvailable()) {
      setCifuStatus('Local frequency uploads require IndexedDB.', 'warn');
      return;
    }

    setBusy(true);
    try {
      const res = await frequency.importFromRemote('cifu', {
        batchSize: 1000,
        onStatus: (msg) => setCifuStatus(msg),
        onProgress: ({ processed, total }) => {
          setCifuStatus(
            `Importing ${processed.toLocaleString('en-AU')} / ${total.toLocaleString('en-AU')} words…`,
          );
        },
      });
      if (res.entryCount === 0) {
        setCifuStatus('No valid spoken word counts found in Cifu Spoken.', 'warn');
      } else {
        setCifuStatus(
          `Loaded ${res.entryCount.toLocaleString('en-AU')} spoken words from ${res.label} (${res.licence}, local only).`,
          'ok',
        );
        refreshFreqMeta();
        app.notifyFrequencyChanged();
        await refreshTop500Join();
        if (lastResults.length || searchInput.value.trim() || freqFilter?.value !== 'all') {
          await runLookup();
        }
      }
    } catch (err) {
      setCifuStatus(
        `${err?.message || 'Could not download Cifu Spoken.'} Check your connection or upload locally.`,
        'warn',
      );
    } finally {
      setBusy(false);
    }
  });

  cifuFileInput?.addEventListener('change', async () => {
    const file = cifuFileInput.files?.[0];
    if (!file || !frequency) return;
    if (!frequency.isAvailable()) {
      setCifuStatus('Local frequency uploads require IndexedDB.', 'warn');
      cifuFileInput.value = '';
      return;
    }

    setBusy(true);
    setCifuStatus(`Reading ${file.name}…`);
    try {
      const text = await file.text();
      const res = await frequency.importCifuText(text, {
        filename: file.name,
        onProgress: ({ processed, total }) => {
          setCifuStatus(
            `Imported ${processed.toLocaleString('en-AU')} / ${total.toLocaleString('en-AU')} words…`,
          );
        },
      });
      if (res.entryCount === 0) {
        setCifuStatus('No valid spoken word counts found. Use Cifu-v1.txt or 2-column TSV/CSV.', 'warn');
      } else {
        setCifuStatus(
          `Loaded ${res.entryCount.toLocaleString('en-AU')} words from ${file.name} (local only).`,
          'ok',
        );
        refreshFreqMeta();
        app.notifyFrequencyChanged();
        await refreshTop500Join();
        if (lastResults.length || searchInput.value.trim() || freqFilter?.value !== 'all') {
          await runLookup();
        }
      }
    } catch (err) {
      setCifuStatus(`Upload failed: ${err?.message || 'Check file format.'}`, 'warn');
    } finally {
      cifuFileInput.value = '';
      setBusy(false);
    }
  });

  cifuResetBtn?.addEventListener('click', async () => {
    if (!frequency) return;
    try {
      await frequency.clearCustomPack();
      refreshFreqMeta();
      setCifuStatus('Reverted to built-in CC BY 4.0 HKCanCor + Rime pack.');
      app.notifyFrequencyChanged();
      await refreshTop500Join();
      if (lastResults.length || searchInput.value.trim() || freqFilter?.value !== 'all') {
        await runLookup();
      }
    } catch {
      setCifuStatus('Could not reset local frequency pack.', 'warn');
    }
  });

  top500SeedBtn?.addEventListener('click', async () => {
    if (!frequency) return;
    const ranked = frequency.getRankedEntries?.({ tier: 'core500', limit: 500 }) || [];
    if (!ranked.length) return;
    const join = lastTop500Join || await dictionary.joinRankedWords(ranked, {
      includeFallback: true,
      limit: 500,
    });
    lastTop500Join = join;

    const batchSize = Math.max(1, Number(top500BatchSelect?.value) || 50);
    const { cards } = buildSeedCardsFromJoin(join, {
      existingCards: app.getState().cards,
      limit: batchSize,
      category: 'Core 500',
      visibility: 'public',
    });
    if (!cards.length) {
      setSeedStatus('No remaining matched Top 500 words to add. Fetch Cifu Spoken above for 500/500 coverage.');
      updateTop500Ui(join, app.getState().cards);
      return;
    }

    app.addCards(cards, {
      activeCategory: 'Core 500',
      expandFirst: false,
      notice: `Added ${cards.length} Core 500 word${cards.length === 1 ? '' : 's'} to your deck.`,
    });
    const existingAfter = new Set(app.getState().cards.map((c) => String(c?.hanzi ?? '').trim()));
    const nowInDeck = ranked.filter((r) => existingAfter.has(r.word)).length;
    setSeedStatus(
      `Added ${cards.length} word${cards.length === 1 ? '' : 's'} to Core 500 (now ${nowInDeck} / ${ranked.length} in deck). Open Cards → Due today to study.`,
      'ok',
    );
    top500StudyNowBtn?.classList.remove('hidden');
  });

  top500OrganiseBtn?.addEventListener('click', () => {
    const { updatedCount } = app.organiseCardsByTagGroups();
    setSeedStatus(
      updatedCount
        ? `Organised ${updatedCount} card${updatedCount === 1 ? '' : 's'} into rank bands (Top 1–50 … 451–500) & study-role tags. Filter by group in Phrases or Cards.`
        : 'All cards are already organised into tag groups.',
      'ok',
    );
  });

  top500StudyNowBtn?.addEventListener('click', () => {
    app.setQuizCategory('Due');
    app.setTab('quiz');
  });

  searchInput.addEventListener('input', () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(runLookup, 120);
  });
  unitFilter?.addEventListener('change', runLookup);
  posFilter?.addEventListener('change', runLookup);
  freqFilter?.addEventListener('change', runLookup);
  sortFreqBtn?.addEventListener('click', () => {
    sortByFreq = !sortByFreq;
    sortFreqBtn.classList.toggle('active', sortByFreq);
    sortFreqBtn.setAttribute('aria-pressed', String(sortByFreq));
    runLookup();
  });

  clearBtn.addEventListener('click', async () => {
    try {
      await dictionary.clearDictionary();
      lastResults = [];
      activeDictAdapterId = '';
      searchInput.value = '';
      if (unitFilter) unitFilter.value = 'all';
      if (posFilter) posFilter.value = 'all';
      if (freqFilter) freqFilter.value = 'all';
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

  function initMeta() {
    if (metaLoaded) return;
    metaLoaded = true;
    refreshMeta();
  }

  return {
    initMeta,
    render(state) {
      initMeta();
      const pending = app.consumePendingDictQuery();
      if (pending) {
        searchInput.value = pending;
        if (unitFilter) unitFilter.value = 'all';
        if (posFilter) posFilter.value = 'all';
        if (freqFilter) freqFilter.value = 'all';
        runLookup();
      }
      if (
        lastResults.length &&
        (state.hkAudioReady !== lastAudioReady ||
          state.cards.length !== lastCardCount ||
          state.freqVersion !== lastFreqVersion)
      ) {
        renderResults(lastResults, state);
      }
      if (state.freqVersion !== lastFreqVersion) {
        refreshFreqMeta();
        refreshTop500Join();
      } else if (state.cards.length !== lastCardCount && lastTop500Join) {
        updateTop500Ui(lastTop500Join, state.cards);
      }
      lastAudioReady = state.hkAudioReady;
      lastCardCount = state.cards.length;
      lastFreqVersion = state.freqVersion;
    },
  };
}
