import { describe, it, expect, beforeEach } from 'vitest';
import type { Citation, DictionaryEntry, Sense } from '@/types/index';
import { TRANSLATION_START, TRANSLATION_END } from '@/lib/parsers/lsj-parser';
import './dict-entry';
import { DictEntry } from './dict-entry';

function createEntry(overrides: Partial<DictionaryEntry> = {}): DictionaryEntry {
  return {
    id: 1,
    lemma: 'λόγος',
    lemmaNormalized: 'λογος',
    shortDef: 'word, speech, account, reason',
    grammar: null,
    senses: [
      {
        level: 1,
        label: 'I',
        definition: 'the word or that by which the inward thought is expressed',
        subsenses: [
          {
            level: 2,
            label: 'A',
            definition: 'word, speech',
            subsenses: [],
            citations: [
              { author: 'Hdt.', work: 'Histories', reference: '1.1', text: 'τὸν λόγον' },
            ],
          },
        ],
        citations: [],
      },
      {
        level: 1,
        label: 'II',
        definition: 'computation, reckoning',
        subsenses: [],
        citations: [],
      },
    ],
    citations: [],
    crossRefs: ['λέγω', 'ῥῆμα'],
    source: 'lsj',
    ...overrides,
  };
}

function getComponent(): DictEntry {
  const el = document.createElement('dict-entry') as DictEntry;
  document.body.appendChild(el);
  return el;
}

describe('DictEntry Web Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('should be defined as a custom element', () => {
    expect(customElements.get('dict-entry')).toBeDefined();
  });

  it('should render nothing when entry is null', () => {
    const el = getComponent();
    el.entry = null;
    const shadow = el.shadowRoot!;
    expect(shadow.innerHTML).toBe('');
  });

  describe('headword rendering', () => {
    it('should render the headword in polytonic Greek', () => {
      const el = getComponent();
      el.entry = createEntry({ lemma: 'ἄνθρωπος' });
      const headword = el.shadowRoot!.querySelector('.headword');
      expect(headword).not.toBeNull();
      expect(headword!.textContent).toBe('ἄνθρωπος');
      expect(headword!.getAttribute('lang')).toBe('grc');
    });

    it('should preserve polytonic diacritics in headword', () => {
      const el = getComponent();
      el.entry = createEntry({ lemma: 'ψυχή' });
      const headword = el.shadowRoot!.querySelector('.headword');
      expect(headword!.textContent).toBe('ψυχή');
    });

    it('should render headword with complex diacritics (breathing + accent)', () => {
      const el = getComponent();
      el.entry = createEntry({ lemma: 'ἐγκαταλείπω' });
      const headword = el.shadowRoot!.querySelector('.headword');
      expect(headword!.textContent).toBe('ἐγκαταλείπω');
    });
  });

  describe('short definition', () => {
    it('should render short definition prominently at top', () => {
      const el = getComponent();
      el.entry = createEntry({ shortDef: 'word, speech, account' });
      const shortDef = el.shadowRoot!.querySelector('.short-def');
      expect(shortDef).not.toBeNull();
      expect(shortDef!.textContent).toBe('word, speech, account');
    });

    it('should not render short definition when null', () => {
      const el = getComponent();
      el.entry = createEntry({ shortDef: null });
      const shortDef = el.shadowRoot!.querySelector('.short-def');
      expect(shortDef).toBeNull();
    });

    it('should render short definition before senses', () => {
      const el = getComponent();
      el.entry = createEntry();
      const shadow = el.shadowRoot!;
      const shortDef = shadow.querySelector('.short-def');
      const senses = shadow.querySelector('.senses');
      expect(shortDef).not.toBeNull();
      expect(senses).not.toBeNull();
      // short-def should come before senses in DOM order
      const allElements = shadow.querySelectorAll('.short-def, .senses');
      expect(allElements[0]).toBe(shortDef);
      expect(allElements[1]).toBe(senses);
    });
  });

  describe('sense tree', () => {
    it('should render hierarchical sense tree', () => {
      const el = getComponent();
      el.entry = createEntry();
      const senses = el.shadowRoot!.querySelectorAll('.sense');
      expect(senses.length).toBeGreaterThan(0);
    });

    it('should render sense labels', () => {
      const el = getComponent();
      el.entry = createEntry();
      const labels = el.shadowRoot!.querySelectorAll('.sense-label');
      const labelTexts = Array.from(labels).map(l => l.textContent);
      expect(labelTexts).toContain('I');
      expect(labelTexts).toContain('II');
      expect(labelTexts).toContain('A');
    });

    it('should render sense definitions', () => {
      const el = getComponent();
      el.entry = createEntry();
      const defs = el.shadowRoot!.querySelectorAll('.sense-definition');
      const defTexts = Array.from(defs).map(d => d.textContent);
      expect(defTexts).toContain('the word or that by which the inward thought is expressed');
      expect(defTexts).toContain('computation, reckoning');
    });

    it('should render collapsible sections for senses with subsenses', () => {
      const el = getComponent();
      el.entry = createEntry();
      const details = el.shadowRoot!.querySelectorAll('details.sense');
      expect(details.length).toBeGreaterThan(0);
      // Should have summary elements
      const summaries = el.shadowRoot!.querySelectorAll('summary');
      expect(summaries.length).toBeGreaterThan(0);
    });

    it('should render non-collapsible senses without subsenses', () => {
      const el = getComponent();
      el.entry = createEntry({
        senses: [
          { level: 1, label: 'I', definition: 'simple sense', subsenses: [], citations: [] },
        ],
      });
      const details = el.shadowRoot!.querySelectorAll('details.sense');
      expect(details.length).toBe(0);
      const senses = el.shadowRoot!.querySelectorAll('.sense');
      expect(senses.length).toBe(1);
    });

    it('should not render senses section when senses array is empty', () => {
      const el = getComponent();
      el.entry = createEntry({ senses: [] });
      const senses = el.shadowRoot!.querySelector('.senses');
      expect(senses).toBeNull();
    });

    it('should render citations within senses', () => {
      const el = getComponent();
      el.entry = createEntry();
      const citations = el.shadowRoot!.querySelectorAll('.citation');
      expect(citations.length).toBeGreaterThan(0);
      const citationAuthor = el.shadowRoot!.querySelector('.citation-author');
      expect(citationAuthor!.textContent).toBe('Hdt.');
    });
  });

  describe('citation abbreviation tooltips', () => {
    /** Build an entry with a single citation whose reference is `ref`. */
    function entryWithRef(ref: string): DictionaryEntry {
      return createEntry({
        senses: [
          {
            level: 1,
            label: 'I',
            definition: 'sense',
            subsenses: [],
            citations: [{ author: '', work: '', reference: ref }],
          },
        ],
      });
    }

    function refHtml(el: DictEntry): string {
      return el.shadowRoot!.querySelector('.citation-ref')!.innerHTML;
    }

    it('wraps an unambiguous multi-letter abbreviation in <abbr>', () => {
      const el = getComponent();
      el.entry = entryWithRef('Hdt. 1.1');
      const html = refHtml(el);
      expect(html).toContain('<abbr data-full="Herodotus" tabindex="0">Hdt.</abbr>');
    });

    it('does NOT expand ambiguous single-letter abbreviations like "R."', () => {
      // "R." after a non-Plato author must not be blindly tooltipped as Republic.
      const el = getComponent();
      el.entry = entryWithRef('Paul.Al. R. 3');
      const html = refHtml(el);
      expect(html).not.toContain('Republic');
      expect(html).not.toContain('data-full="Republic"');
    });

    it('does not expand single-letter "P." as Pythian Odes', () => {
      const el = getComponent();
      el.entry = entryWithRef('S.E. P. 3.245');
      const html = refHtml(el);
      expect(html).not.toContain('Pythian');
    });

    it('does not match an abbreviation embedded in a compound (S.E.)', () => {
      // The "E." inside "S.E." (Sextus Empiricus) must not become "Euripides".
      const el = getComponent();
      el.entry = entryWithRef('S.E. 3.245');
      const html = refHtml(el);
      expect(html).not.toContain('Euripides');
    });

    it('prefers the longest matching abbreviation (Ar.Pl. over Ar.)', () => {
      const el = getComponent();
      el.entry = entryWithRef('Ar.Pl. 100');
      const html = refHtml(el);
      // Should tooltip the whole "Ar.Pl." as Plutus, not "Ar." as Aristophanes.
      expect(html).toContain('<abbr data-full="Plutus" tabindex="0">Ar.Pl.</abbr>');
      expect(html).not.toContain('data-full="Aristophanes"');
    });
  });

  describe('cross-references', () => {
    it('should render cross-references as clickable links', () => {
      const el = getComponent();
      el.entry = createEntry({ crossRefs: ['λέγω', 'ῥῆμα'] });
      const links = el.shadowRoot!.querySelectorAll('.cross-ref-link');
      expect(links.length).toBe(2);
      expect(links[0].textContent).toBe('λέγω');
      expect(links[1].textContent).toBe('ῥῆμα');
    });

    it('should render a repeated cross-reference only once', () => {
      const el = getComponent();
      el.entry = createEntry({ crossRefs: ['λέγω', 'λέγω', 'ῥῆμα'] });
      const links = el.shadowRoot!.querySelectorAll('.cross-ref-link');
      expect(Array.from(links).map(l => l.textContent)).toEqual(['λέγω', 'ῥῆμα']);
    });

    it('should render cross-ref links with lang="grc"', () => {
      const el = getComponent();
      el.entry = createEntry({ crossRefs: ['λέγω'] });
      const link = el.shadowRoot!.querySelector('.cross-ref-link');
      expect(link!.getAttribute('lang')).toBe('grc');
    });

    it('should emit lookup-lemma event when cross-ref is clicked', () => {
      const el = getComponent();
      el.entry = createEntry({ crossRefs: ['λέγω'] });

      let receivedLemma: string | null = null;
      el.addEventListener('lookup-lemma', ((e: CustomEvent) => {
        receivedLemma = e.detail.lemma;
      }) as EventListener);

      const link = el.shadowRoot!.querySelector('.cross-ref-link') as HTMLElement;
      link.click();

      expect(receivedLemma).toBe('λέγω');
    });

    it('should not render cross-refs section when crossRefs is empty', () => {
      const el = getComponent();
      el.entry = createEntry({ crossRefs: [] });
      const crossRefs = el.shadowRoot!.querySelector('.cross-refs');
      expect(crossRefs).toBeNull();
    });
  });

  describe('source indicator', () => {
    it('should display source badge with LSJ', () => {
      const el = getComponent();
      el.entry = createEntry({ source: 'lsj' });
      const badge = el.shadowRoot!.querySelector('.source-badge');
      expect(badge).not.toBeNull();
      expect(badge!.textContent).toBe('LSJ');
    });

    it('should display source badge with shortdefs', () => {
      const el = getComponent();
      el.entry = createEntry({ source: 'shortdefs' });
      const badge = el.shadowRoot!.querySelector('.source-badge');
      expect(badge!.textContent).toBe('SHORTDEFS');
    });

    it('should have aria-label on source badge', () => {
      const el = getComponent();
      el.entry = createEntry({ source: 'lsj' });
      const badge = el.shadowRoot!.querySelector('.source-badge');
      expect(badge!.getAttribute('aria-label')).toBe('Source: lsj');
    });
  });

  describe('accessibility', () => {
    it('should have role="article" on the entry container', () => {
      const el = getComponent();
      el.entry = createEntry();
      const article = el.shadowRoot!.querySelector('[role="article"]');
      expect(article).not.toBeNull();
    });

    it('should have aria-label on the entry container with lemma', () => {
      const el = getComponent();
      el.entry = createEntry({ lemma: 'λόγος' });
      const article = el.shadowRoot!.querySelector('[role="article"]');
      expect(article!.getAttribute('aria-label')).toBe('Dictionary entry for λόγος');
    });

    it('should have aria-label on senses section', () => {
      const el = getComponent();
      el.entry = createEntry();
      const senses = el.shadowRoot!.querySelector('.senses');
      expect(senses!.getAttribute('aria-label')).toBe('Senses');
    });

    it('should have aria-label on cross-references nav', () => {
      const el = getComponent();
      el.entry = createEntry({ crossRefs: ['λέγω'] });
      const nav = el.shadowRoot!.querySelector('.cross-refs');
      expect(nav!.getAttribute('aria-label')).toBe('Cross-references');
    });

    it('should have aria-label on short definition', () => {
      const el = getComponent();
      el.entry = createEntry({ shortDef: 'test def' });
      const shortDef = el.shadowRoot!.querySelector('.short-def');
      expect(shortDef!.getAttribute('aria-label')).toBe('Short definition');
    });
  });

  describe('XSS protection', () => {
    it('should escape HTML in lemma', () => {
      const el = getComponent();
      el.entry = createEntry({ lemma: '<script>alert("xss")</script>' });
      const headword = el.shadowRoot!.querySelector('.headword');
      expect(headword!.innerHTML).not.toContain('<script>');
      expect(headword!.textContent).toBe('<script>alert("xss")</script>');
    });

    it('should escape HTML in short definition', () => {
      const el = getComponent();
      el.entry = createEntry({ shortDef: '<img onerror="alert(1)">' });
      const shortDef = el.shadowRoot!.querySelector('.short-def');
      expect(shortDef!.innerHTML).not.toContain('<img');
    });
  });

  describe('re-rendering', () => {
    it('should re-render when entry property is updated', () => {
      const el = getComponent();
      el.entry = createEntry({ lemma: 'λόγος' });
      expect(el.shadowRoot!.querySelector('.headword')!.textContent).toBe('λόγος');

      el.entry = createEntry({ lemma: 'ψυχή' });
      expect(el.shadowRoot!.querySelector('.headword')!.textContent).toBe('ψυχή');
    });
  });
});

describe('DictEntry keeps the reader in place', () => {
  function open(): DictEntry {
    document.body.innerHTML = '';
    const el = document.createElement('dict-entry') as DictEntry;
    document.body.appendChild(el);
    el.entry = createEntry({
      senses: [{
        level: 1, label: 'A', definition: 'computation, reckoning', citations: [],
        subsenses: [{ level: 2, label: '1', definition: 'account', subsenses: [], citations: [] }],
      }],
    });
    return el;
  }

  it('should update only the save button when the bookmark changes', () => {
    const el = open();
    const root = el.shadowRoot!;
    const button = root.querySelector<HTMLButtonElement>('.bookmark-btn')!;
    const sense = root.querySelector('details')!;
    sense.open = false;
    button.focus();

    el.bookmarked = true;
    expect(root.querySelector('.bookmark-btn')).toBe(button);
    expect(root.querySelector('details')).toBe(sense);
    expect(sense.open).toBe(false);
    expect(root.activeElement).toBe(button);
    expect(button.classList.contains('bookmarked')).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');

    el.bookmarked = false;
    expect(button.classList.contains('bookmarked')).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('should toggle a sense from its label but not from its definition', () => {
    const root = open().shadowRoot!;
    const click = () => new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    const onDefinition = click();
    root.querySelector('summary .sense-definition')!.dispatchEvent(onDefinition);
    expect(onDefinition.defaultPrevented).toBe(true);
    const onLabel = click();
    root.querySelector('summary .sense-label')!.dispatchEvent(onLabel);
    expect(onLabel.defaultPrevented).toBe(false);
  });
});

describe('DictEntry save button name', () => {
  it('should say what it saves, and keep that name once saved', () => {
    const el = getComponent();
    el.entry = createEntry({ lemma: 'λόγος' });
    const button = el.shadowRoot!.querySelector('.bookmark-btn')!;
    expect(button.getAttribute('aria-label')).toBe('Save λόγος');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    el.bookmarked = true;
    expect(button.getAttribute('aria-label')).toBe('Save λόγος');
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('DictEntry without numbered senses', () => {
  it('should show the text with its citation, and no empty label', () => {
    const el = getComponent();
    el.entry = createEntry({ senses: [{ level: 0, label: '', definition: 'φανεράν, ‹Hsch.›', subsenses: [], citations: [] }] });
    const sense = el.shadowRoot!.querySelector('.sense-level-0')!;
    expect(sense.textContent!.trim()).toBe('φανεράν, Hsch.');
    expect(sense.querySelector('.inline-cit')).not.toBeNull();
    expect(sense.querySelector('.sense-label')).toBeNull();
  });
});

describe('DictEntry data credit', () => {
  it('should name the LSJ source under the entry and open the full credits', () => {
    const el = getComponent();
    el.entry = createEntry({ source: 'lsj' });
    const credit = el.shadowRoot!.querySelector<HTMLButtonElement>('.entry-credit button')!;
    expect(credit.textContent).toContain('Perseus Digital Library, CC BY-SA 3.0');
    const onShow = vi.fn();
    el.addEventListener('show-credits', onShow);
    credit.click();
    expect(onShow).toHaveBeenCalledOnce();
  });
});

describe('DictEntry definition text', () => {
  const show = (definition: string, citations: Citation[] = []) => {
    const el = getComponent();
    el.entry = createEntry({ senses: [{ level: 1, label: 'A', definition, subsenses: [], citations }] });
    return el.shadowRoot!.querySelector('.sense')!;
  };
  const tr = (text: string) => TRANSLATION_START + text + TRANSLATION_END;

  it('should set translations apart from the Greek and from references', () => {
    const sense = show(`πάλιν λάζετο μῦθον he ${tr('took')} back, ‹Od. 13.254›`);
    expect(sense.querySelector('.sense-definition')!.textContent).toBe('πάλιν λάζετο μῦθον he took back, Od. 13.254');
    expect(sense.querySelector('.translation')!.textContent).toBe('took');
    expect(sense.querySelector('.greek-text')!.textContent).toBe('πάλιν λάζετο μῦθον');
    expect(sense.querySelector('.inline-cit')!.textContent).toBe('Od. 13.254');
  });

  it('should set a single Greek letter as Greek', () => {
    expect(show('prefixed (ἁ) to nouns').querySelector('.greek-text')!.textContent).toBe('ἁ');
  });

  it('should not list a reference again when the text already gives it', () => {
    const citation = (reference: string) => ({ author: 'Hdt.', work: '', reference });
    const sense = show('account, ‹Hdt. 3.142›', [citation('Hdt.\n 3.142'), citation('Hdt. 7.9')]);
    expect([...sense.querySelectorAll('.citation')].map(c => c.textContent!.trim())).toEqual(['Hdt. 7.9']);
  });
});

describe('DictEntry list of main senses', () => {
  const sense = (level: number, label: string, definition: string): Sense => ({ level, label, definition, subsenses: [], citations: [] });
  const open = (senses: Sense[]) => {
    const el = getComponent();
    el.entry = createEntry({ senses });
    return el.shadowRoot!;
  };
  const names = (root: ShadowRoot) => [...root.querySelectorAll('.sense-jump')].map(b => b.textContent!.replace(/\s+/g, ' ').trim());

  it('should name each main sense by its first translation', () => {
    const root = open([
      sense(0, '', 'verbal noun of λέγω'),
      sense(1, 'A', `λάσδεο ‹Theoc. 8.84›:—${TRANSLATION_START}seize, grasp${TRANSLATION_END}`),
      sense(3, '2', 'receive'),
      sense(2, 'II', 'generally, relation'),
    ]);
    expect(names(root)).toEqual(['A seize', 'II generally']);
  });

  it('should be left out when there is nothing to choose between', () => {
    expect(open([sense(1, 'A', 'word')]).querySelector('.sense-index')).toBeNull();
    expect(open([sense(0, '', 'glossed'), sense(1, 'A', 'word')]).querySelector('.sense-index')).toBeNull();
  });

  it('should jump to a sense, focus it and mark it', () => {
    const root = open([sense(1, 'I', 'word'), sense(2, '1', 'saying'), sense(1, 'II', 'reason')]);
    const jump = root.querySelectorAll<HTMLElement>('.sense-jump')[1];
    const scroll = vi.fn();
    const target = root.querySelectorAll<HTMLElement>('.senses > .sense')[2];
    target.scrollIntoView = scroll;
    jump.click();
    expect(scroll).toHaveBeenCalledOnce();
    expect(root.activeElement).toBe(target);
    expect([...root.querySelectorAll('.sense-jump')].map(b => b.getAttribute('aria-current'))).toEqual([null, 'true']);
  });

  it('should indent a sense by its level below the top one', () => {
    const root = open([sense(0, '', 'noun'), sense(1, 'I', 'word'), sense(3, 'a', 'saying')]);
    expect([...root.querySelectorAll('.senses > .sense')].map(s => s.getAttribute('style'))).toEqual([null, null, '--indent: 2']);
  });
});
