import { describe, it, expect } from 'vitest';
import { parseMorpheus } from './morpheus-parser';

describe('parseMorpheus', () => {
  it('parses a single valid line', () => {
    const data = 'λόγων\tλόγος\tnoun\tgen pl masc/fem';
    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγων');
    expect(result[0].lemma).toBe('λόγος');
    expect(result[0].partOfSpeech).toBe('noun');
    expect(result[0].parseCode).toBe('gen pl masc/fem');
  });

  it('parses multiple valid lines', () => {
    const data = [
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
      'ἔλεγον\tλέγω\tverb\timperf ind act 1st/3rd pl',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(3);
    expect(result[0].form).toBe('λόγων');
    expect(result[1].form).toBe('λόγῳ');
    expect(result[1].lemma).toBe('λόγος');
    expect(result[1].parseCode).toBe('dat sg masc');
    expect(result[2].form).toBe('ἔλεγον');
    expect(result[2].lemma).toBe('λέγω');
    expect(result[2].partOfSpeech).toBe('verb');
  });

  it('generates formNormalized by stripping diacritics', () => {
    const data = 'λόγων\tλόγος\tnoun\tgen pl masc/fem';
    const result = parseMorpheus(data);

    expect(result[0].formNormalized).toBe('λογων');
  });

  it('strips breathings and accents from formNormalized', () => {
    const data = 'ἔλεγον\tλέγω\tverb\timperf ind act 1st/3rd pl';
    const result = parseMorpheus(data);

    // ἔ = ε + combining reversed comma above + combining acute accent
    expect(result[0].formNormalized).toBe('ελεγον');
  });

  it('skips empty lines', () => {
    const data = [
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
      '',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
      '',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(2);
    expect(result[0].form).toBe('λόγων');
    expect(result[1].form).toBe('λόγῳ');
  });

  it('skips whitespace-only lines', () => {
    const data = [
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
      '   ',
      '\t',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(2);
  });

  it('skips comment lines starting with #', () => {
    const data = [
      '# This is a comment',
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
      '# Another comment',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(2);
    expect(result[0].form).toBe('λόγων');
    expect(result[1].form).toBe('λόγῳ');
  });

  it('skips comment lines with leading whitespace before #', () => {
    const data = [
      '  # indented comment',
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγων');
  });

  it('skips malformed lines with fewer than 4 fields', () => {
    const data = [
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
      'only two\tfields',
      'three\tfields\there',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(2);
    expect(result[0].form).toBe('λόγων');
    expect(result[1].form).toBe('λόγῳ');
  });

  it('skips lines with empty form field', () => {
    const data = [
      '\tλόγος\tnoun\tgen pl masc/fem',
      'λόγων\tλόγος\tnoun\tgen pl masc/fem',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγων');
  });

  it('skips lines with empty lemma field', () => {
    const data = [
      'λόγων\t\tnoun\tgen pl masc/fem',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγῳ');
  });

  it('skips lines with empty part_of_speech field', () => {
    const data = [
      'λόγων\tλόγος\t\tgen pl masc/fem',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγῳ');
  });

  it('skips lines with empty parse_code field', () => {
    const data = [
      'λόγων\tλόγος\tnoun\t',
      'λόγῳ\tλόγος\tnoun\tdat sg masc',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγῳ');
  });

  it('trims whitespace from all fields', () => {
    const data = '  λόγων  \t  λόγος  \t  noun  \t  gen pl masc/fem  ';
    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγων');
    expect(result[0].lemma).toBe('λόγος');
    expect(result[0].partOfSpeech).toBe('noun');
    expect(result[0].parseCode).toBe('gen pl masc/fem');
  });

  it('handles Windows-style line endings (CRLF)', () => {
    const data = 'λόγων\tλόγος\tnoun\tgen pl masc/fem\r\nλόγῳ\tλόγος\tnoun\tdat sg masc\r\n';
    const result = parseMorpheus(data);

    expect(result).toHaveLength(2);
    expect(result[0].form).toBe('λόγων');
    expect(result[1].form).toBe('λόγῳ');
  });

  it('handles lines with extra tab-separated fields (ignores extras)', () => {
    const data = 'λόγων\tλόγος\tnoun\tgen pl masc/fem\textra field\tanother';
    const result = parseMorpheus(data);

    expect(result).toHaveLength(1);
    expect(result[0].form).toBe('λόγων');
    expect(result[0].parseCode).toBe('gen pl masc/fem');
  });

  it('handles Unicode Greek content with various diacritics', () => {
    const data = [
      'ἀγαθοῦ\tἀγαθός\tadj\tgen sg masc/neut',
      'εὐδαιμονίας\tεὐδαιμονία\tnoun\tgen sg fem',
      'ψυχῆς\tψυχή\tnoun\tgen sg fem',
    ].join('\n');

    const result = parseMorpheus(data);

    expect(result).toHaveLength(3);
    expect(result[0].form).toBe('ἀγαθοῦ');
    expect(result[0].formNormalized).toBe('αγαθου');
    expect(result[1].form).toBe('εὐδαιμονίας');
    expect(result[1].formNormalized).toBe('ευδαιμονιασ');
    expect(result[2].form).toBe('ψυχῆς');
    expect(result[2].formNormalized).toBe('ψυχησ');
  });

  it('returns empty array for empty input', () => {
    expect(parseMorpheus('')).toHaveLength(0);
  });

  it('returns empty array for input with only empty lines', () => {
    expect(parseMorpheus('\n\n\n')).toHaveLength(0);
  });

  it('returns empty array for input with only comments', () => {
    const data = [
      '# Header comment',
      '# Another comment',
    ].join('\n');

    expect(parseMorpheus(data)).toHaveLength(0);
  });

  it('returns empty array when all lines are malformed', () => {
    const data = [
      'no tabs here',
      'only\ttwo',
      'three\tfields\there',
      '\t\t\t',
    ].join('\n');

    expect(parseMorpheus(data)).toHaveLength(0);
  });
});
