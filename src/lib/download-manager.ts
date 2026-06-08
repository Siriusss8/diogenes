/**
 * DownloadManager — handles streaming downloads with progress reporting.
 *
 * Downloads Perseus LSJ XML, shortdefs TSV, and Morpheus data via fetch()
 * with ReadableStream for progress tracking. Supports retry on failure
 * without re-downloading completed sources. Stores download completion
 * status per source in metadata.
 *
 * Implements the StepExecutor interface for 'download_*' steps in the
 * DatabaseBuilder pipeline.
 */

import type { SetupStep, StepExecutor, MetadataStore, SetupProgress } from './db-builder';

/** Source URLs for dictionary data. */
export const SOURCE_URLS = {
  lsj: '/proxy/github/gcelano/LSJ_GreekUnicode/master/grc.lsj.perseus-eng',
  shortdefs: '/proxy/github/helmadik/shortdefs/master/shortdefsGreekEnglishLogeion',
  morpheus: '/proxy/github/gcelano/LemmatizedAncientGreekXML/master/Morpheus/MorpheusUnicode.xml.zip',
} as const;

/** LSJ is split into 27 files (eng1.xml through eng27.xml). */
export const LSJ_FILE_COUNT = 27;

/** Generate all LSJ file URLs. */
export function getLSJFileUrls(): string[] {
  return Array.from({ length: LSJ_FILE_COUNT }, (_, i) =>
    `${SOURCE_URLS.lsj}${i + 1}.xml`
  );
}

export type SourceName = keyof typeof SOURCE_URLS;

/** Progress callback for download operations. */
export interface DownloadProgress {
  source: SourceName;
  bytesDownloaded: number;
  totalBytes: number | null;
  percentage: number | null;
}

/** Configuration for the download manager. */
export interface DownloadManagerConfig {
  /** Maximum number of retry attempts per source. Defaults to 3. */
  maxRetries?: number;
  /** Custom source URLs (overrides defaults). */
  urls?: Partial<Record<SourceName, string>>;
  /** Custom fetch implementation (for testing). */
  fetchFn?: typeof globalThis.fetch;
}

/** Stores downloaded data for each source. */
export interface DownloadedData {
  lsj?: Uint8Array;
  shortdefs?: Uint8Array;
  morpheus?: Uint8Array;
}

/** Metadata key prefix for download completion status. */
const DOWNLOAD_COMPLETE_PREFIX = 'download_complete_';

/**
 * Maps a download step to its source name.
 */
function stepToSource(step: SetupStep): SourceName | null {
  switch (step) {
    case 'download_lsj':
      return 'lsj';
    case 'download_shortdefs':
      return 'shortdefs';
    case 'download_morpheus':
      return 'morpheus';
    default:
      return null;
  }
}

/**
 * Resolve a source URL based on the current environment.
 * In production: replaces /proxy/github/ with https://raw.githubusercontent.com/
 * In development: returns the path unchanged (Vite proxy handles it).
 */
export function resolveSourceUrl(path: string): string {
  if (import.meta.env.PROD) {
    return path.replace(/^\/proxy\/github\//, 'https://raw.githubusercontent.com/');
  }
  return path;
}

/**
 * Download a single source with streaming progress reporting.
 *
 * @param url - The URL to download from
 * @param source - The source name for progress reporting
 * @param onProgress - Callback for progress updates
 * @param fetchFn - The fetch function to use
 * @returns The downloaded data as a Uint8Array
 */
async function downloadWithProgress(
  url: string,
  source: SourceName,
  onProgress: (progress: DownloadProgress) => void,
  fetchFn: typeof globalThis.fetch,
): Promise<Uint8Array> {
  const resolvedUrl = resolveSourceUrl(url);
  let response: Response;
  try {
    response = await fetchFn(resolvedUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Download failed for ${source}: ${message} (${resolvedUrl})`);
  }

  if (!response.ok) {
    throw new Error(`Download failed for ${source}: HTTP ${response.status} ${response.statusText} (${resolvedUrl})`);
  }

  const contentLength = response.headers.get('Content-Length');
  const totalBytes = contentLength ? parseInt(contentLength, 10) : null;

  // If no body or no streaming support, fall back to arrayBuffer
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    const data = new Uint8Array(buffer);
    onProgress({
      source,
      bytesDownloaded: data.byteLength,
      totalBytes: data.byteLength,
      percentage: 100,
    });
    return data;
  }

  // Stream the response and track progress
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytesDownloaded = 0;

  // Report initial progress
  onProgress({
    source,
    bytesDownloaded: 0,
    totalBytes,
    percentage: totalBytes ? 0 : null,
  });

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    chunks.push(value);
    bytesDownloaded += value.byteLength;

    const percentage = totalBytes
      ? Math.min(Math.round((bytesDownloaded / totalBytes) * 100), 100)
      : null;

    onProgress({
      source,
      bytesDownloaded,
      totalBytes,
      percentage,
    });
  }

  // Concatenate chunks into a single Uint8Array
  const result = new Uint8Array(bytesDownloaded);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return result;
}

/**
 * Create a DownloadManager that implements StepExecutor for download steps.
 *
 * The manager:
 * - Downloads sources via fetch() with streaming progress
 * - Reports progress via the SetupProgress callback
 * - Supports retry on failure (configurable max retries)
 * - Skips already-completed downloads (tracked in metadata)
 * - Stores downloaded data in memory for the parse phase
 *
 * @param metadataStore - For tracking download completion status
 * @param config - Optional configuration
 */
export function createDownloadManager(
  metadataStore: MetadataStore,
  config: DownloadManagerConfig = {},
): StepExecutor & { getDownloadedData(): DownloadedData } {
  const maxRetries = config.maxRetries ?? 3;
  const urls: Record<SourceName, string> = {
    lsj: config.urls?.lsj ?? SOURCE_URLS.lsj,
    shortdefs: config.urls?.shortdefs ?? SOURCE_URLS.shortdefs,
    morpheus: config.urls?.morpheus ?? SOURCE_URLS.morpheus,
  };
  const fetchFn = config.fetchFn ?? globalThis.fetch;

  const downloadedData: DownloadedData = {};

  return {
    async execute(
      step: SetupStep,
      onProgress: (progress: SetupProgress) => void,
    ): Promise<void> {
      const source = stepToSource(step);
      if (source === null) {
        // Not a download step — nothing to do
        return;
      }

      // Check if this source was already downloaded
      const completionKey = `${DOWNLOAD_COMPLETE_PREFIX}${source}`;
      const alreadyComplete = await metadataStore.get(completionKey);
      if (alreadyComplete === 'true') {
        // Already downloaded — skip
        onProgress({
          phase: 'download',
          source,
          bytesDownloaded: 0,
          totalBytes: 0,
        });
        return;
      }

      const url = urls[source];
      let lastError: Error | null = null;

      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const data = await downloadWithProgress(
            url,
            source,
            (dp) => {
              onProgress({
                phase: 'download',
                source,
                bytesDownloaded: dp.bytesDownloaded,
                totalBytes: dp.totalBytes ?? undefined,
              });
            },
            fetchFn,
          );

          // Store downloaded data in memory
          downloadedData[source] = data;

          // Mark as complete in metadata
          await metadataStore.set(completionKey, 'true');

          return; // Success
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));

          if (attempt < maxRetries) {
            // Wait briefly before retrying (exponential backoff)
            await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 100));
          }
        }
      }

      // All retries exhausted
      throw new Error(
        `Download failed for ${source} after ${maxRetries} attempts: ${lastError?.message}`,
      );
    },

    getDownloadedData(): DownloadedData {
      return downloadedData;
    },
  };
}
