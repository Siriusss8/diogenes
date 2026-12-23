import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AbbrTooltip } from './abbr-tooltip';

describe('AbbrTooltip', () => {
  let root: ShadowRoot;
  let abbrs: HTMLElement[];
  let tooltip: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    const host = document.body.appendChild(document.createElement('div'));
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <p><abbr data-full="Herodotus" tabindex="0">Hdt.</abbr> <abbr data-full="Iliad" tabindex="-1">Il.</abbr></p>
      <div class="tooltip" id="tooltip" role="tooltip"></div>`;
    abbrs = [...root.querySelectorAll<HTMLElement>('abbr')];
    tooltip = root.querySelector('.tooltip')!;
    new AbbrTooltip(root);
  });

  afterEach(() => vi.useRealTimers());

  const isOpen = () => tooltip.classList.contains('open');
  function pointer(type: string, target: Element, pointerType = 'mouse'): void {
    const event = new Event(type, { bubbles: true, composed: true });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    target.dispatchEvent(event);
  }

  it('should wait before the first tooltip, then open the next at once', () => {
    pointer('pointerover', abbrs[0]);
    expect(isOpen()).toBe(false);
    vi.advanceTimersByTime(AbbrTooltip.OPEN_DELAY_MS);
    expect(isOpen()).toBe(true);
    expect(tooltip.textContent).toBe('Herodotus');
    expect(abbrs[0].getAttribute('aria-describedby')).toBe('tooltip');

    pointer('pointerout', abbrs[0]);
    expect(isOpen()).toBe(false);
    pointer('pointerover', abbrs[1]);
    expect(isOpen()).toBe(true);
    expect(tooltip.textContent).toBe('Iliad');
    expect(tooltip.classList.contains('instant')).toBe(true);
  });

  it('should not open when the mouse only passes over', () => {
    pointer('pointerover', abbrs[0]);
    pointer('pointerout', abbrs[0]);
    vi.advanceTimersByTime(1000);
    expect(isOpen()).toBe(false);
  });

  it('should open on tap and close on a tap elsewhere or on scroll', () => {
    pointer('pointerover', abbrs[0], 'touch');
    vi.advanceTimersByTime(1000);
    expect(isOpen()).toBe(false);
    abbrs[0].click();
    expect(isOpen()).toBe(true);
    pointer('pointerdown', document.body, 'touch');
    expect(isOpen()).toBe(false);
    abbrs[1].click();
    window.dispatchEvent(new Event('scroll'));
    expect(isOpen()).toBe(false);
  });

  it('should move between abbreviations with the arrow keys, keeping one tab stop', () => {
    abbrs[0].focus();
    abbrs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(root.activeElement).toBe(abbrs[1]);
    expect(abbrs.map(a => a.tabIndex)).toEqual([-1, 0]);
  });

  it('should close on Escape', () => {
    abbrs[0].click();
    abbrs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isOpen()).toBe(false);
  });
});
