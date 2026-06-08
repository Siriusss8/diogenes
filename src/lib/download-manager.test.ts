import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createDownloadManager, resolveSourceUrl, SOURCE_URLS } from './download-manager';
import type { MetadataStore, SetupProgress } from './db-builder';

/**
 * Helper to create a mock MetadataStore.
 */
function createMockMetadataStore(): MetadataStore {
  const store = new Map<string, string>();
  return {
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
  };
}

/**
 * Helper to create a mock ReadableStream from data chunks.
 */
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

/**
 * Helper to create a mock fetch Response with streaming body.
 */
function createMockResponse(
  data: Uint8Array,
  options: { contentLength?: boolean; chunks?: number; status?: number } = {},
): Response {
  const { contentLength = true, chunks = 2, status = 200 } = options;

  if (status !== 200) {
    return new Response(null, { status, statusText: 'Error' });
  }

  // Split data into chunks
  const chunkSize = Math.ceil(data.byteLength / chunks);
  const dataChunks: Uint8Array[] = [];
  for (let i = 0; i < data.byteLength; i += chunkSize) {
    dataChunks.push(data.slice(i, i + chunkSize));
  }

  const headers = new Headers();
  if (contentLength) {
    headers.set('Content-Length', String(data.byteLength));
  }

  const body = createMockStream(dataChunks);

  return new Response(body, { status: 200, headers });
}

describe('DownloadManager', () => {
  let metadataStore: MetadataStore;
  let progressUpdates: SetupProgress[];
  let onProgress: (progress: SetupProgress) => void;

  beforeEach(() => {
    metadataStore = createMockMetadataStore();
    progressUpdates = [];
    onProgress = (p) => progressUpdates.push({ ...p });
  });

  describe('progress reporting with streaming', () => {
    it('should report progress updates as data streams in', async () => {
      const testData = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      const mockFetch = vi.fn().mockResolvedValue(
        createMockResponse(testData, { contentLength: true, chunks: 3 }),
      );

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_lsj', onProgress);

      // Should have multiple progress updates
      expect(progressUpdates.length).toBeGreaterThan(1);

      // All updates should be for the download phase and lsj source
      for (const update of progressUpdates) {
        expect(update.phase).toBe('download');
        expect(update.source).toBe('lsj');
      }

      // Bytes downloaded should be monotonically non-decreasing
      const bytesSequence = progressUpdates.map((p) => p.bytesDownloaded ?? 0);
      for (let i = 1; i < bytesSequence.length; i++) {
        expect(bytesSequence[i]).toBeGreaterThanOrEqual(bytesSequence[i - 1]);
      }

      // Final update should have all bytes downloaded
      const lastUpdate = progressUpdates[progressUpdates.length - 1];
      expect(lastUpdate.bytesDownloaded).toBe(testData.byteLength);
    });

    it('should report totalBytes when Content-Length header is present', async () => {
      const testData = new Uint8Array(100);
      const mockFetch = vi.fn().mockResolvedValue(
        createMockResponse(testData, { contentLength: true, chunks: 4 }),
      );

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_shortdefs', onProgress);

      // All updates should include totalBytes
      const updatesWithTotal = progressUpdates.filter((p) => p.totalBytes !== undefined);
      expect(updatesWithTotal.length).toBeGreaterThan(0);

      for (const update of updatesWithTotal) {
        expect(update.totalBytes).toBe(100);
      }
    });

    it('should handle missing Content-Length header gracefully', async () => {
      const testData = new Uint8Array(50);
      const mockFetch = vi.fn().mockResolvedValue(
        createMockResponse(testData, { contentLength: false, chunks: 2 }),
      );

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_morpheus', onProgress);

      // Should still complete successfully
      const lastUpdate = progressUpdates[progressUpdates.length - 1];
      expect(lastUpdate.bytesDownloaded).toBe(50);
      // totalBytes should be undefined when Content-Length is missing
      expect(lastUpdate.totalBytes).toBeUndefined();
    });
  });

  describe('retry logic on failure', () => {
    it('should retry on fetch failure and succeed on subsequent attempt', async () => {
      const testData = new Uint8Array([1, 2, 3, 4, 5]);
      const mockFetch = vi.fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce(createMockResponse(testData));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 3,
      });

      await manager.execute('download_lsj', onProgress);

      // Should have called fetch twice (1 failure + 1 success)
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // Data should be stored
      const data = manager.getDownloadedData();
      expect(data.lsj).toEqual(testData);
    });

    it('should retry on HTTP error status', async () => {
      const testData = new Uint8Array([10, 20, 30]);
      const mockFetch = vi.fn()
        .mockResolvedValueOnce(createMockResponse(testData, { status: 500 }))
        .mockResolvedValueOnce(createMockResponse(testData, { status: 503 }))
        .mockResolvedValueOnce(createMockResponse(testData));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 3,
      });

      await manager.execute('download_shortdefs', onProgress);

      expect(mockFetch).toHaveBeenCalledTimes(3);
      const data = manager.getDownloadedData();
      expect(data.shortdefs).toEqual(testData);
    });

    it('should throw after exhausting all retries', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error('Network error'));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 2,
      });

      await expect(manager.execute('download_lsj', onProgress)).rejects.toThrow(
        /Download failed for lsj after 2 attempts/,
      );

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should include resolved URL in network error message', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 1,
      });

      await expect(manager.execute('download_lsj', onProgress)).rejects.toThrow(
        /Failed to fetch.*\/proxy\/github/,
      );
    });

    it('should not re-download already completed sources on retry', async () => {
      // Simulate lsj already completed
      await metadataStore.set('download_complete_lsj', 'true');

      const mockFetch = vi.fn();

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_lsj', onProgress);

      // Should not have called fetch at all
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Content-Length header handling', () => {
    it('should correctly parse Content-Length and compute percentage', async () => {
      // Create data that will be split into known chunks
      const testData = new Uint8Array(1000);
      for (let i = 0; i < 1000; i++) testData[i] = i % 256;

      const mockFetch = vi.fn().mockResolvedValue(
        createMockResponse(testData, { contentLength: true, chunks: 4 }),
      );

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_lsj', onProgress);

      // Check that totalBytes is reported correctly
      const updatesWithTotal = progressUpdates.filter((p) => p.totalBytes !== undefined);
      expect(updatesWithTotal.length).toBeGreaterThan(0);
      for (const update of updatesWithTotal) {
        expect(update.totalBytes).toBe(1000);
      }
    });

    it('should use correct URL for each source', async () => {
      const testData = new Uint8Array([1]);
      const mockFetch = vi.fn().mockImplementation(() =>
        Promise.resolve(createMockResponse(testData)),
      );

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_lsj', onProgress);
      expect(mockFetch).toHaveBeenCalledWith(SOURCE_URLS.lsj);

      await manager.execute('download_shortdefs', onProgress);
      expect(mockFetch).toHaveBeenCalledWith(SOURCE_URLS.shortdefs);

      await manager.execute('download_morpheus', onProgress);
      expect(mockFetch).toHaveBeenCalledWith(SOURCE_URLS.morpheus);
    });

    it('should support custom URLs via config', async () => {
      const testData = new Uint8Array([1]);
      const mockFetch = vi.fn().mockResolvedValue(createMockResponse(testData));
      const customUrl = 'https://example.com/custom-lsj.xml';

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
        urls: { lsj: customUrl },
      });

      await manager.execute('download_lsj', onProgress);
      expect(mockFetch).toHaveBeenCalledWith(customUrl);
    });
  });

  describe('download completion tracking', () => {
    it('should mark source as complete in metadata after successful download', async () => {
      const testData = new Uint8Array([1, 2, 3]);
      const mockFetch = vi.fn().mockResolvedValue(createMockResponse(testData));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_lsj', onProgress);

      // Verify metadata was updated
      const value = await metadataStore.get('download_complete_lsj');
      expect(value).toBe('true');
    });

    it('should not mark source as complete if download fails', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error('Network error'));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
        maxRetries: 1,
      });

      await expect(manager.execute('download_lsj', onProgress)).rejects.toThrow();

      // Metadata should NOT have completion marker
      const value = await metadataStore.get('download_complete_lsj');
      expect(value).toBeUndefined();
    });

    it('should store downloaded data accessible via getDownloadedData()', async () => {
      const lsjData = new Uint8Array([1, 2, 3]);
      const shortdefsData = new Uint8Array([4, 5, 6]);

      const mockFetch = vi.fn()
        .mockResolvedValueOnce(createMockResponse(lsjData))
        .mockResolvedValueOnce(createMockResponse(shortdefsData));

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('download_lsj', onProgress);
      await manager.execute('download_shortdefs', onProgress);

      const data = manager.getDownloadedData();
      expect(data.lsj).toEqual(lsjData);
      expect(data.shortdefs).toEqual(shortdefsData);
      expect(data.morpheus).toBeUndefined();
    });
  });

  describe('non-download steps', () => {
    it('should do nothing for non-download steps', async () => {
      const mockFetch = vi.fn();

      const manager = createDownloadManager(metadataStore, {
        fetchFn: mockFetch as unknown as typeof fetch,
      });

      await manager.execute('parse_lsj', onProgress);
      await manager.execute('compile', onProgress);

      expect(mockFetch).not.toHaveBeenCalled();
      expect(progressUpdates).toHaveLength(0);
    });
  });
});

describe('resolveSourceUrl', () => {
  describe('production mode', () => {
    beforeEach(() => {
      vi.stubEnv('PROD', true);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('should replace /proxy/github/ prefix with https://raw.githubusercontent.com/', () => {
      const result = resolveSourceUrl('/proxy/github/gcelano/LSJ_GreekUnicode/master/file.xml');
      expect(result).toBe('https://raw.githubusercontent.com/gcelano/LSJ_GreekUnicode/master/file.xml');
    });

    it('should preserve all path segments after the prefix', () => {
      const result = resolveSourceUrl('/proxy/github/user/repo/branch/path/to/file.txt');
      expect(result).toBe('https://raw.githubusercontent.com/user/repo/branch/path/to/file.txt');
    });

    it('should handle trailing slashes', () => {
      const result = resolveSourceUrl('/proxy/github/user/repo/');
      expect(result).toBe('https://raw.githubusercontent.com/user/repo/');
    });

    it('should handle paths without /proxy/github/ prefix unchanged', () => {
      const result = resolveSourceUrl('/other/path/file.xml');
      expect(result).toBe('/other/path/file.xml');
    });

    it('should handle empty suffix after prefix', () => {
      const result = resolveSourceUrl('/proxy/github/');
      expect(result).toBe('https://raw.githubusercontent.com/');
    });

    it('should handle special characters in path', () => {
      const result = resolveSourceUrl('/proxy/github/user/repo%20name/file (1).xml');
      expect(result).toBe('https://raw.githubusercontent.com/user/repo%20name/file (1).xml');
    });
  });

  describe('development mode', () => {
    beforeEach(() => {
      vi.stubEnv('PROD', false);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('should return the path unchanged', () => {
      const path = '/proxy/github/gcelano/LSJ_GreekUnicode/master/file.xml';
      expect(resolveSourceUrl(path)).toBe(path);
    });

    it('should return non-proxy paths unchanged', () => {
      const path = '/other/path/file.xml';
      expect(resolveSourceUrl(path)).toBe(path);
    });
  });
});
