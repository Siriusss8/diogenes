/**
 * DatabaseBuilder — orchestrates the one-time setup pipeline.
 *
 * Manages the download → parse → compile pipeline with checkpoint persistence
 * so that interrupted setups can resume from the last completed step.
 *
 * The setup pipeline steps (in order):
 *   1. download_lsj
 *   2. download_shortdefs
 *   3. download_morpheus
 *   4. parse_lsj
 *   5. parse_shortdefs
 *   6. parse_morpheus
 *   7. compile
 *
 * Each completed step is recorded in the metadata table. On resumption,
 * completed steps are skipped.
 */

import type { UpdateInfo } from '@/types/index';
import { createUpdateManager, type UpdateManagerConfig, type EntryStore, type FetchClient, createFetchClient } from './update-manager';

export interface SetupProgress {
  phase: 'download' | 'parse' | 'compile';
  source: 'lsj' | 'shortdefs' | 'morpheus';
  bytesDownloaded?: number;
  totalBytes?: number;
  entriesProcessed?: number;
  totalEntries?: number;
  estimatedTimeRemaining?: number;
}

export interface DatabaseBuilder {
  /** Check if setup is needed (no version in metadata). */
  isSetupRequired(): Promise<boolean>;
  /** Start or resume the setup process. */
  startSetup(onProgress: (progress: SetupProgress) => void): Promise<void>;
  /** Check for available updates (stub). */
  checkForUpdates(): Promise<UpdateInfo | null>;
  /** Apply an incremental update (stub). */
  applyUpdate(update: UpdateInfo, onProgress: (p: SetupProgress) => void): Promise<void>;
}

/** The ordered list of setup pipeline steps. */
export const SETUP_STEPS = [
  'download_lsj',
  'download_shortdefs',
  'download_morpheus',
  'parse_lsj',
  'parse_shortdefs',
  'parse_morpheus',
  'compile',
] as const;

export type SetupStep = (typeof SETUP_STEPS)[number];

/**
 * Current version identifier stored after successful setup. Raise it when the
 * app reads the sources differently, so that older copies are offered a rebuild.
 * 1.1.0: complete text of senses, in order, with translations marked.
 */
export const CURRENT_VERSION = '1.1.0';

/** Metadata key prefix for checkpoint entries. */
const CHECKPOINT_PREFIX = 'setup_step_';

/** Metadata key for the database version. */
const VERSION_KEY = 'version';

/**
 * Maps a setup step to its corresponding progress phase and source.
 */
function stepToProgress(step: SetupStep): Pick<SetupProgress, 'phase' | 'source'> {
  switch (step) {
    case 'download_lsj':
      return { phase: 'download', source: 'lsj' };
    case 'download_shortdefs':
      return { phase: 'download', source: 'shortdefs' };
    case 'download_morpheus':
      return { phase: 'download', source: 'morpheus' };
    case 'parse_lsj':
      return { phase: 'parse', source: 'lsj' };
    case 'parse_shortdefs':
      return { phase: 'parse', source: 'shortdefs' };
    case 'parse_morpheus':
      return { phase: 'parse', source: 'morpheus' };
    case 'compile':
      return { phase: 'compile', source: 'lsj' };
  }
}

/**
 * Interface for the metadata store used by the builder.
 * This abstracts the database access so the builder can be tested
 * without a real SQLite instance.
 */
export interface MetadataStore {
  /** Get a value from the metadata table. Returns undefined if not found. */
  get(key: string): Promise<string | undefined>;
  /** Set a key-value pair in the metadata table (upsert). */
  set(key: string, value: string): Promise<void>;
}

/**
 * Interface for step executors — the actual download/parse/compile logic.
 * Each step executor receives a progress callback scoped to its step.
 */
export interface StepExecutor {
  execute(
    step: SetupStep,
    onProgress: (progress: SetupProgress) => void,
  ): Promise<void>;
}

/**
 * Options for configuring the update functionality of the DatabaseBuilder.
 */
export interface UpdateOptions {
  /** Configuration for the update manager (manifest URL, etc.) */
  config: UpdateManagerConfig;
  /** Store for applying entry changes to the database */
  entryStore: EntryStore;
  /** HTTP client for fetching remote resources (defaults to global fetch) */
  fetchClient?: FetchClient;
}

/**
 * Create a DatabaseBuilder instance.
 *
 * @param metadataStore - Abstraction over the metadata table for checkpoint persistence
 * @param stepExecutor - Executor that performs the actual work for each pipeline step
 * @param updateOptions - Optional configuration for update functionality
 */
export function createDatabaseBuilder(
  metadataStore: MetadataStore,
  stepExecutor: StepExecutor,
  updateOptions?: UpdateOptions,
): DatabaseBuilder {
  // Create the update manager if options are provided
  const updateManager = updateOptions
    ? createUpdateManager(
        updateOptions.config,
        metadataStore,
        updateOptions.entryStore,
        updateOptions.fetchClient ?? createFetchClient(),
      )
    : null;

  return {
    async isSetupRequired(): Promise<boolean> {
      const version = await metadataStore.get(VERSION_KEY);
      return version === undefined;
    },

    async startSetup(onProgress: (progress: SetupProgress) => void): Promise<void> {
      // Determine which steps are already complete
      const completedSteps = new Set<SetupStep>();
      for (const step of SETUP_STEPS) {
        const value = await metadataStore.get(`${CHECKPOINT_PREFIX}${step}`);
        if (value === 'complete') {
          completedSteps.add(step);
        }
      }

      // Execute remaining steps in order
      for (const step of SETUP_STEPS) {
        if (completedSteps.has(step)) {
          continue; // Skip already-completed steps
        }

        const { phase, source } = stepToProgress(step);

        // Emit initial progress for this step
        onProgress({ phase, source });

        // Execute the step
        await stepExecutor.execute(step, onProgress);

        // Mark step as complete in metadata
        await metadataStore.set(`${CHECKPOINT_PREFIX}${step}`, 'complete');
      }

      // All steps done — store version
      await metadataStore.set(VERSION_KEY, CURRENT_VERSION);
    },

    async checkForUpdates(): Promise<UpdateInfo | null> {
      if (!updateManager) {
        return null;
      }
      return updateManager.checkForUpdates();
    },

    async applyUpdate(
      update: UpdateInfo,
      onProgress: (p: SetupProgress) => void,
    ): Promise<void> {
      if (!updateManager) {
        throw new Error('Update functionality is not configured');
      }
      return updateManager.applyUpdate(update, onProgress);
    },
  };
}
