/**
 * Database Web Worker — hosts SQLite WASM with OPFS persistence.
 *
 * This worker initializes SQLite WASM with the OPFS VFS backend and
 * dispatches incoming WorkerRequest messages to appropriate handlers,
 * returning WorkerResponse messages via postMessage.
 */

import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { Database } from '@sqlite.org/sqlite-wasm';
import type { WorkerRequest, WorkerResponse } from '@/types/worker-messages';
import type { DbStatus, DictionaryEntry, MorphAnalysis, Sense, Citation } from '@/types/index';
import { createSchema, upgradeSchema, beginEntries, finishEntries, clearLeftovers, resetMorphology, INSERT_MORPHOLOGY, NEXT_ENTRIES, NEXT_ENTRIES_FTS } from '@/lib/db-schema';
import { describeTags } from '@/lib/morph-tags';
import type { MorphRow } from '@/lib/parsers/morpheus-parser';
import { isGreekScript, toGreek, normalizeForm, normalizeGreek } from '@/lib/transliterator';

let db: Database | null = null;
let isReady = false;
let stored = false;
let initError: string | null = null;

/**
 * Initialize SQLite WASM with OPFS VFS backend.
 */
async function initDatabase(): Promise<void> {
  try {
    const sqlite3 = await sqlite3InitModule();

    // Log what's available for debugging
    console.log('[db-worker] sqlite3 loaded. crossOriginIsolated:', self.crossOriginIsolated);
    console.log('[db-worker] sqlite3.oo1 keys:', Object.keys(sqlite3.oo1 ?? {}));
    console.log('[db-worker] Has OpfsDb:', 'OpfsDb' in (sqlite3.oo1 ?? {}));

    // OPFS requires crossOriginIsolated context AND the OpfsDb class
    if (self.crossOriginIsolated && sqlite3.oo1?.OpfsDb) {
      try {
        db = new sqlite3.oo1.OpfsDb('/diogenes.sqlite3', 'c');
        stored = true;
        console.log('[db-worker] Using OPFS database — data will persist.');
      } catch (opfsErr) {
        console.warn('[db-worker] OpfsDb failed, falling back to in-memory:', opfsErr);
        db = new sqlite3.oo1.DB(':memory:', 'c');
        console.warn('OPFS not available, using in-memory database. Data will not persist.');
      }
    } else {
      db = new sqlite3.oo1.DB(':memory:', 'c');
      console.warn('OPFS not available, using in-memory database. Data will not persist.');
      if (!self.crossOriginIsolated) {
        console.warn('[db-worker] Reason: page is not cross-origin isolated. Need COOP + COEP headers.');
      }
    }

    // Create schema on first initialization (when metadata table doesn't exist)
    const hasMetadata = (db.selectValue(
      "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='metadata'"
    ) as number) > 0;

    if (!hasMetadata) {
      createSchema(db);
    } else {
      upgradeSchema(db);
    }

    isReady = true;
  } catch (err) {
    initError = err instanceof Error ? err.message : String(err);
    console.error('Failed to initialize SQLite WASM:', initError);
  }
}

/** Default limits for search and autocomplete queries. */
const DEFAULT_SEARCH_LIMIT = 50;
const DEFAULT_AUTOCOMPLETE_LIMIT = 10;

/**
 * Convert a raw database row into a DictionaryEntry object.
 * Parses the JSON `content` column back into senses, citations, and crossRefs.
 */
function rowToEntry(row: Record<string, unknown>): DictionaryEntry {
  const content = row.content as string;
  let senses: Sense[] = [];
  let citations: Citation[] = [];
  let crossRefs: string[] = [];

  try {
    const parsed = JSON.parse(content);
    senses = parsed.senses ?? [];
    citations = parsed.citations ?? [];
    crossRefs = parsed.crossRefs ?? [];
  } catch {
    // If content is not valid JSON, leave defaults
  }

  let grammar: string | null = null;
  try {
    const parsed = JSON.parse(content);
    if (typeof parsed.grammar === 'string') grammar = parsed.grammar;
  } catch {}

  return {
    id: row.id as number,
    lemma: row.lemma as string,
    lemmaNormalized: row.lemma_normalized as string,
    shortDef: (row.short_def as string) ?? null,
    grammar,
    senses,
    citations,
    crossRefs,
    source: (row.source as string) ?? 'lsj',
  };
}

/**
 * Normalize a search query: transliterate Latin to Greek if needed,
 * then strip diacritics for FTS matching.
 */
function normalizeQuery(query: string): string {
  const trimmed = query.trim();
  if (trimmed.length === 0) return '';

  // If input is Latin, convert to Greek first
  const greek = isGreekScript(trimmed) ? trimmed : toGreek(trimmed);

  // Strip diacritics for accent-insensitive matching, and remove hyphens
  // (LSJ headwords use hyphens to mark suffixes: τροφ-εῖα should match τροφεῖα)
  return normalizeGreek(greek).replace(/-/g, '');
}

/**
 * Find the dictionary's own spelling of a Morpheus headword. The dictionary
 * often adds hyphens and vowel lengths (λόγ-ιος, πᾰχύς) and sometimes differs
 * in accent or in capitalising the word.
 */
function findHeadword(lemma: string): string | null {
  const letters = normalizeGreek(lemma);
  const first = letters.charAt(0);
  const otherCase = (first === first.toLowerCase() ? first.toUpperCase() : first.toLowerCase()) + letters.slice(1);
  const rows = db!.exec(
    `SELECT DISTINCT lemma FROM entries WHERE lemma_normalized IN (?, ?)`,
    { bind: [letters, otherCase], returnValue: 'resultRows', rowMode: 'object' }
  ) as Record<string, unknown>[];
  const spellings = rows.map(row => row.lemma as string);

  const withoutHyphens = (text: string) => text.replace(/-/g, '').normalize('NFC');
  const withoutLengths = (text: string) =>
    withoutHyphens(text).normalize('NFD').replace(/[\u0304\u0306]/g, '');

  return spellings.find(spelling => spelling === lemma)
    ?? spellings.find(spelling => withoutHyphens(spelling) === withoutHyphens(lemma))
    ?? spellings.find(spelling => withoutLengths(spelling) === withoutLengths(lemma))
    ?? spellings[0]
    ?? null;
}

/**
 * Handle 'morphology' request — find the headwords an inflected form can
 * belong to, those with a dictionary entry first.
 */
function handleMorphology(id: string, form: string): WorkerResponse {
  const trimmed = form.trim();
  const greek = isGreekScript(trimmed) ? trimmed : toGreek(trimmed);
  const normalized = normalizeForm(greek);
  if (normalized.length === 0) {
    return { id, type: 'morphology', analyses: [] };
  }

  try {
    const find = (formNormalized: string) => db!.exec(
      `SELECT lemma, tags FROM morphology WHERE form_normalized = ?`,
      { bind: [formNormalized], returnValue: 'resultRows', rowMode: 'object' }
    ) as Record<string, unknown>[];
    let rows = find(normalized);
    // An elided form may be typed without its mark
    if (rows.length === 0) rows = find(`${normalized}’`);

    const analyses: MorphAnalysis[] = rows.flatMap(row => {
      const lemma = row.lemma as string;
      const headword = findHeadword(lemma);
      return describeTags(row.tags as string).map(description => ({ form: greek, lemma, headword, ...description }));
    });
    analyses.sort((a, b) => Number(a.headword === null) - Number(b.headword === null));

    return { id, type: 'morphology', analyses };
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Maximum number of suggestions to return when no results are found. */
const MAX_SUGGESTIONS = 5;

/**
 * Find similar headword suggestions when a search returns no results.
 * Strategy:
 * 1. Try a broader prefix search using the first 2-3 characters of the query
 * 2. If that also returns nothing, progressively shorten the query by removing trailing characters
 */
function findSuggestions(normalized: string): string[] {
  // Try prefix of length min(3, query length), then 2
  const prefixLengths = [
    Math.min(3, normalized.length),
    2,
  ];

  for (const prefixLen of prefixLengths) {
    if (prefixLen > normalized.length || prefixLen < 1) continue;

    const prefix = normalized.slice(0, prefixLen);
    try {
      const rows = db!.exec(
        `SELECT DISTINCT lemma FROM entries
         WHERE lemma_normalized LIKE ? || '%'
         ORDER BY lemma_normalized
         LIMIT ?`,
        { bind: [prefix, MAX_SUGGESTIONS], returnValue: 'resultRows', rowMode: 'object' }
      ) as Record<string, unknown>[];

      const suggestions = (rows ?? []).map(row => row.lemma as string);
      if (suggestions.length > 0) {
        return suggestions;
      }
    } catch {
      // Continue to next prefix length
    }
  }

  // Last resort: try removing trailing characters one at a time
  for (let len = normalized.length - 1; len >= 2; len--) {
    const shortened = normalized.slice(0, len);
    try {
      const rows = db!.exec(
        `SELECT DISTINCT lemma FROM entries
         WHERE lemma_normalized LIKE ? || '%'
         ORDER BY lemma_normalized
         LIMIT ?`,
        { bind: [shortened, MAX_SUGGESTIONS], returnValue: 'resultRows', rowMode: 'object' }
      ) as Record<string, unknown>[];

      const suggestions = (rows ?? []).map(row => row.lemma as string);
      if (suggestions.length > 0) {
        return suggestions;
      }
    } catch {
      // Continue shortening
    }
  }

  return [];
}

/**
 * Handle 'search' request — FTS5 full-text search with ranking.
 * When no results are found, returns suggestions for similar headwords.
 */
function handleSearch(id: string, query: string, limit?: number): WorkerResponse {
  const normalized = normalizeQuery(query);
  if (normalized.length === 0) {
    return { id, type: 'results', entries: [] };
  }

  const searchLimit = limit ?? DEFAULT_SEARCH_LIMIT;

  try {
    // Use FTS5 MATCH with the normalized query.
    // Append * for prefix matching to improve recall.
    const ftsQuery = normalized.replace(/-/g, '') + '*';
    const rows = db!.exec(
      `SELECT e.id, e.lemma, e.lemma_normalized, e.short_def, e.content, e.source
       FROM entries e
       JOIN entries_fts f ON e.id = f.rowid
       WHERE entries_fts MATCH ?
       ORDER BY
         CASE WHEN e.lemma_normalized = ? THEN 0 ELSE 1 END,
         CASE WHEN substr(e.lemma_normalized, 1, 1) = substr(?, 1, 1) THEN 0 ELSE 1 END,
         e.lemma_normalized
       LIMIT ?`,
      { bind: [ftsQuery, normalized, normalized, searchLimit], returnValue: 'resultRows', rowMode: 'object' }
    ) as Record<string, unknown>[];

    const entries = (rows ?? []).map(rowToEntry);

    if (entries.length === 0) {
      const suggestions = findSuggestions(normalized);
      return { id, type: 'results', entries: [], suggestions };
    }

    return { id, type: 'results', entries };
  } catch (err) {
    // If FTS query syntax fails, try a fallback prefix search on lemma_normalized
    try {
      const rows = db!.exec(
        `SELECT id, lemma, lemma_normalized, short_def, content, source
         FROM entries
         WHERE lemma_normalized LIKE ? || '%'
         ORDER BY lemma_normalized
         LIMIT ?`,
        { bind: [normalized, searchLimit], returnValue: 'resultRows', rowMode: 'object' }
      ) as Record<string, unknown>[];

      const entries = (rows ?? []).map(rowToEntry);

      if (entries.length === 0) {
        const suggestions = findSuggestions(normalized);
        return { id, type: 'results', entries: [], suggestions };
      }

      return { id, type: 'results', entries };
    } catch (fallbackErr) {
      return {
        id,
        type: 'error',
        message: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
      };
    }
  }
}

/** Find an entry by its letters, which are indexed, and then its exact spelling. */
export const FIND_ENTRY = `SELECT id, lemma, lemma_normalized, short_def, content, source
       FROM entries
       WHERE lemma_normalized = ? AND lemma = ?
       LIMIT 1`;

/**
 * Handle 'lookup' request — exact lemma match.
 */
function handleLookup(id: string, lemma: string): WorkerResponse {
  try {
    // Try exact lemma match first
    const normalized = normalizeGreek(lemma).replace(/-/g, '');
    let rows = db!.exec(
      FIND_ENTRY,
      { bind: [normalized, lemma], returnValue: 'resultRows', rowMode: 'object' }
    ) as Record<string, unknown>[];

    // If not found, try the same letters with any accents. Early databases kept
    // hyphens in this column, which only a slower full scan can see past.
    for (const letters of ['lemma_normalized', "REPLACE(lemma_normalized, '-', '')"]) {
      if (rows && rows.length > 0) break;
      rows = db!.exec(
        `SELECT id, lemma, lemma_normalized, short_def, content, source
         FROM entries
         WHERE ${letters} = ?
         LIMIT 1`,
        { bind: [normalized], returnValue: 'resultRows', rowMode: 'object' }
      ) as Record<string, unknown>[];
    }

    if (!rows || rows.length === 0) {
      return { id, type: 'entry', entry: null };
    }

    return { id, type: 'entry', entry: rowToEntry(rows[0]) };
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Handle 'autocomplete' request — prefix search on lemma_normalized.
 */
function handleAutocomplete(id: string, prefix: string, limit?: number): WorkerResponse {
  const normalized = normalizeQuery(prefix);
  if (normalized.length === 0) {
    return { id, type: 'autocomplete', suggestions: [] };
  }

  const autocompleteLimit = limit ?? DEFAULT_AUTOCOMPLETE_LIMIT;

  try {
    const rows = db!.exec(
      `SELECT lemma FROM entries
       WHERE lemma_normalized LIKE ? || '%'
       ORDER BY lemma_normalized
       LIMIT ?`,
      { bind: [normalized, autocompleteLimit], returnValue: 'resultRows', rowMode: 'object' }
    ) as Record<string, unknown>[];

    const suggestions = (rows ?? []).map(row => row.lemma as string);
    return { id, type: 'autocomplete', suggestions };
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Handle 'status' request — return current database status.
 */
function handleStatus(id: string): WorkerResponse {
  const status: DbStatus = {
    isReady,
    setupRequired: true,
    stored,
    version: null,
    entryCount: 0,
    morphCount: 0,
  };

  if (db && isReady) {
    try {
      // Check if metadata table exists to determine setup state
      const result = db.selectValue(
        "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='metadata'"
      );
      const hasMetadata = (result as number) > 0;

      if (hasMetadata) {
        const version = db.selectValue(
          "SELECT value FROM metadata WHERE key='version'"
        ) as string | undefined;
        status.version = version ?? null;
        status.setupRequired = !version;

        // Get entry count if entries table exists
        const hasEntries = (db.selectValue(
          "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='entries'"
        ) as number) > 0;
        if (hasEntries) {
          status.entryCount = db.selectValue("SELECT count(*) FROM entries") as number ?? 0;
        }

        // Stored when an import finishes, so a partial one counts as none
        status.morphCount = Number(db.selectValue("SELECT value FROM metadata WHERE key='morph_count'") ?? 0);
      }
    } catch (err) {
      // Tables don't exist yet — setup is required
      status.setupRequired = true;
    }
  }

  return { id, type: 'status', status };
}

/** Maximum number of history items to retain. */
const HISTORY_CAP = 100;

/**
 * Handle 'history.add' request — insert a query with current timestamp,
 * enforce 100-item cap by deleting oldest entries.
 */
function handleHistoryAdd(id: string, query: string): WorkerResponse {
  try {
    const timestamp = Date.now();
    db!.exec(
      `INSERT INTO history (query, timestamp) VALUES (?, ?)`,
      { bind: [query, timestamp] }
    );

    // Enforce 100-item cap: delete entries not in the most recent 100
    db!.exec(
      `DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY timestamp DESC LIMIT ?)`,
      { bind: [HISTORY_CAP] }
    );

    // Return updated history list
    return handleHistoryList(id);
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Handle 'history.list' request — return all history items ordered by timestamp descending.
 */
function handleHistoryList(id: string): WorkerResponse {
  try {
    const rows = db!.exec(
      `SELECT id, query, timestamp FROM history ORDER BY timestamp DESC`,
      { returnValue: 'resultRows', rowMode: 'object' }
    ) as Record<string, unknown>[];

    const items = (rows ?? []).map(row => ({
      id: row.id as number,
      query: row.query as string,
      timestamp: row.timestamp as number,
    }));

    return { id, type: 'history', items };
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Handle 'bookmark.add' request — insert lemma with timestamp.
 * Uses INSERT OR IGNORE to handle UNIQUE constraint (no duplicate bookmarks).
 */
function handleBookmarkAdd(id: string, lemma: string, timestamp = Date.now()): WorkerResponse {
  try {
    db!.exec(
      `INSERT OR IGNORE INTO bookmarks (lemma, timestamp) VALUES (?, ?)`,
      { bind: [lemma, timestamp] }
    );

    // Return updated bookmarks list
    return handleBookmarkList(id);
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Handle 'bookmark.remove' request — delete bookmark by lemma.
 */
function handleBookmarkRemove(id: string, lemma: string): WorkerResponse {
  try {
    db!.exec(
      `DELETE FROM bookmarks WHERE lemma = ?`,
      { bind: [lemma] }
    );

    // Return updated bookmarks list
    return handleBookmarkList(id);
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Handle 'bookmark.list' request — return all bookmarks ordered by timestamp descending.
 */
function handleBookmarkList(id: string): WorkerResponse {
  try {
    const rows = db!.exec(
      `SELECT id, lemma, timestamp FROM bookmarks ORDER BY timestamp DESC`,
      { returnValue: 'resultRows', rowMode: 'object' }
    ) as Record<string, unknown>[];

    const items = (rows ?? []).map(row => ({
      id: row.id as number,
      lemma: row.lemma as string,
      timestamp: row.timestamp as number,
    }));

    return { id, type: 'bookmarks', items };
  } catch (err) {
    return {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Run a change to the database as a whole, or not at all. */
function change(id: string, apply: (db: Database) => void): WorkerResponse {
  try {
    db!.transaction(apply);
    return { id, type: 'setup.done' };
  } catch (err) {
    return { id, type: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Handle 'setup.insertEntries' request — add to the new set of entries.
 */
function handleSetupInsertEntries(
  id: string,
  entries: Extract<WorkerRequest, { type: 'setup.insertEntries' }>['entries'],
): WorkerResponse {
  return change(id, db => {
    const insert = db.prepare(`INSERT INTO ${NEXT_ENTRIES} (id, lemma, lemma_normalized, short_def, content, source) VALUES (?, ?, ?, ?, ?, ?)`);
    const index = db.prepare(`INSERT INTO ${NEXT_ENTRIES_FTS} (rowid, lemma, lemma_normalized, short_def) VALUES (?, ?, ?, ?)`);
    try {
      for (const entry of entries) {
        insert.bind([entry.id, entry.lemma, entry.lemmaNormalized, entry.shortDef, entry.content, entry.source]).stepReset();
        index.bind([entry.id, entry.lemma, entry.lemmaNormalized, entry.shortDef]).stepReset();
      }
    } finally {
      insert.finalize();
      index.finalize();
    }
  });
}

/**
 * Handle 'setup.finishEntries' request — replace the entries with the new set.
 */
function handleSetupFinishEntries(id: string, version: string): WorkerResponse {
  return change(id, db => {
    finishEntries(db);
    db.exec("INSERT OR REPLACE INTO metadata (key, value) VALUES ('version', ?)", { bind: [version] });
  });
}

/**
 * Handle 'setup.beginMorphology' request — clear the way for an import.
 */
function handleSetupBeginMorphology(id: string): WorkerResponse {
  try {
    db!.transaction(resetMorphology);
    return { id, type: 'setup.done' };
  } catch (err) {
    return { id, type: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Handle 'setup.insertMorphology' request — bulk insert morphology rows.
 */
function handleSetupInsertMorphology(id: string, rows: MorphRow[]): WorkerResponse {
  try {
    db!.transaction(db => {
      const insert = db.prepare(INSERT_MORPHOLOGY);
      try {
        for (const row of rows) {
          insert.bind([row.formNormalized, row.lemma, row.tags]).stepReset();
        }
      } finally {
        insert.finalize();
      }
    });
    return { id, type: 'setup.done' };
  } catch (err) {
    return { id, type: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Handle 'setup.setMetadata' request — upsert a metadata key/value pair.
 */
function handleSetupSetMetadata(id: string, key: string, value: string): WorkerResponse {
  try {
    db!.exec(
      'INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)',
      { bind: [key, value] }
    );
    return { id, type: 'setup.done' };
  } catch (err) {
    return { id, type: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Dispatch incoming messages to the appropriate handler.
 */
function handleMessage(request: WorkerRequest): WorkerResponse {
  if (!isReady || !db) {
    if (request.type === 'status') {
      return handleStatus(request.id);
    }
    return {
      id: request.id,
      type: 'error',
      message: initError ?? 'Database is not initialized yet.',
    };
  }

  switch (request.type) {
    case 'status':
      return handleStatus(request.id);

    case 'search':
      return handleSearch(request.id, request.query, request.limit);

    case 'lookup':
      return handleLookup(request.id, request.lemma);

    case 'morphology':
      return handleMorphology(request.id, request.form);

    case 'autocomplete':
      return handleAutocomplete(request.id, request.prefix, request.limit);

    case 'history.add':
      return handleHistoryAdd(request.id, request.query);

    case 'history.list':
      return handleHistoryList(request.id);

    case 'bookmark.add':
      return handleBookmarkAdd(request.id, request.lemma, request.timestamp);

    case 'bookmark.remove':
      return handleBookmarkRemove(request.id, request.lemma);

    case 'bookmark.list':
      return handleBookmarkList(request.id);

    case 'setup.beginEntries':
      return change(request.id, beginEntries);

    case 'setup.finishEntries':
      return handleSetupFinishEntries(request.id, request.version);

    case 'setup.clearLeftovers': {
      let more = false;
      const response = change(request.id, db => { more = clearLeftovers(db); });
      return response.type === 'setup.done' ? { ...response, more } : response;
    }

    case 'setup.insertEntries':
      return handleSetupInsertEntries(request.id, request.entries);

    case 'setup.beginMorphology':
      return handleSetupBeginMorphology(request.id);

    case 'setup.insertMorphology':
      return handleSetupInsertMorphology(request.id, request.rows);

    case 'setup.setMetadata':
      return handleSetupSetMetadata(request.id, request.key, request.value);

    default:
      return {
        id: (request as { id: string }).id,
        type: 'error',
        message: `Unknown request type: ${(request as { type: string }).type}`,
      };
  }
}

/**
 * Promise that resolves when the database is initialized.
 */
let initPromise: Promise<void>;

/**
 * Worker message handler — waits for init to complete before dispatching.
 */
self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    // Wait for database initialization before handling any message
    await initPromise;
    const response = handleMessage(request);
    self.postMessage(response);
  } catch (err) {
    const errorResponse: WorkerResponse = {
      id: request.id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(errorResponse);
  }
};

// Initialize the database when the worker starts
initPromise = initDatabase();
