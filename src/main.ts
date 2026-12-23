import './styles/theme.css'
import './style.css'
import { createSearchEngine } from './lib/search-engine'
import type { SearchEngine } from './lib/search-engine'
import { SOURCE_URLS, getLSJFileUrls, resolveSourceUrl } from './lib/download-manager'
import { downloadSource } from './lib/download-source'
import { addWordForms } from './lib/word-forms'
import { parseLSJStream } from './lib/parsers/lsj-parser'
import { parseShortdefs } from './lib/parsers/shortdefs-parser'
import type { AppShell } from './components/app-shell'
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
 * Let the browser draw the latest progress before more blocking work. Nobody is
 * watching a hidden tab, and its timers and frames are held back, so don't wait.
 */
function nextPaint(): Promise<void> {
  if (document.hidden) return Promise.resolve()
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0))
    setTimeout(resolve, 100)
  })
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
      <div id="setup-progress" class="setup-progress" tabindex="-1" hidden>
        <div class="progress-phase" id="progress-phase">Preparing...</div>
        <div class="progress-bar-container">
          <div class="progress-bar" id="progress-bar" role="progressbar" aria-labelledby="progress-phase" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"></div>
        </div>
        <div class="progress-detail" id="progress-detail"></div>
      </div>
      <div id="setup-error" class="setup-error" role="alert" hidden></div>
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
    errorSection.textContent = message
    errorSection.hidden = false
  }

  startBtn.addEventListener('click', async () => {
    startBtn.hidden = true
    errorSection.hidden = true
    progressSection.hidden = false
    // The button that had focus is gone
    progressSection.focus()
    let downloading = true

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
      downloading = false
      showProgress('Parsing lexicon data...', 'Processing entries...', 45)
      await nextPaint()
      const entries: DictionaryEntry[] = []
      for (let i = 0; i < lsjChunks.length; i++) {
        parseLSJStream(lsjChunks[i], (entry) => {
          // Reassign IDs sequentially
          entry.id = entries.length + 1
          entries.push(entry)
        })
        showProgress(
          'Parsing lexicon data...',
          `${entries.length} entries (file ${i + 1}/${lsjChunks.length})`,
          45 + ((i + 1) / lsjChunks.length) * 10,
        )
        await nextPaint()
      }
      showProgress('Parsing lexicon data...', `${entries.length} entries parsed`, 55)

      // Debug: log first few entries
      console.log(`[Setup] Parsed ${entries.length} entries. First 3:`, entries.slice(0, 3).map(e => ({ lemma: e.lemma, lemmaNormalized: e.lemmaNormalized })))

      // Phase 4: Parse shortdefs
      showProgress('Parsing short definitions...', '', 55)
      await nextPaint()
      const shortdefsText = decoder.decode(shortdefsData)
      const shortdefs: ShortDefEntry[] = parseShortdefs(shortdefsText)
      showProgress('Parsing short definitions...', `${shortdefs.length} definitions parsed`, 58)

      // Phase 5: Build shortdef lookup
      showProgress('Compiling database...', 'Preparing entries...', 60)
      await nextPaint()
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
        const pct = 60 + (processed / totalEntries) * 25
        showProgress(
          'Compiling database...',
          `Inserted ${processed} / ${totalEntries} entries`,
          pct,
        )
      }

      // Phase 7: Store version metadata
      showProgress('Finalizing...', 'Storing metadata...', 85)
      const metaResp = await engine.sendRaw({
        type: 'setup.setMetadata',
        key: 'version',
        value: '1.0.0',
      })
      if (metaResp.type === 'error') {
        throw new Error(`Set metadata failed: ${metaResp.message}`)
      }

      // Phase 8: Add word forms. The dictionary works without them, and the
      // app tries again next time, so a failure here doesn't undo the setup.
      let wordFormsFailed = false
      try {
        await addWordForms(engine, (done) => {
          showProgress('Adding word forms...', `${Math.round(done * 100)}%`, 85 + done * 15)
        })
      } catch (err) {
        console.warn('[Setup] Could not add word forms:', err)
        wordFormsFailed = true
      }

      showProgress('Setup complete!', `${totalEntries} entries loaded`, 100)

      // Verify the data is actually in the database
      const finalStatus = await engine.getStatus()
      console.log(`[Setup] Final DB status:`, finalStatus)

      // Brief pause to show completion, then show the app
      await new Promise((resolve) => setTimeout(resolve, 800))

      // Same engine is now ready for search (data is in the same worker's DB)
      const shell = await showApp(engine)
      if (wordFormsFailed) shell.showNotice(WORD_FORMS_FAILED)
    } catch (err) {
      console.error('[Setup] Failed:', err)
      showError(downloading
        ? 'The dictionary could not be downloaded. Check your internet connection, then try again.'
        : 'The dictionary could not be built on this device. Try again, and free up some storage if it keeps failing.')
      progressSection.hidden = true
      startBtn.hidden = false
      startBtn.textContent = 'Retry Setup'
      startBtn.focus()
    }
  })
}

/**
 * Show the main app UI with the search engine connected.
 */
async function showApp(engine: SearchEngine): Promise<AppShell> {
  await import('./components/app-shell')
  const shell = document.createElement('app-shell') as AppShell
  app.replaceChildren(shell)
  shell.searchEngine = engine
  return shell
}

const WORD_FORMS_FAILED = 'Couldn\u2019t add word forms. Diogenes will try again next time you open it.'

/**
 * Add word forms to a dictionary that was set up without them, while it stays
 * usable.
 */
async function addMissingWordForms(engine: SearchEngine, shell: AppShell): Promise<void> {
  if (!navigator.onLine) return
  try {
    await addWordForms(engine, (done) => {
      shell.showNotice('Adding word forms, so you can look up any inflected word.', `${Math.round(done * 100)}%`)
    })
    shell.showNotice('')
  } catch (err) {
    console.warn('Could not add word forms:', err)
    shell.showNotice(WORD_FORMS_FAILED)
  }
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
      const shell = await showApp(engine)
      if (status.morphCount === 0) await addMissingWordForms(engine, shell)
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
