/**
 * Adds the Morpheus word forms to the database, so that looking up an
 * inflected form leads to its headword.
 */

import { SOURCE_URLS, resolveSourceUrl } from './download-manager';
import { downloadSource } from './download-source';
import { createMorpheusParser, type MorphRow } from './parsers/morpheus-parser';
import type { SearchEngine } from './search-engine';
import { unzip } from './unzip';
import type { WorkerRequest, DistributiveOmit } from '@/types/worker-messages';

/** Rows per message. Searches run between batches, so this keeps them quick. */
const BATCH_SIZE = 5000;

/** Shares of the progress given to the download, and to reading the file. */
const DOWNLOAD_SHARE = 0.3;
const READ_SHARE = 0.3;

/** Longest stretch of reading, in milliseconds, before the page gets a turn. */
const MAX_STRETCH = 20;

/** Let the page handle input and repaint. Unlike a timer, this isn't slowed in background tabs. */
function yieldToPage(): Promise<void> {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** Import the zipped Morpheus file, replacing any word forms already there. */
export async function importWordForms(
  engine: SearchEngine,
  data: Uint8Array,
  onProgress: (done: number) => void = () => {},
): Promise<void> {
  const send = async (request: DistributiveOmit<WorkerRequest, 'id'>) => {
    const response = await engine.sendRaw(request);
    if (response.type === 'error') throw new Error(`Adding word forms failed: ${response.message}`);
  };

  await send({ type: 'setup.beginMorphology' });

  const { stream, size } = unzip(data);
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const rowsByLetter = new Map<string, MorphRow[]>();
  let count = 0;
  const parser = createMorpheusParser(row => {
    const letter = row.formNormalized[0];
    const rows = rowsByLetter.get(letter);
    if (rows) rows.push(row);
    else rowsByLetter.set(letter, [row]);
    count++;
  });
  let read = 0;
  let lastYield = performance.now();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.byteLength;
    parser.write(decoder.decode(value, { stream: true }));
    onProgress((read / size) * READ_SHARE);
    if (performance.now() - lastYield > MAX_STRETCH) {
      await yieldToPage();
      lastYield = performance.now();
    }
  }
  parser.end();
  if (count === 0) throw new Error('No word forms found in the Morpheus file');

  // Insert in the table's own order. The file is ordered by headword, so each
  // batch would otherwise rewrite pages all over the table. Sorting one letter
  // at a time keeps the page responsive.
  let inserted = 0;
  for (const letter of [...rowsByLetter.keys()].sort()) {
    const rows = rowsByLetter.get(letter)!;
    rows.sort((a, b) => (a.formNormalized < b.formNormalized ? -1 : a.formNormalized > b.formNormalized ? 1 : 0));
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      await send({ type: 'setup.insertMorphology', rows: batch });
      inserted += batch.length;
      onProgress(READ_SHARE + (1 - READ_SHARE) * (inserted / count));
    }
    rowsByLetter.delete(letter);
  }

  // The count marks the import as finished, so it is stored last
  await send({ type: 'setup.setMetadata', key: 'morph_count', value: String(count) });
}

/**
 * Download and import the word forms, unless the database has them already.
 * Returns whether it did.
 */
export async function addWordForms(
  engine: SearchEngine,
  onProgress: (done: number) => void = () => {},
): Promise<boolean> {
  const add = async () => {
    if ((await engine.getStatus()).morphCount > 0) return false;
    onProgress(0);
    const data = await downloadSource(resolveSourceUrl(SOURCE_URLS.morpheus), (loaded, total) => {
      if (total) onProgress((loaded / total) * DOWNLOAD_SHARE);
    });
    await importWordForms(engine, data, done => onProgress(DOWNLOAD_SHARE + done * (1 - DOWNLOAD_SHARE)));
    return true;
  };

  // Two tabs share one database, so only one of them may import at a time
  return navigator.locks ? navigator.locks.request('diogenes-word-forms', add) : add();
}
