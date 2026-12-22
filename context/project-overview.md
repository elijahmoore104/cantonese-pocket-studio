# Project Overview

*Referenced by [README.md](../README.md).*

## Purpose

A free, zero-subscription, mobile-first Hong Kong Cantonese study tool built to run as a Progressive Web App (PWA) on GitHub Pages — designed for quick phone use, reliable `localStorage` persistence, and strict Cantonese (`zh-HK`) audio checking.

## Key Features

- **Mobile stacked cards** — no cramped horizontal markdown tables.
- **Unambiguous Chao pitch contours** — `55`, `25`, `33`, `21`, `23`, `22` colour-coded per syllable with an inline SVG chart.
- **Strict `zh-HK` audio lock** — detects native Cantonese TTS voices and blocks playback instead of silently falling back to Mandarin (`zh-CN`).
- **Flashcards** — front/back toggle (`漢字` or English), category filter, "Needs review" filter, and local mastery tracking.
- **Portable data** — `localStorage` persistence, JSON backup/import, **one-tap AnkiDroid TSV export**, and compact vocab-list copy for Gemini sessions.
- **Zero external runtime dependencies** — pure HTML, CSS, and vanilla JavaScript so it loads instantly and works offline via `sw.js`.

## Hosting & Architecture

- **Host:** GitHub Pages (static root deployment from `main`).
- **Offline:** Service worker (`sw.js`) caches `index.html`, `manifest.json`, `icon.svg`, and `data/vocab-starter.json`.
- **State:** Stored client-side in `localStorage` under key `canto_pocket_studio_v1`. No backend, no tracking, no paid APIs.

*Last updated: 22 Dec 2026*
