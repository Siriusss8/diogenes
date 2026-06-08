/**
 * ThemeManager — handles light/dark theme switching with localStorage persistence.
 * Applies theme via `data-theme` attribute on `document.documentElement`.
 * Falls back to system preference (`prefers-color-scheme`) when no saved preference exists.
 */

export type Theme = 'light' | 'dark';

export interface ThemeManager {
  getTheme(): Theme;
  setTheme(theme: Theme): void;
  toggle(): void;
}

const STORAGE_KEY = 'diogenes-theme';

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
  storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null,
  root: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null,
  mediaQuery: MediaQueryList | null = typeof window !== 'undefined'
    ? window.matchMedia('(prefers-color-scheme: dark)')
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

    // 2. Fall back to system preference
    if (mediaQuery && mediaQuery.matches) {
      return 'dark';
    }

    // 3. Default to light
    return 'light';
  }

  function applyTheme(theme: Theme): void {
    if (root) {
      root.setAttribute('data-theme', theme);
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
