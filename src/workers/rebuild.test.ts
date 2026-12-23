/** Builds and rebuilds the dictionary in the real worker, on a real SQLite database. */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { buildDictionary, DownloadError, isOutdated } from '@/lib/build-dictionary';
import { CURRENT_VERSION } from '@/lib/db-builder';
import { createSearchEngine, type SearchEngine } from '@/lib/search-engine';
import { normalizeGreek } from '@/lib/transliterator';

const lsj = (entries: Array<[lemma: string, text: string]>) => `<TEI.2><text><body>${entries.map(([lemma, text]) =>
  `<entryFree id="n" key="k" type="main"><orth extent="full" lang="greek">${lemma}</orth><sense n="A" level="1">${text}</sense></entryFree>`).join('')}</body></text></TEI.2>`;

let engine: SearchEngine;

/** Answer every download: the entries come in the first of the LSJ files. */
function serve(xml: string, { failAt }: { failAt?: RegExp } = {}) {
  const fetchFn = vi.fn(async (url: string) => {
    if (failAt?.test(url)) return new Response('', { status: 503 });
    if (url.includes('shortdefs')) return new Response('λόγος\tword, speech');
    return new Response(url.endsWith('eng1.xml') ? xml : lsj([]));
  });
  vi.stubGlobal('fetch', fetchFn);
  return fetchFn;
}

const definition = async (lemma: string) => (await engine.lookupLemma(lemma))?.senses[0].definition;
const found = async (query: string) => (await engine.search(query)).entries.map(entry => entry.lemma);
/** Send setup messages, and fail if one does. */
const setUp = async (...requests: Array<Parameters<SearchEngine['sendRaw']>[0]>) => {
  for (const request of requests) expect(await engine.sendRaw(request)).toMatchObject({ type: 'setup.done' });
};
const setVersion = (value: string) => engine.sendRaw({ type: 'setup.setMetadata', key: 'version', value });

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const worker = { postMessage: (data: unknown) => handle(new MessageEvent('message', { data })), terminate() {} } as unknown as Worker;
  vi.stubGlobal('postMessage', (data: unknown) => worker.onmessage!(new MessageEvent('message', { data })));
  await import('./db-worker');
  const handle = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
  engine = createSearchEngine(undefined, () => worker);
});

describe('the first setup', () => {
  it('should build the dictionary, report progress to the end, and store the version', async () => {
    serve(lsj([['λόγος', 'the old text'], ['λογάς', 'picked'], ['ἀρχή', 'beginning']]));
    const done: number[] = [];
    await buildDictionary(engine, progress => done.push(progress.done));
    expect(await engine.getStatus()).toMatchObject({ setupRequired: false, version: CURRENT_VERSION, entryCount: 3 });
    expect(await found('λογ')).toEqual(['λογάς', 'λόγος']);
    expect((await engine.lookupLemma('λόγος'))!.shortDef).toBe('word, speech');
    expect(done).toEqual([...done].sort((a, b) => a - b));
    expect(done.at(-1)).toBeLessThanOrEqual(1);
  });

  it('should leave a current dictionary alone', async () => {
    const fetchFn = serve('');
    await buildDictionary(engine);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('rebuilding an older dictionary', () => {
  const next = lsj([['ἀρχή', 'beginning'], ['λόγος', 'the new text'], ['νέος', 'young']]);

  beforeEach(async () => {
    while (((await engine.sendRaw({ type: 'setup.clearLeftovers' })) as { more?: boolean }).more);
    await setUp({ type: 'setup.beginEntries' }, {
      type: 'setup.insertEntries',
      entries: ['λόγος', 'λογάς'].map((lemma, i) => ({
        id: i + 1, lemma, lemmaNormalized: normalizeGreek(lemma), shortDef: null, source: 'lsj',
        content: JSON.stringify({ senses: [{ level: 1, label: 'A', definition: 'the old text', subsenses: [], citations: [] }] }),
      })),
    }, { type: 'setup.finishEntries', version: '1.0.0' });
  });

  it('should replace the entries and their index, and keep saved words, history and word forms', async () => {
    await engine.addBookmark('λόγος', 5);
    await engine.sendRaw({ type: 'history.add', query: 'λόγος' });
    await setVersion('1.0.0');
    await engine.sendRaw({ type: 'setup.setMetadata', key: 'morph_count', value: '7' });
    serve(next);
    await buildDictionary(engine);

    expect(await definition('λόγος')).toBe('the new text');
    expect(await found('νεος')).toEqual(['νέος']);
    expect(await found('λογας')).toEqual([]);
    expect(await engine.getStatus()).toMatchObject({ version: CURRENT_VERSION, entryCount: 3, morphCount: 7 });
    await vi.waitFor(async () => expect(await engine.sendRaw({ type: 'setup.clearLeftovers' })).toMatchObject({ more: false }));
    expect(await engine.listBookmarks()).toMatchObject([{ lemma: 'λόγος', timestamp: 5 }]);
    expect(await engine.sendRaw({ type: 'history.list' })).toMatchObject({ items: [{ query: 'λόγος' }] });
  });

  it('should go on answering from the old entries until the new ones are complete', async () => {
    serve(next);
    const seen = new Set<string | undefined>();
    const asked: Array<Promise<unknown>> = [];
    await buildDictionary(engine, ({ done }) => {
      if (done < 1) asked.push(definition('λόγος').then(text => seen.add(text)));
    });
    await Promise.all(asked);
    expect([...seen]).toEqual(['the old text']);
  });

  it.each([
    ['a download fails halfway', () => serve(next, { failAt: /eng14\.xml/ }), DownloadError],
    ['the files hold no entries', () => serve(lsj([])), Error],
  ])('should change nothing when %s, and work when tried again', async (_case, prepare, error) => {
    prepare();
    await expect(buildDictionary(engine)).rejects.toThrow(error);
    expect(await definition('λόγος')).toBe('the old text');
    expect(await found('λογ')).toEqual(['λογάς', 'λόγος']);
    expect((await engine.getStatus()).version).toBe('1.0.0');
    // Nothing is left of the attempt
    await vi.waitFor(async () => expect(await engine.sendRaw({ type: 'setup.clearLeftovers' })).toMatchObject({ more: false }));

    serve(next);
    await buildDictionary(engine);
    expect(await definition('λόγος')).toBe('the new text');
  });
});

describe('isOutdated', () => {
  it.each([[null, false], ['1.0.0', true], [CURRENT_VERSION, false], ['1.10.0', false], ['2.0.0', false]])('%s: %s', (version, expected) => {
    expect(isOutdated(version)).toBe(expected);
  });
});
