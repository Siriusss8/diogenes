// Feature: diogenes, Property 8: Morphology Rendering with Grouping
// **Validates: Requirements 4.2, 4.3**

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import type { MorphAnalysis, MorphParsing } from '@/types/index';
import './morph-results';
import { MorphResults } from './morph-results';

// --- Generators ---

const GREEK_CHARS = 'αβγδεζηθικλμνξοπρστυφχψωάέήίόύώ'.split('');

/** Generate a Greek string (1-12 chars) for lemma/form */
const greekStringArb = fc
  .array(fc.constantFrom(...GREEK_CHARS), { minLength: 1, maxLength: 12 })
  .map(chars => chars.join(''));

/** Generate a part of speech */
const partOfSpeechArb = fc.constantFrom(
  'noun', 'verb', 'adjective', 'adverb', 'pronoun',
  'preposition', 'conjunction', 'particle', 'article'
);

/** Generate an optional parsing field value */
const optionalFieldArb = fc.option(
  fc.constantFrom(
    'present', 'imperfect', 'future', 'aorist', 'perfect', 'pluperfect',
    'indicative', 'subjunctive', 'optative', 'imperative', 'infinitive', 'participle',
    'active', 'middle', 'passive',
    '1st', '2nd', '3rd',
    'singular', 'dual', 'plural',
    'nominative', 'genitive', 'dative', 'accusative', 'vocative',
    'masculine', 'feminine', 'neuter',
    'positive', 'comparative', 'superlative'
  ),
  { nil: undefined }
);

/** Generate a MorphParsing with at least some fields set */
const morphParsingArb: fc.Arbitrary<MorphParsing> = fc.record({
  tense: optionalFieldArb,
  mood: optionalFieldArb,
  voice: optionalFieldArb,
  person: optionalFieldArb,
  number: optionalFieldArb,
  case: optionalFieldArb,
  gender: optionalFieldArb,
  degree: optionalFieldArb,
});

/** Generate a MorphAnalysis with a specific lemma */
function morphAnalysisWithLemma(lemma: string): fc.Arbitrary<MorphAnalysis> {
  return fc.record({
    form: greekStringArb,
    lemma: fc.constant(lemma),
    partOfSpeech: partOfSpeechArb,
    parsing: morphParsingArb,
  });
}

/**
 * Generate a list of MorphAnalysis objects with exactly N distinct lemmas.
 * Each lemma gets 1-3 analyses assigned to it.
 */
function morphAnalysesWithNLemmas(n: number): fc.Arbitrary<MorphAnalysis[]> {
  // Generate N distinct lemmas
  return fc.array(greekStringArb, { minLength: n, maxLength: n })
    .chain(lemmas => {
      // Deduplicate: ensure we have exactly N distinct lemmas
      const distinctLemmas = [...new Set(lemmas)];
      if (distinctLemmas.length < n) {
        // Pad with suffixed lemmas to ensure N distinct
        while (distinctLemmas.length < n) {
          const suffix = distinctLemmas.length.toString();
          distinctLemmas.push(lemmas[0] + suffix);
        }
      }
      const finalLemmas = distinctLemmas.slice(0, n);

      // For each lemma, generate 1-3 analyses
      const analysisArbs = finalLemmas.map(lemma =>
        fc.array(morphAnalysisWithLemma(lemma), { minLength: 1, maxLength: 3 })
      );

      return fc.tuple(...analysisArbs).map(groups => groups.flat());
    });
}

/**
 * Generate a list of MorphAnalysis with a random number of distinct lemmas (1-8).
 * Uses uniqueArray for lemmas to guarantee distinctness.
 */
const morphAnalysesArb: fc.Arbitrary<{ analyses: MorphAnalysis[]; expectedGroups: number }> =
  fc.integer({ min: 1, max: 8 }).chain(n =>
    fc.uniqueArray(greekStringArb, { minLength: n, maxLength: n, comparator: (a, b) => a === b })
      .chain(lemmas => {
        const analysisArbs = lemmas.map(lemma =>
          fc.array(morphAnalysisWithLemma(lemma), { minLength: 1, maxLength: 3 })
        );
        return fc.tuple(...analysisArbs).map(groups => ({
          analyses: groups.flat(),
          expectedGroups: lemmas.length,
        }));
      })
  );

// --- Helpers ---

function createComponent(): MorphResults {
  const el = document.createElement('morph-results') as MorphResults;
  document.body.appendChild(el);
  return el;
}

function getShadow(el: MorphResults): ShadowRoot {
  return el.shadowRoot!;
}

function getNonNullParsingFields(parsing: MorphParsing): string[] {
  const fields: string[] = [];
  if (parsing.tense) fields.push('tense');
  if (parsing.mood) fields.push('mood');
  if (parsing.voice) fields.push('voice');
  if (parsing.person) fields.push('person');
  if (parsing.number) fields.push('number');
  if (parsing.case) fields.push('case');
  if (parsing.gender) fields.push('gender');
  if (parsing.degree) fields.push('degree');
  return fields;
}

// --- Property Tests ---

describe('Property 8: Morphology Rendering with Grouping', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('rendered output has exactly N .lemma-group elements for N distinct lemmas', () => {
    fc.assert(
      fc.property(morphAnalysesArb, ({ analyses, expectedGroups }) => {
        const el = createComponent();
        el.analyses = analyses;
        const shadow = getShadow(el);

        const groups = shadow.querySelectorAll('.lemma-group');
        expect(groups.length).toBe(expectedGroups);

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  }, 30000);

  it('each group displays the lemma text', () => {
    fc.assert(
      fc.property(morphAnalysesArb, ({ analyses }) => {
        const el = createComponent();
        el.analyses = analyses;
        const shadow = getShadow(el);

        // Collect distinct lemmas in order of first appearance
        const distinctLemmas: string[] = [];
        for (const a of analyses) {
          if (!distinctLemmas.includes(a.lemma)) {
            distinctLemmas.push(a.lemma);
          }
        }

        const buttons = shadow.querySelectorAll('.lemma-button');
        expect(buttons.length).toBe(distinctLemmas.length);

        distinctLemmas.forEach((lemma, i) => {
          expect(buttons[i].textContent!.trim()).toBe(lemma);
        });

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  }, 30000);

  it('each group displays part of speech for all associated analyses', () => {
    fc.assert(
      fc.property(morphAnalysesArb, ({ analyses }) => {
        const el = createComponent();
        el.analyses = analyses;
        const shadow = getShadow(el);

        // Group analyses by lemma in order of first appearance
        const grouped = new Map<string, MorphAnalysis[]>();
        for (const a of analyses) {
          const existing = grouped.get(a.lemma);
          if (existing) {
            existing.push(a);
          } else {
            grouped.set(a.lemma, [a]);
          }
        }

        const groups = shadow.querySelectorAll('.lemma-group');
        let groupIndex = 0;
        for (const [, groupAnalyses] of grouped) {
          const group = groups[groupIndex];
          const posElements = group.querySelectorAll('.part-of-speech');
          expect(posElements.length).toBe(groupAnalyses.length);

          groupAnalyses.forEach((analysis, i) => {
            expect(posElements[i].textContent!.trim()).toBe(analysis.partOfSpeech);
          });

          groupIndex++;
        }

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  }, 30000);

  it('each group displays all non-null grammatical parsing fields for each analysis', () => {
    fc.assert(
      fc.property(morphAnalysesArb, ({ analyses }) => {
        const el = createComponent();
        el.analyses = analyses;
        const shadow = getShadow(el);

        // Group analyses by lemma in order of first appearance
        const grouped = new Map<string, MorphAnalysis[]>();
        for (const a of analyses) {
          const existing = grouped.get(a.lemma);
          if (existing) {
            existing.push(a);
          } else {
            grouped.set(a.lemma, [a]);
          }
        }

        const groups = shadow.querySelectorAll('.lemma-group');
        let groupIndex = 0;
        for (const [, groupAnalyses] of grouped) {
          const group = groups[groupIndex];
          const analysisItems = group.querySelectorAll('.analysis-item');
          expect(analysisItems.length).toBe(groupAnalyses.length);

          groupAnalyses.forEach((analysis, i) => {
            const item = analysisItems[i];
            const expectedFields = getNonNullParsingFields(analysis.parsing);
            const renderedLabels = Array.from(item.querySelectorAll('.field-label'))
              .map(l => l.textContent!.trim().toLowerCase());

            // Verify all expected fields are rendered
            expect(renderedLabels.length).toBe(expectedFields.length);
            for (const field of expectedFields) {
              expect(renderedLabels).toContain(field);
            }

            // Verify field values match
            const renderedValues = Array.from(item.querySelectorAll('.field-value'))
              .map(v => v.textContent!.trim());

            for (const field of expectedFields) {
              const value = analysis.parsing[field as keyof MorphParsing];
              expect(renderedValues).toContain(value);
            }
          });

          groupIndex++;
        }

        document.body.innerHTML = '';
      }),
      { numRuns: 100 }
    );
  }, 30000);
});
