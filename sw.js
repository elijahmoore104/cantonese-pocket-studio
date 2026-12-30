// Split app-shell cache and persistent stroke cache (survives shell version bumps).
const APP_CACHE = 'canto-studio-shell-v2.29.0';
const STROKE_CACHE = 'canto-studio-strokes-v1';
const STROKE_CDN_PREFIX = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@';
const KEEP_CACHES = new Set([APP_CACHE, STROKE_CACHE]);

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './data/vocab-starter.json',
  './data/freq-hk-spoken.json',
  './styles/tokens.css',
  './styles/base.css',
  './styles/components.css',
  './src/app.js',
  './src/version.js',
  './src/data/references.js',
  './src/data/lessons.js',
  './src/data/tutorial.js',
  './src/schema/tones.js',
  './src/schema/taxonomy.js',
  './src/schema/frequency.js',
  './src/schema/gloss.js',
  './src/schema/provenance.js',
  './src/schema/studyGroups.js',
  './src/schema/card.js',
  './src/schema/review.js',
  './src/schema/lessonProgress.js',
  './src/schema/journal.js',
  './src/schema/progressStats.js',
  './src/schema/validate.js',
  './src/storage/keys.js',
  './src/storage/migrate.js',
  './src/storage/localStore.js',
  './src/storage/persistence.js',
  './src/storage/idb.js',
  './src/storage/swUpdates.js',
  './src/templates/registry.js',
  './src/templates/fields.js',
  './src/templates/renderer.js',
  './src/audio/ttsHk.js',
  './src/exporters/ankiTsv.js',
  './src/exporters/geminiSync.js',
  './src/exporters/jsonBackup.js',
  './src/plugins/contracts.js',
  './src/plugins/srsFsrs.js',
  './src/plugins/srsLegacy.js',
  './src/plugins/wordMastery.js',
  './src/plugins/geminiImporter.js',
  './src/plugins/segmenter.js',
  './src/plugins/lessonPatterns.js',
  './src/plugins/lessonEngine.js',
  './src/plugins/journalMarker.js',
  './src/plugins/pairings.js',
  './src/plugins/frequencyStore.js',
  './src/plugins/dictAdapters.js',
  './src/plugins/dictStore.js',
  './src/plugins/strokeMatcher.js',
  './src/plugins/strokeProvider.js',
  './src/ui/state.js',
  './src/ui/nav.js',
  './src/ui/theme.js',
  './src/ui/mascot.js',
  './src/ui/visibilityToggle.js',
  './src/ui/cardForm.js',
  './src/ui/geminiPastePanel.js',
  './src/ui/browseView.js',
  './src/ui/dictView.js',
  './src/ui/lessonsView.js',
  './src/ui/flashcardView.js',
  './src/ui/vocabView.js',
  './src/ui/journalView.js',
  './src/ui/strokeModal.js',
  './src/ui/toneGuideView.js',
  './src/ui/tutorialModal.js',
  './src/ui/syncView.js',
  './src/ui/moreView.js',
  './src/ui/referencesView.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(ASSETS)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'GET_VERSION') {
    event.ports?.[0]?.postMessage({ version: APP_CACHE });
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  if (req.url.startsWith(STROKE_CDN_PREFIX)) {
    event.respondWith(
      caches.open(STROKE_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          });
        }),
      ),
    );
    return;
  }

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'));
    }),
  );
});
