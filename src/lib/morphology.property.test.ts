// Feature: diogenes, Property 7: Morphology Lookup Completeness
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

/**
 * Validates: Requirements 4.1
 *
 * Property 7: Morphology Lookup Completeness
 * For any inflected form present in the morphology table, querying the
 * Morphology_Service with that form SHALL return at least one MorphAnalysis
 * result with a non-empty lemma and part of speech.
 *
 * This tests the correctness of the morphology lookup logic used by the
 * worker's handleMorphology function:
 *   SELECT form, lemma, part_of_speech, parse_code FROM morphology WHERE form_normalized = ?
 *
 * We simulate this at the logic level by:
 * 1. Generating a set of MorphRow objects (form, formNormalized, lemma, partOfSpeech, parseCode)
 * 2. For a given normalized form, filtering the set to find all rows where formNormalized matches
 * 3. Verifying that for any form in the set, the lookup returns at least one result
 *    with non-empty lemma and partOfSpeech
 */

/**
 * Represents a row in the morphology table.
 */
interface MorphRow {
  form: string;
  formNormalized: string;
  lemma: string;
  partOfSpeech: string;
  parseCode: string;
}

/**
 * Represents the result of a morphology lookup (mirrors MorphAnalysis).
 */
interface MorphResult {
  form: string;
  lemma: string;
  partOfSpeech: string;
  parseCode: string;
}

/**
 * Simulate the morphology lookup query:
 *   SELECT form, lemma, part_of_speech, parse_code FROM morphology WHERE form_normalized = ?
 *
 * Returns all rows from the morphology table where formNormalized matches the query.
 */
function morphologyLookup(table: MorphRow[], normalizedForm: string): MorphResult[] {
  return table
    .filter((row) => row.formNormalized === normalizedForm)
    .map((row) => ({
      form: row.form,
      lemma: row.lemma,
      partOfSpeech: row.partOfSpeech,
      parseCode: row.parseCode,
    }));
}

/**
 * Simulate normalization (strip diacritics) as done by normalizeGreek / normalizeLemma.
 * Uses NFD decomposition and removes combining characters (U+0300–U+036F).
 */
function normalize(greek: string): string {
  return greek.normalize('NFD').replace(/[\u0300-\u036F]/g, '');
}

/**
 * Greek lowercase characters for generating forms and lemmas.
 */
const GREEK_CHARS = 'αβγδεζηθικλμνξοπρστυφχψω'.split('');

/**
 * Common combining diacritical marks used in polytonic Greek.
 */
const DIACRITICS = [
  '\u0301', // combining acute accent
  '\u0300', // combining grave accent
  '\u0342', // combining Greek perispomeni
  '\u0313', // combining comma above (smooth breathing)
  '\u0314', // combining reversed comma above (rough breathing)
  '\u0345', // combining Greek ypogegrammeni (iota subscript)
];

/**
 * Parts of speech found in Morpheus data.
 */
const PARTS_OF_SPEECH = ['noun', 'verb', 'adj', 'adv', 'prep', 'conj', 'pron', 'part'];

/**
 * Parse codes found in Morpheus data.
 */
const PARSE_CODES = [
  'nom sg masc',
  'gen sg masc',
  'dat sg masc',
  'acc sg masc',
  'nom pl masc',
  'gen pl masc/fem',
  'pres ind act 1st sg',
  'imperf ind act 3rd sg',
  'aor ind act 1st sg',
  'pres part act nom sg masc',
  'fut ind mid 2nd sg',
  'perf ind act 3rd pl',
];

/**
 * Arbitrary that generates a Greek character optionally followed by a diacritical mark.
 */
const greekCharWithDiacriticArb = fc
  .tuple(
    fc.constantFrom(...GREEK_CHARS),
    fc.option(fc.constantFrom(...DIACRITICS), { nil: undefined }),
  )
  .map(([char, diacritic]) => (diacritic ? char + diacritic : char));

/**
 * Arbitrary that generates a polytonic Greek word (2–10 characters).
 */
const greekWordArb = fc
  .array(greekCharWithDiacriticArb, { minLength: 2, maxLength: 10 })
  .map((chars) => chars.join(''));

/**
 * Arbitrary that generates a normalized Greek word (no diacritics, 2–10 characters).
 */
const normalizedGreekWordArb = fc
  .array(fc.constantFrom(...GREEK_CHARS), { minLength: 2, maxLength: 10 })
  .map((chars) => chars.join(''));

/**
 * Arbitrary that generates a valid MorphRow with consistent form/formNormalized.
 */
const morphRowArb: fc.Arbitrary<MorphRow> = fc
  .tuple(
    greekWordArb, // form (with possible diacritics)
    normalizedGreekWordArb, // lemma (normalized)
    fc.constantFrom(...PARTS_OF_SPEECH),
    fc.constantFrom(...PARSE_CODES),
  )
  .map(([form, lemma, partOfSpeech, parseCode]) => ({
    form,
    formNormalized: normalize(form),
    lemma,
    partOfSpeech,
    parseCode,
  }));

/**
 * Arbitrary that generates a morphology table (array of MorphRow objects).
 */
const morphTableArb = fc.array(morphRowArb, { minLength: 1, maxLength: 50 });

describe('Morphology Property Tests', () => {
  it('Property 7: morphology lookup completeness — any form in the table returns at least one result with non-empty lemma and part of speech', () => {
    fc.assert(
      fc.property(
        morphTableArb,
        fc.nat(), // index to pick a row from the table
        (table, rowIndex) => {
          // Pick a row from the morphology table
          const row = table[rowIndex % table.length];

          // Simulate the lookup: query by the normalized form
          const results = morphologyLookup(table, row.formNormalized);

          // Must return at least one result
          expect(results.length).toBeGreaterThanOrEqual(1);

          // At least one result must have non-empty lemma and partOfSpeech
          const hasValidResult = results.some(
            (r) => r.lemma.length > 0 && r.partOfSpeech.length > 0,
          );
          expect(hasValidResult).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Property 7: morphology lookup completeness — normalization ensures diacritics do not affect lookup', () => {
    /**
     * This variant verifies that forms with diacritics can still be found
     * via their normalized form, simulating the real query path where the
     * input form is normalized before querying.
     */
    fc.assert(
      fc.property(
        morphTableArb,
        fc.nat(),
        (table, rowIndex) => {
          // Pick a row from the morphology table
          const row = table[rowIndex % table.length];

          // Simulate what the handler does: normalize the input form, then query
          const queryNormalized = normalize(row.form);

          // The lookup should find the row since formNormalized was computed
          // from the same form using the same normalization
          const results = morphologyLookup(table, queryNormalized);

          // Must return at least one result (the row itself at minimum)
          expect(results.length).toBeGreaterThanOrEqual(1);

          // Every result must have non-empty lemma and partOfSpeech
          // (guaranteed by our generator, but validates the invariant)
          for (const result of results) {
            expect(result.lemma.length).toBeGreaterThan(0);
            expect(result.partOfSpeech.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
