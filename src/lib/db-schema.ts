/**
 * Database schema definitions for Diogenes.
 *
 * Contains SQL statements for creating all tables, indexes, and virtual tables
 * used by the application. The schema is executed on first initialization when
 * the metadata table does not yet exist.
 */

/**
 * Morphological mappings: a form without accents, a headword it can belong to,
 * and the Morpheus tags it has there. Forms are found by the primary key, so
 * the table needs no other index.
 */
const CREATE_MORPHOLOGY = `CREATE TABLE morphology (
  form_normalized TEXT NOT NULL,
  lemma TEXT NOT NULL,
  tags TEXT NOT NULL,
  PRIMARY KEY (form_normalized, lemma)
) WITHOUT ROWID`;

/** Add a form, or more tags for one that is there already. */
export const INSERT_MORPHOLOGY = `INSERT INTO morphology (form_normalized, lemma, tags) VALUES (?, ?, ?)
  ON CONFLICT DO UPDATE SET tags = tags || ' ' || excluded.tags`;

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

  CREATE_MORPHOLOGY,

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

/** Empty the morphology table, ready for an import. */
export function resetMorphology(db: { exec: (sql: string) => unknown }): void {
  db.exec("DELETE FROM metadata WHERE key = 'morph_count'");
  db.exec('DROP TABLE IF EXISTS morphology');
  db.exec(CREATE_MORPHOLOGY);
}

/**
 * Bring an existing database up to date. Databases set up before word forms
 * were imported have an unused morphology table of a different shape.
 */
export function upgradeSchema(db: {
  exec: (sql: string) => unknown;
  selectValue: (sql: string) => unknown;
}): void {
  const isCurrent = db.selectValue("SELECT count(*) FROM pragma_table_info('morphology') WHERE name = 'tags'");
  if (!isCurrent) resetMorphology(db);
}
