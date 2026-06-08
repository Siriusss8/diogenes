import { describe, it, expect } from 'vitest';
import { bulkInsert, type DbExecutor, type InsertProgress } from './db-inserter';
import type { DictionaryEntry } from '@/types/index';
import type { ShortDefEntry } from '@/lib/parsers/shortdefs-parser';
import type { MorphRow } from '@/lib/parsers/morpheus-parser';

/**
 * Creates a mock DbExecutor that records all calls.
 */
function createMockDb() {
  const calls: { method: string; args: unknown[] }[] = [];
  const db: DbExecutor = {
    exec(sql: string) {
      calls.push({ method: 'exec', args: [sql] });
    },
    run(sql: string, params: unknown[]) {
      calls.push({ method: 'run', args: [sql, params] });
    },
  };
  return { db, calls };
}

function makeEntry(id: number, lemma: string, lemmaNormalized?: string): DictionaryEntry {
  return {
    id,
    lemma,
    lemmaNormalized: lemmaNormalized ?? lemma,
    shortDef: null,
    senses: [{ level: 1, label: 'I', definition: 'test def', subsenses: [], citations: [] }],
    citations: [],
    crossRefs: [],
    grammar: null,
    source: 'lsj',
  };
}

function makeShortDef(lemma: string, shortDef: string): ShortDefEntry {
  return { lemma, shortDef };
}

function makeMorphRow(form: string, lemma: string): MorphRow {
  return {
    form,
    formNormalized: form,
    lemma,
    partOfSpeech: 'noun',
    parseCode: 'nom sg masc',
  };
}

describe('bulkInsert', () => {
  it('inserts entries into entries table and entries_fts', () => {
    const { db, calls } = createMockDb();
    const entries = [makeEntry(1, 'λόγος', 'λογος')];

    bulkInsert(db, entries, [], []);

    // Should have BEGIN, entry INSERT, fts INSERT, COMMIT
    const runCalls = calls.filter((c) => c.method === 'run');
    expect(runCalls.length).toBe(2);

    // Check entries table insert
    const entryInsert = runCalls[0];
    expect(entryInsert.args[0]).toContain('INSERT INTO entries');
    expect((entryInsert.args[1] as unknown[])[0]).toBe(1);
    expect((entryInsert.args[1] as unknown[])[1]).toBe('λόγος');
    expect((entryInsert.args[1] as unknown[])[2]).toBe('λογος');

    // Check FTS insert
    const ftsInsert = runCalls[1];
    expect(ftsInsert.args[0]).toContain('INSERT INTO entries_fts');
    expect((ftsInsert.args[1] as unknown[])[0]).toBe(1);
    expect((ftsInsert.args[1] as unknown[])[1]).toBe('λόγος');
  });

  it('joins shortdefs to entries by case-sensitive lemma match', () => {
    const { db, calls } = createMockDb();
    const entries = [
      makeEntry(1, 'λόγος', 'λογος'),
      makeEntry(2, 'ἄνθρωπος', 'ανθρωπος'),
    ];
    const shortdefs = [
      makeShortDef('λόγος', 'word, speech'),
      makeShortDef('ψυχή', 'soul'), // no matching entry
    ];

    bulkInsert(db, entries, shortdefs, []);

    const runCalls = calls.filter((c) => c.method === 'run');
    // Entry 1 should have shortdef joined
    const entry1Params = runCalls[0].args[1] as unknown[];
    expect(entry1Params[3]).toBe('word, speech');

    // Entry 2 should have null shortdef (no match)
    const entry2Params = runCalls[2].args[1] as unknown[];
    expect(entry2Params[3]).toBeNull();
  });

  it('inserts morphology rows into morphology table', () => {
    const { db, calls } = createMockDb();
    const morphRows = [
      makeMorphRow('λόγων', 'λόγος'),
      makeMorphRow('λόγῳ', 'λόγος'),
    ];

    bulkInsert(db, [], [], morphRows);

    const runCalls = calls.filter((c) => c.method === 'run');
    expect(runCalls.length).toBe(2);

    const morphInsert = runCalls[0];
    expect(morphInsert.args[0]).toContain('INSERT INTO morphology');
    expect((morphInsert.args[1] as unknown[])[0]).toBe('λόγων');
    expect((morphInsert.args[1] as unknown[])[2]).toBe('λόγος');
    expect((morphInsert.args[1] as unknown[])[3]).toBe('noun');
    expect((morphInsert.args[1] as unknown[])[4]).toBe('nom sg masc');
  });

  it('uses transactions for batch inserts', () => {
    const { db, calls } = createMockDb();
    const entries = [
      makeEntry(1, 'α', 'α'),
      makeEntry(2, 'β', 'β'),
      makeEntry(3, 'γ', 'γ'),
    ];

    bulkInsert(db, entries, [], [], undefined, 2);

    const execCalls = calls.filter((c) => c.method === 'exec');
    // 2 batches: BEGIN/COMMIT for each
    expect(execCalls.length).toBe(4);
    expect(execCalls[0].args[0]).toBe('BEGIN TRANSACTION');
    expect(execCalls[1].args[0]).toBe('COMMIT');
    expect(execCalls[2].args[0]).toBe('BEGIN TRANSACTION');
    expect(execCalls[3].args[0]).toBe('COMMIT');
  });

  it('reports progress during entry insertion', () => {
    const { db } = createMockDb();
    const entries = [
      makeEntry(1, 'α', 'α'),
      makeEntry(2, 'β', 'β'),
      makeEntry(3, 'γ', 'γ'),
    ];
    const progressUpdates: InsertProgress[] = [];

    bulkInsert(db, entries, [], [], (p) => progressUpdates.push({ ...p }), 2);

    // 2 batches of entries: progress reported after each batch
    expect(progressUpdates.length).toBe(2);
    expect(progressUpdates[0].entriesProcessed).toBe(2);
    expect(progressUpdates[0].totalEntries).toBe(3);
    expect(progressUpdates[0].phase).toBe('entries');
    expect(progressUpdates[1].entriesProcessed).toBe(3);
    expect(progressUpdates[1].totalEntries).toBe(3);
    expect(progressUpdates[1].phase).toBe('entries');
  });

  it('reports progress during morphology insertion', () => {
    const { db } = createMockDb();
    const morphRows = [
      makeMorphRow('α', 'α'),
      makeMorphRow('β', 'β'),
      makeMorphRow('γ', 'γ'),
    ];
    const progressUpdates: InsertProgress[] = [];

    bulkInsert(db, [], [], morphRows, (p) => progressUpdates.push({ ...p }), 2);

    // 2 batches of morph rows
    expect(progressUpdates.length).toBe(2);
    expect(progressUpdates[0].morphRowsProcessed).toBe(2);
    expect(progressUpdates[0].totalMorphRows).toBe(3);
    expect(progressUpdates[0].phase).toBe('morphology');
    expect(progressUpdates[1].morphRowsProcessed).toBe(3);
    expect(progressUpdates[1].totalMorphRows).toBe(3);
    expect(progressUpdates[1].phase).toBe('morphology');
  });

  it('progress is monotonically non-decreasing', () => {
    const { db } = createMockDb();
    const entries = Array.from({ length: 10 }, (_, i) =>
      makeEntry(i + 1, `word${i}`, `word${i}`),
    );
    const morphRows = Array.from({ length: 10 }, (_, i) =>
      makeMorphRow(`form${i}`, `lemma${i}`),
    );
    const progressUpdates: InsertProgress[] = [];

    bulkInsert(db, entries, [], morphRows, (p) => progressUpdates.push({ ...p }), 3);

    // Verify entries processed is monotonically non-decreasing
    for (let i = 1; i < progressUpdates.length; i++) {
      expect(progressUpdates[i].entriesProcessed).toBeGreaterThanOrEqual(
        progressUpdates[i - 1].entriesProcessed,
      );
      expect(progressUpdates[i].morphRowsProcessed).toBeGreaterThanOrEqual(
        progressUpdates[i - 1].morphRowsProcessed,
      );
    }
  });

  it('handles empty inputs gracefully', () => {
    const { db, calls } = createMockDb();

    bulkInsert(db, [], [], []);

    // No transactions should be started for empty data
    expect(calls.length).toBe(0);
  });

  it('serializes entry content as JSON', () => {
    const { db, calls } = createMockDb();
    const entry = makeEntry(1, 'λόγος', 'λογος');
    entry.senses = [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }];
    entry.crossRefs = ['ἔπος'];

    bulkInsert(db, [entry], [], []);

    const runCalls = calls.filter((c) => c.method === 'run');
    const entryParams = runCalls[0].args[1] as unknown[];
    const content = JSON.parse(entryParams[4] as string);
    expect(content.senses).toHaveLength(1);
    expect(content.senses[0].definition).toBe('word');
    expect(content.crossRefs).toEqual(['ἔπος']);
  });

  it('shortdef from shortdefs overrides entry shortDef', () => {
    const { db, calls } = createMockDb();
    const entry = makeEntry(1, 'λόγος', 'λογος');
    entry.shortDef = 'original def';
    const shortdefs = [makeShortDef('λόγος', 'overridden def')];

    bulkInsert(db, [entry], shortdefs, []);

    const runCalls = calls.filter((c) => c.method === 'run');
    const entryParams = runCalls[0].args[1] as unknown[];
    expect(entryParams[3]).toBe('overridden def');
  });

  it('uses entry shortDef as fallback when no shortdef match', () => {
    const { db, calls } = createMockDb();
    const entry = makeEntry(1, 'λόγος', 'λογος');
    entry.shortDef = 'fallback def';

    bulkInsert(db, [entry], [], []);

    const runCalls = calls.filter((c) => c.method === 'run');
    const entryParams = runCalls[0].args[1] as unknown[];
    expect(entryParams[3]).toBe('fallback def');
  });

  it('first shortdef wins for duplicate lemmas', () => {
    const { db, calls } = createMockDb();
    const entries = [makeEntry(1, 'λόγος', 'λογος')];
    const shortdefs = [
      makeShortDef('λόγος', 'first definition'),
      makeShortDef('λόγος', 'second definition'),
    ];

    bulkInsert(db, entries, shortdefs, []);

    const runCalls = calls.filter((c) => c.method === 'run');
    const entryParams = runCalls[0].args[1] as unknown[];
    expect(entryParams[3]).toBe('first definition');
  });

  it('estimates time remaining based on processing rate', () => {
    const { db } = createMockDb();
    const entries = Array.from({ length: 5 }, (_, i) =>
      makeEntry(i + 1, `word${i}`, `word${i}`),
    );
    const progressUpdates: InsertProgress[] = [];

    bulkInsert(db, entries, [], [], (p) => progressUpdates.push({ ...p }), 2);

    // estimatedTimeRemaining should be a number or null
    for (const p of progressUpdates) {
      if (p.entriesProcessed < p.totalEntries) {
        // Should have an estimate when not complete
        expect(p.estimatedTimeRemaining).not.toBeNull();
        expect(p.estimatedTimeRemaining).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
