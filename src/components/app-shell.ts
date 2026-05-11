import type { SearchEngine } from '@/lib/search-engine';
import type { DictionaryEntry, BookmarkItem } from '@/types/index';
import './search-bar';
import './search-results';
import './dict-entry';
import './bookmarks-panel';
import { SearchBar } from './search-bar';
import { SearchResults } from './search-results';
import { DictEntry } from './dict-entry';
import { BookmarksPanel } from './bookmarks-panel';

/**
 * `<app-shell>` Web Component
 *
 * Top-level layout container that orchestrates:
 * - `<search-bar>` at the top
 * - `<search-results>` panel (left on desktop, top on mobile)
 * - `<dict-entry>` panel (right on desktop, bottom on mobile)
 *
 * Responsive layout:
 * - Mobile (< 768px): single column, stacked vertically
 * - Desktop (≥ 768px): side-by-side with results on left, entry on right
 *
 * Wiring:
 * - search-submit → call searchEngine.search() → set results
 * - autocomplete-request → call searchEngine.autocomplete() → set suggestions
 * - entry-select → set entry on dict-entry
 * - suggestion-select → trigger new search
 * - lookup-lemma → call searchEngine.lookupLemma() → set entry
 *
 * Properties:
 * - `searchEngine` (SearchEngine): Injected search engine for dependency injection
 */
export class AppShell extends HTMLElement {
  private _shadow: ShadowRoot;
  private _searchEngine: SearchEngine | null = null;
  private _bookmarkedLemmas: Set<string> = new Set();
  private _bookmarksPanelVisible = false;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get searchEngine(): SearchEngine | null {
    return this._searchEngine;
  }

  set searchEngine(value: SearchEngine | null) {
    this._searchEngine = value;
    if (value) {
      this.loadBookmarks();
    }
  }

  connectedCallback(): void {
    this.render();
    this.attachListeners();
  }

  private get searchBarEl(): SearchBar | null {
    return this._shadow.querySelector('search-bar') as SearchBar | null;
  }

  private get searchResultsEl(): SearchResults | null {
    return this._shadow.querySelector('search-results') as SearchResults | null;
  }

  private get dictEntryEl(): DictEntry | null {
    return this._shadow.querySelector('dict-entry') as DictEntry | null;
  }

  private get bookmarksPanelEl(): BookmarksPanel | null {
    return this._shadow.querySelector('bookmarks-panel') as BookmarksPanel | null;
  }

  private get bookmarksToggleEl(): HTMLButtonElement | null {
    return this._shadow.querySelector('.bookmarks-toggle') as HTMLButtonElement | null;
  }

  private render(): void {
    this._shadow.innerHTML = `
      <style>${AppShell.styles}</style>
      <div class="app-shell">
        <header class="app-header">
          <search-bar></search-bar>
          <button class="bookmarks-toggle" aria-label="Toggle bookmarks panel" aria-expanded="${this._bookmarksPanelVisible}" aria-controls="bookmarks-section">☆ Bookmarks</button>
        </header>
        <section id="bookmarks-section" class="bookmarks-section${this._bookmarksPanelVisible ? '' : ' hidden'}" aria-label="Bookmarks section">
          <bookmarks-panel></bookmarks-panel>
        </section>
        <main class="app-main">
          <section class="results-panel" aria-label="Search results">
            <search-results></search-results>
          </section>
          <section class="entry-panel" aria-label="Dictionary entry">
            <dict-entry></dict-entry>
          </section>
        </main>
      </div>
    `;
  }

  private attachListeners(): void {
    const searchBar = this.searchBarEl;
    const searchResults = this.searchResultsEl;
    const dictEntry = this.dictEntryEl;
    const bookmarksPanel = this.bookmarksPanelEl;
    const bookmarksToggle = this.bookmarksToggleEl;

    if (searchBar) {
      searchBar.addEventListener('search-submit', ((e: CustomEvent) => {
        this.handleSearch(e.detail.query);
      }) as EventListener);

      searchBar.addEventListener('autocomplete-request', ((e: CustomEvent) => {
        this.handleAutocomplete(e.detail.query);
      }) as EventListener);

      searchBar.addEventListener('suggestion-select', ((e: CustomEvent) => {
        this.handleSearch(e.detail.suggestion);
      }) as EventListener);
    }

    if (searchResults) {
      searchResults.addEventListener('entry-select', ((e: CustomEvent) => {
        this.handleEntrySelect(e.detail.entry);
      }) as EventListener);

      searchResults.addEventListener('suggestion-select', ((e: CustomEvent) => {
        this.handleSearch(e.detail.suggestion);
      }) as EventListener);
    }

    if (dictEntry) {
      dictEntry.addEventListener('lookup-lemma', ((e: CustomEvent) => {
        this.handleLookupLemma(e.detail.lemma);
      }) as EventListener);

      dictEntry.addEventListener('bookmark-add', ((e: CustomEvent) => {
        this.handleBookmarkAdd(e.detail.lemma);
      }) as EventListener);

      dictEntry.addEventListener('bookmark-remove', ((e: CustomEvent) => {
        this.handleBookmarkRemove(e.detail.lemma);
      }) as EventListener);
    }

    if (bookmarksPanel) {
      bookmarksPanel.addEventListener('bookmark-select', ((e: CustomEvent) => {
        this.handleBookmarkSelect(e.detail.lemma);
      }) as EventListener);

      bookmarksPanel.addEventListener('bookmark-remove', ((e: CustomEvent) => {
        this.handleBookmarkRemove(e.detail.lemma);
      }) as EventListener);
    }

    if (bookmarksToggle) {
      bookmarksToggle.addEventListener('click', () => {
        this.toggleBookmarksPanel();
      });
    }
  }

  private async handleSearch(query: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const results = await this._searchEngine.search(query);
      const searchResults = this.searchResultsEl;
      if (searchResults) {
        searchResults.results = results;
      }
    } catch {
      // Silently handle search errors — could add error UI in the future
    }
  }

  private async handleAutocomplete(prefix: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const suggestions = await this._searchEngine.autocomplete(prefix);
      const searchBar = this.searchBarEl;
      if (searchBar) {
        searchBar.suggestions = suggestions;
      }
    } catch {
      // Silently handle autocomplete errors
    }
  }

  private handleEntrySelect(entry: DictionaryEntry): void {
    const dictEntry = this.dictEntryEl;
    if (dictEntry) {
      dictEntry.entry = entry;
      dictEntry.bookmarked = this._bookmarkedLemmas.has(entry.lemma);
    }
  }

  private async handleLookupLemma(lemma: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const entry = await this._searchEngine.lookupLemma(lemma);
      if (entry) {
        const dictEntry = this.dictEntryEl;
        if (dictEntry) {
          dictEntry.entry = entry;
          dictEntry.bookmarked = this._bookmarkedLemmas.has(entry.lemma);
        }
      }
    } catch {
      // Silently handle lookup errors
    }
  }

  private async handleBookmarkAdd(lemma: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const items = await this._searchEngine.addBookmark(lemma);
      this.updateBookmarkState(items);
    } catch {
      // Silently handle bookmark errors
    }
  }

  private async handleBookmarkRemove(lemma: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const items = await this._searchEngine.removeBookmark(lemma);
      this.updateBookmarkState(items);
    } catch {
      // Silently handle bookmark errors
    }
  }

  private async handleBookmarkSelect(lemma: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const entry = await this._searchEngine.lookupLemma(lemma);
      if (entry) {
        const dictEntry = this.dictEntryEl;
        if (dictEntry) {
          dictEntry.entry = entry;
          dictEntry.bookmarked = this._bookmarkedLemmas.has(entry.lemma);
        }
      }
    } catch {
      // Silently handle lookup errors
    }
  }

  private async loadBookmarks(): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const items = await this._searchEngine.listBookmarks();
      this.updateBookmarkState(items);
    } catch {
      // Silently handle bookmark load errors
    }
  }

  private updateBookmarkState(items: BookmarkItem[]): void {
    this._bookmarkedLemmas = new Set(items.map(item => item.lemma));

    const bookmarksPanel = this.bookmarksPanelEl;
    if (bookmarksPanel) {
      bookmarksPanel.items = items;
    }

    const dictEntry = this.dictEntryEl;
    if (dictEntry && dictEntry.entry) {
      dictEntry.bookmarked = this._bookmarkedLemmas.has(dictEntry.entry.lemma);
    }
  }

  private toggleBookmarksPanel(): void {
    this._bookmarksPanelVisible = !this._bookmarksPanelVisible;

    const section = this._shadow.querySelector('.bookmarks-section');
    if (section) {
      section.classList.toggle('hidden', !this._bookmarksPanelVisible);
    }

    const toggle = this.bookmarksToggleEl;
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(this._bookmarksPanelVisible));
    }
  }

  private static readonly styles = `
    :host {
      display: block;
      font-family: var(--font-ui, 'Inter', system-ui, sans-serif);
      min-height: 100vh;
      background: var(--color-bg);
      color: var(--color-text);
    }

    .app-shell {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      max-width: 1400px;
      margin: 0 auto;
      padding: var(--space-6, 1.5rem);
    }

    .app-header {
      flex-shrink: 0;
      margin-bottom: var(--space-6, 1.5rem);
      padding-bottom: var(--space-4, 1rem);
      border-bottom: 1px solid var(--color-border);
      display: flex;
      align-items: center;
      gap: var(--space-4, 1rem);
    }

    .app-header search-bar {
      flex: 1;
    }

    .bookmarks-toggle {
      display: inline-flex;
      align-items: center;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      font-size: var(--text-sm, 0.875rem);
      font-family: inherit;
      background: none;
      border: 1px solid var(--color-border, #dee2e6);
      border-radius: var(--radius-md, 0.5rem);
      cursor: pointer;
      color: var(--color-text-muted, #6c757d);
      transition: background var(--transition-fast, 150ms ease), color var(--transition-fast, 150ms ease), border-color var(--transition-fast, 150ms ease);
      min-height: var(--tap-target-min, 44px);
      white-space: nowrap;
    }

    .bookmarks-toggle:hover,
    .bookmarks-toggle:focus-visible {
      background: var(--color-surface-hover, #f1f3f5);
      border-color: var(--color-gold, #f59f00);
      color: var(--color-gold, #f59f00);
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
    }

    .bookmarks-section {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem);
      margin-bottom: var(--space-4, 1rem);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
    }

    .bookmarks-section.hidden {
      display: none;
    }

    .app-main {
      display: flex;
      flex-direction: column;
      flex: 1;
      gap: var(--space-6, 1.5rem);
    }

    .results-panel {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem);
      overflow-y: auto;
      min-height: 200px;
      box-shadow: var(--shadow-sm);
    }

    .entry-panel {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem);
      overflow-y: auto;
      min-height: 200px;
      box-shadow: var(--shadow-sm);
    }

    /* Desktop layout: side-by-side at ≥ 768px */
    @media (min-width: 768px) {
      .app-main {
        flex-direction: row;
      }

      .results-panel {
        flex: 0 0 360px;
        max-height: calc(100vh - 140px);
      }

      .entry-panel {
        flex: 1;
        max-height: calc(100vh - 120px);
      }
    }
  `;
}

customElements.define('app-shell', AppShell);
