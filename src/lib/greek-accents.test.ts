import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { applyMark, deleteBack, insertText } from './greek-accents';
import type { GreekMark } from './greek-accents';

/** Apply marks one after another to the last letter. */
function mark(text: string, ...marks: GreekMark[]): string | null {
  let result: string | null = text;
  for (const m of marks) result = result === null ? null : applyMark(result, result.length, m)?.text ?? null;
  return result;
}

describe('applyMark', () => {
  it.each<[string, GreekMark[], string]>([
    ['α', ['acute'], 'ά'],
    ['ω', ['circumflex'], 'ῶ'],
    ['ρ', ['rough'], 'ῥ'],
    ['ι', ['diaeresis', 'acute'], 'ΐ'],
    ['α', ['iota', 'circumflex', 'rough'], 'ᾇ'],
    ['Α', ['smooth', 'acute'], 'Ἄ'],
  ])('should turn %s with %s into %s', (letter, marks, expected) => {
    expect(mark(letter, ...marks)).toBe(expected.normalize('NFC'));
  });

  it('should replace a mark of the same kind and keep the others', () => {
    expect(mark('ἄ', 'circumflex')).toBe('ἆ');
    expect(mark('ἄ', 'rough')).toBe('ἅ');
  });

  it('should take a mark off when pressed again', () => {
    expect(mark('ἄ', 'smooth')).toBe('ά'.normalize('NFC'));
  });

  it.each<[string, GreekMark]>([['ε', 'circumflex'], ['λ', 'acute'], ['a', 'acute'], ['', 'acute'], ['ο', 'iota']])(
    'should refuse %s with %s', (letter, m) => expect(mark(letter, m)).toBeNull());

  it('should give the same letter in whatever order marks are typed', () => {
    const pick = fc.record({
      letter: fc.constantFrom(...'αηω'),
      breathing: fc.constantFrom<GreekMark>('smooth', 'rough'),
      accent: fc.constantFrom<GreekMark>('acute', 'grave', 'circumflex'),
    });
    fc.assert(fc.property(pick, ({ letter, breathing, accent }) => {
      const result = mark(letter, breathing, accent, 'iota');
      expect(result).toHaveLength(1);
      expect(mark(letter, 'iota', accent, breathing)).toBe(result);
    }));
  });

  it('should change only the letter before the cursor', () => {
    expect(applyMark('λογος', 2, 'acute')).toEqual({ text: 'λόγος', caret: 2 });
  });
});

describe('insertText and deleteBack', () => {
  it('should replace a selection', () => {
    expect(insertText('hello', 1, 4, 'δ')).toEqual({ text: 'hδo', caret: 2 });
    expect(deleteBack('hello', 1, 4)).toEqual({ text: 'ho', caret: 1 });
  });

  it('should delete a letter together with separate accents', () => {
    expect(deleteBack('βα\u0301', 3, 3)).toEqual({ text: 'β', caret: 1 });
  });

  it('should do nothing at the start', () => {
    expect(deleteBack('αβ', 0, 0)).toEqual({ text: 'αβ', caret: 0 });
  });
});
