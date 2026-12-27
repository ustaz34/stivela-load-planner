// "Konteyner ölçüleri": the row somebody searched for is on the first screen.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/konteyner-olculeri/'

test('table and drawings stand in the page before any script @desktop', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(SITE + PAGE)
  const row = (name: string) => page.locator('.across tbody tr').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).locator('td')
  await expect(row('İç boy, m').nth(1)).toHaveText('12,025')
  await expect(row('Hacim, m³').nth(2)).toHaveText('76,0')
  await expect(row('Euro palet, 80 × 120').first()).toHaveText('11')
  await expect(page.locator('.outline svg')).toHaveCount(5)
  await expect(page.locator('.page-asked')).toContainText('İç boy 5,898 m')
  await context.close()
})

test('the first screen shows the sizes, and the other types are a swipe away', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.getByRole('rowheader', { name: 'İç boy, m' })).toBeInViewport()
  await expect(page.getByRole('cell', { name: '12,025' }).first()).toBeInViewport()
  const table = page.getByRole('region', { name: 'Konteyner ölçüleri tablosu' })
  await table.evaluate(e => { e.scrollLeft = e.scrollWidth })
  // The names of the rows stay while the columns move.
  await expect(page.getByRole('rowheader', { name: 'İç boy, m' })).toBeInViewport()
  await expect(page.getByRole('cell', { name: '11,588' })).toBeInViewport()
  await program.fitsWidth()
  await page.getByRole('main').getByRole('link', { name: 'Konteynere kaç koli sığar?' }).first().click()
  await expect(page).toHaveURL(`${SITE}/konteynere-kac-koli-sigar/`)
})
