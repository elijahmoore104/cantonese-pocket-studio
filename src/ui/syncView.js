// Prompt & Sync tab: Gemini prompt copy, fail-closed exports, starter sync, and backup import.

import { buildAnkiTsv } from '../exporters/ankiTsv.js';
import { REFINED_PROMPT, buildGeminiVocabList } from '../exporters/geminiSync.js';
import { buildJsonBackup, downloadTextFile } from '../exporters/jsonBackup.js';

export function copyText(text, btn, tempLabel = 'Copied!') {
  const done = () => {
    if (!btn) return;
    const prev = btn.textContent;
    btn.textContent = tempLabel;
    setTimeout(() => { btn.textContent = prev; }, 1400);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, cb) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch { /* clipboard unavailable */ }
  document.body.removeChild(ta);
  cb();
}

export function mountSyncView({ app, store, onOpenPaste, appVersion, onCheckUpdate }) {
  const promptPreview = document.getElementById('promptPreview');
  const openPasteBtn = document.getElementById('openPasteFromSyncBtn');
  const copyPromptBtn = document.getElementById('copyPromptBtn');
  const copyVocabBtn = document.getElementById('copyVocabBtn');
  const exportAnkiBtn = document.getElementById('exportAnkiBtn');
  const exportJsonBtn = document.getElementById('exportJsonBtn');
  const includePrivateChk = document.getElementById('includePrivateBackup');
  const importInput = document.getElementById('importJsonInput');
  const syncStarterBtn = document.getElementById('syncStarterBtn');
  const resetBtn = document.getElementById('resetBtn');
  const appVersionBadge = document.getElementById('appVersionBadge');
  const swVersionNote = document.getElementById('swVersionNote');
  const checkUpdateBtn = document.getElementById('checkUpdateBtn');
  const statusMsg = document.getElementById('statusMsg');

  promptPreview.textContent = REFINED_PROMPT;
  // Always unchecked on cold launch (Decision 2A).
  includePrivateChk.checked = false;
  if (appVersionBadge && appVersion) appVersionBadge.textContent = `v${appVersion}`;

  let statusTimer = null;
  function flashStatus(msg) {
    app.setSyncStatus(msg);
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => app.setSyncStatus(''), 4200);
  }

  function setActiveVersion({ appVersion: ver, activeCache } = {}) {
    if (appVersionBadge && ver) appVersionBadge.textContent = `v${ver}`;
    if (!swVersionNote) return;
    if (!activeCache) {
      swVersionNote.textContent = 'Offline worker unavailable';
      return;
    }
    const cacheVer = activeCache.replace(/^canto-studio-shell-/, '');
    swVersionNote.textContent = `Shell ${cacheVer}`;
  }

  checkUpdateBtn?.addEventListener('click', async () => {
    if (typeof onCheckUpdate !== 'function') return;
    checkUpdateBtn.disabled = true;
    try {
      const outcome = await onCheckUpdate();
      if (outcome === 'update-ready') flashStatus('Update found — tap Reload when ready.');
      else if (outcome === 'up-to-date') flashStatus('Already on the latest cached shell.');
      else flashStatus('Could not check for updates while offline.');
    } finally {
      checkUpdateBtn.disabled = false;
    }
  });

  openPasteBtn?.addEventListener('click', () => {
    app.openPaste();
    if (typeof onOpenPaste === 'function') onOpenPaste();
  });

  copyPromptBtn.addEventListener('click', () =>
    copyText(REFINED_PROMPT, copyPromptBtn, 'Copied!'),
  );

  copyVocabBtn.addEventListener('click', () => {
    const res = buildGeminiVocabList(app.getState().cards, { includePrivate: false });
    copyText(res.text, copyVocabBtn, 'Copied list!');
    const excl = res.excludedPrivateCount ? ` (${res.excludedPrivateCount} private excluded)` : '';
    flashStatus(`Copied ${res.exportedCount} public phrase(s)${excl}.`);
  });

  exportAnkiBtn.addEventListener('click', () => {
    const res = buildAnkiTsv(app.getState().cards, { includePrivate: false });
    downloadTextFile(
      res.tsv,
      'cantonese-ankidroid.tsv',
      'text/tab-separated-values;charset=utf-8',
    );
    const excl = res.excludedPrivateCount ? ` (${res.excludedPrivateCount} private excluded)` : '';
    flashStatus(`Exported ${res.exportedCount} card(s) to cantonese-ankidroid.tsv${excl}.`);
  });

  exportJsonBtn.addEventListener('click', () => {
    const includePrivate = Boolean(includePrivateChk.checked);
    const res = buildJsonBackup(store, { includePrivate, includeSrs: true });
    downloadTextFile(res.json, 'cantonese-vocab-backup.json', 'application/json');
    app.recordBackupExport?.();
    const note = includePrivate
      ? 'includes private cards — keep local'
      : `${res.excludedPrivateCount} private excluded`;
    flashStatus(`Downloaded cantonese-vocab-backup.json (${res.exportedCount} cards, ${note}).`);
  });

  importInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = app.importJson(String(reader.result || ''));
        const note = res.migratedFrom === 1 ? ' (migrated from v1)' : '';
        flashStatus(`Imported ${res.cardsSnapshot.cards.length} phrase(s)${note}.`);
      } catch {
        flashStatus('Could not import JSON backup — check file format.');
      }
      importInput.value = '';
    };
    reader.readAsText(file);
  });

  syncStarterBtn.addEventListener('click', () => {
    const res = app.syncStarter();
    flashStatus(
      res.addedCount
        ? `Added ${res.addedCount} new starter phrase(s).`
        : 'Starter pack is already up to date.',
    );
  });

  resetBtn.addEventListener('click', () => {
    const ok = window.confirm(
      'Reset public phrases and study progress to starter defaults? Your private cards will be kept.',
    );
    if (!ok) return;
    app.resetStarter({ preservePrivate: true, preserveCustom: false, resetSrs: true });
    flashStatus('Reset public starter pack (private cards kept).');
  });

  return {
    setActiveVersion,
    render(state) {
      if (state.syncStatus) {
        statusMsg.textContent = state.syncStatus;
        statusMsg.classList.remove('hidden');
      } else {
        statusMsg.classList.add('hidden');
      }
    },
  };
}
