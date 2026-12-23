/**
 * Transliterator Module
 *
 * Converts Latin-alphabet input to polytonic Greek, detects Greek script,
 * and normalizes Greek text for search matching.
 */

export interface Transliterator {
  /** Convert a Latin transliteration string to Unicode Greek */
  toGreek(latin: string): string;
  /** Detect whether input is already in Greek script */
  isGreekScript(input: string): boolean;
  /** Normalize Greek text (strip combining diacriticals for search matching) */
  normalizeGreek(greek: string): string;
}

/**
 * Digraph mappings (checked before single characters).
 * Order matters: longer sequences must be matched first.
 */
const DIGRAPHS: ReadonlyMap<string, string> = new Map([
  ['th', 'θ'],
  ['ph', 'φ'],
  ['ch', 'χ'],
  ['ps', 'ψ'],
]);

/**
 * Single character Latin-to-Greek mappings.
 */
const SINGLE_CHARS: ReadonlyMap<string, string> = new Map([
  ['a', 'α'],
  ['b', 'β'],
  ['g', 'γ'],
  ['d', 'δ'],
  ['e', 'ε'],
  ['z', 'ζ'],
  ['h', 'η'],
  ['i', 'ι'],
  ['k', 'κ'],
  ['l', 'λ'],
  ['m', 'μ'],
  ['n', 'ν'],
  ['o', 'ο'],
  ['p', 'π'],
  ['r', 'ρ'],
  ['s', 'σ'],
  ['t', 'τ'],
  ['u', 'υ'],
  ['w', 'ω'],
  ['x', 'ξ'],
  ['y', 'υ'],
]);

/**
 * Convert a Latin transliteration string to Unicode Greek.
 *
 * Processes digraphs first (th, ph, ch, ps), then single characters.
 * Characters not in the mapping are passed through unchanged.
 * Preserves case by converting uppercase Latin to uppercase Greek.
 */
export function toGreek(latin: string): string {
  let result = '';
  let i = 0;

  while (i < latin.length) {
    // Try digraphs first (2-character sequences)
    if (i + 1 < latin.length) {
      const pair = latin[i].toLowerCase() + latin[i + 1].toLowerCase();
      const digraph = DIGRAPHS.get(pair);
      if (digraph) {
        // If the first character is uppercase, uppercase the Greek result
        const isUpper = latin[i] === latin[i].toUpperCase() && latin[i] !== latin[i].toLowerCase();
        result += isUpper ? digraph.toUpperCase() : digraph;
        i += 2;
        continue;
      }
    }

    // Try single character mapping
    const lower = latin[i].toLowerCase();
    const mapped = SINGLE_CHARS.get(lower);
    if (mapped) {
      const isUpper = latin[i] === latin[i].toUpperCase() && latin[i] !== latin[i].toLowerCase();
      result += isUpper ? mapped.toUpperCase() : mapped;
      i += 1;
    } else {
      // Pass through unmapped characters (spaces, punctuation, digits, etc.)
      result += latin[i];
      i += 1;
    }
  }

  return result;
}

/**
 * Detect whether the input is primarily in Greek script.
 *
 * Checks if the majority of alphabetic characters fall within the
 * Greek Unicode ranges (U+0370–U+03FF, U+1F00–U+1FFF).
 * Returns false for empty strings or strings with no alphabetic characters.
 */
export function isGreekScript(input: string): boolean {
  if (input.length === 0) return false;

  let greekCount = 0;
  let alphaCount = 0;

  for (const char of input) {
    const code = char.codePointAt(0)!;

    // Check if it's a Greek character
    const isGreek =
      (code >= 0x0370 && code <= 0x03FF) || // Greek and Coptic block
      (code >= 0x1F00 && code <= 0x1FFF);   // Greek Extended block

    // Check if it's any alphabetic character (Latin or Greek)
    const isAlpha = /\p{Letter}/u.test(char);

    if (isAlpha) {
      alphaCount++;
      if (isGreek) {
        greekCount++;
      }
    }
  }

  if (alphaCount === 0) return false;

  // Majority of alphabetic characters are Greek
  return greekCount > alphaCount / 2;
}

/**
 * Normalize Greek text by stripping all combining diacritical marks
 * and folding sigma variants to a single form.
 * Uses Unicode NFD decomposition then removes combining characters (U+0300–U+036F).
 * Final sigma (ς, U+03C2) and lunate sigma (ϲ, U+03F2) are folded to medial
 * sigma (σ, U+03C3) so that words ending in sigma match regardless of which
 * sigma form appears — transliterated input always produces medial sigma,
 * while stored lemmas use final sigma at word end.
 * This is used for accent-insensitive search matching.
 */
export function normalizeGreek(greek: string): string {
  return greek
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/[\u03C2\u03F2]/g, '\u03C3');
}

/**
 * Reduce an inflected form to its bare letters, for matching typed forms with
 * stored ones. Besides accents, this ignores capitals and the hyphens in some
 * Morpheus forms. The mark that ends an elided word is kept, since λέγε’ and
 * λέγε are different forms, but always written the same way.
 */
export function normalizeForm(form: string): string {
  return normalizeGreek(form.toLowerCase())
    .replace(/[-;\s]/g, '')
    .replace(/['’‘ʼ᾽᾿]$/, '’');
}

/**
 * Create a Transliterator instance with all methods bound.
 */
export function createTransliterator(): Transliterator {
  return {
    toGreek,
    isGreekScript,
    normalizeGreek,
  };
}
