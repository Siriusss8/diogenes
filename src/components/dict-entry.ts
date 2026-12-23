import type { Citation, DictionaryEntry, Sense } from '@/types/index';
import { LSJ_ABBREVS } from '@/lib/lsj-abbreviations';
import { TRANSLATION_START, TRANSLATION_END } from '@/lib/parsers/lsj-parser';
import { BOX_SIZING } from '@/styles/box-sizing';
import { AbbrTooltip } from './abbr-tooltip';
import { icon } from './icons';

/**
 * `<dict-entry>` Web Component
 *
 * Renders a full LSJ dictionary entry with:
 * - Headword in polytonic Greek with proper diacritics
 * - Short definition prominently at top
 * - Hierarchical sense tree with collapsible sections
 * - Cross-references as clickable links (emit 'lookup-lemma' event)
 * - Source indicator badge (LSJ, shortdefs)
 * - A list of the main senses that jumps to each one and marks where you are
 *
 * Usage:
 *   const el = document.createElement('dict-entry');
 *   el.entry = myDictionaryEntry;
 *   document.body.appendChild(el);
 */

/**
 * Abbreviation keys sorted longest-first so that compound abbreviations
 * (e.g. "Ar.Pl.") are matched before their shorter prefixes ("Ar.").
 * Computed once at module load.
 */
const SORTED_ABBREVS: ReadonlyArray<[string, string]> = Object.entries(LSJ_ABBREVS)
  .sort((a, b) => b[0].length - a[0].length);

/**
 * A single combined regex of all abbreviation keys (longest-first), wrapped
 * with boundaries that prevent matching inside compound abbreviations:
 *   - preceded by start-of-string or whitespace (not a letter or '.')
 *   - followed by whitespace, a digit, or end-of-string (not another letter,
 *     so the "E." inside "S.E." or the "Ar." inside "Ar.Pl." won't match)
 * Using one pass over the text means we never re-scan text we've already
 * wrapped in <abbr> markup.
 */
const ABBREV_REGEX = new RegExp(
  '(^|\\s)(' +
    SORTED_ABBREVS.map(([abbr]) => abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ')(?=\\s|\\d|$)',
  'g',
);

/** Add tooltips to a citation reference string by wrapping known abbreviations in <abbr>. */
function addCitationTooltips(text: string): string {
  return text.replace(ABBREV_REGEX, (_match, pre: string, abbr: string) => {
    const full = LSJ_ABBREVS[abbr];
    if (!full) return `${pre}${abbr}`;
    return `${pre}<abbr data-full="${full}" tabindex="-1">${abbr}</abbr>`;
  });
}
export class DictEntry extends HTMLElement {
  private _entry: DictionaryEntry | null = null;
  private _bookmarked = false;
  private _shadow: ShadowRoot;
  private _tooltip: AbbrTooltip;
  /** What scrolls around this element, to be told apart from its own content. */
  private _scrollRoots: Node[] = [];
  private _scrollFrame = 0;
  /** Set while a jump scrolls, so that the jump itself decides the mark. */
  private _jumpedAt = -Infinity;

  static get observedAttributes(): string[] {
    return [];
  }

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
    this._tooltip = new AbbrTooltip(this._shadow);
  }

  get entry(): DictionaryEntry | null {
    return this._entry;
  }

  set entry(value: DictionaryEntry | null) {
    this._entry = value;
    this.render();
  }

  get bookmarked(): boolean {
    return this._bookmarked;
  }

  set bookmarked(value: boolean) {
    this._bookmarked = value;
    this.updateBookmarkButton();
  }

  connectedCallback(): void {
    this.render();
    // Scroll events stay inside their own shadow tree, so listen in both places
    this._scrollRoots = [this.getRootNode(), document];
    this._scrollRoots.forEach(root => root.addEventListener('scroll', this.handleScroll, { capture: true, passive: true }));
  }

  disconnectedCallback(): void {
    this._tooltip.hide();
    this._scrollRoots.forEach(root => root.removeEventListener('scroll', this.handleScroll, { capture: true }));
    cancelAnimationFrame(this._scrollFrame);
    this._scrollFrame = 0;
  }

  private render(): void {
    this._tooltip.hide();
    if (!this._entry) {
      this._shadow.innerHTML = '';
      return;
    }

    const entry = this._entry;
    this._shadow.innerHTML = `
      <style>${DictEntry.styles}</style>
      <article class="dict-entry" role="article" aria-label="Dictionary entry for ${this.escapeHtml(entry.lemma)}">
        <header class="entry-header">
          <div class="entry-title">
            <h1 class="headword" lang="grc" style="--letters: ${[...entry.lemma].length}">${this.escapeHtml(entry.lemma)}</h1>
            ${entry.grammar ? `<p class="entry-grammar" lang="grc" aria-label="Grammatical info">${this.escapeHtml(entry.grammar)}</p>` : ''}
            <span class="source-badge" aria-label="Source: ${this.escapeHtml(entry.source)}">${this.escapeHtml(entry.source.toUpperCase())}</span>
          </div>
          <button class="bookmark-btn" type="button"></button>
        </header>
        ${entry.shortDef ? `<p class="short-def" aria-label="Short definition">${this.escapeHtml(entry.shortDef)}</p>` : ''}
        <div class="entry-body">
          ${this.renderSenseIndex(entry.senses)}
          ${entry.senses.length > 0 ? this.renderSenseTree(entry.senses) : ''}
          ${entry.crossRefs.length > 0 ? this.renderCrossRefs(entry.crossRefs) : ''}
        </div>
        <footer class="entry-credit">
          <button class="credit-button" type="button">${entry.source === 'lsj' ? 'LSJ lexicon, Perseus Digital Library, CC BY-SA 3.0' : 'Data sources'}</button>
        </footer>
      </article>
      <div class="tooltip" id="tooltip" role="tooltip"></div>
    `;

    // The abbreviations share one tab stop; there can be hundreds
    this._shadow.querySelector('abbr[data-full]')?.setAttribute('tabindex', '0');
    this._shadow.querySelector('.credit-button')!.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('show-credits', { bubbles: true, composed: true }));
    });

    this.updateBookmarkButton();
    this.attachCrossRefListeners();
    this.attachSenseListeners();
    this.attachSenseIndexListeners();
  }

  /** Update the save button in place, so focus and collapsed senses survive. */
  private updateBookmarkButton(): void {
    const button = this._shadow.querySelector('.bookmark-btn');
    if (!button) return;
    if (!button.firstChild) button.innerHTML = `${icon('bookmark')}<span class="bookmark-label"></span>`;
    button.querySelector('.bookmark-label')!.textContent = this._bookmarked ? 'Saved' : 'Save';
    // aria-pressed says whether it is saved, so the name stays the same
    button.setAttribute('aria-label', `Save ${this._entry?.lemma ?? ''}`);
    button.setAttribute('aria-pressed', String(this._bookmarked));
    button.classList.toggle('bookmarked', this._bookmarked);
  }

  /** Let readers select or click definition text without collapsing its sense. */
  private attachSenseListeners(): void {
    this._shadow.querySelectorAll('summary > .sense-definition').forEach(definition => {
      definition.addEventListener('click', e => e.preventDefault());
    });
  }

  /**
   * List the main senses of a longer entry, each named by its first words. LSJ
   * gives senses as a flat list with levels, and often has a lone A at the top,
   * so go down to the first level that offers a choice.
   */
  private renderSenseIndex(senses: Sense[]): string {
    const labelled = senses.map((sense, i) => ({ sense, i })).filter(({ sense }) => sense.label);
    if (labelled.length < 2) return '';
    const deepest = labelled.map(({ sense }) => sense.level).sort((a, b) => a - b)[1];
    const listed = labelled.filter(({ sense }) => sense.level <= deepest);
    return `
      <nav class="sense-index" aria-label="Main senses">
        <ul>
          ${listed.map(({ sense, i }) => `
            <li><button class="sense-jump" type="button" data-sense="${i}"><span class="sense-jump-label">${this.escapeHtml(sense.label)}</span> <span class="sense-jump-name">${this.escapeHtml(this.senseName(sense))}</span></button></li>
          `).join('')}
        </ul>
      </nav>
    `;
  }

  /**
   * The first translation in a sense, or else its first English words, or else
   * the name of its first subsense.
   */
  private senseName(sense: Sense): string {
    const translation = sense.definition.split(TRANSLATION_START)[1]?.split(TRANSLATION_END)[0];
    const words = (translation ?? sense.definition)
      .replace(/\u2039[^\u203A]*\u203A|\u00AB[^\u00BB]*\u00BB|\([^)]*\)/g, ' ')
      .split(/[,;:.]/)
      .map(part => part.replace(/[^\p{Script=Latin}\p{M}\s'’-]/gu, ' ').replace(/\s+/g, ' ').trim())
      .find(part => part.length > 2);
    if (words) return words;
    return sense.subsenses.length > 0 ? this.senseName(sense.subsenses[0]) : '';
  }

  private get mainSenses(): HTMLElement[] {
    return [...this._shadow.querySelectorAll<HTMLElement>('.senses > .sense')];
  }

  private attachSenseIndexListeners(): void {
    this._shadow.querySelectorAll<HTMLElement>('.sense-jump').forEach(button => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.sense);
        const sense = this.mainSenses[index];
        if (!sense) return;
        this._jumpedAt = performance.now();
        // Move the reading position too, so Tab goes on from this sense
        sense.tabIndex = -1;
        sense.focus({ preventScroll: true });
        sense.scrollIntoView?.({ block: 'start' });
        this.markCurrentSense(index);
      });
    });
    this.updateCurrentSense();
  }

  private handleScroll = (): void => {
    if (this._scrollFrame || !this._shadow.querySelector('.sense-index')) return;
    this._scrollFrame = requestAnimationFrame(() => {
      this._scrollFrame = 0;
      // The last senses may be too short to reach the top, so trust the jump
      if (performance.now() - this._jumpedAt > 150) this.updateCurrentSense();
    });
  };

  /** Mark the last main sense that starts in the upper part of the window. */
  private updateCurrentSense(): void {
    const line = window.innerHeight * 0.4;
    const senses = this.mainSenses;
    const listed = [...this._shadow.querySelectorAll<HTMLElement>('.sense-jump')].map(button => Number(button.dataset.sense));
    const started = listed.filter(index => senses[index].getBoundingClientRect().top <= line);
    this.markCurrentSense(started.at(-1) ?? listed[0]);
  }

  private markCurrentSense(index: number): void {
    this._shadow.querySelectorAll<HTMLElement>('.sense-jump').forEach(button => {
      const current = Number(button.dataset.sense) === index;
      if (current === button.hasAttribute('aria-current')) return;
      button.toggleAttribute('aria-current', current);
      if (!current) return;
      button.setAttribute('aria-current', 'true');
      // Where the senses are a row, keep the marked one in view
      const list = button.closest<HTMLElement>('.sense-index')!;
      const offset = button.getBoundingClientRect().left - list.getBoundingClientRect().left;
      list.scrollLeft += offset - parseFloat(getComputedStyle(list).paddingLeft || '0');
    });
  }

  private renderSenseTree(senses: Sense[]): string {
    const top = Math.min(...senses.map(sense => sense.level).filter(level => level > 0));
    return `
      <section class="senses" aria-label="Senses">
        ${senses.map(sense => this.renderSense(sense, sense.level - top)).join('')}
      </section>
    `;
  }

  /** Indent says how far below the sense's siblings its level puts it. */
  private renderSense(sense: Sense, indent = 0): string {
    const style = indent > 0 ? ` style="--indent: ${indent}"` : '';
    const hasSubsenses = sense.subsenses && sense.subsenses.length > 0;
    const citations = this.citationsNotInText(sense);
    const hasCitations = citations.length > 0;

    if (hasSubsenses) {
      return `
        <details class="sense sense-level-${sense.level}"${style} open>
          <summary>
            <span class="sense-label">${this.escapeHtml(sense.label)}</span>
            <span class="sense-definition">${this.formatDefinition(sense.definition)}</span>
          </summary>
          <div class="sense-content">
            ${hasCitations ? this.renderCitations(citations) : ''}
            ${sense.subsenses.map(sub => this.renderSense(sub)).join('')}
          </div>
        </details>
      `;
    }

    return `
      <div class="sense sense-level-${sense.level}${sense.label ? '' : ' unlabelled'}"${style}>
        ${sense.label ? `<span class="sense-label">${this.escapeHtml(sense.label)}</span>` : ''}
        <span class="sense-definition">${this.formatDefinition(sense.definition)}</span>
        ${hasCitations ? this.renderCitations(citations) : ''}
      </div>
    `;
  }

  /** The definition quotes most references where they belong, so don't repeat them. */
  private citationsNotInText(sense: Sense): Citation[] {
    const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
    const inText = new Set([...sense.definition.matchAll(/\u2039([^\u203A]+)\u203A/g)].map(m => plain(m[1])));
    return (sense.citations ?? []).filter(citation => !inText.has(plain(citation.reference)));
  }

  private renderCitations(citations: Citation[]): string {
    return `
      <ul class="citations" aria-label="Citations">
        ${citations.map(c => {
          // reference often contains the full citation (author + work + loc),
          // so only show author/work separately if they aren't already in reference
          const ref = c.reference || '';
          const showAuthor = c.author && !ref.startsWith(c.author);
          const showWork = c.work && !ref.includes(c.work);
          return `
          <li class="citation">
            ${showAuthor ? `<span class="citation-author">${this.escapeHtml(c.author)}</span>` : ''}
            ${showWork ? `<span class="citation-work">${this.escapeHtml(c.work)}</span>` : ''}
            <span class="citation-ref">${addCitationTooltips(this.escapeHtml(ref))}</span>
            ${c.text ? `<q class="citation-text" lang="grc">${this.escapeHtml(c.text)}</q>` : ''}
          </li>`;
        }).join('')}
      </ul>
    `;
  }

  /** Clean a cross-reference string: strip Greek/Latin punctuation, normalize whitespace. */
  private cleanCrossRef(ref: string): string {
    return ref
      .replace(/[;·,.:!?\u037E]+$/g, '')  // strip trailing punctuation (incl. Greek question mark)
      .replace(/^[;·,.:!?\u037E\s]+/, '') // strip leading punctuation
      .trim();
  }

  private renderCrossRefs(crossRefs: string[]): string {
    // Clean each ref, deduplicate, and only keep single-word entries (multi-word phrases won't match a lemma)
    const cleaned = crossRefs
      .map(ref => this.cleanCrossRef(ref))
      .filter(ref => ref.length > 0 && !ref.includes(' '));
    const unique = Array.from(new Set(cleaned));

    if (unique.length === 0) return '';

    return `
      <nav class="cross-refs" aria-label="Cross-references">
        <h2 class="cross-refs-heading">See also</h2>
        <ul class="cross-refs-list">
          ${unique.map(ref => `
            <li><a href="#" class="cross-ref-link" data-lemma="${this.escapeAttr(ref)}" lang="grc">${this.escapeHtml(ref)}</a></li>
          `).join('')}
        </ul>
      </nav>
    `;
  }

  private attachCrossRefListeners(): void {
    const links = this._shadow.querySelectorAll('.cross-ref-link');
    links.forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const lemma = (e.currentTarget as HTMLElement).dataset.lemma;
        if (lemma) {
          this.dispatchEvent(new CustomEvent('lookup-lemma', {
            detail: { lemma },
            bubbles: true,
            composed: true,
          }));
        }
      });
    });

    const bookmarkBtn = this._shadow.querySelector('.bookmark-btn');
    if (bookmarkBtn) {
      bookmarkBtn.addEventListener('click', () => {
        if (!this._entry) return;
        const eventName = this._bookmarked ? 'bookmark-remove' : 'bookmark-add';
        this.dispatchEvent(new CustomEvent(eventName, {
          detail: { lemma: this._entry.lemma },
          bubbles: true,
          composed: true,
        }));
      });
    }
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /** Format a definition string, styling inline citations (‹...›) and quoted Greek («...»). */
  private formatDefinition(text: string): string {
    let html = this.escapeHtml(text);
    // Style inline citations: ‹...› -> <cite>...</cite> with tooltips
    html = html.replace(/\u2039([^\u203A]+)\u203A/g, (_match: string, inner: string) => {
      return '<cite class="inline-cit">' + addCitationTooltips(inner) + '</cite>';
    });
    // Style quoted Greek: «...» -> <q>...</q>
    html = html.replace(/\u00AB([^\u00BB]+)\u00BB/g, '<q class="greek-quote" lang="grc">$1</q>');
    // Wrap remaining Greek Unicode text in styled span
    html = html.replace(/([\u0370-\u03FF\u1F00-\u1FFF](?:[\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F\s.,;:\-']*[\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F.\-'])?)/g, '<span class="greek-text" lang="grc">$1</span>');
    html = html
      .replaceAll(TRANSLATION_START, '<span class="translation">')
      .replaceAll(TRANSLATION_END, '</span>');
    // Apply abbreviation tooltips to visible citation text
    html = addCitationTooltips(html);
    return html;
  }

  private escapeAttr(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private static readonly styles = `${BOX_SIZING}${AbbrTooltip.styles}
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--font-ui);
      color: var(--color-text);
      line-height: var(--leading-normal, 1.5);
    }

    .dict-entry {
      padding: var(--space-8, 2rem) var(--entry-gutter, 1.25rem) var(--space-6, 1.5rem);
    }

    .entry-header {
      display: flex;
      align-items: baseline;
      gap: var(--space-4, 1rem);
    }

    .entry-title {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-1, 0.25rem) var(--space-4, 1rem);
      min-width: 0;
    }

    /* As large as the word's length and the panel allow */
    .headword {
      font-family: var(--font-greek);
      font-size: clamp(2.25rem, min(16cqi, 120cqi / var(--letters, 8)), 5.75rem);
      font-weight: 400;
      line-height: 1.1;
      letter-spacing: -0.01em;
      overflow-wrap: anywhere;
      color: var(--color-headword);
      margin: 0;
    }

    .entry-grammar {
      font-family: var(--font-greek);
      font-size: var(--text-2xl, 1.625rem);
      line-height: var(--leading-tight, 1.25);
      color: var(--color-text-muted);
      margin: 0;
    }

    .source-badge {
      font-size: var(--text-sm, 0.9375rem);
      color: var(--color-text-muted);
    }

    .bookmark-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-2, 0.5rem);
      flex-shrink: 0;
      padding: 0;
      font: inherit;
      font-size: var(--text-base, 1.0625rem);
      color: var(--color-text);
      background: none;
      border: 1px solid var(--color-control-border);
      border-radius: var(--radius-md, 0.1875rem);
      cursor: pointer;
      transition: border-color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
      min-height: var(--tap-target-min, 44px);
      min-width: var(--tap-target-min, 44px);
    }

    /* Its name for screen readers is set apart, so this is only for the eye */
    .bookmark-label {
      display: none;
    }

    .bookmark-btn .icon {
      flex-shrink: 0;
      font-size: 1.125rem;
      color: var(--color-primary);
    }

    @media (hover: hover) and (pointer: fine) {
      .bookmark-btn:hover {
        border-color: var(--color-primary);
      }
    }

    .bookmark-btn:active {
      transform: scale(var(--press-scale, 0.97));
    }

    .bookmark-btn:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .bookmark-btn.bookmarked .icon {
      fill: currentColor;
    }

    .short-def {
      max-width: 34em;
      font-size: clamp(1.25rem, 3.4cqi, var(--text-2xl, 1.625rem));
      line-height: 1.35;
      text-wrap: pretty;
      color: var(--color-definition);
      margin: var(--space-3, 0.75rem) 0 0;
    }

    .entry-body {
      margin-top: var(--space-8, 2rem);
      font-size: var(--text-base, 1.0625rem);
      line-height: 1.6;
    }

    /* The row of senses sticks above the text, so jumps have to clear it */
    .entry-body:has(> .sense-index) {
      --index-space: 46px;
    }

    .entry-body > :not(.sense-index) {
      max-width: 44rem;
    }

    /* Main senses: a row to swipe on a phone, a list beside the text on desktop */
    .sense-index {
      margin: 0 calc(-1 * var(--entry-gutter, 1.25rem)) var(--space-4, 1rem);
      padding: 0 var(--entry-gutter, 1.25rem);
      overflow-x: auto;
      overscroll-behavior-x: contain;
      border-block: 1px solid var(--color-border);
      font-size: var(--text-sm, 0.9375rem);
      line-height: 1.35;
      /* Stays in reach while a long entry scrolls */
      position: sticky;
      top: var(--sticky-space, 0px);
      z-index: 1;
      background: var(--color-bg);
    }

    .sense-index ul {
      display: flex;
      gap: var(--space-6, 1.5rem);
      width: max-content;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .sense-jump {
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      padding: 0;
      font: inherit;
      text-align: left;
      color: var(--color-text-muted);
      background: none;
      border: none;
      cursor: pointer;
      transition: color var(--transition-fast, 150ms ease);
    }

    .sense-jump-label {
      display: inline-block;
      margin-right: var(--space-1, 0.25rem);
      font-weight: 600;
      font-variant-numeric: lining-nums;
      color: var(--color-sense-label);
    }

    .sense-jump[aria-current="true"] {
      color: var(--color-text);
    }

    .sense-jump[aria-current="true"] .sense-jump-name {
      text-decoration: underline;
      text-decoration-color: var(--color-primary);
      text-decoration-thickness: 2px;
      text-underline-offset: 0.35em;
    }

    .sense-jump:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: -2px;
    }

    .sense {
      display: grid;
      grid-template-columns: var(--label-width, 2rem) minmax(0, 1fr);
      align-items: baseline;
      margin-left: calc(var(--indent, 0) * var(--indent-step, 1rem));
      padding: 0.375rem 0;
      scroll-margin-top: calc(var(--space-4, 1rem) + var(--sticky-space, 0px) + var(--index-space, 0px));
    }

    .sense:focus {
      outline: none;
    }

    .sense.unlabelled {
      grid-template-columns: minmax(0, 1fr);
    }

    /* More room before a main sense than between those under it */
    .senses > .sense + .sense {
      margin-top: var(--space-4, 1rem);
    }

    .senses > .sense + .sense[style] {
      margin-top: 0;
    }

    details.sense {
      display: block;
      padding: 0;
    }

    details.sense > .sense-content {
      padding-left: var(--label-width, 2rem);
    }

    summary {
      position: relative;
      cursor: pointer;
      list-style: none;
      /* One line of text fills the tap target; longer ones start level with it */
      padding: 0.5rem 0;
      min-height: var(--tap-target-min, 44px);
      display: flex;
      align-items: baseline;
    }

    summary::-webkit-details-marker {
      display: none;
    }

    /* Hangs in the margin, so that numbers line up with or without it. Drawn,
       because some phones show the character ▶ as an emoji */
    summary::before {
      content: '';
      position: absolute;
      top: 1.0625rem;
      left: -0.9375rem;
      width: 0.4375rem;
      height: 0.625rem;
      background: var(--color-text-muted);
      clip-path: polygon(0 0, 100% 50%, 0 100%);
      transition: transform var(--transition-fast, 150ms ease);
    }

    @media (prefers-reduced-motion: reduce) {
      summary::before {
        transition: none;
      }
    }

    details[open] > summary::before {
      transform: rotate(90deg);
    }

    summary:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .sense-label {
      flex: 0 0 var(--label-width, 2rem);
      font-weight: 600;
      font-variant-numeric: lining-nums;
      color: var(--color-sense-label);
    }

    .sense-definition {
      min-width: 0;
      overflow-wrap: break-word;
      color: var(--color-definition);
    }

    summary > .sense-definition {
      cursor: text;
    }

    .sense-definition .inline-cit {
      font-style: normal;
      color: var(--color-citation);
    }

    /* Three strengths, so that a long entry can be scanned: the translations,
       then the Greek they translate and the words between, then references */
    .unlabelled > .sense-definition,
    .sense-definition:has(.translation) {
      color: var(--color-text-secondary);
    }

    .sense-definition .translation {
      font-weight: 600;
      color: var(--color-definition);
    }

    .sense-definition .greek-quote,
    .sense-definition .greek-text {
      font-family: var(--font-greek);
      font-size: 1.0625em;
      line-height: 1;
      color: var(--color-greek);
      quotes: none;
    }

    .citations {
      grid-column: 2;
      list-style: none;
      padding: 0;
      margin: var(--space-1, 0.25rem) 0;
    }

    .unlabelled > .citations {
      grid-column: 1;
    }

    .citation {
      font-size: var(--text-sm, 0.9375rem);
      color: var(--color-citation);
      margin: var(--space-1, 0.25rem) 0;
    }

    .citation-text {
      display: block;
      font-family: var(--font-greek);
      font-size: var(--text-base, 1.0625rem);
      color: var(--color-greek);
      quotes: none;
    }

    abbr {
      text-decoration: underline dotted 1px;
      text-decoration-color: var(--color-control-border);
      text-underline-offset: 0.2em;
      cursor: help;
    }

    @media (hover: hover) and (pointer: fine) {
      abbr:hover {
        color: var(--color-text);
        text-decoration-color: var(--color-primary);
      }

      .sense-jump:hover {
        color: var(--color-text);
      }

      .cross-ref-link:hover {
        background: var(--color-surface-hover);
        border-color: var(--color-cross-ref);
      }

      .credit-button:hover {
        color: var(--color-text);
      }
    }

    abbr:focus-visible {
      color: var(--color-text);
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .entry-credit {
      margin-top: var(--space-8, 2rem);
      border-top: 1px solid var(--color-border);
    }

    .credit-button {
      min-height: var(--tap-target-min, 44px);
      padding: var(--space-2, 0.5rem) 0;
      font: inherit;
      font-size: var(--text-sm, 0.9375rem);
      text-align: left;
      color: var(--color-text-muted);
      background: none;
      border: none;
      cursor: pointer;
      transition: color var(--transition-fast, 150ms ease);
    }

    .credit-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .cross-refs {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2, 0.5rem) var(--space-4, 1rem);
      margin-top: var(--space-8, 2rem);
    }

    .cross-refs-heading {
      font-size: inherit;
      font-weight: 600;
      color: var(--color-text);
      margin: 0;
    }

    .cross-refs-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2, 0.5rem);
    }

    .cross-ref-link {
      font-family: var(--font-greek);
      font-size: var(--text-lg, 1.1875rem);
      color: var(--color-cross-ref);
      text-decoration: none;
      padding: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
      border-radius: var(--radius-sm, 0.125rem);
      border: 1px solid var(--color-control-border);
      transition: background var(--transition-fast, 150ms ease), border-color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .cross-ref-link:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .cross-ref-link:active {
      transform: scale(var(--press-scale, 0.97));
    }

    @container (min-width: 600px) {
      .entry-body {
        --label-width: 2.5rem;
        --indent-step: 2.5rem;
        font-size: 1.1875rem;
      }

      .bookmark-btn {
        min-width: 6.5rem;
      }

      .bookmark-label {
        display: inline;
      }

      .citation {
        font-size: var(--text-base, 1.0625rem);
      }

      .citation-text {
        font-size: 1.1875rem;
      }
    }

    @container (min-width: 860px) {
      .entry-body:has(> .sense-index) {
        --index-space: 0px;
        display: grid;
        grid-template-columns: minmax(0, 44rem) minmax(9rem, 1fr);
        column-gap: var(--space-12, 3rem);
      }

      .entry-body > :not(.sense-index) {
        grid-column: 1;
      }

      .sense-index {
        grid-area: 1 / 2 / span 3 / auto;
        align-self: start;
        position: sticky;
        top: var(--space-6, 1.5rem);
        max-width: 15rem;
        max-height: calc(100vh - 12rem);
        margin: 0;
        padding: 0;
        overflow: hidden auto;
        border-block: none;
      }

      .sense-index ul {
        display: block;
        width: auto;
      }

      .sense-jump {
        display: grid;
        grid-template-columns: 2.25rem minmax(0, 1fr);
        align-items: center;
        width: 100%;
      }
    }
  `;
}

customElements.define('dict-entry', DictEntry);
