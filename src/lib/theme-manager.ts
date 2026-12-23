/**
 * ThemeManager — handles light/dark theme switching with localStorage persistence.
 * Applies theme via `data-theme` attribute on `document.documentElement`.
 * Without a saved preference it keeps the theme the page was served with, or
 * else follows the system preference (`prefers-color-scheme`).
 */

export type Theme = 'light' | 'dark';

export interface ThemeManager {
  getTheme(): Theme;
  setTheme(theme: Theme): void;
  toggle(): void;
}

/** index.html reads this key too, to avoid a flash of the wrong theme. */
const STORAGE_KEY = 'diogenes-theme';

/** Browsers can refuse access to storage altogether. */
function availableStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Create a ThemeManager instance.
 *
 * @param storage - Optional Storage implementation (defaults to window.localStorage).
 *                  Useful for testing or environments where localStorage is unavailable.
 * @param root - Optional root element to apply the data-theme attribute to
 *               (defaults to document.documentElement).
 * @param mediaQuery - Optional MediaQueryList for prefers-color-scheme detection.
 */
export function createThemeManager(
  storage: Storage | null = availableStorage(),
  root: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null,
  mediaQuery: MediaQueryList | null = typeof window !== 'undefined'
    ? window.matchMedia?.('(prefers-color-scheme: dark)') ?? null
    : null,
): ThemeManager {
  let currentTheme: Theme = resolveInitialTheme();

  // Apply immediately on creation
  applyTheme(currentTheme);

  function resolveInitialTheme(): Theme {
    // 1. Check localStorage for saved preference
    if (storage) {
      const saved = storage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    }

    // 2. Keep the theme the page was served with
    const served = root?.getAttribute('data-theme');
    if (served === 'light' || served === 'dark') return served;

    // 3. Fall back to system preference
    if (mediaQuery && mediaQuery.matches) {
      return 'dark';
    }

    // 4. Default to light
    return 'light';
  }

  function applyTheme(theme: Theme): void {
    if (root) {
      root.setAttribute('data-theme', theme);
    }
    // Match the browser's own bar to the page
    if (root && root === document.documentElement) {
      const background = getComputedStyle(root).getPropertyValue('--color-bg').trim();
      if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
    }
  }

  function getTheme(): Theme {
    return currentTheme;
  }

  function setTheme(theme: Theme): void {
    currentTheme = theme;
    applyTheme(theme);
    if (storage) {
      storage.setItem(STORAGE_KEY, theme);
    }
  }

  function toggle(): void {
    setTheme(currentTheme === 'light' ? 'dark' : 'light');
  }

  return { getTheme, setTheme, toggle };
}
