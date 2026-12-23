import type { BookmarkItem } from '@/types/index';
import { BOX_SIZING } from '@/styles/box-sizing';
import { icon } from './icons';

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
 *   - `bookmark-restore`: Fired when a removal is undone (detail: { lemma: string, timestamp: number })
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
  /** The word asked to be removed, until the new list arrives. */
  private _removing: BookmarkItem | null = null;
  /** The last word removed here, which can still be put back. */
  private _removed: BookmarkItem | null = null;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get items(): BookmarkItem[] {
    return this._items;
  }

  set items(value: BookmarkItem[]) {
    const isSaved = (item: BookmarkItem | null) => value.some(v => v.lemma === item?.lemma);
    const removed = this._removing && !isSaved(this._removing) ? this._removing : null;
    const index = this._items.findIndex(item => item.lemma === removed?.lemma);
    const undone = this._removed && isSaved(this._removed) ? this._removed : null;

    this._items = value;
    this._removing = null;
    if (removed) this._removed = removed;
    if (undone) this._removed = null;
    const hadFocus = this._shadow.activeElement !== null;
    this.render();

    if (!hadFocus) return;
    if (removed) this.focusRow(index);
    if (undone) this.focusRow(value.findIndex(item => item.lemma === undone.lemma));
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
        ${this.renderUndo()}
        ${this.renderContent()}
      </section>
    `;
    this.attachListeners();
    this.attachUndoListener();
  }

  private renderUndo(): string {
    if (!this._removed) return '';
    return `
      <div class="undo" role="status">
        <span>Removed <span class="undo-lemma" lang="grc">${this.escapeHtml(this._removed.lemma)}</span></span>
        <button class="undo-button" type="button">Undo</button>
      </div>
    `;
  }

  /** Stop offering to undo the last removal. */
  dismissUndo(): void {
    if (!this._removed) return;
    this._removed = null;
    this.render();
  }

  /** Redrawing the list drops focus, so put it on the row now at this place. */
  private focusRow(index: number): void {
    const rows = this._shadow.querySelectorAll<HTMLElement>('.bookmark-button');
    const next = rows[Math.min(index, rows.length - 1)] ?? this._shadow.querySelector<HTMLElement>('.undo-button');
    next?.focus();
  }

  private renderContent(): string {
    if (!this._storageAvailable) {
      return `
        <div class="unavailable-message" role="alert">${icon('warning')}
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
            >
              ${icon('close')}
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
          this._removing = this._items.find(item => item.lemma === lemma) ?? null;
          this.dispatchEvent(new CustomEvent('bookmark-remove', {
            detail: { lemma },
            bubbles: true,
            composed: true,
          }));
        }
      });
    });
  }

  private attachUndoListener(): void {
    this._shadow.querySelector('.undo-button')?.addEventListener('click', () => {
      if (!this._removed) return;
      const { lemma, timestamp } = this._removed;
      this.dispatchEvent(new CustomEvent('bookmark-restore', {
        detail: { lemma, timestamp },
        bubbles: true,
        composed: true,
      }));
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

    .bookmarks-panel {
      padding: var(--space-4, 1rem);
    }

    .panel-heading {
      font-size: var(--text-lg, 1.1875rem);
      font-weight: 600;
      margin: 0 0 var(--space-3, 0.75rem) 0;
      color: var(--color-text);
    }

    .empty-message {
      color: var(--color-text-muted);
      font-size: var(--text-base, 1.0625rem);
      margin: var(--space-2, 0.5rem) 0;
    }

    .unavailable-message {
      display: flex;
      align-items: baseline;
      gap: var(--space-2, 0.5rem);
      padding: var(--space-3, 0.75rem);
      font-size: var(--text-base, 1.0625rem);
      color: var(--color-text);
      border: 1px solid var(--color-warning);
      border-radius: var(--radius-md, 0.1875rem);
    }

    .unavailable-message .icon {
      flex-shrink: 0;
      align-self: center;
      font-size: 1.25rem;
      color: var(--color-warning);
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
      margin-left: calc(-1 * var(--space-3, 0.75rem));
      background: none;
      border: none;
      border-radius: var(--radius-md, 0.1875rem);
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      font-size: var(--text-base, 1.0625rem);
      color: var(--color-text);
      transition: background var(--transition-fast, 150ms ease);
    }

    @media (hover: hover) and (pointer: fine) {
      .bookmark-button:hover {
        background: var(--color-surface-hover);
      }

      .undo-button:hover {
        background: var(--color-surface-hover);
      }

      .remove-button:hover {
        background: var(--color-bg-tertiary);
        color: var(--color-error);
      }
    }

    .bookmark-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: -2px;
    }

    .bookmark-button:active {
      background: var(--color-bg-tertiary);
    }

    .bookmark-lemma {
      font-family: var(--font-greek);
      font-size: var(--text-lg, 1.1875rem);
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
      border-radius: var(--radius-md, 0.1875rem);
      cursor: pointer;
      color: var(--color-text-muted);
      transition: background var(--transition-fast, 150ms ease), color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
    }

    .remove-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: -2px;
    }

    .remove-button:active {
      transform: scale(var(--press-scale-icon, 0.92));
    }

    .remove-button .icon {
      font-size: var(--text-base, 1.0625rem);
    }

    .undo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2, 0.5rem);
      margin-bottom: var(--space-2, 0.5rem);
      padding-left: var(--space-3, 0.75rem);
      font-size: var(--text-sm, 0.9375rem);
      color: var(--color-text-secondary);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md, 0.1875rem);
    }

    .undo-lemma {
      font-family: var(--font-greek);
    }

    .undo-button {
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      font: inherit;
      font-weight: 600;
      color: var(--color-primary);
      background: none;
      border: none;
      border-radius: var(--radius-md, 0.1875rem);
      cursor: pointer;
      transition: background var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
    }

    .undo-button:active {
      transform: scale(var(--press-scale, 0.97));
    }

    .undo-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: -2px;
    }
  `;
}

customElements.define('bookmarks-panel', BookmarksPanel);
