import { describe, it, expect } from 'vitest';
import { describeTags } from './morph-tags';

describe('describeTags', () => {
  it('should spell out a noun', () => {
    expect(describeTags('n-p---mg-')).toEqual([
      { partOfSpeech: 'noun', parsing: { number: 'plural', gender: 'masculine', case: 'genitive' } },
    ]);
  });

  it('should spell out a finite verb', () => {
    expect(describeTags('v3siia---')).toEqual([
      { partOfSpeech: 'verb', parsing: { person: '3rd', number: 'singular', tense: 'imperfect', mood: 'indicative', voice: 'active' } },
    ]);
  });

  it.each([
    ['v--ana---', 'verb', { tense: 'aorist', mood: 'infinitive', voice: 'active' }],
    ['t-dp-afn-', 'participle', { number: 'dual', tense: 'present', voice: 'active', gender: 'feminine', case: 'nominative' }],
    ['v1sris---', 'verb', { person: '1st', number: 'singular', tense: 'perfect', mood: 'indicative' }],
    ['v1plie---', 'verb', { person: '1st', number: 'plural', tense: 'pluperfect', mood: 'indicative', voice: 'middle/passive' }],
    ['a-s---nac', 'adjective', { number: 'singular', gender: 'neuter', case: 'accusative', degree: 'comparative' }],
    ['c--------', 'conjunction', {}],
  ])('should read %s', (tag, partOfSpeech, parsing) => {
    expect(describeTags(tag)).toEqual([{ partOfSpeech, parsing }]);
  });

  it('should join analyses that differ in one respect', () => {
    expect(describeTags('a-p---mg- a-p---fg- a-p---ng-')).toEqual([
      { partOfSpeech: 'adjective', parsing: { number: 'plural', gender: 'masculine/feminine/neuter', case: 'genitive' } },
    ]);
    expect(describeTags('n-p---mn- n-p---mv-')[0].parsing.case).toBe('nominative/vocative');
  });

  it('should not claim combinations that are not in the data', () => {
    const analyses = describeTags('v1siia--- v3piia---');
    expect(analyses.map(a => [a.parsing.person, a.parsing.number])).toEqual([['1st', 'singular'], ['3rd', 'plural']]);
  });

  it('should ignore repeats and blanks', () => {
    expect(describeTags('n-p---mg-  n-p---mg- ')).toHaveLength(1);
    expect(describeTags('')).toEqual([]);
  });
});
