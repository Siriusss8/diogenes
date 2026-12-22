// Feature: diogenes, Property 6: Entry Rendering Completeness
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 9.4**

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import type { DictionaryEntry, Sense, Citation } from '@/types/index';
import './dict-entry';
import { DictEntry } from './dict-entry';

// --- Generators ---

const GREEK_CHARS = 'αβγδεζηθικλμνξοπρστυφχψωάέήίόύώὰὲὴὶὸὺὼᾶῆῖῦῶἀἁἐἑἠἡἰἱὀὁὐὑὠὡ'.split('');

/** Generate a Greek lemma string (1-15 chars from Greek alphabet including diacritics) */
const greekLemmaArb = fc
  .array(fc.constantFrom(...GREEK_CHARS), { minLength: 1, maxLength: 15 })
  .map(chars => chars.join(''));

/** Generate an optional short definition (string or null) */
const shortDefArb = fc.oneof(
  fc.constant(null),
  fc.string({ minLength: 1, maxLength: 80 })
);

/** Generate a citation */
const citationArb: fc.Arbitrary<Citation> = fc.record({
  author: fc.string({ minLength: 1, maxLength: 20 }),
  work: fc.string({ minLength: 1, maxLength: 30 }),
  reference: fc.string({ minLength: 1, maxLength: 15 }),
  text: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: undefined }),
});

/** Generate a leaf sense (no subsenses) */
const leafSenseArb = (level: number): fc.Arbitrary<Sense> => fc.record({
  level: fc.constant(level),
  label: fc.string({ minLength: 1, maxLength: 5 }),
  definition: fc.string({ minLength: 1, maxLength: 100 }),
  subsenses: fc.constant([]),
  citations: fc.array(citationArb, { minLength: 0, maxLength: 2 }),
});

/** Generate a sense with possible subsenses (up to 2 levels deep) */
const senseArb: fc.Arbitrary<Sense> = fc.record({
  level: fc.constant(1),
  label: fc.string({ minLength: 1, maxLength: 5 }),
  definition: fc.string({ minLength: 1, maxLength: 100 }),
  subsenses: fc.array(leafSenseArb(2), { minLength: 0, maxLength: 3 }),
  citations: fc.array(citationArb, { minLength: 0, maxLength: 2 }),
});

/** Generate 0-3 distinct cross-references (the component drops duplicates) */
const crossRefsArb = fc.uniqueArray(greekLemmaArb, { minLength: 0, maxLength: 3 });

/** Generate a source string */
const sourceArb = fc.constantFrom('lsj', 'shortdefs');

/** Generate a full DictionaryEntry */
const dictionaryEntryArb: fc.Arbitrary<DictionaryEntry> = fc.record({
  id: fc.nat(),
  lemma: greekLemmaArb,
  lemmaNormalized: greekLemmaArb,
  shortDef: shortDefArb,
  grammar: fc.oneof(fc.constant(null), fc.string({ minLength: 1, maxLength: 30 })),
  senses: fc.array(senseArb, { minLength: 1, maxLength: 5 }),
  citations: fc.array(citationArb, { minLength: 0, maxLength: 2 }),
  crossRefs: crossRefsArb,
  source: sourceArb,
});

// --- Helpers ---

function createComponent(entry: DictionaryEntry): DictEntry {
  const el = document.createElement('dict-entry') as DictEntry;
  document.body.appendChild(el);
  el.entry = entry;
  return el;
}

function getShadow(el: DictEntry): ShadowRoot {
  return el.shadowRoot!;
}

// --- Property Tests ---

describe('Property 6: Entry Rendering Completeness', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('(a) headword with all polytonic diacritics preserved', { timeout: 15000 }, () => {
    fc.assert(
      fc.property(dictionaryEntryArb, (entry) => {
        const el = createComponent(entry);
        const shadow = getShadow(el);

        const headword = shadow.querySelector('.headword');
        expect(headword).not.toBeNull();
        expect(headword!.textContent).toBe(entry.lemma);
        expect(headword!.getAttribute('lang')).toBe('grc');

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  });

  it('(b) short definition before sense hierarchy when shortDef is non-null', { timeout: 15000 }, () => {
    fc.assert(
      fc.property(dictionaryEntryArb, (entry) => {
        const el = createComponent(entry);
        const shadow = getShadow(el);

        if (entry.shortDef !== null) {
          const shortDef = shadow.querySelector('.short-def');
          expect(shortDef).not.toBeNull();
          expect(shortDef!.textContent).toBe(entry.shortDef);

          // Verify short-def appears before senses in DOM order
          const senses = shadow.querySelector('.senses');
          if (senses) {
            const allNodes = Array.from(shadow.querySelectorAll('.short-def, .senses'));
            const shortDefIndex = allNodes.indexOf(shortDef!);
            const sensesIndex = allNodes.indexOf(senses);
            expect(shortDefIndex).toBeLessThan(sensesIndex);
          }
        } else {
          const shortDef = shadow.querySelector('.short-def');
          expect(shortDef).toBeNull();
        }

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  });

  it('(c) nested DOM elements reflecting the sense tree depth', { timeout: 15000 }, () => {
    fc.assert(
      fc.property(dictionaryEntryArb, (entry) => {
        const el = createComponent(entry);
        const shadow = getShadow(el);

        const sensesSection = shadow.querySelector('.senses');
        expect(sensesSection).not.toBeNull();

        // Each top-level sense should be rendered
        const topLevelSenses = shadow.querySelectorAll('.senses > .sense, .senses > details.sense');
        expect(topLevelSenses.length).toBe(entry.senses.length);

        // For senses with subsenses, verify nesting exists
        for (const sense of entry.senses) {
          if (sense.subsenses.length > 0) {
            // Should be rendered as a <details> element with nested content
            const detailsElements = shadow.querySelectorAll('details.sense');
            expect(detailsElements.length).toBeGreaterThan(0);
          }
        }

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  });

  it('(d) an anchor element for each cross-reference', { timeout: 15000 }, () => {
    fc.assert(
      fc.property(dictionaryEntryArb, (entry) => {
        const el = createComponent(entry);
        const shadow = getShadow(el);

        if (entry.crossRefs.length > 0) {
          const links = shadow.querySelectorAll('.cross-ref-link');
          expect(links.length).toBe(entry.crossRefs.length);

          // Each cross-ref should have a corresponding anchor
          entry.crossRefs.forEach((ref, i) => {
            expect(links[i].textContent).toBe(ref);
            expect(links[i].tagName.toLowerCase()).toBe('a');
            expect(links[i].getAttribute('data-lemma')).toBe(ref);
          });
        } else {
          const crossRefsSection = shadow.querySelector('.cross-refs');
          expect(crossRefsSection).toBeNull();
        }

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  });

  it('(e) a source indicator matching the entry source field', { timeout: 15000 }, () => {
    fc.assert(
      fc.property(dictionaryEntryArb, (entry) => {
        const el = createComponent(entry);
        const shadow = getShadow(el);

        const badge = shadow.querySelector('.source-badge');
        expect(badge).not.toBeNull();
        expect(badge!.textContent).toBe(entry.source.toUpperCase());
        expect(badge!.getAttribute('aria-label')).toBe(`Source: ${entry.source}`);

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  });
});
