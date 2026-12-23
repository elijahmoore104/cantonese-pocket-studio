// Persistent storage request, quota inspection, local byte estimate, and backup health helpers.

export const BACKUP_REMINDER_DAYS = 14;
const MS_PER_DAY = 86400000;
const AU_MONTHS = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]);
const APP_KEY_PREFIX = 'canto_pocket_studio_';

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  const kb = value / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function formatAuDate(iso) {
  if (typeof iso !== 'string' || !iso.trim()) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const day = String(d.getUTCDate()).padStart(2, '0');
  const mon = AU_MONTHS[d.getUTCMonth()];
  return `${day} ${mon} ${d.getUTCFullYear()}`;
}

export async function requestPersistentStorage(nav = globalThis.navigator) {
  const storageApi = nav?.storage;
  if (!storageApi || typeof storageApi.persist !== 'function') {
    return { supported: false, persisted: false, newlyGranted: false };
  }
  try {
    if (typeof storageApi.persisted === 'function') {
      const already = Boolean(await storageApi.persisted());
      if (already) return { supported: true, persisted: true, newlyGranted: false };
    }
    const granted = Boolean(await storageApi.persist());
    return { supported: true, persisted: granted, newlyGranted: granted };
  } catch {
    return { supported: true, persisted: false, newlyGranted: false };
  }
}

export async function getStorageEstimate(nav = globalThis.navigator) {
  const storageApi = nav?.storage;
  if (!storageApi || typeof storageApi.estimate !== 'function') {
    return { supported: false, usageBytes: 0, quotaBytes: 0, percentUsed: 0 };
  }
  try {
    const est = await storageApi.estimate();
    const usageBytes = Math.max(0, Number(est?.usage) || 0);
    const quotaBytes = Math.max(0, Number(est?.quota) || 0);
    const percentUsed = quotaBytes > 0 ? Math.min(100, Math.round((usageBytes / quotaBytes) * 100)) : 0;
    return { supported: true, usageBytes, quotaBytes, percentUsed };
  } catch {
    return { supported: false, usageBytes: 0, quotaBytes: 0, percentUsed: 0 };
  }
}

export function computeLocalStorageBytes(storage = globalThis.localStorage) {
  if (!storage || typeof storage.key !== 'function' || typeof storage.getItem !== 'function') {
    return 0;
  }
  try {
    let total = 0;
    const len = Number(storage.length) || 0;
    for (let i = 0; i < len; i += 1) {
      const key = storage.key(i);
      if (!key || !String(key).startsWith(APP_KEY_PREFIX)) continue;
      const val = storage.getItem(key);
      total += (String(key).length + String(val ?? '').length) * 2;
    }
    return total;
  } catch {
    return 0;
  }
}

export function getBackupHealth({
  lastBackupAt = null,
  hasUserProgress = false,
  nowIso = new Date().toISOString(),
  reminderDays = BACKUP_REMINDER_DAYS,
} = {}) {
  const backupTs = typeof lastBackupAt === 'string' && lastBackupAt.trim() ? Date.parse(lastBackupAt) : NaN;
  if (!Number.isFinite(backupTs)) {
    return {
      status: 'never',
      daysSinceBackup: null,
      lastBackupLabel: 'Never',
      needsReminder: Boolean(hasUserProgress),
      message: hasUserProgress
        ? 'No JSON backup saved yet — download a copy occasionally.'
        : 'No backup saved yet.',
    };
  }

  const nowTs = Date.parse(nowIso);
  const effectiveNow = Number.isFinite(nowTs) ? nowTs : Date.now();
  const daysSinceBackup = Math.max(0, Math.floor((effectiveNow - backupTs) / MS_PER_DAY));
  const dateStr = formatAuDate(lastBackupAt);
  const ageText = daysSinceBackup === 0
    ? 'today'
    : daysSinceBackup === 1
      ? '1 day ago'
      : `${daysSinceBackup} days ago`;

  if (daysSinceBackup >= reminderDays) {
    return {
      status: 'due',
      daysSinceBackup,
      lastBackupLabel: dateStr,
      needsReminder: true,
      message: `Last backup: ${dateStr} (${ageText}) — consider saving a fresh JSON copy.`,
    };
  }

  return {
    status: 'ok',
    daysSinceBackup,
    lastBackupLabel: dateStr,
    needsReminder: false,
    message: `Last backup: ${dateStr} (${ageText}).`,
  };
}
