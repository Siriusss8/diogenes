// Feature: diogenes, Property 3: Setup Resumption from Checkpoint
import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import {
  createDatabaseBuilder,
  SETUP_STEPS,
  CURRENT_VERSION,
  type MetadataStore,
  type StepExecutor,
  type SetupStep,
  type SetupProgress,
} from './db-builder';

/**
 * Validates: Requirements 1.8
 *
 * Property 3: Setup Resumption from Checkpoint
 * For any interruption point during the setup pipeline (after at least one step
 * has completed), resuming the setup SHALL skip all previously completed steps
 * and continue from the first incomplete step.
 */

/** Create an in-memory MetadataStore seeded with given entries. */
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
function createRecordingExecutor(): StepExecutor & { executedSteps: SetupStep[] } {
  const executedSteps: SetupStep[] = [];
  return {
    executedSteps,
    async execute(step: SetupStep, _onProgress: (p: SetupProgress) => void) {
      executedSteps.push(step);
    },
  };
}

/**
 * Arbitrary: generates a non-empty subset of SETUP_STEPS representing
 * "already completed" steps (simulating an interruption point).
 * The subset must be a valid prefix or arbitrary subset of steps that
 * have been checkpointed as complete.
 */
const completedStepsArb = fc.subarray([...SETUP_STEPS], { minLength: 1 });

describe('Property 3: Setup Resumption from Checkpoint', () => {
  it('skips all previously completed steps and executes only remaining steps in correct order', async () => {
    await fc.assert(
      fc.asyncProperty(
        completedStepsArb,
        async (completedSteps) => {
          // Build the initial metadata store with completed step checkpoints
          const initial: Record<string, string> = {};
          for (const step of completedSteps) {
            initial[`setup_step_${step}`] = 'complete';
          }

          const metadataStore = createMockMetadataStore(initial);
          const executor = createRecordingExecutor();
          const builder = createDatabaseBuilder(metadataStore, executor);
          const onProgress = vi.fn();

          await builder.startSetup(onProgress);

          // Determine expected steps: those NOT in the completed set, in original order
          const completedSet = new Set(completedSteps);
          const expectedSteps = SETUP_STEPS.filter(s => !completedSet.has(s));

          // Verify: only non-completed steps were executed
          expect(executor.executedSteps).toEqual(expectedSteps);

          // Verify: executed steps are in the correct pipeline order
          for (let i = 1; i < executor.executedSteps.length; i++) {
            const prevIndex = SETUP_STEPS.indexOf(executor.executedSteps[i - 1]);
            const currIndex = SETUP_STEPS.indexOf(executor.executedSteps[i]);
            expect(currIndex).toBeGreaterThan(prevIndex);
          }

          // Verify: version is stored after completion
          expect(await metadataStore.get('version')).toBe(CURRENT_VERSION);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('completed steps are never re-executed regardless of which subset is complete', async () => {
    await fc.assert(
      fc.asyncProperty(
        completedStepsArb,
        async (completedSteps) => {
          const initial: Record<string, string> = {};
          for (const step of completedSteps) {
            initial[`setup_step_${step}`] = 'complete';
          }

          const metadataStore = createMockMetadataStore(initial);
          const executor = createRecordingExecutor();
          const builder = createDatabaseBuilder(metadataStore, executor);

          await builder.startSetup(vi.fn());

          // No completed step should appear in the executed list
          const completedSet = new Set(completedSteps);
          for (const executedStep of executor.executedSteps) {
            expect(completedSet.has(executedStep)).toBe(false);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('union of completed and executed steps equals the full pipeline', async () => {
    await fc.assert(
      fc.asyncProperty(
        completedStepsArb,
        async (completedSteps) => {
          const initial: Record<string, string> = {};
          for (const step of completedSteps) {
            initial[`setup_step_${step}`] = 'complete';
          }

          const metadataStore = createMockMetadataStore(initial);
          const executor = createRecordingExecutor();
          const builder = createDatabaseBuilder(metadataStore, executor);

          await builder.startSetup(vi.fn());

          // The union of completed steps and executed steps should be the full pipeline
          const allSteps = new Set([...completedSteps, ...executor.executedSteps]);
          expect([...allSteps].sort()).toEqual([...SETUP_STEPS].sort());
        },
      ),
      { numRuns: 100 },
    );
  });
});
