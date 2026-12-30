# Architecture Reference (v2)

*Referenced by [README.md](../README.md).*

## Zero-Build Modular Stack

Native browser ES modules (`<script type="module" src="./src/app.js">`) and split stylesheets (`styles/`). No bundler, no `node_modules`, and no paid services — runs directly from GitHub Pages root (`/`).

## Module Boundaries

- **`src/schema/`** — canonical `CardV2` (`SCHEMA_VERSION = 2` with additive `unit`, `pos`, and optional `provenance`), `gloss.js` (non-destructive beginner-friendly dictionary gloss cleaner & core HK overrides), `provenance.js` (field-level upstream dictionary attribution & edit/add tracking), `studyGroups.js` (Core 500 rank bands & study-role tags), `taxonomy.js` (English/Words.hk Chinese POS & unit normalisation), `frequency.js` (spoken HK Cantonese tiers & rarest-word scoring), decoupled `ReviewRecord` / `SrsSnapshot` (with additive `mastery-v1` score/streak/day gates), `lessonProgress.js` (XP, daily streak, completion records, anti-repeat `recentCardIds`), `journal.js` (daily journal entries, streak & 14-day strip helpers), tone contour extraction (`55/25/33/21/23/22`), LSHK Jyutping linter, and fail-closed `isPublicCard()` validators.
- **`src/templates/`** — declarative `CARD_TEMPLATES` (`registry.js`), XSS-safe DOM & pure export field renderers (`fields.js` including mastery score pill, frequency tier pill, `taxonomyPills`, `componentWords`, `fullGloss`, and `provenanceNote`), and slot interpreter (`renderer.js` with collapsed `Strokes` shortcut). Adding, hiding, or reordering fields edits config only.
- **`src/storage/`** — versioned `localStorage` (`canto_pocket_studio_cards_v2`, `_srs_v2`, `_prefs_v2` including `highFreqFirst` and `pairingsNext`, `canto_pocket_studio_lessons_v1`, `canto_pocket_studio_journal_v1`), lossless `v1 → v2` migrator (`canto_pocket_studio_v1_backup`), non-destructive starter sync, `swUpdates.js` service-worker registration/update controller, and `canto_studio_db` IndexedDB v4 wrapper (`dict_entries` with `by_unit` / `by_pos` / `by_char` indexes, `dict_meta`, `freq_entries` with `by_rank`, `freq_meta`, `strokes`, `audio_blobs`, plus `queryBatchByIndex`).
- **`src/audio/ttsHk.js`** — strict `zh-HK` / `yue` voice lock; explicitly rejects Mandarin (`zh-CN`, `cmn`, `zh-TW`, `zh-SG`) voices.
- **`src/exporters/`** — fail-closed AnkiDroid `.tsv` (includes `category`, `unit`, `pos`, `tags`, and `src:<upstream>` when provenance is present), Gemini tutor prompt + compact list, and JSON backup exporters (strips private card IDs from `lessonProgress.recentCardIds` and excludes `journal` unless `includePrivate: true`).
- **`src/plugins/`** — `contracts.js` registry (wires live `strokeProvider.js` + `strokeMatcher.js`, default `wordMastery.js` `mastery-v1` 0–100 scoring engine with anti-cramming caps & balanced scheduling, `srsFsrs.js` retained scheduler + `formatInterval`, `segmenter.js` longest-match HK Cantonese segmenter, `lessonPatterns.js` deterministic spoken HK mini-lesson pattern synthesiser, `lessonEngine.js` sound-cue fill-in-the-blank & tile-build exercise generator, `journalMarker.js` offline spoken HK grammar & word marker plus Gemini AI marker prompt builder, `pairings.js` offline any-position, reading-matched Word → Common Pairings finder & shelf renderer, `frequencyStore.js` CC BY 4.0 pack + 1-tap Cifu jsDelivr fetch/upload with Jyutping & glosses, and default `dictAdapters.js` parsers with CC-Canto trailing-comment & inline POS support), `srsLegacy.js` (retained legacy mastery fallback), `geminiImporter.js` (1-line parser tied to `CARD_TEMPLATES.geminiLine`), and `dictStore.js` (IndexedDB raw dictionary loader boundary, duplicate-gloss merging, 1-tap CC-Canto fetch, indexed frequency left join, `findCompoundsForChar` with `by_char` + expanded probes & reading alignment, Top 500 seed builder, taxonomy/frequency filtering, & `CardV2` enricher).
- **`src/data/`** — frozen `references.js` containing AI-build disclosure, audited upstream credits/licences, and grouped Cantonese learning links (mirrored in `context/references.md`), `lessons.js` (4 units, 13 spoken HK Cantonese lessons, 65 core words, 78 tile-segmented sentences), and `tutorial.js` (6-step guided tour & 13-item Find Materials directory).
- **`src/ui/`** — lightweight pub/sub state store, `nav.js` bottom-nav routing (`Phrases · Study · Dict · Resources · More`, with `Study` sub-tabs `Lessons · Flashcards · Vocab · Journal`), and focused tab/form/modal views (`browseView.js` taxonomy/frequency/tag-group filters, tier grouping & pairings shelf, `lessonsView.js` Duolingo-style path, warm-up, sound-cue runner, retries & summary, `flashcardView.js` 2-button mastery scorecard (`Missed it` / `Got it`), score bar, tag-group filter, **New: Common first**, **Pairings: On** queue reinforcement & tier badge, `vocabView.js` live Learned Vocabulary list with mastery bars & filters, `journalView.js` daily streak writing journal with offline grammar/word marker, manual/dictionary word capture, and Gemini AI feedback loop, `referencesView.js` bundled `Tones · Learn · Credits` switcher, `moreView.js` `Prompt & Sync`, App Guide & Fetch updates, `dictView.js` offline dictionary loader, 1-tap CC-Canto & Cifu fetch, Top 500 Study Deck builder, retro tag organiser, filtering & enrichment, `geminiPastePanel.js` quick-paste importer, `strokeModal.js` SVG animator & trace pad, `tutorialModal.js` interactive App Guide & searchable Find Materials modal) using delegated card actions.

## Privacy & Visibility Boundary

- Every card carries `visibility: "public" | "private"` (default `"public"`).
- `data/vocab-starter.json` holds `"public"` cards only (enforced by `scripts/privacy-check.py`).
- Personal/private cards and Daily Journal entries stay strictly client-side in `localStorage`.
- `showPrivate` is ephemeral in-memory state and always resets to hidden on cold launch (`savePrefs()` strips it).
- AnkiDroid `.tsv` and Gemini list exports exclude private cards unconditionally; JSON backup includes private cards and `journal` only via an explicit unchecked opt-in box.

## Offline Caching (`sw.js`)

- `APP_CACHE` (`canto-studio-shell-v2.29.0`, synced with `src/version.js`) precaches the shell, CSS, starter vocab, compact CC BY 4.0 spoken frequency pack (`data/freq-hk-spoken.json`), and every JS module (`updateViaCache: 'none'` on registration, plus debounced `registration.update()` on resume and manual **Fetch updates** in `More`).
- `STROKE_CACHE` (`canto-studio-strokes-v1`) caches on-demand `hanzi-writer-data@2.0.1` JSON offline (mirrored in IndexedDB `strokes`) and survives app-shell version bumps.
- `node scripts/verify-sw-assets.mjs` runs in `.githooks/pre-commit` and CI to catch missing, duplicate, stale precache entries, or `APP_CACHE` / `src/version.js` drift.
- Updates use a controlled `"Update ready"` banner and `More → Reload now` triggering `SKIP_WAITING` so cached ES modules stay version-consistent.

*Last updated: 30 Dec 2026*
