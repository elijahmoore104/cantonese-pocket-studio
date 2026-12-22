// Phase 1 plugin registry wiring Phase 2 extension points behind stable interfaces.

import { createCcCantoAdapter, createWordsHkAdapter } from './dictAdapters.js';
import { createDictionaryManager } from './dictStore.js';
import { createGeminiLineImporter } from './geminiImporter.js';
import { createFsrsLiteScheduler } from './srsFsrs.js';
import { createHanziStrokeProvider } from './strokeProvider.js';

export function createNoopStrokeProvider() {
  return {
    id: 'noop-strokes',
    enabled: false,
    getCharStrokes: async () => null,
    isCached: async () => false,
    prefetchPhrase: async () => ({ cached: 0, skipped: 0 }),
  };
}

export function createPluginRegistry(overrides = {}) {
  return {
    strokes: overrides.strokes || createHanziStrokeProvider(),
    srs: overrides.srs || createFsrsLiteScheduler(),
    geminiImporter: overrides.geminiImporter || createGeminiLineImporter(),
    dictionary:
      overrides.dictionary ||
      createDictionaryManager({ adapters: [createCcCantoAdapter(), createWordsHkAdapter()] }),
  };
}
