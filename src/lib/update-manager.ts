/**
 * UpdateManager — handles checking for updates and applying incremental updates.
 *
 * The update process:
 *   1. Fetch a remote manifest (JSON) containing the latest version info
 *   2. Compare with the local version stored in metadata
 *   3. If newer, download only the changed entries
 *   4. Apply changes in a transaction (INSERT OR REPLACE)
 *   5. Update the version identifier in metadata
 *
 * The existing data remains usable during the update because the update
 * runs in the worker thread and only commits atomically at the end.
 */

import type { UpdateInfo } from '@/types/index';
import type { SetupProgress, MetadataStore } from './db-builder';

/** The metadata key for the database version. */
const VERSION_KEY = 'version';

/**
 * Remote manifest structure returned by the update server.
 */
export interface RemoteManifest {
  version: string;
  changelogUrl?: string;
  /** Estimated size of the update payload in bytes. */
  estimatedSize: number;
  /** URL to fetch the update payload from. */
  payloadUrl: string;
}

/**
 * A single changed entry in an update payload.
 */
export interface UpdateEntry {
  id: number;
  lemma: string;
  lemmaNormalized: string;
  shortDef: string | null;
  content: string;
  source: string;
}

/**
 * The update payload downloaded from the server.
 */
export interface UpdatePayload {
  version: string;
  entries: UpdateEntry[];
}

/**
 * Interface for applying entry changes to the database.
 * Abstracts the actual SQLite operations for testability.
 */
export interface EntryStore {
  /**
   * Apply a batch of entry changes in a single transaction.
   * Uses INSERT OR REPLACE semantics — existing entries with the same ID
   * are updated, new entries are inserted.
   */
  applyEntryChanges(entries: UpdateEntry[]): Promise<void>;
}

/**
 * Interface for fetching remote resources.
 * Abstracts fetch() for testability.
 */
export interface FetchClient {
  fetchJson<T>(url: string): Promise<T>;
}

/**
 * Configuration for the UpdateManager.
 */
export interface UpdateManagerConfig {
  /** URL of the remote manifest JSON file. */
  manifestUrl: string;
}

/**
 * Default fetch client using the global fetch API.
 */
export function createFetchClient(): FetchClient {
  return {
    async fetchJson<T>(url: string): Promise<T> {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Fetch failed: ${response.status} ${response.statusText}`);
      }
      return response.json() as Promise<T>;
    },
  };
}

/**
 * Create an UpdateManager that handles checking for and applying updates.
 */
export function createUpdateManager(
  config: UpdateManagerConfig,
  metadataStore: MetadataStore,
  entryStore: EntryStore,
  fetchClient: FetchClient,
) {
  return {
    /**
     * Check if a newer version is available.
     * Returns UpdateInfo if an update is available, null otherwise.
     */
    async checkForUpdates(): Promise<UpdateInfo | null> {
      const localVersion = await metadataStore.get(VERSION_KEY);
      if (!localVersion) {
        // No local version means setup hasn't been done yet
        return null;
      }

      let manifest: RemoteManifest;
      try {
        manifest = await fetchClient.fetchJson<RemoteManifest>(config.manifestUrl);
      } catch {
        // Network error or invalid response — no update available
        return null;
      }

      if (manifest.version === localVersion) {
        // Already up to date
        return null;
      }

      return {
        currentVersion: localVersion,
        availableVersion: manifest.version,
        changelogUrl: manifest.changelogUrl,
        estimatedSize: manifest.estimatedSize,
      };
    },

    /**
     * Apply an incremental update.
     * Downloads the update payload and applies changes in a transaction.
     * The existing data remains usable during the update because changes
     * are only committed atomically at the end.
     */
    async applyUpdate(
      update: UpdateInfo,
      onProgress: (p: SetupProgress) => void,
    ): Promise<void> {
      // Fetch the manifest to get the payload URL
      const manifest = await fetchClient.fetchJson<RemoteManifest>(config.manifestUrl);

      // Signal download start
      onProgress({
        phase: 'download',
        source: 'lsj',
        bytesDownloaded: 0,
        totalBytes: update.estimatedSize,
      });

      // Download the update payload
      const payload = await fetchClient.fetchJson<UpdatePayload>(manifest.payloadUrl);

      // Signal download complete
      onProgress({
        phase: 'download',
        source: 'lsj',
        bytesDownloaded: update.estimatedSize,
        totalBytes: update.estimatedSize,
      });

      // Signal compile/apply start
      onProgress({
        phase: 'compile',
        source: 'lsj',
        entriesProcessed: 0,
        totalEntries: payload.entries.length,
      });

      // Apply all changes in a single transaction
      await entryStore.applyEntryChanges(payload.entries);

      // Signal compile complete
      onProgress({
        phase: 'compile',
        source: 'lsj',
        entriesProcessed: payload.entries.length,
        totalEntries: payload.entries.length,
      });

      // Update the version identifier
      await metadataStore.set(VERSION_KEY, payload.version);
    },
  };
}

export type UpdateManager = ReturnType<typeof createUpdateManager>;
