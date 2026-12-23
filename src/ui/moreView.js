// More menu hub view with navigation rows and prominent Fetch updates control.

export function mountMoreView({ app, appVersion, onCheckUpdate, onApplyUpdate, onOpenTutorial }) {
  const section = document.getElementById('tab-more');
  const versionBadge = document.getElementById('moreVersionBadge');
  const swNote = document.getElementById('moreSwNote');
  const updateStatus = document.getElementById('moreUpdateStatus');
  const fetchBtn = document.getElementById('fetchUpdatesBtn');
  const reloadBtn = document.getElementById('moreReloadBtn');
  const navDot = document.getElementById('moreUpdateDot');
  const guideBtn = document.getElementById('openTutorialFromMoreBtn');

  if (versionBadge && appVersion) versionBadge.textContent = `v${appVersion}`;

  guideBtn?.addEventListener('click', () => {
    onOpenTutorial?.('tour');
  });

  section?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-open-tab]');
    if (btn) app.setTab(btn.dataset.openTab);
  });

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
    setActiveVersion,
    setUpdateReady,
  };
}
