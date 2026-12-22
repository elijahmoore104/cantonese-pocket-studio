// Shared private-card visibility toggle button renderer.

export function renderVisibilityButton(buttonEl, { showPrivate, privateCount }) {
  if (!buttonEl) return;
  const suffix = privateCount > 0 ? ` (${privateCount})` : '';
  buttonEl.textContent = showPrivate ? `Private: Shown${suffix}` : `Private: Hidden${suffix}`;
  buttonEl.classList.toggle('active', Boolean(showPrivate));
  buttonEl.setAttribute('aria-pressed', showPrivate ? 'true' : 'false');
}
