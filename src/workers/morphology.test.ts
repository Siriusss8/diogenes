/** Imports and looks up word forms in the real worker, on a real SQLite database. */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { createSearchEngine, type SearchEngine } from '@/lib/search-engine';
import { addWordForms, importWordForms } from '@/lib/word-forms';
import { morpheusXml, zip } from '@/test/morpheus-sample';

const HEADWORDS = ['λόγος', 'λέγω', 'λεγεών', 'Ἀθῆναι', 'ἀ-βλάβεια', 'εἰμί', 'εἶμι', 'πᾶχυς', 'πᾰχύς', 'ὕπτι-ος'];
const FORMS: Array<[string, string, string]> = [
  ['λόγων', 'λόγος', 'n-p---mg-'],
  ['λέγε', 'λέγω', 'v2spma---'],
  ['λέγε', 'λέγω', 'v3siia---'],
  ['ἀθηνῶν', 'Ἀθῆναι', 'n-p---fg-'],
  ['ἀβλαβείας', 'ἀβλάβεια', 'n-s---fg-'],
  ['ᾖν', 'εἶμι', 'v3piia---'],
  ['ἦν', 'εἰμί', 'v1siia---'],
  ['παχέος', 'παχύς', 'a-s---mg-'],
  ['λυτρωτέοι', 'λυτρωτέος', 'a-p---mn-'],
  ['λυτρωτέοι', 'ὕπτιος', 'a-p---mn-'],
  ['νεώμεθ’', 'νέω', 'v1ppse---'],
];

let engine: SearchEngine;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const worker = { postMessage: (data: unknown) => handle(new MessageEvent('message', { data })), terminate() {} } as unknown as Worker;
  vi.stubGlobal('postMessage', (data: unknown) => worker.onmessage!(new MessageEvent('message', { data })));
  await import('./db-worker');
  const handle = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;

  engine = createSearchEngine(undefined, () => worker);
  const { normalizeGreek } = await import('@/lib/transliterator');
  await engine.sendRaw({ type: 'setup.beginEntries' });
  await engine.sendRaw({
    type: 'setup.insertEntries',
    entries: HEADWORDS.map((lemma, i) => ({
      id: i + 1, lemma, lemmaNormalized: normalizeGreek(lemma).replace(/-/g, ''), shortDef: null, content: '{}', source: 'lsj',
    })),
  });
  await engine.sendRaw({ type: 'setup.finishEntries', version: '1.0.0' });
});

describe('importing word forms', () => {
  it('should report none until an import has finished', async () => {
    expect((await engine.getStatus()).morphCount).toBe(0);
    await engine.sendRaw({ type: 'setup.beginMorphology' });
    await engine.sendRaw({ type: 'setup.insertMorphology', rows: [{ formNormalized: 'λογων', lemma: 'λόγος', tags: 'n-p---mg-' }] });
    expect((await engine.getStatus()).morphCount).toBe(0);
  });

  it('should store every form, report progress, and record the count', async () => {
    const progress: number[] = [];
    await importWordForms(engine, await zip(morpheusXml(FORMS)), done => progress.push(done));
    expect((await engine.getStatus()).morphCount).toBe(10);
    expect(progress.at(-1)).toBe(1);
  });

  it('should replace the earlier forms when run again', async () => {
    await importWordForms(engine, await zip(morpheusXml(FORMS)));
    expect((await engine.getStatus()).morphCount).toBe(10);
    expect(await engine.analyzeMorphology('λόγων')).toHaveLength(1);
  });

  it('should combine a headword that turns up twice in the file', async () => {
    const forms: typeof FORMS = [['λόγων', 'λόγος', 'n-p---mg-'], ['λέγε', 'λέγω', 'v2spma---'], ['λόγων', 'λόγος', 'n-p---fg-']];
    await importWordForms(engine, await zip(morpheusXml(forms)));
    expect((await engine.analyzeMorphology('λόγων'))[0].parsing.gender).toBe('masculine/feminine');
  });

  it('should fail, and stay unfinished, when the file holds no forms', async () => {
    await expect(importWordForms(engine, await zip('<d></d>'))).rejects.toThrow(/no word forms/i);
    expect((await engine.getStatus()).morphCount).toBe(0);
  });
});

describe('looking up a form', () => {
  beforeEach(async () => {
    await importWordForms(engine, await zip(morpheusXml(FORMS)));
  });

  it('should lead to the headword with its parsing', async () => {
    expect(await engine.analyzeMorphology('λόγων')).toEqual([{
      form: 'λόγων', lemma: 'λόγος', headword: 'λόγος', partOfSpeech: 'noun',
      parsing: { number: 'plural', gender: 'masculine', case: 'genitive' },
    }]);
  });

  it.each([
    ['without accents', 'λογων'],
    ['in capitals', 'ΛΟΓΩΝ'],
    ['in Latin letters', 'logwn'],
    ['with spaces around it', '  λόγων '],
  ])('should find it typed %s', async (_how, form) => {
    expect((await engine.analyzeMorphology(form))[0]?.headword).toBe('λόγος');
  });

  it.each(['νεώμεθ’', "νεώμεθ'", 'νεώμεθ᾽', 'νεωμεθ'])('should find the elided form %s', async (form) => {
    expect((await engine.analyzeMorphology(form))[0]?.lemma).toBe('νέω');
  });

  it('should not mix up a word with an elided one', async () => {
    await importWordForms(engine, await zip(morpheusXml([['λέγε', 'λέγω', 'v2spma---'], ['λέγε’', 'λέγω', 'v2spie---']])));
    expect((await engine.analyzeMorphology('λέγε')).map(a => a.parsing.voice)).toEqual(['active']);
    expect((await engine.analyzeMorphology('λέγε’')).map(a => a.parsing.voice)).toEqual(['middle/passive']);
  });

  it('should find the forms of a name', async () => {
    expect((await engine.analyzeMorphology('Ἀθηνῶν'))[0]?.headword).toBe('Ἀθῆναι');
  });

  it('should match headwords that the dictionary spells with hyphens or vowel lengths', async () => {
    expect((await engine.analyzeMorphology('ἀβλαβείας'))[0]?.headword).toBe('ἀ-βλάβεια');
    expect((await engine.analyzeMorphology('παχέος'))[0]?.headword).toBe('πᾰχύς');
  });

  it('should tell apart headwords that differ only in accent', async () => {
    const found = await engine.analyzeMorphology('ην');
    expect(found.map(a => [a.lemma, a.headword]).sort()).toEqual([['εἰμί', 'εἰμί'], ['εἶμι', 'εἶμι']]);
  });

  it('should say when the dictionary lacks the headword, and list those last', async () => {
    const found = await engine.analyzeMorphology('λυτρωτέοι');
    expect(found.map(a => [a.lemma, a.headword])).toEqual([['ὕπτιος', 'ὕπτι-ος'], ['λυτρωτέος', null]]);
  });

  it.each(['', '   ', 'ξξξξ'])('should find nothing for "%s"', async (form) => {
    expect(await engine.analyzeMorphology(form)).toEqual([]);
  });
});

describe('opening a headword', () => {
  it('should use an index rather than read the whole dictionary', async () => {
    const { default: init } = await import('@sqlite.org/sqlite-wasm');
    const { createSchema } = await import('@/lib/db-schema');
    const { FIND_ENTRY } = await import('./db-worker');
    const db = new (await init()).oo1.DB(':memory:', 'c');
    createSchema(db);
    const plan = db.exec(`EXPLAIN QUERY PLAN ${FIND_ENTRY}`, { bind: ['λογοσ', 'λόγος'], returnValue: 'resultRows', rowMode: 'object' });
    expect(JSON.stringify(plan)).toContain('SEARCH entries USING INDEX');
  });

  it('should find the exact spelling, or else the same letters', async () => {
    expect((await engine.lookupLemma('εἶμι'))?.lemma).toBe('εἶμι');
    expect((await engine.lookupLemma('ὕπτιος'))?.lemma).toBe('ὕπτι-ος');
    expect(await engine.lookupLemma('ξξξ')).toBeNull();
  });
});

describe('adding word forms to the app', () => {
  it('should download and import them once', async () => {
    await engine.sendRaw({ type: 'setup.beginMorphology' });
    const data = await zip(morpheusXml(FORMS));
    const fetchFn = vi.fn(async () => new Response(data as BodyInit));
    vi.stubGlobal('fetch', fetchFn);

    expect(await addWordForms(engine)).toBe(true);
    expect(await addWordForms(engine)).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('a database made before word forms were stored', () => {
  it('should get the current table and keep everything else', async () => {
    const { default: init } = await import('@sqlite.org/sqlite-wasm');
    const { upgradeSchema } = await import('@/lib/db-schema');
    const db = new (await init()).oo1.DB(':memory:', 'c');
    db.exec(`CREATE TABLE morphology (id INTEGER PRIMARY KEY, form TEXT NOT NULL, form_normalized TEXT NOT NULL, lemma TEXT NOT NULL, part_of_speech TEXT NOT NULL, parse_code TEXT NOT NULL);
      CREATE INDEX idx_morph_form ON morphology(form_normalized);
      CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE bookmarks (lemma TEXT); INSERT INTO bookmarks VALUES ('λόγος');`);
    upgradeSchema(db);
    db.exec("INSERT INTO morphology (form_normalized, lemma, tags) VALUES ('λογων', 'λόγος', 'n-p---mg-')");
    upgradeSchema(db);
    expect(db.selectValue('SELECT count(*) FROM morphology')).toBe(1);
    expect(db.selectValue('SELECT count(*) FROM bookmarks')).toBe(1);
  });
});
