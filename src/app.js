// Browser entrypoint bootstrapping starter vocab, localStore migration, audio lock, UI views, and SW.

import { createHkAudioController } from './audio/ttsHk.js';
import { createPluginRegistry } from './plugins/contracts.js';
import { createLocalStore } from './storage/localStore.js';
import { mountBrowseView } from './ui/browseView.js';
import { mountCardForm } from './ui/cardForm.js';
import { mountDictView } from './ui/dictView.js';
import { mountFlashcardView } from './ui/flashcardView.js';
import { mountGeminiPastePanel } from './ui/geminiPastePanel.js';
import { createAppState } from './ui/state.js';
import { mountStrokeModal } from './ui/strokeModal.js';
import { mountSyncView } from './ui/syncView.js';
import { mountToneGuideView } from './ui/toneGuideView.js';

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

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const banner = document.getElementById('updateBanner');
  const reloadBtn = document.getElementById('reloadAppBtn');
  let waitingWorker = null;

  function showUpdateBanner(worker) {
    waitingWorker = worker;
    banner?.classList.remove('hidden');
  }

  reloadBtn?.addEventListener('click', () => {
    if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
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
      .catch(() => {});
  });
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
  const syncView = mountSyncView({
    app,
    store,
    onOpenPaste: () => geminiPastePanel.focusInput(),
  });

  const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
  const tabSections = Array.from(document.querySelectorAll('section[id^="tab-"]'));
  for (const btn of tabButtons) {
    btn.addEventListener('click', () => app.setTab(btn.dataset.tab));
  }

  function render(state) {
    for (const section of tabSections) {
      section.classList.toggle('hidden', section.id !== `tab-${state.activeTab}`);
    }
    for (const btn of tabButtons) {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    }
    cardForm.render(state);
    geminiPastePanel.render(state);
    browseView.render(state);
    if (state.activeTab === 'dict') dictView.render(state);
    if (state.activeTab === 'quiz') flashcardView.render(state);
    if (state.activeTab === 'tones') toneGuideView.render();
    syncView.render(state);
  }

  app.subscribe(render);
  audio.init();
  render(app.getState());
  registerServiceWorker();
}

main();
