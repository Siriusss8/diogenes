/** The CSS each part of the app ships, and helpers to look rules up in it. */
import '@/components/app-shell';
import '@/components/morph-results';
import '@/components/credits-panel';
import theme from '@/styles/theme.css?raw';
import base from '@/style.css?raw';

function componentCss(tag: string, props: Record<string, unknown> = {}): string {
  const el = Object.assign(document.createElement(tag), props);
  document.body.appendChild(el);
  return el.shadowRoot!.querySelector('style')!.textContent!;
}

const entry = {
  id: 1, lemma: 'λόγος', lemmaNormalized: 'λογοσ', shortDef: 'word', grammar: null,
  senses: [], citations: [], crossRefs: [], source: 'lsj',
};
export const css: Record<string, string> = {
  setup: base,
  'app-shell': componentCss('app-shell'),
  'search-bar': componentCss('search-bar'),
  'search-results': componentCss('search-results'),
  'dict-entry': componentCss('dict-entry', { entry }),
  'virtual-keyboard': componentCss('virtual-keyboard'),
  'history-panel': componentCss('history-panel'),
  'bookmarks-panel': componentCss('bookmarks-panel'),
  'credits-panel': componentCss('credits-panel'),
  'morph-results': componentCss('morph-results', { analyses: [{ form: 'λόγου', lemma: 'λόγος', headword: 'λόγος', partOfSpeech: 'noun', parsing: {} }] }),
};

/** Every rule as [selectors, declarations, enclosing @media]. */
export function rules(text: string): Array<{ selectors: string[]; body: string; media: string }> {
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

export function declared(part: string, selector: string, media = ''): string {
  return rules(css[part])
    .filter(r => r.selectors.includes(selector) && r.media.includes(media))
    .map(r => r.body)
    .join(';');
}

export { theme, base };
