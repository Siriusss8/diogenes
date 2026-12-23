import type { DictionaryEntry, Sense } from '@/types/index';
import { LSJ_ABBREVS } from '@/lib/lsj-abbreviations';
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
 *
 * Usage:
 *   const el = document.createElement('dict-entry');
 *   el.entry = myDictionaryEntry;
 *   document.body.appendChild(el);
 */

/** Common LSJ author/work abbreviations → expanded names (for tooltips). */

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
  }

  disconnectedCallback(): void {
    this._tooltip.hide();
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
          <h1 class="headword" lang="grc">${this.escapeHtml(entry.lemma)}</h1>
          <span class="source-badge" aria-label="Source: ${this.escapeHtml(entry.source)}">${this.escapeHtml(entry.source.toUpperCase())}</span>
          <button class="bookmark-btn"></button>
        </header>
        ${entry.grammar ? `<p class="entry-grammar" lang="grc" aria-label="Grammatical info">${this.escapeHtml(entry.grammar)}</p>` : ''}
        ${entry.shortDef ? `<p class="short-def" aria-label="Short definition">${this.escapeHtml(entry.shortDef)}</p>` : ''}
        ${entry.senses.length > 0 ? this.renderSenseTree(entry.senses) : ''}
        ${entry.crossRefs.length > 0 ? this.renderCrossRefs(entry.crossRefs) : ''}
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
  }

  /** Update the save button in place, so focus and collapsed senses survive. */
  private updateBookmarkButton(): void {
    const button = this._shadow.querySelector('.bookmark-btn');
    if (!button) return;
    if (!button.firstChild) button.innerHTML = icon('star');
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

  private renderSenseTree(senses: Sense[]): string {
    return `
      <section class="senses" aria-label="Senses">
        ${senses.map(sense => this.renderSense(sense)).join('')}
      </section>
    `;
  }

  private renderSense(sense: Sense): string {
    const hasSubsenses = sense.subsenses && sense.subsenses.length > 0;
    const hasCitations = sense.citations && sense.citations.length > 0;

    if (hasSubsenses) {
      return `
        <details class="sense sense-level-${sense.level}" open>
          <summary>
            <span class="sense-label">${this.escapeHtml(sense.label)}</span>
            <span class="sense-definition">${this.formatDefinition(sense.definition)}</span>
          </summary>
          <div class="sense-content">
            ${hasCitations ? this.renderCitations(sense) : ''}
            ${sense.subsenses.map(sub => this.renderSense(sub)).join('')}
          </div>
        </details>
      `;
    }

    return `
      <div class="sense sense-level-${sense.level}">
        ${sense.label ? `<span class="sense-label">${this.escapeHtml(sense.label)}</span>` : ''}
        <span class="sense-definition">${this.formatDefinition(sense.definition)}</span>
        ${hasCitations ? this.renderCitations(sense) : ''}
      </div>
    `;
  }

  private renderCitations(sense: Sense): string {
    return `
      <ul class="citations" aria-label="Citations">
        ${sense.citations.map(c => {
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
    html = html.replace(/([\u0370-\u03FF\u1F00-\u1FFF][\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F\s.,;:\-']+)/g, '<span class="greek-text" lang="grc">$1</span>');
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
      font-family: var(--font-ui, system-ui, -apple-system, sans-serif);
      color: var(--color-text, #212529);
      line-height: var(--leading-normal, 1.5);
    }

    .dict-entry {
      padding: var(--space-4, 1rem);
    }

    .entry-header {
      display: flex;
      align-items: baseline;
      gap: var(--space-3, 0.75rem);
      margin-bottom: var(--space-2, 0.5rem);
    }

    .headword {
      font-family: var(--font-greek, 'Noto Serif', serif);
      font-size: var(--text-2xl, 1.5rem);
      font-weight: 700;
      color: var(--color-headword, #1a1a2e);
      margin: 0;
      line-height: var(--leading-tight, 1.25);
    }

    .source-badge {
      display: inline-block;
      font-size: var(--text-xs, 0.75rem);
      font-weight: 600;
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      background: var(--color-source-badge, #e9ecef);
      color: var(--color-source-badge-text, #495057);
      border-radius: var(--radius-sm, 0.25rem);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      vertical-align: middle;
    }

    .bookmark-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-left: auto;
      padding: 0;
      width: 36px;
      height: 36px;
      font-size: 1.375rem;
      font-family: inherit;
      background: none;
      border: none;
      border-radius: var(--radius-full, 9999px);
      cursor: pointer;
      color: var(--color-text-muted, #6c757d);
      transition: color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
      min-height: var(--tap-target-min, 44px);
      min-width: var(--tap-target-min, 44px);
    }

    @media (hover: hover) and (pointer: fine) {
      .bookmark-btn:hover {
        color: var(--color-primary, #d4a853);
      }
    }

    .bookmark-btn:active {
      transform: scale(var(--press-scale-icon, 0.92));
    }

    .bookmark-btn:focus-visible {
      outline: 2px solid var(--color-primary, #d4a853);
      outline-offset: 2px;
    }

    .bookmark-btn.bookmarked {
      color: var(--color-primary, #d4a853);
    }

    .bookmark-btn.bookmarked .icon {
      fill: currentColor;
    }

    .entry-grammar {
      font-family: var(--font-greek, 'Cormorant Garamond', 'Noto Serif', serif);
      font-style: italic;
      font-size: var(--text-base, 1rem);
      color: var(--color-text-secondary, #b8b2a8);
      margin: 0 0 var(--space-3, 0.75rem) 0;
      letter-spacing: 0.02em;
    }

    .short-def {
      font-size: var(--text-lg, 1.125rem);
      color: var(--color-definition, #212529);
      margin: 0 0 var(--space-4, 1rem) 0;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      background: var(--color-bg-secondary, #f8f9fa);
      border-radius: var(--radius-md, 0.5rem);
      border-left: 3px solid var(--color-primary, #4c6ef5);
    }

    .senses {
      margin: var(--space-4, 1rem) 0;
    }

    .sense {
      margin: var(--space-2, 0.5rem) 0;
      padding-left: var(--space-4, 1rem);
    }

    .sense-level-0,
    .sense-level-1 { padding-left: 0; }
    .sense-level-2 { padding-left: var(--space-4, 1rem); }
    .sense-level-3 { padding-left: calc(var(--space-4, 1rem) * 2); }
    .sense-level-4 { padding-left: calc(var(--space-4, 1rem) * 3); }

    details.sense {
      padding-left: 0;
    }

    details.sense > .sense-content {
      padding-left: var(--space-4, 1rem);
    }

    details.sense-level-2 { margin-left: var(--space-4, 1rem); }
    details.sense-level-3 { margin-left: calc(var(--space-4, 1rem) * 2); }
    details.sense-level-4 { margin-left: calc(var(--space-4, 1rem) * 3); }

    summary {
      cursor: pointer;
      list-style: none;
      /* One line of text fills the tap target; longer ones start level with it */
      padding: 0.625rem 0;
      min-height: var(--tap-target-min, 44px);
      display: flex;
      align-items: baseline;
      gap: var(--space-2, 0.5rem);
    }

    summary::-webkit-details-marker {
      display: none;
    }

    summary::before {
      /* Drawn, because some phones show the character ▶ as an emoji */
      content: '';
      flex-shrink: 0;
      width: 0.5rem;
      height: 0.625rem;
      background: currentColor;
      clip-path: polygon(0 0, 100% 50%, 0 100%);
      transition: transform var(--transition-fast, 150ms ease);
      display: inline-block;
    }

    @media (prefers-reduced-motion: reduce) {
      summary::before {
        transition: none;
      }
    }

    details[open] > summary::before {
      transform: rotate(90deg);
    }

    .sense-label {
      font-weight: 700;
      color: var(--color-sense-label, #4c6ef5);
      min-width: 1.5em;
    }

    .sense-definition {
      color: var(--color-definition, #212529);
    }

    summary > .sense-definition {
      cursor: text;
    }

    .sense-definition .inline-cit {
      font-style: normal;
      color: var(--color-citation, #8a8279);
    }

    .sense-definition .greek-quote,
    .sense-definition .greek-text {
      font-family: var(--font-greek, 'Cormorant Garamond', 'Noto Serif', serif);
      font-style: normal;
      font-size: inherit;
      color: inherit;
      quotes: none;
    }

    .citations {
      list-style: none;
      padding: var(--space-1, 0.25rem) 0 var(--space-1, 0.25rem) var(--space-4, 1rem);
      margin: var(--space-1, 0.25rem) 0;
    }

    .citation {
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-citation, #495057);
      margin: var(--space-1, 0.25rem) 0;
    }

    .citation-author {
      font-weight: 600;
    }

    .citation-work {
      font-style: italic;
    }

    .citation-ref {
      margin-left: var(--space-1, 0.25rem);
    }

    .citation-text {
      display: block;
      font-family: var(--font-greek, 'Noto Serif', serif);
      font-style: italic;
      margin-top: var(--space-1, 0.25rem);
    }

    abbr {
      text-decoration: none;
      border-bottom: 1px dotted var(--color-text-muted, #6c757d);
      cursor: help;
    }

    @media (hover: hover) and (pointer: fine) {
      abbr:hover {
        color: var(--color-primary, #d4a853);
        border-bottom-color: var(--color-primary, #d4a853);
      }

      .cross-ref-link:hover {
        background: var(--color-surface-hover, #f1f3f5);
        border-color: var(--color-cross-ref, #4c6ef5);
      }

      .credit-button:hover {
        color: var(--color-text, #212529);
      }
    }

    abbr:focus-visible {
      color: var(--color-primary, #d4a853);
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
      border-radius: 2px;
    }

    .entry-credit {
      margin-top: var(--space-6, 1.5rem);
      border-top: 1px solid var(--color-border, #dee2e6);
    }

    .credit-button {
      min-height: var(--tap-target-min, 44px);
      padding: var(--space-2, 0.5rem) 0;
      font: inherit;
      font-size: var(--text-xs, 0.75rem);
      text-align: left;
      color: var(--color-text-muted, #6c757d);
      background: none;
      border: none;
      cursor: pointer;
      transition: color var(--transition-fast, 150ms ease);
    }

    .credit-button:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
    }

    .cross-refs {
      margin-top: var(--space-6, 1.5rem);
      padding-top: var(--space-4, 1rem);
      border-top: 1px solid var(--color-border, #dee2e6);
    }

    .cross-refs-heading {
      font-size: var(--text-sm, 0.875rem);
      font-weight: 600;
      color: var(--color-text-muted, #6c757d);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin: 0 0 var(--space-2, 0.5rem) 0;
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
      font-family: var(--font-greek, 'Noto Serif', serif);
      color: var(--color-cross-ref, #4c6ef5);
      text-decoration: none;
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      border-radius: var(--radius-sm, 0.25rem);
      border: 1px solid var(--color-border, #dee2e6);
      transition: background var(--transition-fast, 150ms ease), border-color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
      min-width: var(--tap-target-min, 44px);
      min-height: var(--tap-target-min, 44px);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .cross-ref-link:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
    }

    .cross-ref-link:active {
      transform: scale(var(--press-scale, 0.97));
    }
  `;
}

customElements.define('dict-entry', DictEntry);
