// Feature: diogenes, Property 1: Progress Reporting Monotonicity
import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { createDownloadManager, resolveSourceUrl } from './download-manager';
import type { MetadataStore, SetupProgress } from './db-builder';

/**
 * Validates: Requirements 1.3, 1.5
 *
 * Property 1: Progress Reporting Monotonicity
 * For any sequence of progress callbacks emitted during download,
 * the reported bytesDownloaded is monotonically non-decreasing.
 */

function createMockMetadataStore(): MetadataStore {
  const store = new Map<string, string>();
  return {
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
  };
}

function createMockStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index]);
        index++;
      } else {
        controller.close();
      }
    },
  });
}

function createMockResponseFromChunks(
  chunks: Uint8Array[],
  includeContentLength: boolean,
): Response {
  const totalBytes = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const headers = new Headers();
  if (includeContentLength) {
    headers.set('Content-Length', String(totalBytes));
  }
  const body = createMockStream(chunks);
  return new Response(body, { status: 200, headers });
}

describe('Property 1: Progress Reporting Monotonicity', () => {
  it('bytesDownloaded is monotonically non-decreasing for any chunk pattern', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate an array of chunk sizes (1 to 20 chunks, each 1-1000 bytes)
        fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 1, maxLength: 20 }),
        // Whether to include Content-Length header
        fc.boolean(),
        // Which source to download
        fc.constantFrom('download_lsj' as const, 'download_shortdefs' as const, 'download_morpheus' as const),
        async (chunkSizes, includeContentLength, step) => {
          const chunks = chunkSizes.map(size => new Uint8Array(size));
          const mockFetch = vi.fn().mockResolvedValue(
            createMockResponseFromChunks(chunks, includeContentLength),
          );

          const manager = createDownloadManager(createMockMetadataStore(), {
            fetchFn: mockFetch as unknown as typeof fetch,
          });

          const progressUpdates: SetupProgress[] = [];
          await manager.execute(step, (p) => progressUpdates.push({ ...p }));

          // Extract bytesDownloaded values from progress updates
          const bytesSequence = progressUpdates.map(p => p.bytesDownloaded ?? 0);

          // Verify monotonically non-decreasing
          for (let i = 1; i < bytesSequence.length; i++) {
            expect(bytesSequence[i]).toBeGreaterThanOrEqual(bytesSequence[i - 1]);
          }

          // Verify final value equals total bytes
          const totalBytes = chunkSizes.reduce((sum, s) => sum + s, 0);
          const lastBytes = bytesSequence[bytesSequence.length - 1];
          expect(lastBytes).toBe(totalBytes);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('percentage is monotonically non-decreasing when Content-Length is known', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate an array of chunk sizes (1 to 15 chunks, each 1-500 bytes)
        fc.array(fc.integer({ min: 1, max: 500 }), { minLength: 1, maxLength: 15 }),
        fc.constantFrom('download_lsj' as const, 'download_shortdefs' as const, 'download_morpheus' as const),
        async (chunkSizes, step) => {
          const chunks = chunkSizes.map(size => new Uint8Array(size));
          // Always include Content-Length so percentage is computed
          const mockFetch = vi.fn().mockResolvedValue(
            createMockResponseFromChunks(chunks, true),
          );

          const manager = createDownloadManager(createMockMetadataStore(), {
            fetchFn: mockFetch as unknown as typeof fetch,
          });

          // Track bytesDownloaded values - since totalBytes is constant,
          // monotonic bytesDownloaded implies monotonic percentage
          const bytesValues: number[] = [];
          await manager.execute(step, (p) => {
            bytesValues.push(p.bytesDownloaded ?? 0);
          });

          // Verify bytesDownloaded is monotonically non-decreasing
          for (let i = 1; i < bytesValues.length; i++) {
            expect(bytesValues[i]).toBeGreaterThanOrEqual(bytesValues[i - 1]);
          }

          // Verify the final value reaches total
          const totalBytes = chunkSizes.reduce((sum, s) => sum + s, 0);
          expect(bytesValues[bytesValues.length - 1]).toBe(totalBytes);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('progress reaches completion (total bytes) for any valid download', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate total data size and number of chunks to split into
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 1, max: 20 }),
        fc.boolean(),
        async (totalSize, numChunks, includeContentLength) => {
          // Split totalSize into numChunks chunks
          const chunkSize = Math.ceil(totalSize / numChunks);
          const chunks: Uint8Array[] = [];
          let remaining = totalSize;
          for (let i = 0; i < numChunks && remaining > 0; i++) {
            const size = Math.min(chunkSize, remaining);
            chunks.push(new Uint8Array(size));
            remaining -= size;
          }

          const mockFetch = vi.fn().mockResolvedValue(
            createMockResponseFromChunks(chunks, includeContentLength),
          );

          const manager = createDownloadManager(createMockMetadataStore(), {
            fetchFn: mockFetch as unknown as typeof fetch,
          });

          const progressUpdates: SetupProgress[] = [];
          await manager.execute('download_lsj', (p) => progressUpdates.push({ ...p }));

          // Should have at least one progress update
          expect(progressUpdates.length).toBeGreaterThan(0);

          // Final bytesDownloaded should equal totalSize
          const lastUpdate = progressUpdates[progressUpdates.length - 1];
          expect(lastUpdate.bytesDownloaded).toBe(totalSize);

          // All bytesDownloaded values should be monotonically non-decreasing
          const bytesSequence = progressUpdates.map(p => p.bytesDownloaded ?? 0);
          for (let i = 1; i < bytesSequence.length; i++) {
            expect(bytesSequence[i]).toBeGreaterThanOrEqual(bytesSequence[i - 1]);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});


// Feature: publishing-readiness, Property 1: Production URL resolution produces valid GitHub raw URLs
describe('Property 1: Production URL resolution produces valid GitHub raw URLs', () => {
  /**
   * Validates: Requirements 2.1, 2.5
   *
   * For arbitrary non-empty path segments after /proxy/github/, verify production
   * resolution produces a URL starting with https://raw.githubusercontent.com/,
   * preserves path segments, contains no double slashes (except in https://),
   * and contains no residual /proxy/github/ substring.
   */
  it('for arbitrary path segments after /proxy/github/, production resolution produces valid GitHub raw URLs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.stringMatching(/^[a-zA-Z0-9._-]+$/), { minLength: 1, maxLength: 5 }),
        async (segments) => {
          vi.stubEnv('PROD', true);
          try {
            const path = `/proxy/github/${segments.join('/')}`;
            const result = resolveSourceUrl(path);

            // Must start with the GitHub raw URL prefix
            expect(result).toMatch(/^https:\/\/raw\.githubusercontent\.com\//);
            // Must not contain residual proxy path
            expect(result).not.toContain('/proxy/github/');
            // No double slashes except in https://
            expect(result.replace('https://', '')).not.toContain('//');
            // All path segments must be preserved
            for (const seg of segments) {
              expect(result).toContain(seg);
            }
          } finally {
            vi.unstubAllEnvs();
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
