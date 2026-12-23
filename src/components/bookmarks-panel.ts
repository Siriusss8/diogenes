import type { BookmarkItem } from '@/types/index';
import { BOX_SIZING } from '@/styles/box-sizing';

/**
 * `<bookmarks-panel>` Web Component
 *
 * Displays bookmarked dictionary entries. Users can click a bookmark to view
 * the entry or click the remove button to delete a bookmark.
 * Handles localStorage unavailability gracefully by showing an informative message.
 *
 * Events:
 *   - `bookmark-select`: Fired when a bookmark is clicked (detail: { lemma: string })
 *   - `bookmark-remove`: Fired when the remove button is clicked (detail: { lemma: string })
 *
 * Usage:
 *   const el = document.createElement('bookmarks-panel') as BookmarksPanel;
 *   el.items = bookmarkItems;
 *   document.body.appendChild(el);
 */
export class BookmarksPanel extends HTMLElement {
  private _items: BookmarkItem[] = [];
  private _shadow: ShadowRoot;
  private _storageAvailable = true;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get items(): BookmarkItem[] {
    return this._items;
  }

  set items(value: BookmarkItem[]) {
    this._items = value;
    this.render();
  }

  get storageAvailable(): boolean {
    return this._storageAvailable;
  }

  set storageAvailable(value: boolean) {
    this._storageAvailable = value;
    this.render();
  }

  connectedCallback(): void {
    this.render();
  }

  private render(): void {
    this._shadow.innerHTML = `
      <style>${BookmarksPanel.styles}</style>
      <section class="bookmarks-panel" aria-label="Saved entries">
        <h2 class="panel-heading">Saved</h2>
        ${this.renderContent()}
      </section>
    `;
    this.attachListeners();
  }

  private renderContent(): string {
    if (!this._storageAvailable) {
      return `
        <div class="unavailable-message" role="alert">
          <p>Saved entries are unavailable. Local storage is not accessible in your browser.</p>
        </div>
      `;
    }

    if (this._items.length === 0) {
      return `
        <p class="empty-message" role="status">No saved entries</p>
      `;
    }

    return `
      <ul class="bookmarks-list" role="list">
        ${this._items.map(item => `
          <li class="bookmark-item" role="listitem">
            <button
              class="bookmark-button"
              data-lemma="${this.escapeAttr(item.lemma)}"
              aria-label="View entry for ${this.escapeAttr(item.lemma)}"
            >
              <span class="bookmark-lemma" lang="grc">${this.escapeHtml(item.lemma)}</span>
            </button>
            <button
              class="remove-button"
              data-lemma="${this.escapeAttr(item.lemma)}"
              aria-label="Remove bookmark for ${this.escapeAttr(item.lemma)}"
              title="Remove bookmark"
            >
              <span class="remove-icon" aria-hidden="true">×</span>
            </button>
          </li>
        `).join('')}
      </ul>
    `;
  }

  private attachListeners(): void {
    const bookmarkButtons = this._shadow.querySelectorAll('.bookmark-button');
    bookmarkButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        const target = e.currentTarget as HTMLElement;
        const lemma = target.dataset.lemma;
        if (lemma) {
          this.dispatchEvent(new CustomEvent('bookmark-select', {
            detail: { lemma },
            bubbles: true,
            composed: true,
          }));
        }
      });
    });

    const removeButtons = this._shadow.querySelectorAll('.remove-button');
    removeButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = e.currentTarget as HTMLElement;
        const lemma = target.dataset.lemma;
        if (lemma) {
          this.dispatchEvent(new CustomEvent('bookmark-remove', {
            detail: { lemma },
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
      font-family: var(--font-ui, system-ui, -apple-system, sans-serif);
      color: var(--color-text, #212529);
    }

    .bookmarks-panel {
      padding: var(--space-4, 1rem);
    }

    .panel-heading {
      font-size: var(--text-lg, 1.125rem);
      font-weight: 600;
      margin: 0 0 var(--space-3, 0.75rem) 0;
      color: var(--color-text, #212529);
    }

    .empty-message {
      color: var(--color-text-muted, #6c757d);
      font-size: var(--text-sm, 0.875rem);
      margin: var(--space-4, 1rem) 0;
    }

    .unavailable-message {
      color: var(--color-warning, #e67700);
      font-size: var(--text-sm, 0.875rem);
      padding: var(--space-3, 0.75rem);
      background: var(--color-bg-secondary, #f8f9fa);
      border-radius: var(--radius-md, 0.5rem);
      border-left: 3px solid var(--color-warning, #e67700);
    }

    .unavailable-message p {
      margin: 0;
    }

    .bookmarks-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .bookmark-item {
      display: flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      margin: 0;
    }

    .bookmark-button {
      display: flex;
      align-items: center;
      flex: 1;
      min-height: var(--tap-target-min, 44px);
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      background: none;
      border: none;
      border-radius: var(--radius-md, 0.5rem);
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      font-size: var(--text-base, 1rem);
      color: var(--color-text, #212529);
      transition: background var(--transition-fast, 150ms ease);
    }

    .bookmark-button:hover,
    .bookmark-button:focus-visible {
      background: var(--color-surface-hover, #f1f3f5);
    }

    .bookmark-button:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: -2px;
    }

    .bookmark-button:active {
      background: var(--color-bg-tertiary, #e9ecef);
    }

    .bookmark-lemma {
      font-family: var(--font-greek, 'Noto Serif', serif);
      font-size: var(--text-base, 1rem);
    }

    .remove-button {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      padding: var(--space-2, 0.5rem);
      background: none;
      border: none;
      border-radius: var(--radius-md, 0.5rem);
      cursor: pointer;
      color: var(--color-text-muted, #6c757d);
      transition: background var(--transition-fast, 150ms ease), color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
    }

    .remove-button:hover,
    .remove-button:focus-visible {
      background: var(--color-bg-tertiary, #e9ecef);
      color: var(--color-error, #c92a2a);
    }

    .remove-button:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: -2px;
    }

    .remove-button:active {
      transform: scale(var(--press-scale, 0.97));
    }

    .remove-icon {
      font-size: var(--text-xl, 1.25rem);
      line-height: 1;
    }
  `;
}

customElements.define('bookmarks-panel', BookmarksPanel);
