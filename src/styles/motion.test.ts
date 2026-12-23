/** Press feedback and motion rules, checked against the CSS each part ships. */
import { describe, it, expect } from 'vitest';
import { css, declared, rules, theme } from '@/test/shipped-css';
import main from '../main.ts?raw';

describe('press feedback', () => {
  it.each([
    ['setup', '.setup-button'],
    ['app-shell', '.keyboard-toggle'],
    ['app-shell', '.history-toggle'],
    ['app-shell', '.bookmarks-toggle'],
    ['search-results', '.suggestion-btn'],
    ['dict-entry', '.bookmark-btn'],
    ['dict-entry', '.cross-ref-link'],
    ['bookmarks-panel', '.remove-button'],
    ['morph-results', '.lemma-button'],
  ])('%s %s should shrink slightly while pressed', (part, selector) => {
    expect(declared(part, `${selector}:active`)).toContain('scale(var(--press-scale');
    expect(declared(part, selector)).toMatch(/transition:[^;]*transform 160ms var\(--ease-out/);
  });

  it.each([
    ['search-results', '.result-item'],
    ['history-panel', '.history-button'],
    ['bookmarks-panel', '.bookmark-button'],
  ])('%s %s should darken rather than shrink, being a full-width row', (part, selector) => {
    const pressed = declared(part, `${selector}:active`);
    expect(pressed).toMatch(/background/);
    expect(pressed).not.toMatch(/transform/);
  });
});

describe('motion', () => {
  it('should never animate every property', () => {
    for (const [part, text] of Object.entries(css)) expect(text, part).not.toMatch(/transition:\s*all/);
  });

  it('should keep one fast duration for colour changes', () => {
    expect(theme).toMatch(/--transition-fast:\s*150ms ease/);
    for (const [part, text] of Object.entries({ theme, ...css })) expect(text, part).not.toContain('--transition-normal');
  });

  it('should show search focus at once', () => {
    expect(declared('search-bar', '#search-input')).not.toMatch(/transition/);
  });

  it('should not move or grow anything on hover', () => {
    for (const [part, text] of Object.entries(css)) {
      for (const rule of rules(text).filter(r => r.selectors.some(s => s.includes(':hover')))) {
        expect(rule.body, `${part} ${rule.selectors}`).not.toMatch(/transform/);
      }
    }
  });

  it('should apply hover styles only where there is a real pointer', () => {
    for (const [part, text] of Object.entries(css)) {
      for (const rule of rules(text).filter(r => r.selectors.some(s => s.includes(':hover')))) {
        expect(rule.media, `${part} ${rule.selectors}`).toBe('@media (hover: hover) and (pointer: fine)');
      }
    }
  });

  it('should move through results at once, with no fading rows', () => {
    expect(declared('search-results', '.result-item')).not.toMatch(/transition/);
  });

  it.each(['.history-section', '.bookmarks-section'])('should grow %s out of its button, and close it faster', (panel) => {
    expect(declared('app-shell', panel)).toMatch(/transform-origin:\s*top right/);
    expect(declared('app-shell', panel)).toMatch(/transition:\s*opacity 150ms[^;]*transform 150ms/);
    expect(declared('app-shell', `${panel}.hidden`)).toMatch(/transition:\s*opacity 100ms[^;]*transform 100ms/);
    expect(declared('app-shell', `${panel}.hidden`, 'prefers-reduced-motion')).toMatch(/transform:\s*none/);
  });

  it('should slide the Greek keyboard in, and out a little faster', () => {
    expect(declared('app-shell', '.keyboard-section')).toMatch(/transition:[^;]*transform 250ms var\(--ease-drawer/);
    const hidden = declared('app-shell', '.keyboard-section.hidden');
    expect(hidden).toContain('translateY(100%)');
    expect(hidden).toContain('visibility: hidden');
    expect(hidden).toMatch(/transition:[^;]*transform 200ms var\(--ease-drawer/);
    expect(hidden).not.toMatch(/display:\s*none/);
  });
});

describe('reduced motion', () => {
  const reduced = 'prefers-reduced-motion: reduce';

  it('should stop buttons shrinking', () => {
    const root = rules(theme).filter(r => r.media.includes(reduced)).map(r => r.body).join();
    expect(root).toMatch(/--press-scale:\s*1;/);
  });

  it('should fade the Greek keyboard instead of sliding it', () => {
    const hidden = declared('app-shell', '.keyboard-section.hidden', reduced);
    expect(hidden).toMatch(/transform:\s*none/);
    expect(hidden).toMatch(/opacity:\s*0/);
  });

  it('should stop keys shrinking, sense arrows spinning and the progress bar gliding', () => {
    expect(declared('virtual-keyboard', '.key:active', reduced)).toMatch(/transform:\s*none/);
    expect(declared('dict-entry', 'summary::before', reduced)).toMatch(/transition:\s*none/);
    expect(declared('setup', '.progress-bar', reduced)).toMatch(/transition:\s*none/);
  });
});

describe('setup progress bar', () => {
  it('should grow by scaling at a steady pace, not by changing width', () => {
    const bar = declared('setup', '.progress-bar');
    expect(bar).toMatch(/transition:\s*transform [^;]*linear/);
    expect(bar).toMatch(/transform-origin:\s*left/);
    expect(main).not.toContain('style.width');
  });
});

describe('setup button', () => {
  it('should disappear when hidden, so setup cannot be started twice', () => {
    // Its own display value would otherwise override the hidden attribute.
    // jsdom doesn't reproduce that, so check the rule itself.
    expect(declared('setup', '.setup-button[hidden]')).toMatch(/display:\s*none/);
  });
});
