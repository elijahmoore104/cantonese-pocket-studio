// Offline Word → Common Pairings & mini-lesson pattern finder and XSS-safe shelf renderer.

import { compareFreqRank } from '../schema/frequency.js';
import { cleanDictionaryGloss } from '../schema/gloss.js';
import { getLessonPatterns, hasLessonPatterns } from './lessonPatterns.js';

const HANZI_CHAR_RE = /\p{Script=Han}/gu;
const JYUTPING_TOKEN_RE = /[a-z]+[1-6]/i;
const JYUTPING_ALL_RE = /[a-z]+[1-6]/gi;

export function extractSingleHanzi(hanzi) {
  const chars = String(hanzi ?? '').match(HANZI_CHAR_RE) || [];
  return chars.length === 1 ? chars[0] : '';
}

export function extractPairingTarget(hanzi) {
  const chars = String(hanzi ?? '').match(HANZI_CHAR_RE) || [];
  if (chars.length === 1) return chars[0];
  const joined = chars.join('');
  return joined && hasLessonPatterns(joined) ? joined : '';
}

export function isCleanJyutping(jyutping) {
  const jp = String(jyutping ?? '').trim();
  return Boolean(jp && !jp.includes('*') && JYUTPING_TOKEN_RE.test(jp));
}

function extractRootSyllables(jyutping) {
  const raw = String(jyutping ?? '').toLowerCase();
  const matches = raw.match(JYUTPING_ALL_RE) || [];
  return Array.from(new Set(matches));
}

function doesReadingAlign(word, candidateJp, rootChar, rootSyllables) {
  if (!rootChar || !Array.isArray(rootSyllables) || !rootSyllables.length) return null;
  const jpTokens = String(candidateJp ?? '').toLowerCase().match(JYUTPING_ALL_RE) || [];
  if (!jpTokens.length) return null;
  const hanChars = String(word ?? '').match(HANZI_CHAR_RE) || [];
  if (hanChars.length === jpTokens.length) {
    let found = false;
    for (let i = 0; i < hanChars.length; i += 1) {
      if (hanChars[i] === rootChar) {
        found = true;
        if (rootSyllables.includes(jpTokens[i])) return true;
      }
    }
    if (found) return false;
  }
  return rootSyllables.some((syl) => jpTokens.includes(syl));
}

function truncateGloss(text, maxLen = 56) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function isCompoundMatch(word, target, { isSingleChar = true } = {}) {
  const clean = String(word ?? '').trim();
  if (!clean || clean === target || !clean.includes(target)) return false;
  const chars = clean.match(HANZI_CHAR_RE) || [];
  const maxLen = isSingleChar ? 4 : 5;
  return chars.length >= 2 && chars.length <= maxLen && chars.length === clean.length;
}

export async function findCommonPairings(
  hanzi,
  {
    rootJyutping = '',
    frequency = null,
    dictionary = null,
    deckCards = [],
    limit = 6,
    includeLessonPatterns = true,
  } = {},
) {
  const target = extractPairingTarget(hanzi);
  if (!target) return [];
  const rootChar = extractSingleHanzi(hanzi);
  const isSingleChar = Boolean(rootChar);
  const rootSyllables = extractRootSyllables(rootJyutping);
  const preferredSyl = rootSyllables[0] || '';

  const deckByHanzi = new Map();
  for (const card of Array.isArray(deckCards) ? deckCards : []) {
    const key = String(card?.hanzi ?? '').trim();
    if (!key || deckByHanzi.has(key)) continue;
    deckByHanzi.set(key, card);
  }

  const dictCandidates = new Map();

  function addDictCandidate(rawEntry, sourceHint = '') {
    if (!rawEntry) return;
    const word = String(rawEntry.hanzi ?? '').trim();
    if (!isCompoundMatch(word, target, { isSingleChar })) return;
    const jyutping = String(rawEntry.jyutping ?? '').trim();
    const meaning = String(rawEntry.meaning ?? '').trim();
    if (!isCleanJyutping(jyutping) || !meaning) return;
    const readingMatch = isSingleChar ? doesReadingAlign(word, jyutping, rootChar, rootSyllables) : null;
    const prev = dictCandidates.get(word);
    if (prev) {
      if (prev.readingMatch !== true && readingMatch === true) {
        dictCandidates.set(word, {
          hanzi: word,
          jyutping,
          meaning,
          entry: sourceHint && !rawEntry.source ? { ...rawEntry, source: sourceHint } : rawEntry,
          inDeck: prev.inDeck,
          deckCardId: prev.deckCardId,
          readingMatch,
        });
      }
      return;
    }
    const deckCard = deckByHanzi.get(word) || null;
    dictCandidates.set(word, {
      hanzi: word,
      jyutping,
      meaning,
      entry: sourceHint && !rawEntry.source ? { ...rawEntry, source: sourceHint } : rawEntry,
      inDeck: Boolean(deckCard),
      deckCardId: deckCard?.id || null,
      readingMatch,
    });
  }

  // 1. Existing in-deck compounds (always instant).
  for (const [word, card] of deckByHanzi.entries()) {
    if (isCompoundMatch(word, target, { isSingleChar })) addDictCandidate(card);
  }

  // 2. Top spoken frequency compounds left-joined against loaded dictionary.
  const freqRows = frequency?.getRankedEntries?.({ limit: 0 }) || [];
  const freqHits = [];
  for (const row of freqRows) {
    if (!isCompoundMatch(row?.word, target, { isSingleChar })) continue;
    freqHits.push(row);
    if (freqHits.length >= 24) break;
  }
  if (freqHits.length && typeof dictionary?.joinRankedWords === 'function') {
    try {
      const joined = await dictionary.joinRankedWords(freqHits, {
        includeFallback: true,
        limit: freqHits.length,
      });
      for (const item of joined.rows || []) {
        if (item?.entry) addDictCandidate(item.entry);
      }
    } catch {
      // Continue with deck & dictionary hits.
    }
  } else {
    for (const row of freqHits) {
      if (row.jyutping && row.meaning) {
        addDictCandidate({ hanzi: row.word, jyutping: row.jyutping, meaning: row.meaning, unit: 'word' }, 'cifu');
      }
    }
  }

  // 3. Dictionary any-position compound lookup (by_char + expanded probes + prefix scan).
  if (isSingleChar && typeof dictionary?.findCompoundsForChar === 'function') {
    try {
      const dictHits = await dictionary.findCompoundsForChar(rootChar, {
        limit: 24,
        preferredCharJyutping: preferredSyl,
      });
      for (const entry of dictHits || []) addDictCandidate(entry);
    } catch {
      // Degrade cleanly if IndexedDB is unavailable.
    }
  }

  const getRank = (word) => {
    const rank = frequency?.getRank?.(word)
      ?? frequency?.scoreEntry?.({ hanzi: word, unit: 'word' })?.rank
      ?? null;
    return Number.isFinite(Number(rank)) && Number(rank) >= 1 ? Number(rank) : null;
  };

  const scoredDict = Array.from(dictCandidates.values()).map((item) => ({
    ...item,
    rank: getRank(item.hanzi),
    isLesson: false,
    lessonRole: '',
  }));

  scoredDict.sort((a, b) => {
    const rA = a.readingMatch === true ? 0 : a.readingMatch === false ? 2 : 1;
    const rB = b.readingMatch === true ? 0 : b.readingMatch === false ? 2 : 1;
    if (rA !== rB) return rA - rB;
    const rankCmp = compareFreqRank(a.rank, b.rank);
    if (rankCmp !== 0) return rankCmp;
    const lenA = a.hanzi.length === 2 ? 0 : 1;
    const lenB = b.hanzi.length === 2 ? 0 : 1;
    if (lenA !== lenB) return lenA - lenB;
    if (a.inDeck !== b.inDeck) return a.inDeck ? -1 : 1;
    return a.hanzi.localeCompare(b.hanzi);
  });

  const max = Math.max(1, Number(limit) || 6);
  const rawLessons = includeLessonPatterns ? getLessonPatterns(target, { rootJyutping }) : [];
  if (!rawLessons.length) return scoredDict.slice(0, max);

  const dictByWord = new Map(scoredDict.map((item) => [item.hanzi, item]));
  const lessonItems = rawLessons.map((pat, idx) => {
    const matched = dictByWord.get(pat.hanzi);
    const readingMatch = isSingleChar ? doesReadingAlign(pat.hanzi, pat.jyutping, rootChar, rootSyllables) : null;
    if (matched) {
      return {
        ...matched,
        meaning: pat.meaning,
        lessonRole: pat.lessonRole,
        isLesson: false,
        readingMatch: matched.readingMatch ?? readingMatch,
        _order: idx,
      };
    }
    const deckCard = deckByHanzi.get(pat.hanzi) || null;
    return {
      hanzi: pat.hanzi,
      jyutping: pat.jyutping,
      meaning: pat.meaning,
      entry: {
        hanzi: pat.hanzi,
        jyutping: pat.jyutping,
        meaning: pat.meaning,
        unit: pat.unit || 'phrase',
        notes: 'Lesson pattern',
        source: 'user',
        isLessonPattern: true,
      },
      inDeck: Boolean(deckCard),
      deckCardId: deckCard?.id || null,
      rank: getRank(pat.hanzi),
      isLesson: true,
      lessonRole: pat.lessonRole,
      readingMatch,
      _order: idx,
    };
  });

  lessonItems.sort((a, b) => {
    const rA = a.readingMatch === false ? 1 : 0;
    const rB = b.readingMatch === false ? 1 : 0;
    if (rA !== rB) return rA - rB;
    return a._order - b._order;
  });

  const out = [];
  const used = new Set();
  const lessonHead = lessonItems.slice(0, Math.min(4, lessonItems.length, max));
  for (const item of lessonHead) {
    const { _order, ...clean } = item;
    out.push(clean);
    used.add(clean.hanzi);
  }
  const alignedDict = scoredDict.filter((item) => item.readingMatch !== false);
  const mismatchedDict = scoredDict.filter((item) => item.readingMatch === false);
  for (const item of alignedDict) {
    if (out.length >= max) break;
    if (used.has(item.hanzi)) continue;
    out.push(item);
    used.add(item.hanzi);
  }
  const lessonTail = lessonItems.slice(lessonHead.length);
  for (const item of lessonTail) {
    if (out.length >= max) break;
    if (item.readingMatch === false || used.has(item.hanzi)) continue;
    const { _order, ...clean } = item;
    out.push(clean);
    used.add(clean.hanzi);
  }
  for (const item of mismatchedDict) {
    if (out.length >= max) break;
    if (used.has(item.hanzi)) continue;
    out.push(item);
    used.add(item.hanzi);
  }
  for (const item of lessonTail) {
    if (out.length >= max) break;
    if (used.has(item.hanzi)) continue;
    const { _order, ...clean } = item;
    out.push(clean);
    used.add(clean.hanzi);
  }
  return out;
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

  const hasLessons = pairings.some((p) => Boolean(p?.lessonRole || p?.isLesson));
  const head = doc.createElement('div');
  head.className = 'pairing-cue text-xs muted';
  const labelPrefix = hasLessons ? 'Common pairings & patterns' : 'Common pairings';
  head.textContent = rootChar ? `${labelPrefix} for ${rootChar}` : labelPrefix;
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
    if (item.lessonRole || item.isLesson) {
      const role = doc.createElement('span');
      role.className = 'tag-pill pill-lesson';
      role.textContent = item.lessonRole || 'Lesson';
      top.append(role);
    }
    if (item.rank) {
      const rk = doc.createElement('span');
      rk.className = 'text-xs muted tabular';
      rk.textContent = `#${item.rank}`;
      top.append(rk);
    }

    const gloss = doc.createElement('div');
    gloss.className = 'pairing-gloss text-xs muted';
    gloss.textContent = !item.isLesson && !item.lessonRole
      ? cleanDictionaryGloss(item.meaning, {
          hanzi: item.hanzi,
          jyutping: item.jyutping,
          maxLen: 60,
        })
      : truncateGloss(item.meaning);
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
