# Cantonese Pocket Studio

*Minimal parent router for [cantonese-pocket-studio](https://github.com/elijahmoore104/cantonese-pocket-studio). Follows a modular context layout so both humans and AI models can orient quickly without loading every file.*

## Core Rule

Read this index first, then open only the specific file(s) needed for your task.

## Context Router

| When you need… | Read this file | Location |
| :--- | :--- | :--- |
| Goals, PWA hosting, and feature summary | [project-overview.md](context/project-overview.md) | `context/` |
| Card v2 schema, templates, visibility boundary, and SW caching | [architecture.md](context/architecture.md) | `context/` |
| Cantonese teaching rules, Chao pitch contours (`55`–`21`), and Jyutping standards | [learning-rules.md](context/learning-rules.md) | `context/` |
| Repo conventions, privacy guardrails, and hook setup | [conventions.md](context/conventions.md) | `context/` |
| AI-build disclosure, upstream credits, licences, and Cantonese learning links | [references.md](context/references.md) | `context/` |
| Phase roadmap & locked consolidation decisions | [roadmap.md](context/roadmap.md) | `context/` |
| Structured starter vocabulary (`schemaVersion: 2`) | [vocab-starter.json](data/vocab-starter.json) | `data/` |
| Live GitHub Pages PWA shell | [index.html](index.html) | `/` |

## Repository Structure

```text
cantonese-pocket-studio/
├── README.md                 # Minimal router doc (keep lean)
├── index.html                # Lean PWA shell (ES module entry)
├── manifest.json             # Home-screen install metadata
├── sw.js                     # Split-cache service worker
├── icon.svg                  # App icon (粵)
├── styles/                   # tokens.css, base.css, components.css
├── src/                      # data/, schema/, templates/, storage/, audio/, exporters/, plugins/, ui/, app.js
├── data/vocab-starter.json   # Single source of truth (v2, public cards only)
├── context/                  # Modular AI-readable context docs
├── scripts/                  # privacy-check.py, install-hooks.sh, verify-sw-assets.mjs
└── tests/                    # Python privacy tests + Node 22 unit tests
```

## Quick Install (Android / Chrome / Samsung Internet)

1. Open `https://elijahmoore104.github.io/cantonese-pocket-studio/`
2. Tap **⋮** (Chrome) or **☰** (Samsung Internet) → **Add to Home screen** / **Install app**.
3. Launches fullscreen with offline caching and persistent `localStorage`.

*Last updated: 23 Dec 2026*
