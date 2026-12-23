# Diogenes

An offline-first Ancient Greek dictionary that runs entirely in the browser. Compiles the full LSJ (Liddell-Scott-Jones) lexicon and short definitions into a local SQLite database during a one-time setup. After that, all lookups work offline with sub-100ms response times.

## Use It Now

**👉 [Open Diogenes](https://diogenes-c2d.pages.dev)**

No installation, no account, nothing to download manually. Just open the link in **Chrome or Edge**, click **Start Setup**, and wait a few minutes while the dictionary builds itself on your device.

After that first setup, Diogenes works **completely offline** — on a plane, in a library basement, anywhere. Your device remembers it. You can even add it to your home screen like a regular app.

> First visit downloads ~100MB of lexicon data and takes 2-5 minutes depending on your connection. This happens once.

---

## For Developers

### Quick Start

```bash
# Install dependencies
npm install

# Start the dev server
npm run dev
```

Open http://localhost:5173 in Chrome or Edge (Firefox doesn't support OPFS in workers yet).

On first visit, click **Start Setup** — this downloads ~100MB of lexicon data from GitHub, parses it, and builds the local database. Takes 2-5 minutes depending on your connection. After that, the dictionary loads instantly on every visit.

### Requirements

- **Node.js** 22+
- **npm** 9+
- **Browser**: Chrome 102+ or Edge 102+ (requires OPFS support in dedicated workers)

### Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server on port 5173 |
| `npm run build` | Build for production |
| `npm run typecheck` | Run TypeScript type checking |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run all unit and property tests (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:e2e` | Run Playwright integration tests |

## Production Deployment

The application requires cross-origin isolation to access the Origin Private File System (OPFS) for its SQLite database. Your hosting environment must serve the following HTTP headers on **all responses**:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

Without these headers, the browser will not enable cross-origin isolation and OPFS will not function. The application will display an error message if it detects that cross-origin isolation is not active.

### Cloudflare Pages (recommended)

The repository includes a `_headers` file and GitHub Actions workflow for automatic deployment to Cloudflare Pages:

1. Create a Cloudflare Pages project named `diogenes`
2. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub repository secrets
3. Push to `main` — the workflow handles build and deploy

### Other platforms

For other static hosts, configure the COOP/COEP headers in your deployment settings (e.g., `_headers` file for Netlify, `vercel.json` for Vercel, or server configuration for nginx/Apache).

## Architecture

```
Browser (Main Thread)          Web Worker
┌─────────────────────┐       ┌──────────────────────┐
│  Web Components UI  │◄─────►│  SQLite WASM Engine  │
│  - <search-bar>     │  msg  │  - OPFS persistence  │
│  - <search-results> │       │  - FTS5 search       │
│  - <dict-entry>     │       │  - Morphology lookup  │
│  - <app-shell>      │       └──────────┬───────────┘
└─────────────────────┘                  │
                                         ▼
                              ┌──────────────────────┐
                              │  OPFS (browser disk)  │
                              │  /diogenes.sqlite3    │
                              └──────────────────────┘
```

- **Frontend**: Vanilla TypeScript + Web Components (no framework)
- **Database**: SQLite compiled to WASM, persisted via Origin Private File System
- **Search**: FTS5 full-text search with accent-insensitive matching
- **Build**: Vite
- **Tests**: Vitest (unit/property) + Playwright (integration)

## How It Works

1. **Setup phase** (one-time): Downloads LSJ XML (27 files from Perseus Digital Library) and short definitions (helmadik/shortdefs), parses them, and bulk-inserts into SQLite via the worker. It then adds the Morpheus word forms, which lead from an inflected form to its headword. A dictionary that was set up without them gets them in the background the next time it is opened online.

2. **Runtime**: All queries go through `postMessage` to the Web Worker, which runs SQL against the local database. Results come back in <100ms.

3. **Persistence**: The SQLite database file lives in OPFS — it survives page reloads, browser restarts, and server restarts. Only clearing site data removes it.

## Project Structure

```
src/
├── components/       # Web Components (Shadow DOM)
│   ├── app-shell.ts        # Main layout container
│   ├── search-bar.ts       # Search input with autocomplete
│   ├── search-results.ts   # Results list
│   ├── dict-entry.ts       # Full entry renderer
│   ├── morph-results.ts    # Morphological analysis display
│   ├── virtual-keyboard.ts # On-screen Greek keyboard
│   ├── history-panel.ts    # Search history
│   ├── bookmarks-panel.ts  # Bookmarked entries
│   └── credits-panel.ts    # Data attribution
├── lib/
│   ├── search-engine.ts    # Worker proxy (client-side)
│   ├── transliterator.ts   # Latin → Greek conversion
│   ├── lsj-abbreviations.ts # LSJ citation abbreviation expansion
│   ├── db-schema.ts        # SQLite schema definitions
│   ├── db-builder.ts       # Setup pipeline orchestrator
│   ├── db-inserter.ts      # Bulk insert logic
│   ├── download-manager.ts # Streaming downloads with progress
│   ├── word-forms.ts       # Morpheus download and import
│   ├── morph-tags.ts       # Morpheus tags → words
│   ├── theme-manager.ts    # Light/dark theme persistence
│   ├── update-manager.ts   # Incremental database updates
│   └── parsers/
│       ├── lsj-parser.ts       # TEI XML → DictionaryEntry
│       ├── shortdefs-parser.ts  # TSV → {lemma, shortDef}
│       └── morpheus-parser.ts   # Morpheus XML → morphology rows
├── workers/
│   └── db-worker.ts        # SQLite WASM worker (OPFS)
├── styles/
│   └── theme.css           # CSS custom properties (light and dark, see DESIGN.md)
├── types/
│   ├── index.ts            # Data model interfaces
│   └── worker-messages.ts  # Worker request/response types
├── main.ts                 # App entry point + setup UI
└── style.css               # Base styles
```

## Data Sources

| Source | License | Description |
|--------|---------|-------------|
| [Perseus LSJ](https://github.com/gcelano/LSJ_GreekUnicode) | CC-BY-SA 3.0 | Full Liddell-Scott-Jones Greek-English Lexicon |
| [helmadik/shortdefs](https://github.com/helmadik/shortdefs) | Public Domain | Concise English glosses for Greek headwords |
| [Morpheus](https://github.com/PerseusDL/morpheus), as [XML by G. Celano](https://github.com/gcelano/LemmatizedAncientGreekXML/tree/master/Morpheus) | GPL 2.0 | Morphological analysis data |

See the [NOTICE](./NOTICE) file for full licensing details.

## Development Notes

### Cross-Origin Isolation

OPFS requires the page to be cross-origin isolated. The Vite config sets:
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: credentialless`

The `credentialless` policy (vs. `require-corp`) allows cross-origin fetches during the setup phase while still enabling cross-origin isolation for OPFS access.

### Browser Compatibility

OPFS in dedicated workers is supported in:
- Chrome/Edge 102+
- Safari 15.2+ (partial)
- Firefox: Not yet supported in workers (falls back to in-memory)

### Resetting the Database

To clear the database and re-run setup:
1. Open DevTools → Application → Storage
2. Click "Clear site data"
3. Reload the page

## Testing

```bash
# Run all unit + property tests
npm test

# Run in watch mode during development
npm run test:watch

# Run Playwright integration tests (requires built app)
npm run build
npm run test:e2e
```

Property-based tests use [fast-check](https://github.com/dubzzz/fast-check) to validate correctness invariants like search completeness, progress monotonicity, and history size bounds.

## License

The application code is open source. Data sources have their own licenses — see [NOTICE](./NOTICE).
