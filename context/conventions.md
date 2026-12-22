# Conventions & Guardrails

*Referenced by [README.md](../README.md).*

## Writing & Locale

- **English spelling:** Australian English (British fallback).
- **Date format:** `DD Mon YYYY`.
- **Style:** Direct, practical, scannable on mobile screens. Skip filler text.

## UI & Code Rules

- Keep the app zero-dependency (self-contained HTML/CSS/JS) so offline caching and GitHub Pages stay reliable.
- Support both system light and dark themes automatically via `prefers-color-scheme`.
- Keep minimum readable text at `12px` and touch targets generous for one-handed phone use.
- Bump the cache version string in `sw.js` whenever updating `index.html` so installed PWAs pick up changes.

## Maintenance & Privacy Guardrails

- Keep `README.md` minimal — add detailed docs under `context/` and register them in the router table.
- **Public repository:** Never commit personal Drive IDs, private tokens, emails, or unrelated personal project notes.
- Ask before deleting files, rewriting `localStorage` schemas without migration, or changing public deployment settings.

*Last updated: 22 Dec 2026*
