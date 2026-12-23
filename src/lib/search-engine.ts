/**
 * Client-side worker proxy implementing the SearchEngine interface.
 *
 * Spawns the database Web Worker once and routes all search/lookup/morphology
 * requests through it, matching responses by unique request IDs.
 */

import type { WorkerRequest, WorkerResponse, DistributiveOmit } from '@/types/worker-messages';
import type { DictionaryEntry, MorphAnalysis, DbStatus, BookmarkItem } from '@/types/index';

/** Default timeout for worker requests (10 seconds). */
const DEFAULT_TIMEOUT_MS = 10_000;

interface PendingRequest {
  resolve: (response: WorkerResponse) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface SearchOutcome {
  entries: DictionaryEntry[];
  /** Similar headwords, offered when there are no entries. */
  suggestions: string[];
}

export interface SearchEngine {
  search(query: string): Promise<SearchOutcome>;
  autocomplete(prefix: string): Promise<string[]>;
  lookupLemma(lemma: string): Promise<DictionaryEntry | null>;
  analyzeMorphology(form: string): Promise<MorphAnalysis[]>;
  getStatus(): Promise<DbStatus>;
  /** Send a raw request to the worker (for setup messages). */
  sendRaw(request: DistributiveOmit<WorkerRequest, 'id'>, timeout?: number): Promise<WorkerResponse>;
  /** Save a word. Pass its earlier timestamp to put it back in its old place. */
  addBookmark(lemma: string, timestamp?: number): Promise<BookmarkItem[]>;
  removeBookmark(lemma: string): Promise<BookmarkItem[]>;
  listBookmarks(): Promise<BookmarkItem[]>;
  dispose(): void;
}

/**
 * Create a SearchEngine backed by the database worker.
 *
 * The worker is spawned once and reused for all requests. Each request
 * is assigned a unique ID; the response is matched by that ID and the
 * corresponding promise is resolved.
 */
export function createSearchEngine(
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  workerFactory?: () => Worker,
): SearchEngine {
  const pending = new Map<string, PendingRequest>();
  let requestCounter = 0;

  const worker: Worker = workerFactory
    ? workerFactory()
    : new Worker(new URL('../workers/db-worker.ts', import.meta.url), { type: 'module' });

  /** Generate a unique request ID. */
  function nextId(): string {
    return `req-${++requestCounter}-${Date.now()}`;
  }

  /** Send a request to the worker and return a promise for the response. */
  function sendRequest(request: DistributiveOmit<WorkerRequest, 'id'>): Promise<WorkerResponse> {
    const id = nextId();
    const message = { ...request, id } as WorkerRequest;

    return new Promise<WorkerResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Worker request timed out after ${timeoutMs}ms (id: ${id})`));
      }, timeoutMs);

      pending.set(id, { resolve, reject, timer });
      worker.postMessage(message);
    });
  }

  /** Handle messages coming back from the worker. */
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const response = event.data;
    const entry = pending.get(response.id);
    if (!entry) return; // Stale or unknown response — ignore

    clearTimeout(entry.timer);
    pending.delete(response.id);
    entry.resolve(response);
  };

  /** Handle unrecoverable worker errors. */
  worker.onerror = (event: ErrorEvent) => {
    const error = new Error(`Worker error: ${event.message ?? 'Unknown error'}`);
    // Reject all pending requests
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(error);
      pending.delete(id);
    }
  };

  return {
    async search(query: string): Promise<SearchOutcome> {
      const response = await sendRequest({ type: 'search', query });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'results') {
        return { entries: response.entries, suggestions: response.suggestions ?? [] };
      }
      return { entries: [], suggestions: [] };
    },

    async autocomplete(prefix: string): Promise<string[]> {
      const response = await sendRequest({ type: 'autocomplete', prefix });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'autocomplete') {
        return response.suggestions;
      }
      return [];
    },

    async lookupLemma(lemma: string): Promise<DictionaryEntry | null> {
      const response = await sendRequest({ type: 'lookup', lemma });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'entry') {
        return response.entry;
      }
      return null;
    },

    async analyzeMorphology(form: string): Promise<MorphAnalysis[]> {
      const response = await sendRequest({ type: 'morphology', form });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'morphology') {
        return response.analyses;
      }
      return [];
    },

    async getStatus(): Promise<DbStatus> {
      const response = await sendRequest({ type: 'status' });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'status') {
        return response.status;
      }
      throw new Error('Unexpected response type for status request');
    },


    async addBookmark(lemma: string, timestamp?: number): Promise<BookmarkItem[]> {
      const response = await sendRequest({ type: 'bookmark.add', lemma, timestamp });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'bookmarks') {
        return response.items;
      }
      return [];
    },

    async removeBookmark(lemma: string): Promise<BookmarkItem[]> {
      const response = await sendRequest({ type: 'bookmark.remove', lemma });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'bookmarks') {
        return response.items;
      }
      return [];
    },

    async listBookmarks(): Promise<BookmarkItem[]> {
      const response = await sendRequest({ type: 'bookmark.list' });
      if (response.type === 'error') {
        throw new Error(response.message);
      }
      if (response.type === 'bookmarks') {
        return response.items;
      }
      return [];
    },

    async sendRaw(request: DistributiveOmit<WorkerRequest, 'id'>, timeout?: number): Promise<WorkerResponse> {
      const id = nextId();
      const message = { ...request, id } as WorkerRequest;

      return new Promise<WorkerResponse>((resolve, reject) => {
        const ms = timeout ?? 120_000; // 2 min default for setup operations
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Worker request timed out after ${ms}ms (id: ${id})`));
        }, ms);

        pending.set(id, { resolve, reject, timer });
        worker.postMessage(message);
      });
    },

    dispose(): void {
      // Reject any remaining pending requests
      for (const [id, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('SearchEngine disposed'));
        pending.delete(id);
      }
      worker.terminate();
    },
  };
}
