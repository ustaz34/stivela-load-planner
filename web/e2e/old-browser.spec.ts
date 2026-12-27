// What stands on the page when the browser cannot read the program, or cannot run the engine.
import type { Page } from 'playwright/test'
import { expect, SITE, test } from './kit'

/** What an old Safari makes of newer words in a script, and of an engine with vector commands. */
const unread = (page: Page) => page.route(/\/assets\/index-[^/]*\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: 'class A { static { ?? } }' }))
const unrun = (page: Page) => page.route(/\.wasm$/, r => r.fulfill({ contentType: 'application/wasm', body: Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 9, 9, 9]) }))

test('a browser that cannot read the program says so instead of showing an empty page @desktop', async ({ page }) => {
  await unread(page)
  await page.goto('./')
  await expect(page.getByRole('alert')).toContainText('Program açılamadı')
  await expect(page.getByRole('alert')).toContainText('tarayıcınızı güncelleyin')
})

test('so does a line that breaks off, and a reload brings the program @desktop', async ({ page }) => {
  await page.route(/\/assets\/index-[^/]*\.js$/, r => r.abort(), { times: 1 })
  await page.goto('./')
  await expect(page.getByRole('alert')).toContainText('Bağlantınızı denetleyip')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'yes')
  await expect(page.getByText('Program açılamadı')).toHaveCount(0)
})

test('an engine that does not run is named with what helps, in the program and on the opening page @desktop', async ({ page }) => {
  await unrun(page)
  await page.goto('./')
  await expect(page.locator('.failure')).toContainText('tarayıcınızı güncelleyin')
  await page.goto(`${SITE}/`)
  await expect(page.locator('.hero-live')).toContainText('Örnek plan hesaplanamadı')
})

test('a browser that forgets says so where shipments are kept @desktop', async ({ program, page, context }) => {
  const kept = 'Tarayıcı verileri silinince', forgets = 'yedi gün kullanmadığınız sitelerin kayıtlarını kendiliğinden siler'
  await program.open()
  await program.menu('Dosyalar')
  await expect(page.getByRole('dialog')).toContainText(kept)
  await expect(page.getByRole('dialog')).not.toContainText(forgets)
  // What Safari answers.
  await context.addInitScript(() => Object.defineProperty(navigator, 'vendor', { get: () => 'Apple Computer, Inc.' }))
  await page.reload()
  await program.menu('Dosyalar')
  await expect(page.getByRole('dialog')).toContainText(forgets)
  await expect(page.getByRole('dialog')).not.toContainText(kept)
})
