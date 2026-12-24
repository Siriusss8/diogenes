/**
 * Opens Diogenes without a connection after it was set up, in the production
 * build. Run `npm run build` first; the service worker isn't in the dev server.
 */
import { test, expect } from '@playwright/test'
import { preview } from 'vite'

const entry = (lemma: string, text: string) =>
  `<entryFree id="n" key="k" type="main"><orth extent="full" lang="greek">${lemma}</orth><sense n="A" level="1"><tr>${text}</tr></sense></entryFree>`

test('should open and search the stored dictionary offline', async ({ page, context }, testInfo) => {
  const server = await preview({ preview: { port: 4180 + testInfo.workerIndex }, logLevel: 'error' })

  // Stand in for the real downloads with two entries
  await context.route('https://raw.githubusercontent.com/**', async (route) => {
    const url = route.request().url()
    const headers = { 'access-control-allow-origin': '*' }
    if (url.includes('Morpheus')) return route.fulfill({ status: 503, headers })
    if (url.includes('shortdefs')) return route.fulfill({ headers, contentType: 'text/plain', body: 'λόγος\tword, speech' })
    const entries = url.endsWith('eng1.xml') ? entry('λόγος', 'computation') + entry('ἄνθρωπος', 'man') : ''
    await route.fulfill({ headers, contentType: 'application/xml', body: `<TEI.2><text><body>${entries}</body></text></TEI.2>` })
  })

  await page.goto(server.resolvedUrls!.local[0])
  await page.getByRole('button', { name: 'Start Setup' }).click()
  await expect(page.locator('app-shell')).toBeVisible({ timeout: 20_000 })
  await page.evaluate(async () => { await navigator.serviceWorker.ready })

  // Playwright's offline mode doesn't reach workers started by a worker, which
  // is how SQLite opens the dictionary. So the server has to go away too.
  const { httpServer } = server
  await new Promise((resolve) => {
    httpServer.close(resolve)
    if ('closeAllConnections' in httpServer) httpServer.closeAllConnections()
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('app-shell')).toBeVisible({ timeout: 10_000 })

  await page.locator('search-bar input').fill('λόγος')
  await page.keyboard.press('Enter')
  await expect(page.locator('dict-entry, search-results').getByText('word, speech').first()).toBeVisible()
})
