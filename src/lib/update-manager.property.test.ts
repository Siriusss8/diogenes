/**
 * Property-based tests for incremental update correctness.
 *
 * Feature: diogenes, Property 9: Incremental Update Correctness
 *
 * For any set of changed entries in an update payload, applying the update
 * SHALL modify only those entries in the database, leaving all other entries
 * unchanged, and SHALL update the version identifier.
 *
 * **Validates: Requirements 6.2, 6.4**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  createUpdateManager,
  type FetchClient,
  type EntryStore,
  type UpdateEntry,
  type RemoteManifest,
  type UpdatePayload,
} from './update-manager';
import type { MetadataStore } from './db-builder';

// Feature: diogenes, Property 9: Incremental Update Correctness

const MANIFEST_URL = 'https://example.com/manifest.json';
const PAYLOAD_URL = 'https://example.com/payload.json';

/**
 * Arbitrary generator for a single UpdateEntry with a given id.
 */
function arbUpdateEntry(id: number): fc.Arbitrary<UpdateEntry> {
  return fc.record({
    id: fc.constant(id),
    lemma: fc.string({ minLength: 1, maxLength: 20 }),
    lemmaNormalized: fc.string({ minLength: 1, maxLength: 20 }),
    shortDef: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: null }),
    content: fc.string({ minLength: 1, maxLength: 100 }),
    source: fc.constantFrom('lsj', 'shortdefs', 'morpheus'),
  });
}

/**
 * Arbitrary for a version string (semver-like).
 */
const arbVersion = fc.tuple(
  fc.integer({ min: 1, max: 9 }),
  fc.integer({ min: 0, max: 9 }),
  fc.integer({ min: 0, max: 9 }),
).map(([major, minor, patch]) => `${major}.${minor}.${patch}`);

/**
 * Generate a test scenario: a database of entries, a subset of changed entries,
 * and version strings.
 */
interface UpdateScenario {
  /** The original database entries (keyed by id) */
  originalEntries: UpdateEntry[];
  /** The changed entries (subset of IDs with new data) */
  changedEntries: UpdateEntry[];
  /** Current version before update */
  currentVersion: string;
  /** New version after update */
  newVersion: string;
}

const arbUpdateScenario: fc.Arbitrary<UpdateScenario> = fc
  .integer({ min: 5, max: 30 })
  .chain((dbSize) => {
    // Generate the original database entries
    const originalEntriesArb = fc.tuple(
      ...Array.from({ length: dbSize }, (_, i) => arbUpdateEntry(i + 1)),
    );

    return originalEntriesArb.chain((originalEntries) => {
      const ids = originalEntries.map((e) => e.id);

      // Generate a subset of IDs to change
      const changedSubsetArb = fc
        .subarray(ids, { minLength: 1, maxLength: Math.min(ids.length, 15) })
        .chain((changedIds) =>
          // Generate new data for the changed IDs
          fc.tuple(...changedIds.map((id) => arbUpdateEntry(id))),
        );

      return fc.tuple(
        fc.constant(originalEntries),
        changedSubsetArb,
        arbVersion,
        arbVersion,
      ).map(([origEntries, changed, v1, v2]) => ({
        originalEntries: origEntries,
        changedEntries: changed,
        currentVersion: v1,
        // Ensure versions differ
        newVersion: v1 === v2 ? `${v2}-new` : v2,
      }));
    });
  });

describe('Property 9: Incremental Update Correctness', () => {
  // **Validates: Requirements 6.2, 6.4**

  it('applying an update modifies only changed entries and updates version', async () => {
    await fc.assert(
      fc.asyncProperty(arbUpdateScenario, async (scenario) => {
        const { originalEntries, changedEntries, currentVersion, newVersion } = scenario;

        // Simulate the database as a mutable map
        const dbState = new Map<number, UpdateEntry>(
          originalEntries.map((e) => [e.id, e]),
        );

        // Create metadata store with current version
        const metaStore = new Map<string, string>([['version', currentVersion]]);
        const metadataStore: MetadataStore = {
          async get(key: string) { return metaStore.get(key); },
          async set(key: string, value: string) { metaStore.set(key, value); },
        };

        // Create entry store that applies changes to our simulated DB
        const entryStore: EntryStore = {
          async applyEntryChanges(entries: UpdateEntry[]) {
            for (const entry of entries) {
              dbState.set(entry.id, entry);
            }
          },
        };

        // Create fetch client that returns our test data
        const manifest: RemoteManifest = {
          version: newVersion,
          estimatedSize: 1024,
          payloadUrl: PAYLOAD_URL,
        };
        const payload: UpdatePayload = {
          version: newVersion,
          entries: changedEntries,
        };
        const fetchClient: FetchClient = {
          async fetchJson<T>(url: string): Promise<T> {
            if (url === MANIFEST_URL) return manifest as T;
            if (url === PAYLOAD_URL) return payload as T;
            throw new Error(`Unexpected URL: ${url}`);
          },
        };

        // Snapshot the original database state
        const originalSnapshot = new Map(
          originalEntries.map((e) => [e.id, e]),
        );

        // Create and run the update manager
        const manager = createUpdateManager(
          { manifestUrl: MANIFEST_URL },
          metadataStore,
          entryStore,
          fetchClient,
        );

        await manager.applyUpdate(
          {
            currentVersion,
            availableVersion: newVersion,
            estimatedSize: 1024,
          },
          () => {}, // ignore progress
        );

        // PROPERTY 1: Only changed entries are different
        const changedIds = new Set(changedEntries.map((e) => e.id));

        for (const [id, originalEntry] of originalSnapshot) {
          if (changedIds.has(id)) {
            // Changed entries should reflect the update payload
            const updatedEntry = dbState.get(id);
            const expectedEntry = changedEntries.find((e) => e.id === id);
            expect(updatedEntry).toEqual(expectedEntry);
          } else {
            // Unchanged entries should be identical to original
            const currentEntry = dbState.get(id);
            expect(currentEntry).toEqual(originalEntry);
          }
        }

        // PROPERTY 2: Version is updated to the new version
        expect(metaStore.get('version')).toBe(newVersion);
      }),
      { numRuns: 100 },
    );
  });
});
