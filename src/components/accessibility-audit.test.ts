/**
 * Accessibility Audit Test
 *
 * Verifies that all interactive components have proper ARIA attributes,
 * logical tab order, and minimum tap target sizes.
 *
 * Requirements: 8.1, 8.2, 8.3, 7.5
 */
import { describe, it, expect, beforeEach } from 'vitest';
import './search-bar';
import './search-results';
import './dict-entry';
import './morph-results';
import './virtual-keyboard';
import './bookmarks-panel';
import './history-panel';
import './app-shell';
import type { DictionaryEntry, MorphAnalysis, BookmarkItem, HistoryItem } from '@/types/index';
import { SearchBar } from './search-bar';
import { SearchResults } from './search-results';
import { DictEntry } from './dict-entry';
import { MorphResults } from './morph-results';
import { VirtualKeyboard } from './virtual-keyboard';
import { BookmarksPanel } from './bookmarks-panel';
import { HistoryPanel } from './history-panel';

const TAP_TARGET_MIN = 44;

function getShadow(el: HTMLElement): ShadowRoot {
  return el.shadowRoot!;
}

describe('Accessibility Audit', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('SearchBar', () => {
    it('has combobox role with proper ARIA attributes', () => {
      const el = document.createElement('search-bar') as SearchBar;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const input = shadow.querySelector('#search-input') as HTMLInputElement;
      expect(input).not.toBeNull();
      expect(input.getAttribute('role')).toBe('combobox');
      expect(input.getAttribute('aria-expanded')).toBe('false');
      expect(input.getAttribute('aria-controls')).toBe('suggestions-listbox');
      expect(input.getAttribute('aria-autocomplete')).toBe('list');
      expect(input.getAttribute('aria-label')).toBe('Search Greek dictionary');
    });

    it('has listbox for suggestions with proper role', () => {
      const el = document.createElement('search-bar') as SearchBar;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const listbox = shadow.querySelector('#suggestions-listbox');
      expect(listbox).not.toBeNull();
      expect(listbox!.getAttribute('role')).toBe('listbox');
      expect(listbox!.getAttribute('aria-label')).toBe('Autocomplete suggestions');
    });

    it('has aria-live region for announcing suggestion count', () => {
      const el = document.createElement('search-bar') as SearchBar;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const liveRegion = shadow.querySelector('#aria-live-region');
      expect(liveRegion).not.toBeNull();
      expect(liveRegion!.getAttribute('aria-live')).toBe('polite');
      expect(liveRegion!.getAttribute('aria-atomic')).toBe('true');
    });

    it('updates aria-expanded when suggestions are set', () => {
      const el = document.createElement('search-bar') as SearchBar;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      el.suggestions = ['λόγος', 'λέγω'];
      const input = shadow.querySelector('#search-input') as HTMLInputElement;
      expect(input.getAttribute('aria-expanded')).toBe('true');
    });

    it('input meets minimum tap target size', () => {
      const el = document.createElement('search-bar') as SearchBar;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const input = shadow.querySelector('#search-input') as HTMLInputElement;
      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('SearchResults', () => {
    const mockEntry: DictionaryEntry = {
      id: 1,
      lemma: 'λόγος',
      lemmaNormalized: 'λογος',
      shortDef: 'word, speech',
      senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }],
      citations: [],
      crossRefs: [],
      source: 'lsj',
    };

    it('has listbox role with aria-label', () => {
      const el = document.createElement('search-results') as SearchResults;
      document.body.appendChild(el);
      el.results = [mockEntry];
      const shadow = getShadow(el);

      const listbox = shadow.querySelector('[role="listbox"]');
      expect(listbox).not.toBeNull();
      expect(listbox!.getAttribute('aria-label')).toBe('Search results');
    });

    it('result items have option role with aria-selected', () => {
      const el = document.createElement('search-results') as SearchResults;
      document.body.appendChild(el);
      el.results = [mockEntry];
      const shadow = getShadow(el);

      const options = shadow.querySelectorAll('[role="option"]');
      expect(options.length).toBe(1);
      expect(options[0].getAttribute('aria-selected')).toBe('false');
    });

    it('no-results state uses role="status" with aria-live', () => {
      const el = document.createElement('search-results') as SearchResults;
      document.body.appendChild(el);
      el.results = [];
      const shadow = getShadow(el);

      const status = shadow.querySelector('[role="status"]');
      expect(status).not.toBeNull();
      expect(status!.getAttribute('aria-live')).toBe('polite');
    });

    it('suggestion buttons meet minimum tap target size', () => {
      const el = document.createElement('search-results') as SearchResults;
      document.body.appendChild(el);
      el.suggestions = ['λόγος'];
      el.results = [];
      const shadow = getShadow(el);

      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
      expect(styles).toContain('min-width: var(--tap-target-min, 44px)');
    });
  });

  describe('DictEntry', () => {
    const mockEntry: DictionaryEntry = {
      id: 1,
      lemma: 'λόγος',
      lemmaNormalized: 'λογος',
      shortDef: 'word, speech',
      senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }],
      citations: [],
      crossRefs: ['λέγω'],
      source: 'lsj',
    };

    it('article has role and aria-label with headword', () => {
      const el = document.createElement('dict-entry') as DictEntry;
      document.body.appendChild(el);
      el.entry = mockEntry;
      const shadow = getShadow(el);

      const article = shadow.querySelector('article');
      expect(article).not.toBeNull();
      expect(article!.getAttribute('role')).toBe('article');
      expect(article!.getAttribute('aria-label')).toContain('λόγος');
    });

    it('senses section has aria-label', () => {
      const el = document.createElement('dict-entry') as DictEntry;
      document.body.appendChild(el);
      el.entry = mockEntry;
      const shadow = getShadow(el);

      const senses = shadow.querySelector('.senses');
      expect(senses).not.toBeNull();
      expect(senses!.getAttribute('aria-label')).toBe('Senses');
    });

    it('cross-references nav has aria-label', () => {
      const el = document.createElement('dict-entry') as DictEntry;
      document.body.appendChild(el);
      el.entry = mockEntry;
      const shadow = getShadow(el);

      const nav = shadow.querySelector('nav.cross-refs');
      expect(nav).not.toBeNull();
      expect(nav!.getAttribute('aria-label')).toBe('Cross-references');
    });

    it('headword is in reading order before short definition', () => {
      const el = document.createElement('dict-entry') as DictEntry;
      document.body.appendChild(el);
      el.entry = mockEntry;
      const shadow = getShadow(el);

      const headword = shadow.querySelector('.headword');
      const shortDef = shadow.querySelector('.short-def');
      expect(headword).not.toBeNull();
      expect(shortDef).not.toBeNull();

      // headword should come before short-def in DOM order
      const position = headword!.compareDocumentPosition(shortDef!);
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('source badge has aria-label', () => {
      const el = document.createElement('dict-entry') as DictEntry;
      document.body.appendChild(el);
      el.entry = mockEntry;
      const shadow = getShadow(el);

      const badge = shadow.querySelector('.source-badge');
      expect(badge).not.toBeNull();
      expect(badge!.getAttribute('aria-label')).toContain('Source');
    });

    it('cross-ref links meet minimum tap target size', () => {
      const el = document.createElement('dict-entry') as DictEntry;
      document.body.appendChild(el);
      el.entry = mockEntry;
      const shadow = getShadow(el);

      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('.cross-ref-link');
      expect(styles).toContain('min-width: var(--tap-target-min, 44px)');
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('MorphResults', () => {
    const mockAnalyses: MorphAnalysis[] = [
      {
        form: 'λόγων',
        lemma: 'λόγος',
        partOfSpeech: 'noun',
        parsing: { case: 'genitive', number: 'plural', gender: 'masculine' },
      },
    ];

    it('has region role with aria-label when results present', () => {
      const el = document.createElement('morph-results') as MorphResults;
      document.body.appendChild(el);
      el.analyses = mockAnalyses;
      const shadow = getShadow(el);

      const region = shadow.querySelector('[role="region"]');
      expect(region).not.toBeNull();
      expect(region!.getAttribute('aria-label')).toBe('Morphological analysis results');
    });

    it('empty state has role="status" with aria-live', () => {
      const el = document.createElement('morph-results') as MorphResults;
      document.body.appendChild(el);
      el.analyses = [];
      const shadow = getShadow(el);

      const status = shadow.querySelector('[role="status"]');
      expect(status).not.toBeNull();
      expect(status!.getAttribute('aria-live')).toBe('polite');
    });

    it('lemma groups have aria-labelledby', () => {
      const el = document.createElement('morph-results') as MorphResults;
      document.body.appendChild(el);
      el.analyses = mockAnalyses;
      const shadow = getShadow(el);

      const group = shadow.querySelector('.lemma-group');
      expect(group).not.toBeNull();
      expect(group!.getAttribute('aria-labelledby')).toBe('lemma-heading-0');
    });

    it('lemma buttons have aria-label and meet tap target size', () => {
      const el = document.createElement('morph-results') as MorphResults;
      document.body.appendChild(el);
      el.analyses = mockAnalyses;
      const shadow = getShadow(el);

      const button = shadow.querySelector('.lemma-button');
      expect(button).not.toBeNull();
      expect(button!.getAttribute('aria-label')).toContain('Look up');

      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('.lemma-button');
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('VirtualKeyboard', () => {
    it('has toolbar role with aria-label', () => {
      const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const toolbar = shadow.querySelector('[role="toolbar"]');
      expect(toolbar).not.toBeNull();
      expect(toolbar!.getAttribute('aria-label')).toBe('Greek virtual keyboard');
    });

    it('toggle button has aria-expanded and aria-label', () => {
      const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const toggle = shadow.querySelector('.toggle-btn');
      expect(toggle).not.toBeNull();
      expect(toggle!.getAttribute('aria-label')).toBe('Toggle Greek keyboard');
      expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    });

    it('toggle button updates aria-expanded when shown', () => {
      const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
      document.body.appendChild(el);
      el.show();
      const shadow = getShadow(el);

      const toggle = shadow.querySelector('.toggle-btn');
      expect(toggle!.getAttribute('aria-expanded')).toBe('true');
    });

    it('individual keys have aria-label', () => {
      const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const keys = shadow.querySelectorAll('.key');
      expect(keys.length).toBeGreaterThan(0);
      keys.forEach(key => {
        expect(key.getAttribute('aria-label')).toMatch(/^Insert .+$/);
      });
    });

    it('keys meet minimum tap target size', () => {
      const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('.key');
      expect(styles).toContain('min-width: var(--tap-target-min, 44px)');
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('BookmarksPanel', () => {
    const mockItems: BookmarkItem[] = [
      { id: 1, lemma: 'λόγος', timestamp: Date.now() },
    ];

    it('section has aria-label', () => {
      const el = document.createElement('bookmarks-panel') as BookmarksPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const section = shadow.querySelector('section');
      expect(section).not.toBeNull();
      expect(section!.getAttribute('aria-label')).toBe('Bookmarks');
    });

    it('bookmark buttons have aria-label', () => {
      const el = document.createElement('bookmarks-panel') as BookmarksPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const btn = shadow.querySelector('.bookmark-button');
      expect(btn).not.toBeNull();
      expect(btn!.getAttribute('aria-label')).toContain('View entry for');
    });

    it('remove buttons have aria-label', () => {
      const el = document.createElement('bookmarks-panel') as BookmarksPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const btn = shadow.querySelector('.remove-button');
      expect(btn).not.toBeNull();
      expect(btn!.getAttribute('aria-label')).toContain('Remove bookmark for');
    });

    it('empty state uses role="status"', () => {
      const el = document.createElement('bookmarks-panel') as BookmarksPanel;
      document.body.appendChild(el);
      el.items = [];
      const shadow = getShadow(el);

      const status = shadow.querySelector('[role="status"]');
      expect(status).not.toBeNull();
    });

    it('unavailable state uses role="alert"', () => {
      const el = document.createElement('bookmarks-panel') as BookmarksPanel;
      document.body.appendChild(el);
      el.storageAvailable = false;
      const shadow = getShadow(el);

      const alert = shadow.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
    });

    it('buttons meet minimum tap target size', () => {
      const el = document.createElement('bookmarks-panel') as BookmarksPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('HistoryPanel', () => {
    const mockItems: HistoryItem[] = [
      { id: 1, query: 'λόγος', timestamp: Date.now() },
    ];

    it('section has aria-label', () => {
      const el = document.createElement('history-panel') as HistoryPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const section = shadow.querySelector('section');
      expect(section).not.toBeNull();
      expect(section!.getAttribute('aria-label')).toBe('Search history');
    });

    it('history buttons have aria-label', () => {
      const el = document.createElement('history-panel') as HistoryPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const btn = shadow.querySelector('.history-button');
      expect(btn).not.toBeNull();
      expect(btn!.getAttribute('aria-label')).toContain('Search for');
    });

    it('empty state uses role="status"', () => {
      const el = document.createElement('history-panel') as HistoryPanel;
      document.body.appendChild(el);
      el.items = [];
      const shadow = getShadow(el);

      const status = shadow.querySelector('[role="status"]');
      expect(status).not.toBeNull();
    });

    it('buttons meet minimum tap target size', () => {
      const el = document.createElement('history-panel') as HistoryPanel;
      document.body.appendChild(el);
      el.items = mockItems;
      const shadow = getShadow(el);

      const styles = shadow.querySelector('style')!.textContent!;
      expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
    });
  });

  describe('AppShell', () => {
    it('results panel section has aria-label', () => {
      const el = document.createElement('app-shell');
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const resultsSection = shadow.querySelector('.results-panel');
      expect(resultsSection).not.toBeNull();
      expect(resultsSection!.getAttribute('aria-label')).toBe('Search results');
    });

    it('entry panel section has aria-label', () => {
      const el = document.createElement('app-shell');
      document.body.appendChild(el);
      const shadow = getShadow(el);

      const entrySection = shadow.querySelector('.entry-panel');
      expect(entrySection).not.toBeNull();
      expect(entrySection!.getAttribute('aria-label')).toBe('Dictionary entry');
    });
  });

  describe('Tab Order (no tabindex > 0)', () => {
    it('no component uses tabindex greater than 0', () => {
      // Create all components
      const components = [
        document.createElement('search-bar'),
        document.createElement('search-results'),
        document.createElement('dict-entry'),
        document.createElement('morph-results'),
        document.createElement('virtual-keyboard'),
        document.createElement('bookmarks-panel'),
        document.createElement('history-panel'),
        document.createElement('app-shell'),
      ];

      components.forEach(el => document.body.appendChild(el));

      components.forEach(el => {
        const shadow = getShadow(el);
        if (shadow) {
          const allElements = shadow.querySelectorAll('[tabindex]');
          allElements.forEach(tabEl => {
            const tabindex = parseInt(tabEl.getAttribute('tabindex')!, 10);
            expect(tabindex).toBeLessThanOrEqual(0);
          });
        }
      });
    });
  });
});
