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

  /** Common vowels with diacritics */
  static readonly DIACRITICAL_CHARS: string[] = [
    'ά', 'ὰ', 'ᾶ', 'ἀ', 'ἁ', 'ἄ', 'ἅ', 'ἂ', 'ἃ',
    'έ', 'ὲ', 'ἐ', 'ἑ', 'ἔ', 'ἕ',
    'ή', 'ὴ', 'ῆ', 'ἠ', 'ἡ', 'ἤ', 'ἥ', 'ἢ', 'ἣ',
    'ί', 'ὶ', 'ῖ', 'ἰ', 'ἱ', 'ἴ', 'ἵ',
    'ό', 'ὸ', 'ὀ', 'ὁ', 'ὄ', 'ὅ',
    'ύ', 'ὺ', 'ῦ', 'ὐ', 'ὑ', 'ὔ', 'ὕ',
    'ώ', 'ὼ', 'ῶ', 'ὠ', 'ὡ', 'ὤ', 'ὥ', 'ὢ', 'ὣ',
    'ς',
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
          <div class="key-section">
            <div class="section-label">Letters</div>
            <div class="key-row">
              ${this.renderKeys(VirtualKeyboard.GREEK_LETTERS)}
            </div>
          </div>
          <div class="key-section">
            <div class="section-label">Diacritics</div>
            <div class="key-row">
              ${this.renderKeys(VirtualKeyboard.DIACRITICAL_CHARS)}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderKeys(chars: string[]): string {
    return chars.map(char =>
      `<button class="key" data-char="${char}" aria-label="Insert ${char}">${char}</button>`
    ).join('');
  }

  private attachListeners(): void {
    const toggleBtn = this._shadow.querySelector('.toggle-btn') as HTMLButtonElement;
    const panel = this._shadow.querySelector('.keyboard-panel') as HTMLElement;

    toggleBtn.addEventListener('click', () => {
      this.toggle();
    });

    // Use mousedown + preventDefault on keys to prevent stealing focus from input
    panel.addEventListener('mousedown', (e: MouseEvent) => {
      e.preventDefault();
      const target = e.target as HTMLElement;
      if (target.classList.contains('key')) {
        const char = target.dataset.char;
        if (char) {
          this.insertCharacter(char);
        }
      }
    });
  }

  private insertCharacter(char: string): void {
    if (this._targetInput) {
      const start = this._targetInput.selectionStart ?? this._targetInput.value.length;
      const end = this._targetInput.selectionEnd ?? start;
      const value = this._targetInput.value;

      // Insert character at cursor position
      this._targetInput.value = value.slice(0, start) + char + value.slice(end);

      // Move cursor after inserted character
      const newPos = start + char.length;
      this._targetInput.setSelectionRange(newPos, newPos);

      // Restore focus to the input field
      this._targetInput.focus();

      // Dispatch input event so the search bar reacts
      this._targetInput.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // Emit key-press event
    this.dispatchEvent(new CustomEvent('key-press', {
      detail: { char },
      bubbles: true,
      composed: true,
    }));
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

  private static readonly styles = `
    :host {
      display: block;
      font-family: var(--font-ui, system-ui, -apple-system, sans-serif);
    }

    .keyboard-container {
      position: relative;
    }

    .toggle-btn {
      font-family: var(--font-ui, system-ui, -apple-system, sans-serif);
      font-size: var(--text-sm, 0.875rem);
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      border: 1px solid var(--color-border, #dee2e6);
      border-radius: var(--radius-md, 0.5rem);
      background: var(--color-surface, #ffffff);
      color: var(--color-text, #212529);
      cursor: pointer;
      min-height: var(--tap-target-min, 44px);
      min-width: var(--tap-target-min, 44px);
      transition: background var(--transition-fast, 150ms ease),
                  border-color var(--transition-fast, 150ms ease);
    }

    .toggle-btn:hover {
      background: var(--color-surface-hover, #f1f3f5);
      border-color: var(--color-border-focus, #4c6ef5);
    }

    .toggle-btn:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
    }

    .keyboard-panel {
      margin-top: var(--space-2, 0.5rem);
      padding: var(--space-3, 0.75rem);
      border: 1px solid var(--color-border, #dee2e6);
      border-radius: var(--radius-md, 0.5rem);
      background: var(--color-bg-secondary, #f8f9fa);
      box-shadow: var(--shadow-md, 0 4px 6px rgba(0, 0, 0, 0.07));
    }

    .keyboard-panel.hidden {
      display: none;
    }

    .key-section {
      margin-bottom: var(--space-3, 0.75rem);
    }

    .key-section:last-child {
      margin-bottom: 0;
    }

    .section-label {
      font-size: var(--text-xs, 0.75rem);
      color: var(--color-text-muted, #6c757d);
      margin-bottom: var(--space-1, 0.25rem);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .key-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1, 0.25rem);
    }

    .key {
      font-family: var(--font-greek, 'Noto Serif', serif);
      font-size: var(--text-lg, 1.125rem);
      width: 40px;
      height: 40px;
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
                  transform var(--transition-fast, 150ms ease);
      user-select: none;
    }

    .key:hover {
      background: var(--color-surface-hover, #f1f3f5);
      border-color: var(--color-border-focus, #4c6ef5);
      transform: scale(1.05);
    }

    .key:active {
      transform: scale(0.95);
      background: var(--color-bg-tertiary, #e9ecef);
    }
  `;
}

customElements.define('virtual-keyboard', VirtualKeyboard);
