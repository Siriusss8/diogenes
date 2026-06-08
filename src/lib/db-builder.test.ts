/**
 * Unit tests for DatabaseBuilder — checkpoint persistence and resumption logic.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createDatabaseBuilder,
  SETUP_STEPS,
  CURRENT_VERSION,
  type MetadataStore,
  type StepExecutor,
  type SetupStep,
  type SetupProgress,
} from './db-builder';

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

/** Create a StepExecutor that records which steps were executed. */
function createMockStepExecutor(): StepExecutor & { executedSteps: SetupStep[] } {
  const executedSteps: SetupStep[] = [];
  return {
    executedSteps,
    async execute(step: SetupStep, _onProgress: (p: SetupProgress) => void) {
      executedSteps.push(step);
    },
  };
}

describe('DatabaseBuilder', () => {
  let metadataStore: MetadataStore;
  let stepExecutor: ReturnType<typeof createMockStepExecutor>;

  beforeEach(() => {
    metadataStore = createMockMetadataStore();
    stepExecutor = createMockStepExecutor();
  });

  describe('isSetupRequired()', () => {
    it('returns true when no version exists in metadata', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      expect(await builder.isSetupRequired()).toBe(true);
    });

    it('returns false when version exists in metadata', async () => {
      metadataStore = createMockMetadataStore({ version: '1.0.0' });
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      expect(await builder.isSetupRequired()).toBe(false);
    });

    it('returns false for any version string', async () => {
      metadataStore = createMockMetadataStore({ version: '0.0.1' });
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      expect(await builder.isSetupRequired()).toBe(false);
    });
  });

  describe('startSetup()', () => {
    it('executes all steps in order when no checkpoints exist', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      expect(stepExecutor.executedSteps).toEqual([...SETUP_STEPS]);
    });

    it('stores version in metadata after all steps complete', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      expect(await metadataStore.get('version')).toBe(CURRENT_VERSION);
    });

    it('stores checkpoint for each completed step', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      for (const step of SETUP_STEPS) {
        expect(await metadataStore.get(`setup_step_${step}`)).toBe('complete');
      }
    });

    it('emits progress for each step', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      // At minimum, one progress call per step (the initial emit)
      expect(onProgress.mock.calls.length).toBeGreaterThanOrEqual(SETUP_STEPS.length);

      // Verify first progress is for download/lsj
      expect(onProgress.mock.calls[0][0]).toMatchObject({
        phase: 'download',
        source: 'lsj',
      });
    });

    it('skips already-completed steps on resumption', async () => {
      // Simulate: first 3 steps (downloads) already completed
      metadataStore = createMockMetadataStore({
        setup_step_download_lsj: 'complete',
        setup_step_download_shortdefs: 'complete',
        setup_step_download_morpheus: 'complete',
      });
      stepExecutor = createMockStepExecutor();
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      // Only parse and compile steps should have been executed
      expect(stepExecutor.executedSteps).toEqual([
        'parse_lsj',
        'parse_shortdefs',
        'parse_morpheus',
        'compile',
      ]);
    });

    it('skips all steps if everything is already complete (but still stores version)', async () => {
      const initial: Record<string, string> = {};
      for (const step of SETUP_STEPS) {
        initial[`setup_step_${step}`] = 'complete';
      }
      metadataStore = createMockMetadataStore(initial);
      stepExecutor = createMockStepExecutor();
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      expect(stepExecutor.executedSteps).toEqual([]);
      expect(await metadataStore.get('version')).toBe(CURRENT_VERSION);
    });

    it('resumes from the exact interruption point', async () => {
      // Simulate: interrupted after parse_lsj
      metadataStore = createMockMetadataStore({
        setup_step_download_lsj: 'complete',
        setup_step_download_shortdefs: 'complete',
        setup_step_download_morpheus: 'complete',
        setup_step_parse_lsj: 'complete',
      });
      stepExecutor = createMockStepExecutor();
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const onProgress = vi.fn();

      await builder.startSetup(onProgress);

      expect(stepExecutor.executedSteps).toEqual([
        'parse_shortdefs',
        'parse_morpheus',
        'compile',
      ]);
    });

    it('does not mark a step complete if it throws', async () => {
      const failingExecutor: StepExecutor = {
        async execute(step: SetupStep) {
          if (step === 'parse_lsj') {
            throw new Error('Parse failed');
          }
        },
      };
      const builder = createDatabaseBuilder(metadataStore, failingExecutor);
      const onProgress = vi.fn();

      await expect(builder.startSetup(onProgress)).rejects.toThrow('Parse failed');

      // Downloads should be checkpointed
      expect(await metadataStore.get('setup_step_download_lsj')).toBe('complete');
      expect(await metadataStore.get('setup_step_download_shortdefs')).toBe('complete');
      expect(await metadataStore.get('setup_step_download_morpheus')).toBe('complete');

      // The failed step should NOT be checkpointed
      expect(await metadataStore.get('setup_step_parse_lsj')).toBeUndefined();

      // Version should NOT be set
      expect(await metadataStore.get('version')).toBeUndefined();
    });

    it('passes progress callback to step executor', async () => {
      const progressCalls: SetupProgress[] = [];
      const executorWithProgress: StepExecutor = {
        async execute(step: SetupStep, onProgress: (p: SetupProgress) => void) {
          if (step === 'download_lsj') {
            onProgress({ phase: 'download', source: 'lsj', bytesDownloaded: 500, totalBytes: 1000 });
            onProgress({ phase: 'download', source: 'lsj', bytesDownloaded: 1000, totalBytes: 1000 });
          }
        },
      };
      const builder = createDatabaseBuilder(metadataStore, executorWithProgress);

      await builder.startSetup((p) => progressCalls.push(p));

      // Should include the executor's progress reports
      const lsjDownloads = progressCalls.filter(
        (p) => p.phase === 'download' && p.source === 'lsj' && p.bytesDownloaded !== undefined,
      );
      expect(lsjDownloads).toHaveLength(2);
      expect(lsjDownloads[0].bytesDownloaded).toBe(500);
      expect(lsjDownloads[1].bytesDownloaded).toBe(1000);
    });
  });

  describe('checkForUpdates()', () => {
    it('returns null (stub implementation)', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      expect(await builder.checkForUpdates()).toBeNull();
    });
  });

  describe('applyUpdate()', () => {
    it('throws when update functionality is not configured', async () => {
      const builder = createDatabaseBuilder(metadataStore, stepExecutor);
      const update = {
        currentVersion: '1.0.0',
        availableVersion: '1.1.0',
        estimatedSize: 1024,
      };

      await expect(builder.applyUpdate(update, vi.fn())).rejects.toThrow(
        'Update functionality is not configured',
      );
    });
  });
});
