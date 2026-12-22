# Architecture Reference (v2)

*Referenced by [README.md](../README.md).*

## Zero-Build Modular Stack

Native browser ES modules (`<script type="module" src="./src/app.js">`) and split stylesheets (`styles/`). No bundler, no `node_modules`, and no paid services — runs directly from GitHub Pages root (`/`).

## Module Boundaries

- **`src/schema/`** — canonical `CardV2` (`SCHEMA_VERSION = 2`), decoupled `ReviewRecord` / `SrsSnapshot`, tone contour extraction (`55/25/33/21/23/22`), LSHK Jyutping linter, and fail-closed `isPublicCard()` validators.
- **`src/templates/`** — declarative `CARD_TEMPLATES` (`registry.js`), XSS-safe DOM & pure export field renderers (`fields.js`), and slot interpreter (`renderer.js`). Adding, hiding, or reordering fields edits config only.
- **`src/storage/`** — versioned `localStorage` (`canto_pocket_studio_cards_v2`, `_srs_v2`, `_prefs_v2`), lossless `v1 → v2` migrator (`canto_pocket_studio_v1_backup`), non-destructive starter sync, and `canto_studio_db` IndexedDB wrapper (`dict_entries`, `dict_meta`, `strokes`, `audio_blobs`).
- **`src/audio/ttsHk.js`** — strict `zh-HK` / `yue` voice lock; explicitly rejects Mandarin (`zh-CN`, `cmn`, `zh-TW`, `zh-SG`) voices.
- **`src/exporters/`** — fail-closed AnkiDroid `.tsv`, Gemini tutor prompt + compact list, and JSON backup exporters.
- **`src/plugins/`** — `contracts.js` registry (wires live `strokeProvider.js` + `strokeMatcher.js`, `srsFsrs.js` FSRS-lite scheduler, and default `dictAdapters.js` parsers), `srsLegacy.js` (retained legacy mastery fallback), `geminiImporter.js` (1-line parser tied to `CARD_TEMPLATES.geminiLine`), and `dictStore.js` (IndexedDB raw dictionary loader boundary & `CardV2` enricher).
- **`src/ui/`** — lightweight pub/sub state store and focused tab/form/modal views (`dictView.js` offline dictionary loader & enrichment, `geminiPastePanel.js` quick-paste importer, `strokeModal.js` SVG animator & trace pad) using delegated card actions.

## Privacy & Visibility Boundary

- Every card carries `visibility: "public" | "private"` (default `"public"`).
- `data/vocab-starter.json` holds `"public"` cards only (enforced by `scripts/privacy-check.py`).
- Personal/private cards stay strictly client-side in `localStorage`.
- `showPrivate` is ephemeral in-memory state and always resets to hidden on cold launch (`savePrefs()` strips it).
- AnkiDroid `.tsv` and Gemini list exports exclude private cards unconditionally; JSON backup includes them only via an explicit unchecked opt-in box.

## Offline Caching (`sw.js`)

- `APP_CACHE` (`canto-studio-shell-v2.4.0`) precaches the shell, CSS, starter vocab, and every JS module (`updateViaCache: 'none'` on registration).
- `STROKE_CACHE` (`canto-studio-strokes-v1`) caches on-demand `hanzi-writer-data@2.0.1` JSON offline (mirrored in IndexedDB `strokes`) and survives app-shell version bumps.
- `node scripts/verify-sw-assets.mjs` runs in `.githooks/pre-commit` and CI to catch missing, duplicate, or stale precache entries.
- Updates use a controlled `"Update ready"` banner triggering `SKIP_WAITING` so cached ES modules stay version-consistent.

*Last updated: 22 Dec 2026*
