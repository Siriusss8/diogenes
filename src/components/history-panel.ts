import type { HistoryItem } from '@/types/index';
import { BOX_SIZING } from '@/styles/box-sizing';
import { icon } from './icons';

/**
 * `<history-panel>` Web Component
 *
 * Displays recent search queries in reverse chronological order.
 * Emits `history-select` event when a user clicks a history item to re-search.
 * Handles localStorage unavailability gracefully by showing an informative message.
 *
 * Usage:
 *   const el = document.createElement('history-panel') as HistoryPanel;
 *   el.items = historyItems;
 *   document.body.appendChild(el);
 */
export class HistoryPanel extends HTMLElement {
  private _items: HistoryItem[] = [];
  private _shadow: ShadowRoot;
  private _storageAvailable = true;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get items(): HistoryItem[] {
    return this._items;
  }

  set items(value: HistoryItem[]) {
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
      <style>${HistoryPanel.styles}</style>
      <section class="history-panel" aria-label="Search history">
        <h2 class="panel-heading">Recent Searches</h2>
        ${this.renderContent()}
      </section>
    `;
    this.attachListeners();
  }

  private renderContent(): string {
    if (!this._storageAvailable) {
      return `
        <div class="unavailable-message" role="alert">${icon('warning')}
          <p>History is unavailable. Local storage is not accessible in your browser.</p>
        </div>
      `;
    }

    if (this._items.length === 0) {
      return `
        <p class="empty-message" role="status">No recent searches</p>
      `;
    }

    return `
      <ul class="history-list" role="list">
        ${this._items.map(item => `
          <li class="history-item" role="listitem">
            <button
              class="history-button"
              data-query="${this.escapeAttr(item.query)}"
              aria-label="Search for ${this.escapeAttr(item.query)}"
            >
              <span class="history-query">${this.escapeHtml(item.query)}</span>
              <span class="history-time" aria-label="${this.formatFullDate(item.timestamp)}">${this.formatRelativeTime(item.timestamp)}</span>
            </button>
          </li>
        `).join('')}
      </ul>
    `;
  }

  private attachListeners(): void {
    const buttons = this._shadow.querySelectorAll('.history-button');
    buttons.forEach(button => {
      button.addEventListener('click', (e) => {
        const target = e.currentTarget as HTMLElement;
        const query = target.dataset.query;
        if (query) {
          this.dispatchEvent(new CustomEvent('history-select', {
            detail: { query },
            bubbles: true,
            composed: true,
          }));
        }
      });
    });
  }

  private formatRelativeTime(timestamp: number): string {
    const now = Date.now();
    const diff = now - timestamp;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 60) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return this.formatShortDate(timestamp);
  }

  private formatShortDate(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  private formatFullDate(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleString();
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

    .history-panel {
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

    .history-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .history-item {
      margin: 0;
    }

    .history-button {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: calc(100% + 2 * var(--space-3, 0.75rem));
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
      gap: var(--space-2, 0.5rem);
    }

    @media (hover: hover) and (pointer: fine) {
      .history-button:hover {
        background: var(--color-surface-hover);
      }
    }

    .history-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: -2px;
    }

    .history-button:active {
      background: var(--color-bg-tertiary);
    }

    .history-query {
      flex: 1;
      font-family: var(--font-greek);
      font-size: var(--text-lg, 1.1875rem);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .history-time {
      flex-shrink: 0;
      font-size: var(--text-sm, 0.9375rem);
      color: var(--color-text-muted);
    }
  `;
}

customElements.define('history-panel', HistoryPanel);
