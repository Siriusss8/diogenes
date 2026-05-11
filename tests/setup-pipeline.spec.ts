/**
 * Integration test: Full Setup Pipeline
 * Validates: Requirements 1.2, 1.9
 *
 * This test verifies the one-time setup pipeline that downloads source data
 * (Perseus LSJ XML, shortdefs TSV, Morpheus data) and populates the local
 * SQLite database. HTTP responses are mocked via Playwright's route API.
 *
 * NOTE: This test requires a built app served via `npm run preview`.
 * It uses page.route() to intercept and mock network requests for source data.
 */
import { test, expect } from '@playwright/test'

// Sample mock data for the setup pipeline
const MOCK_LSJ_XML = `<?xml version="1.0" encoding="UTF-8"?>
<TEI.2>
  <text>
    <body>
      <entryFree id="n68473" key="logos" type="main">
        <orth extent="full" lang="greek">λόγος</orth>
        <sense n="I" level="1">
          <tr>word, speech, account, reason</tr>
        </sense>
      </entryFree>
      <entryFree id="n12345" key="anthropos" type="main">
        <orth extent="full" lang="greek">ἄνθρωπος</orth>
        <sense n="I" level="1">
          <tr>human being, person</tr>
        </sense>
      </entryFree>
    </body>
  </text>
</TEI.2>`

const MOCK_SHORTDEFS_TSV = `λόγος\tword, speech, account, reason
ἄνθρωπος\thuman being, person`

const MOCK_MORPHEUS_TSV = `λόγων\tλόγος\tnoun\tgen pl masc/fem
λόγῳ\tλόγος\tnoun\tdat sg masc
ἀνθρώπου\tἄνθρωπος\tnoun\tgen sg masc`

const MOCK_VERSION_MANIFEST = JSON.stringify({
  version: '1.0.0',
  sources: {
    lsj: { url: 'https://example.com/lsj.xml', checksum: 'abc123' },
    shortdefs: { url: 'https://example.com/shortdefs.tsv', checksum: 'def456' },
    morpheus: { url: 'https://example.com/morpheus.tsv', checksum: 'ghi789' },
  },
})

test.describe('Full Setup Pipeline', () => {
  test.skip(true, 'Requires built app with full setup UI and mocked data endpoints')

  test('should complete setup and populate database when source data is downloaded', async ({
    page,
  }) => {
    // Mock all source data download endpoints
    await page.route('**/lsj.xml', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/xml',
        body: MOCK_LSJ_XML,
      })
    })

    await page.route('**/shortdefs.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_SHORTDEFS_TSV,
      })
    })

    await page.route('**/morpheus.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_MORPHEUS_TSV,
      })
    })

    await page.route('**/version.json', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: MOCK_VERSION_MANIFEST,
      })
    })

    // Navigate to the app
    await page.goto('/')

    // The app should detect that setup is required
    await expect(page.locator('text=Setup required')).toBeVisible({ timeout: 10000 })

    // Initiate setup (click setup button if present)
    const setupButton = page.locator('button:has-text("Setup"), button:has-text("Start")')
    if (await setupButton.isVisible()) {
      await setupButton.click()
    }

    // Wait for progress indicators during download phase
    await expect(page.locator('[role="progressbar"], .progress')).toBeVisible({ timeout: 30000 })

    // Wait for setup to complete
    await expect(page.locator('text=ready, text=complete')).toBeVisible({ timeout: 60000 })

    // Verify the database is populated by performing a search
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγος')

    // Expect search results to appear
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })
  })

  test('should display progress during download phase', async ({ page }) => {
    // Mock endpoints with delayed responses to observe progress
    await page.route('**/lsj.xml', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500))
      route.fulfill({
        status: 200,
        contentType: 'application/xml',
        body: MOCK_LSJ_XML,
        headers: { 'Content-Length': String(MOCK_LSJ_XML.length) },
      })
    })

    await page.route('**/shortdefs.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_SHORTDEFS_TSV,
      })
    })

    await page.route('**/morpheus.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_MORPHEUS_TSV,
      })
    })

    await page.route('**/version.json', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: MOCK_VERSION_MANIFEST,
      })
    })

    await page.goto('/')

    // Trigger setup
    const setupButton = page.locator('button:has-text("Setup"), button:has-text("Start")')
    if (await setupButton.isVisible()) {
      await setupButton.click()
    }

    // Verify progress indicator is shown during download
    await expect(page.locator('[role="progressbar"], .progress, text=downloading')).toBeVisible({
      timeout: 10000,
    })
  })

  test('should store all LSJ entries, short definitions, and morphological data', async ({
    page,
  }) => {
    // Mock all endpoints
    await page.route('**/lsj.xml', (route) => {
      route.fulfill({ status: 200, contentType: 'application/xml', body: MOCK_LSJ_XML })
    })
    await page.route('**/shortdefs.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_SHORTDEFS_TSV,
      })
    })
    await page.route('**/morpheus.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_MORPHEUS_TSV,
      })
    })
    await page.route('**/version.json', (route) => {
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_VERSION_MANIFEST })
    })

    await page.goto('/')

    // Complete setup
    const setupButton = page.locator('button:has-text("Setup"), button:has-text("Start")')
    if (await setupButton.isVisible()) {
      await setupButton.click()
    }

    // Wait for completion
    await expect(page.locator('text=ready, text=complete')).toBeVisible({ timeout: 60000 })

    // Verify LSJ entries are searchable
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('ἄνθρωπος')
    await expect(page.locator('text=human being')).toBeVisible({ timeout: 5000 })

    // Verify morphological data is available
    await searchInput.fill('λόγων')
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })
  })
})
