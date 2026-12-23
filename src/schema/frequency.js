// Spoken Hong Kong Cantonese frequency tier definitions and pure rarest-word scoring.

import { segmentCantonese } from '../plugins/segmenter.js';

export const FREQ_TIERS = Object.freeze(['core500', 'top1000', 'top3000', 'rare']);

export const FREQ_TIER_LABELS = Object.freeze({
  core500: 'Top 500',
  top1000: 'Top 1k',
  top3000: 'Top 3k',
  rare: 'Rare',
});

export const FREQ_TIER_ORDER = Object.freeze({
  core500: 0,
  top1000: 1,
  top3000: 2,
  rare: 3,
});

export const FREQ_TIER_CUTOFFS = Object.freeze({
  core500: 500,
  top1000: 1000,
  top3000: 3000,
});

const PAREN_RE = /[（(][^）)]*[）)]/g;
const HAN_RUN_RE = /\p{Script=Han}+/gu;

export function rankToTier(rank) {
  const num = Number(rank);
  if (!Number.isFinite(num) || num < 1) return 'rare';
  if (num <= FREQ_TIER_CUTOFFS.core500) return 'core500';
  if (num <= FREQ_TIER_CUTOFFS.top1000) return 'top1000';
  if (num <= FREQ_TIER_CUTOFFS.top3000) return 'top3000';
  return 'rare';
}

export function compareFreqRank(rankA, rankB) {
  const a = Number.isFinite(Number(rankA)) && Number(rankA) >= 1 ? Number(rankA) : Infinity;
  const b = Number.isFinite(Number(rankB)) && Number(rankB) >= 1 ? Number(rankB) : Infinity;
  if (a === b) return 0;
  return a - b;
}

function segmentRunWithLexicon(run, lexicon, maxLen = 4) {
  if (!lexicon || typeof lexicon.has !== 'function') {
    return segmentCantonese(run, { maxLen });
  }
  const tokens = [];
  let i = 0;
  while (i < run.length) {
    let matched = '';
    const limit = Math.min(maxLen, run.length - i);
    for (let len = limit; len >= 2; len -= 1) {
      const candidate = run.slice(i, i + len);
      if (lexicon.has(candidate)) {
        matched = candidate;
        break;
      }
    }
    if (matched) {
      tokens.push(matched);
      i += matched.length;
    } else {
      tokens.push(run[i]);
      i += 1;
    }
  }
  return tokens;
}

function scoreAlternative(alt, lookupRank, { unit, lexicon }) {
  const runs = alt.match(HAN_RUN_RE) || [];
  if (!runs.length) {
    return { rank: null, tier: 'rare', matchedTerm: '', strategy: 'unranked' };
  }

  if (runs.length === 1 && unit !== 'sentence') {
    const exactRank = lookupRank(runs[0]);
    if (Number.isFinite(exactRank) && exactRank >= 1) {
      return {
        rank: exactRank,
        tier: rankToTier(exactRank),
        matchedTerm: runs[0],
        strategy: 'exact',
      };
    }
  }

  let maxRank = -1;
  let rarestTerm = '';
  for (const run of runs) {
    const tokens = segmentRunWithLexicon(run, lexicon);
    for (const token of tokens) {
      const rank = lookupRank(token);
      if (!Number.isFinite(rank) || rank < 1) {
        return {
          rank: null,
          tier: 'rare',
          matchedTerm: token,
          strategy: 'unranked',
        };
      }
      if (rank > maxRank) {
        maxRank = rank;
        rarestTerm = token;
      }
    }
  }

  if (maxRank < 1) {
    return { rank: null, tier: 'rare', matchedTerm: '', strategy: 'unranked' };
  }
  return {
    rank: maxRank,
    tier: rankToTier(maxRank),
    matchedTerm: rarestTerm,
    strategy: 'rarest-word',
  };
}

export function scoreTermFrequency(hanzi, lookupRank, { unit = '', lexicon = null } = {}) {
  const empty = { rank: null, tier: 'rare', matchedTerm: '', strategy: 'unranked' };
  if (typeof lookupRank !== 'function') return empty;
  const cleaned = String(hanzi ?? '').replace(PAREN_RE, ' ').trim();
  if (!cleaned) return empty;

  const alternatives = cleaned.split(/\s*[/／]\s*/).map((s) => s.trim()).filter(Boolean);
  if (!alternatives.length) return empty;

  let best = null;
  for (const alt of alternatives) {
    const scored = scoreAlternative(alt, lookupRank, { unit, lexicon });
    if (!best) {
      best = scored;
      continue;
    }
    if (compareFreqRank(scored.rank, best.rank) < 0) {
      best = scored;
    }
  }
  return best || empty;
}
