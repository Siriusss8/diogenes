import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import './search-bar';
import { SearchBar } from './search-bar';

function getComponent(): SearchBar {
  const el = document.createElement('search-bar') as SearchBar;
  document.body.appendChild(el);
  return el;
}

function getInput(el: SearchBar): HTMLInputElement {
  return el.shadowRoot!.querySelector('#search-input') as HTMLInputElement;
}

function getListbox(el: SearchBar): HTMLElement {
  return el.shadowRoot!.querySelector('#suggestions-listbox') as HTMLElement;
}

function getLiveRegion(el: SearchBar): HTMLElement {
  return el.shadowRoot!.querySelector('#aria-live-region') as HTMLElement;
}

function typeInInput(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function pressKey(input: HTMLInputElement, key: string): void {
  input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

describe('SearchBar Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('search-bar')).toBeDefined();
  });

  describe('rendering', () => {
    it('should render an input element', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input).not.toBeNull();
      expect(input.tagName).toBe('INPUT');
      expect(input.type).toBe('text');
    });

    it('should render a listbox for suggestions', () => {
      const el = getComponent();
      const listbox = getListbox(el);
      expect(listbox).not.toBeNull();
      expect(listbox.getAttribute('role')).toBe('listbox');
    });

    it('should render an aria-live region', () => {
      const el = getComponent();
      const region = getLiveRegion(el);
      expect(region).not.toBeNull();
      expect(region.getAttribute('aria-live')).toBe('polite');
      expect(region.getAttribute('aria-atomic')).toBe('true');
    });

    it('should have placeholder text', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input.placeholder).toContain('Search');
    });
  });

  describe('ARIA attributes', () => {
    it('should have role="combobox" on input', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input.getAttribute('role')).toBe('combobox');
    });

    it('should have aria-expanded="false" initially', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input.getAttribute('aria-expanded')).toBe('false');
    });

    it('should have aria-controls pointing to listbox', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input.getAttribute('aria-controls')).toBe('suggestions-listbox');
    });

    it('should have aria-autocomplete="list"', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input.getAttribute('aria-autocomplete')).toBe('list');
    });

    it('should have aria-label on input', () => {
      const el = getComponent();
      const input = getInput(el);
      expect(input.getAttribute('aria-label')).toBeTruthy();
    });

    it('should set aria-expanded="true" when suggestions are shown', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const input = getInput(el);
      expect(input.getAttribute('aria-expanded')).toBe('true');
    });

    it('should set aria-expanded="false" when suggestions are cleared', () => {
      const el = getComponent();
      el.suggestions = ['λόγος'];
      el.suggestions = [];
      const input = getInput(el);
      expect(input.getAttribute('aria-expanded')).toBe('false');
    });

    it('should update aria-activedescendant on navigation', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const input = getInput(el);
      pressKey(input, 'ArrowDown');
      expect(input.getAttribute('aria-activedescendant')).toBe('suggestion-0');
    });
  });

  describe('debounced autocomplete', () => {
    it('should not emit autocomplete-request for less than 2 chars', () => {
      const el = getComponent();
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('autocomplete-request', handler);

      typeInInput(input, 'a');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS + 50);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should emit autocomplete-request after debounce for ≥ 2 chars', () => {
      const el = getComponent();
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('autocomplete-request', handler);

      typeInInput(input, 'lo');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS + 50);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should debounce multiple rapid inputs', () => {
      const el = getComponent();
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('autocomplete-request', handler);

      typeInInput(input, 'lo');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS / 2);
      typeInInput(input, 'log');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS / 2);
      typeInInput(input, 'logo');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS + 50);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should transliterate Latin input in autocomplete-request event', () => {
      const el = getComponent();
      const input = getInput(el);
      let detail: { query: string; raw: string } | null = null;
      el.addEventListener('autocomplete-request', ((e: CustomEvent) => {
        detail = e.detail;
      }) as EventListener);

      typeInInput(input, 'logos');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS + 50);

      expect(detail).not.toBeNull();
      expect(detail!.raw).toBe('logos');
      // 'logos' transliterates to 'λογοσ' (transliterator maps s→σ)
      expect(detail!.query).toBe('λογοσ');
    });

    it('should pass Greek input through without transliteration', () => {
      const el = getComponent();
      const input = getInput(el);
      let detail: { query: string; raw: string } | null = null;
      el.addEventListener('autocomplete-request', ((e: CustomEvent) => {
        detail = e.detail;
      }) as EventListener);

      typeInInput(input, 'λόγ');
      vi.advanceTimersByTime(SearchBar.DEBOUNCE_MS + 50);

      expect(detail).not.toBeNull();
      expect(detail!.query).toBe('λόγ');
    });
  });

  describe('suggestion dropdown', () => {
    it('should display suggestions when set', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω', 'λογίζομαι'];
      const listbox = getListbox(el);
      expect(listbox.classList.contains('hidden')).toBe(false);
      const items = listbox.querySelectorAll('[role="option"]');
      expect(items.length).toBe(3);
    });

    it('should render suggestion text correctly', () => {
      const el = getComponent();
      el.suggestions = ['λόγος'];
      const listbox = getListbox(el);
      const item = listbox.querySelector('[role="option"]');
      expect(item!.textContent).toBe('λόγος');
    });

    it('should hide dropdown when suggestions are empty', () => {
      const el = getComponent();
      el.suggestions = ['λόγος'];
      el.suggestions = [];
      const listbox = getListbox(el);
      expect(listbox.classList.contains('hidden')).toBe(true);
    });

    it('should have role="option" on each suggestion item', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const listbox = getListbox(el);
      const items = listbox.querySelectorAll('[role="option"]');
      expect(items.length).toBe(2);
    });

    it('should have lang="grc" on suggestion items', () => {
      const el = getComponent();
      el.suggestions = ['λόγος'];
      const listbox = getListbox(el);
      const item = listbox.querySelector('[role="option"]');
      expect(item!.getAttribute('lang')).toBe('grc');
    });
  });

  describe('aria-live announcements', () => {
    it('should announce suggestion count when suggestions are set', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω', 'λογίζομαι'];
      const region = getLiveRegion(el);
      expect(region.textContent).toBe('3 suggestions available');
    });

    it('should announce singular form for 1 suggestion', () => {
      const el = getComponent();
      el.suggestions = ['λόγος'];
      const region = getLiveRegion(el);
      expect(region.textContent).toBe('1 suggestion available');
    });

    it('should clear announcement when suggestions are empty', () => {
      const el = getComponent();
      el.suggestions = ['λόγος'];
      el.suggestions = [];
      const region = getLiveRegion(el);
      expect(region.textContent).toBe('');
    });
  });

  describe('keyboard navigation', () => {
    it('should navigate down through suggestions with ArrowDown', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω', 'λογίζομαι'];
      const input = getInput(el);

      pressKey(input, 'ArrowDown');
      const listbox = getListbox(el);
      const items = listbox.querySelectorAll('[role="option"]');
      expect(items[0].getAttribute('aria-selected')).toBe('true');
      expect(items[0].classList.contains('active')).toBe(true);
    });

    it('should navigate up through suggestions with ArrowUp', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω', 'λογίζομαι'];
      const input = getInput(el);

      pressKey(input, 'ArrowDown');
      pressKey(input, 'ArrowDown');
      pressKey(input, 'ArrowUp');

      const listbox = getListbox(el);
      const items = listbox.querySelectorAll('[role="option"]');
      expect(items[0].getAttribute('aria-selected')).toBe('true');
    });

    it('should not go below last suggestion', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const input = getInput(el);

      pressKey(input, 'ArrowDown');
      pressKey(input, 'ArrowDown');
      pressKey(input, 'ArrowDown'); // Should stay at index 1

      const listbox = getListbox(el);
      const items = listbox.querySelectorAll('[role="option"]');
      expect(items[1].getAttribute('aria-selected')).toBe('true');
    });

    it('should close dropdown on Escape', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const input = getInput(el);

      pressKey(input, 'Escape');

      const listbox = getListbox(el);
      expect(listbox.classList.contains('hidden')).toBe(true);
      expect(input.getAttribute('aria-expanded')).toBe('false');
    });

    it('should select active suggestion on Enter', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('suggestion-select', handler);

      pressKey(input, 'ArrowDown');
      pressKey(input, 'Enter');

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.suggestion).toBe('λόγος');
      expect(input.value).toBe('λόγος');
    });

    it('should close dropdown after selecting a suggestion', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const input = getInput(el);

      pressKey(input, 'ArrowDown');
      pressKey(input, 'Enter');

      const listbox = getListbox(el);
      expect(listbox.classList.contains('hidden')).toBe(true);
    });
  });

  describe('search submission', () => {
    it('should emit search-submit on Enter when no suggestion is active', () => {
      const el = getComponent();
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('search-submit', handler);

      typeInInput(input, 'logos');
      pressKey(input, 'Enter');

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.raw).toBe('logos');
      expect(handler.mock.calls[0][0].detail.query).toBe('λογοσ');
    });

    it('should not emit search-submit for empty input', () => {
      const el = getComponent();
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('search-submit', handler);

      typeInInput(input, '');
      pressKey(input, 'Enter');

      expect(handler).not.toHaveBeenCalled();
    });

    it('should not emit search-submit for whitespace-only input', () => {
      const el = getComponent();
      const input = getInput(el);
      const handler = vi.fn();
      el.addEventListener('search-submit', handler);

      typeInInput(input, '   ');
      pressKey(input, 'Enter');

      expect(handler).not.toHaveBeenCalled();
    });

    it('should pass Greek input through in search-submit', () => {
      const el = getComponent();
      const input = getInput(el);
      let detail: { query: string; raw: string } | null = null;
      el.addEventListener('search-submit', ((e: CustomEvent) => {
        detail = e.detail;
      }) as EventListener);

      typeInInput(input, 'λόγος');
      pressKey(input, 'Enter');

      expect(detail!.query).toBe('λόγος');
      expect(detail!.raw).toBe('λόγος');
    });
  });

  describe('suggestion click', () => {
    it('should emit suggestion-select when a suggestion is clicked', () => {
      const el = getComponent();
      el.suggestions = ['λόγος', 'λέγω'];
      const handler = vi.fn();
      el.addEventListener('suggestion-select', handler);

      const listbox = getListbox(el);
      const item = listbox.querySelector('[role="option"]') as HTMLElement;
      item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.suggestion).toBe('λόγος');
    });
  });
});

describe('SearchBar keeps suggestions out of the way', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  function typeInto(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('should not request autocomplete once the search is submitted', () => {
    const el = getComponent();
    const input = getInput(el);
    const request = vi.fn();
    el.addEventListener('autocomplete-request', request);
    typeInto(input, 'λογ');
    pressKey(input, 'Enter');
    vi.advanceTimersByTime(1000);
    expect(request).not.toHaveBeenCalled();
  });

  it.each(['Enter', 'Escape'])('should cancel suggestions still on their way on %s', (key) => {
    const el = getComponent();
    const input = getInput(el);
    const cancel = vi.fn();
    typeInto(input, 'λογ');
    vi.advanceTimersByTime(300);
    el.addEventListener('autocomplete-cancel', cancel);
    pressKey(input, key);
    expect(cancel).toHaveBeenCalled();
  });

  it('should still autocomplete when an on-screen key briefly takes focus', () => {
    const el = getComponent();
    const input = getInput(el);
    const request = vi.fn();
    el.addEventListener('autocomplete-request', request);
    input.value = 'λο';
    input.focus();
    input.blur();
    el.insertChar('γ');
    vi.advanceTimersByTime(1000);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('should scroll the highlighted suggestion into view, keeping its element', () => {
    const scrolled: Array<[Element, unknown]> = [];
    Element.prototype.scrollIntoView = function (this: Element, arg?: unknown) { scrolled.push([this, arg]); };
    const el = getComponent();
    el.suggestions = ['λόγος', 'λέγω'];
    const items = [...getListbox(el).querySelectorAll('[role="option"]')];
    pressKey(getInput(el), 'ArrowDown');
    pressKey(getInput(el), 'ArrowDown');
    expect(scrolled).toEqual([[items[0], { block: 'nearest' }], [items[1], { block: 'nearest' }]]);
    expect(items.map(i => i.getAttribute('aria-selected'))).toEqual(['false', 'true']);
  });

  it('should show a value set by the app without asking for suggestions', () => {
    const el = getComponent();
    const request = vi.fn();
    el.addEventListener('autocomplete-request', request);
    el.suggestions = ['λέγω'];
    el.value = 'λόγος';
    vi.advanceTimersByTime(1000);
    expect(getInput(el).value).toBe('λόγος');
    expect(getListbox(el).classList.contains('hidden')).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('SearchBar edits from the on-screen keyboard', () => {
  function setup(value: string, caret = value.length) {
    document.body.innerHTML = '';
    const el = document.createElement('search-bar') as SearchBar;
    document.body.appendChild(el);
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = value;
    input.setSelectionRange(caret, caret);
    return { el, input };
  }

  it('should accent and delete the letter before the cursor', () => {
    const { el, input } = setup('λογος', 2);
    el.applyMark('acute');
    expect([input.value, input.selectionStart]).toEqual(['λόγος', 2]);
    el.deleteBack();
    expect([input.value, input.selectionStart]).toEqual(['λγος', 1]);
  });

  it('should search for the text as typed', () => {
    const { el } = setup('λόγος');
    const onSubmit = vi.fn();
    el.addEventListener('search-submit', onSubmit);
    el.submit();
    expect(onSubmit.mock.calls[0][0].detail.query).toBe('λόγος');
  });

  it("should keep the device's keyboard closed only while the Greek one is open", () => {
    const { el, input } = setup('');
    el.onScreenKeyboard = true;
    expect(input.getAttribute('inputmode')).toBe('none');
    el.onScreenKeyboard = false;
    expect(input.hasAttribute('inputmode')).toBe(false);
  });
});
