// Service worker registration & update controller avoiding missed window.load events.

export function queryWorkerVersion(worker, timeoutMs = 1500) {
  return new Promise((resolve) => {
    if (!worker || typeof globalThis.MessageChannel === 'undefined') {
      resolve(null);
      return;
    }
    const channel = new globalThis.MessageChannel();
    const timer = setTimeout(() => resolve(null), timeoutMs);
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

export function waitForWorkerInstall(worker, timeoutMs = 8000) {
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
      worker.removeEventListener?.('statechange', onStateChange);
      resolve(status);
    };
    const onStateChange = () => {
      if (worker.state === 'installed') done('update-ready');
      else if (worker.state === 'redundant') done('up-to-date');
    };
    const timer = setTimeout(() => done('update-ready'), timeoutMs);
    worker.addEventListener?.('statechange', onStateChange);
  });
}

export function createSwController({
  serviceWorker = globalThis.navigator?.serviceWorker,
  doc = globalThis.document,
  win = globalThis.window,
  appVersion = '',
  appCacheName = '',
  swUrl = './sw.js',
  cooldownMs = 60_000,
  onVersionChange,
  onUpdateReady,
  onUpdateBanner,
} = {}) {
  const report = (activeCache) => onVersionChange?.({ appVersion, activeCache });

  if (!serviceWorker || typeof serviceWorker.register !== 'function') {
    report(null);
    return {
      ensureRegistration: async () => null,
      checkForUpdates: async () => 'unavailable',
      applyUpdate: () => {},
    };
  }

  let registration = null;
  let registrationPromise = null;
  let attachedReg = null;
  let waitingWorker = null;
  let lastUpdateCheck = 0;

  function markUpdateReady(worker) {
    waitingWorker = worker;
    onUpdateBanner?.(worker);
    onUpdateReady?.(true);
  }

  function applyUpdate() {
    const target = waitingWorker || registration?.waiting;
    if (target) target.postMessage({ type: 'SKIP_WAITING' });
  }

  async function refreshActiveVersion(reg = registration) {
    const activeWorker = serviceWorker.controller || reg?.active || null;
    const active = await queryWorkerVersion(activeWorker);
    report(active || appCacheName);
  }

  function attachUpdateListener(reg) {
    if (!reg || attachedReg === reg || typeof reg.addEventListener !== 'function') return;
    attachedReg = reg;
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker || typeof worker.addEventListener !== 'function') return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && serviceWorker.controller) {
          markUpdateReady(worker);
        }
      });
    });
  }

  async function ensureRegistration() {
    if (registration) return registration;
    if (registrationPromise) return registrationPromise;

    registrationPromise = (async () => {
      let reg = null;
      try {
        reg = await serviceWorker.register(swUrl, { updateViaCache: 'none' });
      } catch (err) {
        if (typeof serviceWorker.getRegistration === 'function') {
          try {
            reg = await serviceWorker.getRegistration(swUrl);
          } catch {
            reg = null;
          }
        }
        if (!reg) throw err;
      }
      registration = reg;
      lastUpdateCheck = Date.now();
      attachUpdateListener(reg);
      await refreshActiveVersion(reg);
      if (reg.waiting) markUpdateReady(reg.waiting);
      return reg;
    })().catch(() => {
      registrationPromise = null;
      report(null);
      return null;
    });

    return registrationPromise;
  }

  async function triggerUpdate(force = false) {
    const reg = registration || (await ensureRegistration());
    if (!reg) return 'unavailable';
    const now = Date.now();
    if (!force && now - lastUpdateCheck < cooldownMs) return 'up-to-date';
    lastUpdateCheck = now;
    try {
      await reg.update();
    } catch {
      return 'unavailable';
    }
    if (reg.waiting) {
      markUpdateReady(reg.waiting);
      return 'update-ready';
    }
    if (reg.installing) {
      const installing = reg.installing;
      const status = force ? await waitForWorkerInstall(installing) : 'update-ready';
      if (status === 'update-ready' && (reg.waiting || installing.state === 'installed')) {
        markUpdateReady(reg.waiting || installing);
      }
      return status;
    }
    await refreshActiveVersion(reg);
    return 'up-to-date';
  }

  serviceWorker.addEventListener?.('controllerchange', () => {
    win?.location?.reload?.();
  });

  doc?.addEventListener?.('visibilitychange', () => {
    if (doc.visibilityState === 'visible') triggerUpdate(false);
  });

  win?.addEventListener?.('pageshow', () => {
    triggerUpdate(false);
  });

  if (!doc || doc.readyState !== 'loading') {
    ensureRegistration();
  } else {
    win?.addEventListener?.('load', () => {
      ensureRegistration();
    }, { once: true });
  }

  return {
    ensureRegistration,
    checkForUpdates: () => triggerUpdate(true),
    applyUpdate,
  };
}
