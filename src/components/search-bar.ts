import { isGreekScript, toGreek } from '@/lib/transliterator';
import { applyMark, deleteBack, insertText } from '@/lib/greek-accents';
import type { GreekMark, TextEdit } from '@/lib/greek-accents';
import { BOX_SIZING } from '@/styles/box-sizing';
import { icon } from './icons';

/**
 * `<search-bar>` Web Component
 *
 * A search input with debounced autocomplete, keyboard navigation,
 * and full ARIA support for assistive technologies.
 *
 * Events emitted:
 * - `search-submit`: User presses Enter or submits the search
 * - `autocomplete-request`: User types ≥ 2 chars (debounced)
 * - `autocomplete-cancel`: Requested suggestions are no longer wanted
 * - `suggestion-select`: User selects a suggestion from the dropdown
 *
 * Properties:
 * - `suggestions` (string[]): Set by parent after receiving autocomplete results
 * - `value` (string): The text in the search box
 * - `onScreenKeyboard` (boolean): Keep the device's own keyboard closed
 */
export class SearchBar extends HTMLElement {
  private _shadow: ShadowRoot;
  private _suggestions: string[] = [];
  private _activeIndex = -1;
  private _debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private _isOpen = false;

  /** Short, because suggestions come from a database on the device. */
  static readonly DEBOUNCE_MS = 100;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get suggestions(): string[] {
    return this._suggestions;
  }

  set suggestions(value: string[]) {
    this._suggestions = value;
    this._activeIndex = -1;
    this._isOpen = value.length > 0;
    this.renderDropdown();
    this.updateAriaExpanded();
    this.announceCount();
  }

  get value(): string {
    return this.inputEl?.value ?? '';
  }

  /** Show a word chosen elsewhere in the app, without asking for suggestions. */
  set value(value: string) {
    const input = this.inputEl;
    if (!input) return;
    input.value = value;
    this.closeDropdown();
  }

  connectedCallback(): void {
    this.render();
    this.attachListeners();
  }

  disconnectedCallback(): void {
    if (this._debounceTimer !== null) {
      clearTimeout(this._debounceTimer);
    }
  }

  /**
   * Insert a character at the current cursor position in the internal input,
   * then trigger the autocomplete logic as if the user typed it.
   */
  insertChar(char: string): void {
    const input = this.inputEl;
    if (!input) return;

    this.edit(insertText(input.value, ...this.selection(input), char));
  }

  /** Put an accent on the letter before the cursor, or take it off again. */
  applyMark(mark: GreekMark): void {
    const input = this.inputEl;
    if (!input) return;
    this.edit(applyMark(input.value, this.selection(input)[1], mark));
  }

  /** Delete the selection or the letter before the cursor. */
  deleteBack(): void {
    const input = this.inputEl;
    if (!input) return;
    this.edit(deleteBack(input.value, ...this.selection(input)));
  }

  /** Search for the text as typed, as if Enter were pressed. */
  submit(): void {
    this._activeIndex = -1;
    this.handleEnter();
  }

  focus(options?: FocusOptions): void {
    this.inputEl?.focus(options);
  }

  set onScreenKeyboard(open: boolean) {
    if (open) {
      this.inputEl?.setAttribute('inputmode', 'none');
    } else {
      this.inputEl?.removeAttribute('inputmode');
    }
  }

  private selection(input: HTMLInputElement): [number, number] {
    const start = input.selectionStart ?? input.value.length;
    return [start, input.selectionEnd ?? start];
  }

  /** Show an edit from the on-screen keyboard, then react as if it were typed. */
  private edit(edit: TextEdit | null): void {
    const input = this.inputEl;
    if (edit) {
      input.value = edit.text;
      input.setSelectionRange(edit.caret, edit.caret);
    }
    input.focus();
    if (edit) this.handleInput();
  }

  private get inputEl(): HTMLInputElement {
    return this._shadow.querySelector('#search-input') as HTMLInputElement;
  }

  private get listboxEl(): HTMLElement {
    return this._shadow.querySelector('#suggestions-listbox') as HTMLElement;
  }

  private get liveRegionEl(): HTMLElement {
    return this._shadow.querySelector('#aria-live-region') as HTMLElement;
  }

  private render(): void {
    this._shadow.innerHTML = `
      <style>${SearchBar.styles}</style>
      <div class="search-bar">
        ${icon('search')}
        <input
          id="search-input"
          type="text"
          role="combobox"
          aria-expanded="false"
          aria-controls="suggestions-listbox"
          aria-autocomplete="list"
          aria-activedescendant=""
          aria-label="Search Greek dictionary"
          placeholder="Search (Greek or Latin)…"
          autocomplete="off"
          spellcheck="false"
        />
        <ul
          id="suggestions-listbox"
          role="listbox"
          aria-label="Autocomplete suggestions"
          class="suggestions-dropdown hidden"
        ></ul>
        <div
          id="aria-live-region"
          aria-live="polite"
          aria-atomic="true"
          class="sr-only"
        ></div>
      </div>
    `;
  }

  private attachListeners(): void {
    const input = this.inputEl;

    input.addEventListener('input', () => {
      this.handleInput();
    });

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      this.handleKeydown(e);
    });

    // Close dropdown on blur (with delay to allow click on suggestion)
    input.addEventListener('blur', () => {
      setTimeout(() => {
        // The on-screen keyboard hands focus straight back
        if (this._shadow.activeElement === input) return;
        this.closeDropdown();
      }, 200);
    });
  }

  private handleInput(): void {
    const value = this.inputEl.value;

    this.cancelAutocomplete();

    // Close dropdown if less than 2 chars
    if (value.length < 2) {
      this.closeDropdown();
      return;
    }

    // Debounce autocomplete request
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      const query = this.getProcessedQuery(value);
      this.dispatchEvent(new CustomEvent('autocomplete-request', {
        detail: { query, raw: value },
        bubbles: true,
        composed: true,
      }));
    }, SearchBar.DEBOUNCE_MS);
  }

  private handleKeydown(e: KeyboardEvent): void {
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
        this.handleEnter();
        break;
      case 'Escape':
        e.preventDefault();
        this.closeDropdown();
        break;
    }
  }

  private navigateDown(): void {
    if (!this._isOpen || this._suggestions.length === 0) return;
    this._activeIndex = Math.min(this._activeIndex + 1, this._suggestions.length - 1);
    this.updateActiveItem();
  }

  private navigateUp(): void {
    if (!this._isOpen || this._suggestions.length === 0) return;
    this._activeIndex = Math.max(this._activeIndex - 1, -1);
    this.updateActiveItem();
  }

  private updateActiveItem(): void {
    this.updateActiveDescendant();
    this.listboxEl.querySelectorAll('.suggestion-item').forEach((item, i) => {
      const isActive = i === this._activeIndex;
      item.classList.toggle('active', isActive);
      item.setAttribute('aria-selected', String(isActive));
      if (isActive) item.scrollIntoView?.({ block: 'nearest' });
    });
  }

  private handleEnter(): void {
    if (this._isOpen && this._activeIndex >= 0 && this._activeIndex < this._suggestions.length) {
      // Select the active suggestion
      const selected = this._suggestions[this._activeIndex];
      this.inputEl.value = selected;
      this.closeDropdown();
      this.dispatchEvent(new CustomEvent('suggestion-select', {
        detail: { suggestion: selected },
        bubbles: true,
        composed: true,
      }));
    } else {
      // Submit the search
      const value = this.inputEl.value;
      if (value.trim().length > 0) {
        const query = this.getProcessedQuery(value);
        this.closeDropdown();
        this.dispatchEvent(new CustomEvent('search-submit', {
          detail: { query, raw: value },
          bubbles: true,
          composed: true,
        }));
      }
    }
  }

  private selectSuggestion(index: number): void {
    if (index < 0 || index >= this._suggestions.length) return;
    const selected = this._suggestions[index];
    this.inputEl.value = selected;
    this.closeDropdown();
    this.dispatchEvent(new CustomEvent('suggestion-select', {
      detail: { suggestion: selected },
      bubbles: true,
      composed: true,
    }));
  }

  /** Drop a pending request, and tell the parent to ignore any reply on its way. */
  private cancelAutocomplete(): void {
    if (this._debounceTimer !== null) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
    this.dispatchEvent(new CustomEvent('autocomplete-cancel', { bubbles: true, composed: true }));
  }

  private closeDropdown(): void {
    this.cancelAutocomplete();
    this._isOpen = false;
    this._activeIndex = -1;
    this.renderDropdown();
    this.updateAriaExpanded();
    this.updateActiveDescendant();
  }

  private renderDropdown(): void {
    const listbox = this.listboxEl;
    if (!listbox) return;

    if (!this._isOpen || this._suggestions.length === 0) {
      listbox.innerHTML = '';
      listbox.classList.add('hidden');
      return;
    }

    listbox.classList.remove('hidden');
    listbox.innerHTML = this._suggestions.map((suggestion, i) => `
      <li
        id="suggestion-${i}"
        role="option"
        class="suggestion-item${i === this._activeIndex ? ' active' : ''}"
        aria-selected="${i === this._activeIndex}"
        lang="grc"
      >${this.escapeHtml(suggestion)}</li>
    `).join('');

    // Attach click listeners to suggestions
    const items = listbox.querySelectorAll('.suggestion-item');
    items.forEach((item, i) => {
      item.addEventListener('mousedown', (e) => {
        e.preventDefault(); // Prevent blur
        this.selectSuggestion(i);
      });
    });
  }

  private updateAriaExpanded(): void {
    const input = this.inputEl;
    if (input) {
      input.setAttribute('aria-expanded', String(this._isOpen));
    }
  }

  private updateActiveDescendant(): void {
    const input = this.inputEl;
    if (input) {
      if (this._activeIndex >= 0) {
        input.setAttribute('aria-activedescendant', `suggestion-${this._activeIndex}`);
      } else {
        input.setAttribute('aria-activedescendant', '');
      }
    }
  }

  private announceCount(): void {
    const region = this.liveRegionEl;
    if (!region) return;
    const count = this._suggestions.length;
    if (count === 0) {
      region.textContent = '';
    } else {
      region.textContent = `${count} suggestion${count === 1 ? '' : 's'} available`;
    }
  }

  /**
   * Process the raw input: auto-detect Greek vs Latin and transliterate if needed.
   */
  private getProcessedQuery(raw: string): string {
    if (isGreekScript(raw)) {
      return raw;
    }
    return toGreek(raw);
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  private static readonly styles = `${BOX_SIZING}
    :host {
      display: block;
      font-family: var(--font-ui);
    }

    .search-bar {
      position: relative;
    }

    .search-bar > .icon {
      position: absolute;
      top: 1rem;
      left: 1rem;
      font-size: 1.125rem;
      color: var(--color-text-muted);
      pointer-events: none;
    }

    #search-input {
      width: 100%;
      font-family: var(--font-greek);
      font-size: 1.3125rem;
      padding: 0 var(--space-4, 1rem) 0 3rem;
      border: 1.5px solid var(--color-control-border);
      border-radius: var(--radius-md, 0.1875rem);
      background: var(--color-bg);
      color: var(--color-text);
      caret-color: var(--color-primary);
      outline: none;
      height: 3.125rem;
      min-height: var(--tap-target-min, 44px);
    }

    #search-input:focus {
      border-color: var(--color-border-focus);
      box-shadow: 0 0 0 1.5px var(--color-border-focus);
    }

    #search-input::placeholder {
      color: var(--color-text-muted);
      opacity: 1;
      font-family: var(--font-ui);
      font-size: var(--text-lg, 1.1875rem);
    }

    .suggestions-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      margin: 0;
      padding: var(--space-2, 0.5rem) 0;
      list-style: none;
      --color-surface-hover: var(--color-raised-hover);
      background: var(--color-raised);
      border: 1px solid var(--color-raised-border);
      border-radius: var(--radius-lg, 0.1875rem);
      box-shadow: var(--shadow-lg);
      max-height: 280px;
      overflow-y: auto;
      z-index: 100;
      margin-top: var(--space-2, 0.5rem);
    }

    .suggestions-dropdown.hidden {
      display: none;
    }

    .suggestion-item {
      font-family: var(--font-greek);
      font-size: var(--text-lg, 1.1875rem);
      line-height: var(--leading-tight, 1.25);
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem) var(--space-2, 0.5rem) 3rem;
      cursor: pointer;
      color: var(--color-text);
      min-height: var(--tap-target-min, 44px);
      display: flex;
      align-items: center;
    }

    @media (hover: hover) and (pointer: fine) {
      .suggestion-item:hover {
        background: var(--color-surface-hover);
      }
    }

    .suggestion-item[aria-selected="true"] {
      background: var(--color-selected);
      color: var(--color-selected-headword);
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border-width: 0;
    }
  `;
}

customElements.define('search-bar', SearchBar);
