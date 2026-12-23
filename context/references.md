# References, Credits & Learning Resources

*Referenced by [README.md](../README.md).*

## AI-Assisted Build Transparency

Cantonese Pocket Studio was designed and built with **AI assistance** as a personal, zero-cost Hong Kong Cantonese study PWA. It draws on existing open-source datasets, community dictionaries, and linguistic standards rather than claiming original authorship of underlying language data.

- App design, code, and documentation were drafted and iterated with AI assistance.
- Jyutping romanisation, Chao pitch contours (`55–21`), stroke order paths, FSRS scheduling maths, and dictionary formats come from the upstream projects listed below.
- Audio playback locks strictly to the device's built-in `zh-HK` / `yue` TTS voice; no proprietary recordings are bundled or redistributed.

## Open Packages, Standards & Data Used

| Item | Category | Role in App | Licence | Upstream |
| :--- | :--- | :--- | :--- | :--- |
| `hanzi-writer-data` (`@2.0.1`) | Stroke Data | Traditional Hanzi stroke paths & medians loaded on demand from jsDelivr CDN and cached locally in IndexedDB (not bundled in this repo) | Arphic Public License | [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) |
| Make Me a Hanzi | Stroke Data | Upstream open-source stroke-order graphics dataset (derived from Arphic PL Kaiti fonts); LGPL dictionary data is not used | Arphic PL (graphics) | [makemeahanzi](https://github.com/skishore/makemeahanzi) |
| FSRS | Algorithm | Open-source spaced repetition model adapted into vanilla JS FSRS-lite | MIT | [fsrs4anki](https://github.com/open-spaced-repetition/fsrs4anki) |
| LSHK Jyutping Scheme | Standard | Romanisation standard (`oe`/`eo`, tones `1–6`) enforced across cards and linting | Open Standard | [lshk.org](https://lshk.org/jyutping-scheme/) |
| Chao Tone Letters (`55–21`) | Standard | Five-level pitch contour notation for tone badges and the Tone Guide chart | Academic Standard | [Tone letter](https://en.wikipedia.org/wiki/Tone_letter) |
| Words.hk (粵典) | Dictionary | Colloquial HK Cantonese dictionary linked externally and supported for local user-downloaded import (no data bundled) | Non-Commercial Open Data 1.0 | [words.hk](https://words.hk/) |
| CC-Canto & CC-CEDICT | Dictionary | Open Cantonese/Chinese dictionaries (`CC-Canto` CC BY-SA 3.0; `CC-CEDICT` CC BY-SA 4.0) loaded client-side via 1-tap jsDelivr fetch or local file import (no data bundled) | CC BY-SA 3.0 / 4.0 | [cantonese.org](https://cantonese.org/about.html) |
| CantoDict | Dictionary | External Cantonese character & compound dictionary linked from word/phrase cards only (no data scraped, imported, or bundled) | All Rights Reserved (Link only) | [cantonese.sheik.co.uk](https://www.cantonese.sheik.co.uk/dictionary/) |
| AnkiDroid | Export Target | Supported `.tsv` flashcard export format with strict `{{tts zh_HK:Front}}` audio locking (no AnkiDroid code bundled) | GPL-3.0 | [docs.ankidroid.org](https://docs.ankidroid.org/) |
| HKCanCor / PyCantonese | Spoken Corpus | Primary spoken HK Cantonese corpus (Luke & Wong 2015, CC BY 4.0) powering the compact spoken frequency pack | CC BY 4.0 / MIT | [hkcancor](https://github.com/fcbond/hkcancor) |
| Rime Cantonese | Spoken Lexicon | CanCLID HK Cantonese lexicon weights (`essay-cantonese.txt`, CC BY 4.0; excluding ODbL map data) complementing HKCanCor | CC BY 4.0 (excl. maps) | [rime-cantonese](https://github.com/rime/rime-cantonese) |
| Cifu Spoken *(Optional local fetch)* | Spoken Corpus | Optional client-side IndexedDB frequency list, Jyutping, and fallback glosses loaded via 1-tap jsDelivr fetch or local upload (Lai & Winterstein 2020; never bundled in git) | GPL-3.0 | [Cifu](https://github.com/gwinterstein/Cifu) |

## Fair-Use & Bundling Boundaries

- **Bundled compact pack (with attribution):** **HKCanCor** (`CC BY 4.0`, Luke & Wong 2015) and **Rime Cantonese** non-map lexicon (`CC BY 4.0`, CanCLID) via `scripts/build-freq-pack.py` → `data/freq-hk-spoken.json`.
- **Excluded from bundled packs:** `jyut6ping3.maps.dict.yaml` (`ODbL 1.0`), PyCantonese's `CantoMap` (`GPL-3.0`), `Cifu` (`GPL-3.0` — optional local user upload only), `Words.hk` (`Non-Commercial Open Data 1.0` — outbound links & local user import only), `CC-Canto` / `CC-CEDICT` (`CC BY-SA 3.0 / 4.0` — local user import only), and `CantoDict` (`All Rights Reserved` — outbound links only).

## Cantonese Learning & Training Index

| Resource | Group | Focus | Notes | Link |
| :--- | :--- | :--- | :--- | :--- |
| Words.hk (粵典) | Used in This App | Dictionaries | Colloquial Hong Kong Cantonese dictionary linked from word and phrase cards | [words.hk](https://words.hk/) |
| Words.hk Open Data | Used in This App | Offline Data | Non-Commercial Open Data 1.0 local download compatible with the Dictionary loader | [words.hk/base/hoifong](https://words.hk/base/hoifong/) |
| CC-Canto Downloads | Used in This App | Offline Data | CC-Canto (CC BY-SA 3.0) and CC-CEDICT (CC BY-SA 4.0) downloads for offline import | [cantonese.org/download](https://cantonese.org/download.html) |
| CantoDict | Used in This App | Dictionaries | External web reference linked from cards for character lookups (link only) | [cantonese.sheik.co.uk](https://www.cantonese.sheik.co.uk/dictionary/) |
| PyCantonese & HKCanCor | Used in This App | Spoken Corpora | Spoken HK Cantonese corpus documentation behind the built-in frequency pack | [pycantonese.org](https://pycantonese.org/) |
| AnkiDroid User Manual | Used in This App | Flashcards & Sync | Guide for importing `.tsv` exports and configuring `zh_HK` TTS voices on Android | [docs.ankidroid.org](https://docs.ankidroid.org/) |
| Jyutping.org | Additional Resources | Pronunciation & Tones | Open-source CanCLID interactive HK Jyutping & 6-tone audio guide (MIT) | [jyutping.org/en](https://jyutping.org/en/) |
| LSHK Jyutping Scheme | Additional Resources | Pronunciation & Tones | Official syllable, initial, final, and tone specification | [lshk.org](https://lshk.org/jyutping-scheme/) |
| FSRS Algorithm Guide | Additional Resources | Spaced Repetition | Stability, difficulty, and retrievability behind the Flashcards scheduler | [FSRS Wiki](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm) |

*Last updated: 23 Dec 2026*
