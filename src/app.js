// Browser entrypoint bootstrapping starter vocab, localStore migration, audio lock, UI views, and SW.

import { createHkAudioController } from './audio/ttsHk.js';
import { buildJsonBackup, downloadTextFile } from './exporters/jsonBackup.js';
import { createPluginRegistry } from './plugins/contracts.js';
import { createLocalStore } from './storage/localStore.js';
import {
  computeLocalStorageBytes,
  getStorageEstimate,
  requestPersistentStorage,
} from './storage/persistence.js';
import { createSwController } from './storage/swUpdates.js';
import { mountBrowseView } from './ui/browseView.js';
import { mountCardForm } from './ui/cardForm.js';
import { mountDictView } from './ui/dictView.js';
import { mountFlashcardView } from './ui/flashcardView.js';
import { mountGeminiPastePanel } from './ui/geminiPastePanel.js';
import { mountJournalView } from './ui/journalView.js';
import { mountLessonsView } from './ui/lessonsView.js';
import { createMascotSvg } from './ui/mascot.js';
import { mountMoreView } from './ui/moreView.js';
import { resolveActiveNavTab } from './ui/nav.js';
import { mountReferencesView } from './ui/referencesView.js';
import { createAppState } from './ui/state.js';
import { mountStrokeModal } from './ui/strokeModal.js';
import { mountSyncView } from './ui/syncView.js';
import { applyThemeToDocument, watchSystemTheme } from './ui/theme.js';
import { mountToneGuideView } from './ui/toneGuideView.js';
import { mountTutorialModal } from './ui/tutorialModal.js';
import { mountVocabView } from './ui/vocabView.js';
import { APP_CACHE_NAME, APP_VERSION } from './version.js';

async function loadStarterCards() {
  try {
    const res = await fetch('./data/vocab-starter.json');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.cards) ? data.cards : Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function loadBundledFrequencyPack() {
  try {
    const res = await fetch('./data/freq-hk-spoken.json');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function main() {
  const [starterCards, freqPack] = await Promise.all([
    loadStarterCards(),
    loadBundledFrequencyPack(),
  ]);
  const store = createLocalStore();
  const plugins = createPluginRegistry();
  await plugins.frequency.init(freqPack);
  const app = createAppState({ store, starterCards, plugins });

  const voiceBadge = document.getElementById('voiceBadge');
  const voiceWarning = document.getElementById('voiceWarning');
  const storageErrorBanner = document.getElementById('storageErrorBanner');
  const tutorialBanner = document.getElementById('tutorialBanner');
  const tutorialBannerMascot = document.getElementById('tutorialBannerMascot');
  const headerThemeBtn = document.getElementById('headerThemeBtn');
  let renderedBannerMascotId = null;

  function syncThemeUi(mode) {
    const { effective } = applyThemeToDocument(mode);
    if (headerThemeBtn) {
      headerThemeBtn.textContent = effective === 'dark' ? '☀' : '🌙';
      headerThemeBtn.setAttribute(
        'aria-label',
        effective === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
      );
      headerThemeBtn.title = effective === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    }
    return effective;
  }

  syncThemeUi(app.getState().prefs?.themeMode);
  headerThemeBtn?.addEventListener('click', () => {
    const current = syncThemeUi(app.getState().prefs?.themeMode);
    app.setThemeMode(current === 'dark' ? 'light' : 'dark');
  });
  watchSystemTheme(() => {
    if ((app.getState().prefs?.themeMode || 'system') === 'system') {
      syncThemeUi('system');
    }
  });

  const showBlockedAudio = () => {
    voiceWarning.classList.remove('hidden');
    voiceWarning.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const audio = createHkAudioController({
    onStatusChange(voice) {
      if (voice) {
        voiceBadge.textContent = 'HK Audio Ready';
        voiceBadge.className = 'badge ok';
        voiceWarning.classList.add('hidden');
      } else {
        voiceBadge.textContent = 'No HK Voice';
        voiceBadge.className = 'badge warn';
        voiceWarning.classList.remove('hidden');
      }
      app.setHkAudioReady(Boolean(voice));
    },
  });

  const strokeModal = mountStrokeModal({ plugins, audio, onBlockedAudio: showBlockedAudio });
  const openStrokes = (card) => strokeModal.open(card);
  const browseView = mountBrowseView({
    app,
    audio,
    onBlockedAudio: showBlockedAudio,
    onOpenStrokes: openStrokes,
  });
  const cardForm = mountCardForm({ app });
  const geminiPastePanel = mountGeminiPastePanel({ app, plugins });
  const dictView = mountDictView({ app, plugins, audio, onBlockedAudio: showBlockedAudio });
  const flashcardView = mountFlashcardView({
    app,
    audio,
    onBlockedAudio: showBlockedAudio,
    onOpenStrokes: openStrokes,
  });
  const lessonsView = mountLessonsView({
    app,
    plugins,
    audio,
    onBlockedAudio: showBlockedAudio,
  });
  const journalView = mountJournalView({
    app,
    plugins,
    audio,
    onBlockedAudio: showBlockedAudio,
  });
  const vocabView = mountVocabView({
    app,
    audio,
    onBlockedAudio: showBlockedAudio,
    onStartPractice: (focusCardId = null) => {
      app.setStudySubtab('lessons');
      app.setTab('quiz');
      lessonsView.startPractice(focusCardId);
    },
  });
  const toneGuideView = mountToneGuideView({ audio, onBlockedAudio: showBlockedAudio });
  const referencesView = mountReferencesView({
    onSelectSubtab: (subtab) => {
      if (subtab === 'tones') toneGuideView.render();
    },
  });
  function navigateToTarget(target = {}) {
    if (target.studySubtab) app.setStudySubtab(target.studySubtab);
    if (target.resSubtab) referencesView.setSubtab(target.resSubtab);
    app.setTab(target.tab || 'browse');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  }
  const tutorialModal = mountTutorialModal({
    onNavigate: navigateToTarget,
    onComplete: () => app.dismissTutorial(),
    getMascotId: () => app.getState().prefs?.mascotId || 'lorikeet',
  });
  document.getElementById('headerGuideBtn')?.addEventListener('click', () => tutorialModal.open('tour'));
  document.getElementById('openTutorialBannerBtn')?.addEventListener('click', () => tutorialModal.open('tour'));
  document.getElementById('openMaterialsBannerBtn')?.addEventListener('click', () => tutorialModal.open('materials'));
  document.getElementById('dismissTutorialBannerBtn')?.addEventListener('click', () => app.dismissTutorial());

  let swController = {
    checkForUpdates: async () => 'unavailable',
    applyUpdate: () => {},
  };
  const moreView = mountMoreView({
    app,
    appVersion: APP_VERSION,
    onCheckUpdate: () => swController.checkForUpdates(),
    onApplyUpdate: () => swController.applyUpdate(),
    onOpenTutorial: (mode) => tutorialModal.open(mode),
    onQuickBackup: () => {
      const res = buildJsonBackup(store, { includePrivate: false, includeSrs: true });
      downloadTextFile(res.json, 'cantonese-vocab-backup.json', 'application/json');
      app.recordBackupExport();
      return res;
    },
  });
  const syncView = mountSyncView({
    app,
    store,
    appVersion: APP_VERSION,
    onOpenPaste: () => geminiPastePanel.focusInput(),
    onCheckUpdate: () => swController.checkForUpdates(),
  });

  const navButtons = Array.from(document.querySelectorAll('.bottom-nav-btn[data-tab]'));
  const backButtons = Array.from(document.querySelectorAll('[data-back-tab]'));
  const tabSections = Array.from(document.querySelectorAll('section[id^="tab-"]'));
  const studyTabs = Array.from(document.querySelectorAll('.seg-tab-btn[data-study-tab]'));
  const studyPanels = {
    lessons: document.getElementById('studyPanel-lessons'),
    flashcards: document.getElementById('studyPanel-flashcards'),
    vocab: document.getElementById('studyPanel-vocab'),
    journal: document.getElementById('studyPanel-journal'),
  };
  for (const btn of navButtons) {
    btn.addEventListener('click', () => app.setTab(btn.dataset.tab));
  }
  for (const btn of backButtons) {
    btn.addEventListener('click', () => app.setTab(btn.dataset.backTab));
  }
  for (const btn of studyTabs) {
    btn.addEventListener('click', () => app.setStudySubtab(btn.dataset.studyTab));
  }

  function render(state) {
    syncThemeUi(state.prefs?.themeMode);
    if (storageErrorBanner) {
      const writeErr = app.getStorageWriteError?.() || '';
      storageErrorBanner.textContent = writeErr;
      storageErrorBanner.classList.toggle('hidden', !writeErr);
    }
    const activeMascotId = state.prefs?.mascotId || 'lorikeet';
    if (tutorialBannerMascot && activeMascotId !== renderedBannerMascotId) {
      tutorialBannerMascot.replaceChildren(
        createMascotSvg({ mascotId: activeMascotId, mood: 'wave', size: 56, label: '', doc: document }),
      );
      renderedBannerMascotId = activeMascotId;
    }
    tutorialBanner?.classList.toggle('hidden', Boolean(state.prefs?.tutorialDismissed));
    for (const section of tabSections) {
      section.classList.toggle('hidden', section.id !== `tab-${state.activeTab}`);
    }
    const navTab = resolveActiveNavTab(state.activeTab);
    for (const btn of navButtons) {
      const isActive = btn.dataset.tab === navTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
    for (const btn of studyTabs) {
      const isActive = btn.dataset.studyTab === state.studySubtab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
    for (const [key, panel] of Object.entries(studyPanels)) {
      panel?.classList.toggle('hidden', key !== state.studySubtab);
    }
    cardForm.render(state);
    geminiPastePanel.render(state);
    browseView.render(state);
    if (state.activeTab === 'dict') dictView.render(state);
    if (state.activeTab === 'quiz') {
      if (state.studySubtab === 'lessons') lessonsView.render(state);
      if (state.studySubtab === 'flashcards') flashcardView.render(state);
      if (state.studySubtab === 'vocab') vocabView.render(state);
      if (state.studySubtab === 'journal') journalView.render(state);
    }
    if (state.activeTab === 'resources') referencesView.render();
    moreView.render(state);
    syncView.render(state);
  }

  app.subscribe(render);
  audio.init();
  render(app.getState());
  dictView.initMeta?.();
  Promise.all([requestPersistentStorage(), getStorageEstimate()])
    .then(([persistInfo, estimate]) => {
      moreView.setStorageInfo({
        ...persistInfo,
        ...estimate,
        localBytes: computeLocalStorageBytes(),
      });
    })
    .catch(() => {
      moreView.setStorageInfo({ localBytes: computeLocalStorageBytes() });
    });
  const updateBanner = document.getElementById('updateBanner');
  const reloadAppBtn = document.getElementById('reloadAppBtn');
  swController = createSwController({
    appVersion: APP_VERSION,
    appCacheName: APP_CACHE_NAME,
    onVersionChange: (info) => {
      syncView.setActiveVersion(info);
      moreView.setActiveVersion(info);
    },
    onUpdateReady: (ready) => moreView.setUpdateReady(ready),
    onUpdateBanner: () => updateBanner?.classList.remove('hidden'),
  });
  reloadAppBtn?.addEventListener('click', () => swController.applyUpdate());
}

main();
