import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import './app-shell';
import { AppShell } from './app-shell';
import type { SearchEngine, SearchOutcome } from '@/lib/search-engine';
import type { SearchBar } from './search-bar';
import type { SearchResults } from './search-results';
import type { DictEntry } from './dict-entry';
import type { MorphResults } from './morph-results';
import type { DictionaryEntry, MorphAnalysis } from '@/types/index';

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

    it('should search for a cross-reference that has no entry of its own', async () => {
      vi.useRealTimers();
      const near = createMockEntry({ id: 9, lemma: 'ἀγνώς' });
      const el = getComponent();
      const engine = createMockSearchEngine({
        search: vi.fn().mockResolvedValue({ entries: [near], suggestions: [] }),
      });
      el.searchEngine = engine;
      const root = el.shadowRoot!;

      root.querySelector('dict-entry')!.dispatchEvent(new CustomEvent('lookup-lemma', {
        detail: { lemma: 'ἄγνωστον' }, bubbles: true, composed: true,
      }));
      await flushPromises();
      await flushPromises();

      expect(engine.search).toHaveBeenCalledWith('ἄγνωστον');
      expect((root.querySelector('search-bar') as SearchBar).value).toBe('ἄγνωστον');
      expect((root.querySelector('search-results') as SearchResults).results).toEqual([near]);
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

describe("AppShell keeps the user's place", () => {
  const logos = createMockEntry();
  const logios = createMockEntry({ id: 2, lemma: 'λόγιος', lemmaNormalized: 'λογιοσ', shortDef: 'learned' });
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    document.body.innerHTML = '';
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
      scrollIntoView(this, arg);
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  function setup(overrides: Partial<SearchEngine> = {}) {
    const el = getComponent();
    const engine = createMockSearchEngine(overrides);
    el.searchEngine = engine;
    const root = el.shadowRoot!;
    const searchBar = root.querySelector('search-bar') as SearchBar;
    return {
      el,
      engine,
      root,
      searchBar,
      input: searchBar.shadowRoot!.querySelector('input')!,
      results: root.querySelector('search-results') as SearchResults,
      entry: root.querySelector('dict-entry') as DictEntry,
      entryPanel: root.querySelector('.entry-panel') as HTMLElement,
      historySection: root.querySelector('.history-section') as HTMLElement,
      historyToggle: root.querySelector('.history-toggle') as HTMLButtonElement,
    };
  }

  function emit(target: Element, type: string, detail: unknown): void {
    target.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  function stubNarrowScreen(matches: boolean): void {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches }));
  }

  const found = (...entries: DictionaryEntry[]) => vi.fn().mockResolvedValue({ entries, suggestions: [] });

  describe('opening an entry', () => {
    it('should scroll to the entry when a result is tapped on a narrow screen', () => {
      stubNarrowScreen(true);
      const { results, entryPanel } = setup();
      emit(results, 'entry-select', { entry: logos });
      expect(scrollIntoView).toHaveBeenCalledWith(entryPanel, { block: 'start' });
    });

    it('should not move the page on a wide screen', () => {
      stubNarrowScreen(false);
      const { results, entryPanel } = setup();
      emit(results, 'entry-select', { entry: logos });
      expect(scrollIntoView).not.toHaveBeenCalledWith(entryPanel, expect.anything());
    });

    it('should return to the selected result from "Back to results"', async () => {
      stubNarrowScreen(true);
      const { root, searchBar, results } = setup({ search: found(logios, logos) });
      emit(searchBar, 'search-submit', { query: 'λογ' });
      await flushPromises();
      const item = results.shadowRoot!.querySelectorAll<HTMLElement>('.result-item')[1];
      item.click();
      scrollIntoView.mockClear();

      root.querySelector<HTMLButtonElement>('.back-to-results')!.click();
      expect(scrollIntoView).toHaveBeenCalledWith(item, { block: 'center' });
    });

    it.each([
      ['a result', 'search-results', 'entry-select', { entry: logios }],
      ['a cross-reference', 'dict-entry', 'lookup-lemma', { lemma: 'λόγιος' }],
      ['a saved word', 'bookmarks-panel', 'bookmark-select', { lemma: 'λόγιος' }],
    ])('should start at the top of an entry opened from %s', async (_name, tag, event, detail) => {
      const { root, entry, entryPanel } = setup({ lookupLemma: vi.fn().mockResolvedValue(logios) });
      entryPanel.scrollTop = 900;
      emit(root.querySelector(tag)!, event, detail);
      await flushPromises();
      expect(entry.entry).toBe(logios);
      expect(entryPanel.scrollTop).toBe(0);
    });
  });

  describe('autocomplete', () => {
    it('should ignore suggestions that arrive after the search was submitted', async () => {
      let reply!: (s: string[]) => void;
      const { searchBar } = setup({ autocomplete: vi.fn(() => new Promise<string[]>(r => { reply = r; })) });
      emit(searchBar, 'autocomplete-request', { query: 'λογ' });
      emit(searchBar, 'autocomplete-cancel', {});
      reply(['λόγος']);
      await flushPromises();
      expect(searchBar.suggestions).toEqual([]);
    });

    it('should ignore an older reply that arrives after a newer one', async () => {
      const replies: Array<(s: string[]) => void> = [];
      const { searchBar } = setup({ autocomplete: vi.fn(() => new Promise<string[]>(r => { replies.push(r); })) });
      emit(searchBar, 'autocomplete-request', { query: 'λο' });
      emit(searchBar, 'autocomplete-request', { query: 'λογ' });
      replies[1](['λόγος']);
      replies[0](['λοβός']);
      await flushPromises();
      expect(searchBar.suggestions).toEqual(['λόγος']);
    });
  });

  describe('history popover', () => {
    it('should close when a search is picked and return focus to its button', () => {
      const { root, historySection, historyToggle } = setup();
      historyToggle.click();
      expect(historySection.classList.contains('hidden')).toBe(false);

      emit(root.querySelector('history-panel')!, 'history-select', { query: 'λόγος' });
      expect(historySection.classList.contains('hidden')).toBe(true);
      expect(historyToggle.getAttribute('aria-expanded')).toBe('false');
      expect(root.activeElement).toBe(historyToggle);
    });

    it('should close on Escape', () => {
      const { historySection, historyToggle } = setup();
      historyToggle.click();
      historySection.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      expect(historySection.classList.contains('hidden')).toBe(true);
    });

    it('should close on a press outside but not on one inside', () => {
      const { root, historySection, historyToggle } = setup();
      historyToggle.click();
      const press = () => new Event('pointerdown', { bubbles: true, composed: true });
      root.querySelector('history-panel')!.dispatchEvent(press());
      expect(historySection.classList.contains('hidden')).toBe(false);
      root.querySelector('.app-main')!.dispatchEvent(press());
      expect(historySection.classList.contains('hidden')).toBe(true);
    });

    it('should float over the page with a height limit instead of pushing results down', () => {
      const { root } = setup();
      const css = root.querySelector('style')!.textContent!;
      const rule = css.match(/\.history-section\s*\{([^}]*)\}/)![1];
      expect(rule).toMatch(/position:\s*absolute/);
      expect(rule).toMatch(/max-height:\s*50vh/);
      expect(rule).toMatch(/overflow-y:\s*auto/);
    });
  });

  describe('search box', () => {
    it('should show the word picked from history', () => {
      const { root, input } = setup();
      input.value = 'old';
      emit(root.querySelector('history-panel')!, 'history-select', { query: 'λόγος' });
      expect(input.value).toBe('λόγος');
    });

    it('should show the word picked from "Did you mean"', () => {
      const { results, input } = setup();
      input.value = 'logxx';
      emit(results, 'suggestion-select', { suggestion: 'λόγος' });
      expect(input.value).toBe('λόγος');
    });
  });

  describe('entry shown after a new search', () => {
    async function searchFrom(previous: DictionaryEntry, query: string, ...entries: DictionaryEntry[]) {
      const ctx = setup({ search: found(...entries) });
      ctx.entry.entry = previous;
      emit(ctx.searchBar, 'search-submit', { query });
      await flushPromises();
      return ctx;
    }

    it('should open an exact match and mark it in the results', async () => {
      const { entry, results } = await searchFrom(logios, 'λογοσ', logos, logios);
      expect(entry.entry).toBe(logos);
      const selected = results.shadowRoot!.querySelectorAll('[aria-selected="true"]');
      expect(selected).toHaveLength(1);
      expect(selected[0].textContent).toContain('λόγος');
    });

    it('should close the previous entry when nothing matches exactly', async () => {
      const { entry } = await searchFrom(logios, 'λογ', logos, logios);
      expect(entry.entry).toBeNull();
    });

    it('should close the previous entry when there are no results', async () => {
      const { entry } = await searchFrom(logios, 'λογξξ');
      expect(entry.entry).toBeNull();
    });

    it('should use accents to choose between words spelled alike', async () => {
      const bios = createMockEntry({ id: 3, lemma: 'βίος', lemmaNormalized: 'βιοσ' });
      const bow = createMockEntry({ id: 4, lemma: 'βιός', lemmaNormalized: 'βιοσ' });
      expect((await searchFrom(logos, 'βιός', bios, bow)).entry.entry).toBe(bow);
    });

    it('should let the user choose when several words match equally', async () => {
      const bios = createMockEntry({ id: 3, lemma: 'βίος', lemmaNormalized: 'βιοσ' });
      const bow = createMockEntry({ id: 4, lemma: 'βιός', lemmaNormalized: 'βιοσ' });
      expect((await searchFrom(logos, 'βιοσ', bios, bow)).entry.entry).toBeNull();
    });

    it('should ignore an older search that finishes after a newer one', async () => {
      const replies: Array<(o: { entries: DictionaryEntry[]; suggestions: string[] }) => void> = [];
      const { searchBar, results, entry } = setup({ search: vi.fn(() => new Promise<SearchOutcome>(r => { replies.push(r); })) });
      emit(searchBar, 'search-submit', { query: 'λογιοσ' });
      emit(searchBar, 'search-submit', { query: 'λογοσ' });
      replies[1]({ entries: [logos], suggestions: [] });
      replies[0]({ entries: [logios], suggestions: [] });
      await flushPromises();
      expect(results.results).toEqual([logos]);
      expect(entry.entry).toBe(logos);
    });
  });
});

describe('AppShell Greek keyboard', () => {
  let resize: () => void;

  beforeEach(() => {
    document.body.innerHTML = '';
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resize = callback; }
      observe(): void {}
      disconnect(): void {}
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const root = getComponent().shadowRoot!;
    const section = root.querySelector<HTMLElement>('.keyboard-section')!;
    let height = 332;
    Object.defineProperty(section, 'offsetHeight', { get: () => height });
    return {
      section,
      toggle: root.querySelector<HTMLButtonElement>('.keyboard-toggle')!,
      keys: root.querySelector('virtual-keyboard')!.shadowRoot!.querySelector('.keyboard-panel')!,
      space: () => root.querySelector<HTMLElement>('.app-shell')!.style.getPropertyValue('--keyboard-height'),
      setHeight: (value: number) => { height = value; resize(); },
    };
  }

  it('should leave room below the page while open, so its end can be reached', () => {
    const { toggle, space } = setup();
    expect(space()).toBe('');
    toggle.click();
    expect(space()).toBe('332px');
    toggle.click();
    expect(space()).toBe('');
  });

  it('should adjust that room when the keyboard changes height', () => {
    const { toggle, space, setHeight } = setup();
    setHeight(280);
    expect(space()).toBe('');
    toggle.click();
    setHeight(349);
    expect(space()).toBe('349px');
  });

  it('should keep its keys rendered while it slides away', () => {
    const { section, toggle, keys } = setup();
    toggle.click();
    toggle.click();
    expect(section.classList.contains('hidden')).toBe(true);
    expect(keys.classList.contains('hidden')).toBe(false);
  });
});

describe('AppShell inflected forms', () => {
  const logos = createMockEntry();
  const lego = createMockEntry({ id: 2, lemma: 'λέγω', lemmaNormalized: 'λεγω' });
  const legeon = createMockEntry({ id: 3, lemma: 'λεγεών', lemmaNormalized: 'λεγεων' });
  const theos = createMockEntry({ id: 4, lemma: 'θεός', lemmaNormalized: 'θεοσ' });
  const theo = createMockEntry({ id: 5, lemma: 'θέω', lemmaNormalized: 'θεω' });
  const dictionary = [logos, lego, legeon, theos, theo];

  const formOf = (form: string, lemma: string, headword: string | null = lemma): MorphAnalysis =>
    ({ form, lemma, headword, partOfSpeech: 'noun', parsing: {} });

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  async function search(query: string, entries: DictionaryEntry[], analyses: MorphAnalysis[], suggestions: string[] = []) {
    const el = getComponent();
    el.searchEngine = createMockSearchEngine({
      search: vi.fn().mockResolvedValue({ entries, suggestions }),
      analyzeMorphology: vi.fn().mockResolvedValue(analyses),
      // The worker sends a new copy each time
      lookupLemma: vi.fn(async (lemma: string) => structuredClone(dictionary.find(entry => entry.lemma === lemma) ?? null)),
    });
    const root = el.shadowRoot!;
    root.querySelector('search-bar')!.dispatchEvent(new CustomEvent('search-submit', { detail: { query } }));
    await flushPromises();
    const morph = root.querySelector('morph-results') as MorphResults;
    return {
      root,
      morph,
      lemmas: () => (morph.classList.contains('hidden') ? [] : morph.analyses.map(a => a.lemma)),
      entry: root.querySelector('dict-entry') as DictEntry,
      results: root.querySelector('search-results') as SearchResults,
    };
  }

  it('should open the headword and list it as the result', async () => {
    const { lemmas, entry, results, root } = await search('λόγων', [], [formOf('λόγων', 'λόγος')], ['λογάς']);
    expect(lemmas()).toEqual(['λόγος']);
    expect(entry.entry).toEqual(logos);
    expect(results.results).toEqual([logos]);
    expect(results.suggestions).toEqual([]);
    expect(results.shadowRoot!.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
    expect(root.getElementById('results-count')!.textContent).toBe('1');
  });

  it('should put the headword before words that merely start the same', async () => {
    const { lemmas, entry, results } = await search('λέγε', [legeon], [formOf('λέγε', 'λέγω')]);
    expect(lemmas()).toEqual(['λέγω']);
    expect(entry.entry).toEqual(lego);
    expect(results.results).toEqual([lego, legeon]);
  });

  it('should let the user choose between several headwords, and keep the analysis when they do', async () => {
    const { lemmas, morph, entry, results } = await search('θεοί', [], [formOf('θεοί', 'θεός'), formOf('θεοί', 'θέω')]);
    expect(entry.entry).toBeNull();
    expect(results.results).toEqual([theos, theo]);
    morph.dispatchEvent(new CustomEvent('lookup-lemma', { detail: { lemma: 'θέω' } }));
    await flushPromises();
    expect(entry.entry).toEqual(theo);
    expect(lemmas()).toEqual(['θεός', 'θέω']);
    expect(results.shadowRoot!.querySelector('[aria-selected="true"]')!.textContent).toContain('θέω');
  });

  it('should drop the analysis when the next search is for the headword itself', async () => {
    const { root, lemmas, entry } = await search('λόγων', [], [formOf('λόγων', 'λόγος')]);
    (root.host as AppShell).searchEngine = createMockSearchEngine({
      search: vi.fn().mockResolvedValue({ entries: [logos], suggestions: [] }),
    });
    root.querySelector('search-bar')!.dispatchEvent(new CustomEvent('search-submit', { detail: { query: 'λόγος' } }));
    await flushPromises();
    expect(entry.entry).toEqual(logos);
    expect(lemmas()).toEqual([]);
  });

  it('should hide the analysis when an unrelated entry is opened', async () => {
    const { lemmas, results } = await search('λέγε', [legeon], [formOf('λέγε', 'λέγω')]);
    results.dispatchEvent(new CustomEvent('entry-select', { detail: { entry: legeon } }));
    expect(lemmas()).toEqual([]);
  });

  it.each(['λόγος', 'logos'])('should not analyse the headword itself, typed as %s', async (query) => {
    const { lemmas, entry } = await search(query, [logos], [formOf('λόγος', 'λόγος')]);
    expect(lemmas()).toEqual([]);
    expect(entry.entry).toEqual(logos);
  });

  it('should open a headword and still mention what else it could be', async () => {
    const { lemmas, entry, results } = await search('λόγος', [logos], [formOf('λόγος', 'λόγος'), formOf('λόγος', 'λέγω')]);
    expect(entry.entry).toEqual(logos);
    expect(lemmas()).toEqual(['λέγω']);
    expect(results.results).toEqual([logos, lego]);
  });

  it('should keep suggestions when the headword is not in the dictionary', async () => {
    const { lemmas, results } = await search('λυτρωτέοι', [], [formOf('λυτρωτέοι', 'λυτρωτέος', null)], ['λυτρωτής']);
    expect(lemmas()).toEqual(['λυτρωτέος']);
    expect(results.suggestions).toEqual(['λυτρωτής']);
  });

  it('should still show results when the analysis fails', async () => {
    const el = getComponent();
    el.searchEngine = createMockSearchEngine({
      search: vi.fn().mockResolvedValue({ entries: [logos], suggestions: [] }),
      analyzeMorphology: vi.fn().mockRejectedValue(new Error('no table')),
    });
    el.shadowRoot!.querySelector('search-bar')!.dispatchEvent(new CustomEvent('search-submit', { detail: { query: 'λόγος' } }));
    await flushPromises();
    expect((el.shadowRoot!.querySelector('search-results') as SearchResults).results).toEqual([logos]);
  });
});

describe('AppShell notice', () => {
  it('should show while there is something to say, and hide its changing progress from screen readers', () => {
    document.body.innerHTML = '';
    const el = getComponent();
    const notice = el.shadowRoot!.querySelector('.notice') as HTMLElement;
    expect(notice.hidden).toBe(true);
    el.showNotice('Adding word forms', '40%');
    expect(notice.hidden).toBe(false);
    expect(notice.querySelector('[role="status"]')!.textContent).toBe('Adding word forms');
    expect(notice.querySelector('[aria-hidden="true"]')!.textContent).toBe('40%');
    el.showNotice('');
    expect(notice.hidden).toBe(true);
  });

  it('should offer buttons, and keep the focus nearby when they go', () => {
    document.body.innerHTML = '';
    const el = getComponent();
    const notice = el.shadowRoot!.querySelector('.notice') as HTMLElement;
    const run = vi.fn(() => el.showNotice('Working', '1%'));
    el.showNotice('Rebuild?', '', [{ label: 'Rebuild', primary: true, run }, { label: 'Not now', run: () => el.showNotice('') }]);
    expect(el.notice).toBe('Rebuild?');
    const [rebuild] = notice.querySelectorAll('button');
    rebuild.focus();
    rebuild.click();
    expect(run).toHaveBeenCalledOnce();
    expect(notice.querySelectorAll('button')).toHaveLength(0);
    expect(el.shadowRoot!.activeElement).toBe(notice);
    el.showNotice('');
    expect(el.notice).toBe('');
  });
});

describe('AppShell after the dictionary has changed', () => {
  it('should show the new text of the open entry and of the results', async () => {
    document.body.innerHTML = '';
    const el = getComponent();
    const old = createMockEntry({ senses: [{ level: 1, label: 'I', definition: 'old text', subsenses: [], citations: [] }] });
    const fresh = createMockEntry({ senses: [{ level: 1, label: 'I', definition: 'new text', subsenses: [], citations: [] }] });
    const gone = createMockEntry({ id: 2, lemma: 'λογάς', lemmaNormalized: 'λογας' });
    el.searchEngine = createMockSearchEngine({
      search: vi.fn().mockResolvedValue({ entries: [old, gone], suggestions: [] }),
      lookupLemma: vi.fn(async lemma => (lemma === 'λόγος' ? fresh : null)),
    });
    el.shadowRoot!.querySelector('search-bar')!.dispatchEvent(new CustomEvent('search-submit', { detail: { query: 'λόγος' } }));
    await flushPromises();
    const open = el.shadowRoot!.querySelector('dict-entry') as DictEntry;
    expect(open.entry).toBe(old);
    await el.reloadEntries();
    expect(open.entry).toBe(fresh);
    expect((el.shadowRoot!.querySelector('search-results') as SearchResults).results).toEqual([fresh, gone]);
  });
});

describe('AppShell header and entry panel', () => {
  const logos = createMockEntry();
  const lego = createMockEntry({ id: 2, lemma: 'λέγω', lemmaNormalized: 'λεγω' });

  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    document.documentElement.setAttribute('data-theme', 'dark');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-theme');
  });

  function setup(overrides: Partial<SearchEngine> = {}) {
    const el = getComponent();
    const engine = createMockSearchEngine(overrides);
    el.searchEngine = engine;
    const root = el.shadowRoot!;
    const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
    const search = async (query: string) => {
      $('search-bar').dispatchEvent(new CustomEvent('search-submit', { detail: { query } }));
      await flushPromises();
    };
    return { engine, root, $, search };
  }

  it('should open one popover at a time', () => {
    const { $ } = setup();
    $('.history-toggle').click();
    $('.bookmarks-toggle').click();
    expect($('.history-section').classList.contains('hidden')).toBe(true);
    expect($('.history-toggle').getAttribute('aria-expanded')).toBe('false');
    expect($('.bookmarks-section').classList.contains('hidden')).toBe(false);
    expect($('.bookmarks-toggle').getAttribute('aria-expanded')).toBe('true');
  });

  it('should close saved words on Escape and return focus to the button', () => {
    const { $, root } = setup();
    $('.bookmarks-toggle').click();
    $('bookmarks-panel').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect($('.bookmarks-section').classList.contains('hidden')).toBe(true);
    expect(root.activeElement).toBe($('.bookmarks-toggle'));
  });

  it('should put a removed word back in its old place', async () => {
    const { $, engine } = setup();
    $('bookmarks-panel').dispatchEvent(new CustomEvent('bookmark-restore', { detail: { lemma: 'λόγος', timestamp: 5 } }));
    await flushPromises();
    expect(engine.addBookmark).toHaveBeenCalledWith('λόγος', 5);
  });

  it('should mark the open entry in the results, or nothing if it is not listed', async () => {
    const { $, search } = setup({
      search: vi.fn().mockResolvedValue({ entries: [logos, lego], suggestions: [] }),
      lookupLemma: vi.fn(async (lemma: string) => ({ ...createMockEntry({ id: lemma === 'λέγω' ? 2 : 7, lemma }) })),
    });
    const selected = () => $('search-results').shadowRoot!.querySelector('[aria-selected="true"] .result-headword')?.textContent;
    const follow = async (lemma: string) => {
      $('dict-entry').dispatchEvent(new CustomEvent('lookup-lemma', { detail: { lemma } }));
      await flushPromises();
    };
    await search('λόγος');
    expect(selected()).toBe('λόγος');
    await follow('λέγω');
    expect(selected()).toBe('λέγω');
    await follow('φημί');
    expect(selected()).toBeUndefined();
  });

  it('should show a hint in the entry panel only while it is empty', async () => {
    const find = vi.fn().mockResolvedValue({ entries: [logos, lego], suggestions: [] });
    const { $, search } = setup({ search: find });
    expect($('.entry-empty').hidden).toBe(false);
    await search('λ');
    expect($('.entry-hint').textContent).toContain('Choose a word');
    await search('λόγος');
    expect($('.entry-empty').hidden).toBe(true);
    find.mockResolvedValue({ entries: [], suggestions: [] });
    await search('ξξξ');
    expect($('.entry-empty').hidden).toBe(false);
    expect($('.entry-hint').textContent).toBe('No entry for “ξξξ”.');
  });

  it('should leave the hint out when the word is an inflected form', async () => {
    const { $, search } = setup({
      analyzeMorphology: vi.fn().mockResolvedValue([{ form: 'λόγου', lemma: 'λόγος', headword: null, partOfSpeech: 'noun', parsing: {} }]),
    });
    await search('λόγου');
    expect($('morph-results').classList.contains('hidden')).toBe(false);
    expect($('.entry-empty').hidden).toBe(true);
  });

  it('should follow a link to an inflected form to its headword', async () => {
    const { $, root } = setup({
      lookupLemma: vi.fn(async (lemma: string) => (lemma === 'λόγος' ? logos : null)),
      analyzeMorphology: vi.fn().mockResolvedValue([{ form: 'λόγων', lemma: 'λόγος', headword: 'λόγος', partOfSpeech: 'noun', parsing: {} }]),
    });
    $('dict-entry').dispatchEvent(new CustomEvent('lookup-lemma', { detail: { lemma: 'λόγων' } }));
    await flushPromises();
    expect((root.querySelector('dict-entry') as DictEntry).entry).toEqual(logos);
    expect($('search-results').shadowRoot!.querySelector('[aria-selected="true"]')!.textContent).toContain('λόγος');
    expect($('morph-results').classList.contains('hidden')).toBe(false);
    expect($('.entry-empty').hidden).toBe(true);
  });

  it('should open the credits from the empty panel and from an entry', () => {
    const { $ } = setup();
    const dialog = $<HTMLDialogElement>('.credits-dialog');
    dialog.showModal = vi.fn();
    $('.credits-link').click();
    $('dict-entry').dispatchEvent(new CustomEvent('show-credits'));
    expect(dialog.showModal).toHaveBeenCalledTimes(2);
    expect($('credits-panel')).not.toBeNull();
  });

  it('should stay dark until the theme is switched, then remember the choice', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    const { $ } = setup();
    const theme = () => document.documentElement.getAttribute('data-theme');
    expect(theme()).toBe('dark');
    $('.theme-toggle').click();
    expect(theme()).toBe('light');
    expect($('.theme-toggle').getAttribute('aria-label')).toBe('Switch to dark theme');
    expect(localStorage.getItem('diogenes-theme')).toBe('light');
  });

  it.each([[true], [false]])('should focus the search box on load only with a mouse (%s)', (mouse) => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: mouse && query.includes('hover: hover') })));
    const { root } = setup();
    expect(root.activeElement?.tagName).toBe(mouse ? 'SEARCH-BAR' : undefined);
  });

  it('should send Greek keys to the search box', () => {
    const { $, root } = setup();
    const keyboard = $('virtual-keyboard').shadowRoot!;
    const press = (key: string) => keyboard.querySelector<HTMLButtonElement>(`[${key}]`)!.click();
    press('data-char="α"');
    press('data-mark="rough"');
    press('data-char="β"');
    press('data-action="delete"');
    expect((root.querySelector('search-bar') as SearchBar).value).toBe('ἁ');
  });
});
