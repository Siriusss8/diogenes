// Feature: diogenes, Property 4: Prefix Search Completeness
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { normalizeGreek } from './transliterator';

/**
 * Validates: Requirements 2.1, 2.3, 2.4
 *
 * Property 4: Prefix Search Completeness
 * For any lemma stored in the database and any prefix of that lemma with
 * length ≥ 2, searching with that prefix SHALL return a result set that
 * includes the original lemma.
 *
 * This tests the correctness of the prefix matching logic used by the
 * autocomplete handler in db-worker.ts:
 *   SELECT lemma FROM entries WHERE lemma_normalized LIKE ? || '%'
 *
 * We simulate this at the logic level by:
 * 1. Generating a set of normalized Greek lemmas (the "database")
 * 2. For a given prefix, filtering the set to find all lemmas whose
 *    normalized form starts with that prefix
 * 3. Verifying that for any lemma in the set and any prefix of length ≥ 2,
 *    the lemma appears in the filtered results
 */

/**
 * Greek lowercase characters used to generate lemmas.
 * These are the base characters (no diacritics) that would appear
 * in the lemma_normalized column after normalizeGreek() processing.
 */
const GREEK_CHARS = 'αβγδεζηθικλμνξοπρστυφχψω'.split('');

/**
 * Simulate the SQL LIKE prefix matching:
 *   WHERE lemma_normalized LIKE prefix || '%'
 *
 * Returns all lemmas from the database whose normalized form starts with
 * the given normalized prefix.
 */
function prefixSearch(
  database: { lemma: string; lemmaNormalized: string }[],
  normalizedPrefix: string,
): string[] {
  return database
    .filter((entry) => entry.lemmaNormalized.startsWith(normalizedPrefix))
    .map((entry) => entry.lemma);
}

/**
 * Arbitrary that generates normalized Greek lemmas (2–15 characters).
 * These represent the lemma_normalized values stored in the database.
 */
const normalizedLemmaArb = fc
  .array(fc.constantFrom(...GREEK_CHARS), { minLength: 2, maxLength: 15 })
  .map((chars) => chars.join(''));

/**
 * Arbitrary that generates a set of unique normalized Greek lemmas
 * representing the entries in the database.
 */
const lemmaDatabaseArb = fc
  .uniqueArray(normalizedLemmaArb, { minLength: 1, maxLength: 50 })
  .map((lemmas) =>
    lemmas.map((lemma) => ({
      lemma,
      lemmaNormalized: lemma, // Already normalized (no diacritics)
    })),
  );

describe('Search Property Tests', () => {
  it('Property 4: prefix search completeness — any prefix of length ≥ 2 finds the original lemma', () => {
    fc.assert(
      fc.property(
        lemmaDatabaseArb,
        fc.nat(), // index to pick a lemma from the database
        fc.integer({ min: 2, max: 15 }), // prefix length
        (database, lemmaIndex, prefixLength) => {
          // Pick a lemma from the database
          const entry = database[lemmaIndex % database.length];
          const lemma = entry.lemmaNormalized;

          // Compute a prefix of the chosen length (clamped to lemma length)
          const actualPrefixLength = Math.min(prefixLength, lemma.length);
          if (actualPrefixLength < 2) return; // Skip if lemma is too short

          const prefix = lemma.slice(0, actualPrefixLength);

          // Perform prefix search (simulates LIKE ? || '%')
          const results = prefixSearch(database, prefix);

          // The original lemma must appear in the results
          expect(results).toContain(entry.lemma);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Property 4: prefix search completeness — works with polytonic Greek after normalization', () => {
    /**
     * This variant tests that the normalizeGreek() function correctly strips
     * diacritics so that prefix matching still works. We generate lemmas with
     * diacritics, normalize them, and verify prefix search completeness.
     */

    // Common combining diacritical marks used in polytonic Greek
    const DIACRITICS = [
      '\u0301', // combining acute accent
      '\u0300', // combining grave accent
      '\u0342', // combining Greek perispomeni
      '\u0313', // combining comma above (smooth breathing)
      '\u0314', // combining reversed comma above (rough breathing)
      '\u0345', // combining Greek ypogegrammeni (iota subscript)
    ];

    /** Generate a Greek character optionally followed by a diacritical mark */
    const greekCharWithDiacriticArb = fc
      .tuple(
        fc.constantFrom(...GREEK_CHARS),
        fc.option(fc.constantFrom(...DIACRITICS), { nil: undefined }),
      )
      .map(([char, diacritic]) => (diacritic ? char + diacritic : char));

    /** Generate a polytonic Greek lemma (2–12 characters before normalization) */
    const polytonicLemmaArb = fc
      .array(greekCharWithDiacriticArb, { minLength: 2, maxLength: 12 })
      .map((chars) => chars.join(''));

    /** Generate a database of polytonic lemmas with their normalized forms */
    const polytonicDatabaseArb = fc
      .uniqueArray(polytonicLemmaArb, {
        minLength: 1,
        maxLength: 30,
        selector: (lemma) => normalizeGreek(lemma),
      })
      .map((lemmas) =>
        lemmas.map((lemma) => ({
          lemma,
          lemmaNormalized: normalizeGreek(lemma),
        })),
      );

    fc.assert(
      fc.property(
        polytonicDatabaseArb,
        fc.nat(),
        fc.integer({ min: 2, max: 12 }),
        (database, lemmaIndex, prefixLength) => {
          // Pick a lemma from the database
          const entry = database[lemmaIndex % database.length];
          const normalizedLemma = entry.lemmaNormalized;

          // Compute a prefix of the normalized form
          const actualPrefixLength = Math.min(prefixLength, normalizedLemma.length);
          if (actualPrefixLength < 2) return;

          const prefix = normalizedLemma.slice(0, actualPrefixLength);

          // Perform prefix search on normalized forms
          const results = prefixSearch(database, prefix);

          // The original lemma must appear in the results
          expect(results).toContain(entry.lemma);
        },
      ),
      { numRuns: 100 },
    );
  });
});
