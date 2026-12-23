# References, Credits & Learning Resources

*Referenced by [README.md](../README.md).*

## AI-Assisted Build Transparency

Cantonese Pocket Studio was designed and built with **AI assistance** as a personal, zero-cost Hong Kong Cantonese study PWA. It runs entirely on open web standards and draws upon existing open-source packages, community dictionaries, and linguistic standards rather than claiming original authorship of underlying language data.

- Code, architecture, and documentation were drafted and iterated with AI coding assistance and checked via automated unit tests, `verify-sw-assets.mjs`, `scripts/privacy-check.py`, and `gitleaks`.
- Jyutping romanisation, Chao pitch contours (`55–21`), stroke order paths, FSRS scheduling maths, and dictionary formats come from the upstream projects listed below.
- Audio playback locks strictly to the device's built-in `zh-HK` / `yue` TTS voice; no proprietary recordings are bundled or redistributed.

## Software, Packages, Algorithms & Data Used

| Item | Category | Role in App | Licence | Upstream |
| :--- | :--- | :--- | :--- | :--- |
| `hanzi-writer-data` (`@2.0.1`) | Stroke Data | Traditional Hanzi stroke paths & medians loaded on demand via jsDelivr CDN and cached in IndexedDB | LGPL-3.0 / Arphic | [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) |
| Make Me a Hanzi | Stroke Data | Upstream open-source stroke & radical dataset behind `hanzi-writer-data` | LGPL-3.0 / Arphic | [makemeahanzi](https://github.com/skishore/makemeahanzi) |
| FSRS | Algorithm | Open-source spaced repetition model adapted into vanilla JS FSRS-lite | MIT | [fsrs4anki](https://github.com/open-spaced-repetition/fsrs4anki) |
| LSHK Jyutping Scheme | Standard | Romanisation standard (`oe`/`eo`, tones `1–6`) enforced across cards and linting | Open Standard | [lshk.org](https://lshk.org/jyutping-scheme/) |
| Chao Tone Letters (`55–21`) | Standard | Five-level pitch contour notation for tone badges and the Tone Guide chart | Academic Standard | [Tone letter](https://en.wikipedia.org/wiki/Tone_letter) |
| Words.hk (粵典) | Dictionary | Colloquial HK Cantonese dictionary linked from cards and supported by offline import | Words.hk Open Data | [words.hk](https://words.hk/) |
| CC-Canto & CC-CEDICT | Dictionary | Open Cantonese/Chinese dictionary format supported by IndexedDB import | CC BY-SA 3.0 | [cantonese.org](https://cantonese.org/about.html) |
| CantoDict | Dictionary | External Cantonese character & compound reference linked from cards | Web Reference | [cantonese.sheik.co.uk](https://www.cantonese.sheik.co.uk/dictionary/) |
| AnkiDroid | Export Target | Supported `.tsv` export target with strict `{{tts zh_HK:Front}}` audio lock | GPL-3.0 | [docs.ankidroid.org](https://docs.ankidroid.org/) |
| Google Gemini | AI Workflow | Optional AI tutor prompt workflow and 1-line paste-to-card format | External AI Tool | [gemini.google.com](https://gemini.google.com/) |
| Gitleaks | CI Security | Automated secret-leak scanner run in GitHub Actions CI | MIT | [gitleaks](https://github.com/gitleaks/gitleaks) |
| Web Platform & GitHub Pages | Runtime & Hosting | Native ES modules, Web Speech API (`zh-HK`/`yue`), IndexedDB, Service Worker & static hosting | Open Web Standards | [MDN PWA Docs](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps) |
| HKCanCor / PyCantonese *(Planned PR 3.4+)* | Spoken Corpus | Planned primary spoken HK Cantonese corpus for high-frequency-first tiers | CC BY 4.0 | [pycantonese.org](https://pycantonese.org/) |
| Rime Cantonese *(Planned PR 3.4+)* | Spoken Lexicon | Planned permissive HK Cantonese lexicon complementing HKCanCor | CC BY 4.0 | [rime-cantonese](https://github.com/rime/rime-cantonese) |
| Cifu Spoken *(Planned PR 3.4+, client-side)* | Spoken Corpus | Planned optional client-side IndexedDB frequency-list upload (never bundled in git) | GPL-3.0 | [Cifu](https://github.com/gwinterstein/Cifu) |

## Cantonese Learning & Training Index

| Resource | Focus | Notes | Link |
| :--- | :--- | :--- | :--- |
| Jyutping.org | Pronunciation & Tones | Interactive HK Cantonese Jyutping & 6-tone audio guide | [jyutping.org/en](https://jyutping.org/en/) |
| LSHK Jyutping Scheme | Pronunciation & Tones | Official syllable, initial, final, and tone specification | [lshk.org](https://lshk.org/jyutping-scheme/) |
| Words.hk (粵典) | Dictionaries | Colloquial HK Cantonese dictionary with spoken examples & Jyutping | [words.hk](https://words.hk/) |
| Words.hk Open Data | Offline Data | Downloadable dataset compatible with the offline Dictionary loader | [words.hk/base/hoifong](https://words.hk/base/hoifong/) |
| CC-Canto Downloads | Offline Data | Downloadable CC-Canto dictionary files for offline IndexedDB import | [cantonese.org/download](https://cantonese.org/download.html) |
| CantoDict | Dictionaries | Character stroke/radical lookup and compound cross-references | [cantonese.sheik.co.uk](https://www.cantonese.sheik.co.uk/dictionary/) |
| PyCantonese & HKCanCor | Spoken Corpora | Open spoken HK Cantonese corpus documentation & NLP reference | [pycantonese.org](https://pycantonese.org/) |
| FSRS Algorithm Guide | Spaced Repetition | Stability, difficulty, and retrievability behind the Flashcards scheduler | [FSRS Wiki](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm) |
| AnkiDroid User Manual | Flashcards & Sync | Importing `.tsv` files and configuring `zh_HK` TTS voices on Android | [docs.ankidroid.org](https://docs.ankidroid.org/) |

*Last updated: 23 Dec 2026*
