// Browser entrypoint bootstrapping starter vocab, localStore migration, audio lock, UI views, and SW.

import { createHkAudioController } from './audio/ttsHk.js';
import { createPluginRegistry } from './plugins/contracts.js';
import { createLocalStore } from './storage/localStore.js';
import { mountBrowseView } from './ui/browseView.js';
import { mountCardForm } from './ui/cardForm.js';
import { mountDictView } from './ui/dictView.js';
import { mountFlashcardView } from './ui/flashcardView.js';
import { mountGeminiPastePanel } from './ui/geminiPastePanel.js';
import { mountMoreView } from './ui/moreView.js';
import { resolveActiveNavTab } from './ui/nav.js';
import { mountReferencesView } from './ui/referencesView.js';
import { createAppState } from './ui/state.js';
import { mountStrokeModal } from './ui/strokeModal.js';
import { mountSyncView } from './ui/syncView.js';
import { mountToneGuideView } from './ui/toneGuideView.js';
import { APP_CACHE_NAME, APP_VERSION } from './version.js';

const UPDATE_CHECK_COOLDOWN_MS = 60_000;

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

function queryWorkerVersion(worker) {
  return new Promise((resolve) => {
    if (!worker || typeof MessageChannel === 'undefined') {
      resolve(null);
      return;
    }
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 1500);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(typeof event.data?.version === 'string' ? event.data.version : null);
    };
    try {
      worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

function waitForWorkerInstall(worker, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!worker || worker.state === 'installed') {
      resolve('update-ready');
      return;
    }
    if (worker.state === 'redundant') {
      resolve('up-to-date');
      return;
    }
    const done = (status) => {
      clearTimeout(timer);
      worker.removeEventListener('statechange', onStateChange);
      resolve(status);
    };
    const onStateChange = () => {
      if (worker.state === 'installed') done('update-ready');
      else if (worker.state === 'redundant') done('up-to-date');
    };
    const timer = setTimeout(() => done('update-ready'), timeoutMs);
    worker.addEventListener('statechange', onStateChange);
  });
}

function registerServiceWorker({ onVersionChange, onUpdateReady } = {}) {
  const report = (activeCache) => onVersionChange?.({ appVersion: APP_VERSION, activeCache });
  if (!('serviceWorker' in navigator)) {
    report(null);
    return {
      checkForUpdates: async () => 'unavailable',
      applyUpdate: () => {},
    };
  }

  const banner = document.getElementById('updateBanner');
  const reloadBtn = document.getElementById('reloadAppBtn');
  let waitingWorker = null;
  let registration = null;
  let lastUpdateCheck = 0;

  function showUpdateBanner(worker) {
    waitingWorker = worker;
    banner?.classList.remove('hidden');
    onUpdateReady?.(true);
  }

  function applyUpdate() {
    if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  }

  async function refreshActiveVersion() {
    const active = await queryWorkerVersion(navigator.serviceWorker.controller);
    report(active || APP_CACHE_NAME);
  }

  async function triggerUpdate(force = false) {
    if (!registration) return 'unavailable';
    const now = Date.now();
    if (!force && now - lastUpdateCheck < UPDATE_CHECK_COOLDOWN_MS) return 'up-to-date';
    lastUpdateCheck = now;
    try {
      await registration.update();
    } catch {
      return 'unavailable';
    }
    if (registration.waiting) {
      showUpdateBanner(registration.waiting);
      return 'update-ready';
    }
    if (registration.installing) {
      const installing = registration.installing;
      const status = force ? await waitForWorkerInstall(installing) : 'update-ready';
      if (status === 'update-ready' && (registration.waiting || installing.state === 'installed')) {
        showUpdateBanner(registration.waiting || installing);
      }
      return status;
    }
    return 'up-to-date';
  }

  reloadBtn?.addEventListener('click', applyUpdate);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') triggerUpdate(false);
  });

  window.addEventListener('pageshow', () => {
    triggerUpdate(false);
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        registration = reg;
        lastUpdateCheck = Date.now();
        refreshActiveVersion();
        if (reg.waiting) showUpdateBanner(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBanner(worker);
            }
          });
        });
      })
      .catch(() => report(null));
  });

  return {
    checkForUpdates: () => triggerUpdate(true),
    applyUpdate,
  };
}

async function main() {
  const starterCards = await loadStarterCards();
  const store = createLocalStore();
  const plugins = createPluginRegistry();
  const app = createAppState({ store, starterCards, plugins });

  const voiceBadge = document.getElementById('voiceBadge');
  const voiceWarning = document.getElementById('voiceWarning');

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
  const toneGuideView = mountToneGuideView({ audio, onBlockedAudio: showBlockedAudio });
  const referencesView = mountReferencesView({
    onSelectSubtab: (subtab) => {
      if (subtab === 'tones') toneGuideView.render();
    },
  });
  let swController = {
    checkForUpdates: async () => 'unavailable',
    applyUpdate: () => {},
  };
  const moreView = mountMoreView({
    app,
    appVersion: APP_VERSION,
    onCheckUpdate: () => swController.checkForUpdates(),
    onApplyUpdate: () => swController.applyUpdate(),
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
  for (const btn of navButtons) {
    btn.addEventListener('click', () => app.setTab(btn.dataset.tab));
  }
  for (const btn of backButtons) {
    btn.addEventListener('click', () => app.setTab(btn.dataset.backTab));
  }

  function render(state) {
    for (const section of tabSections) {
      section.classList.toggle('hidden', section.id !== `tab-${state.activeTab}`);
    }
    const navTab = resolveActiveNavTab(state.activeTab);
    for (const btn of navButtons) {
      const isActive = btn.dataset.tab === navTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
    cardForm.render(state);
    geminiPastePanel.render(state);
    browseView.render(state);
    if (state.activeTab === 'dict') dictView.render(state);
    if (state.activeTab === 'quiz') flashcardView.render(state);
    if (state.activeTab === 'resources') referencesView.render();
    syncView.render(state);
  }

  app.subscribe(render);
  audio.init();
  render(app.getState());
  dictView.initMeta?.();
  swController = registerServiceWorker({
    onVersionChange: (info) => {
      syncView.setActiveVersion(info);
      moreView.setActiveVersion(info);
    },
    onUpdateReady: (ready) => moreView.setUpdateReady(ready),
  });
}

main();
