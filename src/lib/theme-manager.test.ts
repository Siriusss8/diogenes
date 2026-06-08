import { describe, it, expect, beforeEach } from 'vitest';
import { createThemeManager } from './theme-manager';

// --- Helpers ---

/** Simple in-memory Storage implementation for testing */
function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() { return store.size; },
    clear() { store.clear(); },
    getItem(key: string) { return store.get(key) ?? null; },
    setItem(key: string, value: string) { store.set(key, value); },
    removeItem(key: string) { store.delete(key); },
    key(index: number) { return [...store.keys()][index] ?? null; },
  };
}

/** Create a mock MediaQueryList */
function createMockMediaQuery(matches: boolean): MediaQueryList {
  return {
    matches,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  };
}

describe('ThemeManager', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('html');
  });

  describe('default theme detection (system preference)', () => {
    it('defaults to light when system prefers light', () => {
      const storage = createMockStorage();
      const mq = createMockMediaQuery(false);
      const tm = createThemeManager(storage, root, mq);

      expect(tm.getTheme()).toBe('light');
      expect(root.getAttribute('data-theme')).toBe('light');
    });

    it('defaults to dark when system prefers dark', () => {
      const storage = createMockStorage();
      const mq = createMockMediaQuery(true);
      const tm = createThemeManager(storage, root, mq);

      expect(tm.getTheme()).toBe('dark');
      expect(root.getAttribute('data-theme')).toBe('dark');
    });

    it('defaults to light when no media query available', () => {
      const storage = createMockStorage();
      const tm = createThemeManager(storage, root, null);

      expect(tm.getTheme()).toBe('light');
    });
  });

  describe('localStorage persistence', () => {
    it('uses saved preference from localStorage over system preference', () => {
      const storage = createMockStorage({ 'diogenes-theme': 'dark' });
      const mq = createMockMediaQuery(false); // system says light
      const tm = createThemeManager(storage, root, mq);

      expect(tm.getTheme()).toBe('dark');
    });

    it('saves theme to localStorage on setTheme', () => {
      const storage = createMockStorage();
      const mq = createMockMediaQuery(false);
      const tm = createThemeManager(storage, root, mq);

      tm.setTheme('dark');
      expect(storage.getItem('diogenes-theme')).toBe('dark');
    });

    it('saves theme to localStorage on toggle', () => {
      const storage = createMockStorage();
      const mq = createMockMediaQuery(false);
      const tm = createThemeManager(storage, root, mq);

      tm.toggle();
      expect(storage.getItem('diogenes-theme')).toBe('dark');
    });

    it('ignores invalid localStorage values and falls back to system preference', () => {
      const storage = createMockStorage({ 'diogenes-theme': 'invalid' });
      const mq = createMockMediaQuery(true);
      const tm = createThemeManager(storage, root, mq);

      expect(tm.getTheme()).toBe('dark');
    });

    it('works gracefully when storage is null', () => {
      const mq = createMockMediaQuery(false);
      const tm = createThemeManager(null, root, mq);

      expect(tm.getTheme()).toBe('light');
      // Should not throw when setting
      tm.setTheme('dark');
      expect(tm.getTheme()).toBe('dark');
    });
  });

  describe('setTheme and getTheme', () => {
    it('setTheme updates the current theme', () => {
      const storage = createMockStorage();
      const tm = createThemeManager(storage, root, createMockMediaQuery(false));

      tm.setTheme('dark');
      expect(tm.getTheme()).toBe('dark');

      tm.setTheme('light');
      expect(tm.getTheme()).toBe('light');
    });

    it('setTheme applies data-theme attribute to root element', () => {
      const storage = createMockStorage();
      const tm = createThemeManager(storage, root, createMockMediaQuery(false));

      tm.setTheme('dark');
      expect(root.getAttribute('data-theme')).toBe('dark');

      tm.setTheme('light');
      expect(root.getAttribute('data-theme')).toBe('light');
    });
  });

  describe('toggle behavior', () => {
    it('toggles from light to dark', () => {
      const storage = createMockStorage();
      const tm = createThemeManager(storage, root, createMockMediaQuery(false));

      expect(tm.getTheme()).toBe('light');
      tm.toggle();
      expect(tm.getTheme()).toBe('dark');
    });

    it('toggles from dark to light', () => {
      const storage = createMockStorage({ 'diogenes-theme': 'dark' });
      const tm = createThemeManager(storage, root, createMockMediaQuery(false));

      expect(tm.getTheme()).toBe('dark');
      tm.toggle();
      expect(tm.getTheme()).toBe('light');
    });

    it('double toggle returns to original theme', () => {
      const storage = createMockStorage();
      const tm = createThemeManager(storage, root, createMockMediaQuery(false));

      const original = tm.getTheme();
      tm.toggle();
      tm.toggle();
      expect(tm.getTheme()).toBe(original);
    });
  });

  describe('applying data-theme attribute', () => {
    it('sets data-theme on initialization', () => {
      const storage = createMockStorage({ 'diogenes-theme': 'dark' });
      createThemeManager(storage, root, createMockMediaQuery(false));

      expect(root.getAttribute('data-theme')).toBe('dark');
    });

    it('works when root is null (no DOM)', () => {
      const storage = createMockStorage();
      // Should not throw
      const tm = createThemeManager(storage, null, createMockMediaQuery(false));
      expect(tm.getTheme()).toBe('light');
      tm.setTheme('dark');
      expect(tm.getTheme()).toBe('dark');
    });
  });
});
