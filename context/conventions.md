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
- **Public repository:** Never commit personal Drive IDs, private tokens, emails, raw dictionary dumps, or unrelated personal project notes.
- **Local pre-commit hook:** Run `sh scripts/install-hooks.sh` once per clone to enable `.githooks/pre-commit`, which runs `python3 scripts/privacy-check.py --staged` (plus `gitleaks` when installed locally and `scripts/verify-sw-assets.mjs` once present).
- **Personal denylist (never committed):** Put literal terms or `regex:<pattern>` lines in gitignored `.privacy-denylist.local` locally, and mirror them base64-encoded into the repository's `PRIVACY_DENYLIST_B64` GitHub Actions secret. Failure output stays redacted.
- **CI enforcement:** `.github/workflows/privacy-check.yml` runs pinned `gitleaks`, `scripts/privacy-check.py --all`, and unit tests on every push to all branches and every pull request.
- **If a secret or private item is accidentally pushed:**
  1. Assume immediate exposure — revoke and rotate any leaked token, key, or URL first.
  2. Rewrite affected history with `git filter-repo`, run `git gc --prune=now`, and force-push affected refs.
  3. Contact GitHub Support to clear cached PR or orphan commit SHAs.
- Ask before deleting files, rewriting `localStorage` schemas without migration, or changing public deployment settings.

*Last updated: 22 Dec 2026*
