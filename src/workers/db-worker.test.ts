/**
 * Unit tests for db-worker message dispatch logic.
 *
 * Since the actual SQLite WASM initialization requires a browser/worker
 * environment, these tests validate the message handling structure and
 * error responses when the database is not yet initialized.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// We test the worker's behavior by simulating its message handling.
// The worker posts messages via self.postMessage, which we mock here.

/** Helper to flush the microtask queue so the async onmessage handler completes. */
const flush = () => new Promise(r => setTimeout(r, 0));

describe('db-worker message dispatch', () => {
  let postMessageSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    postMessageSpy = vi.fn();
    // @ts-expect-error - mocking postMessage for worker simulation
    globalThis.postMessage = postMessageSpy;
  });

  it('should handle status request before initialization', async () => {
    // Reset module state by re-importing
    vi.resetModules();

    // Mock sqlite3InitModule to resolve but throw during init (simulates failed init)
    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class { constructor() { throw new Error('OPFS not available'); } },
          DB: class { constructor() { throw new Error('DB init failed'); } },
        },
        opfs: false,
      }),
    }));

    // Import the worker module (triggers initialization)
    await import('./db-worker');
    // Wait for init to complete (it will fail, setting initError)
    await new Promise(resolve => setTimeout(resolve, 10));

    // Simulate a status message
    const statusRequest = { id: 'test-1', type: 'status' as const };
    const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
    handler(new MessageEvent('message', { data: statusRequest }));
    await flush();

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'test-1',
        type: 'status',
        status: expect.objectContaining({
          isReady: false,
          setupRequired: true,
        }),
      })
    );
  });

  it('should return error for non-status requests when not initialized', async () => {
    vi.resetModules();

    // Mock sqlite3InitModule to resolve but throw during init
    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class { constructor() { throw new Error('OPFS not available'); } },
          DB: class { constructor() { throw new Error('DB init failed'); } },
        },
        opfs: false,
      }),
    }));

    await import('./db-worker');
    await new Promise(resolve => setTimeout(resolve, 10));

    const searchRequest = { id: 'test-2', type: 'search' as const, query: 'logos' };
    const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
    handler(new MessageEvent('message', { data: searchRequest }));
    await flush();

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'test-2',
        type: 'error',
        message: expect.any(String),
      })
    );
  });

  it('should handle all known message types without throwing', async () => {
    vi.resetModules();

    // Mock sqlite3InitModule to resolve with a mock sqlite3 object
    const mockDb = {
      selectValue: vi.fn().mockReturnValue(0),
      exec: vi.fn().mockReturnValue([]),
      close: vi.fn(),
    };

    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class {
            constructor() { return mockDb; }
          },
          DB: class {
            constructor() { return mockDb; }
          },
        },
        opfs: true,
      }),
    }));

    await import('./db-worker');

    // Wait for initialization to complete
    await new Promise(resolve => setTimeout(resolve, 10));

    const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;

    const messageTypes = [
      { id: 'a', type: 'status' },
      { id: 'b', type: 'search', query: 'test' },
      { id: 'c', type: 'lookup', lemma: 'λόγος' },
      { id: 'd', type: 'morphology', form: 'λόγων' },
      { id: 'e', type: 'autocomplete', prefix: 'λο' },
      { id: 'f', type: 'history.add', query: 'test' },
      { id: 'g', type: 'history.list' },
      { id: 'h', type: 'bookmark.add', lemma: 'λόγος' },
      { id: 'i', type: 'bookmark.remove', lemma: 'λόγος' },
      { id: 'j', type: 'bookmark.list' },
    ];

    for (const msg of messageTypes) {
      postMessageSpy.mockClear();
      handler(new MessageEvent('message', { data: msg }));
      await flush();
      expect(postMessageSpy).toHaveBeenCalledTimes(1);
      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe(msg.id);
      expect(response.type).not.toBe('error');
    }
  });

  it('should preserve request id in responses', async () => {
    vi.resetModules();

    // Mock sqlite3InitModule to resolve but throw during init
    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class { constructor() { throw new Error('OPFS not available'); } },
          DB: class { constructor() { throw new Error('DB init failed'); } },
        },
        opfs: false,
      }),
    }));

    await import('./db-worker');
    await new Promise(resolve => setTimeout(resolve, 10));

    const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
    const uniqueId = 'unique-request-id-12345';
    handler(new MessageEvent('message', { data: { id: uniqueId, type: 'status' } }));
    await flush();

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: uniqueId })
    );
  });
});

describe('db-worker search handlers', () => {
  let postMessageSpy: ReturnType<typeof vi.fn>;
  let mockDb: {
    selectValue: ReturnType<typeof vi.fn>;
    exec: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    postMessageSpy = vi.fn();
    // @ts-expect-error - mocking postMessage for worker simulation
    globalThis.postMessage = postMessageSpy;
  });

  function setupMockDb(execReturnValue: unknown[] = []) {
    mockDb = {
      selectValue: vi.fn()
        // First call: check for metadata table existence (return 1 to skip schema creation)
        .mockReturnValue(1),
      exec: vi.fn().mockReturnValue(execReturnValue),
      close: vi.fn(),
    };
    return mockDb;
  }

  async function initWorkerWithDb(execReturnValue: unknown[] = []) {
    vi.resetModules();
    const db = setupMockDb(execReturnValue);

    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class {
            constructor() { return db; }
          },
          DB: class {
            constructor() { return db; }
          },
        },
        opfs: true,
      }),
    }));

    await import('./db-worker');
    await new Promise(resolve => setTimeout(resolve, 10));

    return (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
  }

  describe('search handler', () => {
    it('should return empty results for empty query', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 's1', type: 'search', query: '' },
      }));
      await flush();

      expect(postMessageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 's1',
          type: 'results',
          entries: [],
        })
      );
      // Should not call exec for empty query
      expect(mockDb.exec).not.toHaveBeenCalled();
    });

    it('should return empty results for whitespace-only query', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 's2', type: 'search', query: '   ' },
      }));
      await flush();

      expect(postMessageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 's2',
          type: 'results',
          entries: [],
        })
      );
    });

    it('should execute FTS5 MATCH query for Greek input', async () => {
      const mockRows = [{
        id: 1,
        lemma: 'λόγος',
        lemma_normalized: 'λογος',
        short_def: 'word, speech',
        content: JSON.stringify({ senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }], citations: [], crossRefs: [] }),
        source: 'lsj',
      }];

      const handler = await initWorkerWithDb(mockRows);

      handler(new MessageEvent('message', {
        data: { id: 's3', type: 'search', query: 'λόγος' },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('s3');
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(1);
      expect(response.entries[0].lemma).toBe('λόγος');
      expect(response.entries[0].lemmaNormalized).toBe('λογος');
      expect(response.entries[0].shortDef).toBe('word, speech');
      expect(response.entries[0].senses).toHaveLength(1);
    });

    it('should transliterate Latin input to Greek before searching', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 's4', type: 'search', query: 'logos' },
      }));
      await flush();

      // The exec should be called with a normalized Greek query
      expect(mockDb.exec).toHaveBeenCalled();
      const call = mockDb.exec.mock.calls[0];
      const bindArgs = call[1]?.bind ?? call[1];
      // After transliteration of 'logos' → 'λογοσ' (s maps to σ), normalized stays 'λογοσ'
      // The FTS query appends '*' for prefix matching
      if (Array.isArray(bindArgs)) {
        expect(bindArgs[0]).toContain('λογοσ');
      }
    });

    it('should respect custom limit parameter', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 's5', type: 'search', query: 'λόγος', limit: 10 },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      const call = mockDb.exec.mock.calls[0];
      const bindArgs = call[1]?.bind ?? call[1];
      if (Array.isArray(bindArgs)) {
        expect(bindArgs[bindArgs.length - 1]).toBe(10);
      }
    });

    it('should use default limit of 50 when not specified', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 's6', type: 'search', query: 'λόγος' },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      const call = mockDb.exec.mock.calls[0];
      const bindArgs = call[1]?.bind ?? call[1];
      if (Array.isArray(bindArgs)) {
        expect(bindArgs[bindArgs.length - 1]).toBe(50);
      }
    });

    it('should handle malformed JSON content gracefully', async () => {
      const mockRows = [{
        id: 1,
        lemma: 'λόγος',
        lemma_normalized: 'λογος',
        short_def: 'word',
        content: 'not valid json',
        source: 'lsj',
      }];

      const handler = await initWorkerWithDb(mockRows);

      handler(new MessageEvent('message', {
        data: { id: 's7', type: 'search', query: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('results');
      expect(response.entries[0].senses).toEqual([]);
      expect(response.entries[0].citations).toEqual([]);
      expect(response.entries[0].crossRefs).toEqual([]);
    });

    it('should return suggestions when FTS5 returns no results', async () => {
      vi.resetModules();
      const db = {
        selectValue: vi.fn().mockReturnValue(1),
        exec: vi.fn()
          // First call: FTS5 MATCH returns empty
          .mockReturnValueOnce([])
          // Second call: findSuggestions prefix search returns suggestions
          .mockReturnValueOnce([
            { lemma: 'λόγος' },
            { lemma: 'λογίζομαι' },
          ]),
        close: vi.fn(),
      };
      mockDb = db;

      vi.doMock('@sqlite.org/sqlite-wasm', () => ({
        default: () => Promise.resolve({
          oo1: {
            OpfsDb: class { constructor() { return db; } },
            DB: class { constructor() { return db; } },
          },
          opfs: true,
        }),
      }));

      await import('./db-worker');
      await new Promise(resolve => setTimeout(resolve, 10));

      const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
      handler(new MessageEvent('message', {
        data: { id: 'sug1', type: 'search', query: 'λογοσ' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('sug1');
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(0);
      expect(response.suggestions).toBeDefined();
      expect(response.suggestions).toEqual(['λόγος', 'λογίζομαι']);
    });

    it('should not include suggestions when results are found', async () => {
      const mockRows = [{
        id: 1,
        lemma: 'λόγος',
        lemma_normalized: 'λογος',
        short_def: 'word, speech',
        content: JSON.stringify({ senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }], citations: [], crossRefs: [] }),
        source: 'lsj',
      }];

      const handler = await initWorkerWithDb(mockRows);

      handler(new MessageEvent('message', {
        data: { id: 'sug2', type: 'search', query: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(1);
      expect(response.suggestions).toBeUndefined();
    });

    it('should return suggestions when LIKE fallback also returns no results', async () => {
      vi.resetModules();
      const db = {
        selectValue: vi.fn().mockReturnValue(1),
        exec: vi.fn()
          // First call: FTS5 MATCH throws error
          .mockImplementationOnce(() => { throw new Error('FTS5 syntax error'); })
          // Second call: LIKE fallback returns empty
          .mockReturnValueOnce([])
          // Third call: findSuggestions prefix search returns suggestions
          .mockReturnValueOnce([
            { lemma: 'ἄνθρωπος' },
          ]),
        close: vi.fn(),
      };
      mockDb = db;

      vi.doMock('@sqlite.org/sqlite-wasm', () => ({
        default: () => Promise.resolve({
          oo1: {
            OpfsDb: class { constructor() { return db; } },
            DB: class { constructor() { return db; } },
          },
          opfs: true,
        }),
      }));

      await import('./db-worker');
      await new Promise(resolve => setTimeout(resolve, 10));

      const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
      handler(new MessageEvent('message', {
        data: { id: 'sug3', type: 'search', query: 'ανθ' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(0);
      expect(response.suggestions).toBeDefined();
      expect(response.suggestions).toEqual(['ἄνθρωπος']);
    });

    it('should return empty suggestions array when no similar words exist', async () => {
      vi.resetModules();
      const db = {
        selectValue: vi.fn().mockReturnValue(1),
        exec: vi.fn().mockReturnValue([]), // All queries return empty
        close: vi.fn(),
      };
      mockDb = db;

      vi.doMock('@sqlite.org/sqlite-wasm', () => ({
        default: () => Promise.resolve({
          oo1: {
            OpfsDb: class { constructor() { return db; } },
            DB: class { constructor() { return db; } },
          },
          opfs: true,
        }),
      }));

      await import('./db-worker');
      await new Promise(resolve => setTimeout(resolve, 10));

      const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
      handler(new MessageEvent('message', {
        data: { id: 'sug4', type: 'search', query: 'ξξξ' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(0);
      expect(response.suggestions).toEqual([]);
    });

    it('should try progressively shorter prefixes for suggestions', async () => {
      vi.resetModules();
      const db = {
        selectValue: vi.fn().mockReturnValue(1),
        exec: vi.fn()
          // First call: FTS5 MATCH returns empty
          .mockReturnValueOnce([])
          // Second call: findSuggestions with 3-char prefix returns empty
          .mockReturnValueOnce([])
          // Third call: findSuggestions with 2-char prefix returns results
          .mockReturnValueOnce([
            { lemma: 'λέγω' },
            { lemma: 'λείπω' },
          ]),
        close: vi.fn(),
      };
      mockDb = db;

      vi.doMock('@sqlite.org/sqlite-wasm', () => ({
        default: () => Promise.resolve({
          oo1: {
            OpfsDb: class { constructor() { return db; } },
            DB: class { constructor() { return db; } },
          },
          opfs: true,
        }),
      }));

      await import('./db-worker');
      await new Promise(resolve => setTimeout(resolve, 10));

      const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
      handler(new MessageEvent('message', {
        data: { id: 'sug5', type: 'search', query: 'λεξ' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(0);
      expect(response.suggestions).toEqual(['λέγω', 'λείπω']);
    });

    it('should fall back to LIKE query when FTS5 MATCH fails', async () => {
      vi.resetModules();
      const db = {
        selectValue: vi.fn().mockReturnValue(1), // metadata exists, skip schema creation
        exec: vi.fn()
          .mockImplementationOnce(() => { throw new Error('FTS5 syntax error'); })
          .mockReturnValueOnce([{
            id: 1,
            lemma: 'λόγος',
            lemma_normalized: 'λογος',
            short_def: 'word',
            content: JSON.stringify({ senses: [], citations: [], crossRefs: [] }),
            source: 'lsj',
          }]),
        close: vi.fn(),
      };
      mockDb = db;

      vi.doMock('@sqlite.org/sqlite-wasm', () => ({
        default: () => Promise.resolve({
          oo1: {
            OpfsDb: class { constructor() { return db; } },
            DB: class { constructor() { return db; } },
          },
          opfs: true,
        }),
      }));

      await import('./db-worker');
      await new Promise(resolve => setTimeout(resolve, 10));

      const handler = (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
      handler(new MessageEvent('message', {
        data: { id: 's8', type: 'search', query: 'λόγος' },
      }));
      await flush();

      // Should have been called twice: first FTS5 (fails), then LIKE (succeeds)
      expect(db.exec).toHaveBeenCalledTimes(2);
      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('results');
      expect(response.entries).toHaveLength(1);
    });
  });

  describe('lookup handler', () => {
    it('should return null entry when lemma not found', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 'l1', type: 'lookup', lemma: 'nonexistent' },
      }));
      await flush();

      expect(postMessageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'l1',
          type: 'entry',
          entry: null,
        })
      );
    });

    it('should return entry for exact lemma match', async () => {
      const mockRows = [{
        id: 42,
        lemma: 'λόγος',
        lemma_normalized: 'λογος',
        short_def: 'word, speech',
        content: JSON.stringify({
          senses: [{ level: 1, label: 'I', definition: 'word', subsenses: [], citations: [] }],
          citations: [{ author: 'Homer', work: 'Iliad', reference: 'Il.1.1' }],
          crossRefs: ['ἔπος'],
        }),
        source: 'lsj',
      }];

      const handler = await initWorkerWithDb(mockRows);

      handler(new MessageEvent('message', {
        data: { id: 'l2', type: 'lookup', lemma: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('l2');
      expect(response.type).toBe('entry');
      expect(response.entry).not.toBeNull();
      expect(response.entry.id).toBe(42);
      expect(response.entry.lemma).toBe('λόγος');
      expect(response.entry.shortDef).toBe('word, speech');
      expect(response.entry.senses).toHaveLength(1);
      expect(response.entry.citations).toHaveLength(1);
      expect(response.entry.crossRefs).toEqual(['ἔπος']);
    });

    it('should query with the exact lemma as well as its letters', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 'l3', type: 'lookup', lemma: 'λόγος' },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      // Find the call that contains the lookup query
      const lookupCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('AND lemma = ?')
      );
      expect(lookupCall![1].bind).toEqual(['λογοσ', 'λόγος']);
    });
  });

  describe('autocomplete handler', () => {
    it('should return empty suggestions for empty prefix', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'a1', type: 'autocomplete', prefix: '' },
      }));
      await flush();

      expect(postMessageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'a1',
          type: 'autocomplete',
          suggestions: [],
        })
      );
      expect(mockDb.exec).not.toHaveBeenCalled();
    });

    it('should return lemma suggestions for Greek prefix', async () => {
      const mockRows = [
        { lemma: 'λόγος' },
        { lemma: 'λογίζομαι' },
        { lemma: 'λογικός' },
      ];

      const handler = await initWorkerWithDb(mockRows);

      handler(new MessageEvent('message', {
        data: { id: 'a2', type: 'autocomplete', prefix: 'λο' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('a2');
      expect(response.type).toBe('autocomplete');
      expect(response.suggestions).toEqual(['λόγος', 'λογίζομαι', 'λογικός']);
    });

    it('should transliterate Latin prefix before querying', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 'a3', type: 'autocomplete', prefix: 'lo' },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      const call = mockDb.exec.mock.calls[0];
      const bindArgs = call[1]?.bind ?? call[1];
      // After transliteration of 'lo' → 'λο', normalized stays 'λο'
      if (Array.isArray(bindArgs)) {
        expect(bindArgs[0]).toContain('λο');
      }
    });

    it('should use default limit of 10 when not specified', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 'a4', type: 'autocomplete', prefix: 'λο' },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      const call = mockDb.exec.mock.calls[0];
      const bindArgs = call[1]?.bind ?? call[1];
      if (Array.isArray(bindArgs)) {
        expect(bindArgs[1]).toBe(10);
      }
    });

    it('should respect custom limit parameter', async () => {
      const handler = await initWorkerWithDb([]);

      handler(new MessageEvent('message', {
        data: { id: 'a5', type: 'autocomplete', prefix: 'λο', limit: 5 },
      }));
      await flush();

      expect(mockDb.exec).toHaveBeenCalled();
      const call = mockDb.exec.mock.calls[0];
      const bindArgs = call[1]?.bind ?? call[1];
      if (Array.isArray(bindArgs)) {
        expect(bindArgs[1]).toBe(5);
      }
    });
  });
});


describe('db-worker history handlers', () => {
  let postMessageSpy: ReturnType<typeof vi.fn>;
  let mockDb: {
    selectValue: ReturnType<typeof vi.fn>;
    exec: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    postMessageSpy = vi.fn();
    // @ts-expect-error - mocking postMessage for worker simulation
    globalThis.postMessage = postMessageSpy;
  });

  async function initWorkerWithDb(execImpl?: (...args: unknown[]) => unknown) {
    vi.resetModules();
    mockDb = {
      selectValue: vi.fn().mockReturnValue(1),
      exec: execImpl ? vi.fn(execImpl) : vi.fn().mockReturnValue([]),
      close: vi.fn(),
    };

    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class { constructor() { return mockDb; } },
          DB: class { constructor() { return mockDb; } },
        },
        opfs: true,
      }),
    }));

    await import('./db-worker');
    await new Promise(resolve => setTimeout(resolve, 10));

    return (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
  }

  describe('history.add handler', () => {
    it('should insert a query and return updated history list', async () => {
      const historyItems = [
        { id: 1, query: 'λόγος', timestamp: 1000 },
      ];
      const handler = await initWorkerWithDb((...args: unknown[]) => {
        const sql = args[0] as string;
        if (sql.includes('SELECT id, query, timestamp FROM history')) {
          return historyItems;
        }
        return [];
      });

      handler(new MessageEvent('message', {
        data: { id: 'h1', type: 'history.add', query: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('h1');
      expect(response.type).toBe('history');
      expect(response.items).toEqual(historyItems);
    });

    it('should execute INSERT with query and timestamp', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'h2', type: 'history.add', query: 'test query' },
      }));
      await flush();

      // Find the INSERT call
      const insertCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('INSERT INTO history')
      );
      expect(insertCall).toBeDefined();
      const bindArgs = insertCall![1]?.bind;
      expect(bindArgs[0]).toBe('test query');
      expect(typeof bindArgs[1]).toBe('number'); // timestamp
    });

    it('should enforce 100-item cap by deleting oldest entries', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'h3', type: 'history.add', query: 'new query' },
      }));
      await flush();

      // Find the DELETE call that enforces the cap
      const deleteCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('DELETE FROM history WHERE id NOT IN')
      );
      expect(deleteCall).toBeDefined();
      const bindArgs = deleteCall![1]?.bind;
      expect(bindArgs[0]).toBe(100);
    });

    it('should handle database errors gracefully', async () => {
      const handler = await initWorkerWithDb(() => {
        throw new Error('DB write error');
      });

      handler(new MessageEvent('message', {
        data: { id: 'h4', type: 'history.add', query: 'fail' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('h4');
      expect(response.type).toBe('error');
      expect(response.message).toBe('DB write error');
    });
  });

  describe('history.list handler', () => {
    it('should return items ordered by timestamp descending', async () => {
      const historyItems = [
        { id: 3, query: 'newest', timestamp: 3000 },
        { id: 2, query: 'middle', timestamp: 2000 },
        { id: 1, query: 'oldest', timestamp: 1000 },
      ];
      const handler = await initWorkerWithDb((...args: unknown[]) => {
        const sql = args[0] as string;
        if (sql.includes('SELECT id, query, timestamp FROM history')) {
          return historyItems;
        }
        return [];
      });

      handler(new MessageEvent('message', {
        data: { id: 'hl1', type: 'history.list' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('hl1');
      expect(response.type).toBe('history');
      expect(response.items).toHaveLength(3);
      expect(response.items[0].query).toBe('newest');
      expect(response.items[2].query).toBe('oldest');
    });

    it('should return empty array when no history exists', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'hl2', type: 'history.list' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('hl2');
      expect(response.type).toBe('history');
      expect(response.items).toEqual([]);
    });

    it('should query with ORDER BY timestamp DESC', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'hl3', type: 'history.list' },
      }));
      await flush();

      const selectCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('SELECT id, query, timestamp FROM history')
      );
      expect(selectCall).toBeDefined();
      expect(selectCall![0]).toContain('ORDER BY timestamp DESC');
    });

    it('should handle database errors gracefully', async () => {
      const handler = await initWorkerWithDb(() => {
        throw new Error('DB read error');
      });

      handler(new MessageEvent('message', {
        data: { id: 'hl4', type: 'history.list' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('hl4');
      expect(response.type).toBe('error');
      expect(response.message).toBe('DB read error');
    });
  });
});


describe('db-worker bookmark handlers', () => {
  let postMessageSpy: ReturnType<typeof vi.fn>;
  let mockDb: {
    selectValue: ReturnType<typeof vi.fn>;
    exec: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    postMessageSpy = vi.fn();
    // @ts-expect-error - mocking postMessage for worker simulation
    globalThis.postMessage = postMessageSpy;
  });

  async function initWorkerWithDb(execImpl?: (...args: unknown[]) => unknown) {
    vi.resetModules();
    mockDb = {
      selectValue: vi.fn().mockReturnValue(1),
      exec: execImpl ? vi.fn(execImpl) : vi.fn().mockReturnValue([]),
      close: vi.fn(),
    };

    vi.doMock('@sqlite.org/sqlite-wasm', () => ({
      default: () => Promise.resolve({
        oo1: {
          OpfsDb: class { constructor() { return mockDb; } },
          DB: class { constructor() { return mockDb; } },
        },
        opfs: true,
      }),
    }));

    await import('./db-worker');
    await new Promise(resolve => setTimeout(resolve, 10));

    return (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage;
  }

  describe('bookmark.add handler', () => {
    it('should insert a bookmark and return updated list', async () => {
      const bookmarkItems = [
        { id: 1, lemma: 'λόγος', timestamp: 1000 },
      ];
      const handler = await initWorkerWithDb((...args: unknown[]) => {
        const sql = args[0] as string;
        if (sql.includes('SELECT id, lemma, timestamp FROM bookmarks')) {
          return bookmarkItems;
        }
        return [];
      });

      handler(new MessageEvent('message', {
        data: { id: 'b1', type: 'bookmark.add', lemma: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('b1');
      expect(response.type).toBe('bookmarks');
      expect(response.items).toEqual(bookmarkItems);
    });

    it('should keep the original time when a removed word is put back', async () => {
      const handler = await initWorkerWithDb();
      handler(new MessageEvent('message', {
        data: { id: 'b4', type: 'bookmark.add', lemma: 'λόγος', timestamp: 1000 },
      }));
      await flush();

      const insertCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('INSERT OR IGNORE INTO bookmarks')
      );
      expect(insertCall![1]?.bind).toEqual(['λόγος', 1000]);
    });

    it('should use INSERT OR IGNORE for uniqueness', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'b2', type: 'bookmark.add', lemma: 'λόγος' },
      }));
      await flush();

      const insertCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('INSERT OR IGNORE INTO bookmarks')
      );
      expect(insertCall).toBeDefined();
      const bindArgs = insertCall![1]?.bind;
      expect(bindArgs[0]).toBe('λόγος');
      expect(typeof bindArgs[1]).toBe('number'); // timestamp
    });

    it('should not throw when adding duplicate bookmark', async () => {
      // INSERT OR IGNORE should silently skip duplicates
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'b3', type: 'bookmark.add', lemma: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('bookmarks');
      // Should not be an error
      expect(response.type).not.toBe('error');
    });

    it('should handle database errors gracefully', async () => {
      const handler = await initWorkerWithDb(() => {
        throw new Error('DB bookmark error');
      });

      handler(new MessageEvent('message', {
        data: { id: 'b4', type: 'bookmark.add', lemma: 'fail' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('b4');
      expect(response.type).toBe('error');
      expect(response.message).toBe('DB bookmark error');
    });
  });

  describe('bookmark.remove handler', () => {
    it('should delete bookmark by lemma and return updated list', async () => {
      const handler = await initWorkerWithDb((...args: unknown[]) => {
        const sql = args[0] as string;
        if (sql.includes('SELECT id, lemma, timestamp FROM bookmarks')) {
          return []; // After removal, list is empty
        }
        return [];
      });

      handler(new MessageEvent('message', {
        data: { id: 'br1', type: 'bookmark.remove', lemma: 'λόγος' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('br1');
      expect(response.type).toBe('bookmarks');
      expect(response.items).toEqual([]);
    });

    it('should execute DELETE with correct lemma', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'br2', type: 'bookmark.remove', lemma: 'ἄνθρωπος' },
      }));
      await flush();

      const deleteCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('DELETE FROM bookmarks WHERE lemma = ?')
      );
      expect(deleteCall).toBeDefined();
      const bindArgs = deleteCall![1]?.bind;
      expect(bindArgs[0]).toBe('ἄνθρωπος');
    });

    it('should not error when removing non-existent bookmark', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'br3', type: 'bookmark.remove', lemma: 'nonexistent' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.type).toBe('bookmarks');
      expect(response.type).not.toBe('error');
    });

    it('should handle database errors gracefully', async () => {
      const handler = await initWorkerWithDb(() => {
        throw new Error('DB delete error');
      });

      handler(new MessageEvent('message', {
        data: { id: 'br4', type: 'bookmark.remove', lemma: 'fail' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('br4');
      expect(response.type).toBe('error');
      expect(response.message).toBe('DB delete error');
    });
  });

  describe('bookmark.list handler', () => {
    it('should return all bookmarks ordered by timestamp descending', async () => {
      const bookmarkItems = [
        { id: 2, lemma: 'ἄνθρωπος', timestamp: 2000 },
        { id: 1, lemma: 'λόγος', timestamp: 1000 },
      ];
      const handler = await initWorkerWithDb((...args: unknown[]) => {
        const sql = args[0] as string;
        if (sql.includes('SELECT id, lemma, timestamp FROM bookmarks')) {
          return bookmarkItems;
        }
        return [];
      });

      handler(new MessageEvent('message', {
        data: { id: 'bl1', type: 'bookmark.list' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('bl1');
      expect(response.type).toBe('bookmarks');
      expect(response.items).toHaveLength(2);
      expect(response.items[0].lemma).toBe('ἄνθρωπος');
      expect(response.items[1].lemma).toBe('λόγος');
    });

    it('should return empty array when no bookmarks exist', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'bl2', type: 'bookmark.list' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('bl2');
      expect(response.type).toBe('bookmarks');
      expect(response.items).toEqual([]);
    });

    it('should query with ORDER BY timestamp DESC', async () => {
      const handler = await initWorkerWithDb();

      handler(new MessageEvent('message', {
        data: { id: 'bl3', type: 'bookmark.list' },
      }));
      await flush();

      const selectCall = mockDb.exec.mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('SELECT id, lemma, timestamp FROM bookmarks')
      );
      expect(selectCall).toBeDefined();
      expect(selectCall![0]).toContain('ORDER BY timestamp DESC');
    });

    it('should handle database errors gracefully', async () => {
      const handler = await initWorkerWithDb(() => {
        throw new Error('DB read error');
      });

      handler(new MessageEvent('message', {
        data: { id: 'bl4', type: 'bookmark.list' },
      }));
      await flush();

      const response = postMessageSpy.mock.calls[0][0];
      expect(response.id).toBe('bl4');
      expect(response.type).toBe('error');
      expect(response.message).toBe('DB read error');
    });
  });
});
