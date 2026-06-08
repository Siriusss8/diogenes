/**
 * Database schema definitions for Diogenes.
 *
 * Contains SQL statements for creating all tables, indexes, and virtual tables
 * used by the application. The schema is executed on first initialization when
 * the metadata table does not yet exist.
 */

/**
 * SQL statements to create the database schema.
 * Executed in order during first-time initialization.
 */
export const SCHEMA_STATEMENTS: string[] = [
  // Main dictionary entries (LSJ)
  `CREATE TABLE entries (
  id INTEGER PRIMARY KEY,
  lemma TEXT NOT NULL,
  lemma_normalized TEXT NOT NULL,
  short_def TEXT,
  content TEXT NOT NULL,
  source TEXT DEFAULT 'lsj'
)`,

  // FTS5 virtual table for full-text search
  `CREATE VIRTUAL TABLE entries_fts USING fts5(
  lemma,
  lemma_normalized,
  short_def,
  content='entries',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`,

  // Morphological mappings (inflected form → lemma + parse)
  `CREATE TABLE morphology (
  id INTEGER PRIMARY KEY,
  form TEXT NOT NULL,
  form_normalized TEXT NOT NULL,
  lemma TEXT NOT NULL,
  part_of_speech TEXT NOT NULL,
  parse_code TEXT NOT NULL
)`,

  // Search history
  `CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  query TEXT NOT NULL,
  timestamp INTEGER NOT NULL
)`,

  // Bookmarks
  `CREATE TABLE bookmarks (
  id INTEGER PRIMARY KEY,
  lemma TEXT NOT NULL UNIQUE,
  timestamp INTEGER NOT NULL
)`,

  // Metadata (version tracking, setup state)
  `CREATE TABLE metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`,

  // Indexes for fast morphology lookups
  `CREATE INDEX idx_morph_form ON morphology(form_normalized)`,
  `CREATE INDEX idx_morph_lemma ON morphology(lemma)`,

  // Prefix index for autocomplete
  `CREATE INDEX idx_entries_prefix ON entries(lemma_normalized)`,
];

/**
 * Execute all schema creation statements against the provided database.
 * Should only be called when the database is fresh (metadata table does not exist).
 *
 * @param db - A SQLite database instance with an `exec` method
 */
export function createSchema(db: { exec: (sql: string) => unknown }): void {
  for (const sql of SCHEMA_STATEMENTS) {
    db.exec(sql);
  }
}
