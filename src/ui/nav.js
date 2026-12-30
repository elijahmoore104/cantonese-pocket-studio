// Primary bottom-nav tab definitions and sub-tab active-state resolution.

export const PRIMARY_TABS = Object.freeze(['browse', 'quiz', 'dict', 'resources', 'more']);
export const MORE_SUBTABS = Object.freeze(['prompt']);
export const RESOURCE_SUBTABS = Object.freeze(['tones', 'learn', 'credits']);
export const STUDY_SUBTABS = Object.freeze(['lessons', 'flashcards', 'vocab', 'journal']);

export function resolveActiveNavTab(activeTab) {
  if (activeTab === 'more' || MORE_SUBTABS.includes(activeTab)) return 'more';
  if (activeTab === 'resources' || activeTab === 'tones' || activeTab === 'refs') return 'resources';
  if (activeTab === 'study' || STUDY_SUBTABS.includes(activeTab)) return 'quiz';
  if (PRIMARY_TABS.includes(activeTab)) return activeTab;
  return 'browse';
}

export function resolveResourceSubtab(subtab) {
  return RESOURCE_SUBTABS.includes(subtab) ? subtab : 'tones';
}

export function resolveStudySubtab(subtab) {
  return STUDY_SUBTABS.includes(subtab) ? subtab : 'lessons';
}
