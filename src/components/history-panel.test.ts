import { describe, it, expect, beforeEach, vi } from 'vitest';
import './history-panel';
import { HistoryPanel } from './history-panel';
import type { HistoryItem } from '@/types/index';

function createHistoryItem(overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    id: 1,
    query: 'λόγος',
    timestamp: Date.now() - 60000, // 1 minute ago
    ...overrides,
  };
}

function getComponent(): HistoryPanel {
  const el = document.createElement('history-panel') as HistoryPanel;
  document.body.appendChild(el);
  return el;
}

describe('HistoryPanel Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('history-panel')).toBeDefined();
  });

  describe('rendering items', () => {
    it('should render a list when items are provided', () => {
      const el = getComponent();
      el.items = [createHistoryItem()];
      const list = el.shadowRoot!.querySelector('[role="list"]');
      expect(list).not.toBeNull();
    });

    it('should render one listitem per history item', () => {
      const el = getComponent();
      el.items = [
        createHistoryItem({ id: 1, query: 'λόγος' }),
        createHistoryItem({ id: 2, query: 'ἄνθρωπος' }),
        createHistoryItem({ id: 3, query: 'φιλοσοφία' }),
      ];
      const items = el.shadowRoot!.querySelectorAll('[role="listitem"]');
      expect(items.length).toBe(3);
    });

    it('should display the query text for each item', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ query: 'ἄνθρωπος' })];
      const queryEl = el.shadowRoot!.querySelector('.history-query');
      expect(queryEl).not.toBeNull();
      expect(queryEl!.textContent).toBe('ἄνθρωπος');
    });

    it('should display a relative timestamp', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ timestamp: Date.now() - 3600000 })]; // 1 hour ago
      const timeEl = el.shadowRoot!.querySelector('.history-time');
      expect(timeEl).not.toBeNull();
      expect(timeEl!.textContent).toBe('1h ago');
    });

    it('should display "just now" for very recent items', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ timestamp: Date.now() - 5000 })]; // 5 seconds ago
      const timeEl = el.shadowRoot!.querySelector('.history-time');
      expect(timeEl!.textContent).toBe('just now');
    });

    it('should display minutes for items less than an hour old', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ timestamp: Date.now() - 300000 })]; // 5 minutes ago
      const timeEl = el.shadowRoot!.querySelector('.history-time');
      expect(timeEl!.textContent).toBe('5m ago');
    });

    it('should display days for items more than a day old', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ timestamp: Date.now() - 172800000 })]; // 2 days ago
      const timeEl = el.shadowRoot!.querySelector('.history-time');
      expect(timeEl!.textContent).toBe('2d ago');
    });
  });

  describe('empty state', () => {
    it('should show "No recent searches" when items is empty', () => {
      const el = getComponent();
      el.items = [];
      const emptyMsg = el.shadowRoot!.querySelector('.empty-message');
      expect(emptyMsg).not.toBeNull();
      expect(emptyMsg!.textContent).toContain('No recent searches');
    });

    it('should have role="status" on empty message', () => {
      const el = getComponent();
      el.items = [];
      const emptyMsg = el.shadowRoot!.querySelector('.empty-message');
      expect(emptyMsg!.getAttribute('role')).toBe('status');
    });

    it('should not render a list when items is empty', () => {
      const el = getComponent();
      el.items = [];
      const list = el.shadowRoot!.querySelector('[role="list"]');
      expect(list).toBeNull();
    });
  });

  describe('localStorage unavailability', () => {
    it('should show unavailable message when storageAvailable is false', () => {
      const el = getComponent();
      el.storageAvailable = false;
      const msg = el.shadowRoot!.querySelector('.unavailable-message');
      expect(msg).not.toBeNull();
      expect(msg!.textContent).toContain('unavailable');
    });

    it('should have role="alert" on unavailable message', () => {
      const el = getComponent();
      el.storageAvailable = false;
      const msg = el.shadowRoot!.querySelector('.unavailable-message');
      expect(msg!.getAttribute('role')).toBe('alert');
    });

    it('should not render list or empty message when storage unavailable', () => {
      const el = getComponent();
      el.storageAvailable = false;
      el.items = [createHistoryItem()];
      const list = el.shadowRoot!.querySelector('[role="list"]');
      const emptyMsg = el.shadowRoot!.querySelector('.empty-message');
      expect(list).toBeNull();
      expect(emptyMsg).toBeNull();
    });
  });

  describe('events', () => {
    it('should emit history-select when a history item is clicked', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ query: 'λόγος' })];
      const handler = vi.fn();
      el.addEventListener('history-select', handler);

      const button = el.shadowRoot!.querySelector('.history-button') as HTMLElement;
      button.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.query).toBe('λόγος');
    });

    it('should emit history-select with the correct query for non-first items', () => {
      const el = getComponent();
      el.items = [
        createHistoryItem({ id: 1, query: 'λόγος' }),
        createHistoryItem({ id: 2, query: 'ἄνθρωπος' }),
      ];
      const handler = vi.fn();
      el.addEventListener('history-select', handler);

      const buttons = el.shadowRoot!.querySelectorAll('.history-button');
      (buttons[1] as HTMLElement).click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.query).toBe('ἄνθρωπος');
    });

    it('should bubble and compose the event', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ query: 'test' })];
      const handler = vi.fn();
      document.body.addEventListener('history-select', handler);

      const button = el.shadowRoot!.querySelector('.history-button') as HTMLElement;
      button.click();

      expect(handler).toHaveBeenCalledTimes(1);
      document.body.removeEventListener('history-select', handler);
    });
  });

  describe('accessibility', () => {
    it('should have aria-label on the section', () => {
      const el = getComponent();
      el.items = [createHistoryItem()];
      const section = el.shadowRoot!.querySelector('section');
      expect(section!.getAttribute('aria-label')).toBe('Search history');
    });

    it('should have role="list" on the list container', () => {
      const el = getComponent();
      el.items = [createHistoryItem()];
      const list = el.shadowRoot!.querySelector('.history-list');
      expect(list!.getAttribute('role')).toBe('list');
    });

    it('should have role="listitem" on each item', () => {
      const el = getComponent();
      el.items = [createHistoryItem(), createHistoryItem({ id: 2 })];
      const items = el.shadowRoot!.querySelectorAll('.history-item');
      items.forEach(item => {
        expect(item.getAttribute('role')).toBe('listitem');
      });
    });

    it('should have aria-label on each button', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ query: 'λόγος' })];
      const button = el.shadowRoot!.querySelector('.history-button');
      expect(button!.getAttribute('aria-label')).toContain('λόγος');
    });

    it('should have minimum 44px tap target on buttons', () => {
      const el = getComponent();
      el.items = [createHistoryItem()];
      const button = el.shadowRoot!.querySelector('.history-button') as HTMLElement;
      // Check that min-height style is applied via CSS
      const styles = el.shadowRoot!.querySelector('style')!.textContent!;
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('re-rendering', () => {
    it('should update when items change', () => {
      const el = getComponent();
      el.items = [createHistoryItem({ query: 'first' })];
      expect(el.shadowRoot!.querySelector('.history-query')!.textContent).toBe('first');

      el.items = [createHistoryItem({ query: 'second' })];
      expect(el.shadowRoot!.querySelector('.history-query')!.textContent).toBe('second');
    });

    it('should switch from items to empty state', () => {
      const el = getComponent();
      el.items = [createHistoryItem()];
      expect(el.shadowRoot!.querySelector('[role="list"]')).not.toBeNull();

      el.items = [];
      expect(el.shadowRoot!.querySelector('[role="list"]')).toBeNull();
      expect(el.shadowRoot!.querySelector('.empty-message')).not.toBeNull();
    });
  });
});
