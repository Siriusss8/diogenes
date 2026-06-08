import { describe, it, expect } from 'vitest';
import { toGreek, isGreekScript, normalizeGreek, createTransliterator } from './transliterator';

describe('Transliterator', () => {
  describe('toGreek()', () => {
    describe('single character transliteration', () => {
      it('should transliterate basic vowels', () => {
        expect(toGreek('a')).toBe('α');
        expect(toGreek('e')).toBe('ε');
        expect(toGreek('i')).toBe('ι');
        expect(toGreek('o')).toBe('ο');
        expect(toGreek('u')).toBe('υ');
      });

      it('should transliterate consonants', () => {
        expect(toGreek('b')).toBe('β');
        expect(toGreek('g')).toBe('γ');
        expect(toGreek('d')).toBe('δ');
        expect(toGreek('z')).toBe('ζ');
        expect(toGreek('k')).toBe('κ');
        expect(toGreek('l')).toBe('λ');
        expect(toGreek('m')).toBe('μ');
        expect(toGreek('n')).toBe('ν');
        expect(toGreek('p')).toBe('π');
        expect(toGreek('r')).toBe('ρ');
        expect(toGreek('s')).toBe('σ');
        expect(toGreek('t')).toBe('τ');
        expect(toGreek('x')).toBe('ξ');
      });

      it('should transliterate h to eta', () => {
        expect(toGreek('h')).toBe('η');
      });

      it('should transliterate w to omega', () => {
        expect(toGreek('w')).toBe('ω');
      });

      it('should transliterate y as alternative for upsilon', () => {
        expect(toGreek('y')).toBe('υ');
      });

      it('should transliterate a full word', () => {
        expect(toGreek('logos')).toBe('λογοσ');
        expect(toGreek('anthrwpos')).toBe('ανθρωποσ');
      });
    });

    describe('digraph transliteration', () => {
      it('should transliterate th to theta', () => {
        expect(toGreek('th')).toBe('θ');
      });

      it('should transliterate ph to phi', () => {
        expect(toGreek('ph')).toBe('φ');
      });

      it('should transliterate ch to chi', () => {
        expect(toGreek('ch')).toBe('χ');
      });

      it('should transliterate ps to psi', () => {
        expect(toGreek('ps')).toBe('ψ');
      });

      it('should handle digraphs within words', () => {
        expect(toGreek('philosophia')).toBe('φιλοσοφια');
        expect(toGreek('psyche')).toBe('ψυχε');
        expect(toGreek('theos')).toBe('θεοσ');
      });

      it('should prioritize digraphs over single chars', () => {
        // 'th' should become θ, not τη
        expect(toGreek('th')).toBe('θ');
        // 'ph' should become φ, not πη
        expect(toGreek('ph')).toBe('φ');
      });
    });

    describe('mixed case handling', () => {
      it('should handle uppercase single characters', () => {
        expect(toGreek('A')).toBe('Α');
        expect(toGreek('B')).toBe('Β');
        expect(toGreek('G')).toBe('Γ');
      });

      it('should handle uppercase digraphs', () => {
        expect(toGreek('Th')).toBe('Θ');
        expect(toGreek('Ph')).toBe('Φ');
        expect(toGreek('Ch')).toBe('Χ');
        expect(toGreek('Ps')).toBe('Ψ');
      });

      it('should handle fully uppercase words', () => {
        expect(toGreek('LOGOS')).toBe('ΛΟΓΟΣ');
        expect(toGreek('THEOS')).toBe('ΘΕΟΣ');
      });

      it('should handle mixed case words', () => {
        expect(toGreek('Logos')).toBe('Λογοσ');
      });
    });

    describe('edge cases', () => {
      it('should return empty string for empty input', () => {
        expect(toGreek('')).toBe('');
      });

      it('should pass through unmapped characters', () => {
        expect(toGreek('123')).toBe('123');
        expect(toGreek(' ')).toBe(' ');
        expect(toGreek('!')).toBe('!');
      });

      it('should pass through spaces and punctuation in words', () => {
        expect(toGreek('logos kai')).toBe('λογοσ και');
      });

      it('should handle already Greek input by passing through', () => {
        // Greek characters are not in the Latin mapping, so they pass through
        expect(toGreek('λόγος')).toBe('λόγος');
      });
    });
  });

  describe('isGreekScript()', () => {
    it('should return true for Greek text', () => {
      expect(isGreekScript('λόγος')).toBe(true);
      expect(isGreekScript('ἄνθρωπος')).toBe(true);
    });

    it('should return true for Greek text in extended block', () => {
      // Characters in U+1F00-U+1FFF range (Greek Extended)
      expect(isGreekScript('ἀ')).toBe(true);
      expect(isGreekScript('ᾧ')).toBe(true);
    });

    it('should return false for Latin text', () => {
      expect(isGreekScript('logos')).toBe(false);
      expect(isGreekScript('hello world')).toBe(false);
    });

    it('should return false for empty string', () => {
      expect(isGreekScript('')).toBe(false);
    });

    it('should return false for strings with no alphabetic characters', () => {
      expect(isGreekScript('123')).toBe(false);
      expect(isGreekScript('!@#')).toBe(false);
      expect(isGreekScript(' ')).toBe(false);
    });

    it('should handle mixed Greek and Latin based on majority', () => {
      // Majority Greek
      expect(isGreekScript('λόγος x')).toBe(true);
      // Majority Latin
      expect(isGreekScript('hello λ')).toBe(false);
    });

    it('should handle Greek with spaces and punctuation', () => {
      expect(isGreekScript('λόγος, ἄνθρωπος')).toBe(true);
    });
  });

  describe('normalizeGreek()', () => {
    it('should strip accents from Greek text', () => {
      expect(normalizeGreek('λόγος')).toBe('λογοσ');
      expect(normalizeGreek('ἄνθρωπος')).toBe('ανθρωποσ');
    });

    it('should strip breathings', () => {
      expect(normalizeGreek('ἁ')).toBe('α');
      expect(normalizeGreek('ἐ')).toBe('ε');
    });

    it('should strip iota subscript (combining)', () => {
      // Note: iota subscript as combining character (U+0345) is in the range
      const withIotaSub = 'ᾳ'; // alpha with iota subscript (precomposed)
      const normalized = normalizeGreek(withIotaSub);
      // After NFD decomposition, combining marks are stripped
      expect(normalized).toBe('α');
    });

    it('should handle empty string', () => {
      expect(normalizeGreek('')).toBe('');
    });

    it('should handle already normalized text', () => {
      expect(normalizeGreek('λογος')).toBe('λογοσ');
    });

    it('should handle text with multiple diacritics', () => {
      // ᾧ = omega with rough breathing, circumflex, and iota subscript
      const result = normalizeGreek('ᾧ');
      expect(result).toBe('ω');
    });

    it('should preserve non-Greek characters', () => {
      expect(normalizeGreek('λόγος 123')).toBe('λογοσ 123');
    });

    it('should fold final sigma to medial sigma', () => {
      // Stored lemmas use final sigma (ς) at word end, but transliterated
      // queries only ever produce medial sigma (σ). Folding makes them match.
      expect(normalizeGreek('ἀνάβασις')).toBe('αναβασισ');
      expect(normalizeGreek('ς')).toBe('σ');
      // A query transliterated to medial sigma normalizes to the same value.
      expect(normalizeGreek('ἀνάβασις'))
        .toBe(normalizeGreek('αναβασισ'));
    });

    it('should fold lunate sigma to medial sigma', () => {
      expect(normalizeGreek('ϲ')).toBe('σ');
    });
  });

  describe('createTransliterator()', () => {
    it('should return an object implementing the Transliterator interface', () => {
      const t = createTransliterator();
      expect(t.toGreek).toBeTypeOf('function');
      expect(t.isGreekScript).toBeTypeOf('function');
      expect(t.normalizeGreek).toBeTypeOf('function');
    });

    it('should work correctly through the interface', () => {
      const t = createTransliterator();
      expect(t.toGreek('logos')).toBe('λογοσ');
      expect(t.isGreekScript('λόγος')).toBe(true);
      expect(t.normalizeGreek('λόγος')).toBe('λογοσ');
    });
  });
});
