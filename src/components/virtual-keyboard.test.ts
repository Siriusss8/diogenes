import { describe, it, expect, beforeEach, vi } from 'vitest';
import './virtual-keyboard';
import { VirtualKeyboard } from './virtual-keyboard';

function getComponent(): VirtualKeyboard {
  const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
  document.body.appendChild(el);
  return el;
}

function getToggleBtn(el: VirtualKeyboard): HTMLButtonElement {
  return el.shadowRoot!.querySelector('.toggle-btn') as HTMLButtonElement;
}

function getPanel(el: VirtualKeyboard): HTMLElement {
  return el.shadowRoot!.querySelector('.keyboard-panel') as HTMLElement;
}

function getKeys(el: VirtualKeyboard): NodeListOf<HTMLButtonElement> {
  return el.shadowRoot!.querySelectorAll('.key') as NodeListOf<HTMLButtonElement>;
}

function getContainer(el: VirtualKeyboard): HTMLElement {
  return el.shadowRoot!.querySelector('.keyboard-container') as HTMLElement;
}

function createTargetInput(): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  document.body.appendChild(input);
  return input;
}

describe('VirtualKeyboard Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('virtual-keyboard')).toBeDefined();
  });

  describe('rendering', () => {
    it('should render all 24 Greek lowercase letters', () => {
      const el = getComponent();
      const keys = getKeys(el);
      const keyChars = Array.from(keys).map(k => k.dataset.char);

      for (const letter of VirtualKeyboard.GREEK_LETTERS) {
        expect(keyChars).toContain(letter);
      }
    });

    it('should render final sigma, a key for each accent, and delete and search', () => {
      const el = getComponent();
      const keys = Array.from(getKeys(el));
      expect(keys.map(k => k.dataset.char)).toContain('ς');
      expect(keys.map(k => k.dataset.mark).filter(Boolean)).toEqual(VirtualKeyboard.MARKS.map(m => m.mark));
      expect(keys.map(k => k.dataset.action).filter(Boolean)).toEqual(['delete', 'search']);
    });

    it('should render a toggle button', () => {
      const el = getComponent();
      const btn = getToggleBtn(el);
      expect(btn).not.toBeNull();
      expect(btn.tagName).toBe('BUTTON');
    });

    it('should display key characters as button text', () => {
      const el = getComponent();
      const keys = getKeys(el);
      const firstKey = keys[0];
      expect(firstKey.textContent).toBe('α');
    });
  });

  describe('show/hide toggle', () => {
    it('should be hidden by default', () => {
      const el = getComponent();
      const panel = getPanel(el);
      expect(panel.classList.contains('hidden')).toBe(true);
      expect(el.visible).toBe(false);
    });

    it('should show keyboard when show() is called', () => {
      const el = getComponent();
      el.show();
      const panel = getPanel(el);
      expect(panel.classList.contains('hidden')).toBe(false);
      expect(el.visible).toBe(true);
    });

    it('should hide keyboard when hide() is called', () => {
      const el = getComponent();
      el.show();
      el.hide();
      const panel = getPanel(el);
      expect(panel.classList.contains('hidden')).toBe(true);
      expect(el.visible).toBe(false);
    });

    it('should toggle visibility with toggle()', () => {
      const el = getComponent();
      el.toggle();
      expect(el.visible).toBe(true);
      el.toggle();
      expect(el.visible).toBe(false);
    });

    it('should toggle when toggle button is clicked', () => {
      const el = getComponent();
      const btn = getToggleBtn(el);
      btn.click();
      expect(el.visible).toBe(true);
      btn.click();
      expect(el.visible).toBe(false);
    });

    it('should not lose search input when toggling', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'λόγος';
      el.targetInput = input;

      el.show();
      expect(input.value).toBe('λόγος');

      el.hide();
      expect(input.value).toBe('λόγος');
    });

    it('should set visible property directly', () => {
      const el = getComponent();
      el.visible = true;
      const panel = getPanel(el);
      expect(panel.classList.contains('hidden')).toBe(false);
      el.visible = false;
      expect(panel.classList.contains('hidden')).toBe(true);
    });
  });

  describe('character insertion', () => {
    it('should insert character at cursor position', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'test';
      input.setSelectionRange(2, 2); // cursor between 't' and 's'
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.click();

      expect(input.value).toBe('teαst');
    });

    it('should insert character at the beginning', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'test';
      input.setSelectionRange(0, 0);
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const betaKey = panel.querySelector('[data-char="β"]') as HTMLButtonElement;
      betaKey.click();

      expect(input.value).toBe('βtest');
    });

    it('should insert character at the end', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'test';
      input.setSelectionRange(4, 4);
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const gammaKey = panel.querySelector('[data-char="γ"]') as HTMLButtonElement;
      gammaKey.click();

      expect(input.value).toBe('testγ');
    });

    it('should replace selected text with character', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'hello';
      input.setSelectionRange(1, 4); // select 'ell'
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const deltaKey = panel.querySelector('[data-char="δ"]') as HTMLButtonElement;
      deltaKey.click();

      expect(input.value).toBe('hδo');
    });

    it('should insert into empty input', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = '';
      input.setSelectionRange(0, 0);
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const omegaKey = panel.querySelector('[data-char="ω"]') as HTMLButtonElement;
      omegaKey.click();

      expect(input.value).toBe('ω');
    });

    it('should move cursor after inserted character', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'ab';
      input.setSelectionRange(1, 1);
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const etaKey = panel.querySelector('[data-char="η"]') as HTMLButtonElement;
      etaKey.click();

      expect(input.selectionStart).toBe(2);
      expect(input.selectionEnd).toBe(2);
    });

    it('should restore focus to input after key click', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = '';
      el.targetInput = input;
      el.show();

      const focusSpy = vi.spyOn(input, 'focus');
      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.click();

      expect(focusSpy).toHaveBeenCalled();
    });

    it('should work without a target input (no error thrown)', () => {
      const el = getComponent();
      el.targetInput = null;
      el.show();

      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;

      expect(() => {
        alphaKey.click();
      }).not.toThrow();
    });
  });

  describe('event emission', () => {
    it('should emit key-press event when a key is clicked', () => {
      const el = getComponent();
      const input = createTargetInput();
      el.targetInput = input;
      el.show();

      const handler = vi.fn();
      el.addEventListener('key-press', handler);

      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.char).toBe('α');
    });

    it('should put an accent on the letter before the cursor', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = 'λογος';
      input.setSelectionRange(2, 2);
      el.targetInput = input;

      const handler = vi.fn();
      el.addEventListener('mark-press', handler);
      getPanel(el).querySelector<HTMLButtonElement>('[data-mark="acute"]')!.click();

      expect(input.value).toBe('λόγος');
      expect(input.selectionStart).toBe(2);
      expect(handler.mock.calls[0][0].detail.mark).toBe('acute');
    });

    it('should emit delete and search presses', () => {
      const el = getComponent();
      const pressed: string[] = [];
      for (const type of ['delete-press', 'search-press']) el.addEventListener(type, () => pressed.push(type));
      for (const action of ['delete', 'search']) {
        getPanel(el).querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click();
      }
      expect(pressed).toEqual(['delete-press', 'search-press']);
    });

    it('should not type on mousedown alone, so a click types only once', () => {
      const el = getComponent();
      const handler = vi.fn();
      el.addEventListener('key-press', handler);
      const key = getPanel(el).querySelector<HTMLButtonElement>('[data-char="α"]')!;
      key.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      expect(handler).not.toHaveBeenCalled();
      key.click();
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should emit key-press even without target input', () => {
      const el = getComponent();
      el.targetInput = null;
      el.show();

      const handler = vi.fn();
      el.addEventListener('key-press', handler);

      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail.char).toBe('α');
    });

    it('should emit key-press with bubbles and composed', () => {
      const el = getComponent();
      el.show();

      let event: CustomEvent | null = null;
      el.addEventListener('key-press', ((e: CustomEvent) => {
        event = e;
      }) as EventListener);

      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.click();

      expect(event).not.toBeNull();
      expect(event!.bubbles).toBe(true);
      expect(event!.composed).toBe(true);
    });
  });

  describe('physical keyboard passthrough', () => {
    it('should not prevent physical keyboard input when visible', () => {
      const el = getComponent();
      const input = createTargetInput();
      el.targetInput = input;
      el.show();

      // Simulate physical keyboard typing
      input.focus();
      input.value = 'hello';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      expect(input.value).toBe('hello');
    });

    it('should not intercept keydown events on the target input', () => {
      const el = getComponent();
      const input = createTargetInput();
      el.targetInput = input;
      el.show();

      const handler = vi.fn();
      input.addEventListener('keydown', handler);

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should allow typing after virtual key insertion', () => {
      const el = getComponent();
      const input = createTargetInput();
      input.value = '';
      input.setSelectionRange(0, 0);
      el.targetInput = input;
      el.show();

      // Click virtual key
      const panel = getPanel(el);
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.click();

      // Then type physically
      input.value = 'αtest';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      expect(input.value).toBe('αtest');
    });
  });

  describe('accessibility', () => {
    it('should have role="toolbar" on the container', () => {
      const el = getComponent();
      const container = getContainer(el);
      expect(container.getAttribute('role')).toBe('toolbar');
    });

    it('should have aria-label="Greek virtual keyboard" on the container', () => {
      const el = getComponent();
      const container = getContainer(el);
      expect(container.getAttribute('aria-label')).toBe('Greek virtual keyboard');
    });

    it('should have aria-label on each key button', () => {
      const el = getComponent();
      const keys = getKeys(el);
      keys.forEach(key => {
        expect(key.getAttribute('aria-label') ?? key.textContent).toBeTruthy();
        if (key.dataset.char) expect(key.getAttribute('aria-label')).toBe(`Insert ${key.dataset.char}`);
      });
    });

    it('should have aria-expanded on toggle button', () => {
      const el = getComponent();
      const btn = getToggleBtn(el);
      expect(btn.getAttribute('aria-expanded')).toBe('false');
    });

    it('should update aria-expanded when keyboard is shown', () => {
      const el = getComponent();
      el.show();
      const btn = getToggleBtn(el);
      expect(btn.getAttribute('aria-expanded')).toBe('true');
    });

    it('should update aria-expanded when keyboard is hidden', () => {
      const el = getComponent();
      el.show();
      el.hide();
      const btn = getToggleBtn(el);
      expect(btn.getAttribute('aria-expanded')).toBe('false');
    });

    it('should have aria-label on toggle button', () => {
      const el = getComponent();
      const btn = getToggleBtn(el);
      expect(btn.getAttribute('aria-label')).toBe('Toggle Greek keyboard');
    });

    it('should use mousedown preventDefault to avoid stealing focus', () => {
      const el = getComponent();
      const input = createTargetInput();
      el.targetInput = input;
      el.show();

      const panel = getPanel(el);
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      const alphaKey = panel.querySelector('[data-char="α"]') as HTMLButtonElement;
      alphaKey.dispatchEvent(event);

      // The event should be prevented (defaultPrevented)
      expect(event.defaultPrevented).toBe(true);
    });
  });
});
