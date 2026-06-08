// Feature: diogenes, Property 11: History Size Invariant
// Feature: diogenes, Property 12: History Ordering
// Feature: diogenes, Property 13: Bookmark Round-Trip

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// --- Simulated History Logic ---
// Mirrors the db-worker.ts history handler behavior:
// - Insert query with timestamp
// - Enforce 100-item cap by keeping only the most recent 100

interface HistoryItem {
  query: string;
  timestamp: number;
}

const HISTORY_CAP = 100;

/**
 * Simulate adding queries to history and enforcing the 100-item cap.
 * This mirrors the logic in db-worker.ts handleHistoryAdd:
 * INSERT then DELETE entries not in the most recent 100.
 */
function simulateHistoryAdd(history: HistoryItem[], query: string, timestamp: number): HistoryItem[] {
  // Add the new item
  const updated = [...history, { query, timestamp }];
  // Enforce cap: sort by timestamp descending, keep only the most recent 100
  updated.sort((a, b) => b.timestamp - a.timestamp);
  return updated.slice(0, HISTORY_CAP);
}

/**
 * Get history list ordered by timestamp descending (newest first).
 * Mirrors handleHistoryList in db-worker.ts.
 */
function getHistoryList(history: HistoryItem[]): HistoryItem[] {
  return [...history].sort((a, b) => b.timestamp - a.timestamp);
}

// --- Simulated Bookmark Logic ---
// Mirrors the db-worker.ts bookmark handler behavior:
// - INSERT OR IGNORE (unique by lemma)

interface BookmarkItem {
  lemma: string;
  timestamp: number;
}

/**
 * Simulate adding a bookmark. Uses set semantics (no duplicates by lemma).
 * Mirrors handleBookmarkAdd with INSERT OR IGNORE.
 */
function simulateBookmarkAdd(bookmarks: BookmarkItem[], lemma: string, timestamp: number): BookmarkItem[] {
  // INSERT OR IGNORE: only add if lemma not already present
  const exists = bookmarks.some(b => b.lemma === lemma);
  if (exists) return bookmarks;
  return [...bookmarks, { lemma, timestamp }];
}

/**
 * Get bookmark list ordered by timestamp descending.
 * Mirrors handleBookmarkList in db-worker.ts.
 */
function getBookmarkList(bookmarks: BookmarkItem[]): BookmarkItem[] {
  return [...bookmarks].sort((a, b) => b.timestamp - a.timestamp);
}

// --- Generators ---

/** Generate a non-empty query string (simulating search queries) */
const queryArb = fc.string({ minLength: 1, maxLength: 50 });

/** Generate a non-empty lemma string (simulating Greek lemmas) */
const lemmaArb = fc.string({ minLength: 1, maxLength: 30 });

// --- Property Tests ---

describe('Property 11: History Size Invariant', () => {
  // **Validates: Requirements 10.1**

  it('adding N > 100 queries results in exactly 100 items, all from the most recent 100', () => {
    fc.assert(
      fc.property(
        // Generate between 101 and 200 queries
        fc.integer({ min: 101, max: 200 }),
        (n) => {
          let history: HistoryItem[] = [];

          // Add N queries with incrementing timestamps
          for (let i = 0; i < n; i++) {
            history = simulateHistoryAdd(history, `query_${i}`, i);
          }

          const list = getHistoryList(history);

          // History must contain exactly 100 items
          expect(list).toHaveLength(HISTORY_CAP);

          // All items must be from the most recent 100 queries
          // The most recent 100 queries have timestamps [n-100, n-1]
          const minExpectedTimestamp = n - HISTORY_CAP;
          for (const item of list) {
            expect(item.timestamp).toBeGreaterThanOrEqual(minExpectedTimestamp);
            expect(item.timestamp).toBeLessThan(n);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('adding exactly 100 queries results in exactly 100 items', () => {
    fc.assert(
      fc.property(
        fc.constant(100),
        (n) => {
          let history: HistoryItem[] = [];

          for (let i = 0; i < n; i++) {
            history = simulateHistoryAdd(history, `query_${i}`, i);
          }

          const list = getHistoryList(history);
          expect(list).toHaveLength(100);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('adding N > 100 queries with arbitrary strings still enforces the cap', () => {
    fc.assert(
      fc.property(
        fc.array(queryArb, { minLength: 101, maxLength: 200 }),
        (queries) => {
          let history: HistoryItem[] = [];

          for (let i = 0; i < queries.length; i++) {
            history = simulateHistoryAdd(history, queries[i], i);
          }

          const list = getHistoryList(history);

          // Must never exceed 100 items
          expect(list).toHaveLength(HISTORY_CAP);

          // All items should have timestamps from the most recent 100
          const minExpectedTimestamp = queries.length - HISTORY_CAP;
          for (const item of list) {
            expect(item.timestamp).toBeGreaterThanOrEqual(minExpectedTimestamp);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('Property 12: History Ordering', () => {
  // **Validates: Requirements 10.2**

  it('history list is always ordered by timestamp descending (newest first)', () => {
    fc.assert(
      fc.property(
        // Generate a list of distinct timestamps (using uniqueArray)
        fc.uniqueArray(fc.nat({ max: 100000 }), { minLength: 2, maxLength: 100 }),
        (timestamps) => {
          let history: HistoryItem[] = [];

          // Add queries with the generated distinct timestamps (in arbitrary order)
          for (let i = 0; i < timestamps.length; i++) {
            history = simulateHistoryAdd(history, `query_${i}`, timestamps[i]);
          }

          const list = getHistoryList(history);

          // Verify descending order
          for (let i = 1; i < list.length; i++) {
            expect(list[i - 1].timestamp).toBeGreaterThan(list[i].timestamp);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('history ordering holds even when timestamps are added in non-sequential order', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.nat({ max: 100000 }), { minLength: 5, maxLength: 50 }),
        (timestamps) => {
          let history: HistoryItem[] = [];

          // Shuffle timestamps to simulate non-sequential additions
          const shuffled = [...timestamps].sort(() => Math.random() - 0.5);

          for (let i = 0; i < shuffled.length; i++) {
            history = simulateHistoryAdd(history, `query_${i}`, shuffled[i]);
          }

          const list = getHistoryList(history);

          // Verify strict descending order
          for (let i = 1; i < list.length; i++) {
            expect(list[i - 1].timestamp).toBeGreaterThan(list[i].timestamp);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('Property 13: Bookmark Round-Trip', () => {
  // **Validates: Requirements 10.3**

  it('bookmarking a lemma ensures it appears in the bookmark list', () => {
    fc.assert(
      fc.property(
        lemmaArb,
        (lemma) => {
          let bookmarks: BookmarkItem[] = [];

          // Add the bookmark
          bookmarks = simulateBookmarkAdd(bookmarks, lemma, Date.now());

          const list = getBookmarkList(bookmarks);

          // The lemma must appear in the list
          const found = list.some(b => b.lemma === lemma);
          expect(found).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('bookmarking multiple lemmas ensures all appear in the bookmark list', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(lemmaArb, { minLength: 1, maxLength: 50 }),
        (lemmas) => {
          let bookmarks: BookmarkItem[] = [];

          // Add all bookmarks with distinct timestamps
          for (let i = 0; i < lemmas.length; i++) {
            bookmarks = simulateBookmarkAdd(bookmarks, lemmas[i], i);
          }

          const list = getBookmarkList(bookmarks);

          // All lemmas must appear in the list
          for (const lemma of lemmas) {
            const found = list.some(b => b.lemma === lemma);
            expect(found).toBe(true);
          }

          // List length should equal number of unique lemmas
          expect(list).toHaveLength(lemmas.length);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('bookmarking the same lemma twice does not create duplicates', () => {
    fc.assert(
      fc.property(
        lemmaArb,
        (lemma) => {
          let bookmarks: BookmarkItem[] = [];

          // Add the same lemma twice
          bookmarks = simulateBookmarkAdd(bookmarks, lemma, 1);
          bookmarks = simulateBookmarkAdd(bookmarks, lemma, 2);

          const list = getBookmarkList(bookmarks);

          // Should only have one entry
          expect(list).toHaveLength(1);
          expect(list[0].lemma).toBe(lemma);
        }
      ),
      { numRuns: 100 }
    );
  });
});
