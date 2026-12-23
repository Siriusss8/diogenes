import { describe, it, expect, beforeEach, vi } from 'vitest';
import './search-results';
import { SearchResults } from './search-results';
import type { DictionaryEntry } from '@/types/index';

function createEntry(overrides: Partial<DictionaryEntry> = {}): DictionaryEntry {
  return {
    id: 1,
    lemma: 'λόγος',
    lemmaNormalized: 'λογος',
    shortDef: 'word, speech, account, reason',
    grammar: null,
    senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }],
    citations: [],
    crossRefs: [],
    source: 'lsj',
    ...overrides,
  };
}

function getComponent(): SearchResults {
  const el = document.createElement('search-results') as SearchResults;
  document.body.appendChild(el);
  return el;
}

function getListbox(el: SearchResults): HTMLElement | null {
  return el.shadowRoot!.querySelector('[role="listbox"]');
}

function getOptions(el: SearchResults): NodeListOf<Element> {
  return el.shadowRoot!.querySelectorAll('[role="option"]');
}

function getNoResults(el: SearchResults): HTMLElement | null {
  return el.shadowRoot!.querySelector('.no-results');
}

function pressKey(el: SearchResults, key: string): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

describe('SearchResults Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('search-results')).toBeDefined();
  });

  describe('rendering results', () => {
    it('should render a listbox when results are provided', () => {
      const el = getComponent();
      el.results = [createEntry()];
      const listbox = getListbox(el);
      expect(listbox).not.toBeNull();
      expect(listbox!.getAttribute('role')).toBe('listbox');
    });

    it('should render one option per result', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω', shortDef: 'to say' }),
        createEntry({ id: 3, lemma: 'λογίζομαι', shortDef: 'to reckon' }),
      ];
      const options = getOptions(el);
      expect(options.length).toBe(3);
    });

    it('should display headword in Greek font with lang="grc"', () => {
      const el = getComponent();
      el.results = [createEntry({ lemma: 'ἄνθρωπος' })];
      const headword = el.shadowRoot!.querySelector('.result-headword');
      expect(headword).not.toBeNull();
      expect(headword!.textContent).toBe('ἄνθρωπος');
      expect(headword!.getAttribute('lang')).toBe('grc');
    });

    it('should display short definition when available', () => {
      const el = getComponent();
      el.results = [createEntry({ shortDef: 'word, speech' })];
      const def = el.shadowRoot!.querySelector('.result-def');
      expect(def).not.toBeNull();
      expect(def!.textContent).toBe('word, speech');
    });

    it('should not render short definition element when shortDef is null', () => {
      const el = getComponent();
      el.results = [createEntry({ shortDef: null })];
      const def = el.shadowRoot!.querySelector('.result-def');
      expect(def).toBeNull();
    });

    it('should have role="option" on each result item', () => {
      const el = getComponent();
      el.results = [createEntry(), createEntry({ id: 2, lemma: 'λέγω' })];
      const options = getOptions(el);
      options.forEach(opt => {
        expect(opt.getAttribute('role')).toBe('option');
      });
    });

    it('should have aria-label on the listbox', () => {
      const el = getComponent();
      el.results = [createEntry()];
      const listbox = getListbox(el);
      expect(listbox!.getAttribute('aria-label')).toBeTruthy();
    });
  });

  describe('no results state', () => {
    it('should show "No results found." when results is empty and no suggestions', () => {
      const el = getComponent();
      el.results = [];
      el.suggestions = [];
      const noResults = getNoResults(el);
      expect(noResults).not.toBeNull();
      const message = el.shadowRoot!.querySelector('.no-results-message');
      expect(message!.textContent).toContain('No results found');
    });

    it('should show suggestions when available', () => {
      const el = getComponent();
      el.results = [];
      el.suggestions = ['λόγος', 'λέγω'];
      const label = el.shadowRoot!.querySelector('.suggestions-label');
      expect(label).not.toBeNull();
      expect(label!.textContent).toContain('Did you mean');
      const buttons = el.shadowRoot!.querySelectorAll('.suggestion-btn');
      expect(buttons.length).toBe(2);
    });

    it('should render suggestion buttons with lang="grc"', () => {
      const el = getComponent();
      el.results = [];
      el.suggestions = ['λόγος'];
      const btn = el.shadowRoot!.querySelector('.suggestion-btn');
      expect(btn!.getAttribute('lang')).toBe('grc');
    });

    it('should have role="status" on no-results container', () => {
      const el = getComponent();
      el.results = [];
      const noResults = getNoResults(el);
      expect(noResults!.getAttribute('role')).toBe('status');
    });

    it('should have aria-live="polite" on no-results container', () => {
      const el = getComponent();
      el.results = [];
      const noResults = getNoResults(el);
      expect(noResults!.getAttribute('aria-live')).toBe('polite');
    });

    it('should not show suggestions label when no suggestions provided', () => {
      const el = getComponent();
      el.results = [];
      el.suggestions = [];
      const label = el.shadowRoot!.querySelector('.suggestions-label');
      expect(label).toBeNull();
    });
  });

  describe('click selection', () => {
    it('should emit entry-select when a result is clicked', () => {
      const el = getComponent();
      const entry = createEntry({ id: 42, lemma: 'λόγος' });
      el.results = [entry];
      const handler = vi.fn();
      el.addEventListener('entry-select', handler);

      const item = el.shadowRoot!.querySelector('.result-item') as HTMLElement;
      item.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.entry).toEqual(entry);
    });

    it('should emit suggestion-select when a suggestion button is clicked', () => {
      const el = getComponent();
      el.results = [];
      el.suggestions = ['λόγος', 'λέγω'];
      const handler = vi.fn();
      el.addEventListener('suggestion-select', handler);

      const btn = el.shadowRoot!.querySelector('.suggestion-btn') as HTMLElement;
      btn.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.suggestion).toBe('λόγος');
    });

    it('should emit entry-select with the correct entry for non-first items', () => {
      const el = getComponent();
      const entries = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω', shortDef: 'to say' }),
      ];
      el.results = entries;
      const handler = vi.fn();
      el.addEventListener('entry-select', handler);

      const items = el.shadowRoot!.querySelectorAll('.result-item');
      (items[1] as HTMLElement).click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.entry).toEqual(entries[1]);
    });
  });

  describe('keyboard navigation', () => {
    it('should navigate down with ArrowDown', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];

      pressKey(el, 'ArrowDown');

      const options = getOptions(el);
      expect(options[0].getAttribute('aria-selected')).toBe('true');
      expect(options[0].classList.contains('active')).toBe(true);
    });

    it('should navigate up with ArrowUp', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];

      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowUp');

      const options = getOptions(el);
      expect(options[0].getAttribute('aria-selected')).toBe('true');
      expect(options[1].getAttribute('aria-selected')).toBe('false');
    });

    it('should not go below last item', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];

      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowDown'); // Should stay at index 1

      const options = getOptions(el);
      expect(options[1].getAttribute('aria-selected')).toBe('true');
    });

    it('should not go above first item', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];

      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowUp'); // Should stay at index 0

      const options = getOptions(el);
      expect(options[0].getAttribute('aria-selected')).toBe('true');
    });

    it('should emit entry-select on Enter when an item is active', () => {
      const el = getComponent();
      const entries = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];
      el.results = entries;
      const handler = vi.fn();
      el.addEventListener('entry-select', handler);

      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowDown');
      pressKey(el, 'Enter');

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.entry).toEqual(entries[1]);
    });

    it('should not emit entry-select on Enter when no item is active', () => {
      const el = getComponent();
      el.results = [createEntry()];
      const handler = vi.fn();
      el.addEventListener('entry-select', handler);

      pressKey(el, 'Enter');

      expect(handler).not.toHaveBeenCalled();
    });

    it('should do nothing on keyboard events when results are empty', () => {
      const el = getComponent();
      el.results = [];
      const handler = vi.fn();
      el.addEventListener('entry-select', handler);

      pressKey(el, 'ArrowDown');
      pressKey(el, 'Enter');

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('should have aria-selected="false" on all items initially', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];
      const options = getOptions(el);
      options.forEach(opt => {
        expect(opt.getAttribute('aria-selected')).toBe('false');
      });
    });

    it('should mark only the active item with aria-selected="true"', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
        createEntry({ id: 3, lemma: 'λογίζομαι' }),
      ];

      pressKey(el, 'ArrowDown');
      pressKey(el, 'ArrowDown');

      const options = getOptions(el);
      expect(options[0].getAttribute('aria-selected')).toBe('false');
      expect(options[1].getAttribute('aria-selected')).toBe('true');
      expect(options[2].getAttribute('aria-selected')).toBe('false');
    });

    it('should have tabindex="0" on the listbox for focus', () => {
      const el = getComponent();
      el.results = [createEntry()];
      const listbox = getListbox(el);
      expect(listbox!.getAttribute('tabindex')).toBe('0');
    });
  });

  describe('re-rendering', () => {
    it('should reset active index when results change', () => {
      const el = getComponent();
      el.results = [
        createEntry({ id: 1, lemma: 'λόγος' }),
        createEntry({ id: 2, lemma: 'λέγω' }),
      ];

      pressKey(el, 'ArrowDown');

      // Change results
      el.results = [createEntry({ id: 3, lemma: 'ἄνθρωπος' })];

      const options = getOptions(el);
      expect(options[0].getAttribute('aria-selected')).toBe('false');
    });

    it('should switch from results to no-results when results become empty', () => {
      const el = getComponent();
      el.results = [createEntry()];
      expect(getListbox(el)).not.toBeNull();

      el.results = [];
      expect(getListbox(el)).toBeNull();
      expect(getNoResults(el)).not.toBeNull();
    });

    it('should switch from no-results to results when results are set', () => {
      const el = getComponent();
      el.results = [];
      expect(getNoResults(el)).not.toBeNull();

      el.results = [createEntry()];
      expect(getNoResults(el)).toBeNull();
      expect(getListbox(el)).not.toBeNull();
    });
  });
});

describe('SearchResults before the first search', () => {
  it('should invite a search instead of reporting no results', () => {
    document.body.innerHTML = '';
    const el = document.createElement('search-results') as SearchResults;
    document.body.appendChild(el);
    const text = el.shadowRoot!.textContent!;
    expect(text).not.toContain('No results found');
    expect(el.shadowRoot!.querySelector('.search-prompt')!.textContent).toContain('λόγος');
  });
});

describe('SearchResults position', () => {
  it('should start each new list at the top', () => {
    const el = document.createElement('search-results') as SearchResults;
    document.body.appendChild(el);
    el.scrollTop = 1200;
    el.results = [];
    expect(el.scrollTop).toBe(0);
  });
});
