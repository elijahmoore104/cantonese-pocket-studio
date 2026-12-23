// Theme mode controller supporting system, light, and dark Milk Tea & Neon themes.

export const THEME_MODES = Object.freeze(['system', 'light', 'dark']);
export const THEME_COLORS = Object.freeze({
  light: '#fff9f0',
  dark: '#1a130f',
});

export function normaliseThemeMode(mode) {
  return THEME_MODES.includes(mode) ? mode : 'system';
}

export function resolveEffectiveTheme(mode, prefersDark = false) {
  const normalised = normaliseThemeMode(mode);
  if (normalised === 'system') return prefersDark ? 'dark' : 'light';
  return normalised;
}

export function getSystemPrefersDark(win = globalThis.window) {
  try {
    return Boolean(win?.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
  } catch {
    return false;
  }
}

export function applyThemeToDocument(mode, { doc = globalThis.document, win = globalThis.window } = {}) {
  const normalised = normaliseThemeMode(mode);
  const effective = resolveEffectiveTheme(normalised, getSystemPrefersDark(win));

  if (doc?.documentElement?.dataset) {
    doc.documentElement.dataset.theme = normalised;
  }
  const meta = doc?.querySelector?.('meta[name="theme-color"]');
  if (meta) {
    if (typeof meta.setAttribute === 'function') {
      meta.setAttribute('content', THEME_COLORS[effective]);
    } else {
      meta.content = THEME_COLORS[effective];
    }
  }
  return { mode: normalised, effective };
}

export function watchSystemTheme(onChange, win = globalThis.window) {
  if (typeof onChange !== 'function' || typeof win?.matchMedia !== 'function') {
    return () => {};
  }
  const mq = win.matchMedia('(prefers-color-scheme: dark)');
  if (!mq) return () => {};
  const handler = (event) => onChange(Boolean(event?.matches));
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }
  if (typeof mq.addListener === 'function') {
    mq.addListener(handler);
    return () => mq.removeListener?.(handler);
  }
  return () => {};
}
