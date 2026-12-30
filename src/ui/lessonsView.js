// Duolingo-style interactive audio lessons UI (Path · Warm-up · Sound-cue runner · Summary).

import { LESSON_UNITS, getLessonById } from '../data/lessons.js';
import {
  buildGuidedLessonSession,
  buildPracticeLessonSession,
  computeLessonSummary,
  evaluateExerciseAnswer,
} from '../plugins/lessonEngine.js';
import { formatCardGloss } from '../schema/gloss.js';
import { getEffectiveStreak, toLocalDateKey } from '../schema/lessonProgress.js';
import { DOM_FIELDS } from '../templates/fields.js';
import { createMascotCallout, createMascotSvg } from './mascot.js';

const NORMAL_RATE = 0.88;
const SLOW_RATE = 0.68;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatStars(count) {
  const n = Math.min(3, Math.max(0, Number(count) || 0));
  return `${'★'.repeat(n)}${'☆'.repeat(3 - n)}`;
}

export function mountLessonsView({ app, plugins, audio, onBlockedAudio }) {
  const container = document.getElementById('studyPanel-lessons');

  let viewMode = 'path'; // 'path' | 'warmup' | 'run' | 'summary'
  let activeLesson = null;
  let activeSession = null;
  let queue = [];
  let completedUnique = 0;
  let firstTryCorrect = 0;
  let combo = 0;
  let maxCombo = 0;
  let xpEarned = 0;
  let lastFeedback = null;
  let englishHintShown = false;
  let selectedChoice = null;
  let placedTiles = [];
  let usedTileUids = new Set();
  let summaryData = null;
  const wordSnapshots = new Map(); // cardId -> { card, beforeScore, afterScore, afterTier, afterLabel }
  const cardByHanziCache = new Map();

  function speakText(text, rate = NORMAL_RATE) {
    if (!text) return;
    const played = audio.speak(text, rate);
    if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
  }

  function resolveCardIdForTarget(exercise) {
    if (exercise.cardId) return exercise.cardId;
    const hz = exercise.targetHanzi || '';
    if (cardByHanziCache.has(hz)) return cardByHanziCache.get(hz);
    const match = app.getState().cards.find((c) => c.hanzi === hz);
    if (match) {
      cardByHanziCache.set(hz, match.id);
      return match.id;
    }
    return null;
  }

  function resetRunnerState(session, resolvedCards = []) {
    activeSession = session;
    queue = session.exercises.map((ex) => ({ exercise: ex, retry: false }));
    completedUnique = 0;
    firstTryCorrect = 0;
    combo = 0;
    maxCombo = 0;
    xpEarned = 0;
    lastFeedback = null;
    englishHintShown = !app.getState().hkAudioReady;
    selectedChoice = null;
    placedTiles = [];
    usedTileUids = new Set();
    summaryData = null;
    wordSnapshots.clear();
    cardByHanziCache.clear();
    for (const card of resolvedCards) {
      cardByHanziCache.set(card.hanzi, card.id);
      const m = app.getWordMastery(card.id);
      wordSnapshots.set(card.id, {
        card,
        beforeScore: m.score,
        afterScore: m.score,
        afterTier: m.tier,
        afterLabel: m.label,
      });
    }
    viewMode = 'run';
    renderCurrent();
    const first = queue[0]?.exercise;
    if (first && app.getState().hkAudioReady) {
      audio.speak(first.audioText, NORMAL_RATE);
    }
  }

  function startWarmup(lessonId) {
    const lesson = getLessonById(lessonId);
    if (!lesson) return;
    activeLesson = lesson;
    viewMode = 'warmup';
    renderCurrent();
  }

  function startGuidedDrills() {
    if (!activeLesson) return;
    const { cards } = app.ensureLessonWordsInDeck(activeLesson.vocab, {
      lessonTag: activeLesson.tag,
      category: 'Core 500',
    });
    const session = buildGuidedLessonSession(activeLesson, {
      deckCards: app.getVisibleCards(),
    });
    if (!session) return;
    resetRunnerState(session, cards);
  }

  function startPractice(focusCardId = null) {
    const state = app.getState();
    const visible = app.getVisibleCards();
    if (!visible.length) return;
    const session = buildPracticeLessonSession({
      cards: visible,
      srsRecords: state.srs.records,
      recentCardIds: state.lessonProgress?.recentCardIds || [],
      scheduler: app.getScheduler(),
      segmenter: plugins?.segmenter,
      focusCardId,
      count: 8,
    });
    if (!session || !session.exercises.length) return;
    activeLesson = null;
    resetRunnerState(session, session.vocab);
  }

  function recordAttemptScore(exercise, result, retry) {
    const cardId = resolveCardIdForTarget(exercise);
    const assisted = Boolean(app.getState().lessonProgress?.jyutpingHints || englishHintShown);
    let scoreDeltaInfo = null;

    if (cardId) {
      const outcome = {
        correct: result.correct,
        mode: exercise.type === 'audio-build' ? 'audio-build' : 'audio-blank',
        assisted,
        retry,
      };
      scoreDeltaInfo = app.recordLessonAttempt(cardId, outcome);
      const card = app.getState().cards.find((c) => c.id === cardId);
      if (card && scoreDeltaInfo) {
        const existing = wordSnapshots.get(cardId);
        wordSnapshots.set(cardId, {
          card,
          beforeScore: existing ? existing.beforeScore : scoreDeltaInfo.before.score,
          afterScore: scoreDeltaInfo.after.score,
          afterTier: scoreDeltaInfo.after.tier,
          afterLabel: scoreDeltaInfo.after.label,
        });
      }
    }

    if (result.correct) {
      combo += 1;
      maxCombo = Math.max(maxCombo, combo);
      const baseXp = exercise.type === 'audio-build' ? 12 : 10;
      const gainXp = retry ? 5 : baseXp + Math.min(6, Math.max(0, combo - 1) * 2);
      xpEarned += gainXp;
      if (!retry) firstTryCorrect += 1;
      return { gainXp, scoreDeltaInfo };
    }

    combo = 0;
    return { gainXp: 0, scoreDeltaInfo };
  }

  function submitAnswer(selection) {
    if (lastFeedback || !queue.length) return;
    const current = queue[0];
    const result = evaluateExerciseAnswer(current.exercise, selection);
    const { gainXp, scoreDeltaInfo } = recordAttemptScore(current.exercise, result, current.retry);
    lastFeedback = {
      ...result,
      gainXp,
      retry: current.retry,
      scoreDeltaInfo,
      targetHanzi: current.exercise.targetHanzi,
    };
    if (result.correct) completedUnique += 1;
    renderCurrent();
  }

  function advanceRunner() {
    if (!queue.length) return;
    const finished = queue.shift();
    if (lastFeedback && !lastFeedback.correct && !finished.retry) {
      queue.push({ exercise: finished.exercise, retry: true });
    } else if (lastFeedback && !lastFeedback.correct && finished.retry) {
      completedUnique += 1;
    }

    lastFeedback = null;
    selectedChoice = null;
    placedTiles = [];
    usedTileUids = new Set();
    englishHintShown = !app.getState().hkAudioReady;

    if (!queue.length) {
      const summary = computeLessonSummary({
        totalUnique: activeSession.totalUnique,
        firstTryCorrect,
        maxCombo,
        totalXpEarned: xpEarned,
      });
      const drilledCardIds = Array.from(wordSnapshots.keys());
      summaryData = {
        ...summary,
        title: activeSession.title,
        snapshots: Array.from(wordSnapshots.values()),
      };
      viewMode = 'summary';
      app.completeLessonSession({
        lessonId: activeSession.lessonId || '',
        xpEarned: summary.xpTotal,
        accuracy: summary.accuracy,
        stars: summary.stars,
        drilledCardIds,
      });
      renderCurrent();
      return;
    }

    renderCurrent();
    if (app.getState().hkAudioReady) {
      audio.speak(queue[0].exercise.audioText, NORMAL_RATE);
    }
  }

  function renderPath(state) {
    const lp = state.lessonProgress || {};
    const todayKey = toLocalDateKey();
    const todayXp = lp.todayDate === todayKey ? lp.todayXp || 0 : 0;
    const visible = app.getVisibleCards();
    const learnedCount = app.getLearnedCount();
    const masteredCount = app.getMasteredCount();

    const statsGrid = el('div', 'vocab-stats-grid');
    const streak = getEffectiveStreak(lp);
    for (const s of [
      { value: `${streak.current}d`, label: 'Streak' },
      { value: `${todayXp}`, label: 'Today XP' },
      { value: `${learnedCount}`, label: 'Learned' },
      { value: `${masteredCount}`, label: 'Mastered' },
    ]) {
      const box = el('div', 'vocab-stat-box');
      box.append(el('span', 'vocab-stat-value tabular', s.value), el('span', 'text-xs muted', s.label));
      statsGrid.append(box);
    }

    const pracCard = el('div', 'card col');
    pracCard.style.gap = '8px';
    const pracHead = el('div', 'row between wrap');
    pracHead.style.gap = '6px';
    pracHead.append(
      el('h2', '', 'Practice My Learned Words'),
      el('span', 'badge tabular', `${learnedCount || visible.length} ready`),
    );
    const pracDesc = el(
      'p',
      'text-xs muted',
      learnedCount
        ? 'Balanced audio listening & fill-in-the-blank drills prioritising weaker words without over-repeating them.'
        : 'Start Unit 1 below to add your first words, or practise directly from your existing deck.',
    );
    const pracBtn = el('button', 'btn btn-primary', 'Start listening practice');
    pracBtn.type = 'button';
    pracBtn.disabled = visible.length === 0;
    pracBtn.addEventListener('click', () => startPractice());
    pracCard.append(pracHead, pracDesc, pracBtn);
    container.append(statsGrid, pracCard);

    const cardByHanzi = new Map(state.cards.map((c) => [c.hanzi, c]));
    for (const unit of LESSON_UNITS) {
      const unitWrap = el('div', 'col');
      unitWrap.style.gap = '8px';
      const unitHead = el('div', 'col');
      unitHead.style.gap = '2px';
      unitHead.append(el('h2', '', unit.title), el('p', 'text-xs muted', unit.description));
      unitWrap.append(unitHead);

      for (const lessonId of unit.lessonIds) {
        const lesson = getLessonById(lessonId);
        if (!lesson) continue;
        const done = lp.completedLessons?.[lesson.id] || null;
        const lCard = el('div', 'card lesson-path-card col');

        const top = el('div', 'row between wrap');
        top.style.alignItems = 'flex-start';
        const titleCol = el('div', 'col');
        titleCol.style.gap = '2px';
        titleCol.style.minWidth = '0';
        titleCol.style.flex = '1';
        titleCol.append(
          el('span', 'text-base font-semibold', lesson.title),
          el('span', 'text-xs muted', lesson.subtitle),
        );
        const rightMeta = el('div', 'col');
        rightMeta.style.alignItems = 'flex-end';
        rightMeta.style.gap = '2px';
        if (done) {
          const stars = el('span', 'stars-row', formatStars(done.bestStars));
          stars.title = `Best accuracy: ${done.bestAccuracy}%`;
          rightMeta.append(stars, el('span', 'text-xs muted tabular', `Best ${done.bestAccuracy}%`));
        } else {
          rightMeta.append(el('span', 'badge', 'New'));
        }
        top.append(titleCol, rightMeta);

        const chips = el('div', 'row wrap');
        chips.style.gap = '5px';
        for (const w of lesson.vocab) {
          const existing = cardByHanzi.get(w.hanzi);
          const m = existing ? app.getWordMastery(existing.id) : null;
          const cls = m?.mastered
            ? 'tag-pill mastery-tier-mastered'
            : m?.learned
              ? 'tag-pill mastery-tier-familiar'
              : 'tag-pill';
          chips.append(el('span', cls, w.hanzi));
        }

        const startBtn = el('button', done ? 'btn' : 'btn btn-primary', done ? 'Practise again' : 'Start lesson');
        startBtn.type = 'button';
        startBtn.addEventListener('click', () => startWarmup(lesson.id));

        lCard.append(top, chips, startBtn);
        unitWrap.append(lCard);
      }
      container.append(unitWrap);
    }
  }

  function renderWarmup(state) {
    if (!activeLesson) {
      viewMode = 'path';
      renderPath(state);
      return;
    }
    const card = el('div', 'card col');
    card.style.gap = '10px';

    const backBtn = el('button', 'back-link', '← Back to Lessons');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      viewMode = 'path';
      renderCurrent();
    });

    card.append(
      backBtn,
      el('h2', '', activeLesson.title),
      el('p', 'text-xs muted', 'Tap 🔊 to hear each word. Starting drills adds them to your Learned Vocab & Phrases automatically.'),
    );

    if (Array.isArray(activeLesson.tips) && activeLesson.tips.length) {
      const tipsBox = el('div', 'lesson-tips-box col');
      tipsBox.append(el('div', 'text-xs font-semibold lesson-tips-title', 'Key rules'));
      const tipsList = el('ul', 'lesson-tips-list text-xs');
      for (const tip of activeLesson.tips) {
        tipsList.append(el('li', '', tip));
      }
      tipsBox.append(tipsList);
      card.append(tipsBox);
    }

    const cardByHanzi = new Map(state.cards.map((c) => [c.hanzi, c]));
    for (const w of activeLesson.vocab) {
      const existing = cardByHanzi.get(w.hanzi);
      const m = existing ? app.getWordMastery(existing.id) : null;
      const row = el('div', 'vocab-row-compact col');

      const top = el('div', 'row between');
      top.style.alignItems = 'center';
      const info = el('div', 'row wrap');
      info.style.gap = '6px';
      info.append(
        el('span', 'text-base font-semibold', w.hanzi),
        el('span', 'text-xs mono muted', w.jyutping),
        el('span', `tag-pill mastery-tier-${m?.tier || 'new'} tabular`, m?.learned ? `${m.score}/100` : 'New'),
      );
      const speakBtn = el('button', 'speak-btn', state.hkAudioReady ? '🔊' : '🔇');
      speakBtn.type = 'button';
      speakBtn.title = 'Speak Cantonese (zh-HK only)';
      speakBtn.addEventListener('click', () => speakText(w.hanzi));
      top.append(info, speakBtn);
      row.append(top);

      const pills = DOM_FIELDS.contourPills(w.jyutping, w, { limit: 8 }, {}, document);
      if (pills) row.append(pills);
      row.append(el('div', 'text-xs muted', formatCardGloss(w).primary));
      if (w.notes) row.append(el('div', 'text-xs lesson-vocab-note', w.notes));
      card.append(row);
    }

    const goBtn = el('button', 'btn btn-primary', 'Start drills →');
    goBtn.type = 'button';
    goBtn.addEventListener('click', startGuidedDrills);
    card.append(goBtn);
    container.append(card);
  }

  function renderRun(state) {
    if (!queue.length) {
      viewMode = 'path';
      renderPath(state);
      return;
    }
    const { exercise, retry } = queue[0];
    const hintsOn = Boolean(state.lessonProgress?.jyutpingHints);
    const total = Math.max(1, activeSession.totalUnique);
    const pct = Math.min(100, Math.round((completedUnique / total) * 100));

    // Top bar
    const topBar = el('div', 'row between wrap');
    topBar.style.gap = '8px';
    const exitBtn = el('button', 'btn-sm', '✕ Exit');
    exitBtn.type = 'button';
    exitBtn.addEventListener('click', () => {
      viewMode = 'path';
      renderCurrent();
    });

    const rightControls = el('div', 'row');
    rightControls.style.gap = '6px';
    if (combo >= 2) rightControls.append(el('span', 'badge ok tabular', `🔥 ${combo}`));
    const hintBtn = el('button', `btn-sm${hintsOn ? ' active' : ''}`, hintsOn ? 'Jyutping: On' : 'Jyutping: Off');
    hintBtn.type = 'button';
    hintBtn.title = hintsOn ? 'Assisted (+11 pts max)' : 'Unassisted (+15–16 pts)';
    hintBtn.addEventListener('click', () => {
      app.toggleLessonJyutpingHints();
    });
    rightControls.append(hintBtn);
    topBar.append(exitBtn, rightControls);

    const progTrack = el('div', 'lesson-progress-track');
    const progFill = el('div', 'lesson-progress-fill');
    progFill.style.width = `${pct}%`;
    progTrack.append(progFill);

    const drillCard = el('div', 'card col');
    drillCard.style.gap = '12px';

    const promptRow = el('div', 'row between wrap');
    promptRow.style.gap = '6px';
    promptRow.append(el('h2', '', exercise.prompt));
    if (retry) promptRow.append(el('span', 'badge warn', 'Retry'));
    drillCard.append(promptRow);

    if (!lastFeedback) {
      drillCard.append(
        createMascotCallout({
          mascotId: state.prefs?.mascotId,
          mood: 'listen',
          text: retry ? '再聽一次! Try again' : '留心聽呀! Listen closely',
          size: 52,
          doc: document,
        }),
      );
    }

    // Sound cue buttons
    const audioRow = el('div', 'audio-cue-row');
    const listenBtn = el('button', 'btn btn-primary', state.hkAudioReady ? '🔊 Listen (HK)' : '🔇 No HK Voice');
    listenBtn.type = 'button';
    listenBtn.addEventListener('click', () => speakText(exercise.audioText, NORMAL_RATE));
    const slowBtn = el('button', 'btn', '🐢 Slow (0.7×)');
    slowBtn.type = 'button';
    slowBtn.addEventListener('click', () => speakText(exercise.audioText, SLOW_RATE));
    audioRow.append(listenBtn, slowBtn);
    drillCard.append(audioRow);

    if (!state.hkAudioReady) {
      drillCard.append(el('p', 'text-xs muted', 'No zh-HK voice detected in this browser — English hint is shown below so you can still complete the drill.'));
    }

    const hintRow = el('div', 'row between wrap');
    hintRow.style.gap = '6px';
    if (englishHintShown) {
      hintRow.append(el('span', 'text-sm font-medium', exercise.meaning));
    } else {
      const showEnBtn = el('button', 'btn-sm', 'Show English hint');
      showEnBtn.type = 'button';
      showEnBtn.addEventListener('click', () => {
        englishHintShown = true;
        renderCurrent();
      });
      hintRow.append(showEnBtn);
      hintRow.append(el('span', 'text-xs muted', hintsOn ? 'Jyutping assisted (+11 pts)' : 'Unassisted bonus (+15 pts)'));
    }
    drillCard.append(hintRow);

    if (exercise.type === 'audio-blank') {
      const slots = el('div', 'sentence-slots');
      if (exercise.isWordMatch) {
        slots.append(el('span', 'blank-slot', lastFeedback ? exercise.answer.hanzi : '🔊  ?'));
      } else {
        for (let i = 0; i < exercise.tokens.length; i += 1) {
          const t = exercise.tokens[i];
          if (i === exercise.blankIndex) {
            const label = lastFeedback
              ? exercise.answer.hanzi
              : selectedChoice?.hanzi || '___';
            const blank = el('span', `blank-slot${lastFeedback ? (lastFeedback.correct ? ' blank-ok' : ' blank-miss') : ''}`, label);
            slots.append(blank);
          } else {
            const chip = el('span', 'sentence-token-chip col');
            chip.append(el('span', 'text-base font-medium', t.hanzi));
            if (hintsOn && t.jyutping) chip.append(el('span', 'text-xs mono muted', t.jyutping));
            slots.append(chip);
          }
        }
      }
      drillCard.append(slots);

      const grid = el('div', 'tile-grid');
      for (const ch of exercise.choices) {
        const isPicked = selectedChoice?.hanzi === ch.hanzi;
        const isAnswer = ch.hanzi === exercise.answer.hanzi;
        let cls = 'word-tile col';
        if (lastFeedback) {
          if (isAnswer) cls += ' tile-ok';
          else if (isPicked) cls += ' tile-miss';
        }
        const btn = el('button', cls);
        btn.type = 'button';
        btn.disabled = Boolean(lastFeedback);
        btn.append(el('span', 'text-base font-semibold', ch.hanzi));
        if (hintsOn && ch.jyutping) btn.append(el('span', 'text-xs mono muted', ch.jyutping));
        btn.addEventListener('click', () => {
          selectedChoice = ch;
          submitAnswer(ch);
        });
        grid.append(btn);
      }
      drillCard.append(grid);
    } else {
      // audio-build
      const tray = el('div', 'answer-tray');
      if (!placedTiles.length) {
        tray.append(el('span', 'text-xs muted', 'Tap the tiles below in the order you hear…'));
      } else {
        for (const t of placedTiles) {
          const btn = el('button', 'word-tile-chip col');
          btn.type = 'button';
          btn.disabled = Boolean(lastFeedback);
          btn.append(el('span', 'text-sm font-semibold', t.hanzi));
          if (hintsOn && t.jyutping) btn.append(el('span', 'text-xs mono muted', t.jyutping));
          btn.addEventListener('click', () => {
            placedTiles = placedTiles.filter((item) => item.uid !== t.uid);
            usedTileUids.delete(t.uid);
            renderCurrent();
          });
          tray.append(btn);
        }
      }
      drillCard.append(tray);

      const bank = el('div', 'row wrap');
      bank.style.gap = '6px';
      for (const t of exercise.bank) {
        const used = usedTileUids.has(t.uid);
        const btn = el('button', `word-tile-chip col${used ? ' tile-used' : ''}`);
        btn.type = 'button';
        btn.disabled = used || Boolean(lastFeedback);
        btn.append(el('span', 'text-sm font-semibold', t.hanzi));
        if (hintsOn && t.jyutping) btn.append(el('span', 'text-xs mono muted', t.jyutping));
        btn.addEventListener('click', () => {
          placedTiles.push(t);
          usedTileUids.add(t.uid);
          renderCurrent();
        });
        bank.append(btn);
      }
      drillCard.append(bank);

      if (!lastFeedback) {
        const actionRow = el('div', 'grid-pre-flip');
        const checkBtn = el('button', 'btn btn-primary', 'Check answer');
        checkBtn.type = 'button';
        checkBtn.disabled = placedTiles.length === 0;
        checkBtn.addEventListener('click', () => submitAnswer(placedTiles));
        const clearBtn = el('button', 'btn muted', 'Clear');
        clearBtn.type = 'button';
        clearBtn.disabled = placedTiles.length === 0;
        clearBtn.addEventListener('click', () => {
          placedTiles = [];
          usedTileUids = new Set();
          renderCurrent();
        });
        actionRow.append(checkBtn, clearBtn);
        drillCard.append(actionRow);
      }
    }

    container.append(topBar, progTrack, drillCard);

    if (lastFeedback) {
      const fb = el('div', `card col ${lastFeedback.correct ? 'lesson-feedback-ok' : 'lesson-feedback-miss'}`);
      fb.style.gap = '6px';
      const head = el('div', 'row between wrap');
      head.style.alignItems = 'center';
      const fbLeft = el('div', 'col');
      fbLeft.style.gap = '4px';
      fbLeft.style.minWidth = '0';
      fbLeft.append(
        createMascotCallout({
          mascotId: state.prefs?.mascotId,
          mood: lastFeedback.correct ? 'cheer' : 'encourage',
          text: lastFeedback.correct
            ? (combo >= 3 ? '好犀利!' : '好叻!')
            : '唔緊要，再試多次!',
          size: 52,
          doc: document,
        }),
        el('span', 'font-semibold', lastFeedback.correct ? `Correct! +${lastFeedback.gainXp} XP` : 'Not quite — listen again'),
      );
      const replayBtn = el('button', 'btn-sm', '🔊 Replay');
      replayBtn.type = 'button';
      replayBtn.addEventListener('click', () => speakText(lastFeedback.expectedHanzi, NORMAL_RATE));
      head.append(fbLeft, replayBtn);
      fb.append(head);

      fb.append(
        el('div', 'text-base font-semibold', lastFeedback.expectedHanzi),
        el('div', 'text-xs mono muted', lastFeedback.expectedJyutping),
      );
      const pills = DOM_FIELDS.contourPills(lastFeedback.expectedJyutping, {}, { limit: 12 }, {}, document);
      if (pills) fb.append(pills);
      fb.append(el('div', 'text-sm', lastFeedback.meaning));

      if (lastFeedback.scoreDeltaInfo) {
        const { before, after, delta } = lastFeedback.scoreDeltaInfo;
        const sign = delta >= 0 ? `+${delta}` : String(delta);
        const capNote = delta === 0 && lastFeedback.correct ? ' (daily cap reached)' : '';
        fb.append(el('div', 'text-xs font-medium tabular', `${lastFeedback.targetHanzi}: ${before.score} → ${after.score}/100 (${sign} pts · ${after.label})${capNote}`));
      }

      const contBtn = el('button', 'btn btn-primary', 'Continue →');
      contBtn.type = 'button';
      contBtn.addEventListener('click', advanceRunner);
      fb.append(contBtn);
      container.append(fb);
    }
  }

  function renderSummary(state) {
    if (!summaryData) {
      viewMode = 'path';
      renderPath(state);
      return;
    }
    const card = el('div', 'card col');
    card.style.gap = '12px';

    const head = el('div', 'col');
    head.style.alignItems = 'center';
    head.style.gap = '4px';
    const starsEl = el('div', 'stars-row', formatStars(summaryData.stars));
    starsEl.style.fontSize = '24px';
    head.append(
      createMascotSvg({
        mascotId: state.prefs?.mascotId,
        mood: summaryData.accuracy >= 60 ? 'cheer' : 'encourage',
        size: 72,
        doc: document,
      }),
      starsEl,
      el('h2', '', 'Lesson Complete!'),
      el('p', 'text-xs muted', summaryData.title),
    );
    card.append(head);

    const grid = el('div', 'vocab-stats-grid');
    for (const s of [
      { value: `+${summaryData.xpTotal}`, label: 'XP earned' },
      { value: `${summaryData.accuracy}%`, label: 'Accuracy' },
      { value: `${summaryData.maxCombo}`, label: 'Best combo' },
      { value: `${state.lessonProgress?.dailyStreak || 1}d`, label: 'Streak' },
    ]) {
      const box = el('div', 'vocab-stat-box');
      box.append(el('span', 'vocab-stat-value tabular', s.value), el('span', 'text-xs muted', s.label));
      grid.append(box);
    }
    card.append(grid);

    if (summaryData.perfectBonus > 0) {
      const bonus = el('p', 'text-xs font-medium', 'Perfect score bonus: +20 XP!');
      bonus.style.color = 'var(--success)';
      bonus.style.textAlign = 'center';
      card.append(bonus);
    }

    if (summaryData.snapshots.length) {
      const list = el('div', 'col');
      list.style.gap = '6px';
      list.append(el('span', 'text-xs font-semibold muted', 'Word mastery updates'));
      for (const snap of summaryData.snapshots) {
        const delta = snap.afterScore - snap.beforeScore;
        const sign = delta >= 0 ? `+${delta}` : String(delta);
        const row = el('div', 'col');
        row.style.gap = '3px';
        const line = el('div', 'row between wrap');
        line.append(
          el('span', 'text-sm font-medium', snap.card.hanzi),
          el('span', 'text-xs mono tabular muted', `${snap.beforeScore} → ${snap.afterScore}/100 (${sign}) · ${snap.afterLabel}`),
        );
        const track = el('div', 'mastery-bar');
        const fill = el('div', `mastery-fill mastery-fill-${snap.afterTier}`);
        fill.style.width = `${snap.afterScore}%`;
        track.append(fill);
        row.append(line, track);
        list.append(row);
      }
      card.append(list);
    }

    const actions = el('div', 'grid-2');
    const backBtn = el('button', 'btn btn-primary', 'Back to Lessons');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      viewMode = 'path';
      renderCurrent();
    });
    const vocabBtn = el('button', 'btn', 'View Learned Vocab');
    vocabBtn.type = 'button';
    vocabBtn.addEventListener('click', () => {
      viewMode = 'path';
      app.setStudySubtab('vocab');
    });
    actions.append(backBtn, vocabBtn);
    card.append(actions);
    container.append(card);
  }

  function renderCurrent() {
    if (!container) return;
    const state = app.getState();
    container.replaceChildren();
    if (viewMode === 'warmup') renderWarmup(state);
    else if (viewMode === 'run') renderRun(state);
    else if (viewMode === 'summary') renderSummary(state);
    else renderPath(state);
  }

  return {
    render(state) {
      if (!container) return;
      container.replaceChildren();
      if (viewMode === 'warmup') renderWarmup(state);
      else if (viewMode === 'run') renderRun(state);
      else if (viewMode === 'summary') renderSummary(state);
      else renderPath(state);
    },
    startPractice,
  };
}
