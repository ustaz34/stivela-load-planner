// "Palete kaç koli sığar?" as a visitor uses it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/palete-koli-dizme/'

test('the answer stands in the page, before any script @desktop', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(SITE + PAGE)
  await expect(page.locator('.tool-answer b')).toHaveText('48 koli')
  await expect(page.locator('.palet-views svg')).toHaveCount(2)
  await context.close()
})

test('every change gives a new answer', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const answer = page.locator('.tool-answer b')
  // (120 − 14,4) / 25 = 4 layers of 8.
  await program.field('Paletli yükseklik').fill('120')
  await expect(answer).toHaveText('32 koli')
  await program.field('Palet').selectOption({ label: 'EPAL 2, 120 × 100 cm' })
  await expect(answer).toHaveText('40 koli')
  await expect(program.field('En çok yük')).toHaveValue('1.250')
  await program.field('En çok yük').fill('200')
  await expect(answer).toHaveText('25 koli')
  await expect(page.locator('.tool-out')).toContainText('ağırlık belirliyor')
  await program.field('Koli ağırlığı').fill('300')
  await expect(page.locator('.tool-answer')).toContainText('aşıyor')
  await program.field('Palet').selectOption({ label: 'Başka ölçü' })
  await program.field('Koli ağırlığı').fill('8')
  await program.field('Palet boyu').fill('80')
  await program.field('Palet eni').fill('60')
  // Four cartons on 80 × 60, (120 − 16,2) / 25 = 4 layers.
  await expect(answer).toHaveText('16 koli')
  await program.fitsWidth()
})

test('a size that fits better is one press away', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Koli boyu').fill('41')
  const first = page.locator('.palet-better button').first()
  await expect(first).toBeVisible()
  const promised = (await first.locator('b').textContent())!
  await first.click()
  await expect(page.locator('.tool-answer b')).toHaveText(promised)
  await program.fitsWidth()
})

test('the program opens with the pallets in a trailer', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.locator('.tool-wide tbody tr').first()).toContainText('341.6322.720')
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('Doluluk')
  const goods = await program.goods()
  await expect(goods).toContainText('Palet: 48 × Koli 40 × 30 × 25 cm')
  await expect(goods).toContainText('34')
})

test('the program’s own pallet dialog finds the same number', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Koli yüksekliği').fill('22')
  await program.field('Paletli yükseklik').fill('180')
  // 7 layers of 8.
  await expect(page.locator('.tool-answer b')).toHaveText('56 koli')
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  // Taken apart and built again by the program itself.
  const goods = await program.goods()
  await goods.getByText('Palet: 56 × Koli').first().click()
  await goods.getByRole('button', { name: 'Paleti boz' }).click()
  await goods.getByRole('button', { name: 'Kolileri palete diz' }).click()
  await expect(page.getByRole('dialog')).toContainText('56 × Koli')
})

test('where no pallet gets into a vehicle, the page says why and names no price of pallets', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.locator('.tool-wide')).toContainText('koli daha az alır')
  await program.field('Paletli yükseklik').fill('300')
  await program.field('Koli boyu').fill('60')
  await program.field('Koli eni').fill('40')
  await program.field('Koli yüksekliği').fill('40')
  await expect(page.locator('.tool-answer b')).toHaveText('28 koli')
  const below = page.locator('.tool-wide')
  await expect(below).toContainText('Tenteli TIR 13,6 m: en çok 260 cm yüksek palet girer, bu palet 294,4 cm.')
  await expect(below).toContainText('40’ konteyner: en çok 227,5 cm yüksek palet girer')
  await expect(below).not.toContainText('daha az')
  await expect(page.getByRole('button', { name: 'Bu planı programda aç' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sonucu kopyala' })).toBeVisible()
  await program.fitsWidth()
})

test('a result is copied with a link that opens the same calculation @desktop', async ({ program, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Palet').selectOption({ label: 'Başka ölçü' })
  await program.field('Palet boyu').fill('114')
  await program.field('Palet eni').fill('114')
  await program.field('Koli boyu').fill('38')
  await expect(page.locator('.tool-answer')).toContainText('Özel palet, 114 × 114 cm')
  const answer = (await page.locator('.tool-answer b').textContent())!
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect(page.locator('.toast')).toContainText('kopyalandı')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain(`Palet, 114 × 114 cm: bir palete ${answer} sığar.`)
  expect(text).toContain('Koli 38 × 30 × 25 cm, 8 kg.')
  await page.goto('about:blank')
  await page.goto(text.split('\n').at(-1)!)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(program.field('Palet boyu')).toHaveValue('114')
  await expect(program.field('Koli boyu')).toHaveValue('38')
  await expect(page.locator('.tool-answer b')).toHaveText(answer)
  // Where the weight ends the count, the message names the limit.
  await program.field('En çok yük').fill('200')
  await expect(page.locator('.tool-out')).toContainText('ağırlık belirliyor')
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Koli 38 × 30 × 25 cm, 8 kg, bir palette en çok 200 kg yük.')
})
