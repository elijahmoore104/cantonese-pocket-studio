# Cantonese Pocket Studio

*Minimal parent router for [cantonese-pocket-studio](https://github.com/elijahmoore104/cantonese-pocket-studio). Follows the modular context structure from `gemini-working-space` so both humans and AI models can orient quickly without loading every file.*

## Core Rule

Read this index first, then open only the specific file(s) needed for your task.

## Context Router

| When you need… | Read this file | Location |
| :--- | :--- | :--- |
| Goals, architecture, PWA hosting, and stack | [project-overview.md](context/project-overview.md) | `context/` |
| Cantonese teaching rules, Chao pitch contours (`55`–`21`), and Jyutping standards | [learning-rules.md](context/learning-rules.md) | `context/` |
| Repo conventions, mobile-first UI rules, and guardrails | [conventions.md](context/conventions.md) | `context/` |
| Consolidation ideas & open roadmap items | [roadmap.md](context/roadmap.md) | `context/` |
| Structured starter vocabulary (JSON) | [vocab-starter.json](data/vocab-starter.json) | `data/` |
| Live GitHub Pages PWA app | [index.html](index.html) | `/` |

## Repository Structure

```text
cantonese-pocket-studio/
├── README.md                 # Minimal router doc (keep lean)
├── index.html                # Self-contained mobile-first PWA (GitHub Pages entry)
├── manifest.json             # Home-screen install metadata (Android / iOS)
├── sw.js                     # Offline service worker cache
├── icon.svg                  # App icon (粵)
├── context/                  # Modular AI-readable context docs
│   ├── project-overview.md
│   ├── learning-rules.md
│   ├── conventions.md
│   └── roadmap.md
└── data/
    └── vocab-starter.json    # Structured starter vocab backup/reference
```

## Quick Install (Android / Chrome / Samsung Internet)

1. Open `https://elijahmoore104.github.io/cantonese-pocket-studio/`
2. Tap **⋮** (Chrome) or **☰** (Samsung Internet) → **Add to Home screen** / **Install app**.
3. Launches fullscreen with offline caching and persistent `localStorage`.

*Last updated: 22 Dec 2026*
