// "LDM hesaplama" as a visitor uses it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/ldm-hesaplama/'

test('the formula and the real length stand in the page, before any script @desktop', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(SITE + PAGE)
  await expect(page.locator('.tool-answer b')).toHaveText('2,40 ldm')
  await expect(page.locator('.ldm-real b')).toHaveText('2,40 m')
  await context.close()
})

test('wide goods take far more than the formula says', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('button', { name: /^Örnek/ }).click()
  await expect(page.locator('.tool-answer b')).toHaveText('4,23 ldm')
  await expect(page.locator('.ldm-real b')).toHaveText('7,80 m')
  await expect(page.locator('.ldm-real')).toContainText('uzun')
  await program.field('1 ldm kaç kg').fill('1850')
  await expect(page.locator('.ldm-charge caption b')).toHaveText('7.816 kg')
  await program.fitsWidth()
})

test('several kinds of goods are laid out by the planner, and one can be taken away', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('button', { name: /^Örnek/ }).click()
  await page.getByRole('button', { name: 'Yük ekle' }).click()
  const second = page.locator('.ldm-row').nth(1)
  await second.locator('input').nth(0).fill('120')
  await second.locator('input').nth(1).fill('80')
  await second.locator('input').nth(2).fill('')
  await second.locator('input').nth(4).fill('30')
  await second.locator('input').nth(5).fill('2')
  await second.locator('input').nth(5).blur()
  await expect(page.locator('.tool-answer b')).toHaveText('10,23 ldm')
  await expect(page.locator('.ldm-real b')).toHaveText(/^1[01],\d\d m$/, { timeout: 15_000 })
  await expect(page.locator('.tool')).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('.ldm-charge')).toContainText('hacme girmedi')
  await program.fitsWidth()
  await page.getByRole('button', { name: '2. yükü sil' }).click()
  await expect(page.locator('.ldm-real b')).toHaveText('7,80 m')
})

test('a piece that no trailer takes is named', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Yükseklik').fill('280')
  await expect(page.locator('.tool-fault')).toContainText('1. yük tenteli dorseye sığmaz')
})

test('the program opens with the same plan', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('6')
  await expect(program.panel).toContainText('Doluluk')
})

test('a stack that the trailer cannot take is said and not billed', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Üst üste').fill('2')
  await expect(page.locator('.ldm-cut')).toHaveText('2 kat × 150 cm = 300 cm, tenteli dorsenin 260 cm’lik yük yüksekliğini aştığı için LDM 1 kat üzerinden hesaplandı.')
  await expect(page.locator('.tool-answer b')).toHaveText('2,40 ldm')
  await expect(page.locator('.ldm-real b')).toHaveText('2,40 m')
  await expect(page.locator('.ldm-charge caption b')).toHaveText('4.200 kg')
  await program.field('Yükseklik').fill('130')
  await expect(page.locator('.ldm-cut')).toHaveCount(0)
  await expect(page.locator('.tool-answer b')).toHaveText('1,20 ldm')
  await program.fitsWidth()
})

test('a result is copied with a link that opens the same rows @desktop', async ({ program, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('button', { name: /^Örnek/ }).click()
  await page.getByRole('button', { name: 'Yük ekle' }).click()
  await page.locator('.ldm-row').nth(1).locator('input').nth(4).fill('2')
  await expect(page.locator('.tool-answer b')).toHaveText('5,63 ldm')
  await expect(page.locator('.tool')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 })
  const real = (await page.locator('.ldm-real b').textContent())!
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect(page.locator('.toast')).toContainText('kopyalandı')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  for (const part of ['1. yük: 6 parça 130 × 130 × 120 cm, tanesi 250 kg', '2. yük: 2 parça', '5,63 ldm', `Dorsede kapladığı boy: ${real}.`, '1 ldm = 1.750 kg']) expect(text).toContain(part)

  await page.goto('about:blank')
  await page.goto(text.split('\n').at(-1)!)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.locator('.ldm-row')).toHaveCount(2)
  await expect(page.locator('.tool-answer b')).toHaveText('5,63 ldm')
  await expect(page.locator('.ldm-real b')).toHaveText(real, { timeout: 15_000 })
})

test('nothing is said to be worked out for rows that do not fit', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('button', { name: 'Yük ekle' }).click()
  await page.locator('.ldm-row').nth(1).locator('input').nth(2).fill('280')
  await expect(page.locator('.tool-fault')).toContainText('2. yük tenteli dorseye sığmaz')
  await expect(page.locator('.tool')).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('.tool-wait')).toHaveCount(0)
})
