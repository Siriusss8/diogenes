/**
 * Bulk Insert Pipeline for SQLite
 *
 * Receives parsed data (DictionaryEntry[], ShortDefEntry[], MorphRow[]) and
 * inserts into the SQLite database using batched transactions for performance.
 *
 * - Inserts entries into the `entries` table
 * - Manually syncs the `entries_fts` FTS5 content table
 * - Joins shortdefs to entries by case-sensitive lemma match
 * - Batch inserts morphology rows
 * - Reports progress via callback (entries processed, estimated time remaining)
 */

import type { DictionaryEntry } from '@/types/index';
import type { ShortDefEntry } from '@/lib/parsers/shortdefs-parser';
import type { MorphRow } from '@/lib/parsers/morpheus-parser';

/**
 * Abstraction over the database execution layer.
 * Allows testing without a real SQLite instance.
 */
export interface DbExecutor {
  exec(sql: string): void;
  run(sql: string, params: unknown[]): void;
}

/**
 * Progress information reported during bulk insertion.
 */
export interface InsertProgress {
  entriesProcessed: number;
  totalEntries: number;
  morphRowsProcessed: number;
  totalMorphRows: number;
  phase: 'entries' | 'morphology';
  estimatedTimeRemaining: number | null;
}

/** Default batch size for transactional inserts. */
const DEFAULT_BATCH_SIZE = 1000;

/**
 * Build a map from lemma to short definition for fast lookup.
 * Uses case-sensitive matching on the Greek lemma.
 */
function buildShortDefMap(shortdefs: ShortDefEntry[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of shortdefs) {
    // First definition wins if duplicates exist
    if (!map.has(entry.lemma)) {
      map.set(entry.lemma, entry.shortDef);
    }
  }
  return map;
}

/**
 * Bulk insert all parsed data into the SQLite database.
 *
 * @param db - Database executor abstraction
 * @param entries - Parsed dictionary entries from LSJ
 * @param shortdefs - Parsed short definitions
 * @param morphRows - Parsed morphology rows
 * @param onProgress - Optional callback for progress reporting
 * @param batchSize - Number of rows per transaction (default 1000)
 */
export function bulkInsert(
  db: DbExecutor,
  entries: DictionaryEntry[],
  shortdefs: ShortDefEntry[],
  morphRows: MorphRow[],
  onProgress?: (progress: InsertProgress) => void,
  batchSize: number = DEFAULT_BATCH_SIZE,
): void {
  // Build shortdef lookup map
  const shortDefMap = buildShortDefMap(shortdefs);

  const totalEntries = entries.length;
  const totalMorphRows = morphRows.length;
  let entriesProcessed = 0;
  let morphRowsProcessed = 0;
  const startTime = Date.now();

  // --- Insert entries in batches ---
  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);

    db.exec('BEGIN TRANSACTION');

    for (const entry of batch) {
      // Join shortdef by case-sensitive lemma match
      const shortDef = shortDefMap.get(entry.lemma) ?? entry.shortDef ?? null;

      // Serialize entry content as JSON for storage
      const content = JSON.stringify({
        senses: entry.senses,
        citations: entry.citations,
        crossRefs: entry.crossRefs,
      });

      // Insert into entries table
      db.run(
        'INSERT INTO entries (id, lemma, lemma_normalized, short_def, content, source) VALUES (?, ?, ?, ?, ?, ?)',
        [entry.id, entry.lemma, entry.lemmaNormalized, shortDef, content, entry.source],
      );

      // Manually insert into FTS5 content table
      db.run(
        'INSERT INTO entries_fts (rowid, lemma, lemma_normalized, short_def) VALUES (?, ?, ?, ?)',
        [entry.id, entry.lemma, entry.lemmaNormalized, shortDef ?? ''],
      );
    }

    db.exec('COMMIT');

    entriesProcessed += batch.length;

    if (onProgress) {
      const elapsed = Date.now() - startTime;
      const rate = entriesProcessed / elapsed; // entries per ms
      const remaining = totalEntries - entriesProcessed;
      const estimatedTimeRemaining = rate > 0 ? Math.round(remaining / rate) : null;

      onProgress({
        entriesProcessed,
        totalEntries,
        morphRowsProcessed,
        totalMorphRows,
        phase: 'entries',
        estimatedTimeRemaining,
      });
    }
  }

  // --- Insert morphology rows in batches ---
  const morphStartTime = Date.now();

  for (let i = 0; i < morphRows.length; i += batchSize) {
    const batch = morphRows.slice(i, i + batchSize);

    db.exec('BEGIN TRANSACTION');

    for (const row of batch) {
      db.run(
        'INSERT INTO morphology (form, form_normalized, lemma, part_of_speech, parse_code) VALUES (?, ?, ?, ?, ?)',
        [row.form, row.formNormalized, row.lemma, row.partOfSpeech, row.parseCode],
      );
    }

    db.exec('COMMIT');

    morphRowsProcessed += batch.length;

    if (onProgress) {
      const elapsed = Date.now() - morphStartTime;
      const rate = morphRowsProcessed / elapsed; // rows per ms
      const remaining = totalMorphRows - morphRowsProcessed;
      const estimatedTimeRemaining = rate > 0 ? Math.round(remaining / rate) : null;

      onProgress({
        entriesProcessed,
        totalEntries,
        morphRowsProcessed,
        totalMorphRows,
        phase: 'morphology',
        estimatedTimeRemaining,
      });
    }
  }
}
