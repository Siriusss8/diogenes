import './styles/theme.css'
import './style.css'
import { createSearchEngine } from './lib/search-engine'
import type { SearchEngine } from './lib/search-engine'
import { buildDictionary, clearInterruptedBuild, DownloadError } from './lib/build-dictionary'
import { offerRebuild } from './lib/rebuild-offer'
import { addWordForms } from './lib/word-forms'
import type { AppShell } from './components/app-shell'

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

    try {
      await buildDictionary(engine, ({ step, detail, done }) => showProgress(step, detail, done * 85))

      // Add word forms. The dictionary works without them, and the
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

      const { entryCount } = await engine.getStatus()
      showProgress('Setup complete!', `${entryCount} entries loaded`, 100)

      // Brief pause to show completion, then show the app
      await new Promise((resolve) => setTimeout(resolve, 800))

      // Same engine is now ready for search (data is in the same worker's DB)
      const shell = await showApp(engine)
      if (wordFormsFailed) shell.showNotice(WORD_FORMS_FAILED)
    } catch (err) {
      console.error('[Setup] Failed:', err)
      showError(err instanceof DownloadError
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
 * usable. Returns whether it has them now.
 */
async function addMissingWordForms(engine: SearchEngine, shell: AppShell): Promise<boolean> {
  if (!navigator.onLine) return false
  try {
    await addWordForms(engine, (done) => {
      shell.showNotice('Adding word forms, so you can look up any inflected word.', `${Math.round(done * 100)}%`)
    })
    shell.showNotice('')
    return true
  } catch (err) {
    console.warn('Could not add word forms:', err)
    shell.showNotice(WORD_FORMS_FAILED)
    return false
  }
}

/** Say why Diogenes can't be used, when there is also no connection. */
function showOfflineMessage(reason: 'setup' | 'unopened'): void {
  app.innerHTML = reason === 'setup'
    ? `
      <div class="offline-setup-message" role="alert">
        <h2>No Internet Connection</h2>
        <p>Diogenes requires an internet connection for the one-time initial setup.
        Please connect to the internet and reload the page to download the dictionary data.</p>
        <p>After setup is complete, the dictionary works entirely offline.</p>
      </div>
    `
    : `
      <div class="offline-setup-message" role="alert">
        <h2>Couldn\u2019t open the dictionary</h2>
        <p>Close Diogenes completely, then open it again. If that doesn\u2019t help,
        open it once with an internet connection.</p>
      </div>
    `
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
        // Without the device's storage, a dictionary may be there but unread
        showOfflineMessage(status.stored ? 'setup' : 'unopened')
      } else {
        await runSetup(engine)
      }
    } else {
      const shell = await showApp(engine)
      const complete = status.morphCount > 0 || await addMissingWordForms(engine, shell)
      if (complete) offerRebuild(engine, shell, status.version)
      await clearInterruptedBuild(engine).catch((err) => console.warn('Could not free space:', err))
    }
  } catch (err) {
    if (!navigator.onLine) {
      console.error('Could not open the dictionary:', err)
      showOfflineMessage('unopened')
    } else {
      const message = err instanceof Error ? err.message : String(err)
      app.innerHTML = `<p>Failed to initialize: ${message}</p>`
    }
  }
}

init()
