/**
 * Unit tests for the cross-origin isolation guard in main.ts.
 *
 * Validates: Requirements 3.4, 3.5
 *
 * 3.4: IF `self.crossOriginIsolated` is `false` when the application initializes,
 *      THEN the application SHALL display an error message in the `#app` container
 *      stating that cross-origin isolation is required and OPFS will not function,
 *      and SHALL NOT proceed with database initialization or search engine creation.
 *
 * 3.5: WHEN the application detects `self.crossOriginIsolated` is `false`,
 *      THEN the application SHALL render the error message within 1 second of page
 *      load without requiring any user interaction.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('Cross-origin isolation guard', () => {
  let originalCrossOriginIsolated: boolean;

  beforeEach(() => {
    // Save original value
    originalCrossOriginIsolated = self.crossOriginIsolated;

    // Set up DOM with #app element
    document.body.innerHTML = '<div id="app"></div>';

    // Reset module registry so main.ts can be re-imported fresh
    vi.resetModules();
  });

  afterEach(() => {
    // Restore crossOriginIsolated
    Object.defineProperty(self, 'crossOriginIsolated', {
      value: originalCrossOriginIsolated,
      writable: true,
      configurable: true,
    });

    vi.restoreAllMocks();
  });

  it('renders error message when crossOriginIsolated is false', async () => {
    // Mock crossOriginIsolated to false
    Object.defineProperty(self, 'crossOriginIsolated', {
      value: false,
      writable: true,
      configurable: true,
    });

    // Mock CSS imports (they are no-ops in jsdom but need to not throw)
    vi.doMock('./styles/theme.css', () => ({}));
    vi.doMock('./style.css', () => ({}));

    // Mock createSearchEngine to verify it's NOT called
    const mockCreateSearchEngine = vi.fn();
    vi.doMock('./lib/search-engine', () => ({
      createSearchEngine: mockCreateSearchEngine,
    }));

    // Mock download-manager to prevent import errors
    vi.doMock('./lib/download-manager', () => ({
      SOURCE_URLS: { shortdefs: '' },
      getLSJFileUrls: () => [],
    }));

    // Mock parsers
    vi.doMock('./lib/parsers/lsj-parser', () => ({
      parseLSJStream: vi.fn(),
    }));
    vi.doMock('./lib/parsers/shortdefs-parser', () => ({
      parseShortdefs: vi.fn(() => []),
    }));

    // Dynamically import main.ts which calls init() at module load
    await import('./main');

    // Allow any microtasks to flush
    await new Promise(resolve => setTimeout(resolve, 0));

    const app = document.getElementById('app')!;

    // Requirement 3.4: error message is displayed in #app
    const alertElement = app.querySelector('[role="alert"]');
    expect(alertElement).not.toBeNull();
    expect(app.innerHTML).toContain('Cross-Origin Isolation Required');
    expect(app.innerHTML).toContain('cross-origin isolation');
    expect(app.innerHTML).toContain('Cross-Origin-Opener-Policy: same-origin');
    expect(app.innerHTML).toContain('Cross-Origin-Embedder-Policy: require-corp');

    // Requirement 3.4: no search engine creation occurs
    expect(mockCreateSearchEngine).not.toHaveBeenCalled();
  });

  it('does not proceed with worker/engine initialization when not cross-origin isolated', async () => {
    // Mock crossOriginIsolated to false
    Object.defineProperty(self, 'crossOriginIsolated', {
      value: false,
      writable: true,
      configurable: true,
    });

    // Mock CSS imports
    vi.doMock('./styles/theme.css', () => ({}));
    vi.doMock('./style.css', () => ({}));

    // Track whether createSearchEngine is called
    const mockCreateSearchEngine = vi.fn();
    vi.doMock('./lib/search-engine', () => ({
      createSearchEngine: mockCreateSearchEngine,
    }));

    vi.doMock('./lib/download-manager', () => ({
      SOURCE_URLS: { shortdefs: '' },
      getLSJFileUrls: () => [],
    }));

    vi.doMock('./lib/parsers/lsj-parser', () => ({
      parseLSJStream: vi.fn(),
    }));
    vi.doMock('./lib/parsers/shortdefs-parser', () => ({
      parseShortdefs: vi.fn(() => []),
    }));

    // Spy on navigator.serviceWorker.register to ensure it's not called
    const registerSpy = vi.fn();
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: registerSpy },
      configurable: true,
    });

    await import('./main');
    await new Promise(resolve => setTimeout(resolve, 0));

    // No engine creation
    expect(mockCreateSearchEngine).not.toHaveBeenCalled();

    // No service worker registration
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('renders the error message immediately without user interaction (Req 3.5)', async () => {
    // Mock crossOriginIsolated to false
    Object.defineProperty(self, 'crossOriginIsolated', {
      value: false,
      writable: true,
      configurable: true,
    });

    vi.doMock('./styles/theme.css', () => ({}));
    vi.doMock('./style.css', () => ({}));
    vi.doMock('./lib/search-engine', () => ({
      createSearchEngine: vi.fn(),
    }));
    vi.doMock('./lib/download-manager', () => ({
      SOURCE_URLS: { shortdefs: '' },
      getLSJFileUrls: () => [],
    }));
    vi.doMock('./lib/parsers/lsj-parser', () => ({
      parseLSJStream: vi.fn(),
    }));
    vi.doMock('./lib/parsers/shortdefs-parser', () => ({
      parseShortdefs: vi.fn(() => []),
    }));

    await import('./main');
    await new Promise(resolve => setTimeout(resolve, 0));

    const app = document.getElementById('app')!;

    // The error message should be rendered without any button clicks or user action
    // Verify it's present in the DOM immediately after init
    const alertElement = app.querySelector('.isolation-error[role="alert"]');
    expect(alertElement).not.toBeNull();
    expect(alertElement!.querySelector('h2')!.textContent).toBe(
      'Cross-Origin Isolation Required',
    );
  });
});
