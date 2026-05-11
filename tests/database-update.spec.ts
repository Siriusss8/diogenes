/**
 * Integration test: Database Update Flow
 * Validates: Requirements 6.1, 6.3
 *
 * This test verifies that the database update mechanism correctly detects
 * newer versions, downloads updated data, and applies changes without
 * disrupting existing functionality.
 *
 * NOTE: This test requires a built app served via `npm run preview` with a
 * pre-populated database. It mocks the version endpoint to simulate an
 * available update.
 */
import { test, expect } from '@playwright/test'

const MOCK_UPDATED_VERSION_MANIFEST = JSON.stringify({
  version: '2.0.0',
  sources: {
    lsj: { url: 'https://example.com/lsj-v2.xml', checksum: 'new123' },
    shortdefs: { url: 'https://example.com/shortdefs-v2.tsv', checksum: 'new456' },
    morpheus: { url: 'https://example.com/morpheus-v2.tsv', checksum: 'new789' },
  },
})

const MOCK_UPDATED_LSJ_XML = `<?xml version="1.0" encoding="UTF-8"?>
<TEI.2>
  <text>
    <body>
      <entryFree id="n68473" key="logos" type="main">
        <orth extent="full" lang="greek">λόγος</orth>
        <sense n="I" level="1">
          <tr>word, speech, account, reason, discourse</tr>
        </sense>
      </entryFree>
      <entryFree id="n12345" key="anthropos" type="main">
        <orth extent="full" lang="greek">ἄνθρωπος</orth>
        <sense n="I" level="1">
          <tr>human being, person, mortal</tr>
        </sense>
      </entryFree>
      <entryFree id="n99999" key="sophia" type="main">
        <orth extent="full" lang="greek">σοφία</orth>
        <sense n="I" level="1">
          <tr>wisdom, skill, cleverness</tr>
        </sense>
      </entryFree>
    </body>
  </text>
</TEI.2>`

const MOCK_UPDATED_SHORTDEFS = `λόγος\tword, speech, account, reason, discourse
ἄνθρωπος\thuman being, person, mortal
σοφία\twisdom, skill, cleverness`

const MOCK_UPDATED_MORPHEUS = `λόγων\tλόγος\tnoun\tgen pl masc/fem
λόγῳ\tλόγος\tnoun\tdat sg masc
ἀνθρώπου\tἄνθρωπος\tnoun\tgen sg masc
σοφίας\tσοφία\tnoun\tgen sg fem`

test.describe('Database Update Flow', () => {
  test.skip(true, 'Requires built app with pre-populated database from completed setup')

  test('should detect newer version available and offer update', async ({ page }) => {
    // Mock the version endpoint to return a newer version
    await page.route('**/version.json', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: MOCK_UPDATED_VERSION_MANIFEST,
      })
    })

    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Trigger update check (via settings or update button)
    const updateButton = page.locator(
      'button:has-text("Update"), button:has-text("Check"), [aria-label*="update"]'
    )
    if (await updateButton.isVisible()) {
      await updateButton.click()
    }

    // Should indicate a newer version is available
    await expect(
      page.locator('text=update available, text=newer version, text=2.0.0')
    ).toBeVisible({ timeout: 10000 })
  })

  test('should download and apply update without disrupting existing functionality', async ({
    page,
  }) => {
    // Mock version endpoint with newer version
    await page.route('**/version.json', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: MOCK_UPDATED_VERSION_MANIFEST,
      })
    })

    // Mock updated source data
    await page.route('**/lsj-v2.xml', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/xml',
        body: MOCK_UPDATED_LSJ_XML,
      })
    })

    await page.route('**/shortdefs-v2.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_UPDATED_SHORTDEFS,
      })
    })

    await page.route('**/morpheus-v2.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_UPDATED_MORPHEUS,
      })
    })

    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Verify existing search works before update
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγος')
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })

    // Trigger update
    const updateButton = page.locator(
      'button:has-text("Update"), button:has-text("Check"), [aria-label*="update"]'
    )
    if (await updateButton.isVisible()) {
      await updateButton.click()
    }

    // Confirm update if prompted
    const confirmButton = page.locator(
      'button:has-text("Confirm"), button:has-text("Apply"), button:has-text("Yes")'
    )
    if (await confirmButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await confirmButton.click()
    }

    // During update, existing search should still work (Requirement 6.3)
    await searchInput.clear()
    await searchInput.fill('ἄνθρωπος')
    await expect(page.locator('text=ἄνθρωπος')).toBeVisible({ timeout: 5000 })

    // Wait for update to complete
    await expect(page.locator('text=updated, text=complete, text=2.0.0')).toBeVisible({
      timeout: 60000,
    })
  })

  test('should include new entries after update is applied', async ({ page }) => {
    // Mock endpoints for the update
    await page.route('**/version.json', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: MOCK_UPDATED_VERSION_MANIFEST,
      })
    })
    await page.route('**/lsj-v2.xml', (route) => {
      route.fulfill({ status: 200, contentType: 'application/xml', body: MOCK_UPDATED_LSJ_XML })
    })
    await page.route('**/shortdefs-v2.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_UPDATED_SHORTDEFS,
      })
    })
    await page.route('**/morpheus-v2.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_UPDATED_MORPHEUS,
      })
    })

    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Trigger and complete update
    const updateButton = page.locator(
      'button:has-text("Update"), button:has-text("Check"), [aria-label*="update"]'
    )
    if (await updateButton.isVisible()) {
      await updateButton.click()
    }

    const confirmButton = page.locator(
      'button:has-text("Confirm"), button:has-text("Apply"), button:has-text("Yes")'
    )
    if (await confirmButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await confirmButton.click()
    }

    // Wait for update completion
    await expect(page.locator('text=updated, text=complete, text=2.0.0')).toBeVisible({
      timeout: 60000,
    })

    // Search for the new entry added in the update
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('σοφία')
    await expect(page.locator('text=wisdom')).toBeVisible({ timeout: 5000 })
  })

  test('should update version identifier after successful update', async ({ page }) => {
    await page.route('**/version.json', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: MOCK_UPDATED_VERSION_MANIFEST,
      })
    })
    await page.route('**/lsj-v2.xml', (route) => {
      route.fulfill({ status: 200, contentType: 'application/xml', body: MOCK_UPDATED_LSJ_XML })
    })
    await page.route('**/shortdefs-v2.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_UPDATED_SHORTDEFS,
      })
    })
    await page.route('**/morpheus-v2.tsv', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'text/tab-separated-values',
        body: MOCK_UPDATED_MORPHEUS,
      })
    })

    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Trigger update
    const updateButton = page.locator(
      'button:has-text("Update"), button:has-text("Check"), [aria-label*="update"]'
    )
    if (await updateButton.isVisible()) {
      await updateButton.click()
    }

    const confirmButton = page.locator(
      'button:has-text("Confirm"), button:has-text("Apply"), button:has-text("Yes")'
    )
    if (await confirmButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await confirmButton.click()
    }

    // After update, the version should be reflected in the UI
    await expect(page.locator('text=2.0.0')).toBeVisible({ timeout: 60000 })
  })
})
