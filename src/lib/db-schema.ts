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

const ENTRY_COLUMNS = `(
  id INTEGER PRIMARY KEY,
  lemma TEXT NOT NULL,
  lemma_normalized TEXT NOT NULL,
  short_def TEXT,
  content TEXT NOT NULL,
  source TEXT DEFAULT 'lsj'
)`;

const createEntriesFts = (name: string) => `CREATE VIRTUAL TABLE ${name} USING fts5(
  lemma,
  lemma_normalized,
  short_def,
  content='entries',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`;

/** Prefix index for autocomplete. Index names are unique in the database and can't be changed. */
const createEntriesIndex = (name: string, table: string) => `CREATE INDEX ${name} ON ${table}(lemma_normalized)`;

/** Add a form, or more tags for one that is there already. */
export const INSERT_MORPHOLOGY = `INSERT INTO morphology (form_normalized, lemma, tags) VALUES (?, ?, ?)
  ON CONFLICT DO UPDATE SET tags = tags || ' ' || excluded.tags`;

/**
 * SQL statements to create the database schema.
 * Executed in order during first-time initialization.
 */
export const SCHEMA_STATEMENTS: string[] = [
  // Main dictionary entries (LSJ)
  `CREATE TABLE entries ${ENTRY_COLUMNS}`,

  // FTS5 virtual table for full-text search
  createEntriesFts('entries_fts'),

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
  createEntriesIndex('idx_entries_prefix', 'entries'),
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

/**
 * Where a new set of entries is gathered and indexed, until it can replace the
 * old one, and where the old one waits to be cleared away.
 */
export const NEXT_ENTRIES = 'entries_next';
export const NEXT_ENTRIES_FTS = 'entries_next_fts';
const OLD_ENTRIES = 'entries_old';

/** Rows to clear at a time. Searches wait meanwhile, so this keeps them quick. */
const CLEAR_BATCH = 500;

interface EntriesDb {
  exec: (sql: string) => unknown;
  selectValue: (sql: string) => unknown;
  changes: () => number | bigint;
}

/** Start a new set of entries. Leftovers of an earlier one must be cleared first. */
export function beginEntries(db: Pick<EntriesDb, 'exec'>): void {
  db.exec(`CREATE TABLE ${NEXT_ENTRIES} ${ENTRY_COLUMNS}`);
  db.exec(createEntriesIndex(`idx_entries_prefix_${Date.now()}`, NEXT_ENTRIES));
  // Its rows are found through entries, the name the new table is about to get
  db.exec(createEntriesFts(NEXT_ENTRIES_FTS));
}

/** Put the new entries in place of the old. Run in a transaction. */
export function finishEntries(db: Pick<EntriesDb, 'exec'>): void {
  db.exec('DROP TABLE entries_fts');
  db.exec(`ALTER TABLE entries RENAME TO ${OLD_ENTRIES}`);
  db.exec(`ALTER TABLE ${NEXT_ENTRIES} RENAME TO entries`);
  db.exec(`ALTER TABLE ${NEXT_ENTRIES_FTS} RENAME TO entries_fts`);
}

/**
 * Clear away some of what an earlier or unfinished set of entries left behind.
 * Returns whether there is more. Deleting everything at once would take long.
 */
export function clearLeftovers(db: EntriesDb): boolean {
  const table = db.selectValue(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('${NEXT_ENTRIES}', '${OLD_ENTRIES}')`,
  );
  if (!table) return false;
  db.exec(`DROP TABLE IF EXISTS ${NEXT_ENTRIES_FTS}`);
  db.exec(`DELETE FROM ${table} WHERE id < (SELECT min(id) FROM ${table}) + ${CLEAR_BATCH}`);
  if (Number(db.changes()) === 0) db.exec(`DROP TABLE ${table}`);
  return true;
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
