// Offline Word → Common Pairings finder and XSS-safe shelf renderer.

import { compareFreqRank } from '../schema/frequency.js';

const HANZI_CHAR_RE = /\p{Script=Han}/gu;
const JYUTPING_TOKEN_RE = /[a-z]+[1-6]/i;

export function extractSingleHanzi(hanzi) {
  const chars = String(hanzi ?? '').match(HANZI_CHAR_RE) || [];
  return chars.length === 1 ? chars[0] : '';
}

export function isCleanJyutping(jyutping) {
  const jp = String(jyutping ?? '').trim();
  return Boolean(jp && !jp.includes('*') && JYUTPING_TOKEN_RE.test(jp));
}

function truncateGloss(text, maxLen = 56) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function isCompoundMatch(word, rootChar) {
  const clean = String(word ?? '').trim();
  if (!clean || clean === rootChar || !clean.includes(rootChar)) return false;
  const chars = clean.match(HANZI_CHAR_RE) || [];
  return chars.length >= 2 && chars.length <= 4 && chars.length === clean.length;
}

export async function findCommonPairings(
  hanzi,
  { frequency = null, dictionary = null, deckCards = [], limit = 5 } = {},
) {
  const rootChar = extractSingleHanzi(hanzi);
  if (!rootChar) return [];

  const deckByHanzi = new Map();
  for (const card of Array.isArray(deckCards) ? deckCards : []) {
    const key = String(card?.hanzi ?? '').trim();
    if (!key || deckByHanzi.has(key)) continue;
    deckByHanzi.set(key, card);
  }

  const candidates = new Map();

  function addCandidate(rawEntry, sourceHint = '') {
    if (!rawEntry) return;
    const word = String(rawEntry.hanzi ?? '').trim();
    if (!isCompoundMatch(word, rootChar)) return;
    const jyutping = String(rawEntry.jyutping ?? '').trim();
    const meaning = String(rawEntry.meaning ?? '').trim();
    if (!isCleanJyutping(jyutping) || !meaning) return;
    if (candidates.has(word)) return;
    const deckCard = deckByHanzi.get(word) || null;
    candidates.set(word, {
      hanzi: word,
      jyutping,
      meaning,
      entry: sourceHint && !rawEntry.source ? { ...rawEntry, source: sourceHint } : rawEntry,
      inDeck: Boolean(deckCard),
      deckCardId: deckCard?.id || null,
    });
  }

  // 1. Existing in-deck compounds (always instant).
  for (const [word, card] of deckByHanzi.entries()) {
    if (isCompoundMatch(word, rootChar)) addCandidate(card);
  }

  // 2. Top spoken frequency compounds left-joined against loaded dictionary.
  const freqRows = frequency?.getRankedEntries?.({ limit: 0 }) || [];
  const freqHits = [];
  for (const row of freqRows) {
    if (!isCompoundMatch(row?.word, rootChar)) continue;
    freqHits.push(row);
    if (freqHits.length >= 18) break;
  }
  if (freqHits.length && typeof dictionary?.joinRankedWords === 'function') {
    try {
      const joined = await dictionary.joinRankedWords(freqHits, {
        includeFallback: true,
        limit: freqHits.length,
      });
      for (const item of joined.rows || []) {
        if (item?.entry) addCandidate(item.entry);
      }
    } catch {
      // Continue with deck & dictionary hits.
    }
  } else {
    for (const row of freqHits) {
      if (row.jyutping && row.meaning) {
        addCandidate({ hanzi: row.word, jyutping: row.jyutping, meaning: row.meaning, unit: 'word' }, 'cifu');
      }
    }
  }

  // 3. Dictionary compound probes & prefix scan (catches 嗰個, 呢個, 好食, 食飯 even if unranked in Cifu).
  if (typeof dictionary?.findCompoundsForChar === 'function') {
    try {
      const dictHits = await dictionary.findCompoundsForChar(rootChar, { limit: 16 });
      for (const entry of dictHits || []) addCandidate(entry);
    } catch {
      // Degrade cleanly if IndexedDB is unavailable.
    }
  }

  const scored = Array.from(candidates.values()).map((item) => {
    const rank = frequency?.getRank?.(item.hanzi)
      ?? frequency?.scoreEntry?.({ hanzi: item.hanzi, unit: 'word' })?.rank
      ?? null;
    return { ...item, rank: Number.isFinite(Number(rank)) && Number(rank) >= 1 ? Number(rank) : null };
  });

  scored.sort((a, b) => {
    const rankCmp = compareFreqRank(a.rank, b.rank);
    if (rankCmp !== 0) return rankCmp;
    const lenA = a.hanzi.length === 2 ? 0 : 1;
    const lenB = b.hanzi.length === 2 ? 0 : 1;
    if (lenA !== lenB) return lenA - lenB;
    if (a.inDeck !== b.inDeck) return a.inDeck ? -1 : 1;
    return a.hanzi.localeCompare(b.hanzi);
  });

  const max = Math.max(1, Number(limit) || 5);
  return scored.slice(0, max);
}

export function formatPairingCue(pairings = [], limit = 3) {
  const words = (Array.isArray(pairings) ? pairings : [])
    .slice(0, limit)
    .map((p) => String(p?.hanzi ?? '').trim())
    .filter(Boolean);
  return words.length ? `e.g. ${words.join(' · ')}` : '';
}

export function renderPairingsShelf(
  pairings = [],
  { rootChar = '', hkAudioReady = false, doc = document } = {},
) {
  if (!Array.isArray(pairings) || !pairings.length) return null;

  const box = doc.createElement('div');
  box.className = 'pairings-box col';

  const head = doc.createElement('div');
  head.className = 'pairing-cue text-xs muted';
  head.textContent = rootChar ? `Common pairings for ${rootChar}` : 'Common pairings';
  box.append(head);

  for (let i = 0; i < pairings.length; i += 1) {
    const item = pairings[i];
    const row = doc.createElement('div');
    row.className = 'pairing-row';

    const main = doc.createElement('div');
    main.className = 'pairing-main';

    const top = doc.createElement('div');
    top.className = 'row wrap';
    top.style.gap = '6px';
    const hz = doc.createElement('span');
    hz.className = 'text-sm font-semibold';
    hz.textContent = item.hanzi;
    const jp = doc.createElement('span');
    jp.className = 'text-xs mono muted';
    jp.textContent = item.jyutping;
    top.append(hz, jp);
    if (item.rank) {
      const rk = doc.createElement('span');
      rk.className = 'text-xs muted tabular';
      rk.textContent = `#${item.rank}`;
      top.append(rk);
    }

    const gloss = doc.createElement('div');
    gloss.className = 'pairing-gloss text-xs muted';
    gloss.textContent = truncateGloss(item.meaning);
    main.append(top, gloss);

    const actions = doc.createElement('div');
    actions.className = 'row';
    actions.style.gap = '5px';

    const speakBtn = doc.createElement('button');
    speakBtn.type = 'button';
    speakBtn.className = 'btn-sm';
    speakBtn.title = 'Speak pairing (zh-HK only)';
    speakBtn.dataset.pairingAction = 'speak';
    speakBtn.dataset.pairingIndex = String(i);
    speakBtn.textContent = hkAudioReady ? '🔊' : '🔇';
    actions.append(speakBtn);

    if (item.inDeck) {
      const badge = doc.createElement('span');
      badge.className = 'badge ok';
      badge.style.padding = '2px 7px';
      badge.textContent = 'In deck';
      actions.append(badge);
    } else {
      const addBtn = doc.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn-sm';
      addBtn.dataset.pairingAction = 'add';
      addBtn.dataset.pairingIndex = String(i);
      addBtn.textContent = '+ Add';
      actions.append(addBtn);
    }

    row.append(main, actions);
    box.append(row);
  }

  return box;
}
