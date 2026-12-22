/** Press feedback and motion rules, checked against the CSS each part ships. */
import { describe, it, expect } from 'vitest';
import '@/components/app-shell';
import '@/components/morph-results';
import theme from './theme.css?raw';
import base from '../style.css?raw';
import main from '../main.ts?raw';

function componentCss(tag: string, props: Record<string, unknown> = {}): string {
  const el = Object.assign(document.createElement(tag), props);
  document.body.appendChild(el);
  return el.shadowRoot!.querySelector('style')!.textContent!;
}

const entry = {
  id: 1, lemma: 'λόγος', lemmaNormalized: 'λογοσ', shortDef: 'word', grammar: null,
  senses: [], citations: [], crossRefs: [], source: 'lsj',
};
const css: Record<string, string> = {
  setup: base,
  'app-shell': componentCss('app-shell'),
  'search-bar': componentCss('search-bar'),
  'search-results': componentCss('search-results'),
  'dict-entry': componentCss('dict-entry', { entry }),
  'virtual-keyboard': componentCss('virtual-keyboard'),
  'history-panel': componentCss('history-panel'),
  'bookmarks-panel': componentCss('bookmarks-panel'),
  'morph-results': componentCss('morph-results', { analyses: [{ form: 'λόγου', lemma: 'λόγος', partOfSpeech: 'noun', parsing: {} }] }),
};

/** Every rule as [selectors, declarations, enclosing @media]. */
function rules(text: string): Array<{ selectors: string[]; body: string; media: string }> {
  const out: Array<{ selectors: string[]; body: string; media: string }> = [];
  const walk = (source: string, media: string) => {
    let i = 0;
    while (i < source.length) {
      const open = source.indexOf('{', i);
      if (open < 0) return;
      let depth = 1;
      let end = open + 1;
      while (depth > 0 && end < source.length) {
        if (source[end] === '{') depth++;
        if (source[end] === '}') depth--;
        end++;
      }
      const head = source.slice(i, open).trim().split(';').pop()!.trim();
      const body = source.slice(open + 1, end - 1);
      if (head.startsWith('@media')) walk(body, head);
      else out.push({ selectors: head.split(',').map(s => s.trim()), body, media });
      i = end;
    }
  };
  walk(text.replace(/\/\*[\s\S]*?\*\//g, ''), '');
  return out;
}

function declared(part: string, selector: string, media = ''): string {
  return rules(css[part])
    .filter(r => r.selectors.includes(selector) && r.media.includes(media))
    .map(r => r.body)
    .join(';');
}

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

  it.each([
    ['virtual-keyboard', '.key:hover'],
    ['dict-entry', '.bookmark-btn:hover'],
    ['setup', '.setup-button:hover'],
  ])('%s %s should apply only where there is a real pointer', (part, selector) => {
    const media = rules(css[part]).filter(r => r.selectors.includes(selector)).map(r => r.media);
    expect(media).toEqual(['@media (hover: hover) and (pointer: fine)']);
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
