// Feature: diogenes, Property 5: Transliteration Search Equivalence
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { toGreek, normalizeForm, normalizeGreek } from './transliterator';

/**
 * Validates: Requirements 2.2
 *
 * Property 5: Transliteration Search Equivalence
 * For any Greek lemma, converting it to its Latin transliteration and then
 * converting back to Greek via toGreek() should produce a string that, when
 * normalized, matches the normalized original.
 *
 * This tests the round-trip property of the transliteration system for search
 * purposes: Greek → Latin (reverse mapping) → Greek (toGreek) should be
 * equivalent after normalization.
 */

/**
 * Reverse mapping from Greek characters to their canonical Latin transliteration.
 * This is the inverse of the toGreek() mapping, using the canonical Latin form
 * for each Greek character.
 */
const GREEK_TO_LATIN: ReadonlyMap<string, string> = new Map([
  ['α', 'a'],
  ['β', 'b'],
  ['γ', 'g'],
  ['δ', 'd'],
  ['ε', 'e'],
  ['ζ', 'z'],
  ['η', 'h'],
  ['θ', 'th'],
  ['ι', 'i'],
  ['κ', 'k'],
  ['λ', 'l'],
  ['μ', 'm'],
  ['ν', 'n'],
  ['ξ', 'x'],
  ['ο', 'o'],
  ['π', 'p'],
  ['ρ', 'r'],
  ['σ', 's'],
  ['τ', 't'],
  ['υ', 'u'],
  ['φ', 'ph'],
  ['χ', 'ch'],
  ['ψ', 'ps'],
  ['ω', 'w'],
]);

/**
 * Convert a Greek string to its Latin transliteration using the reverse mapping.
 * Characters not in the mapping are passed through unchanged.
 */
function greekToLatin(greek: string): string {
  let result = '';
  for (const char of greek) {
    const mapped = GREEK_TO_LATIN.get(char);
    result += mapped ?? char;
  }
  return result;
}

/**
 * Ambiguous Greek bigrams that produce Latin digraphs when reverse-mapped.
 * These sequences break the round-trip because toGreek() interprets the
 * Latin digraph as a single Greek character:
 * - πσ → "ps" → ψ (not πσ)
 * - τη → "th" → θ (not τη)
 * - πη → "ph" → φ (not πη)
 */
const AMBIGUOUS_BIGRAMS = ['πσ', 'τη', 'πη'];

/**
 * Check if a Greek string contains any ambiguous bigrams that would
 * cause the round-trip to fail due to digraph interpretation.
 */
function containsAmbiguousBigram(s: string): boolean {
  return AMBIGUOUS_BIGRAMS.some((bigram) => s.includes(bigram));
}

/**
 * Arbitrary that generates strings composed of the basic Greek lowercase
 * alphabet (α through ω, the 24 standard letters), filtered to exclude
 * strings containing ambiguous bigrams that map to Latin digraphs.
 *
 * This ensures the round-trip property holds: the generated strings have
 * unambiguous Latin representations that toGreek() can correctly invert.
 */
const greekChars = 'αβγδεζηθικλμνξοπρστυφχψω'.split('');
const greekStringArb = fc
  .array(fc.constantFrom(...greekChars), { minLength: 1, maxLength: 30 })
  .map((chars) => chars.join(''))
  .filter((s) => !containsAmbiguousBigram(s));

describe('Transliterator Property Tests', () => {
  it('Property 5: round-trip transliteration preserves normalized Greek', () => {
    fc.assert(
      fc.property(greekStringArb, (greekInput) => {
        // Step 1: Normalize the original Greek string
        const normalizedOriginal = normalizeGreek(greekInput);

        // Step 2: Convert normalized Greek to Latin (reverse mapping)
        const latinForm = greekToLatin(normalizedOriginal);

        // Step 3: Convert Latin back to Greek via toGreek()
        const roundTripped = toGreek(latinForm);

        // Step 4: Normalize the round-tripped result
        const normalizedRoundTripped = normalizeGreek(roundTripped);

        // Step 5: Verify equivalence
        expect(normalizedRoundTripped).toBe(normalizedOriginal);
      }),
      { numRuns: 100 }
    );
  });
});

describe('normalizeForm', () => {
  it('should ignore accents, capitals and hyphens, and write elision marks one way', () => {
    const letters = fc.array(fc.constantFrom(...'αβγδεζηθικλμνξοπρστυφχψω'), { minLength: 1, maxLength: 10 });
    const extras = fc.array(fc.constantFrom('', '\u0301', '\u0342', '\u0313', '\u0345', '\u0304', '-'), { minLength: 10, maxLength: 10 });
    fc.assert(fc.property(letters, extras, fc.boolean(), fc.constantFrom('', '’', "'", '᾽', 'ʼ'), (chars, marks, upper, end) => {
      const written = chars.map((char, i) => (upper ? char.toUpperCase() : char) + marks[i]).join('').normalize('NFC') + end;
      expect(normalizeForm(written)).toBe(chars.join('') + (end ? '’' : ''));
    }));
  });
});
