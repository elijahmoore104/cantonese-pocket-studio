// Daily Cantonese Journal UI (streak card, prompt composer, offline grammar/word marker, AI loop, history).

import { parseGeminiBatch } from '../plugins/geminiImporter.js';
import {
  JOURNAL_PROMPTS,
  analyzeJournalWords,
  buildJournalAiPrompt,
  markJournalGrammar,
} from '../plugins/journalMarker.js';
import { formatAuDate } from '../storage/persistence.js';
import { createMascotCallout } from './mascot.js';

const NORMAL_RATE = 0.88;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function getDailyPromptIndex(now = new Date()) {
  const dayNum = Math.floor(now.getTime() / 86400000);
  return Math.abs(dayNum) % JOURNAL_PROMPTS.length;
}

export function mountJournalView({ app, plugins, audio, onBlockedAudio }) {
  const container = document.getElementById('studyPanel-journal');

  let shellBuilt = false;
  let streakSlot = null;
  let promptCantoEl = null;
  let promptJpEl = null;
  let promptEnEl = null;
  let textareaEl = null;
  let intentEl = null;
  let saveBtnEl = null;
  let cancelEditBtnEl = null;
  let statusEl = null;
  let markerSlot = null;
  let historySlot = null;

  let draftText = '';
  let draftIntent = '';
  let editingEntryId = null;
  let inspectingEntryId = null;
  let promptIndex = getDailyPromptIndex();
  let statusMsg = '';
  let statusKind = 'info';
  let grammarResult = null;
  let wordAnalysis = null;
  let markerTargetText = '';
  let markerTargetIntent = '';
  let aiFeedbackDraft = '';
  let analysisSeq = 0;

  function speakText(text, rate = NORMAL_RATE) {
    const clean = String(text ?? '').trim();
    if (!clean) return;
    const played = audio?.speak?.(clean, rate);
    if (!played && typeof onBlockedAudio === 'function') onBlockedAudio();
  }

  function setStatus(msg, kind = 'info') {
    statusMsg = String(msg || '');
    statusKind = kind;
    if (!statusEl) return;
    statusEl.textContent = statusMsg;
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.style.color = kind === 'ok'
      ? 'var(--success)'
      : kind === 'warn'
        ? 'var(--warning)'
        : 'var(--muted)';
  }

  function syncPromptDisplay() {
    const prompt = JOURNAL_PROMPTS[promptIndex % JOURNAL_PROMPTS.length];
    if (promptCantoEl) promptCantoEl.textContent = prompt.canto;
    if (promptJpEl) promptJpEl.textContent = prompt.jyutping;
    if (promptEnEl) promptEnEl.textContent = prompt.en;
  }

  function syncComposerControls() {
    if (cancelEditBtnEl) cancelEditBtnEl.classList.toggle('hidden', !editingEntryId);
    if (saveBtnEl) saveBtnEl.textContent = editingEntryId ? 'Update & Re-mark' : 'Mark & Save Entry';
  }

  function resolveActiveEntry(state) {
    const entries = state.journal?.entries || [];
    if (inspectingEntryId) return entries.find((e) => e.id === inspectingEntryId) || null;
    if (editingEntryId) return entries.find((e) => e.id === editingEntryId) || null;
    return entries.find((e) => e.text === markerTargetText) || null;
  }

  async function runMarker(text, { intent = draftIntent, inspectId = null } = {}) {
    const clean = String(text ?? '').trim();
    if (!clean) {
      grammarResult = null;
      wordAnalysis = null;
      markerTargetText = '';
      markerTargetIntent = '';
      renderMarker(app.getState());
      return { grammar: null, words: null };
    }

    const seq = ++analysisSeq;
    const grammar = markJournalGrammar(clean);
    grammarResult = grammar;
    markerTargetText = clean;
    markerTargetIntent = String(intent ?? '').trim();
    inspectingEntryId = inspectId;
    const state = app.getState();
    renderMarker(state);

    const words = await analyzeJournalWords(clean, {
      cards: state.cards,
      frequency: plugins?.frequency || null,
      dictionary: plugins?.dictionary || null,
      getWordMastery: (id) => app.getWordMastery(id),
    });
    if (seq !== analysisSeq) return { grammar, words: null };
    wordAnalysis = words;
    renderMarker(app.getState());
    return { grammar, words };
  }

  function applyGrammarFix(issue) {
    if (!issue || !issue.applyReplacement) return;
    const source = draftText || markerTargetText;
    let next = source;
    if (source.slice(issue.index, issue.end) === issue.match) {
      next = `${source.slice(0, issue.index)}${issue.applyReplacement}${source.slice(issue.end)}`;
    } else if (source.includes(issue.match)) {
      next = source.replace(issue.match, issue.applyReplacement);
    } else {
      return;
    }
    if (inspectingEntryId && !editingEntryId) {
      editingEntryId = inspectingEntryId;
      inspectingEntryId = null;
      syncComposerControls();
    }
    draftText = next;
    if (textareaEl) textareaEl.value = next;
    setStatus(`Applied fix: ${issue.match} → ${issue.applyReplacement}`, 'ok');
    runMarker(next, { intent: draftIntent, inspectId: null });
  }

  async function handleSaveEntry() {
    const clean = draftText.trim();
    if (!clean) {
      setStatus('Write at least a few Cantonese words before saving.', 'warn');
      return;
    }
    const { grammar, words } = await runMarker(clean, { intent: draftIntent, inspectId: null });
    const markerSummary = {
      fixCount: grammar?.fixCount || 0,
      tipCount: grammar?.tipCount || 0,
      wordCount: words?.tokens?.length || 0,
    };
    const { entry, isNew, streak } = app.saveJournalEntry({
      id: editingEntryId || undefined,
      text: clean,
      englishIntent: draftIntent.trim(),
      markerSummary,
    });
    if (!entry) return;
    editingEntryId = null;
    inspectingEntryId = entry.id;
    draftText = '';
    draftIntent = '';
    if (textareaEl) textareaEl.value = '';
    if (intentEl) intentEl.value = '';
    syncComposerControls();
    setStatus(
      isNew
        ? `Saved! Journal streak: ${streak.current}d (+15 XP). Review your marks below.`
        : 'Updated entry & refreshed grammar marks.',
      'ok',
    );
    renderMarker(app.getState());
  }

  async function handleAddAllNew() {
    const known = (wordAnalysis?.tokens || []).filter((t) => t.status === 'known');
    if (!known.length) return;
    let addedCount = 0;
    for (const tok of known) {
      const res = app.addJournalWordCard(tok, { category: 'Custom' });
      if (res?.added) addedCount += 1;
    }
    setStatus(
      addedCount
        ? `Added ${addedCount} new word(s) to Phrases & Learned Vocab.`
        : 'All detected words are already in your deck.',
      'ok',
    );
    await runMarker(markerTargetText, { intent: markerTargetIntent, inspectId: inspectingEntryId });
  }

  async function handleCopyAiPrompt() {
    const text = markerTargetText || draftText.trim();
    if (!text) {
      setStatus('Write or inspect an entry first to build an AI Grammar prompt.', 'warn');
      return;
    }
    const prompt = buildJournalAiPrompt({ text, englishIntent: markerTargetIntent || draftIntent });
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt);
        setStatus('Copied AI Grammar Prompt — paste into Gemini or ChatGPT!', 'ok');
      } else {
        setStatus('Clipboard unavailable — select & copy your entry manually.', 'warn');
      }
    } catch {
      setStatus('Could not access clipboard — check browser permissions.', 'warn');
    }
  }

  async function handleImportAiFeedback(rawFeedback, activeEntry) {
    const trimmed = String(rawFeedback ?? '').trim();
    if (!trimmed) {
      setStatus('Paste tutor feedback (and any Traditional | Jyutping | Meaning lines) first.', 'warn');
      return;
    }
    if (activeEntry?.id) {
      app.saveJournalAiFeedback(activeEntry.id, trimmed);
    }
    const parseFn = typeof plugins?.geminiImporter?.parseBatch === 'function'
      ? (text, opts) => plugins.geminiImporter.parseBatch(text, opts)
      : parseGeminiBatch;
    const existingHanzi = new Set(app.getState().cards.map((c) => c.hanzi));
    const parsed = parseFn(trimmed, { existingHanzi, visibility: 'public', category: 'Custom' });
    let importedCount = 0;
    for (const draft of parsed?.validDrafts || []) {
      if (existingHanzi.has(draft.hanzi)) continue;
      const res = app.addJournalWordCard(
        {
          hanzi: draft.hanzi,
          jyutping: draft.jyutping,
          meaning: draft.meaning,
          literal: draft.literal,
          notes: draft.notes || 'Imported from journal AI marker',
          source: 'gemini',
        },
        { category: 'Custom' },
      );
      if (res?.added) {
        importedCount += 1;
        existingHanzi.add(draft.hanzi);
      }
    }
    aiFeedbackDraft = '';
    setStatus(
      importedCount
        ? `Saved feedback & imported ${importedCount} word(s) to your deck!`
        : 'Saved AI feedback on this entry.',
      'ok',
    );
    if (markerTargetText) {
      await runMarker(markerTargetText, { intent: markerTargetIntent, inspectId: inspectingEntryId });
    }
  }

  function buildShell() {
    if (!container || shellBuilt) return;
    shellBuilt = true;
    container.replaceChildren();

    streakSlot = el('div', 'card col');
    streakSlot.style.gap = '10px';

    const composer = el('div', 'card col');
    composer.style.gap = '10px';
    composer.append(el('h2', '', 'Daily Cantonese Journal'));

    const promptBar = el('div', 'journal-prompt-bar col');
    const promptHead = el('div', 'row between wrap');
    promptHead.style.gap = '6px';
    promptHead.append(el('span', 'text-xs font-semibold muted', 'Today’s prompt'));
    const nextPromptBtn = el('button', 'btn-sm', 'Next prompt');
    nextPromptBtn.type = 'button';
    nextPromptBtn.addEventListener('click', () => {
      promptIndex = (promptIndex + 1) % JOURNAL_PROMPTS.length;
      syncPromptDisplay();
    });
    promptHead.append(nextPromptBtn);

    promptCantoEl = el('div', 'text-sm font-semibold');
    promptJpEl = el('div', 'text-xs mono muted');
    promptEnEl = el('div', 'text-xs muted');
    promptBar.append(promptHead, promptCantoEl, promptJpEl, promptEnEl);
    syncPromptDisplay();

    textareaEl = el('textarea', 'input');
    textareaEl.id = 'journalTextInput';
    textareaEl.rows = 4;
    textareaEl.placeholder = 'Write a few Cantonese sentences… e.g. 今日我去茶餐廳買咗兩個菠蘿包，好好味呀！';
    textareaEl.addEventListener('input', () => {
      draftText = textareaEl.value;
    });

    intentEl = el('input', 'input');
    intentEl.id = 'journalIntentInput';
    intentEl.type = 'text';
    intentEl.placeholder = 'What you meant in English (optional · helps AI marker)';
    intentEl.addEventListener('input', () => {
      draftIntent = intentEl.value;
    });

    const actions = el('div', 'row wrap');
    actions.style.gap = '6px';

    saveBtnEl = el('button', 'btn btn-primary', 'Mark & Save Entry');
    saveBtnEl.type = 'button';
    saveBtnEl.addEventListener('click', () => {
      handleSaveEntry();
    });

    const checkBtn = el('button', 'btn', 'Check draft');
    checkBtn.type = 'button';
    checkBtn.addEventListener('click', () => {
      if (!draftText.trim()) {
        setStatus('Type a Cantonese sentence above to check grammar and words.', 'warn');
        return;
      }
      setStatus('Marked draft — review grammar tips & words below.', 'info');
      runMarker(draftText, { intent: draftIntent, inspectId: null });
    });

    const listenBtn = el('button', 'btn-sm', '🔊 Listen');
    listenBtn.type = 'button';
    listenBtn.addEventListener('click', () => speakText(draftText || JOURNAL_PROMPTS[promptIndex % JOURNAL_PROMPTS.length].canto));

    cancelEditBtnEl = el('button', 'btn-sm hidden', 'Cancel edit');
    cancelEditBtnEl.type = 'button';
    cancelEditBtnEl.addEventListener('click', () => {
      editingEntryId = null;
      draftText = '';
      draftIntent = '';
      if (textareaEl) textareaEl.value = '';
      if (intentEl) intentEl.value = '';
      syncComposerControls();
      setStatus('', 'info');
    });

    actions.append(saveBtnEl, checkBtn, listenBtn, cancelEditBtnEl);

    statusEl = el('p', 'text-xs hidden');
    statusEl.setAttribute('role', 'status');

    composer.append(promptBar, textareaEl, intentEl, actions, statusEl);

    markerSlot = el('div', 'col');
    markerSlot.style.gap = '10px';

    historySlot = el('div', 'col');
    historySlot.style.gap = '8px';

    container.append(streakSlot, composer, markerSlot, historySlot);
  }

  function renderStreak(state) {
    if (!streakSlot) return;
    streakSlot.replaceChildren();
    const streak = app.getJournalStreak();
    const wordsAdded = state.journal?.wordsAddedCount || 0;

    const calloutText = streak.wroteToday
      ? '今日寫咗喇！Streak safe!'
      : streak.atRisk
        ? '今日未寫呀！Write to keep your streak!'
        : '每日寫幾句！Write a few lines today!';
    streakSlot.append(
      createMascotCallout({
        mascotId: state.prefs?.mascotId,
        mood: streak.wroteToday ? 'cheer' : 'wave',
        text: calloutText,
        size: 48,
        doc: document,
      }),
    );

    const grid = el('div', 'vocab-stats-grid');
    for (const s of [
      { value: `${streak.current}d`, label: 'Journal streak' },
      { value: `${streak.longest}d`, label: 'Best' },
      { value: `${streak.totalEntries}`, label: 'Entries' },
      { value: `${wordsAdded}`, label: 'Words added' },
    ]) {
      const box = el('div', 'vocab-stat-box');
      box.append(
        el('span', 'vocab-stat-value tabular', s.value),
        el('span', 'text-xs muted', s.label),
      );
      grid.append(box);
    }
    streakSlot.append(grid);

    const strip = el('div', 'journal-strip');
    for (const day of streak.recentDays) {
      const cell = el(
        'span',
        `journal-strip-cell${day.hasEntry ? ' journal-strip-hit' : ''}${day.isToday ? ' heat-today' : ''}`,
        String(Number(day.dateKey.slice(8, 10))),
      );
      cell.title = `${day.dateKey}: ${day.hasEntry ? 'entry saved' : 'no entry yet'}`;
      strip.append(cell);
    }
    streakSlot.append(strip);
  }

  function renderMarker(state) {
    if (!markerSlot) return;
    markerSlot.replaceChildren();
    if (!grammarResult) return;

    const activeEntry = resolveActiveEntry(state);
    const canApplyFix = !inspectingEntryId || markerTargetText === draftText.trim();

    const card = el('div', 'card col');
    card.style.gap = '10px';

    // Grammar & Spoken HK Check
    const gHead = el('div', 'row between wrap');
    gHead.style.gap = '6px';
    gHead.append(
      el('h3', '', 'Grammar & Spoken HK Check'),
      el(
        'span',
        `badge ${grammarResult.fixCount === 0 && grammarResult.tipCount === 0 && grammarResult.jyutpingCount === 0 ? 'ok' : 'warn'}`,
        grammarResult.scoreLabel,
      ),
    );
    card.append(gHead);

    if (grammarResult.praises.length) {
      const praise = el('div', 'journal-praise-strip text-xs');
      praise.textContent = `Nice spoken HK: ${grammarResult.praises.join(' · ')}`;
      card.append(praise);
    }

    if (grammarResult.issues.length) {
      const issueList = el('div', 'col');
      issueList.style.gap = '6px';
      for (const issue of grammarResult.issues) {
        const isFix = issue.severity === 'fix' || issue.severity === 'jyutping';
        const row = el('div', `journal-issue-row col ${isFix ? 'journal-issue-fix' : 'journal-issue-tip'}`);
        const top = el('div', 'row between wrap');
        top.style.gap = '6px';
        const left = el('div', 'row wrap');
        left.style.gap = '6px';
        left.style.alignItems = 'center';
        const badgeLabel = issue.severity === 'fix'
          ? 'Fix'
          : issue.severity === 'jyutping'
            ? 'Jyutping'
            : 'HK Tip';
        left.append(
          el('span', `badge ${isFix ? 'warn' : ''}`, badgeLabel),
          el('span', 'text-sm font-semibold', `${issue.match} → ${issue.suggestion}`),
        );
        if (issue.jyutping) left.append(el('span', 'text-xs mono muted', issue.jyutping));
        top.append(left);
        if (issue.applyReplacement && canApplyFix) {
          const applyBtn = el('button', 'btn-sm', 'Apply fix');
          applyBtn.type = 'button';
          applyBtn.addEventListener('click', () => applyGrammarFix(issue));
          top.append(applyBtn);
        }
        row.append(top, el('div', 'text-xs muted', issue.message));
        issueList.append(row);
      }
      card.append(issueList);
    }

    // Word Breakdown & Add to Deck
    const wSection = el('div', 'col');
    wSection.style.gap = '6px';
    wSection.style.paddingTop = '8px';
    wSection.style.borderTop = '1px solid var(--border)';

    const wHead = el('div', 'row between wrap');
    wHead.style.gap = '6px';
    wHead.append(el('h3', '', 'Word Breakdown'));
    if (wordAnalysis) {
      const right = el('div', 'row wrap');
      right.style.gap = '6px';
      right.style.alignItems = 'center';
      right.append(
        el(
          'span',
          'text-xs muted tabular',
          `In deck: ${wordAnalysis.inDeckCount} · New: ${wordAnalysis.knownNewCount} · Manual: ${wordAnalysis.manualCount}`,
        ),
      );
      if (wordAnalysis.knownNewCount > 0) {
        const addAllBtn = el('button', 'btn-sm', `+ Add all new (${wordAnalysis.knownNewCount})`);
        addAllBtn.type = 'button';
        addAllBtn.addEventListener('click', () => { handleAddAllNew(); });
        right.append(addAllBtn);
      }
      wHead.append(right);
    }
    wSection.append(wHead);

    if (!wordAnalysis) {
      wSection.append(el('p', 'text-xs muted', 'Analysing words against your deck and dictionary…'));
    } else if (!wordAnalysis.tokens.length) {
      wSection.append(el('p', 'text-xs muted', 'No Traditional Cantonese characters detected yet.'));
    } else {
      for (const tok of wordAnalysis.tokens) {
        const row = el('div', 'journal-word-row');
        const info = el('div', 'col');
        info.style.gap = '2px';
        info.style.minWidth = '0';
        info.style.flex = '1';

        const line = el('div', 'row wrap');
        line.style.gap = '6px';
        line.style.alignItems = 'center';
        line.append(el('span', 'text-sm font-semibold', tok.hanzi));
        if (tok.jyutping) line.append(el('span', 'text-xs mono muted', tok.jyutping));

        let statusText = 'Manual';
        let statusCls = 'tag-pill';
        if (tok.status === 'in-deck') {
          statusText = tok.mastery?.learned ? `In deck · ${tok.mastery.score}/100` : 'In deck';
          statusCls = 'tag-pill mastery-tier-mastered';
        } else if (tok.status === 'known') {
          statusText = tok.source === 'lesson'
            ? 'New · Lesson'
            : tok.source === 'cifu'
              ? 'New · Cifu'
              : 'New · Dict';
          statusCls = 'tag-pill mastery-tier-familiar';
        }
        line.append(el('span', statusCls, statusText));
        info.append(line);
        if (tok.meaning) info.append(el('span', 'text-xs muted', tok.meaning));

        const btns = el('div', 'row wrap');
        btns.style.gap = '4px';
        btns.style.flexShrink = '0';
        const spk = el('button', 'speak-btn', state.hkAudioReady ? '🔊' : '🔇');
        spk.type = 'button';
        spk.title = 'Speak Cantonese (zh-HK only)';
        spk.addEventListener('click', () => speakText(tok.hanzi));
        btns.append(spk);

        if (tok.status === 'known') {
          const addBtn = el('button', 'btn-sm', '+ Add');
          addBtn.type = 'button';
          addBtn.addEventListener('click', () => {
            const res = app.addJournalWordCard(tok, { category: 'Custom' });
            setStatus(
              res?.added
                ? `Added ${tok.hanzi} to Phrases & Learned Vocab.`
                : `${tok.hanzi} is already in your deck.`,
              'ok',
            );
            runMarker(markerTargetText, { intent: markerTargetIntent, inspectId: inspectingEntryId });
          });
          btns.append(addBtn);
        } else if (tok.status === 'manual') {
          const manualBtn = el('button', 'btn-sm', '+ Add manually');
          manualBtn.type = 'button';
          manualBtn.addEventListener('click', () => {
            app.startAddFromDraft({
              hanzi: tok.hanzi,
              category: 'Custom',
              tags: ['journal'],
              notes: 'Added from daily journal',
              visibility: 'public',
              source: 'user',
              fromJournal: true,
            });
          });
          const dictBtn = el('button', 'btn-sm', 'Dict');
          dictBtn.type = 'button';
          dictBtn.addEventListener('click', () => app.openDictLookup(tok.hanzi));
          btns.append(manualBtn, dictBtn);
        }

        row.append(info, btns);
        wSection.append(row);
      }
    }
    card.append(wSection);

    // AI Grammar Tutor Loop
    const aiSection = el('div', 'col');
    aiSection.style.gap = '8px';
    aiSection.style.paddingTop = '8px';
    aiSection.style.borderTop = '1px solid var(--border)';

    const copyBtn = el('button', 'btn', 'Copy AI Grammar Prompt');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => { handleCopyAiPrompt(); });
    aiSection.append(copyBtn);

    if (activeEntry?.aiFeedback) {
      const savedWrap = el('div', 'col');
      savedWrap.style.gap = '4px';
      savedWrap.append(
        el('span', 'text-xs font-semibold muted', 'Saved AI tutor feedback'),
        el('div', 'journal-feedback-body text-xs', activeEntry.aiFeedback),
      );
      aiSection.append(savedWrap);
    }

    const details = el('details', 'journal-ai-box');
    const summary = el('summary', 'text-xs font-medium', 'Paste AI feedback & import words');
    const aiBody = el('div', 'col');
    aiBody.style.gap = '6px';
    aiBody.style.marginTop = '6px';
    const aiInput = el('textarea', 'input');
    aiInput.rows = 3;
    aiInput.placeholder = 'Paste tutor feedback and/or Traditional | Jyutping | Meaning | Literal | Note lines…';
    aiInput.value = aiFeedbackDraft;
    aiInput.addEventListener('input', () => { aiFeedbackDraft = aiInput.value; });
    const importBtn = el('button', 'btn btn-primary', 'Save feedback & import words');
    importBtn.type = 'button';
    importBtn.addEventListener('click', () => { handleImportAiFeedback(aiInput.value, activeEntry); });
    aiBody.append(aiInput, importBtn);
    details.append(summary, aiBody);
    aiSection.append(details);

    card.append(aiSection);
    markerSlot.append(card);
  }

  function renderHistory(state) {
    if (!historySlot) return;
    historySlot.replaceChildren();
    const entries = state.journal?.entries || [];
    if (!entries.length) {
      const empty = el('div', 'card text-xs muted', 'No journal entries yet. Write a couple of Cantonese sentences above to start your daily streak!');
      empty.style.textAlign = 'center';
      empty.style.padding = '18px';
      historySlot.append(empty);
      return;
    }

    historySlot.append(el('h2', '', 'Past Entries'));
    for (const entry of entries) {
      const card = el('div', 'card journal-entry-card col');
      const top = el('div', 'row between wrap');
      top.style.gap = '6px';
      top.append(el('span', 'text-xs font-semibold muted tabular', formatAuDate(entry.createdAt) || entry.dateKey));

      const badges = el('div', 'row wrap');
      badges.style.gap = '4px';
      const fixCount = entry.markerSummary?.fixCount || 0;
      const tipCount = entry.markerSummary?.tipCount || 0;
      badges.append(
        el(
          'span',
          `badge ${fixCount === 0 ? 'ok' : 'warn'}`,
          `${fixCount} fix${fixCount === 1 ? '' : 'es'} · ${tipCount} tip${tipCount === 1 ? '' : 's'}`,
        ),
      );
      if (entry.aiFeedback) badges.append(el('span', 'badge', 'AI feedback ✓'));
      top.append(badges);

      const preview = entry.text.length > 120 ? `${entry.text.slice(0, 119)}…` : entry.text;
      card.append(top, el('div', 'text-sm', preview));
      if (entry.englishIntent) {
        card.append(el('div', 'text-xs muted', entry.englishIntent));
      }

      const btns = el('div', 'row wrap');
      btns.style.gap = '6px';
      const spkBtn = el('button', 'btn-sm', state.hkAudioReady ? '🔊 Speak' : '🔇 Speak');
      spkBtn.type = 'button';
      spkBtn.addEventListener('click', () => speakText(entry.text));

      const inspectBtn = el('button', 'btn-sm', 'Inspect');
      inspectBtn.type = 'button';
      inspectBtn.addEventListener('click', () => {
        setStatus(`Inspecting entry from ${formatAuDate(entry.createdAt) || entry.dateKey}.`, 'info');
        runMarker(entry.text, { intent: entry.englishIntent, inspectId: entry.id });
      });

      const editBtn = el('button', 'btn-sm', 'Edit');
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        editingEntryId = entry.id;
        inspectingEntryId = null;
        draftText = entry.text;
        draftIntent = entry.englishIntent || '';
        if (textareaEl) textareaEl.value = draftText;
        if (intentEl) intentEl.value = draftIntent;
        syncComposerControls();
        setStatus(`Editing entry from ${formatAuDate(entry.createdAt) || entry.dateKey}.`, 'info');
        runMarker(entry.text, { intent: entry.englishIntent, inspectId: null });
      });

      const delBtn = el('button', 'btn-sm btn-danger muted', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        if (editingEntryId === entry.id) {
          editingEntryId = null;
          draftText = '';
          draftIntent = '';
          if (textareaEl) textareaEl.value = '';
          if (intentEl) intentEl.value = '';
          syncComposerControls();
        }
        if (inspectingEntryId === entry.id) {
          inspectingEntryId = null;
          grammarResult = null;
          wordAnalysis = null;
          markerTargetText = '';
        }
        app.deleteJournalEntry(entry.id);
        setStatus('Deleted journal entry.', 'info');
      });

      btns.append(spkBtn, inspectBtn, editBtn, delBtn);
      card.append(btns);
      historySlot.append(card);
    }
  }

  return {
    render(state) {
      if (!container) return;
      buildShell();
      renderStreak(state);
      renderMarker(state);
      renderHistory(state);
      if (statusMsg) setStatus(statusMsg, statusKind);
    },
    runMarker,
  };
}
