import type { MorphAnalysis, MorphParsing } from '@/types/index';

/**
 * Morpheus tags have nine characters, one per category, with "-" where a
 * category doesn't apply: "v3siia---" is a verb, 3rd person singular,
 * imperfect indicative active.
 */
const PARTS_OF_SPEECH: Record<string, string> = {
  n: 'noun',
  v: 'verb',
  t: 'participle',
  a: 'adjective',
  d: 'adverb',
  l: 'article',
  g: 'particle',
  c: 'conjunction',
  r: 'preposition',
  p: 'pronoun',
  m: 'numeral',
  e: 'exclamation',
};

const CATEGORIES: Array<[keyof MorphParsing, Record<string, string>]> = [
  ['person', { 1: '1st', 2: '2nd', 3: '3rd' }],
  ['number', { s: 'singular', p: 'plural', d: 'dual' }],
  ['tense', { p: 'present', i: 'imperfect', f: 'future', a: 'aorist', r: 'perfect', l: 'pluperfect', t: 'future perfect' }],
  ['mood', { i: 'indicative', s: 'subjunctive', o: 'optative', m: 'imperative', n: 'infinitive', p: 'participle' }],
  ['voice', { a: 'active', m: 'middle', p: 'passive', e: 'middle/passive' }],
  ['gender', { m: 'masculine', f: 'feminine', n: 'neuter' }],
  ['case', { n: 'nominative', v: 'vocative', a: 'accusative', g: 'genitive', d: 'dative' }],
  ['degree', { c: 'comparative', s: 'superlative' }],
];

/** Categories to combine, those most often shared by one form first. */
const COMBINE_ORDER: Array<keyof MorphParsing> = ['gender', 'case', 'mood', 'voice', 'person', 'number', 'tense', 'degree'];

type Description = Pick<MorphAnalysis, 'partOfSpeech' | 'parsing'>;

function describeTag(tag: string): Description {
  const parsing: MorphParsing = {};
  CATEGORIES.forEach(([category, names], i) => {
    const name = names[tag[i + 1]];
    if (name) parsing[category] = name;
  });
  return { partOfSpeech: PARTS_OF_SPEECH[tag[0]] ?? 'other', parsing };
}

/** Join descriptions that are the same in everything but one category. */
function combine(descriptions: Description[], category: keyof MorphParsing): Description[] {
  const groups = new Map<string, Description>();
  for (const { partOfSpeech, parsing } of descriptions) {
    const value = parsing[category];
    const key = JSON.stringify([partOfSpeech, value !== undefined, CATEGORIES.map(([c]) => (c === category ? null : parsing[c] ?? null))]);
    const group = groups.get(key);
    if (group) group.parsing[category] += `/${value}`;
    else groups.set(key, { partOfSpeech, parsing: { ...parsing } });
  }
  return [...groups.values()];
}

/** Describe a form's tags in words, as briefly as they allow. */
export function describeTags(tags: string): Description[] {
  const distinct = [...new Set(tags.split(/\s+/).filter(Boolean))];
  return COMBINE_ORDER.reduce(combine, distinct.map(describeTag));
}
