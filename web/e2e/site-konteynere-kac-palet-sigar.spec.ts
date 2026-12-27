// "Konteynere kaç palet sığar?" as a visitor uses it.
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/konteynere-kac-palet-sigar/'

test('the two counts of a 40 foot box stand one below the other', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.locator('.tool-answer b')).toHaveText('24 palet')
  await expect(page.locator('.pallet-none')).toContainText('Boşluksuz: 25 palet')
  await expect(page.locator('.pallet-none')).toContainText('Boyda 2,5 cm pay kalır.')
  await program.field('Palet').selectOption('sanayi')
  await expect(page.locator('.tool-answer b')).toHaveText('21 palet')
  await expect(page.locator('.pallet-none')).toContainText('22 palet')
  await program.field('Araç').selectOption('cnt-20dc')
  await expect(page.locator('.tool-answer b')).toHaveText('10 palet')
  // Higher than the door.
  await program.field('Paletli yükseklik').fill('240')
  await expect(page.locator('.tool-answer')).toContainText('girer')
  await program.fitsWidth()
})

test('the program opens with the same plan', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('button', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('24')
  await expect(program.panel).toContainText('Doluluk')
})

test('two pallets stand on each other only where both pass the door, as the text says', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const rule = 'paletli yükseklik 20’ ve 40’ konteynerde en çok 113 cm, 40’ HC’de 128 cm olabilir'
  await expect(page.locator('.prose p').filter({ hasText: 'İki palet üst üste konacaksa' })).toContainText(rule)
  await expect(page.locator('.page-asked dd').filter({ hasText: 'İki palet üst üste konacaksa' })).toContainText(rule)
  await expect(page.locator('.prose')).toContainText('her palet 3 mm taşarsa son palet dışarıda kalır')
  await program.field('Paletli yükseklik').fill('113')
  await page.getByText('Üst üste konabilir').click()
  await expect(page.locator('.tool-answer b')).toHaveText('48 palet')
  // Under the roof, but not through the door.
  await program.field('Paletli yükseklik').fill('119')
  await expect(page.locator('.tool-answer b')).toHaveText('24 palet')
  await expect(page.locator('.tool-out')).toContainText('paletli yükseklik en çok 113 cm olmalı')
  await program.field('Araç').selectOption('cnt-40hc')
  await expect(page.locator('.tool-answer b')).toHaveText('48 palet')
  await program.fitsWidth()
})

test('a result is copied with a link that opens the same calculation @desktop', async ({ program, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.field('Palet').selectOption('sanayi')
  await program.field('Paletli yükseklik').fill('110')
  await program.field('Araç').selectOption('cnt-40hc')
  await page.getByText('Üst üste konabilir').click()
  await expect(page.locator('.tool-answer b')).toHaveText('42 palet')
  await page.getByRole('button', { name: 'Sonucu kopyala' }).click()
  await expect(page.locator('.toast')).toContainText('kopyalandı')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('40’ yüksek konteyner (HC): 42 palet sığar.')
  expect(text).toContain('Palet 120 × 100 cm, paletli yükseklik 110 cm, 500 kg, üst üste konabilir.')
  const link = text.split('\n').at(-1)!
  await page.goto('about:blank')
  await page.goto(link)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(program.field('Palet')).toHaveValue('sanayi')
  await expect(program.field('Paletli yükseklik')).toHaveValue('110')
  await expect(program.field('Araç')).toHaveValue('cnt-40hc')
  await expect(page.getByRole('checkbox', { name: 'Üst üste konabilir' })).toBeChecked()
  await expect(page.locator('.tool-answer b')).toHaveText('42 palet')
})
