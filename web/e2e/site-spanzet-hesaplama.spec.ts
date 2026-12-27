// "Spanzet hesaplama" as a visitor uses it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/spanzet-hesaplama/'
const open = async (page: import('playwright/test').Page) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
}

test('the answer stands in the page, before any script @desktop', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(SITE + PAGE)
  await expect(page.locator('.tool-answer b')).toHaveText('6 spanzet')
  await expect(page.locator('.spanzet-views svg')).toHaveCount(2)
  await context.close()
})

test('while typing, the answer stands at the lower edge and leads to itself @phone', async ({ program, page }) => {
  await open(page)
  await program.field('Ağırlık').fill('20000')
  const bar = page.locator('.tool-peek')
  await expect(bar).toContainText('Üstten spanzet yetmez')
  await expect(bar).toBeInViewport()
  await expect(bar).toHaveAttribute('aria-hidden', 'true')
  await bar.click()
  await expect(page.locator('.tool-answer')).toBeInViewport()
  await expect(bar).toHaveCount(0)
})

test('mats and the front wall change the number, and the other way back', async ({ program, page }) => {
  await open(page)
  const answer = page.locator('.tool-answer b')
  await expect(answer).toHaveText('6 spanzet')
  await expect(page.locator('.spanzet-views svg').first().locator('.spanzet-strap')).toHaveCount(6)
  await page.getByRole('button', { name: 'Böyle hesapla' }).first().click()
  await expect(answer).toHaveText('3 spanzet')
  await expect(page.locator('.spanzet-views svg').first().locator('.spanzet-strap')).toHaveCount(3)
  await page.getByLabel('Altına kaydırmaz mat seriyorum').uncheck()
  await page.getByLabel('Yük ön duvara dayalı').check()
  await expect(answer).toHaveText('1 spanzet')
  await expect(page.locator('.spanzet-assumed')).toContainText('EN 12642')
  await program.field('Yükseklik').fill('150')
  await expect(page.locator('.tool-out')).toContainText('Ön duvar hesaba katılmaz')
  await program.fitsWidth()
})

test('where straps do not hold there is no number, and it says what does', async ({ program, page }) => {
  await open(page)
  await program.field('Ağırlık').fill('20000')
  await expect(page.locator('.tool-answer')).toContainText('Üstten spanzet yetmez')
  await expect(page.locator('.tool-answer')).not.toContainText(/\d/)
  await expect(page.locator('.spanzet-instead')).toContainText('Çapraz bağ da yetmez')
  await expect(page.locator('.spanzet-cells')).not.toContainText('39')
  await expect(page.locator('.spanzet-strap')).toHaveCount(0)
  await program.field('En').fill('260')
  await expect(page.locator('.tool-answer')).toContainText('genişliği')
  await program.fitsWidth()
})

test('more straps than points beside the load is no number', async ({ program, page }) => {
  await open(page)
  await program.field('Ağırlık').fill('8000')
  await expect(page.locator('.tool-answer')).toContainText('Üstten spanzet yetmez')
  await expect(page.locator('.tool-out')).toContainText('yanına ise en çok 6 çift bağlama noktası düşer')
  await expect(page.locator('.spanzet-strap')).toHaveCount(0)
})

test('a number that cannot be is told, and the old one stays', async ({ program, page }) => {
  await open(page)
  const stf = program.field('Etikette STF')
  await stf.fill('5000')
  await expect(page.locator('.field-error')).toBeVisible()
  await stf.blur()
  await expect(stf).toHaveValue('250')
  await expect(page.locator('.tool-answer b')).toHaveText('6 spanzet')
})

test('the program counts the same straps for the same load', async ({ program, page }) => {
  await open(page)
  await program.field('Ağırlık').fill('2500')
  const answer = page.locator('.tool-answer b')
  await expect(answer).toHaveText('5 spanzet')
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Bağlama').click()
  await expect(page.locator('.lashing-verdict h2')).toHaveText(/^5 kayış gerekli/)
})

test('a perforated side frame gives the number that the rings have no points for, in the program too', async ({ program, page }) => {
  await open(page)
  await program.field('Ağırlık').fill('5000')
  await expect(page.locator('.tool-answer')).toContainText('Üstten spanzet yetmez')
  await expect(page.locator('.spanzet-alt')).toContainText('Delikli yan çerçeveyle: 10 spanzet')
  await program.field('Bağlama noktaları').selectOption('frame')
  await expect(page.locator('.tool-answer b')).toHaveText('10 spanzet')
  await expect(page.locator('.spanzet-assumed')).toContainText('delik başına en çok 2.000 daN, her yanda metrede en çok 3 spanzet')
  await program.fitsWidth()
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Bağlama').click()
  await expect(page.locator('.lashing-verdict h2')).toHaveText(/^10 kayış gerekli/)
  await expect(page.locator('.lashing-verdict')).toContainText('Delikli yan çerçeve sayıldı')
  await expect(program.field('Bağlama noktaları')).toHaveValue('frame')
})

test('a result is copied with a link that opens the same calculation @desktop', async ({ program, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await program.field('Ağırlık').fill('5000')
  await program.field('Bağlama noktaları').selectOption('frame')
  await expect(page.locator('.tool-answer b')).toHaveText('10 spanzet')
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect(page.locator('.toast')).toContainText('kopyalandı')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Spanzet hesabı: 10 spanzet, üstten.')
  expect(text).toContain('Yük 5.000 kg, 360 × 200 × 200 cm')
  expect(text).toContain('Sürtünme μ 0,45')
  expect(text).toContain('delikli yan çerçeveye bağlanır')
  expect(text).toContain('STF en az 250 daN, LC 1.600 daN')
  const link = text.split('\n').at(-1)!
  expect(link).toContain('/spanzet-hesaplama/#h=')

  await page.goto('about:blank')
  await page.goto(link)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(program.field('Ağırlık')).toHaveValue('5.000')
  await expect(program.field('Bağlama noktaları')).toHaveValue('frame')
  await expect(page.locator('.tool-answer b')).toHaveText('10 spanzet')
})
