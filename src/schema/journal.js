// Pure schema, persistence normalisation, and streak engine for the Daily Cantonese Journal.

import { toLocalDateKey } from './lessonProgress.js';

export const JOURNAL_SCHEMA_VERSION = 1;
export const MAX_JOURNAL_ENTRIES = 365;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86400000;

function nonNegInt(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
}

function makeJournalId() {
  const rand = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  return `j_${Date.now()}_${rand}`;
}

function addDaysToDateKey(dateKey, deltaDays) {
  const ts = Date.parse(`${dateKey}T00:00:00.000Z`);
  if (!Number.isFinite(ts)) return dateKey;
  return new Date(ts + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

function normaliseMarkerSummary(raw) {
  if (!raw || typeof raw !== 'object') {
    return { fixCount: 0, tipCount: 0, wordCount: 0 };
  }
  return {
    fixCount: nonNegInt(raw.fixCount),
    tipCount: nonNegInt(raw.tipCount),
    wordCount: nonNegInt(raw.wordCount),
  };
}

export function normaliseJournalEntry(raw, nowIso = new Date().toISOString()) {
  if (!raw || typeof raw !== 'object') return null;
  const text = String(raw.text ?? '').trim();
  if (!text) return null;

  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt.trim()
    ? raw.createdAt.trim()
    : nowIso;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
    ? raw.updatedAt.trim()
    : createdAt;
  const rawDate = typeof raw.dateKey === 'string' ? raw.dateKey.trim() : '';
  const dateKey = DATE_KEY_RE.test(rawDate) ? rawDate : toLocalDateKey(createdAt);
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeJournalId();

  return {
    id,
    dateKey,
    text,
    englishIntent: String(raw.englishIntent ?? '').trim(),
    aiFeedback: String(raw.aiFeedback ?? '').trim(),
    markerSummary: normaliseMarkerSummary(raw.markerSummary),
    createdAt,
    updatedAt,
  };
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    const dateCmp = b.dateKey.localeCompare(a.dateKey);
    if (dateCmp !== 0) return dateCmp;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function createDefaultJournalSnapshot(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(src.entries) ? src.entries : [];
  const seenIds = new Set();
  const entries = [];
  for (const item of list) {
    const clean = normaliseJournalEntry(item);
    if (!clean || seenIds.has(clean.id)) continue;
    seenIds.add(clean.id);
    entries.push(clean);
  }
  const sorted = sortEntries(entries).slice(0, MAX_JOURNAL_ENTRIES);
  return {
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    entries: sorted,
    wordsAddedCount: nonNegInt(src.wordsAddedCount),
    updatedAt: typeof src.updatedAt === 'string' && src.updatedAt.trim()
      ? src.updatedAt.trim()
      : null,
  };
}

export function getJournalStreak(entriesOrSnapshot, nowIso = new Date().toISOString()) {
  const entries = Array.isArray(entriesOrSnapshot)
    ? entriesOrSnapshot.map((e) => normaliseJournalEntry(e, nowIso)).filter(Boolean)
    : createDefaultJournalSnapshot(entriesOrSnapshot).entries;

  const dateSet = new Set();
  for (const entry of entries) {
    if (DATE_KEY_RE.test(entry.dateKey)) dateSet.add(entry.dateKey);
  }
  const uniqueDates = Array.from(dateSet).sort();

  let longest = 0;
  let run = 0;
  let prevKey = '';
  for (const key of uniqueDates) {
    if (prevKey && addDaysToDateKey(prevKey, 1) === key) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevKey = key;
  }

  const todayKey = toLocalDateKey(nowIso);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const wroteToday = dateSet.has(todayKey);

  let current = 0;
  let atRisk = false;
  if (wroteToday) {
    let cursor = todayKey;
    while (dateSet.has(cursor)) {
      current += 1;
      cursor = addDaysToDateKey(cursor, -1);
    }
  } else if (dateSet.has(yesterdayKey)) {
    let cursor = yesterdayKey;
    while (dateSet.has(cursor)) {
      current += 1;
      cursor = addDaysToDateKey(cursor, -1);
    }
    atRisk = true;
  }

  const recentDays = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dateKey = addDaysToDateKey(todayKey, -offset);
    recentDays.push({
      dateKey,
      hasEntry: dateSet.has(dateKey),
      isToday: offset === 0,
    });
  }

  return {
    current,
    longest: Math.max(longest, current),
    wroteToday,
    atRisk,
    totalDays: uniqueDates.length,
    totalEntries: entries.length,
    lastEntryDate: uniqueDates.length ? uniqueDates[uniqueDates.length - 1] : null,
    recentDays,
  };
}

export function upsertJournalEntry(snapshot, payload = {}, nowIso = new Date().toISOString()) {
  const current = createDefaultJournalSnapshot(snapshot);
  const text = String(payload.text ?? '').trim();
  if (!text) return { snapshot: current, entry: null, isNew: false };

  const existingId = typeof payload.id === 'string' && payload.id.trim() ? payload.id.trim() : '';
  const existing = existingId ? current.entries.find((e) => e.id === existingId) : null;

  if (existing) {
    const updated = normaliseJournalEntry({
      ...existing,
      text,
      englishIntent: payload.englishIntent !== undefined ? payload.englishIntent : existing.englishIntent,
      aiFeedback: payload.aiFeedback !== undefined ? payload.aiFeedback : existing.aiFeedback,
      markerSummary: payload.markerSummary !== undefined ? payload.markerSummary : existing.markerSummary,
      updatedAt: nowIso,
    }, nowIso);
    const nextEntries = sortEntries(
      current.entries.map((e) => (e.id === existing.id ? updated : e)),
    ).slice(0, MAX_JOURNAL_ENTRIES);
    return {
      snapshot: { ...current, entries: nextEntries, updatedAt: nowIso },
      entry: updated,
      isNew: false,
    };
  }

  const rawDate = typeof payload.dateKey === 'string' ? payload.dateKey.trim() : '';
  const created = normaliseJournalEntry({
    id: existingId || makeJournalId(),
    dateKey: DATE_KEY_RE.test(rawDate) ? rawDate : toLocalDateKey(nowIso),
    text,
    englishIntent: payload.englishIntent || '',
    aiFeedback: payload.aiFeedback || '',
    markerSummary: payload.markerSummary,
    createdAt: nowIso,
    updatedAt: nowIso,
  }, nowIso);

  const nextEntries = sortEntries([created, ...current.entries]).slice(0, MAX_JOURNAL_ENTRIES);
  return {
    snapshot: { ...current, entries: nextEntries, updatedAt: nowIso },
    entry: created,
    isNew: true,
  };
}

export function removeJournalEntry(snapshot, entryId, nowIso = new Date().toISOString()) {
  const current = createDefaultJournalSnapshot(snapshot);
  const id = String(entryId ?? '').trim();
  if (!id) return current;
  const nextEntries = current.entries.filter((e) => e.id !== id);
  if (nextEntries.length === current.entries.length) return current;
  return { ...current, entries: nextEntries, updatedAt: nowIso };
}

export function setJournalAiFeedback(snapshot, entryId, aiFeedback, nowIso = new Date().toISOString()) {
  const current = createDefaultJournalSnapshot(snapshot);
  const id = String(entryId ?? '').trim();
  if (!id) return current;
  let changed = false;
  const nextEntries = current.entries.map((e) => {
    if (e.id !== id) return e;
    changed = true;
    return {
      ...e,
      aiFeedback: String(aiFeedback ?? '').trim(),
      updatedAt: nowIso,
    };
  });
  if (!changed) return current;
  return { ...current, entries: sortEntries(nextEntries), updatedAt: nowIso };
}

export function incrementJournalWordsAdded(snapshot, delta = 1, nowIso = new Date().toISOString()) {
  const current = createDefaultJournalSnapshot(snapshot);
  const add = nonNegInt(delta);
  if (!add) return current;
  return {
    ...current,
    wordsAddedCount: current.wordsAddedCount + add,
    updatedAt: nowIso,
  };
}
