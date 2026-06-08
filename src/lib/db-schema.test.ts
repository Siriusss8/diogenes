/**
 * Unit tests for db-schema.ts
 *
 * Validates that the schema SQL statements are well-formed and that
 * createSchema executes all statements against a database instance.
 */

import { describe, it, expect, vi } from 'vitest';
import { SCHEMA_STATEMENTS, createSchema } from './db-schema';

describe('db-schema', () => {
  describe('SCHEMA_STATEMENTS', () => {
    it('should contain all required table creation statements', () => {
      const sql = SCHEMA_STATEMENTS.join('\n');

      expect(sql).toContain('CREATE TABLE entries');
      expect(sql).toContain('CREATE VIRTUAL TABLE entries_fts USING fts5');
      expect(sql).toContain('CREATE TABLE morphology');
      expect(sql).toContain('CREATE TABLE history');
      expect(sql).toContain('CREATE TABLE bookmarks');
      expect(sql).toContain('CREATE TABLE metadata');
    });

    it('should contain all required index creation statements', () => {
      const sql = SCHEMA_STATEMENTS.join('\n');

      expect(sql).toContain('CREATE INDEX idx_morph_form ON morphology(form_normalized)');
      expect(sql).toContain('CREATE INDEX idx_morph_lemma ON morphology(lemma)');
      expect(sql).toContain('CREATE INDEX idx_entries_prefix ON entries(lemma_normalized)');
    });

    it('should define entries table with correct columns', () => {
      const entriesStmt = SCHEMA_STATEMENTS.find(s => s.includes('CREATE TABLE entries'));
      expect(entriesStmt).toBeDefined();
      expect(entriesStmt).toContain('id INTEGER PRIMARY KEY');
      expect(entriesStmt).toContain('lemma TEXT NOT NULL');
      expect(entriesStmt).toContain('lemma_normalized TEXT NOT NULL');
      expect(entriesStmt).toContain('short_def TEXT');
      expect(entriesStmt).toContain('content TEXT NOT NULL');
      expect(entriesStmt).toContain("source TEXT DEFAULT 'lsj'");
    });

    it('should define entries_fts with correct FTS5 configuration', () => {
      const ftsStmt = SCHEMA_STATEMENTS.find(s => s.includes('entries_fts'));
      expect(ftsStmt).toBeDefined();
      expect(ftsStmt).toContain("content='entries'");
      expect(ftsStmt).toContain("content_rowid='id'");
      expect(ftsStmt).toContain("tokenize='unicode61 remove_diacritics 2'");
    });

    it('should define morphology table with correct columns', () => {
      const morphStmt = SCHEMA_STATEMENTS.find(s => s.includes('CREATE TABLE morphology'));
      expect(morphStmt).toBeDefined();
      expect(morphStmt).toContain('id INTEGER PRIMARY KEY');
      expect(morphStmt).toContain('form TEXT NOT NULL');
      expect(morphStmt).toContain('form_normalized TEXT NOT NULL');
      expect(morphStmt).toContain('lemma TEXT NOT NULL');
      expect(morphStmt).toContain('part_of_speech TEXT NOT NULL');
      expect(morphStmt).toContain('parse_code TEXT NOT NULL');
    });

    it('should define history table with correct columns', () => {
      const historyStmt = SCHEMA_STATEMENTS.find(s => s.includes('CREATE TABLE history'));
      expect(historyStmt).toBeDefined();
      expect(historyStmt).toContain('id INTEGER PRIMARY KEY');
      expect(historyStmt).toContain('query TEXT NOT NULL');
      expect(historyStmt).toContain('timestamp INTEGER NOT NULL');
    });

    it('should define bookmarks table with UNIQUE constraint on lemma', () => {
      const bookmarksStmt = SCHEMA_STATEMENTS.find(s => s.includes('CREATE TABLE bookmarks'));
      expect(bookmarksStmt).toBeDefined();
      expect(bookmarksStmt).toContain('id INTEGER PRIMARY KEY');
      expect(bookmarksStmt).toContain('lemma TEXT NOT NULL UNIQUE');
      expect(bookmarksStmt).toContain('timestamp INTEGER NOT NULL');
    });

    it('should define metadata table with key as primary key', () => {
      const metadataStmt = SCHEMA_STATEMENTS.find(s => s.includes('CREATE TABLE metadata'));
      expect(metadataStmt).toBeDefined();
      expect(metadataStmt).toContain('key TEXT PRIMARY KEY');
      expect(metadataStmt).toContain('value TEXT NOT NULL');
    });

    it('should have statements that are non-empty strings', () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        expect(typeof stmt).toBe('string');
        expect(stmt.trim().length).toBeGreaterThan(0);
      }
    });

    it('should not have trailing semicolons (exec handles statement termination)', () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        expect(stmt.trimEnd().endsWith(';')).toBe(false);
      }
    });
  });

  describe('createSchema', () => {
    it('should call db.exec for each schema statement', () => {
      const mockDb = { exec: vi.fn() };

      createSchema(mockDb);

      expect(mockDb.exec).toHaveBeenCalledTimes(SCHEMA_STATEMENTS.length);
      for (let i = 0; i < SCHEMA_STATEMENTS.length; i++) {
        expect(mockDb.exec).toHaveBeenNthCalledWith(i + 1, SCHEMA_STATEMENTS[i]);
      }
    });

    it('should execute statements in order (tables before indexes)', () => {
      const executedStatements: string[] = [];
      const mockDb = {
        exec: (sql: string) => { executedStatements.push(sql); },
      };

      createSchema(mockDb);

      // Tables should come before indexes
      const morphTableIdx = executedStatements.findIndex(s => s.includes('CREATE TABLE morphology'));
      const morphFormIndexIdx = executedStatements.findIndex(s => s.includes('idx_morph_form'));
      const morphLemmaIndexIdx = executedStatements.findIndex(s => s.includes('idx_morph_lemma'));

      expect(morphTableIdx).toBeLessThan(morphFormIndexIdx);
      expect(morphTableIdx).toBeLessThan(morphLemmaIndexIdx);

      const entriesTableIdx = executedStatements.findIndex(s => s.includes('CREATE TABLE entries'));
      const entriesPrefixIdx = executedStatements.findIndex(s => s.includes('idx_entries_prefix'));

      expect(entriesTableIdx).toBeLessThan(entriesPrefixIdx);
    });

    it('should propagate errors from db.exec', () => {
      const mockDb = {
        exec: vi.fn().mockImplementation((sql: string) => {
          if (sql.includes('morphology')) {
            throw new Error('SQL error');
          }
        }),
      };

      expect(() => createSchema(mockDb)).toThrow('SQL error');
    });
  });
});
