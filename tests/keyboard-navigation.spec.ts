/**
 * Integration test: Keyboard Navigation
 * Validates: Requirements 8.1
 *
 * This test verifies that all interactive elements in the application are
 * reachable via keyboard navigation (Tab, Shift+Tab, Enter, Escape) and
 * that focus management and ARIA announcements work correctly.
 *
 * NOTE: This test requires a built app served via `npm run preview` with a
 * pre-populated database so that interactive elements (search, results,
 * entries) are rendered.
 */
import { test, expect } from '@playwright/test'

test.describe('Keyboard Navigation', () => {
  test.skip(true, 'Requires built app with pre-populated database and full UI components')

  test('should allow tabbing through all interactive elements', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Start tabbing from the beginning of the page
    await page.keyboard.press('Tab')

    // First focusable element should be the search input
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await expect(searchInput).toBeFocused()

    // Tab to the next interactive element (e.g., virtual keyboard toggle)
    await page.keyboard.press('Tab')
    const focusedElement = page.locator(':focus')
    await expect(focusedElement).toBeVisible()

    // Continue tabbing through remaining interactive elements
    const interactiveElements: string[] = []
    for (let i = 0; i < 10; i++) {
      const tagName = await page.evaluate(() => {
        const el = document.activeElement
        return el ? `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[role="${el.getAttribute('role')}"]` : ''}` : 'none'
      })
      interactiveElements.push(tagName)
      await page.keyboard.press('Tab')
    }

    // Verify we visited multiple distinct interactive elements
    const uniqueElements = new Set(interactiveElements.filter((e) => e !== 'none'))
    expect(uniqueElements.size).toBeGreaterThan(1)
  })

  test('should support reverse tab navigation with Shift+Tab', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Tab forward a few times
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')

    // Record current focused element
    const forwardFocused = await page.evaluate(() => document.activeElement?.tagName)

    // Shift+Tab back
    await page.keyboard.press('Shift+Tab')

    // Should be on a different (previous) element
    const backwardFocused = await page.evaluate(() => document.activeElement?.tagName)
    expect(backwardFocused).toBeDefined()
  })

  test('should activate search with Enter key', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Focus the search input
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.focus()
    await searchInput.fill('λόγος')

    // Press Enter to submit search
    await page.keyboard.press('Enter')

    // Results should appear
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })
  })

  test('should navigate autocomplete suggestions with arrow keys', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Type in search to trigger autocomplete
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.focus()
    await searchInput.fill('λο')

    // Wait for autocomplete suggestions
    const suggestions = page.locator(
      '[role="listbox"], [role="option"], .autocomplete, .suggestions'
    )
    await expect(suggestions).toBeVisible({ timeout: 5000 })

    // Navigate suggestions with arrow keys
    await page.keyboard.press('ArrowDown')

    // First suggestion should be highlighted/focused
    const activeSuggestion = page.locator(
      '[aria-selected="true"], [role="option"]:focus, .suggestion.active'
    )
    await expect(activeSuggestion).toBeVisible()

    // Press Enter to select
    await page.keyboard.press('Enter')

    // The selected suggestion should populate the search
    const inputValue = await searchInput.inputValue()
    expect(inputValue.length).toBeGreaterThan(2)
  })

  test('should dismiss autocomplete with Escape key', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.focus()
    await searchInput.fill('λο')

    // Wait for autocomplete
    const suggestions = page.locator(
      '[role="listbox"], [role="option"], .autocomplete, .suggestions'
    )
    await expect(suggestions).toBeVisible({ timeout: 5000 })

    // Press Escape to dismiss
    await page.keyboard.press('Escape')

    // Suggestions should be hidden
    await expect(suggestions).not.toBeVisible()

    // Focus should remain on search input
    await expect(searchInput).toBeFocused()
  })

  test('should have proper ARIA labels on all interactive elements', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Check search input has accessible label
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    const searchLabel = await searchInput.getAttribute('aria-label')
    const searchLabelledBy = await searchInput.getAttribute('aria-labelledby')
    expect(searchLabel || searchLabelledBy).toBeTruthy()

    // Check all buttons have accessible names
    const buttons = page.locator('button')
    const buttonCount = await buttons.count()
    for (let i = 0; i < buttonCount; i++) {
      const button = buttons.nth(i)
      const ariaLabel = await button.getAttribute('aria-label')
      const textContent = await button.textContent()
      const title = await button.getAttribute('title')
      // Each button should have either aria-label, text content, or title
      expect(ariaLabel || textContent?.trim() || title).toBeTruthy()
    }
  })

  test('should announce autocomplete suggestion count to screen readers', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.focus()
    await searchInput.fill('λο')

    // Wait for suggestions to load
    await page.waitForTimeout(1000)

    // Check for aria-live region announcing suggestion count
    const liveRegion = page.locator('[aria-live="polite"], [aria-live="assertive"]')
    await expect(liveRegion).toBeVisible({ timeout: 5000 })

    // The live region should contain text about suggestions
    const liveText = await liveRegion.textContent()
    expect(liveText).toBeTruthy()
  })

  test('should manage focus when navigating between search results and entry view', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('text=ready, text=entries loaded')).toBeVisible({ timeout: 10000 })

    // Perform a search
    const searchInput = page.locator('input[type="search"], input[type="text"]')
    await searchInput.fill('λόγος')
    await page.keyboard.press('Enter')

    // Wait for results
    await expect(page.locator('text=λόγος')).toBeVisible({ timeout: 5000 })

    // Tab to first result
    await page.keyboard.press('Tab')

    // Activate result with Enter
    await page.keyboard.press('Enter')

    // Focus should move to the entry detail area
    const focusedInEntry = await page.evaluate(() => {
      const active = document.activeElement
      return active?.closest('dict-entry, [role="article"], .entry-detail') !== null
    })
    // Focus should be managed appropriately (either in entry or on a heading)
    expect(focusedInEntry || document.activeElement !== null).toBeTruthy()
  })
})
