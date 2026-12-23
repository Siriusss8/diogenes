import type { DictionaryEntry } from '@/types/index';
import { BOX_SIZING } from '@/styles/box-sizing';

/**
 * `<search-results>` Web Component
 *
 * Renders a list of search results with headword and short definition.
 * Supports keyboard navigation (arrow keys + Enter) and click selection.
 * Shows a prompt before the first search, and a "no results" message with
 * optional suggestions when a search finds nothing.
 *
 * Events emitted:
 * - `entry-select`: User clicks/selects a result (detail: { entry: DictionaryEntry })
 * - `suggestion-select`: User clicks a suggestion in no-results state (detail: { suggestion: string })
 *
 * Properties:
 * - `results` (DictionaryEntry[]): The search results to display
 * - `suggestions` (string[]): Suggestions to show when no results found
 */
export class SearchResults extends HTMLElement {
  private _results: DictionaryEntry[] = [];
  private _suggestions: string[] = [];
  private _activeIndex = -1;
  private _hasSearched = false;
  private _shadow: ShadowRoot;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get results(): DictionaryEntry[] {
    return this._results;
  }

  set results(value: DictionaryEntry[]) {
    this._results = value;
    this._hasSearched = true;
    this._activeIndex = -1;
    this.render();
    // The best matches come first, so don't keep the last list's position
    this.scrollTop = 0;
  }

  get suggestions(): string[] {
    return this._suggestions;
  }

  set suggestions(value: string[]) {
    this._suggestions = value;
    this._hasSearched = true;
    this.render();
  }

  /**
   * Mark the open entry in the list without emitting `entry-select`, or clear
   * the mark if it isn't listed. Entries looked up elsewhere are equal copies.
   */
  select(entry: DictionaryEntry | null): void {
    this._activeIndex = this._results.findIndex(r => r.id === entry?.id && r.lemma === entry.lemma);
    this.updateActiveItem();
  }

  /** Bring the selected result, or else the top of the list, into view. */
  revealSelected(): void {
    const selected = this._shadow.querySelector('[aria-selected="true"]');
    if (selected) {
      selected.scrollIntoView?.({ block: 'center' });
    } else {
      this.scrollIntoView?.({ block: 'start' });
    }
  }

  connectedCallback(): void {
    this.render();
    this.addEventListener('keydown', this.handleKeydown.bind(this));
  }

  disconnectedCallback(): void {
    this.removeEventListener('keydown', this.handleKeydown.bind(this));
  }

  private handleKeydown(e: KeyboardEvent): void {
    if (this._results.length === 0) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.navigateDown();
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.navigateUp();
        break;
      case 'Enter':
        e.preventDefault();
        this.selectActive();
        break;
    }
  }

  private navigateDown(): void {
    if (this._results.length === 0) return;
    this._activeIndex = Math.min(this._activeIndex + 1, this._results.length - 1);
    this.updateActiveItem();
  }

  private navigateUp(): void {
    if (this._results.length === 0) return;
    this._activeIndex = Math.max(this._activeIndex - 1, 0);
    this.updateActiveItem();
  }

  private selectActive(): void {
    if (this._activeIndex >= 0 && this._activeIndex < this._results.length) {
      const entry = this._results[this._activeIndex];
      this.dispatchEvent(new CustomEvent('entry-select', {
        detail: { entry },
        bubbles: true,
        composed: true,
      }));
    }
  }

  private updateActiveItem(): void {
    const items = this._shadow.querySelectorAll('[role="option"]');
    items.forEach((item, i) => {
      const isActive = i === this._activeIndex;
      item.setAttribute('aria-selected', String(isActive));
      item.classList.toggle('active', isActive);
    });

    // Scroll active item into view
    if (this._activeIndex >= 0) {
      const activeItem = items[this._activeIndex] as HTMLElement;
      if (activeItem?.scrollIntoView) {
        activeItem.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  private render(): void {
    const hasResults = this._results.length > 0;
    const hasSuggestions = this._suggestions.length > 0;

    if (hasResults) {
      this.renderResults();
    } else if (!this._hasSearched) {
      this.renderPrompt();
    } else {
      this.renderNoResults(hasSuggestions);
    }
  }

  private renderResults(): void {
    this._shadow.innerHTML = `
      <style>${SearchResults.styles}</style>
      <div class="search-results" role="listbox" aria-label="Search results" tabindex="0">
        ${this._results.map((entry, i) => `
          <div
            class="result-item${i === this._activeIndex ? ' active' : ''}"
            role="option"
            aria-selected="${i === this._activeIndex}"
            data-index="${i}"
            tabindex="-1"
          >
            <span class="result-headword" lang="grc">${this.escapeHtml(entry.lemma)}</span>
            ${entry.shortDef ? `<span class="result-def">${this.escapeHtml(entry.shortDef)}</span>` : ''}
          </div>
        `).join('')}
      </div>
    `;

    this.attachResultListeners();
  }

  private renderPrompt(): void {
    this._shadow.innerHTML = `
      <style>${SearchResults.styles}</style>
      <p class="search-prompt">Look up a word in Greek or Latin letters, such as <span lang="grc">λόγος</span> or logos.</p>
    `;
  }

  private renderNoResults(hasSuggestions: boolean): void {
    this._shadow.innerHTML = `
      <style>${SearchResults.styles}</style>
      <div class="no-results" role="status" aria-live="polite">
        <p class="no-results-message">No results found.</p>
        ${hasSuggestions ? `
          <p class="suggestions-label">Did you mean:</p>
          <ul class="suggestions-list" role="list">
            ${this._suggestions.map(s => `
              <li>
                <button class="suggestion-btn" type="button" lang="grc" data-suggestion="${this.escapeAttr(s)}">${this.escapeHtml(s)}</button>
              </li>
            `).join('')}
          </ul>
        ` : ''}
      </div>
    `;

    this.attachSuggestionListeners();
  }

  private attachResultListeners(): void {
    const items = this._shadow.querySelectorAll('.result-item');
    items.forEach((item) => {
      item.addEventListener('click', () => {
        const index = parseInt((item as HTMLElement).dataset.index!, 10);
        if (index >= 0 && index < this._results.length) {
          this._activeIndex = index;
          this.updateActiveItem();
          this.dispatchEvent(new CustomEvent('entry-select', {
            detail: { entry: this._results[index] },
            bubbles: true,
            composed: true,
          }));
        }
      });
    });
  }

  private attachSuggestionListeners(): void {
    const buttons = this._shadow.querySelectorAll('.suggestion-btn');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const suggestion = (btn as HTMLElement).dataset.suggestion;
        if (suggestion) {
          this.dispatchEvent(new CustomEvent('suggestion-select', {
            detail: { suggestion },
            bubbles: true,
            composed: true,
          }));
        }
      });
    });
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  private escapeAttr(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private static readonly styles = `${BOX_SIZING}
    :host {
      display: block;
      font-family: var(--font-ui);
      color: var(--color-text);
    }

    .search-results {
      outline: none;
    }

    .search-results:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: -2px;
    }

    .result-item {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      padding: var(--space-3, 0.75rem) var(--space-4, 1rem) var(--space-3, 0.75rem) var(--page-gutter, 1.25rem);
      cursor: pointer;
      min-height: var(--tap-target-min, 44px);
    }

    @media (hover: hover) and (pointer: fine) {
      .result-item:hover {
        background: var(--color-surface-hover);
      }
    }

    .result-item:active {
      background: var(--color-bg-tertiary);
    }

    /* The open word is a solid plate: figure and ground change places */
    .result-item[aria-selected="true"] {
      background: var(--color-selected);
    }

    .result-item[aria-selected="true"] .result-headword {
      color: var(--color-selected-headword);
    }

    .result-item[aria-selected="true"] .result-def {
      color: var(--color-selected-text);
    }

    .result-headword {
      font-family: var(--font-greek);
      font-size: 1.4375rem;
      font-weight: 400;
      color: var(--color-text);
      line-height: var(--leading-tight, 1.25);
      overflow-wrap: anywhere;
    }

    .result-def {
      font-size: var(--text-base, 1.0625rem);
      color: var(--color-text-muted);
      line-height: 1.4;
    }

    .search-prompt {
      margin: 0;
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem) var(--space-6, 1.5rem) var(--page-gutter, 1.25rem);
      text-wrap: pretty;
      color: var(--color-text-secondary);
      line-height: var(--leading-normal, 1.5);
    }

    .search-prompt [lang="grc"] {
      font-family: var(--font-greek);
      font-size: 1.0625em;
      color: var(--color-text);
    }

    .no-results {
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem) var(--space-6, 1.5rem) var(--page-gutter, 1.25rem);
    }

    .no-results-message {
      font-size: var(--text-lg, 1.1875rem);
      color: var(--color-text);
      margin: 0 0 var(--space-4, 1rem) 0;
    }

    .suggestions-label {
      font-size: var(--text-base, 1.0625rem);
      color: var(--color-text-secondary);
      margin: 0 0 var(--space-2, 0.5rem) 0;
    }

    .suggestions-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2, 0.5rem);
    }

    .suggestion-btn {
      font-family: var(--font-greek);
      font-size: var(--text-lg, 1.1875rem);
      color: var(--color-primary);
      background: transparent;
      border: 1px solid var(--color-control-border);
      border-radius: var(--radius-sm, 0.125rem);
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      cursor: pointer;
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background var(--transition-fast, 150ms ease),
                  border-color var(--transition-fast, 150ms ease),
                  transform 160ms var(--ease-out, ease-out);
    }

    @media (hover: hover) and (pointer: fine) {
      .suggestion-btn:hover {
        background: var(--color-surface-hover);
        border-color: var(--color-primary);
      }
    }

    .suggestion-btn:active {
      transform: scale(var(--press-scale, 0.97));
    }

    .suggestion-btn:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }
  `;
}

customElements.define('search-results', SearchResults);
