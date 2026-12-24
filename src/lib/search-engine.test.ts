/**
 * Unit tests for the SearchEngine client-side worker proxy.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSearchEngine, type SearchEngine } from './search-engine';
import type { WorkerResponse } from '@/types/worker-messages';

/**
 * Creates a mock Worker that captures postMessage calls and allows
 * simulating responses via onmessage.
 */
function createMockWorker() {
  let onmessageHandler: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  let onerrorHandler: ((event: ErrorEvent) => void) | null = null;
  const posted: unknown[] = [];

  const mockWorker = {
    postMessage(data: unknown) {
      posted.push(data);
    },
    terminate: vi.fn(),
    get onmessage() {
      return onmessageHandler;
    },
    set onmessage(handler: ((event: MessageEvent<WorkerResponse>) => void) | null) {
      onmessageHandler = handler;
    },
    get onerror() {
      return onerrorHandler;
    },
    set onerror(handler: ((event: ErrorEvent) => void) | null) {
      onerrorHandler = handler;
    },
    // Helpers for tests
    getPosted: () => posted,
    simulateResponse(response: WorkerResponse) {
      if (onmessageHandler) {
        onmessageHandler({ data: response } as MessageEvent<WorkerResponse>);
      }
    },
    simulateError(message: string) {
      if (onerrorHandler) {
        onerrorHandler({ message } as ErrorEvent);
      }
    },
  };

  return mockWorker;
}

describe('SearchEngine', () => {
  let mockWorker: ReturnType<typeof createMockWorker>;
  let engine: SearchEngine;

  beforeEach(() => {
    vi.useFakeTimers();
    mockWorker = createMockWorker();
    engine = createSearchEngine(5000, () => mockWorker as unknown as Worker);
  });

  afterEach(() => {
    // Dispose engine to clean up pending requests; catch any rejections
    // that result from disposing mid-flight (expected in some tests).
    try {
      engine.dispose();
    } catch {
      // ignore
    }
    vi.useRealTimers();
  });

  describe('search()', () => {
    it('sends a search request and resolves with entries', async () => {
      const promise = engine.search('λόγος');

      // Verify the request was posted
      const posted = mockWorker.getPosted();
      expect(posted).toHaveLength(1);
      const request = posted[0] as { id: string; type: string; query: string };
      expect(request.type).toBe('search');
      expect(request.query).toBe('λόγος');

      // Simulate worker response
      mockWorker.simulateResponse({
        id: request.id,
        type: 'results',
        entries: [
          {
            id: 1,
            lemma: 'λόγος',
            lemmaNormalized: 'λογος',
            shortDef: 'word, speech',
            grammar: null,
            senses: [],
            citations: [],
            crossRefs: [],
            source: 'lsj',
          },
        ],
      });

      const { entries, suggestions } = await promise;
      expect(entries).toHaveLength(1);
      expect(entries[0].lemma).toBe('λόγος');
      expect(suggestions).toEqual([]);
    });

    it('resolves with the worker suggestions when there are no entries', async () => {
      const promise = engine.search('λογξ');
      const request = mockWorker.getPosted()[0] as { id: string };

      mockWorker.simulateResponse({
        id: request.id,
        type: 'results',
        entries: [],
        suggestions: ['λόγος', 'λογίζομαι'],
      });

      await expect(promise).resolves.toEqual({
        entries: [],
        suggestions: ['λόγος', 'λογίζομαι'],
      });
    });

    it('throws when worker returns an error response', async () => {
      const promise = engine.search('bad');

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string };

      mockWorker.simulateResponse({
        id: request.id,
        type: 'error',
        message: 'Database not ready',
      });

      await expect(promise).rejects.toThrow('Database not ready');
    });
  });

  describe('autocomplete()', () => {
    it('sends an autocomplete request and resolves with suggestions', async () => {
      const promise = engine.autocomplete('λογ');

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string; type: string; prefix: string };
      expect(request.type).toBe('autocomplete');
      expect(request.prefix).toBe('λογ');

      mockWorker.simulateResponse({
        id: request.id,
        type: 'autocomplete',
        suggestions: ['λόγος', 'λογίζομαι', 'λογικός'],
      });

      const results = await promise;
      expect(results).toEqual(['λόγος', 'λογίζομαι', 'λογικός']);
    });
  });

  describe('lookupLemma()', () => {
    it('sends a lookup request and resolves with an entry', async () => {
      const promise = engine.lookupLemma('λόγος');

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string; type: string; lemma: string };
      expect(request.type).toBe('lookup');
      expect(request.lemma).toBe('λόγος');

      mockWorker.simulateResponse({
        id: request.id,
        type: 'entry',
        entry: {
          id: 1,
          lemma: 'λόγος',
          lemmaNormalized: 'λογος',
          shortDef: 'word, speech',
            grammar: null,
          senses: [],
          citations: [],
          crossRefs: [],
          source: 'lsj',
        },
      });

      const result = await promise;
      expect(result).not.toBeNull();
      expect(result!.lemma).toBe('λόγος');
    });

    it('resolves with null when entry is not found', async () => {
      const promise = engine.lookupLemma('nonexistent');

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string };

      mockWorker.simulateResponse({
        id: request.id,
        type: 'entry',
        entry: null,
      });

      const result = await promise;
      expect(result).toBeNull();
    });
  });

  describe('analyzeMorphology()', () => {
    it('sends a morphology request and resolves with analyses', async () => {
      const promise = engine.analyzeMorphology('λόγων');

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string; type: string; form: string };
      expect(request.type).toBe('morphology');
      expect(request.form).toBe('λόγων');

      mockWorker.simulateResponse({
        id: request.id,
        type: 'morphology',
        analyses: [
          {
            form: 'λόγων',
            lemma: 'λόγος',
            headword: 'λόγος',
            partOfSpeech: 'noun',
            parsing: { case: 'genitive', number: 'plural', gender: 'masculine' },
          },
        ],
      });

      const results = await promise;
      expect(results).toHaveLength(1);
      expect(results[0].lemma).toBe('λόγος');
      expect(results[0].parsing.case).toBe('genitive');
    });
  });

  describe('timeout handling', () => {
    it('rejects with timeout error when worker does not respond', async () => {
      const promise = engine.search('slow');

      // Advance time past the timeout
      vi.advanceTimersByTime(5001);

      await expect(promise).rejects.toThrow(/timed out/);
    });

    it('does not resolve after timeout even if response arrives late', async () => {
      const promise = engine.search('slow');
      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string };

      // Advance past timeout
      vi.advanceTimersByTime(5001);

      // Late response arrives
      mockWorker.simulateResponse({
        id: request.id,
        type: 'results',
        entries: [],
      });

      await expect(promise).rejects.toThrow(/timed out/);
    });
  });

  describe('worker error handling', () => {
    it('rejects all pending requests when worker errors', async () => {
      const promise1 = engine.search('query1');
      const promise2 = engine.autocomplete('pre');

      mockWorker.simulateError('Worker crashed');

      await expect(promise1).rejects.toThrow(/Worker error/);
      await expect(promise2).rejects.toThrow(/Worker error/);
    });
  });

  describe('request ID uniqueness', () => {
    it('assigns unique IDs to concurrent requests', () => {
      // Fire requests without awaiting — we only care about the posted IDs
      const p1 = engine.search('a').catch(() => {});
      const p2 = engine.search('b').catch(() => {});
      const p3 = engine.search('c').catch(() => {});

      const posted = mockWorker.getPosted() as Array<{ id: string }>;
      const ids = posted.map((p) => p.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(3);

      // Clean up pending requests
      engine.dispose();
      return Promise.all([p1, p2, p3]);
    });
  });

  describe('mismatched response ID handling', () => {
    it('ignores a response with an ID that does not match any pending request', async () => {
      const promise = engine.search('test');

      const posted = mockWorker.getPosted();
      void posted[0]; // request exists but we intentionally use a mismatched ID below

      // Send a response with a completely different ID
      mockWorker.simulateResponse({
        id: 'non-existent-id-xyz',
        type: 'results',
        entries: [],
      });

      // The original request should still be pending (not resolved)
      // Advance time to trigger timeout, proving the mismatched response was ignored
      vi.advanceTimersByTime(5001);

      await expect(promise).rejects.toThrow(/timed out/);
    });

    it('does not resolve other pending requests when a mismatched ID arrives', async () => {
      const promise1 = engine.search('alpha');
      const promise2 = engine.autocomplete('bet');

      // Send a response with an ID that matches neither request
      mockWorker.simulateResponse({
        id: 'bogus-id-999',
        type: 'results',
        entries: [],
      });

      // Both requests should still be pending — trigger timeout
      vi.advanceTimersByTime(5001);

      await expect(promise1).rejects.toThrow(/timed out/);
      await expect(promise2).rejects.toThrow(/timed out/);
    });
  });

  describe('concurrent request independence', () => {
    it('resolves multiple concurrent requests independently with correct responses', async () => {
      const promise1 = engine.search('λόγος');
      const promise2 = engine.autocomplete('ἀρ');
      const promise3 = engine.lookupLemma('φύσις');

      const posted = mockWorker.getPosted() as Array<{ id: string; type: string }>;
      expect(posted).toHaveLength(3);

      const [req1, req2, req3] = posted;

      // Respond out of order (req3 first, then req1, then req2)
      mockWorker.simulateResponse({
        id: req3.id,
        type: 'entry',
        entry: {
          id: 2,
          lemma: 'φύσις',
          lemmaNormalized: 'φυσις',
          shortDef: 'nature',
            grammar: null,
          senses: [],
          citations: [],
          crossRefs: [],
          source: 'lsj',
        },
      });

      mockWorker.simulateResponse({
        id: req1.id,
        type: 'results',
        entries: [
          {
            id: 1,
            lemma: 'λόγος',
            lemmaNormalized: 'λογος',
            shortDef: 'word',
            grammar: null,
            senses: [],
            citations: [],
            crossRefs: [],
            source: 'lsj',
          },
        ],
      });

      mockWorker.simulateResponse({
        id: req2.id,
        type: 'autocomplete',
        suggestions: ['ἀρετή', 'ἀρχή'],
      });

      const [result1, result2, result3] = await Promise.all([promise1, promise2, promise3]);

      // Each request resolved with its own correct data
      expect(result1.entries).toHaveLength(1);
      expect(result1.entries[0].lemma).toBe('λόγος');

      expect(result2).toEqual(['ἀρετή', 'ἀρχή']);

      expect(result3).not.toBeNull();
      expect(result3!.lemma).toBe('φύσις');
    });

    it('resolving one request does not affect other pending requests', async () => {
      const promise1 = engine.search('first');
      const promise2 = engine.search('second');

      const posted = mockWorker.getPosted() as Array<{ id: string }>;
      const [req1, _req2] = posted;

      // Only resolve the first request
      mockWorker.simulateResponse({
        id: req1.id,
        type: 'results',
        entries: [],
      });

      const result1 = await promise1;
      expect(result1).toEqual({ entries: [], suggestions: [] });

      // Second request should still be pending — timeout proves it
      vi.advanceTimersByTime(5001);
      await expect(promise2).rejects.toThrow(/timed out/);
    });
  });

  describe('getStatus()', () => {
    it('sends a status request and resolves with DbStatus', async () => {
      const promise = engine.getStatus();

      const posted = mockWorker.getPosted();
      expect(posted).toHaveLength(1);
      const request = posted[0] as { id: string; type: string };
      expect(request.type).toBe('status');

      mockWorker.simulateResponse({
        id: request.id,
        type: 'status',
        status: {
          isReady: true,
          setupRequired: false,
          stored: true,
          version: '1.0.0',
          entryCount: 116000,
          morphCount: 500000,
        },
      });

      const result = await promise;
      expect(result.isReady).toBe(true);
      expect(result.setupRequired).toBe(false);
      expect(result.version).toBe('1.0.0');
      expect(result.entryCount).toBe(116000);
      expect(result.morphCount).toBe(500000);
    });

    it('resolves with setupRequired true when database is fresh', async () => {
      const promise = engine.getStatus();

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string };

      mockWorker.simulateResponse({
        id: request.id,
        type: 'status',
        status: {
          isReady: true,
          setupRequired: true,
          stored: true,
          version: null,
          entryCount: 0,
          morphCount: 0,
        },
      });

      const result = await promise;
      expect(result.setupRequired).toBe(true);
      expect(result.version).toBeNull();
      expect(result.entryCount).toBe(0);
    });

    it('throws when worker returns an error response', async () => {
      const promise = engine.getStatus();

      const posted = mockWorker.getPosted();
      const request = posted[0] as { id: string };

      mockWorker.simulateResponse({
        id: request.id,
        type: 'error',
        message: 'Worker not initialized',
      });

      await expect(promise).rejects.toThrow('Worker not initialized');
    });
  });

  describe('dispose()', () => {
    it('terminates the worker', () => {
      engine.dispose();
      expect(mockWorker.terminate).toHaveBeenCalled();
    });

    it('rejects pending requests on dispose', async () => {
      const promise = engine.search('pending');
      engine.dispose();
      await expect(promise).rejects.toThrow(/disposed/);
    });
  });
});
