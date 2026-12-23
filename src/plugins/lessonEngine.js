// Pure sound-cue lesson exercise builder, answer evaluator, and summary scorer.

import { listAllLessonSentences } from '../data/lessons.js';
import { getLessonPatterns } from './lessonPatterns.js';
import { isCardLearned } from './wordMastery.js';

const DEFAULT_DISTRACTORS = Object.freeze([
  { hanzi: '我', jyutping: 'ngo5', meaning: 'I; me' },
  { hanzi: '你', jyutping: 'nei5', meaning: 'you' },
  { hanzi: '佢', jyutping: 'keoi5', meaning: 'he; she; it' },
  { hanzi: '係', jyutping: 'hai6', meaning: 'to be; yes' },
  { hanzi: '有', jyutping: 'jau5', meaning: 'to have' },
  { hanzi: '冇', jyutping: 'mou5', meaning: 'not have' },
  { hanzi: '要', jyutping: 'jiu3', meaning: 'to want' },
  { hanzi: '去', jyutping: 'heoi3', meaning: 'to go' },
  { hanzi: '好', jyutping: 'hou2', meaning: 'good; okay' },
  { hanzi: '嘅', jyutping: 'ge3', meaning: 'possessive particle' },
]);

const HANZI_RE = /\p{Script=Han}/gu;
const JP_TOKEN_RE = /[a-z]+[1-6]/gi;

function shuffle(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function stripPunct(text) {
  return (String(text ?? '').match(HANZI_RE) || []).join('');
}

function pickUniqueDistractors(excludeSet, pools, needed, rng) {
  const candidates = [];
  const seen = new Set(excludeSet);
  for (const pool of pools) {
    for (const item of pool || []) {
      const hz = String(item?.hanzi ?? '').trim();
      if (!hz || seen.has(hz)) continue;
      seen.add(hz);
      candidates.push({
        hanzi: hz,
        jyutping: String(item.jyutping || '').trim(),
        meaning: String(item.meaning || '').trim(),
      });
    }
  }
  return shuffle(candidates, rng).slice(0, needed);
}

function makeBlankExercise(id, sent, blankIndex, distractorPools, rng, { prompt = 'Listen & fill in the missing word', cardId = null } = {}) {
  const tokens = sent.tokens.map((t) => ({ hanzi: t.hanzi, jyutping: t.jyutping || '' }));
  const answer = tokens[blankIndex];
  const exclude = new Set([answer.hanzi, ...tokens.map((t) => t.hanzi)]);
  let distractors = pickUniqueDistractors(exclude, distractorPools, 3, rng);
  if (distractors.length < 3) {
    const allowSentenceReuse = new Set([answer.hanzi]);
    distractors = [
      ...distractors,
      ...pickUniqueDistractors(
        new Set([...allowSentenceReuse, ...distractors.map((d) => d.hanzi)]),
        distractorPools,
        3 - distractors.length,
        rng,
      ),
    ];
  }
  const choices = shuffle(
    [{ hanzi: answer.hanzi, jyutping: answer.jyutping, meaning: answer.meaning || '' }, ...distractors],
    rng,
  );
  return {
    id,
    type: 'audio-blank',
    prompt,
    audioText: sent.hanzi,
    jyutping: sent.jyutping,
    meaning: sent.meaning,
    targetHanzi: answer.hanzi,
    cardId,
    tokens,
    blankIndex,
    answer,
    choices,
  };
}

function makeBuildExercise(id, sent, distractorPools, rng, { prompt = 'Listen & build the sentence', cardId = null } = {}) {
  const tokens = sent.tokens.map((t) => ({ hanzi: t.hanzi, jyutping: t.jyutping || '' }));
  const exclude = new Set(tokens.map((t) => t.hanzi));
  const extra = pickUniqueDistractors(exclude, distractorPools, Math.min(3, Math.max(2, 6 - tokens.length)), rng);
  const bank = shuffle([...tokens, ...extra], rng).map((t, idx) => ({
    uid: `${id}-t${idx}`,
    hanzi: t.hanzi,
    jyutping: t.jyutping,
  }));
  return {
    id,
    type: 'audio-build',
    prompt,
    audioText: sent.hanzi,
    jyutping: sent.jyutping,
    meaning: sent.meaning,
    targetHanzi: sent.targetHanzi || tokens[0]?.hanzi || '',
    cardId,
    tokens,
    bank,
  };
}

function makeListeningFallbackExercise(id, card, distractorPools, rng) {
  const answer = { hanzi: card.hanzi, jyutping: card.jyutping || '', meaning: card.meaning || '' };
  const distractors = pickUniqueDistractors(new Set([card.hanzi]), distractorPools, 3, rng);
  const choices = shuffle([answer, ...distractors], rng);
  return {
    id,
    type: 'audio-blank',
    prompt: 'Listen to the Cantonese word — pick the match',
    audioText: card.hanzi,
    jyutping: card.jyutping || '',
    meaning: card.meaning || '',
    targetHanzi: card.hanzi,
    cardId: card.id || null,
    isWordMatch: true,
    tokens: [{ hanzi: card.hanzi, jyutping: card.jyutping || '' }],
    blankIndex: 0,
    answer,
    choices,
  };
}

function splitPatternTokens(pattern, targetHanzi, targetJp) {
  const word = stripPunct(pattern?.hanzi);
  const idx = word.indexOf(targetHanzi);
  if (idx < 0 || word === targetHanzi) return null;
  const jpTokens = String(pattern.jyutping ?? '').toLowerCase().match(JP_TOKEN_RE) || [];
  const chars = word.match(HANZI_RE) || [];
  if (chars.length !== jpTokens.length) return null;

  const targetLen = (targetHanzi.match(HANZI_RE) || []).length;
  const parts = [];
  if (idx > 0) {
    parts.push({ hanzi: chars.slice(0, idx).join(''), jyutping: jpTokens.slice(0, idx).join(' ') });
  }
  const blankIndex = parts.length;
  parts.push({
    hanzi: targetHanzi,
    jyutping: jpTokens.slice(idx, idx + targetLen).join(' ') || targetJp || '',
  });
  if (idx + targetLen < chars.length) {
    parts.push({
      hanzi: chars.slice(idx + targetLen).join(''),
      jyutping: jpTokens.slice(idx + targetLen).join(' '),
    });
  }
  if (parts.length < 2) return null;
  return { tokens: parts, blankIndex };
}

function findCardPhraseMatch(card, deckCards, segmenter) {
  const target = stripPunct(card.hanzi);
  if (!target) return null;
  for (const other of deckCards) {
    if (!other || other.id === card.id) continue;
    const raw = stripPunct(other.hanzi);
    if (!raw || raw === target || !raw.includes(target) || raw.length > 8) continue;
    const segTerms = typeof segmenter?.getCardTerms === 'function'
      ? segmenter.getCardTerms(other)
      : [];
    const tokens = [];
    if (segTerms.length >= 2 && segTerms.includes(target)) {
      for (const term of segTerms) tokens.push({ hanzi: term, jyutping: '' });
    } else {
      const idx = raw.indexOf(target);
      if (idx > 0) tokens.push({ hanzi: raw.slice(0, idx), jyutping: '' });
      tokens.push({ hanzi: target, jyutping: card.jyutping || '' });
      if (idx + target.length < raw.length) tokens.push({ hanzi: raw.slice(idx + target.length), jyutping: '' });
    }
    const blankIndex = tokens.findIndex((t) => t.hanzi === target);
    if (tokens.length >= 2 && blankIndex >= 0) {
      return {
        sent: {
          hanzi: other.hanzi,
          jyutping: other.jyutping || '',
          meaning: other.meaning || '',
          targetHanzi: target,
          tokens,
        },
        blankIndex,
      };
    }
  }
  return null;
}

export function buildGuidedLessonSession(lesson, { deckCards = [], rng = Math.random } = {}) {
  if (!lesson || !Array.isArray(lesson.sentences) || !lesson.sentences.length) {
    return null;
  }
  const distractorPools = [lesson.vocab, deckCards, DEFAULT_DISTRACTORS];
  const sents = lesson.sentences;
  const exercises = [];

  // 5 Listen & Fill-in-the-Blank drills covering lesson sentences.
  for (let i = 0; i < Math.min(5, sents.length); i += 1) {
    exercises.push(makeBlankExercise(`${lesson.id}-b${i}`, sents[i], sents[i].blankIndex, distractorPools, rng));
  }

  // 3 Listen & Build Sentence drills (prefer later + varied sentences).
  const buildOrder = sents.length >= 6
    ? [sents[0], sents[3], sents[5]]
    : sents.slice(0, 3);
  for (let i = 0; i < buildOrder.length; i += 1) {
    exercises.push(makeBuildExercise(`${lesson.id}-t${i}`, buildOrder[i], distractorPools, rng));
  }

  return {
    id: lesson.id,
    mode: 'guided',
    lessonId: lesson.id,
    lessonTag: lesson.tag || '',
    title: lesson.title,
    vocab: lesson.vocab,
    exercises,
    totalUnique: exercises.length,
  };
}

export function buildPracticeLessonSession({
  cards = [],
  srsRecords = {},
  recentCardIds = [],
  scheduler,
  segmenter = null,
  focusCardId = null,
  now = new Date().toISOString(),
  count = 8,
  rng = Math.random,
} = {}) {
  const visible = Array.isArray(cards) ? cards.filter((c) => c && c.hanzi) : [];
  if (!visible.length) return null;

  const learned = visible.filter((c) => isCardLearned(srsRecords[c.id]));
  const pool = learned.length >= 3 ? learned : visible;

  let selected = [];
  if (focusCardId) {
    const focus = visible.find((c) => c.id === focusCardId);
    if (focus) selected.push(focus);
  }
  const restPool = selected.length ? pool.filter((c) => c.id !== selected[0].id) : pool;
  const need = Math.max(0, Math.min(count, pool.length) - selected.length);
  if (need > 0) {
    const picked = typeof scheduler?.selectBalancedDrillCards === 'function'
      ? scheduler.selectBalancedDrillCards(restPool, srsRecords, now, { count: need, recentIds: recentCardIds })
      : shuffle(restPool, rng).slice(0, need);
    selected = [...selected, ...picked];
  }

  const allSentences = listAllLessonSentences();
  const distractorPools = [selected, visible, DEFAULT_DISTRACTORS];
  const exercises = [];
  const perTargetCount = new Map();
  const usedSentIds = new Set();

  for (let i = 0; i < selected.length; i += 1) {
    const card = selected[i];
    const targetHz = stripPunct(card.hanzi);
    if ((perTargetCount.get(targetHz) || 0) >= 2) continue;

    // Source 1: Guided curriculum sentence containing this word.
    const sentMatch = allSentences.find(
      (s) => !usedSentIds.has(s.id) && s.tokens.some((t) => t.hanzi === targetHz),
    );
    if (sentMatch) {
      usedSentIds.add(sentMatch.id);
      const blankIdx = sentMatch.tokens.findIndex((t) => t.hanzi === targetHz);
      const useBuild = i % 3 === 2 && sentMatch.tokens.length >= 3;
      exercises.push(
        useBuild
          ? makeBuildExercise(`prac-${i}`, { ...sentMatch, targetHanzi: targetHz }, distractorPools, rng, { cardId: card.id })
          : makeBlankExercise(`prac-${i}`, sentMatch, blankIdx, distractorPools, rng, { cardId: card.id }),
      );
      perTargetCount.set(targetHz, (perTargetCount.get(targetHz) || 0) + 1);
      continue;
    }

    // Source 2: Productive frame from lessonPatterns.js.
    const patterns = getLessonPatterns(card.hanzi, { rootJyutping: card.jyutping });
    let builtFromPattern = false;
    for (const pat of patterns) {
      const split = splitPatternTokens(pat, targetHz, card.jyutping);
      if (!split) continue;
      const sent = {
        hanzi: pat.hanzi,
        jyutping: pat.jyutping,
        meaning: pat.meaning,
        targetHanzi: targetHz,
        tokens: split.tokens,
      };
      const useBuild = i % 3 === 2;
      exercises.push(
        useBuild
          ? makeBuildExercise(`prac-${i}`, sent, distractorPools, rng, { cardId: card.id })
          : makeBlankExercise(`prac-${i}`, sent, split.blankIndex, distractorPools, rng, { cardId: card.id }),
      );
      perTargetCount.set(targetHz, (perTargetCount.get(targetHz) || 0) + 1);
      builtFromPattern = true;
      break;
    }
    if (builtFromPattern) continue;

    // Source 3: Multi-word phrase/sentence card in user's own visible deck.
    const phraseMatch = findCardPhraseMatch(card, visible, segmenter);
    if (phraseMatch) {
      exercises.push(
        makeBlankExercise(`prac-${i}`, phraseMatch.sent, phraseMatch.blankIndex, distractorPools, rng, { cardId: card.id }),
      );
      perTargetCount.set(targetHz, (perTargetCount.get(targetHz) || 0) + 1);
      continue;
    }

    // Source 4: Universal listening match fallback for any dictionary/custom word.
    exercises.push(makeListeningFallbackExercise(`prac-${i}`, card, distractorPools, rng));
    perTargetCount.set(targetHz, (perTargetCount.get(targetHz) || 0) + 1);
  }

  return {
    id: 'practice-learned',
    mode: 'practice',
    lessonId: '',
    lessonTag: '',
    title: 'Practice My Learned Words',
    vocab: selected,
    exercises,
    totalUnique: exercises.length,
  };
}

export function evaluateExerciseAnswer(exercise, userSelection) {
  if (!exercise) {
    return { correct: false, expectedHanzi: '', expectedJyutping: '', meaning: '' };
  }
  if (exercise.type === 'audio-build') {
    const submitted = Array.isArray(userSelection)
      ? userSelection.map((t) => String(t?.hanzi ?? t ?? '')).join('')
      : String(userSelection ?? '').trim();
    const expected = exercise.tokens.map((t) => t.hanzi).join('');
    return {
      correct: submitted === expected,
      expectedHanzi: exercise.audioText,
      expectedJyutping: exercise.jyutping,
      meaning: exercise.meaning,
    };
  }
  const pickedHanzi = typeof userSelection === 'object' && userSelection !== null
    ? String(userSelection.hanzi ?? '')
    : String(userSelection ?? '');
  return {
    correct: pickedHanzi === exercise.answer?.hanzi,
    expectedHanzi: exercise.isWordMatch ? exercise.answer?.hanzi || '' : exercise.audioText,
    expectedJyutping: exercise.jyutping,
    meaning: exercise.meaning,
  };
}

export function computeLessonSummary({
  totalUnique = 0,
  firstTryCorrect = 0,
  maxCombo = 0,
  totalXpEarned = 0,
} = {}) {
  const total = Math.max(1, Number(totalUnique) || 1);
  const correct = Math.min(total, Math.max(0, Number(firstTryCorrect) || 0));
  const accuracy = Math.round((correct / total) * 100);
  const perfectBonus = correct === total ? 20 : 0;
  const xpTotal = Math.max(0, Math.round(Number(totalXpEarned) || 0)) + perfectBonus;
  const stars = accuracy >= 90 ? 3 : accuracy >= 70 ? 2 : 1;
  return {
    totalUnique: total,
    firstTryCorrect: correct,
    accuracy,
    maxCombo: Math.max(0, Number(maxCombo) || 0),
    perfectBonus,
    xpTotal,
    stars,
  };
}
