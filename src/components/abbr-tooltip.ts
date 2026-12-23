/**
 * Shows what an abbreviation stands for, for every `<abbr data-full="…">` in a
 * shadow root. The native `title` tooltip is slow and never appears on touch.
 *
 * - Mouse: opens after a short pause, then at once while moving between words
 * - Touch: opens on tap, closes on a tap elsewhere
 * - Keyboard: the abbreviations share one tab stop; arrow keys move between them
 */
export class AbbrTooltip {
  static readonly OPEN_DELAY_MS = 300;
  /** How long after closing the next tooltip still opens without a pause. */
  static readonly WARM_MS = 300;

  private root: ShadowRoot;
  private current: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closedAt = -Infinity;

  constructor(root: ShadowRoot) {
    this.root = root;
    root.addEventListener('pointerover', (e) => {
      const abbr = this.abbrFrom(e);
      if (!abbr || (e as PointerEvent).pointerType !== 'mouse') return;
      const warm = this.current !== null || performance.now() - this.closedAt < AbbrTooltip.WARM_MS;
      if (warm) {
        this.show(abbr, true);
      } else {
        this.cancelTimer();
        this.timer = setTimeout(() => this.show(abbr), AbbrTooltip.OPEN_DELAY_MS);
      }
    });
    root.addEventListener('pointerout', (e) => {
      if (this.abbrFrom(e) && (e as PointerEvent).pointerType === 'mouse') this.hide();
    });
    root.addEventListener('click', (e) => {
      const abbr = this.abbrFrom(e);
      if (abbr) this.show(abbr);
    });
    root.addEventListener('focusin', (e) => {
      const abbr = this.abbrFrom(e);
      if (abbr?.matches(':focus-visible')) this.show(abbr);
    });
    root.addEventListener('focusout', (e) => {
      if (this.abbrFrom(e) === this.current) this.hide();
    });
    root.addEventListener('keydown', (e) => this.handleKeydown(e as KeyboardEvent));
  }

  /** Close, and forget any tooltip about to open. */
  hide = (): void => {
    this.cancelTimer();
    if (!this.current) return;
    this.current.removeAttribute('aria-describedby');
    this.current = null;
    this.closedAt = performance.now();
    this.tooltip?.classList.remove('open');
    window.removeEventListener('scroll', this.hide, true);
    document.removeEventListener('pointerdown', this.handlePress, true);
  };

  private get tooltip(): HTMLElement | null {
    return this.root.querySelector<HTMLElement>('.tooltip');
  }

  private abbrFrom(e: Event): HTMLElement | null {
    return (e.target as Element | null)?.closest?.<HTMLElement>('abbr[data-full]') ?? null;
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private show(abbr: HTMLElement, instant = false): void {
    this.cancelTimer();
    const tooltip = this.tooltip;
    if (!tooltip || !abbr.isConnected || abbr === this.current) return;

    this.current?.removeAttribute('aria-describedby');
    if (!this.current) {
      window.addEventListener('scroll', this.hide, true);
      document.addEventListener('pointerdown', this.handlePress, true);
    }
    this.current = abbr;
    abbr.setAttribute('aria-describedby', tooltip.id);
    tooltip.textContent = abbr.dataset.full ?? '';
    tooltip.classList.toggle('instant', instant);
    this.place(tooltip, abbr);
    tooltip.classList.add('open');
  }

  /** Centre above the word, or below when there's no room, inside the window. */
  private place(tooltip: HTMLElement, abbr: HTMLElement): void {
    const gap = 6;
    const word = abbr.getClientRects()[0] ?? abbr.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    const centre = word.left + word.width / 2;
    const left = Math.max(gap, Math.min(centre - width / 2, window.innerWidth - width - gap));
    const above = word.top - height - gap >= gap;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${above ? word.top - height - gap : word.bottom + gap}px`;
    // Grow out of the word itself
    tooltip.style.transformOrigin = `${centre - left}px ${above ? '100%' : '0'}`;
  }

  private handlePress = (e: Event): void => {
    if (this.current && !e.composedPath().includes(this.current)) this.hide();
  };

  private handleKeydown(e: KeyboardEvent): void {
    const abbr = this.abbrFrom(e);
    if (!abbr) return;
    if (e.key === 'Escape') this.hide();
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;

    // Skip abbreviations inside collapsed senses, which can't take focus
    const all = [...this.root.querySelectorAll<HTMLElement>('abbr[data-full]')]
      .filter(a => a === abbr || !a.closest('details:not([open]) > .sense-content'));
    const next = all[all.indexOf(abbr) + step];
    if (!next) return;
    e.preventDefault();
    abbr.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }

  static readonly styles = `
    .tooltip {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 200;
      width: max-content;
      max-width: min(280px, calc(100vw - 12px));
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      font-family: var(--font-ui);
      font-size: var(--text-sm, 0.9375rem);
      line-height: var(--leading-normal, 1.5);
      color: var(--color-text);
      background: var(--color-raised);
      border: 1px solid var(--color-raised-border);
      border-radius: var(--radius-sm, 0.125rem);
      box-shadow: var(--shadow-md);
      pointer-events: none;
      visibility: hidden;
      opacity: 0;
      transform: scale(0.97);
      transition: opacity 125ms var(--ease-out, ease-out), transform 125ms var(--ease-out, ease-out), visibility 0s 125ms;
    }

    .tooltip.open {
      visibility: visible;
      opacity: 1;
      transform: none;
      transition-delay: 0s;
    }

    .tooltip.instant {
      transition: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .tooltip {
        transform: none;
      }
    }
`;
}
