// Feature: diogenes, Property 10: Theme Persistence Round-Trip

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { createThemeManager, type Theme } from './theme-manager';

// --- Generators ---

/** Generate a valid theme value */
const themeArb: fc.Arbitrary<Theme> = fc.constantFrom('light' as Theme, 'dark' as Theme);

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

// --- Property Tests ---

describe('Property 10: Theme Persistence Round-Trip', () => {
  // **Validates: Requirements 7.3**

  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('html');
  });

  it('for any theme value, set and read back returns the same value', () => {
    fc.assert(
      fc.property(
        themeArb,
        (theme) => {
          const storage = createMockStorage();
          const mq = createMockMediaQuery(false);
          const tm = createThemeManager(storage, root, mq);

          // Set the theme
          tm.setTheme(theme);

          // Read back immediately
          expect(tm.getTheme()).toBe(theme);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('for any theme value, set and read back after simulated reload returns the same value', () => {
    fc.assert(
      fc.property(
        themeArb,
        (theme) => {
          // Shared storage simulates persistence across page reloads
          const storage = createMockStorage();
          const mq = createMockMediaQuery(false);

          // First session: set the theme
          const tm1 = createThemeManager(storage, root, mq);
          tm1.setTheme(theme);

          // Simulate reload: create a new ThemeManager with the same storage
          const newRoot = document.createElement('html');
          const tm2 = createThemeManager(storage, newRoot, mq);

          // The new manager should read the persisted theme
          expect(tm2.getTheme()).toBe(theme);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('for any theme value, set persists correctly regardless of system preference', () => {
    fc.assert(
      fc.property(
        themeArb,
        fc.boolean(),
        (theme, systemDark) => {
          const storage = createMockStorage();
          const mq = createMockMediaQuery(systemDark);

          // Set theme in first session
          const tm1 = createThemeManager(storage, root, mq);
          tm1.setTheme(theme);

          // Simulate reload with potentially different system preference
          const newRoot = document.createElement('html');
          const oppositeSystemMq = createMockMediaQuery(!systemDark);
          const tm2 = createThemeManager(storage, newRoot, oppositeSystemMq);

          // Saved preference should override system preference
          expect(tm2.getTheme()).toBe(theme);
        }
      ),
      { numRuns: 100 }
    );
  });
});
