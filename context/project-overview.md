# Project Overview

*Referenced by [README.md](../README.md).*

## Purpose

A free, zero-subscription, mobile-first Hong Kong Cantonese study tool running as a Progressive Web App (PWA) on GitHub Pages — designed as the primary daily practice app with reliable local persistence, strict Cantonese (`zh-HK`) audio locking, and AnkiDroid `.tsv` export as an escape hatch.

## Key Features

- **Template-driven mobile stacked cards** — rendered declaratively from `CardV2` objects and `CARD_TEMPLATES` with zero horizontal markdown tables.
- **Unambiguous Chao pitch contours** — `55`, `25`, `33`, `21`, `23`, `22` colour-coded per syllable with an SVG chart.
- **Strict `zh-HK` audio lock** — detects native Cantonese TTS voices and blocks playback instead of silently falling back to Mandarin.
- **Client-side privacy boundary** — every card has `visibility: "public" | "private"`; private cards reset to hidden on cold launch and are excluded from public exports by default.
- **Flashcards (FSRS-lite)** — front/back toggle (`漢字` or English), `Due today` queue with `Again / Hard / Good / Easy` intervals, category & "Needs review" filters, and decoupled SRS state.
- **Animated stroke order + trace pad** — on-demand Traditional strokes cached offline in IndexedDB with fallback glyph tracing.
- **Quick capture & raw dictionary loader** — Gemini 1-line paste importer plus client-side IndexedDB CC-Canto / Words.hk loader to enrich entries into `CardV2` drafts.
- **Portable data** — safe `v1 → v2` migration, non-destructive starter pack sync, JSON backup/import, one-tap **AnkiDroid TSV export**, and compact Gemini vocab sync.
- **Zero-build, zero-dependency** — native HTML, CSS, and vanilla ES modules cached offline via `sw.js`.

## Hosting & Architecture

- **Host:** GitHub Pages (static root deployment from `main`).
- **Offline:** Split-cache service worker (`sw.js`) precaching the shell, CSS, starter vocab, and every JS module; heavy stroke/dictionary data uses IndexedDB (`canto_studio_db`).
- **State:** Stored client-side in versioned `localStorage` keys (`canto_pocket_studio_cards_v2`, `_srs_v2`, `_prefs_v2`). No backend, no tracking, no paid APIs. See [architecture.md](architecture.md).

*Last updated: 22 Dec 2026*
