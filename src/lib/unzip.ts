const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const DEFLATE = 8;

/**
 * Read the first file in a zip as a stream, along with its full size.
 *
 * The browser can inflate the data itself, but needs to be given exactly the
 * compressed bytes. Their length is only reliable in the directory at the end
 * of the archive.
 */
export function unzip(data: Uint8Array): { stream: ReadableStream<Uint8Array>; size: number } {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  const entry = end >= 0 ? view.getUint32(end + 16, true) : 0;
  if (end < 0 || view.getUint32(entry, true) !== DIRECTORY_ENTRY) {
    throw new Error('Not a zip file, or a damaged one');
  }

  const method = view.getUint16(entry + 10, true);
  if (method !== DEFLATE) throw new Error(`Unsupported zip compression method ${method}`);

  const compressedSize = view.getUint32(entry + 20, true);
  const size = view.getUint32(entry + 24, true);
  const header = view.getUint32(entry + 42, true);
  const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
  const compressed = data.subarray(start, start + compressedSize) as Uint8Array<ArrayBuffer>;

  return { stream: new Response(compressed).body!.pipeThrough(new DecompressionStream('deflate-raw')), size };
}
