import { applyMark, deleteBack, insertText } from '@/lib/greek-accents';
import type { GreekMark, TextEdit } from '@/lib/greek-accents';
import { BOX_SIZING } from '@/styles/box-sizing';
import { icon } from './icons';

/**
 * `<virtual-keyboard>` Web Component
 *
 * An on-screen polytonic Greek keyboard for users without a Greek keyboard layout.
 * Inserts characters at the cursor position in a target input field.
 *
 * Events emitted:
 * - `key-press`: A virtual key was clicked (detail: { char: string })
 *
 * Properties:
 * - `visible` (boolean): controls visibility of the keyboard
 * - `targetInput` (HTMLInputElement | null): the input field to insert characters into
 *
 * Methods:
 * - `show()`: make keyboard visible
 * - `hide()`: hide keyboard
 * - `toggle()`: toggle visibility
 */
export class VirtualKeyboard extends HTMLElement {
  private _shadow: ShadowRoot;
  private _visible = false;
  private _targetInput: HTMLInputElement | null = null;

  /** All 24 Greek lowercase letters */
  static readonly GREEK_LETTERS: string[] = [
    'α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ',
    'ι', 'κ', 'λ', 'μ', 'ν', 'ξ', 'ο', 'π',
    'ρ', 'σ', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω',
  ];

  /** Sigma as written at the end of a word */
  static readonly FINAL_SIGMA = 'ς';

  /** Accents and breathings, which go on the letter before the cursor */
  static readonly MARKS: ReadonlyArray<{ mark: GreekMark; symbol: string; name: string }> = [
    { mark: 'acute', symbol: '\u00B4', name: 'Acute accent' },
    { mark: 'grave', symbol: '\u0060', name: 'Grave accent' },
    { mark: 'circumflex', symbol: '\u1FC0', name: 'Circumflex' },
    { mark: 'smooth', symbol: '\u1FBF', name: 'Smooth breathing' },
    { mark: 'rough', symbol: '\u1FFE', name: 'Rough breathing' },
    { mark: 'iota', symbol: '\u037A', name: 'Iota subscript' },
    { mark: 'diaeresis', symbol: '\u00A8', name: 'Diaeresis' },
  ];

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get visible(): boolean {
    return this._visible;
  }

  set visible(value: boolean) {
    this._visible = value;
    this.updateVisibility();
  }

  get targetInput(): HTMLInputElement | null {
    return this._targetInput;
  }

  set targetInput(value: HTMLInputElement | null) {
    this._targetInput = value;
  }

  connectedCallback(): void {
    this.render();
    this.attachListeners();
  }

  show(): void {
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
  }

  toggle(): void {
    this.visible = !this._visible;
  }

  private render(): void {
    this._shadow.innerHTML = `
      <style>${VirtualKeyboard.styles}</style>
      <div class="keyboard-container" role="toolbar" aria-label="Greek virtual keyboard">
        <button class="toggle-btn" aria-label="Toggle Greek keyboard" aria-expanded="false">
          ⌨ Greek
        </button>
        <div class="keyboard-panel hidden">
          <p class="hint">Type a vowel, then its accent.</p>
          <div class="key-grid">
            ${this.renderKeys([...VirtualKeyboard.GREEK_LETTERS.slice(0, 18), VirtualKeyboard.FINAL_SIGMA, ...VirtualKeyboard.GREEK_LETTERS.slice(18)])}
            <button class="key wide" type="button" data-action="delete" aria-label="Delete">${icon('backspace')}</button>
            ${VirtualKeyboard.MARKS.map(({ mark, symbol, name }) =>
              `<button class="key mark" type="button" data-mark="${mark}" aria-label="${name}">${symbol}</button>`
            ).join('')}
            <button class="key wide search" type="button" data-action="search">Search</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderKeys(chars: string[]): string {
    return chars.map(char =>
      `<button class="key" type="button" data-char="${char}" aria-label="Insert ${char}">${char}</button>`
    ).join('');
  }

  private attachListeners(): void {
    const toggleBtn = this._shadow.querySelector('.toggle-btn') as HTMLButtonElement;
    const panel = this._shadow.querySelector('.keyboard-panel') as HTMLElement;

    toggleBtn.addEventListener('click', () => {
      this.toggle();
    });

    // Keep focus in the input when a key is pressed with a pointer
    panel.addEventListener('mousedown', (e: MouseEvent) => e.preventDefault());

    // `click` also covers Enter and Space on a focused key
    panel.addEventListener('click', (e: MouseEvent) => {
      const { char, mark, action } = (e.target as Element).closest<HTMLElement>('.key')?.dataset ?? {};
      if (char) {
        this.editTarget((input, start, end) => insertText(input.value, start, end, char));
        this.emit('key-press', { char });
      } else if (mark) {
        this.editTarget((input, _start, end) => applyMark(input.value, end, mark as GreekMark));
        this.emit('mark-press', { mark });
      } else if (action === 'delete') {
        this.editTarget((input, start, end) => deleteBack(input.value, start, end));
        this.emit('delete-press');
      } else if (action === 'search') {
        this.emit('search-press');
      }
    });
  }

  /** Edit the target input directly, if one was given. */
  private editTarget(change: (input: HTMLInputElement, start: number, end: number) => TextEdit | null): void {
    const input = this._targetInput;
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const edit = change(input, start, input.selectionEnd ?? start);
    if (edit) {
      input.value = edit.text;
      input.setSelectionRange(edit.caret, edit.caret);
    }
    input.focus();
    // Dispatch input event so the search bar reacts
    if (edit) input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private emit(type: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  private updateVisibility(): void {
    const panel = this._shadow.querySelector('.keyboard-panel');
    const toggleBtn = this._shadow.querySelector('.toggle-btn');
    if (panel && toggleBtn) {
      if (this._visible) {
        panel.classList.remove('hidden');
        toggleBtn.setAttribute('aria-expanded', 'true');
      } else {
        panel.classList.add('hidden');
        toggleBtn.setAttribute('aria-expanded', 'false');
      }
    }
  }

  private static readonly styles = `${BOX_SIZING}
    :host {
      display: block;
      font-family: var(--font-ui, system-ui, -apple-system, sans-serif);
    }

    .keyboard-container {
      position: relative;
    }

    .toggle-btn {
      display: none;
    }

    .keyboard-panel {
      max-width: 560px;
      margin: 0 auto;
    }

    .keyboard-panel.hidden {
      display: none;
    }

    .hint {
      margin: 0 0 var(--space-2, 0.5rem);
      font-size: var(--text-xs, 0.75rem);
      color: var(--color-text-muted, #6c757d);
    }

    .key-grid {
      display: grid;
      grid-template-columns: repeat(9, 1fr);
      gap: var(--space-1, 0.25rem);
    }

    .key {
      font-family: var(--font-greek, 'Noto Serif', serif);
      font-size: var(--text-lg, 1.125rem);
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--color-border, #dee2e6);
      border-radius: var(--radius-sm, 0.25rem);
      background: var(--color-surface, #ffffff);
      color: var(--color-text, #212529);
      cursor: pointer;
      padding: 0;
      transition: background var(--transition-fast, 150ms ease),
                  border-color var(--transition-fast, 150ms ease),
                  transform 160ms var(--ease-out, ease-out);
      user-select: none;
      touch-action: manipulation;
    }

    .key.wide {
      grid-column: span 2;
    }

    /* A lone accent is small and sits above the letters, so enlarge and lower it */
    .key.mark {
      font-size: 2.25rem;
      line-height: 1;
      height: var(--tap-target-min, 44px);
      padding-top: 1.125rem;
      color: var(--color-primary, #4c6ef5);
    }

    .key.mark[data-mark="iota"] {
      padding: 0 0 0.875rem;
    }

    .key.search {
      font-family: var(--font-ui, system-ui, sans-serif);
      font-size: var(--text-sm, 0.875rem);
      font-weight: 500;
      color: var(--color-primary-text, #ffffff);
      background: var(--color-primary, #4c6ef5);
      border-color: var(--color-primary, #4c6ef5);
    }

    .key:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
    }

    /* Nine keys to a row leave less than the usual width, as on a phone's own
       keyboard, but the full height */
    @media (max-width: 600px) {
      .key {
        min-width: 0;
      }
    }

    @media (hover: hover) and (pointer: fine) {
      .key:hover {
        background: var(--color-surface-hover, #f1f3f5);
        border-color: var(--color-border-focus, #4c6ef5);
      }

      .key.search:hover {
        background: var(--color-primary-hover, #364fc7);
      }
    }

    .key:active {
      transform: scale(0.95);
      background: var(--color-bg-tertiary, #e9ecef);
    }

    @media (prefers-reduced-motion: reduce) {
      .key:active {
        transform: none;
      }
    }
  `;
}

customElements.define('virtual-keyboard', VirtualKeyboard);
