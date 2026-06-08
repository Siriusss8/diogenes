import { describe, it, expect } from 'vitest';
import { parseShortdefs } from './shortdefs-parser';

describe('parseShortdefs', () => {
  it('parses a single valid line', () => {
    const tsv = 'λόγος\tword, speech, account, reason';
    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(1);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[0].shortDef).toBe('word, speech, account, reason');
  });

  it('parses multiple valid lines', () => {
    const tsv = [
      'λόγος\tword, speech, account, reason',
      'ἄνθρωπος\thuman being, person',
      'πόλις\tcity, state',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(3);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[0].shortDef).toBe('word, speech, account, reason');
    expect(result[1].lemma).toBe('ἄνθρωπος');
    expect(result[1].shortDef).toBe('human being, person');
    expect(result[2].lemma).toBe('πόλις');
    expect(result[2].shortDef).toBe('city, state');
  });

  it('skips empty lines', () => {
    const tsv = [
      'λόγος\tword',
      '',
      'ἄνθρωπος\thuman being',
      '',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(2);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[1].lemma).toBe('ἄνθρωπος');
  });

  it('skips whitespace-only lines', () => {
    const tsv = [
      'λόγος\tword',
      '   ',
      '\t',
      'ἄνθρωπος\thuman being',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(2);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[1].lemma).toBe('ἄνθρωπος');
  });

  it('skips lines without a tab (malformed)', () => {
    const tsv = [
      'λόγος\tword',
      'this line has no tab',
      'ἄνθρωπος\thuman being',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(2);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[1].lemma).toBe('ἄνθρωπος');
  });

  it('skips lines with empty lemma', () => {
    const tsv = [
      '\tsome definition',
      'λόγος\tword',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(1);
    expect(result[0].lemma).toBe('λόγος');
  });

  it('skips lines with empty shortDef', () => {
    const tsv = [
      'λόγος\t',
      'ἄνθρωπος\thuman being',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(1);
    expect(result[0].lemma).toBe('ἄνθρωπος');
  });

  it('includes extra tabs in the shortDef value', () => {
    const tsv = 'λόγος\tword\tspeech\taccount';
    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(1);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[0].shortDef).toBe('word\tspeech\taccount');
  });

  it('trims whitespace from lemma and shortDef', () => {
    const tsv = '  λόγος  \t  word, speech  ';
    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(1);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[0].shortDef).toBe('word, speech');
  });

  it('handles Windows-style line endings (CRLF)', () => {
    const tsv = 'λόγος\tword\r\nἄνθρωπος\thuman being\r\n';
    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(2);
    expect(result[0].lemma).toBe('λόγος');
    expect(result[1].lemma).toBe('ἄνθρωπος');
  });

  it('handles Unicode Greek content with diacritics', () => {
    const tsv = [
      'ἀγαθός\tgood, noble',
      'εὐδαιμονία\thappiness, prosperity',
      'ψυχή\tsoul, spirit, life',
    ].join('\n');

    const result = parseShortdefs(tsv);

    expect(result).toHaveLength(3);
    expect(result[0].lemma).toBe('ἀγαθός');
    expect(result[0].shortDef).toBe('good, noble');
    expect(result[1].lemma).toBe('εὐδαιμονία');
    expect(result[1].shortDef).toBe('happiness, prosperity');
    expect(result[2].lemma).toBe('ψυχή');
    expect(result[2].shortDef).toBe('soul, spirit, life');
  });

  it('returns empty array for empty input', () => {
    expect(parseShortdefs('')).toHaveLength(0);
  });

  it('returns empty array for input with only empty lines', () => {
    expect(parseShortdefs('\n\n\n')).toHaveLength(0);
  });

  it('returns empty array when all lines are malformed', () => {
    const tsv = [
      'no tab here',
      'also no tab',
      '\tempty lemma',
      'empty def\t',
    ].join('\n');

    expect(parseShortdefs(tsv)).toHaveLength(0);
  });
});
