/**
 * Unit tests for `<credits-panel>` Web Component
 *
 * Requirements: 9.1, 9.2, 9.3
 */
import { describe, it, expect, beforeEach } from 'vitest';
import './credits-panel';
import { CreditsPanel } from './credits-panel';

function getShadow(el: HTMLElement): ShadowRoot {
  return el.shadowRoot!;
}

describe('CreditsPanel', () => {
  let el: CreditsPanel;

  beforeEach(() => {
    document.body.innerHTML = '';
    el = document.createElement('credits-panel') as CreditsPanel;
    document.body.appendChild(el);
  });

  it('renders a section with aria-label', () => {
    const shadow = getShadow(el);
    const section = shadow.querySelector('section');
    expect(section).not.toBeNull();
    expect(section!.getAttribute('aria-label')).toBe('Credits and attribution');
  });

  it('displays "Data Sources" heading', () => {
    const shadow = getShadow(el);
    const heading = shadow.querySelector('.credits-heading');
    expect(heading).not.toBeNull();
    expect(heading!.textContent).toBe('Data Sources');
  });

  it('displays attribution to Perseus Digital Library', () => {
    const shadow = getShadow(el);
    const items = shadow.querySelectorAll('.credit-item');
    const perseusItem = items[0];
    expect(perseusItem).not.toBeNull();

    const name = perseusItem.querySelector('.source-name');
    expect(name!.textContent).toContain('Perseus Digital Library');
    expect(name!.textContent).toContain('LSJ');

    const license = perseusItem.querySelector('.source-license');
    expect(license!.textContent).toContain('CC-BY-SA');

    const link = perseusItem.querySelector('.source-link') as HTMLAnchorElement;
    expect(link.href).toContain('PerseusDL/lexica');
  });

  it('displays attribution to helmadik/shortdefs', () => {
    const shadow = getShadow(el);
    const items = shadow.querySelectorAll('.credit-item');
    const shortdefsItem = items[1];
    expect(shortdefsItem).not.toBeNull();

    const name = shortdefsItem.querySelector('.source-name');
    expect(name!.textContent).toContain('helmadik/shortdefs');
    expect(name!.textContent).toContain('Short Definitions');

    const license = shortdefsItem.querySelector('.source-license');
    expect(license!.textContent).toContain('Public Domain');

    const link = shortdefsItem.querySelector('.source-link') as HTMLAnchorElement;
    expect(link.href).toContain('helmadik/shortdefs');
  });

  it('displays attribution to Morpheus', () => {
    const shadow = getShadow(el);
    const items = shadow.querySelectorAll('.credit-item');
    const morpheusItem = items[2];
    expect(morpheusItem).not.toBeNull();

    const name = morpheusItem.querySelector('.source-name');
    expect(name!.textContent).toContain('Morpheus');
    expect(name!.textContent).toContain('Morphological Data');

    const license = morpheusItem.querySelector('.source-license');
    expect(license!.textContent).toContain('GPL 2.0');

    const link = morpheusItem.querySelector('.source-link') as HTMLAnchorElement;
    expect(link.href).toContain('PerseusDL/morpheus');
  });

  it('has exactly 3 credit items', () => {
    const shadow = getShadow(el);
    const items = shadow.querySelectorAll('.credit-item');
    expect(items.length).toBe(3);
  });

  it('references the NOTICE file', () => {
    const shadow = getShadow(el);
    const noticeRef = shadow.querySelector('.notice-ref');
    expect(noticeRef).not.toBeNull();
    expect(noticeRef!.textContent).toContain('NOTICE');
  });

  it('all external links open in new tab with noopener', () => {
    const shadow = getShadow(el);
    const links = shadow.querySelectorAll('a[target="_blank"]');
    expect(links.length).toBeGreaterThan(0);
    links.forEach(link => {
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link.getAttribute('rel')).toContain('noreferrer');
    });
  });

  it('source links meet minimum tap target size', () => {
    const shadow = getShadow(el);
    const styles = shadow.querySelector('style')!.textContent!;
    expect(styles).toContain('min-height: var(--tap-target-min, 44px)');
  });

  it('uses a list with role="list" for credits', () => {
    const shadow = getShadow(el);
    const list = shadow.querySelector('.credits-list');
    expect(list).not.toBeNull();
    expect(list!.getAttribute('role')).toBe('list');
  });
});
