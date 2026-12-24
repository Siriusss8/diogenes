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
import { CURRENT_VERSION } from './lib/db-builder';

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

describe('Adding word forms to an existing dictionary', () => {
  const showNotice = vi.fn();
  if (!customElements.get('app-shell')) {
    customElements.define('app-shell', class extends HTMLElement { showNotice = showNotice; });
  }

  async function open(morphCount: number, addWordForms: () => Promise<boolean>, onLine = true, version = CURRENT_VERSION) {
    vi.resetModules();
    showNotice.mockClear();
    document.body.innerHTML = '<div id="app"></div>';
    vi.stubGlobal('crossOriginIsolated', true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.doMock('./components/app-shell', () => ({}));
    vi.doMock('./lib/search-engine', () => ({
      createSearchEngine: () => ({ getStatus: async () => ({ isReady: true, setupRequired: false, version, entryCount: 9, morphCount }) }),
    }));
    const add = vi.fn(addWordForms);
    vi.doMock('./lib/word-forms', () => ({ addWordForms: add }));
    await import('./main');
    await vi.waitFor(() => expect(document.querySelector('app-shell')).not.toBeNull());
    await new Promise(resolve => setTimeout(resolve, 0));
    return add;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should add them when the dictionary has none, then clear the notice', async () => {
    expect(await open(0, async () => true)).toHaveBeenCalledTimes(1);
    expect(showNotice).toHaveBeenLastCalledWith('');
  });

  it('should leave a complete dictionary alone', async () => {
    expect(await open(340124, async () => true)).not.toHaveBeenCalled();
  });

  it('should wait until there is a connection', async () => {
    expect(await open(0, async () => true, false)).not.toHaveBeenCalled();
    expect(showNotice).not.toHaveBeenCalled();
  });

  it('should keep the dictionary open and say so when it fails', async () => {
    await open(0, async () => { throw new Error('offline'); });
    expect(document.querySelector('app-shell')).not.toBeNull();
    expect(showNotice).toHaveBeenLastCalledWith(expect.stringMatching(/try again/));
  });

  it('should offer to rebuild an older dictionary once its word forms are there', async () => {
    await open(0, async () => true, true, '1.0.0');
    expect(showNotice).toHaveBeenLastCalledWith(expect.stringMatching(/Rebuilding it fixes them/), '', expect.any(Array));
    await open(0, async () => { throw new Error('offline'); }, true, '1.0.0');
    expect(showNotice).not.toHaveBeenCalledWith(expect.stringMatching(/Rebuilding/), '', expect.anything());
  });
});

describe('Setup that fails', () => {
  const page = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  beforeEach(async () => {
    document.body.innerHTML = '<div id="app"></div>';
    vi.resetModules();
    vi.stubGlobal('crossOriginIsolated', true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.doMock('./styles/theme.css', () => ({}));
    vi.doMock('./style.css', () => ({}));
    vi.doMock('./lib/search-engine', () => ({
      createSearchEngine: () => ({ getStatus: async () => ({ setupRequired: true, version: null }) }),
    }));
    vi.doMock('./lib/download-manager', () => ({
      SOURCE_URLS: { shortdefs: '/shortdefs' },
      getLSJFileUrls: () => ['/lsj1.xml'],
      resolveSourceUrl: (url: string) => url,
    }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    await import('./main');
    await vi.waitFor(() => expect(page('start-setup')).not.toBeNull());
    page('start-setup').click();
    await vi.waitFor(() => expect(page('setup-error').hidden).toBe(false));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should explain the problem without addresses or codes, and offer a retry', () => {
    expect(page('setup-error').textContent).toContain('Check your internet connection');
    expect(page('setup-error').textContent).not.toMatch(/http|503|lsj1/i);
    expect(page('setup-progress').hidden).toBe(true);
    expect(document.activeElement).toBe(page('start-setup'));
  });

  it('should clear the old error when trying again', () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    page('start-setup').click();
    expect(page('setup-error').hidden).toBe(true);
    expect(page('setup-progress').hidden).toBe(false);
  });
});

describe('Opening without a connection', () => {
  async function open(getStatus: () => Promise<unknown>): Promise<string> {
    document.body.innerHTML = '<div id="app"></div>';
    vi.resetModules();
    vi.stubGlobal('crossOriginIsolated', true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.doMock('./lib/search-engine', () => ({ createSearchEngine: () => ({ getStatus }) }));
    await import('./main');
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());
    return document.querySelector('[role="alert"]')!.textContent!;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should ask for a connection when the dictionary was never set up', async () => {
    expect(await open(async () => ({ setupRequired: true, stored: true }))).toContain('one-time initial setup');
  });

  it('should not claim setup is needed when the stored dictionary could not be read', async () => {
    for (const getStatus of [async () => ({ setupRequired: true, stored: false }), async () => { throw new Error('timed out'); }]) {
      const text = await open(getStatus);
      expect(text).toContain('open the dictionary');
      expect(text).not.toContain('setup');
    }
  });
});
