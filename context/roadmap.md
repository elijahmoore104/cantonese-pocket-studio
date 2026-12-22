# Roadmap & Consolidation Options

*Referenced by [README.md](../README.md).*

## Current Status

- [x] Mobile stacked card layout with Chao pitch contour badges (`55`–`21`)
- [x] Strict `zh-HK` audio detection (never silently plays Mandarin)
- [x] Flashcards with `漢字` / English front toggle and mastery tracking
- [x] JSON backup/import + one-tap **AnkiDroid TSV export**
- [x] PWA manifest + offline service worker (`sw.js`)

## Open Discussion: Consolidating 3 Tools into 1

Current stack uses three separate places:
1. **Cantonese Pocket Studio** — quick lookup, pitch contours, Gemini prompt sync, flashcards
2. **AnkiDroid** — mature spaced repetition (FSRS), home-screen widgets, offline audio
3. **Pleco (free)** — best stroke-order animations + `Words.hk` / `CC-Canto` dictionary

Next decision: choose which single hub should own daily practice so the other two become optional/background tools. Options to evaluate:
- **PWA-first** (embed free HanziWriter stroke order animations directly inside this app + FSRS-lite scheduling + keep Pleco only as rare offline backup)
- **AnkiDroid-first** (use this app strictly as a lightweight phrase builder / Gemini formatter that exports clean TSV + `zh_HK` TTS templates straight into AnkiDroid)
- **Minimalist hybrid** (keep stroke drilling out of daily card review; learn strokes on demand)

*Last updated: 22 Dec 2026*
