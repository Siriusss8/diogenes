// Feature: diogenes, Property 14: Virtual Keyboard Character Insertion
// Feature: diogenes, Property 15: Virtual Keyboard Dismiss Preserves Input

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import './virtual-keyboard';
import { VirtualKeyboard } from './virtual-keyboard';

// --- Generators ---

/** All characters available on the virtual keyboard */
const ALL_KEYBOARD_CHARS = [
  ...VirtualKeyboard.GREEK_LETTERS,
  ...VirtualKeyboard.DIACRITICAL_CHARS,
];

/** Generate a Greek character from the virtual keyboard's character set */
const greekCharArb = fc.constantFrom(...ALL_KEYBOARD_CHARS);

/** Generate an arbitrary input string (0-50 chars) using printable characters */
const inputStringArb = fc.string({ minLength: 0, maxLength: 50 });

/** Generate a non-empty input string (1-50 chars) */
const nonEmptyInputStringArb = fc.string({ minLength: 1, maxLength: 50 });

/**
 * Generate an input string and a valid cursor position within it (0 to length).
 */
const inputWithCursorArb = inputStringArb.chain(input =>
  fc.integer({ min: 0, max: input.length }).map(cursor => ({ input, cursor }))
);

// --- Helpers ---

function createComponent(): VirtualKeyboard {
  const el = document.createElement('virtual-keyboard') as VirtualKeyboard;
  document.body.appendChild(el);
  return el;
}

function createTargetInput(): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  document.body.appendChild(input);
  return input;
}

function clickKey(el: VirtualKeyboard, char: string): void {
  const panel = el.shadowRoot!.querySelector('.keyboard-panel') as HTMLElement;
  const key = panel.querySelector(`[data-char="${char}"]`) as HTMLButtonElement;
  key.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
}

// --- Property Tests ---

describe('Property 14: Virtual Keyboard Character Insertion', () => {
  // **Validates: Requirements 11.3**

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('clicking a virtual key inserts the character at the cursor position producing the correct result', () => {
    fc.assert(
      fc.property(
        inputWithCursorArb,
        greekCharArb,
        ({ input, cursor }, char) => {
          const el = createComponent();
          const inputEl = createTargetInput();

          inputEl.value = input;
          inputEl.setSelectionRange(cursor, cursor);
          el.targetInput = inputEl;
          el.show();

          // Click the virtual key
          clickKey(el, char);

          // Expected result: original[0..cursor] + char + original[cursor..end]
          const expected = input.slice(0, cursor) + char + input.slice(cursor);
          expect(inputEl.value).toBe(expected);

          // Clean up for next iteration
          document.body.innerHTML = '';
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('Property 15: Virtual Keyboard Dismiss Preserves Input', () => {
  // **Validates: Requirements 11.4**

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('showing then dismissing the keyboard leaves the input value unchanged', () => {
    fc.assert(
      fc.property(
        nonEmptyInputStringArb,
        (inputValue) => {
          const el = createComponent();
          const inputEl = createTargetInput();

          inputEl.value = inputValue;
          el.targetInput = inputEl;

          // Show the keyboard
          el.show();
          expect(el.visible).toBe(true);

          // Dismiss the keyboard
          el.hide();
          expect(el.visible).toBe(false);

          // Verify input value is unchanged
          expect(inputEl.value).toBe(inputValue);

          // Clean up for next iteration
          document.body.innerHTML = '';
        }
      ),
      { numRuns: 100 }
    );
  });
});
