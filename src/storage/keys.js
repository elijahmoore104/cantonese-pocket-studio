/**
 * Versioned localStorage keys and IndexedDB store constants.
 */

export const LEGACY_V1_KEY = 'canto_pocket_studio_v1';
export const LEGACY_V1_BACKUP_KEY = 'canto_pocket_studio_v1_backup';

export const CARDS_STORAGE_KEY = 'canto_pocket_studio_cards_v2';
export const SRS_STORAGE_KEY = 'canto_pocket_studio_srs_v2';
export const PREFS_STORAGE_KEY = 'canto_pocket_studio_prefs_v2';
export const LESSONS_STORAGE_KEY = 'canto_pocket_studio_lessons_v1';
export const JOURNAL_STORAGE_KEY = 'canto_pocket_studio_journal_v1';

export const IDB_NAME = 'canto_studio_db';
export const IDB_VERSION = 4;

export const IDB_STORES = Object.freeze({
  DICT_ENTRIES: 'dict_entries',
  DICT_META: 'dict_meta',
  FREQ_ENTRIES: 'freq_entries',
  FREQ_META: 'freq_meta',
  STROKES: 'strokes',
  AUDIO_BLOBS: 'audio_blobs',
});
