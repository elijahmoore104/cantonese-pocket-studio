#!/usr/bin/env python3
"""Builds compact CC BY 4.0 spoken HK Cantonese frequency pack (data/freq-hk-spoken.json).

Sources (both CC BY 4.0):
  1. HKCanCor (Luke & Wong 2015) — https://github.com/fcbond/hkcancor
  2. Rime Cantonese essay-cantonese.txt (CanCLID; excludes ODbL maps) — https://github.com/rime/rime-cantonese
"""

from collections import Counter
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import re
import urllib.request
import zipfile

HKCANCOR_URL = 'https://raw.githubusercontent.com/fcbond/hkcancor/master/data/hkcancor-utf8.zip'
RIME_ESSAY_URL = 'https://raw.githubusercontent.com/rime/rime-cantonese/main/essay-cantonese.txt'
OUT_PATH = Path(__file__).resolve().parent.parent / 'data' / 'freq-hk-spoken.json'

HAN_ONLY_RE = re.compile(r'^[\u3400-\u9FFF\U00020000-\U0002FFFF]+$')
HK_TOKEN_RE = re.compile(r'^([^\s/]+)/([^/]+)/([^/\s]*)')

HK_WEIGHT = 0.60
RIME_WEIGHT = 0.40
RRF_K = 80.0
HK_MIN_COUNT = 2
RIME_TOP_LIMIT = 15000
PACK_WORD_LIMIT = 6000


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={'User-Agent': 'cantonese-pocket-studio-pack-builder/1.0'})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def parse_hkcancor(zip_bytes: bytes) -> dict[str, int]:
    counts: Counter[str] = Counter()
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        for name in zf.namelist():
            if name.endswith('/'):
                continue
            text = zf.read(name).decode('utf-8', errors='replace')
            for line in text.splitlines():
                s = line.strip()
                if not s or s.startswith('<'):
                    continue
                for part in s.split():
                    m = HK_TOKEN_RE.match(part)
                    if not m:
                        continue
                    word, pos = m.group(1), m.group(2)
                    if pos.startswith('w') or not HAN_ONLY_RE.match(word):
                        continue
                    counts[word] += 1
    ranked = sorted(
        ((c, w) for w, c in counts.items() if c >= HK_MIN_COUNT),
        key=lambda item: (-item[0], item[1]),
    )
    return {w: idx + 1 for idx, (_, w) in enumerate(ranked)}


def parse_rime_essay(raw_bytes: bytes) -> dict[str, int]:
    weights: dict[str, int] = {}
    for line in raw_bytes.decode('utf-8', errors='replace').splitlines():
        parts = line.split('\t')
        if len(parts) < 2:
            continue
        word = parts[0].strip()
        if not HAN_ONLY_RE.match(word):
            continue
        try:
            weight = int(parts[1].strip())
        except ValueError:
            continue
        if weight > 0 and weight > weights.get(word, 0):
            weights[word] = weight
    ranked = sorted(weights.items(), key=lambda item: (-item[1], item[0]))[:RIME_TOP_LIMIT]
    return {w: idx + 1 for idx, (w, _) in enumerate(ranked)}


def build_pack(hk_ranks: dict[str, int], rime_ranks: dict[str, int]) -> dict:
    candidates = set(hk_ranks) | set(rime_ranks)
    scored = []
    for word in candidates:
        score = 0.0
        if word in hk_ranks:
            score += HK_WEIGHT / (RRF_K + hk_ranks[word])
        if word in rime_ranks:
            score += RIME_WEIGHT / (RRF_K + rime_ranks[word])
        scored.append((-score, word))
    scored.sort()
    words = [word for _, word in scored[:PACK_WORD_LIMIT]]
    return {
        'version': 1,
        'generatedAt': datetime.now(timezone.utc).strftime('%Y-%m-%d'),
        'sources': [
            'HKCanCor (CC BY 4.0, Luke & Wong 2015)',
            'Rime Cantonese essay-cantonese.txt (CC BY 4.0, CanCLID; excludes ODbL maps)',
        ],
        'tiers': {
            'core500': 500,
            'top1000': 1000,
            'top3000': 3000,
        },
        'words': words,
    }


def main() -> None:
    print('Fetching HKCanCor (CC BY 4.0)...')
    hk_ranks = parse_hkcancor(fetch_bytes(HKCANCOR_URL))
    print(f'  HKCanCor eligible words (count >= {HK_MIN_COUNT}): {len(hk_ranks)}')

    print('Fetching Rime Cantonese essay-cantonese.txt (CC BY 4.0)...')
    rime_ranks = parse_rime_essay(fetch_bytes(RIME_ESSAY_URL))
    print(f'  Rime Cantonese top words kept: {len(rime_ranks)}')

    pack = build_pack(hk_ranks, rime_ranks)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(pack, ensure_ascii=False, separators=(',', ':')) + '\n'
    OUT_PATH.write_text(payload, encoding='utf-8')
    size_bytes = OUT_PATH.stat().st_size
    print(f'Wrote {OUT_PATH} ({len(pack["words"])} words, {size_bytes:,} bytes / {size_bytes / 1024:.1f} KiB)')


if __name__ == '__main__':
    main()
