import type { SearchEngine } from '@/lib/search-engine';
import type { DictionaryEntry, MorphAnalysis, BookmarkItem } from '@/types/index';
import { isGreekScript, normalizeGreek, toGreek } from '@/lib/transliterator';
import './search-bar';
import './search-results';
import './dict-entry';
import './bookmarks-panel';
import './virtual-keyboard';
import './morph-results';
import './history-panel';
import './credits-panel';
import { SearchBar } from './search-bar';
import { SearchResults } from './search-results';
import { DictEntry } from './dict-entry';
import { BookmarksPanel } from './bookmarks-panel';
import { VirtualKeyboard } from './virtual-keyboard';
import { MorphResults } from './morph-results';
import { HistoryPanel } from './history-panel';
import { createThemeManager } from '@/lib/theme-manager';
import type { ThemeManager } from '@/lib/theme-manager';
import { BOX_SIZING } from '@/styles/box-sizing';
import { icon } from './icons';

/** The panels that open under a header button. Only one is open at a time. */
type Popover = 'history' | 'bookmarks';

const START_HINT = 'Look up a word to read its entry here.';

/**
 * `<app-shell>` Web Component
 *
 * Top-level layout container that orchestrates:
 * - `<search-bar>` at the top
 * - `<virtual-keyboard>` at the foot of the screen (toggled)
 * - `<search-results>` panel (left on desktop, top on mobile)
 * - `<dict-entry>` panel (right on desktop, bottom on mobile)
 * - `<morph-results>` in the entry panel (shown on zero dict results)
 * - `<history-panel>` and `<bookmarks-panel>` popovers below the header
 * - `<credits-panel>` in a dialog, opened from the entry panel
 *
 * Responsive layout:
 * - Mobile (< 768px): single column, stacked vertically
 * - Desktop (≥ 768px): side-by-side with results on left, entry on right
 *
 * Wiring:
 * - search-submit → call searchEngine.search() → set results and suggestions,
 *   then open the exact match or close the previous entry
 * - autocomplete-request → call searchEngine.autocomplete() → set suggestions
 * - autocomplete-cancel → ignore the reply to an earlier autocomplete-request
 * - entry-select → set entry on dict-entry
 * - suggestion-select → trigger new search
 * - lookup-lemma → call searchEngine.lookupLemma() → set entry, or search if
 *   there is no such entry
 * - key-press, mark-press, delete-press, search-press (virtual keyboard) → edit
 *   or submit the search bar
 * - history-select → close history and trigger new search
 *
 * Properties:
 * - `searchEngine` (SearchEngine): Injected search engine for dependency injection
 */
export class AppShell extends HTMLElement {
  private _shadow: ShadowRoot;
  private _searchEngine: SearchEngine | null = null;
  private _bookmarkedLemmas: Set<string> = new Set();
  private _openPopover: Popover | null = null;
  private _theme: ThemeManager = createThemeManager();
  private _keyboardVisible = false;
  /** Identify the latest requests, so replies to older ones can be ignored. */
  private _latestSearch = 0;
  private _latestAutocomplete = 0;
  private _keyboardResize: ResizeObserver | null = null;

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
      this.loadHistory();
    }
  }

  connectedCallback(): void {
    this.render();
    this.attachListeners();
    document.addEventListener('pointerdown', this.handleOutsidePress);
    this.updateThemeToggle();
    // On touch, this would open the keyboard before anyone asked for it
    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) this.searchBarEl?.focus();
  }

  disconnectedCallback(): void {
    document.removeEventListener('pointerdown', this.handleOutsidePress);
    this._keyboardResize?.disconnect();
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

  private get virtualKeyboardEl(): VirtualKeyboard | null {
    return this._shadow.querySelector('virtual-keyboard') as VirtualKeyboard | null;
  }

  private get keyboardSectionEl(): HTMLElement | null {
    return this._shadow.querySelector('.keyboard-section');
  }

  private get morphResultsEl(): MorphResults | null {
    return this._shadow.querySelector('morph-results') as MorphResults | null;
  }

  private get historyPanelEl(): HistoryPanel | null {
    return this._shadow.querySelector('history-panel') as HistoryPanel | null;
  }

  private get entryPanelEl(): HTMLElement | null {
    return this._shadow.querySelector('.entry-panel');
  }

  private get backToResultsEl(): HTMLButtonElement | null {
    return this._shadow.querySelector('.back-to-results');
  }

  private get keyboardToggleEl(): HTMLButtonElement | null {
    return this._shadow.querySelector('.keyboard-toggle') as HTMLButtonElement | null;
  }

  private render(): void {
    this._shadow.innerHTML = `
      <style>${AppShell.styles}</style>
      <div class="app-shell">
        <header class="app-header">
          <div class="app-brand" aria-hidden="true">
            <span class="brand-delta">Δ</span>
            <span class="brand-name">Diogenes</span>
          </div>
          <search-bar></search-bar>
          <button class="keyboard-toggle" aria-label="Toggle virtual keyboard" aria-expanded="${this._keyboardVisible}" aria-controls="keyboard-section">${icon('keyboard')}</button>
          <div class="history-anchor">
            <button class="history-toggle" aria-label="Toggle history panel" aria-expanded="false" aria-controls="history-section">${icon('history')}<span class="btn-label">History</span></button>
            <section id="history-section" class="history-section hidden" aria-label="History section">
              <history-panel></history-panel>
            </section>
          </div>
          <div class="bookmarks-anchor">
            <button class="bookmarks-toggle" aria-label="Toggle saved words" aria-expanded="false" aria-controls="bookmarks-section">${icon('star')}<span class="btn-label">Saved</span></button>
            <section id="bookmarks-section" class="bookmarks-section hidden" aria-label="Bookmarks section">
              <bookmarks-panel></bookmarks-panel>
            </section>
          </div>
          <button class="theme-toggle" type="button"></button>
        </header>
        <p class="notice" hidden><span role="status"></span> <span aria-hidden="true"></span></p>
        <section id="keyboard-section" class="keyboard-section${this._keyboardVisible ? '' : ' hidden'}" aria-label="Virtual keyboard section">
          <virtual-keyboard></virtual-keyboard>
        </section>
        <main class="app-main">
          <section class="results-panel" aria-label="Search results">
            <div class="results-header">
              <span class="results-title">Results</span>
              <span class="results-count" id="results-count"></span>
            </div>
            <search-results></search-results>
          </section>
          <section class="entry-panel" aria-label="Dictionary entry">
            <button class="back-to-results" type="button" hidden><span aria-hidden="true">↑</span> Back to results</button>
            <morph-results class="hidden"></morph-results>
            <dict-entry></dict-entry>
            <div class="entry-empty">
              <p class="entry-hint">${START_HINT}</p>
              <button class="credits-link" type="button">Data sources</button>
            </div>
          </section>
        </main>
        <dialog class="credits-dialog" aria-label="Data sources">
          <button class="credits-close" type="button" aria-label="Close">${icon('close')}</button>
          <credits-panel></credits-panel>
        </dialog>
      </div>
    `;
  }

  private attachListeners(): void {
    const searchBar = this.searchBarEl;
    const searchResults = this.searchResultsEl;
    const dictEntry = this.dictEntryEl;
    const bookmarksPanel = this.bookmarksPanelEl;
    const virtualKeyboard = this.virtualKeyboardEl;
    const morphResults = this.morphResultsEl;
    const historyPanel = this.historyPanelEl;
    const keyboardToggle = this.keyboardToggleEl;

    if (searchBar) {
      searchBar.addEventListener('search-submit', ((e: CustomEvent) => {
        this.handleSearch(e.detail.query);
      }) as EventListener);

      searchBar.addEventListener('autocomplete-request', ((e: CustomEvent) => {
        this.handleAutocomplete(e.detail.query);
      }) as EventListener);

      searchBar.addEventListener('autocomplete-cancel', () => {
        this._latestAutocomplete++;
      });

      searchBar.addEventListener('suggestion-select', ((e: CustomEvent) => {
        this.handleSearch(e.detail.suggestion);
      }) as EventListener);
    }

    if (searchResults) {
      searchResults.addEventListener('entry-select', ((e: CustomEvent) => {
        this.handleEntrySelect(e.detail.entry);
      }) as EventListener);

      searchResults.addEventListener('suggestion-select', ((e: CustomEvent) => {
        this.searchFor(e.detail.suggestion);
      }) as EventListener);

      this.backToResultsEl?.addEventListener('click', () => {
        searchResults.revealSelected();
      });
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

      bookmarksPanel.addEventListener('bookmark-restore', ((e: CustomEvent) => {
        this.handleBookmarkAdd(e.detail.lemma, e.detail.timestamp);
      }) as EventListener);
    }

    for (const name of ['history', 'bookmarks'] as const) {
      this._shadow.querySelector(`.${name}-toggle`)?.addEventListener('click', () => {
        this.setPopover(this._openPopover === name ? null : name);
      });
      this._shadow.querySelector(`.${name}-anchor`)?.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Escape') this.closePopover();
      });
    }

    this._shadow.querySelector('.theme-toggle')?.addEventListener('click', () => {
      this._theme.toggle();
      this.updateThemeToggle();
    });

    this._shadow.querySelector('.credits-link')?.addEventListener('click', () => this.showCredits());
    dictEntry?.addEventListener('show-credits', () => this.showCredits());
    const credits = this.creditsDialogEl;
    credits?.querySelector('.credits-close')?.addEventListener('click', () => credits.close());
    // The dialog has no padding, so only a press on the backdrop targets it
    credits?.addEventListener('click', (e) => {
      if (e.target === credits) credits.close();
    });

    // Virtual keyboard: forward keys to the search bar
    if (virtualKeyboard && searchBar) {
      virtualKeyboard.addEventListener('key-press', ((e: CustomEvent) => {
        searchBar.insertChar(e.detail.char);
      }) as EventListener);
      virtualKeyboard.addEventListener('mark-press', ((e: CustomEvent) => {
        searchBar.applyMark(e.detail.mark);
      }) as EventListener);
      virtualKeyboard.addEventListener('delete-press', () => searchBar.deleteBack());
      virtualKeyboard.addEventListener('search-press', () => searchBar.submit());
    }

    // The section shows and hides as a whole, so its keys stay rendered and
    // remain visible while it slides away
    virtualKeyboard?.show();

    const keyboardSection = this.keyboardSectionEl;
    if (keyboardSection && typeof ResizeObserver !== 'undefined') {
      this._keyboardResize = new ResizeObserver(() => this.updateKeyboardSpace());
      this._keyboardResize.observe(keyboardSection);
    }

    if (keyboardToggle) {
      keyboardToggle.addEventListener('click', () => {
        this.toggleKeyboard();
      });
    }

    // Morph results: lookup lemma on click
    if (morphResults) {
      morphResults.addEventListener('lookup-lemma', ((e: CustomEvent) => {
        this.handleLookupLemma(e.detail.lemma);
      }) as EventListener);
    }

    // History panel: re-search on item click
    if (historyPanel) {
      historyPanel.addEventListener('history-select', ((e: CustomEvent) => {
        this.closePopover();
        this.searchFor(e.detail.query);
      }) as EventListener);
    }
  }

  /** Search for a word picked outside the search bar, and show it there too. */
  private async searchFor(query: string): Promise<void> {
    const searchBar = this.searchBarEl;
    if (searchBar) searchBar.value = query;
    await this.handleSearch(query);
  }

  /**
   * Show a line of text under the header, or hide it when given none. Changing
   * progress is kept apart so that screen readers don't announce every step.
   */
  showNotice(text: string, progress = ''): void {
    const notice = this._shadow.querySelector<HTMLElement>('.notice');
    if (!notice) return;
    const [message, detail] = notice.children;
    notice.hidden = text === '';
    if (message.textContent !== text) message.textContent = text;
    detail.textContent = progress;
  }

  private async handleSearch(query: string): Promise<void> {
    if (!this._searchEngine) return;
    const search = ++this._latestSearch;

    try {
      const [found, analyses] = await Promise.all([
        this._searchEngine.search(query),
        this.analyzeForm(query),
      ]);
      const headwords = await this.findHeadwords(analyses);
      if (search !== this._latestSearch) return;

      const entries = this.mergeResults(query, found.entries, headwords);
      const suggestions = headwords.length > 0 ? [] : found.suggestions;
      const searchResults = this.searchResultsEl;
      if (searchResults) {
        searchResults.results = entries;
        searchResults.suggestions = suggestions;
      }

      // Update result count
      const countEl = this._shadow.getElementById('results-count');
      if (countEl) {
        countEl.textContent = entries.length > 0 ? String(entries.length) : '';
      }

      // Open the word itself, or else the only headword it is a form of
      const spelledAlike = entries.some(entry => this.isSpelledAlike(query, entry.lemma));
      const match = this.findExactMatch(query, entries)
        ?? (!spelledAlike && headwords.length === 1 ? headwords[0] : null);
      this.hideMorphResults();
      this.openEntry(match);
      this.showMorphResults(analyses);
      this.setEntryHint(entries.length > 0
        ? 'Choose a word from the results to read its entry.'
        : `No entry for \u201C${query}\u201D.`);

      // Record in history
      this.addToHistory(query);
    } catch {
      // Silently handle search errors — could add error UI in the future
    }
  }

  /**
   * Find the one entry the query names. Accents decide between words spelled
   * alike; if they can't, the choice is left to the user.
   */
  private findExactMatch(query: string, entries: DictionaryEntry[]): DictionaryEntry | null {
    const word = this.toGreekWord(query);
    const sameAccents = entries.filter(entry => entry.lemma === word);
    if (sameAccents.length === 1) return sameAccents[0];

    const sameLetters = entries.filter(entry => this.isSpelledAlike(word, entry.lemma));
    return sameLetters.length === 1 ? sameLetters[0] : null;
  }

  private toGreekWord(query: string): string {
    const word = query.trim();
    return isGreekScript(word) ? word : toGreek(word);
  }

  /** Whether a query is a headword, leaving accents and hyphens aside. */
  private isSpelledAlike(query: string, lemma: string): boolean {
    const plain = (text: string) => normalizeGreek(text).replace(/-/g, '');
    return plain(this.toGreekWord(query)) === plain(lemma);
  }

  /** The headwords a query is an inflected form of, other than itself. */
  private async analyzeForm(query: string): Promise<MorphAnalysis[]> {
    try {
      const analyses = await this._searchEngine!.analyzeMorphology(query);
      return analyses.filter(analysis => !this.isSpelledAlike(query, analysis.lemma));
    } catch {
      return []; // The dictionary results are still worth showing
    }
  }

  private async findHeadwords(analyses: MorphAnalysis[]): Promise<DictionaryEntry[]> {
    const lemmas = new Set(analyses.flatMap(analysis => analysis.headword ?? []));
    const entries = await Promise.all([...lemmas].map(lemma => this._searchEngine!.lookupLemma(lemma)));
    return entries.filter(entry => entry !== null);
  }

  /**
   * List the word itself first, then the headwords it is a form of, then words
   * that merely start the same.
   */
  private mergeResults(query: string, entries: DictionaryEntry[], headwords: DictionaryEntry[]): DictionaryEntry[] {
    const isSame = (entry: DictionaryEntry) => this.isSpelledAlike(query, entry.lemma);
    const ordered = [...entries.filter(isSame), ...headwords, ...entries];
    return [...new Map(ordered.map(entry => [entry.id, entry])).values()];
  }

  private showMorphResults(analyses: MorphAnalysis[]): void {
    const morphResults = this.morphResultsEl;
    if (!morphResults || analyses.length === 0) return;
    morphResults.analyses = analyses;
    morphResults.classList.remove('hidden');
  }

  private hideMorphResults(): void {
    const morphResults = this.morphResultsEl;
    if (morphResults) {
      morphResults.classList.add('hidden');
      morphResults.analyses = [];
    }
  }

  private async addToHistory(query: string): Promise<void> {
    if (!this._searchEngine) return;

    try {
      await this._searchEngine.sendRaw({ type: 'history.add', query });
      // Refresh history panel
      await this.loadHistory();
    } catch {
      // Silently handle history errors
    }
  }

  private async loadHistory(): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const response = await this._searchEngine.sendRaw({ type: 'history.list' });
      if (response.type === 'history') {
        const historyPanel = this.historyPanelEl;
        if (historyPanel) {
          historyPanel.items = response.items;
        }
      }
    } catch {
      // Silently handle history load errors
    }
  }

  private async handleAutocomplete(prefix: string): Promise<void> {
    if (!this._searchEngine) return;
    const request = ++this._latestAutocomplete;

    try {
      const suggestions = await this._searchEngine.autocomplete(prefix);
      if (request !== this._latestAutocomplete) return;
      const searchBar = this.searchBarEl;
      if (searchBar) {
        searchBar.suggestions = suggestions;
      }
    } catch {
      // Silently handle autocomplete errors
    }
  }

  private handleEntrySelect(entry: DictionaryEntry): void {
    this.openEntry(entry);
    this.revealEntry();
  }

  /** Show an entry from its beginning, or empty the panel when given null. */
  private openEntry(entry: DictionaryEntry | null): void {
    // The analysis of the searched form stays while one of its headwords is open
    const analyses = this.morphResultsEl?.analyses ?? [];
    if (!analyses.some(analysis => analysis.headword === entry?.lemma)) this.hideMorphResults();
    const dictEntry = this.dictEntryEl;
    if (dictEntry) {
      dictEntry.entry = entry;
      dictEntry.bookmarked = entry !== null && this._bookmarkedLemmas.has(entry.lemma);
    }

    this.searchResultsEl?.select(entry);
    this.updateEntryHint();

    const backToResults = this.backToResultsEl;
    if (backToResults) backToResults.hidden = entry === null;

    const panel = this.entryPanelEl;
    if (panel) panel.scrollTop = 0;
  }

  private setEntryHint(hint: string): void {
    const el = this._shadow.querySelector('.entry-hint');
    if (el) el.textContent = hint;
    this.updateEntryHint();
  }

  /** Show the hint only while the entry panel has nothing else in it. */
  private updateEntryHint(): void {
    const empty = this._shadow.querySelector<HTMLElement>('.entry-empty');
    if (!empty) return;
    const inUse = this.dictEntryEl?.entry || !this.morphResultsEl?.classList.contains('hidden');
    empty.hidden = Boolean(inUse) || !empty.querySelector('.entry-hint')?.textContent;
  }

  /** On narrow screens the panels are stacked, so go to the one that changed. */
  private revealEntry(): void {
    this.revealPanel(this.entryPanelEl);
  }

  private revealPanel(panel: HTMLElement | null): void {
    if (window.matchMedia?.('(max-width: 767.98px)').matches) {
      panel?.scrollIntoView({ block: 'start' });
    }
  }

  private async handleLookupLemma(lemma: string): Promise<void> {
    if (!this._searchEngine) return;
    const lookup = ++this._latestSearch;

    try {
      const entry = await this._searchEngine.lookupLemma(lemma);
      if (lookup !== this._latestSearch) return;
      if (entry) {
        this.openEntry(entry);
        this.revealEntry();
        return;
      }
      // Dictionaries refer to forms they don't list, so look for close matches
      await this.searchFor(lemma);
      this.revealPanel(this.dictEntryEl?.entry
        ? this.entryPanelEl
        : this._shadow.querySelector('.results-panel'));
    } catch {
      // Silently handle lookup errors
    }
  }

  private async handleBookmarkAdd(lemma: string, timestamp?: number): Promise<void> {
    if (!this._searchEngine) return;

    try {
      const items = await (timestamp === undefined
        ? this._searchEngine.addBookmark(lemma)
        : this._searchEngine.addBookmark(lemma, timestamp));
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
    this.closePopover();
    await this.handleLookupLemma(lemma);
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

  /** Open one popover and close the other, or close both. */
  private setPopover(open: Popover | null): void {
    // Its button is about to disappear with the panel
    if (this._openPopover === 'bookmarks') this.bookmarksPanelEl?.dismissUndo();
    this._openPopover = open;
    for (const name of ['history', 'bookmarks'] as const) {
      this._shadow.querySelector(`.${name}-section`)?.classList.toggle('hidden', name !== open);
      this._shadow.querySelector(`.${name}-toggle`)?.setAttribute('aria-expanded', String(name === open));
    }
  }

  /** Close the open popover and hand focus back to its button. */
  private closePopover(): void {
    const name = this._openPopover;
    if (!name) return;
    this.setPopover(null);
    this._shadow.querySelector<HTMLElement>(`.${name}-toggle`)?.focus();
  }

  private handleOutsidePress = (e: Event): void => {
    if (!this._openPopover) return;
    const anchor = this._shadow.querySelector(`.${this._openPopover}-anchor`);
    if (anchor && !e.composedPath().includes(anchor)) this.setPopover(null);
  };

  private get creditsDialogEl(): HTMLDialogElement | null {
    return this._shadow.querySelector('.credits-dialog');
  }

  private showCredits(): void {
    this.creditsDialogEl?.showModal();
  }

  private updateThemeToggle(): void {
    const toggle = this._shadow.querySelector('.theme-toggle');
    if (!toggle) return;
    const isDark = this._theme.getTheme() === 'dark';
    toggle.innerHTML = icon(isDark ? 'sun' : 'moon');
    toggle.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
  }

  private toggleKeyboard(): void {
    this._keyboardVisible = !this._keyboardVisible;

    const section = this.keyboardSectionEl;
    if (section) {
      section.classList.toggle('hidden', !this._keyboardVisible);
    }

    const toggle = this.keyboardToggleEl;
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(this._keyboardVisible));
    }

    const searchBar = this.searchBarEl;
    if (searchBar) searchBar.onScreenKeyboard = this._keyboardVisible;

    this.updateKeyboardSpace();
  }

  /** Leave room for the open keyboard, so it never covers the end of the page. */
  private updateKeyboardSpace(): void {
    const section = this.keyboardSectionEl;
    const shell = this._shadow.querySelector<HTMLElement>('.app-shell');
    if (!section || !shell) return;
    if (this._keyboardVisible) {
      shell.style.setProperty('--keyboard-height', `${section.offsetHeight}px`);
    } else {
      shell.style.removeProperty('--keyboard-height');
    }
  }

  private static readonly styles = `${BOX_SIZING}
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
      padding-bottom: calc(var(--space-6, 1.5rem) + var(--keyboard-height, 0px));
    }

    .app-header {
      position: relative;
      flex-shrink: 0;
      margin-bottom: var(--space-6, 1.5rem);
      padding-bottom: var(--space-4, 1rem);
      border-bottom: 1px solid var(--color-border);
      display: flex;
      align-items: center;
      gap: var(--space-4, 1rem);
    }

    .app-brand {
      display: flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      flex-shrink: 0;
    }

    .brand-delta {
      font-family: var(--font-greek);
      font-size: 1.5rem;
      font-weight: 700;
      color: var(--color-primary);
      line-height: 1;
    }

    .brand-name {
      font-family: var(--font-greek);
      font-size: 1rem;
      font-weight: 400;
      color: var(--color-text-muted);
      letter-spacing: 0.05em;
    }

    @media (max-width: 600px) {
      .brand-name {
        display: none;
      }

      /* Prioritize search bar width on narrow screens: collapse the
         History/Saved toggles to icon-only and tighten spacing. */
      .app-header {
        gap: var(--space-2, 0.5rem);
      }

      .btn-label {
        display: none;
      }

      .keyboard-toggle,
      .history-toggle,
      .bookmarks-toggle,
      .theme-toggle {
        gap: 0;
        padding: var(--space-2, 0.5rem);
        min-width: var(--tap-target-min, 44px);
        justify-content: center;
      }

    }

    .app-header search-bar {
      flex: 1;
    }

    .keyboard-toggle,
    .history-toggle,
    .bookmarks-toggle,
    .theme-toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem);
      font-size: var(--text-sm, 0.875rem);
      font-family: var(--font-ui);
      font-weight: 400;
      letter-spacing: 0.03em;
      background: none;
      border: none;
      border-left: 1px solid var(--color-border);
      border-radius: 0;
      cursor: pointer;
      color: var(--color-text-muted);
      transition: color var(--transition-fast), transform 160ms var(--ease-out, ease-out);
      min-height: var(--tap-target-min, 44px);
      white-space: nowrap;
    }

    .app-header .icon {
      font-size: 1.125rem;
      flex-shrink: 0;
    }

    @media (hover: hover) and (pointer: fine) {
      .keyboard-toggle:hover,
      .history-toggle:hover,
      .bookmarks-toggle:hover,
      .theme-toggle:hover,
      .credits-link:hover,
      .credits-close:hover {
        color: var(--color-primary);
      }

      .back-to-results:hover {
        background: var(--color-surface-hover);
      }
    }

    /* Show which button the open panel belongs to */
    .keyboard-toggle[aria-expanded="true"],
    .history-toggle[aria-expanded="true"],
    .bookmarks-toggle[aria-expanded="true"] {
      color: var(--color-primary);
      box-shadow: inset 0 -2px 0 var(--color-primary);
    }

    .keyboard-toggle:active,
    .history-toggle:active,
    .bookmarks-toggle:active,
    .theme-toggle:active {
      transform: scale(var(--press-scale, 0.97));
    }

    .keyboard-toggle:focus-visible,
    .history-toggle:focus-visible,
    .bookmarks-toggle:focus-visible,
    .theme-toggle:focus-visible,
    .credits-link:focus-visible,
    .credits-close:focus-visible {
      color: var(--color-primary);
      outline: 2px solid var(--color-primary);
      outline-offset: 2px;
    }

    /* Give the search box a row of its own */
    @media (max-width: 600px) {
      .app-header {
        flex-wrap: wrap;
      }

      .app-header search-bar {
        order: 1;
        flex: 1 0 100%;
      }

      .keyboard-toggle {
        margin-left: auto;
      }
    }

    .keyboard-section {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      background: var(--color-bg-secondary);
      border-top: 1px solid var(--color-border);
      box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.3);
      padding: var(--space-3, 0.75rem) var(--space-4, 1rem);
      z-index: 1000;
      max-height: 40vh;
      overflow-y: auto;
      transition: transform 250ms var(--ease-drawer, ease-out);
    }

    .keyboard-section.hidden {
      visibility: hidden;
      transform: translateY(100%);
      transition: transform 200ms var(--ease-drawer, ease-out), visibility 0s 200ms;
    }

    @media (prefers-reduced-motion: reduce) {
      .keyboard-section {
        transition: opacity var(--transition-fast);
      }

      .keyboard-section.hidden {
        transform: none;
        opacity: 0;
        transition: opacity var(--transition-fast), visibility 0s 150ms;
      }
    }

    .bookmarks-anchor,
    .history-anchor {
      position: relative;
    }

    /* The panels grow out of their button, and leave a little faster */
    .bookmarks-section,
    .history-section {
      position: absolute;
      top: calc(100% + var(--space-2, 0.5rem));
      right: 0;
      z-index: 100;
      width: 360px;
      max-height: 50vh;
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem);
      box-shadow: var(--shadow-lg);
      transform-origin: top right;
      transition: opacity 150ms var(--ease-out, ease-out), transform 150ms var(--ease-out, ease-out);
    }

    .bookmarks-section.hidden,
    .history-section.hidden {
      visibility: hidden;
      opacity: 0;
      transform: scale(0.97);
      transition: opacity 100ms var(--ease-out, ease-out), transform 100ms var(--ease-out, ease-out), visibility 0s 100ms;
    }

    @media (prefers-reduced-motion: reduce) {
      .bookmarks-section.hidden,
      .history-section.hidden {
        transform: none;
      }
    }

    /* Span the header where there is no room beside the button */
    @media (max-width: 600px) {
      .bookmarks-anchor,
      .history-anchor {
        position: static;
      }

      .bookmarks-section,
      .history-section {
        left: 0;
        width: auto;
      }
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
      display: flex;
      flex-direction: column;
    }

    .results-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-3, 0.75rem) var(--space-4, 1rem);
      border-bottom: 1px solid var(--color-border);
      flex-shrink: 0;
    }

    .results-title {
      font-size: var(--text-xs, 0.75rem);
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--color-text-muted);
    }

    .results-count {
      font-size: var(--text-xs, 0.75rem);
      color: var(--color-text-muted);
      font-variant-numeric: tabular-nums;
    }

    .results-panel search-results {
      flex: 1;
      overflow-y: auto;
    }

    .entry-panel {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem);
      min-height: 200px;
      box-shadow: var(--shadow-sm);
    }

    .back-to-results {
      position: sticky;
      top: 0;
      z-index: 1;
      display: block;
      width: 100%;
      min-height: var(--tap-target-min, 44px);
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem);
      text-align: left;
      font-family: var(--font-ui);
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-text-secondary);
      background: var(--color-surface);
      border: none;
      border-bottom: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem) var(--radius-lg, 0.75rem) 0 0;
      cursor: pointer;
    }

    .back-to-results:active {
      background: var(--color-surface-hover);
    }

    .back-to-results:focus-visible {
      outline: 2px solid var(--color-primary);
      outline-offset: -2px;
    }

    .back-to-results[hidden] {
      display: none;
    }

    .notice {
      margin: 0 0 var(--space-4);
      font-family: var(--font-ui);
      font-size: var(--text-sm);
      color: var(--color-text-secondary);
    }

    .notice [aria-hidden] {
      font-variant-numeric: tabular-nums;
    }

    .entry-empty {
      padding: var(--space-6, 1.5rem) var(--space-4, 1rem);
      text-align: center;
    }

    .entry-empty[hidden] {
      display: none;
    }

    .entry-hint {
      margin: 0 0 var(--space-2, 0.5rem);
      text-wrap: balance;
      color: var(--color-text-secondary);
      line-height: var(--leading-normal, 1.5);
    }

    .credits-link,
    .credits-close {
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      font-family: var(--font-ui);
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-text-muted);
      background: none;
      border: none;
      border-radius: var(--radius-md, 0.5rem);
      cursor: pointer;
      transition: color var(--transition-fast);
    }

    .credits-link {
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }

    .credits-dialog {
      width: min(640px, calc(100vw - 2rem));
      max-height: min(640px, calc(100vh - 2rem));
      padding: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      color: var(--color-text);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg, 0.75rem);
      box-shadow: var(--shadow-lg);
      transition: opacity 200ms var(--ease-out, ease-out), transform 200ms var(--ease-out, ease-out);
    }

    .credits-dialog::backdrop {
      background: rgba(0, 0, 0, 0.5);
    }

    @starting-style {
      .credits-dialog[open] {
        opacity: 0;
        transform: scale(var(--press-scale, 0.97));
      }
    }

    .credits-close {
      position: absolute;
      top: var(--space-2, 0.5rem);
      right: var(--space-2, 0.5rem);
      font-size: 1.125rem;
    }

    .entry-panel morph-results {
      border-bottom: 1px solid var(--color-border);
    }

    .entry-panel morph-results.hidden {
      display: none;
    }

    /* Desktop layout: side-by-side at ≥ 768px, filling the screen so that
       only the panels scroll. On very short screens the page scrolls too. */
    @media (min-width: 768px) {
      .app-shell {
        height: 100vh;
        height: 100dvh;
        min-height: calc(420px + var(--keyboard-height, 0px));
      }

      .app-main {
        flex-direction: row;
        flex: 1 1 0;
        min-height: 200px;
      }

      .results-panel {
        flex: 0 0 360px;
        min-height: 0;
      }

      .entry-panel {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
      }

      .back-to-results {
        display: none;
      }
    }
  `;
}

customElements.define('app-shell', AppShell);
