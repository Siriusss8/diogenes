/**
 * Download a source with progress reporting.
 */
export async function downloadSource(
  url: string,
  onProgress: (loaded: number, total: number | null) => void,
): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Download failed: HTTP ${response.status} for ${url}`)
  }

  // Guard against SPA/HTML fallbacks: a static host may return index.html
  // (HTTP 200) for an unknown path instead of a 404. That would silently
  // feed HTML to the XML/TSV parsers and produce zero entries.
  const contentType = response.headers.get('Content-Type') ?? ''
  if (contentType.includes('text/html')) {
    throw new Error(
      `Download for ${url} returned HTML (Content-Type: ${contentType}). ` +
      `The data source path may be misconfigured for this environment.`
    )
  }

  const contentLength = response.headers.get('Content-Length')
  const total = contentLength ? parseInt(contentLength, 10) : null

  if (!response.body) {
    const buffer = await response.arrayBuffer()
    const data = new Uint8Array(buffer)
    onProgress(data.byteLength, data.byteLength)
    return data
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    onProgress(loaded, total)
  }

  const result = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}
