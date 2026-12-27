// What the site does on a web host after a new version was uploaded over the one a page came
// from, without the part a click needs.
import type { Page } from 'playwright/test'
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

const CALCULATOR = '/konteynere-kac-koli-sigar/'
const AGAIN = 'Sayfa yeniden yüklendi'
const FAILED = 'Bu bölüm yüklenemedi'

/** The part is gone, as after an upload that removed the old files. */
const lose = (page: Page, part: RegExp) => page.route(part, r => r.fulfill({ status: 404, body: 'Not found' }))
/** How often the page was asked for. Its «load» does not tell: a page that begins anew before its
 *  last picture is there never fires one. */
function loads(page: Page) {
  const seen = { n: 0 }
  page.on('request', r => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) seen.n++ })
  return seen
}
const open = async (page: Page) => {
  await page.goto(CALCULATOR)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
}
const button = (page: Page) => page.getByRole('button', { name: 'Bu planı programda aç' })

test('a click that needs a removed file loads the page anew once, then says so', async ({ page }) => {
  await lose(page, /\/assets\/open-[^/]*\.js$/)
  const seen = loads(page)
  await open(page)
  await button(page).click()
  await expect(page.locator('.toast')).toContainText(AGAIN)
  // The note may stand there before the page has said that it is loaded.
  await expect.poll(() => seen.n).toBe(2)

  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await button(page).click()
  await expect(page.getByRole('alert')).toContainText(FAILED)
  await expect(page.getByRole('alert').getByRole('button', { name: 'Yenile' })).toBeVisible()
  expect(seen.n).toBe(2)
})

test('a page whose own part is gone does not load for ever', async ({ page }) => {
  await lose(page, /\/assets\/island-[^/]*\.js$/)
  const seen = loads(page)
  await page.goto(CALCULATOR)
  await expect(page.getByRole('alert')).toContainText(FAILED)
  // Longer than one more round of loading would take.
  await page.waitForTimeout(1500)
  expect(seen.n).toBe(2)
})

test('without a connection the page stays, with what was typed', async ({ page, context }) => {
  await lose(page, /\/assets\/open-[^/]*\.js$/)
  const seen = loads(page)
  await open(page)
  const length = page.locator('.tool input').first()
  await length.fill('55')
  await length.press('Tab')
  await expect(page.locator('.tool[aria-busy="false"]')).toBeVisible()
  await context.setOffline(true)
  await button(page).click()
  await expect(page.getByRole('alert')).toContainText(FAILED)
  await expect(length).toHaveValue('55')
  expect(seen.n).toBe(1)
})
