/**
 * Unit tests for UpdateManager — checking for updates and applying incremental updates.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createUpdateManager,
  type FetchClient,
  type EntryStore,
  type RemoteManifest,
  type UpdatePayload,
  type UpdateEntry,
  type UpdateManagerConfig,
} from './update-manager';
import type { MetadataStore, SetupProgress } from './db-builder';

/** Create an in-memory MetadataStore for testing. */
function createMockMetadataStore(initial: Record<string, string> = {}): MetadataStore {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    async get(key: string) {
      return store.get(key);
    },
    async set(key: string, value: string) {
      store.set(key, value);
    },
  };
}

/** Create a mock FetchClient that returns predefined responses. */
function createMockFetchClient(responses: Record<string, unknown>): FetchClient {
  return {
    async fetchJson<T>(url: string): Promise<T> {
      const response = responses[url];
      if (response === undefined) {
        throw new Error(`Fetch failed: 404 Not Found`);
      }
      return response as T;
    },
  };
}

/** Create a mock EntryStore that records applied changes. */
function createMockEntryStore(): EntryStore & { appliedEntries: UpdateEntry[][] } {
  const appliedEntries: UpdateEntry[][] = [];
  return {
    appliedEntries,
    async applyEntryChanges(entries: UpdateEntry[]) {
      appliedEntries.push([...entries]);
    },
  };
}

const MANIFEST_URL = 'https://example.com/diogenes/manifest.json';
const PAYLOAD_URL = 'https://example.com/diogenes/update-payload.json';

const DEFAULT_CONFIG: UpdateManagerConfig = {
  manifestUrl: MANIFEST_URL,
};

describe('UpdateManager', () => {
  let metadataStore: MetadataStore;
  let entryStore: ReturnType<typeof createMockEntryStore>;

  beforeEach(() => {
    metadataStore = createMockMetadataStore({ version: '1.0.0' });
    entryStore = createMockEntryStore();
  });

  describe('checkForUpdates()', () => {
    it('returns null when no local version exists (setup not done)', async () => {
      metadataStore = createMockMetadataStore(); // no version
      const fetchClient = createMockFetchClient({});
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);

      const result = await manager.checkForUpdates();
      expect(result).toBeNull();
    });

    it('returns null when remote version matches local version', async () => {
      const manifest: RemoteManifest = {
        version: '1.0.0',
        estimatedSize: 0,
        payloadUrl: PAYLOAD_URL,
      };
      const fetchClient = createMockFetchClient({ [MANIFEST_URL]: manifest });
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);

      const result = await manager.checkForUpdates();
      expect(result).toBeNull();
    });

    it('returns UpdateInfo when a newer version is available', async () => {
      const manifest: RemoteManifest = {
        version: '1.1.0',
        estimatedSize: 5000,
        payloadUrl: PAYLOAD_URL,
        changelogUrl: 'https://example.com/changelog',
      };
      const fetchClient = createMockFetchClient({ [MANIFEST_URL]: manifest });
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);

      const result = await manager.checkForUpdates();
      expect(result).toEqual({
        currentVersion: '1.0.0',
        availableVersion: '1.1.0',
        changelogUrl: 'https://example.com/changelog',
        estimatedSize: 5000,
      });
    });

    it('returns null when fetch fails (network error)', async () => {
      const fetchClient = createMockFetchClient({}); // no response for manifest URL
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);

      const result = await manager.checkForUpdates();
      expect(result).toBeNull();
    });
  });

  describe('applyUpdate()', () => {
    it('downloads payload and applies entry changes', async () => {
      const entries: UpdateEntry[] = [
        { id: 1, lemma: 'λόγος', lemmaNormalized: 'λογος', shortDef: 'word, speech', content: '{}', source: 'lsj' },
        { id: 2, lemma: 'ἄνθρωπος', lemmaNormalized: 'ανθρωπος', shortDef: 'human', content: '{}', source: 'lsj' },
      ];
      const manifest: RemoteManifest = {
        version: '1.1.0',
        estimatedSize: 2048,
        payloadUrl: PAYLOAD_URL,
      };
      const payload: UpdatePayload = {
        version: '1.1.0',
        entries,
      };
      const fetchClient = createMockFetchClient({
        [MANIFEST_URL]: manifest,
        [PAYLOAD_URL]: payload,
      });
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);
      const onProgress = vi.fn();

      const update = {
        currentVersion: '1.0.0',
        availableVersion: '1.1.0',
        estimatedSize: 2048,
      };

      await manager.applyUpdate(update, onProgress);

      // Verify entries were applied
      expect(entryStore.appliedEntries).toHaveLength(1);
      expect(entryStore.appliedEntries[0]).toEqual(entries);
    });

    it('updates version in metadata after successful apply', async () => {
      const manifest: RemoteManifest = {
        version: '1.1.0',
        estimatedSize: 1024,
        payloadUrl: PAYLOAD_URL,
      };
      const payload: UpdatePayload = {
        version: '1.1.0',
        entries: [{ id: 1, lemma: 'τέστ', lemmaNormalized: 'τεστ', shortDef: 'test', content: '{}', source: 'lsj' }],
      };
      const fetchClient = createMockFetchClient({
        [MANIFEST_URL]: manifest,
        [PAYLOAD_URL]: payload,
      });
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);

      await manager.applyUpdate(
        { currentVersion: '1.0.0', availableVersion: '1.1.0', estimatedSize: 1024 },
        vi.fn(),
      );

      expect(await metadataStore.get('version')).toBe('1.1.0');
    });

    it('emits progress callbacks during update', async () => {
      const manifest: RemoteManifest = {
        version: '1.1.0',
        estimatedSize: 512,
        payloadUrl: PAYLOAD_URL,
      };
      const payload: UpdatePayload = {
        version: '1.1.0',
        entries: [
          { id: 1, lemma: 'α', lemmaNormalized: 'α', shortDef: 'a', content: '{}', source: 'lsj' },
          { id: 2, lemma: 'β', lemmaNormalized: 'β', shortDef: 'b', content: '{}', source: 'lsj' },
        ],
      };
      const fetchClient = createMockFetchClient({
        [MANIFEST_URL]: manifest,
        [PAYLOAD_URL]: payload,
      });
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, entryStore, fetchClient);
      const progressCalls: SetupProgress[] = [];

      await manager.applyUpdate(
        { currentVersion: '1.0.0', availableVersion: '1.1.0', estimatedSize: 512 },
        (p) => progressCalls.push(p),
      );

      // Should have download start, download complete, compile start, compile complete
      expect(progressCalls.length).toBe(4);
      expect(progressCalls[0]).toMatchObject({ phase: 'download', bytesDownloaded: 0 });
      expect(progressCalls[1]).toMatchObject({ phase: 'download', bytesDownloaded: 512 });
      expect(progressCalls[2]).toMatchObject({ phase: 'compile', entriesProcessed: 0, totalEntries: 2 });
      expect(progressCalls[3]).toMatchObject({ phase: 'compile', entriesProcessed: 2, totalEntries: 2 });
    });

    it('propagates errors from entry store', async () => {
      const manifest: RemoteManifest = {
        version: '1.1.0',
        estimatedSize: 100,
        payloadUrl: PAYLOAD_URL,
      };
      const payload: UpdatePayload = {
        version: '1.1.0',
        entries: [{ id: 1, lemma: 'x', lemmaNormalized: 'x', shortDef: null, content: '{}', source: 'lsj' }],
      };
      const fetchClient = createMockFetchClient({
        [MANIFEST_URL]: manifest,
        [PAYLOAD_URL]: payload,
      });
      const failingEntryStore: EntryStore = {
        async applyEntryChanges() {
          throw new Error('Transaction failed');
        },
      };
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, failingEntryStore, fetchClient);

      await expect(
        manager.applyUpdate(
          { currentVersion: '1.0.0', availableVersion: '1.1.0', estimatedSize: 100 },
          vi.fn(),
        ),
      ).rejects.toThrow('Transaction failed');

      // Version should NOT be updated on failure
      expect(await metadataStore.get('version')).toBe('1.0.0');
    });

    it('does not update version if entry store fails', async () => {
      const manifest: RemoteManifest = {
        version: '2.0.0',
        estimatedSize: 100,
        payloadUrl: PAYLOAD_URL,
      };
      const payload: UpdatePayload = {
        version: '2.0.0',
        entries: [{ id: 5, lemma: 'ω', lemmaNormalized: 'ω', shortDef: 'omega', content: '{}', source: 'lsj' }],
      };
      const fetchClient = createMockFetchClient({
        [MANIFEST_URL]: manifest,
        [PAYLOAD_URL]: payload,
      });
      const failingEntryStore: EntryStore = {
        async applyEntryChanges() {
          throw new Error('DB write error');
        },
      };
      const manager = createUpdateManager(DEFAULT_CONFIG, metadataStore, failingEntryStore, fetchClient);

      await expect(
        manager.applyUpdate(
          { currentVersion: '1.0.0', availableVersion: '2.0.0', estimatedSize: 100 },
          vi.fn(),
        ),
      ).rejects.toThrow('DB write error');

      // Version remains unchanged
      expect(await metadataStore.get('version')).toBe('1.0.0');
    });
  });
});
