/**
 * Downloads the lexicon and builds the dictionary from it, for the first setup
 * and for rebuilding an older copy. The new entries are kept apart until they
 * are complete, so searches go on working and a failure changes nothing.
 */

import { CURRENT_VERSION } from './db-builder';
import { SOURCE_URLS, getLSJFileUrls, resolveSourceUrl } from './download-manager';
import { downloadSource } from './download-source';
import { readLSJEntries } from './parsers/lsj-parser';
import { parseShortdefs } from './parsers/shortdefs-parser';
import type { SearchEngine } from './search-engine';
import { yieldToPage } from './yield-to-page';
import type { WorkerRequest, DistributiveOmit } from '@/types/worker-messages';

/** Entries per message to the worker. */
const BATCH_SIZE = 500;

/** Two tabs share one database, so only one of them may change it at a time. */
const LOCK = 'diogenes-dictionary';

/** Longest stretch of reading, in milliseconds, before the page gets a turn. */
const MAX_STRETCH = 20;

/** Share of the progress given to the short definitions. */
const SHORTDEFS_SHARE = 0.03;

/**
 * Rough sizes of the LSJ files in MB, unpacked. They differ a lot, so progress
 * goes by size. The download itself can't tell: a compressed one reports only
 * its compressed size.
 */
const LSJ_FILE_SIZES = [36, 4, 4, 12, 34, 0.1, 1, 2, 4, 4, 20, 6, 10, 4, 1, 10, 32, 1, 1, 2, 19, 10, 8, 7, 6, 1, 1];

/** The data could not be fetched, as opposed to processed. */
export class DownloadError extends Error {}

export interface BuildProgress {
  step: string;
  detail: string;
  /** From 0 to 1. */
  done: number;
}

/** Whether a dictionary was built by an earlier version, which read the lexicon less well. */
export function isOutdated(version: string | null): boolean {
  return version !== null && version.localeCompare(CURRENT_VERSION, 'en', { numeric: true }) < 0;
}

async function download(url: string, onProgress: (loaded: number) => void = () => {}): Promise<string> {
  try {
    return new TextDecoder().decode(await downloadSource(resolveSourceUrl(url), onProgress));
  } catch (cause) {
    throw new DownloadError(`Could not download ${url}`, { cause });
  }
}

async function clearLeftovers(engine: SearchEngine): Promise<void> {
  while (true) {
    const response = await engine.sendRaw({ type: 'setup.clearLeftovers' });
    if (response.type === 'error') throw new Error(`Clearing old entries failed: ${response.message}`);
    if (response.type !== 'setup.done' || !response.more) return;
  }
}

/** Free the space held by old entries, or by a build that was cut short, unless one is running. */
export async function clearInterruptedBuild(engine: SearchEngine): Promise<void> {
  if (navigator.locks) {
    await navigator.locks.request(LOCK, { ifAvailable: true }, lock => (lock ? clearLeftovers(engine) : undefined));
  } else {
    await clearLeftovers(engine);
  }
}

async function build(engine: SearchEngine, onProgress: (progress: BuildProgress) => void): Promise<void> {
  const send = async (request: DistributiveOmit<WorkerRequest, 'id'>) => {
    const response = await engine.sendRaw(request);
    if (response.type === 'error') throw new Error(`Building the dictionary failed: ${response.message}`);
  };

  onProgress({ step: 'Downloading short definitions...', detail: '', done: 0 });
  const shortDefs = new Map<string, string>();
  for (const { lemma, shortDef } of parseShortdefs(await download(SOURCE_URLS.shortdefs))) {
    if (!shortDefs.has(lemma)) shortDefs.set(lemma, shortDef);
  }

  await clearLeftovers(engine);
  await send({ type: 'setup.beginEntries' });
  const urls = getLSJFileUrls();
  const sizes = urls.map((_, i) => LSJ_FILE_SIZES[i] ?? 1);
  const totalSize = sizes.reduce((sum, size) => sum + size);
  let sizeBefore = 0;
  let count = 0;
  let lastYield = performance.now();

  for (const [i, url] of urls.entries()) {
    const share = (part: number) => SHORTDEFS_SHARE
      + ((sizeBefore + part * sizes[i]) / totalSize) * (1 - SHORTDEFS_SHARE);
    const file = `${i + 1}/${urls.length}`;
    onProgress({ step: `Downloading LSJ lexicon (${file})...`, detail: '', done: share(0) });
    const xml = await download(url, loaded => onProgress({
      step: `Downloading LSJ lexicon (${file})...`,
      detail: `${(loaded / 1024).toFixed(0)} KB`,
      done: share(Math.min(loaded / (sizes[i] * 1e6), 1) / 2),
    }));

    let batch: Array<Extract<WorkerRequest, { type: 'setup.insertEntries' }>['entries'][number]> = [];
    for (const { entry, position } of readLSJEntries(xml)) {
      batch.push({
        id: ++count,
        lemma: entry.lemma,
        lemmaNormalized: entry.lemmaNormalized.replace(/-/g, ''),
        shortDef: shortDefs.get(entry.lemma) ?? entry.shortDef ?? null,
        content: JSON.stringify({
          grammar: entry.grammar,
          senses: entry.senses,
          citations: entry.citations,
          crossRefs: entry.crossRefs,
        }),
        source: entry.source,
      });
      if (batch.length === BATCH_SIZE) {
        await send({ type: 'setup.insertEntries', entries: batch });
        batch = [];
      }
      if (performance.now() - lastYield > MAX_STRETCH) {
        onProgress({ step: `Reading LSJ lexicon (${file})...`, detail: `${count} entries`, done: share(0.5 + position / 2) });
        await yieldToPage();
        lastYield = performance.now();
      }
    }
    if (batch.length > 0) await send({ type: 'setup.insertEntries', entries: batch });
    sizeBefore += sizes[i];
  }

  if (count === 0) throw new Error('No entries found in the lexicon');
  onProgress({ step: 'Finishing...', detail: `${count} entries`, done: 1 });
  await send({ type: 'setup.finishEntries', version: CURRENT_VERSION });
}

/** Build the dictionary, unless another tab has just done so. */
export async function buildDictionary(
  engine: SearchEngine,
  onProgress: (progress: BuildProgress) => void = () => {},
): Promise<void> {
  const run = async () => {
    const { version } = await engine.getStatus();
    if (version === null || isOutdated(version)) await build(engine, onProgress);
  };

  try {
    await (navigator.locks ? navigator.locks.request(LOCK, run) : run());
  } finally {
    // The old entries, or the unfinished new ones. There is no need to wait for
    // this, and if it fails it is done next time.
    void clearInterruptedBuild(engine).catch(() => {});
  }
}
