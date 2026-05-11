/**
 * Integration test: Offline Operation
 * Validates: Requirements 5.1, 5.3
 *
 * This test verifies that after the one-time setup is complete, all dictionary
 * functionality (search, entry display, morphological analysis) works entirely
 * offline without any network requests.
 *
 * NOTE: This test requires a built app served via `npm run preview` with a
 * pre-populated database. It uses context.setOffline(true) to simulate
 * network disconnection after setup.
 */
import { test, expect } from '@playwright/test'

test.describe('Offline Operation', () => {
  test.skip(true, 'Requires built app with pre-populated database from completed setup')

  test('should perform search entirely offline after setup', async ({ page, context }) => {
    // First, navigate while online to ensure app shell is cached
    await page.goto('/')

    // Verify the app is ready (setup already completed)
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Go offline
    await context.setOffline(true)

    // Perform a search — should work from local database
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγος')

    // Results should appear from the local SQLite database
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })
    await expect(page.locator('text=word')).toBeVisible({ timeout: 5000 })
  })

  test('should display full dictionary entries offline', async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Go offline
    await context.setOffline(true)

    // Search for an entry
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγος')

    // Click on the result to view full entry
    await page.locator('text=λόγος').first().click()

    // Verify entry content is displayed
    await expect(page.locator('text=word')).toBeVisible({ timeout: 5000 })

    // Verify the entry shows structured content (senses, definitions)
    const entryContent = page.locator('[class*="entry"], dict-entry, [role="article"]')
    await expect(entryContent).toBeVisible({ timeout: 5000 })
  })

  test('should perform morphological analysis offline', async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Go offline
    await context.setOffline(true)

    // Enter an inflected form for morphological lookup
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγων')

    // Morphological results should appear showing the lemma and parsing
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })
  })

  test('should load app shell from service worker cache when offline', async ({
    page,
    context,
  }) => {
    // Load the page once to cache the app shell via service worker
    await page.goto('/')
    await expect(page.locator('#app')).toBeVisible({ timeout: 10000 })

    // Wait for service worker to be registered and activated
    await page.waitForFunction(() => {
      return navigator.serviceWorker.controller !== null
    }, { timeout: 10000 })

    // Go offline
    await context.setOffline(true)

    // Reload the page — should load from service worker cache
    await page.reload()

    // The app shell should still render
    await expect(page.locator('#app')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('text=Diogenes')).toBeVisible({ timeout: 5000 })
  })

  test('should not make any network requests during offline search', async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Go offline
    await context.setOffline(true)

    // Track any failed network requests
    const failedRequests: string[] = []
    page.on('requestfailed', (request) => {
      failedRequests.push(request.url())
    })

    // Perform multiple searches
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγος')
    await page.waitForTimeout(1000)

    await searchInput.fill('ἄνθρωπος')
    await page.waitForTimeout(1000)

    // No network requests should have been attempted for search operations
    const searchRelatedFailures = failedRequests.filter(
      (url) => !url.includes('favicon') && !url.includes('manifest')
    )
    expect(searchRelatedFailures).toHaveLength(0)
  })
})
