// Feature: diogenes, Property 2: XML Parsing Produces Valid Entries
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parseEntry } from './lsj-parser';

/**
 * Validates: Requirements 1.4
 *
 * Property 2: XML Parsing Produces Valid Entries
 * For any well-formed LSJ XML <entryFree> element, parsing it SHALL produce
 * a DictionaryEntry with a non-empty lemma, a non-empty lemmaNormalized,
 * and at least one Sense in the senses array.
 */

/**
 * Generator for valid Greek characters (basic Greek alphabet range).
 * Produces strings of 1-20 Greek characters, optionally with diacritics.
 */
const greekCharArb = fc.mapToConstant(
  { num: 24, build: (v) => String.fromCharCode(0x03B1 + v) }, // α-ω (lowercase)
  { num: 24, build: (v) => String.fromCharCode(0x0391 + v) }, // Α-Ω (uppercase)
);

const greekLemmaArb = fc
  .array(greekCharArb, { minLength: 1, maxLength: 15 })
  .map((chars) => chars.join(''));

/**
 * Generator for diacritics that can be combined with Greek characters.
 */
const diacriticArb = fc.constantFrom(
  '\u0301', // combining acute accent
  '\u0300', // combining grave accent
  '\u0342', // combining Greek perispomeni
  '\u0313', // combining comma above (smooth breathing)
  '\u0314', // combining reversed comma above (rough breathing)
  '',        // no diacritic
);

const greekLemmaWithDiacriticsArb = fc
  .array(
    fc.tuple(greekCharArb, diacriticArb).map(([ch, dia]) => ch + dia),
    { minLength: 1, maxLength: 12 },
  )
  .map((parts) => parts.join(''));

/**
 * Generator for sense labels (I, II, III, A, B, 1, 2, etc.)
 */
const senseLabelArb = fc.constantFrom(
  'I', 'II', 'III', 'IV', 'V',
  'A', 'B', 'C', 'D',
  '1', '2', '3', '4', '5',
);

/**
 * Generator for definition text (non-empty ASCII strings simulating English definitions).
 */
const definitionTextArb = fc
  .array(
    fc.constantFrom(
      'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm',
      'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
      ' ',
    ),
    { minLength: 3, maxLength: 40 },
  )
  .map((chars) => chars.join('').trim() || 'word');

/**
 * Generator for the number of senses (1-5).
 */
const numSensesArb = fc.integer({ min: 1, max: 5 });

/**
 * Constructs a well-formed <entryFree> XML string from generated data.
 */
function buildEntryXml(
  lemma: string,
  senses: Array<{ label: string; definition: string }>,
): string {
  const sensesXml = senses
    .map(
      (s) =>
        `<sense n="${s.label}" level="1"><tr>${escapeXml(s.definition)}</tr></sense>`,
    )
    .join('\n    ');

  return `<entryFree id="n1" key="test" type="main">
  <orth extent="full" lang="greek">${escapeXml(lemma)}</orth>
  ${sensesXml}
</entryFree>`;
}

/**
 * Escape special XML characters in text content.
 */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

describe('Property 2: XML Parsing Produces Valid Entries', () => {
  it('parsing well-formed entryFree XML produces entry with non-empty lemma, lemmaNormalized, and at least one sense', () => {
    fc.assert(
      fc.property(
        greekLemmaWithDiacriticsArb,
        numSensesArb,
        fc.array(fc.tuple(senseLabelArb, definitionTextArb), { minLength: 1, maxLength: 5 }),
        (lemma, _numSenses, sensePairs) => {
          // Use at least 1 sense from the generated pairs
          const senses = sensePairs.map(([label, def]) => ({ label, definition: def }));
          const xml = buildEntryXml(lemma, senses);

          const entry = parseEntry(xml, 42);

          // Result is not null
          expect(entry).not.toBeNull();

          // lemma is non-empty
          expect(entry!.lemma.length).toBeGreaterThan(0);

          // lemmaNormalized is non-empty
          expect(entry!.lemmaNormalized.length).toBeGreaterThan(0);

          // senses has at least one entry
          expect(entry!.senses.length).toBeGreaterThanOrEqual(1);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('lemma in parsed entry matches the input Greek lemma', () => {
    fc.assert(
      fc.property(
        greekLemmaArb,
        senseLabelArb,
        definitionTextArb,
        (lemma, label, definition) => {
          const xml = buildEntryXml(lemma, [{ label, definition }]);
          const entry = parseEntry(xml, 1);

          expect(entry).not.toBeNull();
          expect(entry!.lemma).toBe(lemma);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('lemmaNormalized contains no combining diacritical marks', () => {
    fc.assert(
      fc.property(
        greekLemmaWithDiacriticsArb,
        senseLabelArb,
        definitionTextArb,
        (lemma, label, definition) => {
          const xml = buildEntryXml(lemma, [{ label, definition }]);
          const entry = parseEntry(xml, 1);

          expect(entry).not.toBeNull();

          // lemmaNormalized should have no combining diacritical marks (U+0300-U+036F)
          const hasDiacritics = /[\u0300-\u036F]/.test(entry!.lemmaNormalized);
          expect(hasDiacritics).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('number of parsed senses matches number of generated senses', () => {
    fc.assert(
      fc.property(
        greekLemmaArb,
        fc.array(fc.tuple(senseLabelArb, definitionTextArb), { minLength: 1, maxLength: 5 }),
        (lemma, sensePairs) => {
          const senses = sensePairs.map(([label, def]) => ({ label, definition: def }));
          const xml = buildEntryXml(lemma, senses);
          const entry = parseEntry(xml, 1);

          expect(entry).not.toBeNull();
          expect(entry!.senses.length).toBe(senses.length);
        },
      ),
      { numRuns: 100 },
    );
  });
});
