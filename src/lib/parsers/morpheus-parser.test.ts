import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createMorpheusParser, type MorphRow } from './morpheus-parser';
import { morpheusXml } from '@/test/morpheus-sample';

function parse(chunks: string[]): MorphRow[] {
  const rows: MorphRow[] = [];
  const parser = createMorpheusParser(row => rows.push(row));
  for (const chunk of chunks) parser.write(chunk);
  parser.end();
  return rows;
}

describe('Morpheus parser', () => {
  it('should read a form with its headword and tag', () => {
    expect(parse([morpheusXml([['λόγων', 'λόγος', 'n-p---mg-']])])).toEqual([
      { formNormalized: 'λογων', lemma: 'λόγος', tags: 'n-p---mg-' },
    ]);
  });

  it('should keep one row per form and headword, with each tag once', () => {
    const xml = morpheusXml([
      ['λύει', 'λύω', 'v3spia---'],
      ['λύ̄ει', 'λύω', 'v3spia---'],
      ['λύεις', 'λύω', 'v2spia---'],
      ['λύει', 'λύω', 'v2spie---'],
    ]);
    expect(parse([xml])).toEqual([
      { formNormalized: 'λυει', lemma: 'λύω', tags: 'v3spia--- v2spie---' },
      { formNormalized: 'λυεισ', lemma: 'λύω', tags: 'v2spia---' },
    ]);
  });

  it('should keep the same form of different headwords apart', () => {
    const rows = parse([morpheusXml([['θεοί', 'θεός', 'n-p---mn-'], ['θεοί', 'θέω', 'v3spoa---']])]);
    expect(rows.map(row => row.lemma)).toEqual(['θεός', 'θέω']);
  });

  it('should drop hyphens and stray punctuation from forms, but keep the mark of an elided one', () => {
    const rows = parse([morpheusXml([
      ['ἀβλάβ-εια', 'ἀβλάβεια', 'n-d---fa-'],
      ['νεώμεθ’', 'νέω', 'v1ppse---'],
      ['ἄητοι;', 'ἄητος', 'a-p---fn-'],
    ])]);
    expect(rows.map(row => row.formNormalized)).toEqual(['αβλαβεια', 'νεωμεθ’', 'αητοι']);
  });

  it('should skip records with a missing form, headword or tag', () => {
    expect(parse([morpheusXml([['', 'λόγος', 'n-p---mg-'], ['λόγων', '', 'n-p---mg-'], ['λόγων', 'λόγος', '']])])).toEqual([]);
  });

  it('should give the same rows wherever the text is split', () => {
    const xml = morpheusXml([['λόγων', 'λόγος', 'n-p---mg-'], ['λόγῳ', 'λόγος', 'n-s---md-'], ['λέγε', 'λέγω', 'v2spma---']]);
    const whole = parse([xml]);
    expect(whole).toHaveLength(3);
    fc.assert(fc.property(fc.array(fc.nat(xml.length), { maxLength: 8 }), (cuts) => {
      const points = [0, ...cuts.sort((a, b) => a - b), xml.length];
      expect(parse(points.slice(1).map((end, i) => xml.slice(points[i], end)))).toEqual(whole);
    }));
  });
});
