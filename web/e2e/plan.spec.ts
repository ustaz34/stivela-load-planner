import { expect, test } from './kit'

test('the sample is planned at once and nothing is wrong with it', async ({ program }) => {
  await program.open()
  await program.planned()
  await expect(program.panel).toContainText('Tek araç yetiyor')
  await expect(program.panel).toContainText('1.060')
  await expect(program.panel).toContainText('Sorun bulunmadı')
  await program.fitsWidth()
})

test('goods typed by hand are planned, undone, redone and kept over a reload', async ({ program, page }) => {
  await program.open()
  await program.planned()
  let list = await program.goods()
  const rows = list.locator('.rows > li'), before = await rows.count()
  await list.getByRole('button', { name: 'Kalem ekle' }).click()
  await page.getByLabel('Ad', { exact: true }).fill('Deneme kolisi')
  await page.getByLabel(/^Uzunluk/).first().fill('50')
  await page.getByLabel(/^Genişlik/).first().fill('40')
  await page.getByLabel(/^Yükseklik/).first().fill('30')
  await page.getByLabel(/^Ağırlık/).first().fill('8')
  await page.getByLabel(/^Adet/).first().fill('25')
  await page.keyboard.press('Escape')
  await expect(list).toContainText('1.085 parça')
  await program.planned()

  list = await program.goods()
  let steps = 0
  for (; await rows.count() > before; steps++) await page.getByRole('button', { name: 'Geri al' }).click()
  await expect(list).toContainText('1.060 parça')
  while (steps--) await page.getByRole('button', { name: 'Yinele' }).click()
  await expect(list).toContainText('1.085 parça')

  // At once, without waiting for anything.
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  list = await program.goods()
  await expect(list).toContainText('Deneme kolisi')
  await expect(list).toContainText('1.085 parça')
})

test('another language changes every word and no figure', async ({ program, page }) => {
  await program.open()
  await program.planned()
  const figures = async () => (await program.panel.innerText()).replace(/[^\d]/g, '').slice(0, 12)
  const turkish = await figures()
  await page.getByRole('button', { name: 'Menü' }).click()
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(program.panel).toContainText('Füllgrad')
  expect(await figures()).toBe(turkish)
})

test('an emptied list says what to do next', async ({ program, page }) => {
  await program.open()
  const list = await program.goods()
  const rows = list.locator('.rows > li')
  for (let n = await rows.count(); n > 0; n--) {
    if (await rows.first().locator('.row-head').getAttribute('aria-expanded') === 'false') await rows.first().locator('.row-head').click()
    await rows.first().getByRole('button', { name: 'Sil' }).click()
    await expect(rows).toHaveCount(n - 1)
  }
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('kalem ekleyince')
})
