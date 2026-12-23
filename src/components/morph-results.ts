import type { MorphAnalysis } from '@/types/index';
import { BOX_SIZING } from '@/styles/box-sizing';

/**
 * `<morph-results>` Web Component
 *
 * Displays morphological analysis results grouped by lemma.
 * Shows grammatical breakdown (part of speech, tense, mood, voice,
 * person, number, case, gender, degree) for each parsing.
 * Lemma headings are clickable to navigate to the full dictionary entry.
 *
 * Usage:
 *   const el = document.createElement('morph-results');
 *   el.analyses = myMorphAnalyses;
 *   document.body.appendChild(el);
 */
export class MorphResults extends HTMLElement {
  private _analyses: MorphAnalysis[] = [];
  private _shadow: ShadowRoot;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  get analyses(): MorphAnalysis[] {
    return this._analyses;
  }

  set analyses(value: MorphAnalysis[]) {
    this._analyses = value;
    this.render();
  }

  connectedCallback(): void {
    this.render();
  }

  private render(): void {
    if (!this._analyses || this._analyses.length === 0) {
      this._shadow.innerHTML = `
        <style>${MorphResults.styles}</style>
        <div class="morph-results empty" role="status" aria-live="polite">
          <p class="empty-message">Form not recognized</p>
        </div>
      `;
      return;
    }

    const grouped = this.groupByLemma(this._analyses);

    this._shadow.innerHTML = `
      <style>${MorphResults.styles}</style>
      <div class="morph-results" role="region" aria-label="Morphological analysis results">
        <p class="caption"><span lang="grc">${this.escapeHtml(this._analyses[0].form)}</span> ${grouped.size > 1 ? 'could be' : 'is'} a form of</p>
        ${Array.from(grouped.entries()).map(([lemma, analyses], index) =>
          this.renderLemmaGroup(lemma, analyses, index)
        ).join('')}
      </div>
    `;

    this.attachLemmaListeners();
  }

  private groupByLemma(analyses: MorphAnalysis[]): Map<string, MorphAnalysis[]> {
    const groups = new Map<string, MorphAnalysis[]>();
    for (const analysis of analyses) {
      const existing = groups.get(analysis.lemma);
      if (existing) {
        existing.push(analysis);
      } else {
        groups.set(analysis.lemma, [analysis]);
      }
    }
    return groups;
  }

  private renderLemmaGroup(lemma: string, analyses: MorphAnalysis[], index: number): string {
    const { headword } = analyses[0];
    const heading = headword === null
      ? `<span lang="grc">${this.escapeHtml(lemma)}</span> <span class="missing">Not in this dictionary</span>`
      : `<button class="lemma-button" data-lemma="${this.escapeAttr(headword)}" lang="grc" type="button" aria-label="Look up ${this.escapeAttr(lemma)}">
            ${this.escapeHtml(lemma)}
          </button>`;
    return `
      <section class="lemma-group" aria-labelledby="lemma-heading-${index}">
        <h3 id="lemma-heading-${index}" class="lemma-heading">
          ${heading}
        </h3>
        <ul class="analyses-list" aria-label="Parsings for ${this.escapeAttr(lemma)}">
          ${analyses.map(a => this.renderAnalysis(a)).join('')}
        </ul>
      </section>
    `;
  }

  private renderAnalysis(analysis: MorphAnalysis): string {
    const fields = this.getParsingFields(analysis);
    return `
      <li class="analysis-item">
        <span class="part-of-speech">${this.escapeHtml(analysis.partOfSpeech)}</span>
        ${fields.length > 0 ? `<span class="parsing-fields">${fields.map(f => `<span class="field"><span class="field-label">${this.escapeHtml(f.label)}</span> <span class="field-value">${this.escapeHtml(f.value)}</span></span>`).join('')}</span>` : ''}
      </li>
    `;
  }

  private getParsingFields(analysis: MorphAnalysis): Array<{ label: string; value: string }> {
    const fields: Array<{ label: string; value: string }> = [];
    const parsing = analysis.parsing;

    if (parsing.tense) fields.push({ label: 'tense', value: parsing.tense });
    if (parsing.mood) fields.push({ label: 'mood', value: parsing.mood });
    if (parsing.voice) fields.push({ label: 'voice', value: parsing.voice });
    if (parsing.person) fields.push({ label: 'person', value: parsing.person });
    if (parsing.number) fields.push({ label: 'number', value: parsing.number });
    if (parsing.case) fields.push({ label: 'case', value: parsing.case });
    if (parsing.gender) fields.push({ label: 'gender', value: parsing.gender });
    if (parsing.degree) fields.push({ label: 'degree', value: parsing.degree });

    return fields;
  }

  private attachLemmaListeners(): void {
    const buttons = this._shadow.querySelectorAll('.lemma-button');
    buttons.forEach(button => {
      button.addEventListener('click', (e) => {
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
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  private escapeAttr(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private static readonly styles = `${BOX_SIZING}
    :host {
      display: block;
      font-family: var(--font-ui);
      color: var(--color-text);
      line-height: var(--leading-normal, 1.5);
    }

    .morph-results {
      padding: var(--space-6, 1.5rem) var(--entry-gutter, 1.25rem);
    }

    .morph-results .missing {
      font-family: var(--font-ui);
    }

    .morph-results.empty {
      padding: var(--space-8, 2rem) var(--entry-gutter, 1.25rem);
    }

    .empty-message {
      color: var(--color-text-muted);
      font-size: var(--text-lg, 1.1875rem);
      margin: 0;
    }

    .caption {
      color: var(--color-text-secondary);
      font-size: var(--text-base, 1.0625rem);
      margin: 0;
    }

    .caption [lang="grc"] {
      font-family: var(--font-greek);
      font-size: 1.0625em;
      color: var(--color-text);
    }

    .missing {
      font-size: var(--text-sm, 0.9375rem);
      font-weight: 400;
      color: var(--color-text-muted);
    }

    .lemma-group {
      margin-bottom: var(--space-2, 0.5rem);
    }

    .lemma-group:last-child {
      margin-bottom: 0;
    }

    .lemma-heading {
      margin: 0;
      font-family: var(--font-greek);
      font-size: var(--text-2xl, 1.625rem);
      font-weight: 400;
    }

    .lemma-button {
      font-family: var(--font-greek);
      font-size: inherit;
      font-weight: 400;
      color: var(--color-primary);
      background: none;
      border: none;
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      margin: calc(-1 * var(--space-1, 0.25rem)) calc(-1 * var(--space-2, 0.5rem));
      cursor: pointer;
      border-radius: var(--radius-sm, 0.125rem);
      min-height: var(--tap-target-min, 44px);
      min-width: var(--tap-target-min, 44px);
      display: inline-flex;
      align-items: center;
      transition: background var(--transition-fast, 150ms ease), color var(--transition-fast, 150ms ease), transform 160ms var(--ease-out, ease-out);
      text-decoration: underline;
      text-decoration-color: var(--color-control-border);
      text-decoration-thickness: 1px;
      text-underline-offset: 0.2em;
    }

    @media (hover: hover) and (pointer: fine) {
      .lemma-button:hover {
        background: var(--color-surface-hover);
        text-decoration-color: currentColor;
      }
    }

    .lemma-button:active {
      transform: scale(var(--press-scale, 0.97));
    }

    .lemma-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .analyses-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .analysis-item {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-3, 0.75rem);
      padding: var(--space-1, 0.25rem) 0;
    }

    .part-of-speech {
      font-weight: 600;
      color: var(--color-text);
      font-size: var(--text-base, 1.0625rem);
    }

    .parsing-fields {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-3, 0.75rem);
    }

    .field {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-1, 0.25rem);
      font-size: var(--text-base, 1.0625rem);
    }

    .field-label {
      color: var(--color-text-muted);
      font-size: var(--text-sm, 0.9375rem);
    }

    .field-value {
      color: var(--color-text);
    }
  `;
}

customElements.define('morph-results', MorphResults);
