// "Çeki listesi örneği": the template is downloaded and goes into the program as it is.
import { readFileSync } from 'node:fs'
import { openBook } from '../src/io/xlsx'
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })
const PAGE = '/ceki-listesi-ornegi/'

test('the downloaded template goes into the program without a question', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await expect(page.getByRole('cell', { name: '7.216 kg' })).toBeAttached()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Excel şablonunu indir' }).click()
  const file = await waiting, path = (await file.path())!
  expect(file.suggestedFilename()).toBe('ceki-listesi-sablonu.xlsx')
  await program.open('/program/')
  await program.menu('Excel’den al')
  const dialog = page.getByRole('dialog')
  await dialog.locator('input[type=file]').setInputFiles({ name: 'ceki-listesi-sablonu.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: readFileSync(path) })
  await expect(dialog.locator('tbody tr').first()).toContainText('60 × 40 × 30')
  // Nothing to repair and nothing to choose.
  await expect(dialog.locator('.table-notes .warning, .table-notes .error')).toHaveCount(0)
  await expect(dialog.getByLabel('Koliler', { exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Listeyi al' }).click()
  await expect(await program.goods()).toContainText('5 kalem, 596 parça')
})

test('the English template has English headings', async ({ page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'İngilizce başlıklı şablonu indir' }).click()
  const [grid] = openBook(readFileSync((await (await waiting).path())!))
  expect(grid.rows[0]).toContain('G.W. per carton (kg)')
  expect(grid.rows).toHaveLength(6)
})

test('the example opens in the program as a finished plan', async ({ program, page }) => {
  await page.goto(PAGE)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await page.getByRole('link', { name: 'Bu planı programda aç' }).click()
  await page.waitForURL(/\/program\//)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('596')
  await expect(program.panel).toContainText('Doluluk')
})
