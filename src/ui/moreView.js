// More menu hub view with Appearance & Pocket Pal controls and prominent Fetch updates.

import { MASCOT_CATALOG, MASCOT_MOODS, createMascotSvg } from './mascot.js';
import { normaliseThemeMode } from './theme.js';

const PREVIEW_CAPTIONS = Object.freeze({
  wave: '你好呀! Tap to cycle moods',
  listen: '留心聽呀! Listening closely',
  cheer: '好叻! Celebrating progress',
  encourage: '唔緊要，再試多次!',
});

export function mountMoreView({ app, appVersion, onCheckUpdate, onApplyUpdate, onOpenTutorial }) {
  const section = document.getElementById('tab-more');
  const versionBadge = document.getElementById('moreVersionBadge');
  const swNote = document.getElementById('moreSwNote');
  const updateStatus = document.getElementById('moreUpdateStatus');
  const fetchBtn = document.getElementById('fetchUpdatesBtn');
  const reloadBtn = document.getElementById('moreReloadBtn');
  const navDot = document.getElementById('moreUpdateDot');
  const guideBtn = document.getElementById('openTutorialFromMoreBtn');
  const themeButtons = Array.from(document.querySelectorAll('button[data-theme-mode]'));
  const mascotPreviewBtn = document.getElementById('moreMascotPreview');
  const mascotCatalogEl = document.getElementById('moreMascotCatalog');

  let previewMoodIdx = 0;
  let lastRenderedMascotId = null;
  let lastRenderedMood = null;

  if (versionBadge && appVersion) versionBadge.textContent = `v${appVersion}`;

  guideBtn?.addEventListener('click', () => {
    onOpenTutorial?.('tour');
  });

  section?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-open-tab]');
    if (btn) app.setTab(btn.dataset.openTab);
  });

  for (const btn of themeButtons) {
    btn.addEventListener('click', () => {
      app.setThemeMode?.(btn.dataset.themeMode);
    });
  }

  function renderMascotPreview(mascotId, mood) {
    if (!mascotPreviewBtn) return;
    mascotPreviewBtn.replaceChildren(
      createMascotSvg({ mascotId, mood, size: 56, doc: document }),
    );
    const meta = document.createElement('div');
    meta.className = 'col';
    meta.style.gap = '2px';
    meta.style.minWidth = '0';
    const title = document.createElement('span');
    title.className = 'text-sm font-semibold';
    title.textContent = 'Rainbow Lorikeet · Editorial Paper-Cut';
    const caption = document.createElement('span');
    caption.className = 'text-xs muted';
    caption.textContent = `${PREVIEW_CAPTIONS[mood] || PREVIEW_CAPTIONS.wave} (${mood})`;
    meta.append(title, caption);
    mascotPreviewBtn.append(meta);
    lastRenderedMascotId = mascotId;
    lastRenderedMood = mood;
  }

  function renderCatalog(activeId) {
    if (!mascotCatalogEl) return;
    mascotCatalogEl.replaceChildren();
    for (const item of MASCOT_CATALOG) {
      const active = item.available && item.id === activeId;
      const pill = document.createElement('span');
      pill.className = `tag-pill${active ? ' mascot-pill-active' : ''}`;
      pill.textContent = active ? `${item.name} · Active` : `${item.name} · Next`;
      mascotCatalogEl.append(pill);
    }
  }

  mascotPreviewBtn?.addEventListener('click', () => {
    previewMoodIdx = (previewMoodIdx + 1) % MASCOT_MOODS.length;
    const state = app.getState();
    renderMascotPreview(state.prefs?.mascotId || 'lorikeet', MASCOT_MOODS[previewMoodIdx]);
  });

  function render(state) {
    const activeTheme = normaliseThemeMode(state?.prefs?.themeMode);
    for (const btn of themeButtons) {
      const isActive = btn.dataset.themeMode === activeTheme;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
    const mascotId = state?.prefs?.mascotId || 'lorikeet';
    const mood = MASCOT_MOODS[previewMoodIdx] || 'wave';
    if (mascotId !== lastRenderedMascotId || mood !== lastRenderedMood) {
      renderMascotPreview(mascotId, mood);
      renderCatalog(mascotId);
    }
  }

  function setStatus(msg, tone = 'muted') {
    if (!updateStatus) return;
    updateStatus.textContent = msg;
    updateStatus.className =
      tone === 'ok'
        ? 'text-xs dict-status-ok'
        : tone === 'warn'
          ? 'lint-warn'
          : 'text-xs muted';
  }

  function setActiveVersion({ appVersion: ver, activeCache } = {}) {
    if (versionBadge && ver) versionBadge.textContent = `v${ver}`;
    if (!swNote) return;
    if (!activeCache) {
      swNote.textContent = 'Offline worker unavailable';
      return;
    }
    const cacheVer = activeCache.replace(/^canto-studio-shell-/, '');
    swNote.textContent = `Active shell: ${cacheVer}`;
  }

  function setUpdateReady(ready) {
    const isReady = Boolean(ready);
    reloadBtn?.classList.toggle('hidden', !isReady);
    navDot?.classList.toggle('hidden', !isReady);
    if (isReady) setStatus('Update ready — tap Reload now.', 'ok');
  }

  fetchBtn?.addEventListener('click', async () => {
    if (typeof onCheckUpdate !== 'function') return;
    fetchBtn.disabled = true;
    setStatus('Checking for updates…');
    try {
      const outcome = await onCheckUpdate();
      if (outcome === 'update-ready') {
        setUpdateReady(true);
      } else if (outcome === 'up-to-date') {
        setStatus('You are on the latest version.', 'ok');
      } else {
        setStatus('Could not reach GitHub Pages — check connection.', 'warn');
      }
    } finally {
      fetchBtn.disabled = false;
    }
  });

  reloadBtn?.addEventListener('click', () => {
    onApplyUpdate?.();
  });

  return {
    render,
    setActiveVersion,
    setUpdateReady,
  };
}
