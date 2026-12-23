import { describe, it, expect, beforeEach, vi } from 'vitest';
import './bookmarks-panel';
import { BookmarksPanel } from './bookmarks-panel';
import type { BookmarkItem } from '@/types/index';

function createBookmarkItem(overrides: Partial<BookmarkItem> = {}): BookmarkItem {
  return {
    id: 1,
    lemma: 'λόγος',
    timestamp: Date.now() - 60000,
    ...overrides,
  };
}

function getComponent(): BookmarksPanel {
  const el = document.createElement('bookmarks-panel') as BookmarksPanel;
  document.body.appendChild(el);
  return el;
}

describe('BookmarksPanel Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('bookmarks-panel')).toBeDefined();
  });

  describe('rendering items', () => {
    it('should render a list when items are provided', () => {
      const el = getComponent();
      el.items = [createBookmarkItem()];
      const list = el.shadowRoot!.querySelector('[role="list"]');
      expect(list).not.toBeNull();
    });

    it('should render one listitem per bookmark', () => {
      const el = getComponent();
      el.items = [
        createBookmarkItem({ id: 1, lemma: 'λόγος' }),
        createBookmarkItem({ id: 2, lemma: 'ἄνθρωπος' }),
        createBookmarkItem({ id: 3, lemma: 'φιλοσοφία' }),
      ];
      const items = el.shadowRoot!.querySelectorAll('[role="listitem"]');
      expect(items.length).toBe(3);
    });

    it('should display the lemma in Greek font with lang="grc"', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'ἄνθρωπος' })];
      const lemmaEl = el.shadowRoot!.querySelector('.bookmark-lemma');
      expect(lemmaEl).not.toBeNull();
      expect(lemmaEl!.textContent).toBe('ἄνθρωπος');
      expect(lemmaEl!.getAttribute('lang')).toBe('grc');
    });

    it('should render a remove button for each bookmark', () => {
      const el = getComponent();
      el.items = [
        createBookmarkItem({ id: 1 }),
        createBookmarkItem({ id: 2, lemma: 'ἄνθρωπος' }),
      ];
      const removeButtons = el.shadowRoot!.querySelectorAll('.remove-button');
      expect(removeButtons.length).toBe(2);
    });
  });

  describe('empty state', () => {
    it('should show "No bookmarks" when items is empty', () => {
      const el = getComponent();
      el.items = [];
      const emptyMsg = el.shadowRoot!.querySelector('.empty-message');
      expect(emptyMsg).not.toBeNull();
      expect(emptyMsg!.textContent).toContain('No saved entries');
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
      el.items = [createBookmarkItem()];
      const list = el.shadowRoot!.querySelector('[role="list"]');
      const emptyMsg = el.shadowRoot!.querySelector('.empty-message');
      expect(list).toBeNull();
      expect(emptyMsg).toBeNull();
    });
  });

  describe('events', () => {
    it('should emit bookmark-select when a bookmark is clicked', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'λόγος' })];
      const handler = vi.fn();
      el.addEventListener('bookmark-select', handler);

      const button = el.shadowRoot!.querySelector('.bookmark-button') as HTMLElement;
      button.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.lemma).toBe('λόγος');
    });

    it('should emit bookmark-select with the correct lemma for non-first items', () => {
      const el = getComponent();
      el.items = [
        createBookmarkItem({ id: 1, lemma: 'λόγος' }),
        createBookmarkItem({ id: 2, lemma: 'ἄνθρωπος' }),
      ];
      const handler = vi.fn();
      el.addEventListener('bookmark-select', handler);

      const buttons = el.shadowRoot!.querySelectorAll('.bookmark-button');
      (buttons[1] as HTMLElement).click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.lemma).toBe('ἄνθρωπος');
    });

    it('should emit bookmark-remove when remove button is clicked', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'λόγος' })];
      const handler = vi.fn();
      el.addEventListener('bookmark-remove', handler);

      const removeBtn = el.shadowRoot!.querySelector('.remove-button') as HTMLElement;
      removeBtn.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.lemma).toBe('λόγος');
    });

    it('should not emit bookmark-select when remove button is clicked', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'λόγος' })];
      const selectHandler = vi.fn();
      el.addEventListener('bookmark-select', selectHandler);

      const removeBtn = el.shadowRoot!.querySelector('.remove-button') as HTMLElement;
      removeBtn.click();

      expect(selectHandler).not.toHaveBeenCalled();
    });

    it('should bubble and compose the bookmark-select event', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'test' })];
      const handler = vi.fn();
      document.body.addEventListener('bookmark-select', handler);

      const button = el.shadowRoot!.querySelector('.bookmark-button') as HTMLElement;
      button.click();

      expect(handler).toHaveBeenCalledTimes(1);
      document.body.removeEventListener('bookmark-select', handler);
    });

    it('should bubble and compose the bookmark-remove event', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'test' })];
      const handler = vi.fn();
      document.body.addEventListener('bookmark-remove', handler);

      const removeBtn = el.shadowRoot!.querySelector('.remove-button') as HTMLElement;
      removeBtn.click();

      expect(handler).toHaveBeenCalledTimes(1);
      document.body.removeEventListener('bookmark-remove', handler);
    });
  });

  describe('accessibility', () => {
    it('should have aria-label on the section', () => {
      const el = getComponent();
      el.items = [createBookmarkItem()];
      const section = el.shadowRoot!.querySelector('section');
      expect(section!.getAttribute('aria-label')).toBe('Saved entries');
    });

    it('should have role="list" on the list container', () => {
      const el = getComponent();
      el.items = [createBookmarkItem()];
      const list = el.shadowRoot!.querySelector('.bookmarks-list');
      expect(list!.getAttribute('role')).toBe('list');
    });

    it('should have role="listitem" on each item', () => {
      const el = getComponent();
      el.items = [createBookmarkItem(), createBookmarkItem({ id: 2 })];
      const items = el.shadowRoot!.querySelectorAll('.bookmark-item');
      items.forEach(item => {
        expect(item.getAttribute('role')).toBe('listitem');
      });
    });

    it('should have aria-label on bookmark buttons', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'λόγος' })];
      const button = el.shadowRoot!.querySelector('.bookmark-button');
      expect(button!.getAttribute('aria-label')).toContain('λόγος');
    });

    it('should have aria-label on remove buttons', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'λόγος' })];
      const button = el.shadowRoot!.querySelector('.remove-button');
      expect(button!.getAttribute('aria-label')).toContain('Remove');
      expect(button!.getAttribute('aria-label')).toContain('λόγος');
    });

    it('should have minimum 44px tap target on buttons', () => {
      const el = getComponent();
      el.items = [createBookmarkItem()];
      const styles = el.shadowRoot!.querySelector('style')!.textContent!;
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
      expect(styles).toContain('min-width: var(--tap-target-min, 44px)');
    });
  });

  describe('re-rendering', () => {
    it('should update when items change', () => {
      const el = getComponent();
      el.items = [createBookmarkItem({ lemma: 'λόγος' })];
      expect(el.shadowRoot!.querySelector('.bookmark-lemma')!.textContent).toBe('λόγος');

      el.items = [createBookmarkItem({ lemma: 'ἄνθρωπος' })];
      expect(el.shadowRoot!.querySelector('.bookmark-lemma')!.textContent).toBe('ἄνθρωπος');
    });

    it('should switch from items to empty state', () => {
      const el = getComponent();
      el.items = [createBookmarkItem()];
      expect(el.shadowRoot!.querySelector('[role="list"]')).not.toBeNull();

      el.items = [];
      expect(el.shadowRoot!.querySelector('[role="list"]')).toBeNull();
      expect(el.shadowRoot!.querySelector('.empty-message')).not.toBeNull();
    });
  });
});

describe('BookmarksPanel removal', () => {
  const items = ['α', 'β', 'γ'].map((lemma, i) => ({ id: i + 1, lemma, timestamp: 30 - i }));

  /** A panel whose removals and undos are carried out, as the app does. */
  function setup(saved = items) {
    document.body.innerHTML = '';
    const el = document.createElement('bookmarks-panel') as BookmarksPanel;
    document.body.appendChild(el);
    el.items = saved;
    el.addEventListener('bookmark-remove', ((e: CustomEvent) => {
      el.items = el.items.filter(item => item.lemma !== e.detail.lemma);
    }) as EventListener);
    el.addEventListener('bookmark-restore', ((e: CustomEvent) => {
      el.items = [...el.items, { id: 9, ...e.detail }].sort((a, b) => b.timestamp - a.timestamp);
    }) as EventListener);
    const root = el.shadowRoot!;
    return {
      el,
      root,
      undo: () => root.querySelector<HTMLButtonElement>('.undo-button'),
      focused: () => root.activeElement?.textContent?.trim(),
      remove: (lemma: string) => {
        const button = root.querySelector<HTMLButtonElement>(`.remove-button[data-lemma="${lemma}"]`)!;
        button.focus();
        button.click();
      },
    };
  }

  it('should move focus to the row that takes its place', () => {
    const { remove, focused } = setup();
    remove('β');
    expect(focused()).toBe('γ');
    remove('γ');
    expect(focused()).toBe('α');
    remove('α');
    expect(focused()).toBe('Undo');
  });

  it('should put a word back where it was', () => {
    const { el, root, remove, undo, focused } = setup();
    remove('β');
    expect(root.querySelector('.undo')!.textContent).toContain('Removed β');
    undo()!.focus();
    undo()!.click();
    expect(el.items.map(item => item.lemma)).toEqual(['α', 'β', 'γ']);
    expect(undo()).toBeNull();
    expect(focused()).toBe('β');
  });

  it('should not offer to undo a removal made elsewhere, or once dismissed', () => {
    const { el, remove, undo } = setup();
    el.items = items.slice(1);
    expect(undo()).toBeNull();
    remove('β');
    el.dismissUndo();
    expect(undo()).toBeNull();
  });
});
