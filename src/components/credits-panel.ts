import { BOX_SIZING } from '@/styles/box-sizing';

/**
 * `<credits-panel>` Web Component
 *
 * Displays attribution and credits for all third-party data sources
 * used by Diogenes: Perseus Digital Library (LSJ), helmadik/shortdefs,
 * and Morpheus morphological data.
 *
 * Requirements: 9.1, 9.2, 9.3
 */
export class CreditsPanel extends HTMLElement {
  private _shadow: ShadowRoot;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.render();
  }

  private render(): void {
    this._shadow.innerHTML = `
      <style>${CreditsPanel.styles}</style>
      <section class="credits-panel" aria-label="Credits and attribution">
        <h2 class="credits-heading">Data Sources</h2>
        <ul class="credits-list" role="list">
          <li class="credit-item">
            <h3 class="source-name">Perseus Digital Library — LSJ Lexicon</h3>
            <p class="source-description">
              The Liddell-Scott-Jones Greek-English Lexicon, digitized by the
              <a href="https://www.perseus.tufts.edu/" target="_blank" rel="noopener noreferrer">Perseus Digital Library</a>
              at Tufts University.
            </p>
            <p class="source-license">License: <span class="license-badge">CC-BY-SA 3.0</span></p>
            <a class="source-link" href="https://github.com/PerseusDL/lexica" target="_blank" rel="noopener noreferrer">
              github.com/PerseusDL/lexica
            </a>
          </li>
          <li class="credit-item">
            <h3 class="source-name">helmadik/shortdefs — Short Definitions</h3>
            <p class="source-description">
              Concise English glosses for Ancient Greek headwords, compiled by
              <a href="https://github.com/helmadik/shortdefs" target="_blank" rel="noopener noreferrer">helmadik</a>.
            </p>
            <p class="source-license">License: <span class="license-badge">Public Domain</span></p>
            <a class="source-link" href="https://github.com/helmadik/shortdefs" target="_blank" rel="noopener noreferrer">
              github.com/helmadik/shortdefs
            </a>
          </li>
          <li class="credit-item">
            <h3 class="source-name">Morpheus — Morphological Data</h3>
            <p class="source-description">
              Morphological analysis engine and inflection data from the
              <a href="https://github.com/PerseusDL/morpheus" target="_blank" rel="noopener noreferrer">Morpheus</a>
              project at Perseus Digital Library.
            </p>
            <p class="source-license">License: <span class="license-badge">GPL 2.0</span></p>
            <a class="source-link" href="https://github.com/PerseusDL/morpheus" target="_blank" rel="noopener noreferrer">
              github.com/PerseusDL/morpheus
            </a>
          </li>
        </ul>
        <div class="notice-ref">
          <p>See the <a href="https://github.com/Siriusss8/diogenes/blob/main/NOTICE" target="_blank" rel="noopener noreferrer"><code>NOTICE</code></a> file for full licensing details.</p>
        </div>
      </section>
    `;
  }

  private static readonly styles = `${BOX_SIZING}
    :host {
      display: block;
      font-family: var(--font-ui, system-ui, -apple-system, sans-serif);
      color: var(--color-text, #212529);
      line-height: var(--leading-normal, 1.5);
    }

    .credits-panel {
      padding: var(--space-4, 1rem);
      max-width: 640px;
    }

    .credits-heading {
      font-size: var(--text-xl, 1.25rem);
      font-weight: 700;
      margin: 0 0 var(--space-4, 1rem) 0;
      color: var(--color-text, #212529);
    }

    .credits-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .credit-item {
      padding: var(--space-4, 1rem);
      margin-bottom: var(--space-3, 0.75rem);
      background: var(--color-bg-secondary, #f8f9fa);
      border-radius: var(--radius-md, 0.5rem);
      border-left: 3px solid var(--color-primary, #4c6ef5);
    }

    .credit-item:last-child {
      margin-bottom: 0;
    }

    .source-name {
      font-size: var(--text-base, 1rem);
      font-weight: 600;
      margin: 0 0 var(--space-2, 0.5rem) 0;
      color: var(--color-text, #212529);
    }

    .source-description {
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-text-secondary, #495057);
      margin: 0 0 var(--space-2, 0.5rem) 0;
    }

    .source-description a {
      color: var(--color-primary, #4c6ef5);
      text-decoration: underline;
    }

    @media (hover: hover) and (pointer: fine) {
      .source-description a:hover {
        color: var(--color-primary-hover, #364fc7);
      }

      .source-link:hover {
        text-decoration: underline;
        color: var(--color-primary-hover, #364fc7);
      }
    }

    .source-license {
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-text-secondary, #495057);
      margin: 0 0 var(--space-2, 0.5rem) 0;
    }

    .license-badge {
      display: inline-block;
      font-size: var(--text-xs, 0.75rem);
      font-weight: 600;
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      background: var(--color-surface, #ffffff);
      border: 1px solid var(--color-border, #dee2e6);
      border-radius: var(--radius-sm, 0.25rem);
      color: var(--color-text-secondary, #495057);
    }

    .source-link {
      display: inline-block;
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-primary, #4c6ef5);
      text-decoration: none;
      padding: var(--space-1, 0.25rem) 0;
      min-height: var(--tap-target-min, 44px);
      display: inline-flex;
      align-items: center;
    }

    .source-link:focus-visible {
      outline: 2px solid var(--color-border-focus, #4c6ef5);
      outline-offset: 2px;
      border-radius: var(--radius-sm, 0.25rem);
    }

    .notice-ref {
      margin-top: var(--space-4, 1rem);
      padding-top: var(--space-4, 1rem);
      border-top: 1px solid var(--color-border, #dee2e6);
      font-size: var(--text-sm, 0.875rem);
      color: var(--color-text-muted, #6c757d);
    }

    .notice-ref p {
      margin: 0;
    }

    .notice-ref code {
      font-family: var(--font-mono, 'Fira Code', monospace);
      font-size: var(--text-xs, 0.75rem);
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      background: var(--color-surface, #ffffff);
      border: 1px solid var(--color-border, #dee2e6);
      border-radius: var(--radius-sm, 0.25rem);
    }
  `;
}

customElements.define('credits-panel', CreditsPanel);
