// Primary bottom-nav tab definitions and sub-tab active-state resolution.

export const PRIMARY_TABS = Object.freeze(['browse', 'quiz', 'dict', 'more']);
export const MORE_SUBTABS = Object.freeze(['tones', 'prompt', 'refs']);

export function resolveActiveNavTab(activeTab) {
  if (activeTab === 'more' || MORE_SUBTABS.includes(activeTab)) return 'more';
  if (PRIMARY_TABS.includes(activeTab)) return activeTab;
  return 'browse';
}
