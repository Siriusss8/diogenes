/** Layout, contrast and asset rules, checked against the CSS each part ships. */
import { describe, it, expect } from 'vitest';
import { css, declared, rules, theme } from '@/test/shipped-css';
import fonts from './fonts.css?raw';
import manifest from '../../public/manifest.json';
import workbox from '../../workbox-config.cjs?raw';

/** Colour tokens declared for a theme, by name. */
function tokens(selector: string): Record<string, string> {
  const body = rules(theme).filter(r => !r.media && r.selectors.includes(selector)).map(r => r.body).join(';');
  return Object.fromEntries([...body.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
}

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('readable text', () => {
  const themes = ['dark', 'light'].map(name => [name, tokens(`[data-theme="${name}"]`)] as const);

  it.each(themes)('%s theme quiet text should reach 4.5:1 on every surface', (_name, color) => {
    for (const text of ['text-muted', 'citation']) {
      for (const surface of ['bg', 'bg-secondary', 'surface', 'surface-hover']) {
        expect(contrast(color[text], color[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each([
    ['app-shell', '.history-toggle'],
    ['dict-entry', '.sense-definition .inline-cit'],
    ['dict-entry', '.bookmark-btn'],
  ])('%s %s should not be faded with opacity', (part, selector) => {
    expect(declared(part, selector)).not.toMatch(/[\s;]opacity:/);
  });
});

describe('native controls', () => {
  it('should match the theme, including scrollbars', () => {
    for (const name of ['dark', 'light']) {
      const body = rules(theme).filter(r => r.selectors.includes(`[data-theme="${name}"]`)).map(r => r.body).join();
      expect(body).toMatch(new RegExp(`color-scheme:\\s*${name}`));
    }
  });
});

describe('layout', () => {
  it('should size boxes the same way inside every component', () => {
    for (const part of Object.keys(css)) {
      expect(declared(part, '*'), part).toMatch(/box-sizing:\s*border-box/);
    }
  });

  it('should fill the screen on desktop so that only the panels scroll', () => {
    const wide = 'min-width: 768px';
    expect(declared('app-shell', '.app-shell', wide)).toMatch(/height:\s*100dvh/);
    for (const panel of ['.results-panel', '.entry-panel']) {
      expect(declared('app-shell', panel)).not.toMatch(/max-height/);
    }
  });

  it('should give the search box its own row on a phone', () => {
    const phone = 'max-width: 600px';
    expect(declared('app-shell', '.app-header', phone)).toMatch(/flex-wrap:\s*wrap/);
    expect(declared('app-shell', '.app-header search-bar', phone)).toMatch(/flex:\s*1 0 100%/);
  });

  it('should mark the selected result without moving its text', () => {
    const selected = declared('search-results', '.result-item[aria-selected="true"]');
    expect(selected).toMatch(/box-shadow:\s*inset 3px 0 0/);
    expect(selected).not.toMatch(/border|padding/);
  });

  it('should line up a sense arrow and label with the first line', () => {
    expect(declared('dict-entry', 'summary')).toMatch(/align-items:\s*baseline/);
  });
});

describe('focus ring', () => {
  it.each([
    ['history-panel', '.history-button'],
    ['bookmarks-panel', '.bookmark-button'],
    ['bookmarks-panel', '.remove-button'],
    ['dict-entry', '.cross-ref-link'],
    ['morph-results', '.lemma-button'],
    ['search-results', '.suggestion-btn'],
  ])('%s %s should show it for the keyboard, not on hover', (part, selector) => {
    expect(declared(part, `${selector}:hover`)).toMatch(/background/);
    expect(declared(part, `${selector}:hover`)).not.toMatch(/outline/);
    expect(declared(part, `${selector}:focus-visible`)).toMatch(/outline:\s*2px solid/);
    expect(declared(part, `${selector}:focus`)).toBe('');
  });
});

describe('bundled assets', () => {
  it('should not load fonts from another server', () => {
    expect(theme).not.toMatch(/https?:\/\//);
    expect(fonts).not.toMatch(/https?:\/\//);
  });

  it.each(['Cormorant Garamond', 'Inter', 'Noto Serif'])('should bundle %s', (family) => {
    expect(fonts).toContain(`font-family: '${family}'`);
  });

  it('should bundle Greek with polytonic accents for headwords', () => {
    const noto = rules(fonts).filter(r => r.body.includes("'Noto Serif'")).map(r => r.body).join();
    expect(noto).toMatch(/U\+0?370/i);
    expect(noto).toMatch(/U\+1F00/i);
  });

  it('should keep fonts for offline use', () => {
    expect(workbox).toMatch(/globPatterns:.*woff2/);
  });

  it('should open the installed app in its own background colour', () => {
    const { bg } = tokens('[data-theme="dark"]');
    expect(manifest.theme_color).toBe(bg);
    expect(manifest.background_color).toBe(bg);
  });
});
