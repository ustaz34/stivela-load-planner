// "Konteynere kaç koli sığar?" as a visitor uses it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/konteynere-kac-koli-sigar/'

test('the answer stands in the page, before any script @desktop', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(SITE + PAGE)
  await expect(page.locator('.tool-answer b')).toHaveText('550 koli')
  await expect(page.locator('.sight svg')).toBeVisible()
  await context.close()
})

test('every change gives a new answer', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const answer = page.locator('.tool-answer b')
  await expect(answer).toHaveText('550 koli')
  await program.field('Yükseklik').fill('39,5')
  await expect(answer).toHaveText('660 koli')
  await program.field('Araç').selectOption({ label: '20’ konteyner' })
  await expect(answer).toHaveText('318 koli')
  await expect(page.locator('.figures .on')).toContainText('20’ konteyner')
  await program.field('Ağırlık').fill('200')
  await expect(page.locator('.tool-out')).toContainText('Ağırlık')
  await expect(page.locator('.better')).toHaveCount(0)
  await program.fitsWidth()
})

test('a size that fits better is one press away', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const first = page.locator('.better button').first(), promised = (await first.locator('b').textContent())!
  await first.click()
  await expect(page.locator('.tool-answer b')).toHaveText(promised)
  await expect(program.field('Boy')).toHaveValue('58,5')
  await program.fitsWidth()
})

test('an impossible entry is refused in words, and the last good one stays', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const long = program.field('Boy')
  await long.fill('0')
  await expect(page.locator('.field-error')).toBeVisible()
  await long.blur()
  await expect(page.locator('.toast')).toContainText('Boy')
  await expect(long).toHaveValue('60')
  // Higher than the door.
  await program.field('Yükseklik').fill('235')
  await expect(page.locator('.tool-answer')).toContainText('yüklenemez')
})

test('whoever has several kinds of carton lands where a list is pasted', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.getByRole('link', { name: 'listeyi programa yapıştırın' }).click()
  await page.waitForURL(/\/program\//)
  await expect(page.getByRole('dialog', { name: 'Excel’den al' })).toBeVisible()
  await program.fitsWidth()
})

test('the program opens with the same plan', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Yükseklik').fill('39,5')
  await expect(page.locator('.tool-answer b')).toHaveText('660 koli')
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('660')
  await expect(program.panel).toContainText('Doluluk')
})

test('a link of a letter opens with the example of that letter', async ({ program, page }) => {
  await page.goto(`${PAGE}?k=eposta&koli=160x200x25&kg=30&arac=cnt-40hc`)
  await expect(page.locator('.tool-answer b')).toHaveText('70 koli')
  await expect(program.field('Boy')).toHaveValue('160')
  await expect(program.field('Ağırlık')).toHaveValue('30')
  await page.getByText('Koli yan yatırılabilir', { exact: true }).click()
  await expect(page.locator('.tool-answer b')).toHaveText('83 koli')
})

test('the table of the other vehicles is not cut off on a phone @phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  for (const t of await page.locator('.scroll').all()) expect(await t.evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0)
})
