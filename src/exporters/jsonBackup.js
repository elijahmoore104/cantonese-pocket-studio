// JSON backup builder wrapping localStore fail-closed exports and browser file downloads.

export function buildJsonBackup(
  store,
  { includePrivate = false, includeSrs = true, now } = {},
) {
  const totalCards = store.loadCards()?.cards?.length || 0;
  const bundle = store.exportBundle({ includePrivate, includeSrs, now });
  const exportedCount = bundle.cards.length;
  return {
    json: JSON.stringify(bundle, null, 2),
    exportedCount,
    excludedPrivateCount: Math.max(0, totalCards - exportedCount),
    includesPrivate: bundle.includesPrivate,
  };
}

export function downloadTextFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
