import './styles/theme.css'
import './style.css'
import { createSearchEngine } from './lib/search-engine'
import type { SearchEngine } from './lib/search-engine'
import { SOURCE_URLS, getLSJFileUrls, resolveSourceUrl } from './lib/download-manager'
import { parseLSJStream } from './lib/parsers/lsj-parser'
import { parseShortdefs } from './lib/parsers/shortdefs-parser'
import type { DictionaryEntry } from './types/index'
import type { ShortDefEntry } from './lib/parsers/shortdefs-parser'

const app = document.querySelector<HTMLDivElement>('#app')!

/**
 * Register the service worker for offline app shell caching.
 */
function registerServiceWorker(): void {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err)
    })
  }
}

/** Batch size for sending entries to the worker. */
const BATCH_SIZE = 500

/**
 * Download a source with progress reporting.
 */
async function downloadSource(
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

/**
 * Render the setup UI and run the setup pipeline.
 * Uses the same engine (and thus the same worker) for both setup and search.
 */
async function runSetup(engine: SearchEngine): Promise<void> {
  app.innerHTML = `
    <div class="setup-container" role="main" aria-label="Database setup">
      <h1>Diogenes</h1>
      <p class="setup-subtitle">Ancient Greek Dictionary</p>
      <p class="setup-description">
        A one-time download is needed to set up the dictionary database.
        This will download and process approximately 100 MB of lexicon data.
        After setup, the dictionary works entirely offline.
      </p>
      <button id="start-setup" class="setup-button">Start Setup</button>
      <div id="setup-progress" class="setup-progress" hidden>
        <div class="progress-phase" id="progress-phase">Preparing...</div>
        <div class="progress-bar-container">
          <div class="progress-bar" id="progress-bar" role="progressbar" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"></div>
        </div>
        <div class="progress-detail" id="progress-detail"></div>
      </div>
      <div id="setup-error" class="setup-error" hidden></div>
    </div>
  `

  const startBtn = document.getElementById('start-setup') as HTMLButtonElement
  const progressSection = document.getElementById('setup-progress')!
  const progressPhase = document.getElementById('progress-phase')!
  const progressBar = document.getElementById('progress-bar')!
  const progressDetail = document.getElementById('progress-detail')!
  const errorSection = document.getElementById('setup-error')!

  function showProgress(phase: string, detail: string, percent: number | null) {
    progressPhase.textContent = phase
    progressDetail.textContent = detail
    if (percent !== null) {
      progressBar.style.transform = `scaleX(${percent / 100})`
      progressBar.setAttribute('aria-valuenow', String(Math.round(percent)))
    }
  }

  function showError(message: string) {
    errorSection.textContent = `Error: ${message}`
    errorSection.hidden = false
  }

  startBtn.addEventListener('click', async () => {
    startBtn.hidden = true
    progressSection.hidden = false

    try {
      // Phase 1: Download all 27 LSJ XML files
      const lsjUrls = getLSJFileUrls()
      const lsjChunks: string[] = []
      const decoder = new TextDecoder()

      for (let i = 0; i < lsjUrls.length; i++) {
        showProgress(
          `Downloading LSJ lexicon (${i + 1}/${lsjUrls.length})...`,
          '',
          (i / lsjUrls.length) * 40,
        )
        const data = await downloadSource(resolveSourceUrl(lsjUrls[i]), (loaded, total) => {
          const kb = (loaded / 1024).toFixed(0)
          const filePct = total ? loaded / total : 0
          const overallPct = ((i + filePct) / lsjUrls.length) * 40
          showProgress(
            `Downloading LSJ lexicon (${i + 1}/${lsjUrls.length})...`,
            `${kb} KB`,
            overallPct,
          )
        })
        lsjChunks.push(decoder.decode(data))
      }

      // Phase 2: Download shortdefs
      showProgress('Downloading short definitions...', '', 40)
      const shortdefsData = await downloadSource(resolveSourceUrl(SOURCE_URLS.shortdefs), (loaded, total) => {
        const kb = (loaded / 1024).toFixed(0)
        const pct = total ? 40 + (loaded / total) * 5 : 40
        showProgress('Downloading short definitions...', `${kb} KB downloaded`, pct)
      })

      // Phase 3: Parse LSJ XML files
      showProgress('Parsing lexicon data...', 'Processing entries...', 45)
      const entries: DictionaryEntry[] = []
      for (let i = 0; i < lsjChunks.length; i++) {
        parseLSJStream(lsjChunks[i], (entry) => {
          // Reassign IDs sequentially
          entry.id = entries.length + 1
          entries.push(entry)
        })
        if (i % 5 === 0) {
          showProgress(
            'Parsing lexicon data...',
            `${entries.length} entries (file ${i + 1}/${lsjChunks.length})`,
            45 + ((i + 1) / lsjChunks.length) * 10,
          )
        }
      }
      showProgress('Parsing lexicon data...', `${entries.length} entries parsed`, 55)

      // Debug: log first few entries
      console.log(`[Setup] Parsed ${entries.length} entries. First 3:`, entries.slice(0, 3).map(e => ({ lemma: e.lemma, lemmaNormalized: e.lemmaNormalized })))

      // Phase 4: Parse shortdefs
      showProgress('Parsing short definitions...', '', 55)
      const shortdefsText = decoder.decode(shortdefsData)
      const shortdefs: ShortDefEntry[] = parseShortdefs(shortdefsText)
      showProgress('Parsing short definitions...', `${shortdefs.length} definitions parsed`, 58)

      // Phase 5: Build shortdef lookup
      showProgress('Compiling database...', 'Preparing entries...', 60)
      const shortDefMap = new Map<string, string>()
      for (const sd of shortdefs) {
        if (!shortDefMap.has(sd.lemma)) {
          shortDefMap.set(sd.lemma, sd.shortDef)
        }
      }

      // Phase 6: Insert entries into worker DB in batches
      const totalEntries = entries.length

      for (let i = 0; i < totalEntries; i += BATCH_SIZE) {
        const batch = entries.slice(i, i + BATCH_SIZE)
        const workerBatch = batch.map((entry) => ({
          id: entry.id,
          lemma: entry.lemma,
          lemmaNormalized: entry.lemmaNormalized.replace(/-/g, ""),
          shortDef: shortDefMap.get(entry.lemma) ?? entry.shortDef ?? null,
          content: JSON.stringify({
            grammar: entry.grammar,
            senses: entry.senses,
            citations: entry.citations,
            crossRefs: entry.crossRefs,
          }),
          source: entry.source,
        }))

        const resp = await engine.sendRaw({
          type: 'setup.insertEntries',
          entries: workerBatch,
        })
        if (resp.type === 'error') {
          throw new Error(`Insert entries failed: ${resp.message}`)
        }
        if (i === 0) {
          console.log(`[Setup] First batch inserted OK. Response type: ${resp.type}`)
        }

        const processed = Math.min(i + BATCH_SIZE, totalEntries)
        const pct = 60 + (processed / totalEntries) * 35
        showProgress(
          'Compiling database...',
          `Inserted ${processed} / ${totalEntries} entries`,
          pct,
        )
      }

      // Phase 7: Store version metadata
      showProgress('Finalizing...', 'Storing metadata...', 97)
      const metaResp = await engine.sendRaw({
        type: 'setup.setMetadata',
        key: 'version',
        value: '1.0.0',
      })
      if (metaResp.type === 'error') {
        throw new Error(`Set metadata failed: ${metaResp.message}`)
      }

      showProgress('Setup complete!', `${totalEntries} entries loaded`, 100)

      // Verify the data is actually in the database
      const finalStatus = await engine.getStatus()
      console.log(`[Setup] Final DB status:`, finalStatus)

      // Brief pause to show completion, then show the app
      await new Promise((resolve) => setTimeout(resolve, 800))

      // Same engine is now ready for search (data is in the same worker's DB)
      showApp(engine)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      showError(message)
      startBtn.hidden = false
      startBtn.textContent = 'Retry Setup'
    }
  })
}

/**
 * Show the main app UI with the search engine connected.
 */
function showApp(engine: SearchEngine): void {
  // Import app-shell component
  import('./components/app-shell').then(() => {
    app.innerHTML = '<app-shell></app-shell>'
    const shell = app.querySelector('app-shell') as import('./components/app-shell').AppShell
    if (shell) {
      shell.searchEngine = engine
    }
  })
}

/**
 * Initialize the application: spawn the search engine, query database status,
 * and determine whether the setup phase is needed.
 */
async function init(): Promise<void> {
  if (!self.crossOriginIsolated) {
    app.innerHTML = `
      <div class="isolation-error" role="alert">
        <h2>Cross-Origin Isolation Required</h2>
        <p>This application requires cross-origin isolation to function.
        The Origin Private File System (OPFS) used for the dictionary database
        is not available without the required HTTP headers.</p>
        <p>Please ensure your server sends the following headers:</p>
        <ul>
          <li><code>Cross-Origin-Opener-Policy: same-origin</code></li>
          <li><code>Cross-Origin-Embedder-Policy: require-corp</code></li>
        </ul>
      </div>
    `
    return
  }

  registerServiceWorker()

  const engine = createSearchEngine()

  try {
    const status = await engine.getStatus()

    if (status.setupRequired) {
      if (!navigator.onLine) {
        app.innerHTML = `
          <div class="offline-setup-message" role="alert">
            <h2>No Internet Connection</h2>
            <p>Diogenes requires an internet connection for the one-time initial setup.
            Please connect to the internet and reload the page to download the dictionary data.</p>
            <p>After setup is complete, the dictionary works entirely offline.</p>
          </div>
        `
      } else {
        await runSetup(engine)
      }
    } else {
      showApp(engine)
    }
  } catch (err) {
    if (!navigator.onLine) {
      app.innerHTML = `
        <div class="offline-setup-message" role="alert">
          <h2>No Internet Connection</h2>
          <p>Diogenes requires an internet connection for the one-time initial setup.
          Please connect to the internet and reload the page to download the dictionary data.</p>
          <p>After setup is complete, the dictionary works entirely offline.</p>
        </div>
      `
    } else {
      const message = err instanceof Error ? err.message : String(err)
      app.innerHTML = `<p>Failed to initialize: ${message}</p>`
    }
  }
}

init()
