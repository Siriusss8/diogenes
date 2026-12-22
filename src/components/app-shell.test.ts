import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import './app-shell';
import { AppShell } from './app-shell';
import type { SearchEngine } from '@/lib/search-engine';
import type { DictionaryEntry } from '@/types/index';

function createMockSearchEngine(overrides: Partial<SearchEngine> = {}): SearchEngine {
  return {
    search: vi.fn().mockResolvedValue({ entries: [], suggestions: [] }),
    autocomplete: vi.fn().mockResolvedValue([]),
    lookupLemma: vi.fn().mockResolvedValue(null),
    analyzeMorphology: vi.fn().mockResolvedValue([]),
    getStatus: vi.fn().mockResolvedValue({ isReady: true, setupRequired: false, version: '1.0', entryCount: 100, morphCount: 50 }),
    sendRaw: vi.fn().mockResolvedValue({ id: 'mock', type: 'setup.done' }),
    addBookmark: vi.fn().mockResolvedValue([]),
    removeBookmark: vi.fn().mockResolvedValue([]),
    listBookmarks: vi.fn().mockResolvedValue([]),
    dispose: vi.fn(),
    ...overrides,
  };
}

function createMockEntry(overrides: Partial<DictionaryEntry> = {}): DictionaryEntry {
  return {
    id: 1,
    lemma: 'λόγος',
    lemmaNormalized: 'λογος',
    shortDef: 'word, speech, reason',
    grammar: null,
    senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }],
    citations: [],
    crossRefs: [],
    source: 'lsj',
    ...overrides,
  };
}

function getComponent(): AppShell {
  const el = document.createElement('app-shell') as AppShell;
  document.body.appendChild(el);
  return el;
}

function flushPromises(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

describe('AppShell Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('app-shell')).toBeDefined();
  });

  describe('rendering', () => {
    it('should render a search-bar element', () => {
      const el = getComponent();
      const searchBar = el.shadowRoot!.querySelector('search-bar');
      expect(searchBar).not.toBeNull();
    });

    it('should render a search-results element', () => {
      const el = getComponent();
      const searchResults = el.shadowRoot!.querySelector('search-results');
      expect(searchResults).not.toBeNull();
    });

    it('should render a dict-entry element', () => {
      const el = getComponent();
      const dictEntry = el.shadowRoot!.querySelector('dict-entry');
      expect(dictEntry).not.toBeNull();
    });

    it('should render header with search-bar', () => {
      const el = getComponent();
      const header = el.shadowRoot!.querySelector('.app-header');
      expect(header).not.toBeNull();
      expect(header!.querySelector('search-bar')).not.toBeNull();
    });

    it('should render main area with results and entry panels', () => {
      const el = getComponent();
      const main = el.shadowRoot!.querySelector('.app-main');
      expect(main).not.toBeNull();
      expect(main!.querySelector('.results-panel')).not.toBeNull();
      expect(main!.querySelector('.entry-panel')).not.toBeNull();
    });

    it('should have aria-label on results panel', () => {
      const el = getComponent();
      const resultsPanel = el.shadowRoot!.querySelector('.results-panel');
      expect(resultsPanel!.getAttribute('aria-label')).toBe('Search results');
    });

    it('should have aria-label on entry panel', () => {
      const el = getComponent();
      const entryPanel = el.shadowRoot!.querySelector('.entry-panel');
      expect(entryPanel!.getAttribute('aria-label')).toBe('Dictionary entry');
    });
  });

  describe('searchEngine property', () => {
    it('should accept a searchEngine property', () => {
      const el = getComponent();
      const engine = createMockSearchEngine();
      el.searchEngine = engine;
      expect(el.searchEngine).toBe(engine);
    });

    it('should default to null', () => {
      const el = getComponent();
      expect(el.searchEngine).toBeNull();
    });
  });

  describe('event wiring: search-submit', () => {
    it('should call searchEngine.search when search-submit is dispatched', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine();
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')!;
      searchBar.dispatchEvent(new CustomEvent('search-submit', {
        detail: { query: 'λόγος', raw: 'logos' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(engine.search).toHaveBeenCalledWith('λόγος');
    });

    it('should set results on search-results after search', async () => {
      const entries = [createMockEntry()];
      const el = getComponent();
      const engine = createMockSearchEngine({
        search: vi.fn().mockResolvedValue({ entries, suggestions: [] }),
      });
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')!;
      searchBar.dispatchEvent(new CustomEvent('search-submit', {
        detail: { query: 'λόγος', raw: 'logos' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      const searchResults = el.shadowRoot!.querySelector('search-results') as any;
      expect(searchResults.results).toEqual(entries);
    });

    it('should not throw when searchEngine is null', () => {
      const el = getComponent();
      const searchBar = el.shadowRoot!.querySelector('search-bar')!;

      expect(() => {
        searchBar.dispatchEvent(new CustomEvent('search-submit', {
          detail: { query: 'λόγος', raw: 'logos' },
          bubbles: true,
          composed: true,
        }));
      }).not.toThrow();
    });
  });

  describe('"Did you mean" suggestions', () => {
    function submit(el: AppShell, query: string): Promise<void> {
      el.shadowRoot!.querySelector('search-bar')!.dispatchEvent(new CustomEvent('search-submit', {
        detail: { query, raw: query },
        bubbles: true,
        composed: true,
      }));
      return flushPromises();
    }

    function suggestionButtons(el: AppShell): HTMLButtonElement[] {
      const results = el.shadowRoot!.querySelector('search-results')!;
      return Array.from(results.shadowRoot!.querySelectorAll<HTMLButtonElement>('.suggestion-btn'));
    }

    beforeEach(() => {
      vi.useRealTimers();
    });

    it('should show suggestions when a search finds no entries', async () => {
      const el = getComponent();
      el.searchEngine = createMockSearchEngine({
        search: vi.fn().mockResolvedValue({ entries: [], suggestions: ['λόγος', 'λογίζομαι'] }),
      });

      await submit(el, 'λογξ');

      expect(suggestionButtons(el).map(b => b.textContent)).toEqual(['λόγος', 'λογίζομαι']);
    });

    it('should clear old suggestions when the next search has none', async () => {
      const el = getComponent();
      el.searchEngine = createMockSearchEngine({
        search: vi.fn()
          .mockResolvedValueOnce({ entries: [], suggestions: ['λόγος'] })
          .mockResolvedValueOnce({ entries: [], suggestions: [] }),
      });

      await submit(el, 'λογξ');
      expect(suggestionButtons(el)).toHaveLength(1);

      await submit(el, 'ξξξ');
      expect(suggestionButtons(el)).toHaveLength(0);
    });

    it('should search for a suggestion and show its entries when clicked', async () => {
      const entry = createMockEntry();
      const search = vi.fn()
        .mockResolvedValueOnce({ entries: [], suggestions: ['λόγος'] })
        .mockResolvedValueOnce({ entries: [entry], suggestions: [] });
      const el = getComponent();
      el.searchEngine = createMockSearchEngine({ search });

      await submit(el, 'λογξ');
      suggestionButtons(el)[0].click();
      await flushPromises();

      expect(search).toHaveBeenLastCalledWith('λόγος');
      const results = el.shadowRoot!.querySelector('search-results') as any;
      expect(results.results).toEqual([entry]);
      expect(suggestionButtons(el)).toHaveLength(0);
    });
  });

  describe('event wiring: autocomplete-request', () => {
    it('should call searchEngine.autocomplete when autocomplete-request is dispatched', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine();
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')!;
      searchBar.dispatchEvent(new CustomEvent('autocomplete-request', {
        detail: { query: 'λογ', raw: 'log' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(engine.autocomplete).toHaveBeenCalledWith('λογ');
    });

    it('should set suggestions on search-bar after autocomplete', async () => {
      const suggestions = ['λόγος', 'λογίζομαι'];
      const el = getComponent();
      const engine = createMockSearchEngine({
        autocomplete: vi.fn().mockResolvedValue(suggestions),
      });
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')! as any;
      searchBar.dispatchEvent(new CustomEvent('autocomplete-request', {
        detail: { query: 'λογ', raw: 'log' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(searchBar.suggestions).toEqual(suggestions);
    });
  });

  describe('event wiring: entry-select', () => {
    it('should set entry on dict-entry when entry-select is dispatched', () => {
      const el = getComponent();
      const entry = createMockEntry();

      const searchResults = el.shadowRoot!.querySelector('search-results')!;
      searchResults.dispatchEvent(new CustomEvent('entry-select', {
        detail: { entry },
        bubbles: true,
        composed: true,
      }));

      const dictEntry = el.shadowRoot!.querySelector('dict-entry') as any;
      expect(dictEntry.entry).toEqual(entry);
    });
  });

  describe('event wiring: suggestion-select from search-results', () => {
    it('should trigger a new search when suggestion-select is dispatched from search-results', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine();
      el.searchEngine = engine;

      const searchResults = el.shadowRoot!.querySelector('search-results')!;
      searchResults.dispatchEvent(new CustomEvent('suggestion-select', {
        detail: { suggestion: 'λόγος' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(engine.search).toHaveBeenCalledWith('λόγος');
    });
  });

  describe('event wiring: suggestion-select from search-bar', () => {
    it('should trigger a new search when suggestion-select is dispatched from search-bar', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine();
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')!;
      searchBar.dispatchEvent(new CustomEvent('suggestion-select', {
        detail: { suggestion: 'λέγω' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(engine.search).toHaveBeenCalledWith('λέγω');
    });
  });

  describe('event wiring: lookup-lemma', () => {
    it('should call searchEngine.lookupLemma when lookup-lemma is dispatched', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine();
      el.searchEngine = engine;

      const dictEntry = el.shadowRoot!.querySelector('dict-entry')!;
      dictEntry.dispatchEvent(new CustomEvent('lookup-lemma', {
        detail: { lemma: 'ἄνθρωπος' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(engine.lookupLemma).toHaveBeenCalledWith('ἄνθρωπος');
    });

    it('should set entry on dict-entry when lookupLemma returns a result', async () => {
      const entry = createMockEntry({ lemma: 'ἄνθρωπος' });
      const el = getComponent();
      const engine = createMockSearchEngine({
        lookupLemma: vi.fn().mockResolvedValue(entry),
      });
      el.searchEngine = engine;

      const dictEntry = el.shadowRoot!.querySelector('dict-entry')!;
      dictEntry.dispatchEvent(new CustomEvent('lookup-lemma', {
        detail: { lemma: 'ἄνθρωπος' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect((dictEntry as any).entry).toEqual(entry);
    });

    it('should not update dict-entry when lookupLemma returns null', async () => {
      const originalEntry = createMockEntry();
      const el = getComponent();
      const engine = createMockSearchEngine({
        lookupLemma: vi.fn().mockResolvedValue(null),
      });
      el.searchEngine = engine;

      const dictEntry = el.shadowRoot!.querySelector('dict-entry') as any;
      dictEntry.entry = originalEntry;

      dictEntry.dispatchEvent(new CustomEvent('lookup-lemma', {
        detail: { lemma: 'nonexistent' },
        bubbles: true,
        composed: true,
      }));

      vi.useRealTimers();
      await flushPromises();

      expect(dictEntry.entry).toEqual(originalEntry);
    });
  });

  describe('responsive layout structure', () => {
    it('should have a flex column layout on the app-shell container', () => {
      const el = getComponent();
      const shell = el.shadowRoot!.querySelector('.app-shell');
      expect(shell).not.toBeNull();
    });

    it('should have app-main containing both panels', () => {
      const el = getComponent();
      const main = el.shadowRoot!.querySelector('.app-main');
      const panels = main!.children;
      expect(panels.length).toBe(2);
      expect(panels[0].classList.contains('results-panel')).toBe(true);
      expect(panels[1].classList.contains('entry-panel')).toBe(true);
    });

    it('should include responsive media query styles in shadow DOM', () => {
      const el = getComponent();
      const style = el.shadowRoot!.querySelector('style');
      expect(style).not.toBeNull();
      expect(style!.textContent).toContain('@media (min-width: 768px)');
    });

    it('should include flex-direction: row in desktop media query', () => {
      const el = getComponent();
      const style = el.shadowRoot!.querySelector('style');
      expect(style!.textContent).toContain('flex-direction: row');
    });

    it('should include flex-direction: column for mobile layout', () => {
      const el = getComponent();
      const style = el.shadowRoot!.querySelector('style');
      expect(style!.textContent).toContain('flex-direction: column');
    });
  });

  describe('error handling', () => {
    it('should handle search engine errors gracefully', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine({
        search: vi.fn().mockRejectedValue(new Error('Search failed')),
      });
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')!;

      expect(() => {
        searchBar.dispatchEvent(new CustomEvent('search-submit', {
          detail: { query: 'λόγος', raw: 'logos' },
          bubbles: true,
          composed: true,
        }));
      }).not.toThrow();

      vi.useRealTimers();
      await flushPromises();
    });

    it('should handle autocomplete errors gracefully', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine({
        autocomplete: vi.fn().mockRejectedValue(new Error('Autocomplete failed')),
      });
      el.searchEngine = engine;

      const searchBar = el.shadowRoot!.querySelector('search-bar')!;

      expect(() => {
        searchBar.dispatchEvent(new CustomEvent('autocomplete-request', {
          detail: { query: 'λογ', raw: 'log' },
          bubbles: true,
          composed: true,
        }));
      }).not.toThrow();

      vi.useRealTimers();
      await flushPromises();
    });

    it('should handle lookupLemma errors gracefully', async () => {
      const el = getComponent();
      const engine = createMockSearchEngine({
        lookupLemma: vi.fn().mockRejectedValue(new Error('Lookup failed')),
      });
      el.searchEngine = engine;

      const dictEntry = el.shadowRoot!.querySelector('dict-entry')!;

      expect(() => {
        dictEntry.dispatchEvent(new CustomEvent('lookup-lemma', {
          detail: { lemma: 'ἄνθρωπος' },
          bubbles: true,
          composed: true,
        }));
      }).not.toThrow();

      vi.useRealTimers();
      await flushPromises();
    });
  });
});
