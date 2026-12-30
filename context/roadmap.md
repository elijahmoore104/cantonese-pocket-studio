# Roadmap & Locked Decisions

*Referenced by [README.md](../README.md).*

## Locked End State

- **Primary daily app:** Cantonese Pocket Studio PWA.
- **Escape hatch:** Keep clean AnkiDroid `.tsv` export (`{{tts zh_HK:Front}}`) permanently supported.
- **Privacy:** `visibility: "public" | "private"` on every card; private cards stay client-side only, reset to hidden on cold launch, and are excluded from public exports by default.
- **Dictionary boundary:** Client-side IndexedDB loader for user-supplied raw dictionary files (never bundled in git).
- **Branch safety:** Free GitHub Ruleset on `main` requiring PR + passing `privacy-check` CI.

## Phase 1 — Guardrails, Schema v2 & Modular Refactor

- [x] **PR 1.1:** Deterministic privacy scanner, `.githooks/pre-commit`, and GitHub Actions CI (`gitleaks` + `privacy-check.py`)
- [x] **PR 1.2:** `CardV2` schema, decoupled SRS state, safe `v1 → v2` migration, hybrid storage layer, and upgraded `data/vocab-starter.json`
- [x] **PR 1.3:** Declarative template registry, modular CSS/UI split, visibility toggle, non-destructive starter sync, split-cache `sw.js`, and `verify-sw-assets.mjs`
- [x] **PR 1.4:** Phase 2 plugin interfaces (`StrokeProvider`, `SrsScheduler`, `parseGeminiLine`, `DictionaryStore` boundary)

## Phase 2 — Daily-Driver Features (Priority Order)

- [x] **1. Animated stroke order + trace pad (PR 2.1)** — on-demand `hanzi-writer-data@2.0.1` cached offline in IndexedDB + `STROKE_CACHE`, with graceful fallback glyph tracing for missing HK characters (e.g. `冇`) and pluggable `baseUrl` for HK-EDB later.
- [x] **2. Real SRS scheduling (PR 2.2)** — FSRS-lite (`Again / Hard / Good / Easy`) with dynamic interval previews, `Due today` queue, and 7-day seed carry-over for legacy mastery.
- [x] **3. Gemini 1-line paste-to-card importer (PR 2.3)** — mobile quick-paste drawer parsing `Traditional | Jyutping | Meaning | Literal | Note` (plus Markdown formatting/table rows) with live Chao contour previews, LSHK linting, duplicate checks, and Public/Private toggle.
- [x] **4. Client-side raw dictionary loader (PR 2.4)** — CC-Canto & Words.hk parsers into IndexedDB with live lookup, Chao pitch pills, and `CardV2` enrichment flow.

## Backlog — Bugs & Polish (PR 2.5)

- [x] **Bug — Dictionary `🔊` warning false positive (`src/ui/dictView.js`):** `audio.speak()` in `src/audio/ttsHk.js` returns a boolean (`true`/`false`), not `{ ok }`, so tapping `🔊` on a Dictionary result plays `zh-HK` audio without falsely showing the "No HK Voice" warning banner.
- [x] **UX — Strokes discoverability (`src/templates/renderer.js`):** Updated collapsed card hint (`"Tap for strokes, notes & links ▾"`) and added a compact `Strokes` button directly on collapsed `Phrases` cards.
- [x] **PWA — Build version indicator & smoother SW updates (`src/app.js`, `sw.js`, `src/version.js`):** Displays the active app-shell version in `Prompt & Sync` with a manual check button and triggers debounced `registration.update()` on resume.
- [x] **Bug — Fetch updates false "GitHub Pages unavailable" (PR 3.3d):** `registerServiceWorker()` waited on `window.load` after async boot, leaving `registration` null when `load` had already fired. Extracted `src/storage/swUpdates.js` to register immediately when `readyState !== 'loading'` and ensure registration on manual Fetch updates.

## Phase 3 Features

- [x] **Dictionary & Card Taxonomy Tags (Unit & Part of Speech) — PR 3.1 & PR 3.2:**
  - **Unit / granularity tag:** `word | phrase | sentence` on `CardV2` (staying `schemaVersion: 2`), Words.hk parsing, starter deck annotations, and `segmenter.js` component-word chips (with offline dictionary hand-off or `Words.hk ↗` fallback; raw whole-sentence links hidden on `sentence` cards).
  - **Part of Speech (POS) tags:** Multi-tag `noun`, `verb`, `adjective`, `adverb`, `particle`, `classifier`, `pronoun`, `interjection` mapped from Words.hk labels, filterable in `Phrases` and `Dictionary`, and exported in AnkiDroid TSV tags.
- [x] **Mobile App Menu Redesign & Fetch Updates (PR 3.3a):**
  - Replaced top scrolling tab strip with a fixed 4-item bottom navigation bar (`Phrases`, `Cards`, `Dict`, `More`) with safe-area padding for Samsung S26 Ultra.
  - Added a clean `More` menu hub grouping `Tone Guide`, `Prompt & Sync`, and an **App & Updates** card with active shell version, prominent **Fetch updates** button, update indicator dot, and **Reload now** action.
- [x] **References, Credits & Learning Resources Index (PR 3.3b & PR 3.3c):**
  - Explicit transparency note stating Cantonese Pocket Studio was built using AI assistance and draws on existing open standards, packages, and datasets (devtools and work-environment items excluded from user-facing lists).
  - Centralised, licence-audited index in both [references.md](references.md) (registered in `README.md`) and the bundled **Resources** bottom-nav tab (`Tones · Learn · Credits` via `src/data/references.js`, `src/ui/referencesView.js`), leaving `More` focused on `Prompt & Sync` and `App & Updates`.
- [x] **Spoken Cantonese Frequency Distribution & High-Frequency-First Learning (PR 3.4 & PR 3.5):**
  - Built reproducible compact `CC BY 4.0` pack (`scripts/build-freq-pack.py` → `data/freq-hk-spoken.json`, `6,000` words, `50.3 KiB`) from **HKCanCor** (`Luke & Wong 2015`) + **Rime Cantonese** non-map lexicon (`CanCLID`); excludes `ODbL` map data, `CantoMap`, and `Cifu` (optional local client-side IDB upload only).
  - Grouped words into **Top 500 / Top 1k / Top 3k / Rare** tiers with rarest-word sentence scoring (`src/schema/frequency.js`) and IndexedDB v3 persistence (`src/plugins/frequencyStore.js`).
  - Added tier pills, filters, **Group by tier** in `Phrases`, **Common first** sort & local Cifu upload in `Dictionary`, and persisted **New: Common first** queue ordering in `Flashcards`.
- [x] **Field-Level Dictionary Provenance & Attribution (PR 3.6):**
  - Additive optional `provenance` object on `CardV2` (staying `schemaVersion: 2`) recording upstream source/licence (`CC-Canto` `CC BY-SA 3.0`, `Words.hk` `Non-Commercial Open Data 1.0`, or local custom import), `importedFields`, `editedFields`, and `addedFields` via `src/schema/provenance.js`.
  - Captures initial provenance in `enrichRawEntryToCardDraft`, reconciles edits/additions on every save (`state.saveCard`), shows a form hint, renders clickable attribution on expanded cards (`provenanceNote`), preserves provenance in JSON backups, and emits `src:<upstream>` tags in AnkiDroid TSV exports.

## Phase 4 — Dictionary & Daily-Study Polish

- [x] **CC-Canto Parser Fix & 1-Tap Client-Side Fetch (PR 4.1):**
  - Fixed `createCcCantoAdapter` to handle trailing `# adapted from cc-cedict` comments (`8,882` previously skipped lines including `冇` and `嘅`), extract inline POS markers, and merge duplicate `(hanzi, jyutping)` glosses (`34,335` lines → `33,316` unique entries).
  - Added `REMOTE_DICTIONARY_PACKS` + `importFromRemote()` (`src/plugins/dictStore.js`) and a **Fetch CC-Canto (~1 MB)** button in `Dict` fetching the pinned `2017-02-02` `CC BY-SA 3.0` release via CORS-enabled jsDelivr (with `raw.githubusercontent.com` fallback) directly into device-local IndexedDB — zero dictionary data committed to git.
- [x] **Cifu 1-Tap Fetch, Indexed Frequency Left Join & Top 500 Study Deck Builder (PR 4.2):**
  - Added 1-tap **Fetch Cifu Spoken (~1.5 MB)** (`REMOTE_FREQUENCY_PACKS`, pinned `Cifu-v1.txt` `GPL-3.0` over jsDelivr, zero bytes in git) storing normalised spaced Jyutping & English glosses in IndexedDB `freq_entries`.
  - Added single-transaction `queryBatchByIndex()`, `joinRankedWords()` (aligning readings with Cifu spoken Jyutping + Cifu fallback for ~120 CC-Canto gaps), fixed rank-ordered tier browsing in `Dict`, and added the **Core 500** category + batch **Top 500 Study Deck** seeder with honest field-level provenance (`CC-Canto` / `Words.hk` / `Cifu Spoken`).
- [x] **Bug — Flashcard rating resets to start of list (PR 4.3):** Kept `quizIndex` at the current slot (clamped on wrap) when rating in `Due`/`Review` modes and deferred future `Again (10m)` learn-ahead cards behind remaining due/new cards (`deferLearnAhead: true`).
- [x] **Digestible Tag Groups after ingestion (PR 4.4):** Split Core 500 into rank bands (`Top 1–50` … `Top 451–500`) and study-role tags (`glue`, `single-char`, `compound`), filterable in `Phrases` & `Cards`, with 1-tap retro-organisation for already-loaded decks.
- [x] **Word → Common Pairings learning loop (PR 4.5):** Show top 3–5 offline spoken pairings on 1-character cards (`唔` → `唔係 · 唔好`, `個` → `一個 · 邊個 · 嗰個`) with `🔊` & `+ Add`, and auto-queue matching in-deck pairings right after mastering the root character.
- [x] **Any-position, reading-matched & lesson-pattern pairings (PR 4.6):** Added IndexedDB v4 `by_char` multi-entry index + expanded probes, reading alignment (`ge3` ahead of `koi3`), and deterministic spoken HK mini-lesson patterns (`src/plugins/lessonPatterns.js` — `我有 / 我要 / 你有 / 佢哋有 / 唔要 / 要唔要 / 我嘅 / 你嘅 / 佢嘅 / 食咗`, honest `source: 'user'` provenance when added).
- [x] **Cleaner, beginner-friendly card glosses (PR 4.7):** Added non-destructive `src/schema/gloss.js` (curated core HK spoken glosses + algorithmic cleaner stripping `Mandarin equivalent:`, `CL:`, `M:`, surnames, archaic/off-topic senses, and `(verb) 1.` noise) across `Phrases`, `Cards`, `Dict`, `Pairings`, and Anki export while keeping raw `card.meaning` verbatim behind an expandable `Full dictionary gloss` toggle.
- [x] **Hard-to-master word scoring & Study tab (PR 4.8):** Replaced the 4-tier manual Flashcard rating buttons with `mastery-v1` (`src/plugins/wordMastery.js` — `0–100` score, `24 pt/day` anti-cramming cap, `>= 5` recalls / `>= 3` days / `>= 3` streak gate for Mastered, `-14 pt` penalty + `4h` cooldown, overdue decay, balanced `2 weak : 1 strong` scheduling), bundled `Study` (`Lessons · Flashcards · Vocab`), and added `vocabView.js` + `lessonProgress.js`.
- [x] **Duolingo-style audio lessons & two-way vocab sync (PR 4.9):** Added 2 units / 6 spoken HK lessons (`src/data/lessons.js`, 30 words, 36 tile-segmented sentences), sound-cue fill-in-the-blank & tile-build engine (`src/plugins/lessonEngine.js`), and interactive runner (`src/ui/lessonsView.js`) with `0.7×` slow replay, toggleable Jyutping hints, retries, XP/combo/stars/streak, dynamic balanced **Practice My Learned Words** drills, and automatic sync into Learned Vocab & `Phrases`.
- [x] **Interactive App Guide & Find Materials tutorial (PR 4.10):** Added dismissible first-run banner, header `? Guide` shortcut, `More → App Guide & Finding Materials` entry, 6-step guided tour (`src/data/tutorial.js`), and searchable 12-item **Find Materials** directory (`src/ui/tutorialModal.js`) with 1-tap deep links and persisted `prefs.tutorialDismissed`.
- [x] **Milk Tea & Neon theme + Editorial Paper-Cut Rainbow Lorikeet (PR 4.11):** Added accessible **Cha Chaan Teng Milk Tea & Neon** light/dark tokens (`styles/tokens.css`, `src/ui/theme.js`) with header toggle + `System / Light / Dark` picker in `More → Appearance & Pocket Pal` (persisted `prefs.themeMode`), plus modular **Editorial Paper-Cut Rainbow Lorikeet** SVG (`src/ui/mascot.js`, rich deep-indigo face for crisp contrast, 4 reactive moods) across Welcome Banner, App Guide, Audio Lessons, Flashcards, and `More`.
- [x] **Café Cat & Border Collie Pocket Pals + 3-pal switcher (PR 4.12):** Added matching **Editorial Paper-Cut Café Cat** (ginger-and-cream tabby with study notebook) and **Border Collie** (slate-charcoal coat, teal collar, gold bell, perked ears when listening) SVGs in `src/ui/mascot.js`, enabled full `lorikeet | cat | collie` persistence via `prefs.mascotId`, and upgraded `More → Appearance & Pocket Pal` with a 3-column SVG picker.
- [x] **Progress Dashboard & Persistent Storage Hardening (PR 4.13):** Added `navigator.storage.persist()` request, quota/byte visibility, safe `localStorage` quota error handling (`src/storage/persistence.js`, `src/storage/localStore.js`, `#storageErrorBanner`), 14-day backup reminder + quick public JSON backup in **More → Storage & Backup**, unified `dailyActivity` + `longestStreak` + `getEffectiveStreak` across Flashcards & Lessons (`src/schema/lessonProgress.js`, `src/schema/progressStats.js`), Daily Progress goal selector + 14-day heatmap + Core 500 dual progress bar in **Study → Vocab**, and fixed `importJson` to sync `lessonProgress` immediately.
- [x] **Unit 3 · Numbers & Counting lessons + Key rules warm-up (v2.28.0):** Added 4 guided audio lessons (`u3-l1`–`u3-l4`, 20 words, 24 sentences covering general counting 1–10, `一個` vs `呢個`, `兩個` vs `二個`, and ordinals `第一`/`第二`/`第三`), warm-up **Key rules** callout box & per-word usage notes (`src/ui/lessonsView.js`, `styles/components.css`), synced vocab `notes` into newly added deck cards (`src/ui/state.js`), counting/ordinal mini-lesson patterns (`src/plugins/lessonPatterns.js`), and clean number gloss overrides (`src/schema/gloss.js`).
- [x] **Unit 4 · Colours & Shapes + Daily Cantonese Journal & Grammar Marker (v2.29.0):** Added 3 guided audio lessons (`u4-l1`–`u4-l3`, 15 words, 18 sentences covering colours, shades, and shapes) with `色`/`形` patterns and gloss overrides; added `Study → Journal` (`src/schema/journal.js`, `src/plugins/journalMarker.js`, `src/ui/journalView.js`) with daily writing streak & 14-day dot strip, fail-closed `canto_pocket_studio_journal_v1` storage, offline spoken HK grammar/word marker (`Fix` / `HK Tip` / `Jyutping` + 1-tap `Apply fix`), manual & dictionary word capture into `Phrases` & Learned Vocab, and Gemini AI Grammar Marker copy/paste loop.

### Backlog — Next Up (Prioritised)

- [ ] **Daily study controls & HK audio speed (High):** Add a `0.7× / 0.88× / 1.0×` `zh-HK` speech-rate toggle (`prefs.speechRate`), a daily review counter (`Reviewed today`), and an optional daily new-card cap for `Due today`.
- [ ] **Tone minimal-pair / confusable-word callouts (Medium-High):** Auto-highlight near-identical same-syllable / different-tone cards already in the deck (e.g. `係 hai6` vs `喺 hai2`, `買 maai5` vs `賣 maai6`, `個 go3` vs `嗰 go2`) on flipped cards.
- [ ] **Quick Edit from Flashcards back (Medium):** Add a compact `Edit` action directly on flipped flashcards to add `phonetic`, `literal`, or `notes` mid-review without leaving `Cards`.
- [ ] **Curated HK Travel & Conversational phrase pack (Medium):** Optional public pack (~30–50 multi-word phrases for Dining / Cha Chaan Teng, MTR & Directions, Prices & Polite Requests) linking directly to Core 500 words.

## Phase 5 — Technical Extensions

- [ ] **HK-EDB stroke-order plug-in:** Support Hong Kong-standard stroke animations alongside `hanzi-writer-data` for HK-specific characters (`冇`, `嘅`, `啲`).
- [ ] **Dictionary personal overlays (`dict_overlays` in IndexedDB):** Attach personal `phonetic`, `literal`, or `notes` directly to raw dictionary entries (keyed by `upstreamId`) without promoting every entry to Flashcards.

*Last updated: 30 Dec 2026*
